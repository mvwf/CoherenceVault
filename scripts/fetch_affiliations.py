#!/usr/bin/env python3
"""Fetch the authors and institutions of every paper from OpenAlex (https://openalex.org), an open catalogue.

For each source in data/build/qvault_sources.csv it asks OpenAlex for the work by DOI, or by the arXiv DOI
(10.48550/arXiv.<id>) when there is no journal DOI, and keeps what OpenAlex states and nothing else:

  data/people/authorships.csv   one row per author of a paper: position (first, middle, last), name, OpenAlex
                                author id, ORCID, and the institutions OpenAlex links to that authorship
  data/people/institutions.csv  each linked institution: name, ROR, country, type, city and coordinates as
                                OpenAlex's institution record gives them
  logs/affiliations_log.csv     every lookup, its URL and its outcome, so a rerun is auditable

No key and no email address are sent; requests go to the public API only. A paper OpenAlex does not find, or
finds under a different title, is logged and left out rather than guessed. Rerun to refresh:

    python scripts/fetch_affiliations.py            # all sources
    python scripts/fetch_affiliations.py KEY ...    # only these citekeys (their rows are replaced)
"""
from __future__ import annotations

import csv
import datetime as dt
import json
import re
import sys
import time
import urllib.parse
import urllib.request

from qvlib import ROOT

API = "https://api.openalex.org"
PEOPLE = ROOT / "data" / "people"
AUTH = PEOPLE / "authorships.csv"
INST = PEOPLE / "institutions.csv"
LOG = ROOT / "logs" / "affiliations_log.csv"
AUTH_COLS = ["citekey", "openalex_work", "position", "order", "author", "openalex_author", "orcid", "institutions", "institution_ids", "countries"]
INST_COLS = ["openalex_institution", "name", "ror", "country_code", "type", "city", "region", "latitude", "longitude"]
TODAY = dt.date.today().isoformat()


def get(url: str) -> dict | None:
    req = urllib.request.Request(url, headers={"User-Agent": "Q-Vault affiliation fetch (github.com/mvwf/MARQUIS_Q_VAULT)"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            time.sleep(2 ** attempt)
        except Exception:
            time.sleep(2 ** attempt)
    return None


def norm(t: str) -> str:
    return re.sub(r"[^a-z0-9]", "", re.sub(r"\$[^$]*\$|\\[a-z]+|[{}]", "", (t or "").lower()))


def read(path, cols):
    return list(csv.DictReader(open(path, encoding="utf-8"))) if path.exists() else []


def write(path, cols, rows):
    with open(path, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, cols, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def main(only: list[str]) -> None:
    PEOPLE.mkdir(parents=True, exist_ok=True)
    sources = list(csv.DictReader(open(ROOT / "data/build/qvault_sources.csv", encoding="utf-8")))
    if only:
        sources = [s for s in sources if s["citekey"] in only]
    keys = {s["citekey"] for s in sources}
    auth = [r for r in read(AUTH, AUTH_COLS) if r["citekey"] not in keys]
    inst = {r["openalex_institution"]: r for r in read(INST, INST_COLS)}
    log = read(LOG, None)
    for s in sources:
        tries = []
        if s["doi"]:
            tries.append(("doi", s["doi"]))
        if s["arxiv"]:
            tries.append(("arxiv", f"10.48550/arXiv.{re.sub(r'v[0-9]+$', '', s['arxiv'])}"))
        work, used, outcome = None, "", "not found"
        for kind, doi in tries:
            url = f"{API}/works/doi:{urllib.parse.quote(doi)}?select=id,doi,title,authorships"
            w = get(url)
            time.sleep(0.15)
            if not w:
                continue
            # a DOI should never point at another paper, but check the title anyway
            if norm(w.get("title"))[:40] != norm(s["title"])[:40]:
                outcome = f"title mismatch via {kind}: {w.get('title', '')[:80]}"
                continue
            work, used, outcome = w, url, f"found via {kind}"
            break
        log.append({"date": TODAY, "citekey": s["citekey"], "query": used or "; ".join(d for _, d in tries) or "no DOI or arXiv id",
                    "outcome": outcome, "authors": len(work["authorships"]) if work else 0})
        print(f"{s['citekey']}: {outcome}")
        if not work:
            continue
        n = len(work["authorships"])
        for i, a in enumerate(work["authorships"]):
            ins = a.get("institutions") or []
            for x in ins:
                if x.get("id") and x["id"] not in inst:
                    inst[x["id"]] = {"openalex_institution": x["id"], "name": x.get("display_name", ""), "ror": x.get("ror") or "",
                                     "country_code": x.get("country_code") or "", "type": x.get("type") or ""}
            auth.append({"citekey": s["citekey"], "openalex_work": work["id"],
                         "position": a.get("author_position") or ("first" if i == 0 else "last" if i == n - 1 else "middle"),
                         "order": i + 1, "author": a["author"].get("display_name", ""), "openalex_author": a["author"].get("id") or "",
                         "orcid": a["author"].get("orcid") or "", "institutions": " | ".join(x.get("display_name", "") for x in ins),
                         "institution_ids": " | ".join(x.get("id", "") for x in ins), "countries": " | ".join(a.get("countries") or [])})
    # city and coordinates come from each institution's own record
    for iid, r in inst.items():
        if r.get("latitude"):
            continue
        g = get(f"{API}/institutions/{iid.rsplit('/', 1)[-1]}?select=id,geo")
        time.sleep(0.15)
        geo = (g or {}).get("geo") or {}
        r.update({"city": geo.get("city") or "", "region": geo.get("region") or "",
                  "latitude": geo.get("latitude") if geo.get("latitude") is not None else "",
                  "longitude": geo.get("longitude") if geo.get("longitude") is not None else ""})
    auth.sort(key=lambda r: (r["citekey"], int(r["order"])))
    write(AUTH, AUTH_COLS, auth)
    write(INST, INST_COLS, sorted(inst.values(), key=lambda r: r["name"]))
    write(LOG, ["date", "citekey", "query", "outcome", "authors"], log)
    print(f"{len({r['citekey'] for r in auth})} papers with authors, {len(inst)} institutions")


if __name__ == "__main__":
    main(sys.argv[1:])
