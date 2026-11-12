#!/usr/bin/env python3
"""Bring bib/cvault.bib up to date with the published record. Needs internet access.

For every entry:
  1. arXiv API (export.arxiv.org) -> latest arXiv version, journal_ref, and DOI if the
     authors registered one. A newly found DOI turns a preprint into a published entry.
  2. doi.org content negotiation (Crossref/DataCite BibTeX) -> authoritative author, title,
     journal, volume, number, pages, year. Standard fields are replaced; qv_* fields are kept.

Every changed field is appended to logs/version_log.csv, so the history of each citation is
auditable. Numbers in data/sources are never touched by this script. When a preprint becomes
published, qv_vor_checked stays 'no' and scripts/vor_queue.py will ask a curator to confirm
the numbers against the published version.

Usage:
  python scripts/sync_bib.py                 # all entries
  python scripts/sync_bib.py --only place2020new
  python scripts/sync_bib.py --dry-run       # report changes, write nothing
  python scripts/sync_bib.py --bib bib/candidates.bib   # the intake queue from import_zotero.py
Entries without an eprint are searched on arXiv by title and first author. An exact title match fills
eprint (and with it the earliest-version year that citekeys use). A close match, typical when a
preprint was retitled, goes to qv_arxiv_candidate for a curator to confirm and move to eprint.
Set CVAULT_MAILTO=you@dartmouth.edu so Crossref can contact you (polite-pool etiquette).
"""
from __future__ import annotations

import argparse
import csv
import difflib
import html
import datetime as dt
import os
import re
import ssl
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

from qvlib import BIB_PATH, LOG_DIR, _split_fields, read_bib, write_bib

TODAY = dt.date.today().isoformat()
UA = f"Coherence Vault/0.1 (MARQUIS; mailto:{os.environ.get('CVAULT_MAILTO') or os.environ.get('QVAULT_MAILTO', 'unset')})"
STANDARD = ["author", "title", "journal", "booktitle", "publisher", "volume", "number", "pages", "year", "month", "doi"]
ATOM = {"a": "http://www.w3.org/2005/Atom", "arxiv": "http://arxiv.org/schemas/atom"}


try:  # python.org macOS builds ship without CA certificates; certifi's bundle fixes that
    import certifi
    SSL_CTX = ssl.create_default_context(cafile=certifi.where())
except ImportError:
    SSL_CTX = None


def http_get(url: str, accept: str | None = None) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA, **({"Accept": accept} if accept else {})})
    with urllib.request.urlopen(req, timeout=30, context=SSL_CTX) as r:
        return r.read().decode("utf-8", errors="replace")


def _parse_arxiv_entry(entry: ET.Element) -> dict:
    out = {}
    eid = entry.findtext("a:id", default="", namespaces=ATOM)
    m = re.search(r"abs/(.+?)(v(\d+))?$", eid)
    if m:
        out["id"] = m.group(1)
        if m.group(3):
            out["latest_version"] = f"v{m.group(3)}"
    for tag, key in (("arxiv:doi", "doi"), ("arxiv:journal_ref", "journal_ref")):
        v = entry.findtext(tag, default=None, namespaces=ATOM)
        if v:
            out[key] = " ".join(v.split())
    out["title"] = " ".join(entry.findtext("a:title", default="", namespaces=ATOM).split())
    out["summary"] = " ".join(entry.findtext("a:summary", default="", namespaces=ATOM).split())
    out["authors"] = [a.findtext("a:name", default="", namespaces=ATOM) for a in entry.findall("a:author", ATOM)]
    return out


def arxiv_lookup(arxiv_id: str) -> dict:
    xml = http_get(f"https://export.arxiv.org/api/query?id_list={arxiv_id}")
    entry = ET.fromstring(xml).find("a:entry", ATOM)
    return {} if entry is None else _parse_arxiv_entry(entry)


def _norm(t: str) -> str:
    t = unicodedata.normalize("NFKD", re.sub(r"\$[^$]*\$|\\[a-zA-Z]+", "", t))
    return re.sub(r"[^a-z0-9]", "", "".join(c for c in t if not unicodedata.combining(c)).lower())


# arXiv's search drops these, and a dropped term empties the query
ARXIV_STOPWORDS = {"with", "into", "that", "their", "then", "there", "these", "they", "this", "will", "such", "from"}


def arxiv_search(title: str, author: str) -> tuple[dict, bool]:
    """Find the arXiv version of a work that has no eprint yet. Returns (entry, exact).
    exact is True when the title matches exactly and the first author matches. A preprint is often
    retitled before publication, so a close title (similarity >= 0.85) with the same first author is
    returned with exact False, and the caller records it for a curator to confirm."""
    words = re.findall(r"[A-Za-z0-9]+", re.sub(r"\$[^$]*\$|\\[a-zA-Z]+", " ", title))
    keywords = sorted({w.lower() for w in words if len(w) > 3} - ARXIV_STOPWORDS, key=len, reverse=True)[:6]
    first = re.split(r"\s+and\s+", author.strip())[0].strip("{} ")
    family = _norm(first.split(",")[0] if "," in first else (first.split() or [""])[-1])
    if len(keywords) < 3 or not family:
        return {}, False
    q = urllib.parse.quote(f"au:{family} AND ({' OR '.join(f'ti:{w}' for w in keywords)})")
    xml = http_get(f"https://export.arxiv.org/api/query?search_query={q}&max_results=25")
    best, best_ratio = {}, 0.0
    for entry in ET.fromstring(xml).findall("a:entry", ATOM):
        ax = _parse_arxiv_entry(entry)
        if not ax["authors"] or family not in _norm(ax["authors"][0]):
            continue
        ratio = difflib.SequenceMatcher(None, _norm(ax["title"]), _norm(title)).ratio()
        if ratio > best_ratio:
            best, best_ratio = ax, ratio
    if best_ratio == 1.0:
        return best, True
    return (best, False) if best_ratio >= 0.85 else ({}, False)


