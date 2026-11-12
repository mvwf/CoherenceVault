#!/usr/bin/env python3
"""List recent arXiv papers that may hold superconducting-circuit coherence data, for a person to triage.

Usage:
  python scripts/watch_arxiv.py --days 7                      # Markdown digest on stdout
  python scripts/watch_arxiv.py --days 7 --out digest.md      # the weekly workflow posts this as an issue

Harvests every new quant-ph and cond-mat.supr-con submission through arXiv's OAI-PMH interface, scores
title and abstract with the same rules as the Zotero triage, and drops papers already in bib/cvault.bib or bib/candidates.bib. Nothing is
added to the bibliography. Each listed paper links to the suggestion form with its arXiv ID filled in,
so accepting it is one click and a submit, which then runs scripts/suggest.py through the workflow.
"""
from __future__ import annotations

import argparse
import datetime as dt
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

from import_zotero import PLATFORM, load_qv, match, norm_title, score
from sync_bib import SSL_CTX, UA

REPO = "mvwf/MARQUIS_Q_VAULT"
FORM = f"https://github.com/{REPO}/issues/new?template=suggest-paper.yml&labels=paper-suggestion"
OAI = "https://oaipmh.arxiv.org/oai"
NS = {"o": "http://www.openarchives.org/OAI/2.0/", "ax": "http://arxiv.org/OAI/arXiv/"}
# OAI-PMH sets are whole archives. Keep records listed in one of these categories.
SETS = {"physics:quant-ph": {"quant-ph"}, "physics:cond-mat": {"cond-mat.supr-con"}}


def oai_get(url: str, tries: int = 5) -> str:
    """One OAI-PMH request. The server can take over a minute to start a harvest and answers 503 with
    Retry-After when it wants clients to slow down, so both are retried instead of failing the run."""
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=180, context=SSL_CTX) as r:
                return r.read().decode("utf-8", errors="replace")
        except urllib.error.HTTPError as err:
            if err.code not in (429, 503) or attempt == tries - 1:
                raise
            wait = int(err.headers.get("Retry-After") or 30)
        except TimeoutError:
            if attempt == tries - 1:
                raise
            wait = 30
        print(f"OAI-PMH busy, retrying in {wait} s", file=sys.stderr)
        time.sleep(min(wait, 300))
    raise RuntimeError("unreachable")


def _record(r: ET.Element) -> dict | None:
    m = r.find(".//ax:arXiv", NS)
    if m is None:
        return None
    authors = []
    for a in m.findall("ax:authors/ax:author", NS):
        authors.append(" ".join(filter(None, (a.findtext("ax:forenames", default="", namespaces=NS),
                                              a.findtext("ax:keyname", default="", namespaces=NS)))))
    return {"id": m.findtext("ax:id", default="", namespaces=NS),
            "title": " ".join(m.findtext("ax:title", default="", namespaces=NS).split()),
            "summary": " ".join(m.findtext("ax:abstract", default="", namespaces=NS).split()),
            "authors": authors, "doi": m.findtext("ax:doi", default="", namespaces=NS),
            "categories": m.findtext("ax:categories", default="", namespaces=NS).split(),
            "published": m.findtext("ax:created", default="", namespaces=NS)}


