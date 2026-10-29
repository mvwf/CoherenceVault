#!/usr/bin/env python3
"""Bring bib/qvault.bib up to date with the published record. Needs internet access.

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
Set QVAULT_MAILTO=you@dartmouth.edu so Crossref can contact you (polite-pool etiquette).
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import os
import re
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET

from qvlib import LOG_DIR, _split_fields, read_bib, write_bib

TODAY = dt.date.today().isoformat()
UA = f"Q-Vault/0.1 (MARQUIS; mailto:{os.environ.get('QVAULT_MAILTO', 'unset')})"
STANDARD = ["author", "title", "journal", "booktitle", "publisher", "volume", "number", "pages", "year", "month", "doi"]
ATOM = {"a": "http://www.w3.org/2005/Atom", "arxiv": "http://arxiv.org/schemas/atom"}


def http_get(url: str, accept: str | None = None) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA, **({"Accept": accept} if accept else {})})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", errors="replace")


def arxiv_lookup(arxiv_id: str) -> dict:
    xml = http_get(f"https://export.arxiv.org/api/query?id_list={arxiv_id}")
    root = ET.fromstring(xml)
    entry = root.find("a:entry", ATOM)
    if entry is None:
        return {}
    out = {}
    eid = entry.findtext("a:id", default="", namespaces=ATOM)
    m = re.search(r"v(\d+)$", eid)
    if m:
        out["latest_version"] = f"v{m.group(1)}"
    for tag, key in (("arxiv:doi", "doi"), ("arxiv:journal_ref", "journal_ref")):
        v = entry.findtext(tag, default=None, namespaces=ATOM)
        if v:
            out[key] = " ".join(v.split())
    out["title"] = " ".join(entry.findtext("a:title", default="", namespaces=ATOM).split())
    return out


def crossref_bibtex(doi: str) -> tuple[str, dict]:
    text = http_get(f"https://doi.org/{doi}", accept="application/x-bibtex; charset=utf-8")
    m = re.match(r"\s*@(\w+)\s*\{\s*[^,]*,(.*)\}\s*$", text, re.S)
    if not m:
        raise ValueError(f"unexpected BibTeX from doi.org for {doi}: {text[:120]!r}")
    return m.group(1).lower(), _split_fields(m.group(2))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--sleep", type=float, default=3.0, help="seconds between API calls (arXiv asks for >=3)")
    args = ap.parse_args()

    header, entries = read_bib()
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
                if f.get("title") and cr.get("title") and f["title"].lower() != cr["title"].strip("{}").lower():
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
    write_bib(header, entries)
    LOG_DIR.mkdir(exist_ok=True)
    log = LOG_DIR / "version_log.csv"
    new = not log.exists()
    with open(log, "a", newline="") as fh:
        w = csv.writer(fh)
        if new:
            w.writerow(["date", "citekey", "field", "old", "new", "source"])
        w.writerows(changes)
    print(f"wrote bib/qvault.bib and appended {len(changes)} rows to {log}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