def _mathml_to_tex(m: re.Match) -> str:
    inner = html.unescape(re.sub(r"<[^>]+>", "", m.group(0)))
    greek = lambda c: "\\" + unicodedata.name(c).split()[-1].lower() + " " if "GREEK" in unicodedata.name(c, "") else c
    return "$" + "".join(greek(c) for c in inner).strip() + "$"


def clean_markup(v: str) -> str:
    """Crossref titles can carry MathML and HTML (<i>, <sub>, &lt;). Turn inline math into $...$ LaTeX,
    drop other tags and entities, and collapse whitespace, so the .bib stays valid LaTeX."""
    v = re.sub(r"<mml:math\b.*?</mml:math>", _mathml_to_tex, v, flags=re.S)
    v = html.unescape(re.sub(r"</?(i|b|em|strong|sub|sup|scp|span)\b[^>]*>", "", v))
    return re.sub(r"(?<!\\)&", r"\\&", " ".join(v.split()))


def crossref_bibtex(doi: str) -> tuple[str, dict]:
    text = http_get(f"https://doi.org/{doi}", accept="application/x-bibtex; charset=utf-8")
    m = re.match(r"\s*@(\w+)\s*\{\s*[^,]*,(.*)\}\s*$", text, re.S)
    if not m:
        raise ValueError(f"unexpected BibTeX from doi.org for {doi}: {text[:120]!r}")
    return m.group(1).lower(), {k: clean_markup(v) for k, v in _split_fields(m.group(2)).items()}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--sleep", type=float, default=3.0, help="seconds between API calls (arXiv asks for >=3)")
    ap.add_argument("--bib", type=Path, default=BIB_PATH, help="bibliography to sync (default bib/cvault.bib)")
    args = ap.parse_args()

    header, entries = read_bib(args.bib)
    changes = []

    def setf(e, field, new, source):
        old = e["fields"].get(field)
        if new is not None and old != new:
            changes.append([TODAY, e["key"], field, old or "", new, source])
            e["fields"][field] = new

    for e in entries:
        if args.only and e["key"] != args.only:
            continue
        f = e["fields"]
        print(f"- {e['key']}", flush=True)
        if not f.get("eprint") and f.get("title"):
            try:
                ax, exact = arxiv_search(f["title"], f.get("author", ""))
                if ax.get("id") and exact:
                    setf(e, "eprint", ax["id"], "arXiv API title search")
                    setf(e, "archiveprefix", "arXiv", "arXiv API title search")
                elif ax.get("id"):
                    setf(e, "qv_arxiv_candidate", ax["id"], f"arXiv API close title: {ax['title']}")
                time.sleep(args.sleep)
            except Exception as exc:  # network or parse failure: report and continue
                print(f"    arXiv title search failed: {exc}")
        if f.get("eprint"):
            try:
                ax = arxiv_lookup(f["eprint"])
                setf(e, "qv_arxiv_latest", ax.get("latest_version"), "arXiv API")
                if ax.get("journal_ref"):
                    setf(e, "qv_journal_ref", ax["journal_ref"], "arXiv API")
                if ax.get("doi") and not f.get("doi"):
                    setf(e, "doi", ax["doi"], "arXiv API")
                time.sleep(args.sleep)
            except Exception as exc:  # network or parse failure: report and continue
                print(f"    arXiv lookup failed: {exc}")
        if f.get("doi"):
            try:
                typ, cr = crossref_bibtex(f["doi"])
                if f.get("title") and cr.get("title") and _norm(f["title"]) != _norm(cr["title"]) \
                        and not f.get("qv_title_previous"):  # keep the first (preprint) title
                    setf(e, "qv_title_previous", f["title"], "title changed vs earlier record")
                for k in STANDARD:
                    if k in cr:
                        setf(e, k, cr[k], "doi.org BibTeX")
                if typ != e["type"]:
                    changes.append([TODAY, e["key"], "@type", e["type"], typ, "doi.org BibTeX"])
                    e["type"] = typ
                if f.get("qv_status") != "published":
                    setf(e, "qv_status", "published", "DOI resolves")
                    f.pop("qv_publication_hint", None)
                setf(e, "qv_bib_status", f"crossref_verified_{TODAY}", "sync_bib.py")
                time.sleep(1.0)
            except Exception as exc:
                print(f"    doi.org lookup failed: {exc}")

    for c in changes:
        print("   ", c[1], c[2], ":", (c[3][:60] + "...") if len(c[3]) > 60 else c[3], "->", c[4][:80])
    print(f"{len(changes)} field changes")
    if args.dry_run or not changes:
        return 0
    write_bib(header, entries, args.bib)
    LOG_DIR.mkdir(exist_ok=True)
    log = LOG_DIR / "version_log.csv"
    new = not log.exists()
    with open(log, "a", newline="") as fh:
        w = csv.writer(fh)
        if new:
            w.writerow(["date", "citekey", "field", "old", "new", "source"])
        w.writerows(changes)
    print(f"wrote {args.bib} and appended {len(changes)} rows to {log}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