def fetch(days: int) -> list[dict]:
    """Every new submission in the watched categories over the last `days` days, through OAI-PMH.

    The arXiv search API was tried first and missed most recent papers, because its index is partial
    and lags by days. OAI-PMH returns every record changed since a date. Records of older papers that
    were only revised are dropped by requiring an ID from the window's months (YYMM.NNNNN).
    """
    since = dt.date.today() - dt.timedelta(days=days)
    months = {f"{d:%y%m}" for d in (since + dt.timedelta(n) for n in range(days + 1))}
    seen, out = set(), []
    for oai_set, cats in SETS.items():
        params = {"verb": "ListRecords", "metadataPrefix": "arXiv", "set": oai_set, "from": since.isoformat()}
        while True:
            root = ET.fromstring(oai_get(f"{OAI}?{urllib.parse.urlencode(params)}"))
            for r in root.findall(".//o:record", NS):
                rec = _record(r)
                if (rec and rec["id"] not in seen and rec["id"][:4] in months
                        and cats & set(rec["categories"])):
                    seen.add(rec["id"])
                    out.append(rec)
            tok = root.find(".//o:resumptionToken", NS)
            if tok is None or not (tok.text or "").strip():
                break
            params = {"verb": "ListRecords", "resumptionToken": tok.text.strip()}
            time.sleep(3)                                 # arXiv asks for at least 3 s between calls
        time.sleep(3)
    return out


def digest(papers: list[dict], days: int, min_score: int) -> tuple[str, int]:
    """Markdown digest. Papers scoring min_score or more are listed with a suggest link. Every other paper
    about a superconducting circuit is listed by title in a collapsed section, because the score is a
    keyword count and misses papers whose coherence data sit in a supplement."""
    qv = load_qv()
    rows, rest = [], []
    for ax in papers:
        aid = ax["id"]
        cand = {"zkey": None, "doi": (ax.get("doi") or "").lower(), "arxiv": aid,
                "ntitle": norm_title(ax["title"]), "f": {"author": " and ".join(ax["authors"]), "title": ax["title"]}}
        exact, possible = match([cand], qv)
        if exact:
            continue
        s = score({"title": ax["title"], "abstract": ax.get("summary", "")})
        if s >= min_score:
            rows.append((s, aid, ax, possible))
        elif PLATFORM.search(ax["title"] + " " + ax.get("summary", "")):
            rest.append((aid, ax))
    rows.sort(key=lambda r: (-r[0], r[1]))
    today = dt.date.today().isoformat()
    suggest = lambda aid: FORM + "&" + urllib.parse.urlencode({"title": f"Suggest arXiv:{aid}",
                                                                "identifier": f"arXiv:{aid}"})
    lines = [f"New arXiv submissions in quant-ph and cond-mat.supr-con for the {days} days up to {today}: "
             f"{len(papers)} in total, {len(rows) + len(rest)} about superconducting circuits and not in Coherence Vault yet. "
             f"{len(rows)} mention coherence or loss and are listed first.", "",
             "Click **suggest** to open the suggestion form with the arXiv ID filled in. Submitting it adds the "
             "paper to the intake queue through a pull request. The bold number is a keyword score that only "
             "orders the list.", ""]
    for s, aid, ax, possible in rows:
        authors = ", ".join(ax["authors"][:3]) + (" et al." if len(ax["authors"]) > 3 else "")
        extra = f" Possible match with `{possible}`." if possible else ""
        lines.append(f"- **{s}** [{ax['title']}](https://arxiv.org/abs/{aid}) ({authors}). "
                     f"[suggest]({suggest(aid)}){extra}")
    if not rows:
        lines.append("No submission mentioned coherence or loss this time.")
    if rest:
        lines += ["", f"<details><summary>{len(rest)} other superconducting-circuit papers (check for data in "
                      "supplements)</summary>", ""]
        lines += [f"- [{ax['title']}](https://arxiv.org/abs/{aid}) [suggest]({suggest(aid)})"
                  for aid, ax in sorted(rest)]
        lines += ["", "</details>"]
    return "\n".join(lines) + "\n", len(rows) + len(rest)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--days", type=int, default=7)
    ap.add_argument("--min-score", type=int, default=1)
    ap.add_argument("--out", help="write the Markdown digest here instead of stdout")
    a = ap.parse_args()
    text, n = digest(fetch(a.days), a.days, a.min_score)
    if a.out:
        with open(a.out, "w") as fh:
            fh.write(text)
        print(f"{n} papers -> {a.out}")
    else:
        print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
