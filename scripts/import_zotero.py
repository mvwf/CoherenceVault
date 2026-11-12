#!/usr/bin/env python3
"""Bring papers from a Zotero BibTeX export into the Coherence Vault intake queue (bib/candidates.bib).

Zotero is used to *find* papers and their identifiers, not as the source of bibliographic truth.
Zotero exports carry stale or malformed fields, so imported entries keep only author, title, year,
journal and the DOI / arXiv ID, and scripts/sync_bib.py --bib bib/candidates.bib then replaces the
standard fields from doi.org and the arXiv API.

Three steps:
  triage   Score every Zotero entry for "superconducting circuit + coherence data", merge Zotero
           duplicates, match against bib/cvault.bib and bib/candidates.bib, and write
           logs/zotero_candidates.csv. Mark the `include` column y or n by hand. Marks survive a
           re-run. The score only orders the list. It is not a decision. A `possible_match` (same
           first author within a year) is often the preprint of the same work under another title.
           Such rows are not imported unless marked `new`, meaning "checked, this is a distinct work".
           When it is the same work, mark n and add the DOI to the existing entry instead.
  import   Add every row marked y (and any --keys) to bib/candidates.bib as a skeleton entry with a
           proposed citekey. Candidate keys are provisional until /curate moves the entry into
           bib/cvault.bib, because the earliest public version may not be known yet.
  pdf      Print the local PDF attachments (main text and supplements, all Zotero copies) for a
           citekey, DOI, arXiv ID or Zotero key, so /curate can read the full text.

Usage:
  export CVAULT_ZOTERO_BIB=/path/to/Zotero_export.bib     # or pass --zotero
  python scripts/import_zotero.py triage [--min-score 2]
  python scripts/import_zotero.py import [--keys zkey1,zkey2] [--dry-run]
  python scripts/import_zotero.py pdf place2020new
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import os
import re
import sys
import unicodedata
from pathlib import Path

from qvlib import BIB_PATH, CANDIDATES_PATH, LOG_DIR, _split_fields, read_bib, write_bib

TODAY = dt.date.today().isoformat()
TRIAGE_CSV = LOG_DIR / "zotero_candidates.csv"
CANDIDATES_HEADER = """% Coherence Vault intake queue. Papers accepted for Coherence Vault whose numbers have not been extracted yet.
% Written by scripts/import_zotero.py and scripts/suggest.py, verified by scripts/sync_bib.py --bib bib/candidates.bib.
% Keys here are PROVISIONAL. /curate confirms the earliest public version, fixes the key if needed,
% and moves the entry into bib/cvault.bib together with data/sources/<citekey>.yaml.
%   qv_zotero_key   key of the entry in the Zotero library it was imported from
%   qv_imported     date of import
%   qv_suggested, qv_suggested_by, qv_suggestion_issue, qv_suggestion_note, qv_relevance_score
%                   set by scripts/suggest.py for papers suggested by a person or the arXiv watcher
"""

# ---------------------------------------------------------------- scoring (orders the list only)

PLATFORM = re.compile(
    r"transmon|fluxonium|xmon|gatemon|flux qubit|superconducting (qubit|circuit|quantum|resonator|cavit)|"
    r"josephson|circuit qed|circuit quantum electrodynamics|cqed|kinetic inductance|niobium|tantalum", re.I)
COHERENCE = re.compile(
    r"\bT_?\{?[12]\}?\b|T\$?_\{?[12]|coheren|relaxation time|dephasing|energy relaxation|lifetime|"
    r"quality factor|\bQ_?i\b|internal quality|loss tangent|two-level system|\bTLS\b|dielectric loss|"
    r"quasiparticle|microsecond|millisecond|\bμs\b|\\mu ?s", re.I)
STRONG = re.compile(
    r"coherence time|relaxation time|\bT_?\{?1\}?\b|T\$?_\{?1|lifetime|internal quality factor|loss tangent|"
    r"materials? (loss|platform)|surface (loss|treatment|oxide)|millisecond", re.I)
NUMBERS = re.compile(
    r"\d+(\.\d+)?\s*(\\?\$?\\?(mu|μ)\$?\s?s|us\b|ms\b|microsecond|millisecond)|10\^?\{?[5-9]|\d\s*(×|\\times)\s*10", re.I)


def score(f: dict) -> int:
    """0 when the entry is not about a superconducting circuit with coherence or loss data."""
    blob = " ".join(f.get(k, "") for k in ("title", "abstract", "keywords"))
    if not (PLATFORM.search(blob) and COHERENCE.search(blob)):
        return 0
    return (2 * bool(STRONG.search(f.get("title", ""))) + len(STRONG.findall(blob))
            + 2 * bool(NUMBERS.search(f.get("abstract", ""))))


# ---------------------------------------------------------------- identifiers and keys

ARXIV_ID = r"(\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?/\d{7})"
ARXIV_RE = re.compile(r"(?:arxiv(?:\.org/(?:abs|pdf)/|[.:\s]\s*)|_eprint:\s*(?:arxiv:)?)" + ARXIV_ID, re.I)
STOPWORDS = {"a", "an", "the", "on", "of", "in", "for", "to", "and", "with", "by", "at", "from", "as", "is"}


def arxiv_id(f: dict) -> str:
    if f.get("eprint") and re.fullmatch(ARXIV_ID + r"(v\d+)?", f["eprint"]):
        return re.sub(r"v\d+$", "", f["eprint"])
    for k in ("doi", "url", "note", "journal"):
        m = ARXIV_RE.search(f.get(k, "").replace("\\_", "_"))
        if m:
            return m.group(1)
    return ""


def real_doi(f: dict) -> str:
    """The DOI of the published work, ignoring arXiv's own 10.48550 DOIs and Zotero URL debris."""
    d = f.get("doi", "").strip().lower()
    d = re.sub(r"^https?://(dx\.)?doi\.org/", "", d).rstrip("].")
    return "" if not d.startswith("10.") or d.startswith("10.48550/") else d


