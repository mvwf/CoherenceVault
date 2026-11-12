#!/usr/bin/env python3
"""Add a suggested paper to the intake queue (bib/candidates.bib) from a DOI, arXiv ID or URL.

Usage:
  python scripts/suggest.py 10.1103/PhysRevX.13.041005 --by "A. Person" --note "per-device Qi table"
  python scripts/suggest.py arXiv:2102.10016 --dry-run
  python scripts/suggest.py --issue-body-env ISSUE_BODY --by @handle --issue 12 --json
      (reads the issue form text from an environment variable)

On GitHub, scripts/intake_batch.py calls suggest() for each new suggestion issue and collects the
papers in one pull request.

The paper is looked up on doi.org (Crossref or DataCite) and the arXiv API, checked against
bib/cvault.bib and bib/candidates.bib so that nothing is added twice, scored for relevance with the
same rules as the Zotero triage, and added with a provisional citekey. A person still decides whether
it is curated. Exit code 0 means added or already present, 2 means the identifier could not be resolved.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import sys
import urllib.error

from import_zotero import (CANDIDATES_HEADER, earliest_year, first_family, load_qv, match, norm_title, propose_key,
                           score)
from qvlib import CANDIDATES_PATH, read_bib, write_bib
import openalex  # noqa: E402
from sync_bib import arxiv_lookup, arxiv_search, crossref_bibtex

TODAY = dt.date.today().isoformat()
DOI_RE = re.compile(r"\b(10\.\d{4,9}/[^\s\"<>]+)", re.I)
NEW_ARXIV = re.compile(r"(?<![\d.])(\d{4}\.\d{4,5})(v\d+)?(?![\d])")
OLD_ARXIV = re.compile(r"\b([a-z-]+(?:\.[A-Z]{2})?/\d{7})(v\d+)?\b")


def parse_identifier(text: str) -> tuple[str, str]:
    """('doi'|'arxiv', id) from a DOI, an arXiv ID or a URL that contains one. ('', '') if none."""
    t = text.strip()
    m = re.search(r"arxiv\.org/(?:abs|pdf)/([^\s?#]+?)(?:\.pdf)?(?:[?#\s]|$)", t, re.I)
    if m:
        return "arxiv", re.sub(r"v\d+$", "", m.group(1))
    m = DOI_RE.search(t)
    if m:
        doi = m.group(1).rstrip(".,;)]").lower()
        if doi.startswith("10.48550/arxiv."):           # arXiv's own DOI
            return "arxiv", doi.split("arxiv.", 1)[1]
        return "doi", doi
    m = NEW_ARXIV.search(t) or OLD_ARXIV.search(t)
    if m:
        return "arxiv", m.group(1)
    return "", ""


def parse_issue_body(body: str) -> dict:
    """Fields of a GitHub issue form, which renders as '### Label' followed by the answer."""
    out, label = {}, None
    for line in body.splitlines():
        h = re.match(r"^###\s+(.*)$", line)
        if h:
            label = h.group(1).strip().lower()
            out[label] = ""
        elif label is not None:
            out[label] = (out[label] + "\n" + line).strip()
    return {k: ("" if v == "_No response_" else v) for k, v in out.items()}


def from_issue_form(body: str) -> tuple[str, str, str]:
    """(identifier text, note, suggester or '') from the body of a suggestion issue. The suggester is set
    only by issues opened from the Google Form (scripts/google_form), which carry a 'Suggested by' field."""
    form = parse_issue_body(body)
    parts = [form.get("what data does it report?", ""), form.get("anything else?", "")]
    if form.get("raw data or dataset link"):
        parts.append(f"Dataset: {form['raw data or dataset link']}")
    if form.get("are you an author?", "No") not in ("", "No"):
        parts.append(f"Author: {form['are you an author?']}")
    return form.get("doi, arxiv id or link", ""), " ".join(x for x in parts if x), form.get("suggested by", "")


def resolve(kind: str, ident: str) -> dict:
    """Bibliographic fields from doi.org and arXiv, plus 'abstract' when arXiv has one."""
    fields: dict[str, str] = {}
    abstract = ""
    if kind == "doi":
        etype, fields = crossref_bibtex(ident)
        fields["doi"] = ident
        fields["_type"] = etype
        # A collaboration listed first ("Google Quantum AI and Chen, Zijun and ...") leaves a dangling "and".
        fields["author"] = re.sub(r"^\s*and\s+", "", fields.get("author", ""))
        # OpenAlex first: it lists the arXiv copy of most published papers and is not throttled like arXiv search.
        try:
            work = openalex.work_by_doi(ident) or {}
        except (urllib.error.URLError, ValueError):
            work = {}
        abstract = openalex.abstract(work)
        aid = openalex.arxiv_from_locations(work)
        if aid:
            fields["eprint"], fields["archiveprefix"] = aid, "arXiv"
        else:
            ax, exact = arxiv_search(fields.get("title", ""), fields.get("author", ""))
            if ax and exact:
                fields["eprint"], fields["archiveprefix"] = ax["id"], "arXiv"
    else:
        ax = arxiv_lookup(ident)
        if not ax:
            raise LookupError(f"arXiv has no entry {ident}")
        fields = {"title": ax["title"], "author": " and ".join(ax["authors"]), "eprint": ax["id"],
                  "archiveprefix": "arXiv"}
        abstract = ax.get("summary", "")
        if ax.get("doi"):
            try:
                etype, pub = crossref_bibtex(ax["doi"].lower())
                fields.update({k: v for k, v in pub.items() if k in ("author", "title", "journal", "volume", "pages",
                                                                       "year", "publisher")})
                fields["doi"], fields["_type"] = ax["doi"].lower(), etype
            except (urllib.error.URLError, ValueError):
                fields["doi"] = ax["doi"].lower()
        m = re.match(r"(\d{2})\d{2}\.", ax["id"])
        fields.setdefault("year", str(2000 + int(m.group(1))) if m else "")
    fields["_abstract"] = abstract
    return fields


def suggest(text: str, by: str, note: str, issue: str, dry_run: bool) -> dict:
    kind, ident = parse_identifier(text)
    if not kind:
        return {"status": "unresolved", "message": f"no DOI or arXiv ID found in {text!r}"}
    try:
        f = resolve(kind, ident)
    except (urllib.error.URLError, LookupError, ValueError) as err:
        return {"status": "unresolved", "message": f"could not look up {kind} {ident}: {err}"}
    aid = f.get("eprint", "")
    doi = f.get("doi", "")
    cand = {"zkey": None, "doi": doi,   # None, because records without a Zotero key have zkey ""
            "arxiv": aid, "ntitle": norm_title(f.get("title", "")), "f": f}
    qv = load_qv()
    exact, possible = match([cand], qv)
    if exact:
        where = next(q["where"] for q in qv if q["key"] == exact)
        state = "has a record in data/sources" if where == "cvault" else "is already in the intake queue"
        return {"status": "present", "key": exact, "where": where,
                "message": f"already in Coherence Vault: {exact} {state}", "title": f.get("title", "")}
    key = propose_key({"f": f, "arxiv": aid}, {q["key"] for q in qv})
    if not key:
        return {"status": "unresolved", "message": "could not form a citekey (author, year or title missing)"}
    relevance = score({"title": f.get("title", ""), "abstract": f.get("_abstract", "")})
    fields = {k: v for k, v in f.items() if not k.startswith("_") and v}
    fields.update({
        "qv_status": "published" if doi else "preprint",
        "qv_bib_status": f"crossref_verified_{TODAY}" if "_type" in f else "arxiv_metadata_only",
        "qv_suggested": TODAY,
        "qv_suggested_by": by or "unknown",
        "qv_relevance_score": str(relevance),
    })
    if note:
        fields["qv_suggestion_note"] = " ".join(note.split())[:300].replace("{", "(").replace("}", ")")
    if issue:
        fields["qv_suggestion_issue"] = str(issue)
    if possible:
        fields["qv_possible_match"] = possible
    entry = {"type": f.get("_type", "article" if doi else "misc"), "key": key, "fields": fields}
    if not dry_run:
        header, cands = read_bib(CANDIDATES_PATH) if CANDIDATES_PATH.exists() else (CANDIDATES_HEADER, [])
        write_bib(header, cands + [entry], CANDIDATES_PATH)
    msg = f"added {key} to bib/candidates.bib" if not dry_run else f"would add {key}"
    if possible:
        msg += f". Possible match with {possible} (same first author within a year), check it is a distinct work"
    if relevance == 0:
        msg += ". The title and abstract do not look like superconducting-circuit coherence data, check scope"
    return {"status": "added" if not dry_run else "dry_run", "key": key, "title": fields.get("title", ""),
            "doi": doi, "arxiv": aid, "relevance": relevance, "possible_match": possible, "message": msg,
            "year_earliest": earliest_year(fields, aid), "first_author": first_family(fields.get("author", ""))}


def reply(res: dict) -> str:
    """Markdown comment for the suggestion issue."""
    if res["status"] == "present":
        state = ("already has a Coherence Vault record" if res.get("where") == "cvault"
                 else "is already in the intake queue (bib/candidates.bib)")
        return (f"Thanks! This paper {state} as `{res['key']}`, so nothing was added. "
                "If you meant a different paper, edit the identifier above and the check runs again.")
    if res["status"] == "unresolved":
        return (f"Thanks! The paper could not be looked up: {res['message']}. Please edit the issue with a DOI "
                "(for example `10.1103/PhysRevX.13.041005`) or an arXiv ID (for example `2301.07848`).")
    lines = [f"Thanks! **{res['title']}** was added to the intake batch as `{res['key']}`. A curator accepts the "
             "batch by merging its pull request, or drops this paper by adding the label `reject` to this issue."]
    if res.get("possible_match"):
        lines.append(f"A curator will check it is not the same work as `{res['possible_match']}` (same first author "
                     "within a year).")
    if not res.get("relevance"):
        lines.append("The title and abstract did not mention coherence or loss, so a curator will check it is in scope.")
    lines.append("Once the pull request is merged, the paper waits in `logs/vor_queue.csv` as a `new_source` task "
                 "until its numbers are extracted with `/curate`.")
    return "\n\n".join(lines) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("identifier", nargs="?", help="DOI, arXiv ID, or a URL containing one")
    ap.add_argument("--by", default="", help="who suggested it (name or @github-handle)")
    ap.add_argument("--note", default="", help="what data the paper has, in a sentence")
    ap.add_argument("--issue", default="", help="GitHub issue number the suggestion came from")
    ap.add_argument("--issue-body-env", help="read identifier and note from an issue form in this env variable")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--json", action="store_true", help="print the result as JSON")
    ap.add_argument("--reply-out", help="write a Markdown reply for the suggestion issue to this file")
    a = ap.parse_args()
    text, note, by = a.identifier or "", a.note, a.by
    if a.issue_body_env:
        text, note, form_by = from_issue_form(os.environ.get(a.issue_body_env, ""))
        by = form_by or by
    res = suggest(text, by, note, a.issue, a.dry_run)
    print(json.dumps(res) if a.json else res["message"])
    if a.reply_out:
        with open(a.reply_out, "w") as fh:
            fh.write(reply(res))
    return 2 if res["status"] == "unresolved" else 0


if __name__ == "__main__":
    sys.exit(main())