def arxiv_year(aid: str) -> int | None:
    m = re.match(r"(\d{2})\d{2}\.", aid) or re.search(r"/(\d{2})\d{5}$", aid)
    if not m:
        return None
    yy = int(m.group(1))
    return 1900 + yy if yy > 90 else 2000 + yy


def ascii_fold(s: str) -> str:
    s = re.sub(r"\\[a-zA-Z]+\s*|\\.", "", s)          # LaTeX accent and escape commands
    s = unicodedata.normalize("NFKD", s)
    return "".join(c for c in s if not unicodedata.combining(c))


def first_family(author: str) -> str:
    first = re.split(r"\s+and\s+", author.strip(), maxsplit=1)[0].strip()
    first = first.strip("{}")
    if "," in first:
        fam = first.split(",")[0]
        words = fam.split()
        # "Bland MP, Bahrami F, ..." style (PubMed): drop trailing initials
        if len(words) > 1 and re.fullmatch(r"[A-Z]{1,3}", words[-1]):
            fam = " ".join(words[:-1])
    else:
        words = first.split()
        fam = words[-1] if words else ""
    return re.sub(r"[^a-z]", "", ascii_fold(fam).lower())


def first_word(title: str) -> str:
    t = re.sub(r"\$[^$]*\$", " ", title)               # inline math
    t = ascii_fold(t.replace("{", "").replace("}", ""))
    for w in re.split(r"[\s\-:/]+", t):
        w = re.sub(r"[^A-Za-z0-9]", "", w)
        if w and w[0].isalpha() and w.lower() not in STOPWORDS:
            return w.lower()
    return ""


def earliest_year(f: dict, aid: str) -> int | None:
    years = [y for y in (arxiv_year(aid) if aid else None,) if y]
    m = re.search(r"\d{4}", f.get("year", ""))
    if m:
        years.append(int(m.group(0)))
    return min(years) if years else None


def norm_title(t: str) -> str:
    return re.sub(r"[^a-z0-9]", "", ascii_fold(t).lower())[:60]


def pdf_paths(f: dict) -> list[str]:
    out = []
    for att in re.split(r"(?<!\\);", f.get("file", "")):
        m = re.match(r"(.*?):(/.*):([\w.+-]+/[\w.+-]+)$", att.strip(), re.S)
        if m and m.group(3) == "application/pdf":
            out.append(m.group(2).replace("\\;", ";").replace("\\:", ":"))
    return out


# ---------------------------------------------------------------- Zotero reading and grouping

def read_zotero(path: Path) -> list[dict]:
    text = path.read_text(errors="replace")
    out = []
    for m in re.finditer(r"@(\w+)\s*\{\s*([^,\s]+)\s*,(.*?)\n\}", text, re.S):
        if m.group(1).lower() in ("comment", "string", "preamble"):
            continue
        f = _split_fields(m.group(3))
        aid = arxiv_id(f)
        out.append({"type": m.group(1).lower(), "zkey": m.group(2), "f": f, "doi": real_doi(f), "arxiv": aid,
                    "ntitle": norm_title(f.get("title", "")), "pdfs": pdf_paths(f)})
    return out


def group_zotero(entries: list[dict]) -> list[list[dict]]:
    """Merge Zotero duplicates of one work (shared DOI, arXiv ID or normalized title)."""
    parent = list(range(len(entries)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    seen: dict[str, int] = {}
    for i, e in enumerate(entries):
        for ident in (e["doi"] and "doi:" + e["doi"], e["arxiv"] and "ax:" + e["arxiv"],
                      len(e["ntitle"]) > 20 and "t:" + e["ntitle"]):
            if not ident:
                continue
            if ident in seen:
                parent[find(i)] = find(seen[ident])
            else:
                seen[ident] = i
    groups: dict[int, list[dict]] = {}
    for i, e in enumerate(entries):
        groups.setdefault(find(i), []).append(e)
    return list(groups.values())


def representative(group: list[dict]) -> dict:
    """The most complete Zotero copy: published DOI first, then arXiv ID, PDF, abstract, field count."""
    return max(group, key=lambda e: (bool(e["doi"]), bool(e["arxiv"]), bool(e["pdfs"]),
                                     bool(e["f"].get("abstract")), len(e["f"])))


# ---------------------------------------------------------------- Coherence Vault side

def load_qv() -> list[dict]:
    """Entries of bib/cvault.bib and bib/candidates.bib with their identifiers."""
    out = []
    for path, where in ((BIB_PATH, "cvault"), (CANDIDATES_PATH, "candidate")):
        if not path.exists():
            continue
        for e in read_bib(path)[1]:
            f = e["fields"]
            aid = arxiv_id(f)
            out.append({"key": e["key"], "where": where, "f": f, "doi": real_doi(f), "arxiv": aid,
                        "ntitle": norm_title(f.get("title", "")), "family": first_family(f.get("author", "")),
                        "year": earliest_year(f, aid), "zkey": f.get("qv_zotero_key", "")})
    return out


def match(group: list[dict], qv: list[dict]) -> tuple[str, str]:
    """(exact match key, possible match keys). Possible means same first author within a year."""
    zkeys = {e["zkey"] for e in group}
    ids = {("doi", e["doi"]) for e in group if e["doi"]} | {("ax", e["arxiv"]) for e in group if e["arxiv"]} \
        | {("t", e["ntitle"]) for e in group if len(e["ntitle"]) > 20}
    for q in qv:
        if q["zkey"] in zkeys or {("doi", q["doi"]), ("ax", q["arxiv"]), ("t", q["ntitle"])} & ids:
            return q["key"], ""
    possible = set()
    for e in group:
        fam, yr = first_family(e["f"].get("author", "")), earliest_year(e["f"], e["arxiv"])
        for q in qv:
            if fam and fam == q["family"] and yr and q["year"] and abs(yr - q["year"]) <= 1:
                possible.add(q["key"])
    return "", " ".join(sorted(possible))


def propose_key(e: dict, taken: set[str]) -> str:
    yr = earliest_year(e["f"], e["arxiv"])
    fam, word = first_family(e["f"].get("author", "")), first_word(e["f"].get("title", ""))
    if not (fam and yr and word):
        return ""
    base = f"{fam}{yr}{word}"
    key, n = base, 0
    while key in taken:
        key = base + "abcdefghijklmnopqrstuvwxyz"[n]
        n += 1
    return key


# ---------------------------------------------------------------- commands

COLS = ["include", "score", "match", "possible_match", "proposed_citekey", "has_pdf", "year", "first_author",
        "title", "doi", "arxiv", "journal", "zotero_keys"]


def cmd_triage(args, zot: list[dict]) -> int:
    qv = load_qv()
    taken = {q["key"] for q in qv}
    old = {}
    if TRIAGE_CSV.exists():
        with open(TRIAGE_CSV, newline="") as fh:
            for r in csv.DictReader(fh):
                if r.get("include", "").strip():
                    for z in r["zotero_keys"].split():
                        old[z] = r["include"].strip()
    rows = []
    for g in group_zotero(zot):
        s = max(score(e["f"]) for e in g)
        mark = next((old[e["zkey"]] for e in g if e["zkey"] in old), "")
        if s < args.min_score and not mark:
            continue
        rep = representative(g)
        exact, possible = match(g, qv)
        key = exact or propose_key(rep, taken)
        taken.add(key)
        f = rep["f"]
        rows.append({
            "include": mark, "score": s, "match": exact, "possible_match": possible,
            "proposed_citekey": "" if exact else key, "has_pdf": "yes" if any(e["pdfs"] for e in g) else "",
            "year": f.get("year", ""), "first_author": re.split(r"\s+and\s+", f.get("author", ""))[0][:40],
            "title": re.sub(r"[{}]", "", " ".join(f.get("title", "").split())),
            "doi": next((e["doi"] for e in g if e["doi"]), ""), "arxiv": next((e["arxiv"] for e in g if e["arxiv"]), ""),
            "journal": f.get("journal", ""), "zotero_keys": " ".join(e["zkey"] for e in sorted(g, key=lambda e: e is not rep)),
        })
    rows.sort(key=lambda r: (bool(r["match"]), -int(r["score"]), r["first_author"].lower()))
    LOG_DIR.mkdir(exist_ok=True)
    with open(TRIAGE_CSV, "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=COLS)
        w.writeheader()
        w.writerows(rows)
    new = [r for r in rows if not r["match"]]
    print(f"{len(zot)} Zotero entries, {len(rows)} works with score >= {args.min_score} or a mark")
    print(f"  already in Coherence Vault or candidates: {len(rows) - len(new)}")
    print(f"  new: {len(new)} ({sum(1 for r in new if r['possible_match'])} with a possible match to check, "
          f"{sum(1 for r in new if r['has_pdf'])} with a local PDF)")
    print(f"  marked include: {sum(1 for r in rows if r['include'].lower() in YES | {'new'})}")
    print(f"-> {TRIAGE_CSV}")
    return 0


YES = {"y", "yes", "1", "x", "true"}


def cmd_import(args, zot: list[dict]) -> int:
    wanted = set(filter(None, (args.keys or "").split(",")))
    forced: set[str] = set()
    if TRIAGE_CSV.exists():
        with open(TRIAGE_CSV, newline="") as fh:
            for r in csv.DictReader(fh):
                if r["include"].strip().lower() in YES | {"new"}:
                    wanted.add(r["zotero_keys"].split()[0])
                    if r["include"].strip().lower() == "new":
                        forced.add(r["zotero_keys"].split()[0])
    if not wanted:
        print(f"nothing to import: mark rows include=y in {TRIAGE_CSV} or pass --keys")
        return 0
    by_zkey = {}
    for g in group_zotero(zot):
        for e in g:
            by_zkey[e["zkey"]] = g
    missing = wanted - by_zkey.keys()
    for z in sorted(missing):
        print(f"  not in Zotero export: {z}")

    qv = load_qv()
    taken = {q["key"] for q in qv}
    header, cands = read_bib(CANDIDATES_PATH) if CANDIDATES_PATH.exists() else (CANDIDATES_HEADER, [])
    added, done = [], set()
    for z in sorted(wanted - missing):
        g = by_zkey[z]
        if id(g) in done:
            continue
        done.add(id(g))
        exact, possible = match(g, qv)
        if exact:
            print(f"  skip {z}: already present as {exact}")
            continue
        if possible and z not in forced:
            print(f"  skip {z}: possible match {possible}. Mark include=new if it is a distinct work")
            continue
        rep = representative(g)
        key = propose_key(rep, taken)
        if not key:
            print(f"  skip {z}: cannot form a citekey (author, year or title missing), fix it in Zotero")
            continue
        taken.add(key)
        f, doi = rep["f"], next((e["doi"] for e in g if e["doi"]), "")
        aid = next((e["arxiv"] for e in g if e["arxiv"]), "")
        fields = {"author": f.get("author", ""), "title": f.get("title", ""), "year": f.get("year", "")}
        if doi and f.get("journal") and "arxiv" not in f["journal"].lower():
            fields["journal"] = f["journal"]
        if doi:
            fields["doi"] = doi
        if aid:
            fields["eprint"], fields["archiveprefix"] = aid, "arXiv"
        fields.update({"qv_status": "published" if doi else "preprint", "qv_bib_status": "zotero_import_needs_crossref",
                       "qv_imported": TODAY, "qv_zotero_key": rep["zkey"]})
        e = {"type": "article" if doi else "misc", "key": key, "fields": {k: v for k, v in fields.items() if v}}
        cands.append(e)
        added.append(e)
        print(f"  + {key:<32} {'doi ' + doi if doi else 'arXiv ' + aid}")
    print(f"{len(added)} added to {CANDIDATES_PATH.relative_to(CANDIDATES_PATH.parents[1])}")
    if added and not args.dry_run:
        write_bib(header, cands, CANDIDATES_PATH)
        print("next: python scripts/sync_bib.py --bib bib/candidates.bib")
    return 0


def cmd_pdf(args, zot: list[dict]) -> int:
    target, ids = args.target, set()
    q = next((q for q in load_qv() if q["key"] == target), None)
    if q:
        ids = {("doi", q["doi"]), ("ax", q["arxiv"]), ("t", q["ntitle"]), ("z", q["zkey"])} - {("doi", ""), ("ax", ""), ("t", ""), ("z", "")}
    else:
        t = target.lower()
        ids = {("doi", real_doi({"doi": t})), ("ax", re.sub(r"^arxiv:|v\d+$", "", t)), ("z", target)}
    hits = []
    for g in group_zotero(zot):
        gids = {("doi", e["doi"]) for e in g} | {("ax", e["arxiv"]) for e in g} \
            | {("t", e["ntitle"]) for e in g if len(e["ntitle"]) > 20} | {("z", e["zkey"]) for e in g}
        if gids & ids:
            hits.extend(g)
    if not hits:
        print(f"no Zotero entry found for {target}")
        return 1
    for e in hits:
        f = e["f"]
        print(f"[{e['zkey']}] {f.get('journal', '') or e['type']} {f.get('year', '')}  {' '.join(f.get('title', '').split())[:90]}")
        for p in e["pdfs"] or ["(no PDF attached)"]:
            print(f"    {'' if p.startswith('(') or Path(p).exists() else '[missing] '}{p}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--zotero", default=os.environ.get("CVAULT_ZOTERO_BIB") or os.environ.get("QVAULT_ZOTERO_BIB"),
                    help="Zotero BibTeX export (default: $CVAULT_ZOTERO_BIB)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    t = sub.add_parser("triage")
    t.add_argument("--min-score", type=int, default=2)
    i = sub.add_parser("import")
    i.add_argument("--keys", help="comma-separated Zotero keys to import in addition to rows marked y")
    i.add_argument("--dry-run", action="store_true")
    p = sub.add_parser("pdf")
    p.add_argument("target", help="citekey, DOI, arXiv ID or Zotero key")
    args = ap.parse_args()
    if not args.zotero or not Path(args.zotero).exists():
        ap.error("pass --zotero /path/to/export.bib or set CVAULT_ZOTERO_BIB")
    zot = read_zotero(Path(args.zotero))
    return {"triage": cmd_triage, "import": cmd_import, "pdf": cmd_pdf}[args.cmd](args, zot)


if __name__ == "__main__":
    sys.exit(main())
