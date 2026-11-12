#!/usr/bin/env python3
"""Record whether each paper's published version is openly licensed, from OpenAlex, in data/open_access.csv.

Readers want to know where they can read a paper for free, and curators need to know which published versions they
may check numbers against (CLAUDE.md rule 7 allows only openly licensed ones). OpenAlex lists every copy it knows of
a work with its version and license. A published version counts as open only when a location marked
`publishedVersion` carries a Creative Commons license. Free-to-read without a license ("bronze") is recorded but does
not count, because rule 7 needs a license.

    python scripts/open_access.py          # all of bib/cvault.bib, rewrites data/open_access.csv
    python scripts/open_access.py KEY ...  # only these papers, other rows kept

build.py turns the file into data/build/cvault_open_access.csv, and vor_queue.py uses it to say which
check_vor tasks can be done from open sources.
"""
from __future__ import annotations

import csv
import datetime as dt
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import openalex  # noqa: E402

OUT = ROOT / "data" / "open_access.csv"
COLS = ["citekey", "published_open", "license", "url", "oa_status", "date"]


def dois() -> dict:
    out = {}
    for b in re.split(r"\n(?=@)", (ROOT / "bib" / "cvault.bib").read_text(encoding="utf-8")):
        m = re.match(r"@\w+\{([^,]+),", b)
        d = re.search(r"^\s*doi\s*=\s*\{([^}]+)\}", b, re.M)
        if m and d and not d.group(1).lower().startswith("10.48550/"):
            out[m.group(1)] = d.group(1).strip().lower()
    return out


def main() -> None:
    want = dois()
    if len(sys.argv) > 1:
        want = {k: v for k, v in want.items() if k in sys.argv[1:]}
    by_doi = {}
    for w in openalex.works_by_ids(sorted(set(want.values())), "doi,open_access,locations"):
        by_doi[(w.get("doi") or "").replace("https://doi.org/", "").lower()] = w
    rows = {r["citekey"]: r for r in csv.DictReader(open(OUT, encoding="utf-8"))} if OUT.exists() else {}
    today = dt.date.today().isoformat()
    for k, d in want.items():
        w = by_doi.get(d)
        if not w:
            continue
        pub = [l for l in w.get("locations") or [] if l.get("version") == "publishedVersion"]
        cc = next((l for l in pub if str(l.get("license") or "").startswith("cc")), None)
        rows[k] = {"citekey": k, "published_open": "yes" if cc else "no", "license": (cc or {}).get("license") or "",
                   "url": (cc or {}).get("landing_page_url") or f"https://doi.org/{d}",
                   "oa_status": (w.get("open_access") or {}).get("oa_status") or "", "date": today}
    with open(OUT, "w", newline="", encoding="utf-8") as f:
        wr = csv.DictWriter(f, fieldnames=COLS)
        wr.writeheader()
        wr.writerows(sorted(rows.values(), key=lambda r: r["citekey"]))
    n = sum(r["published_open"] == "yes" for r in rows.values())
    print(f"{len(rows)} published papers, {n} with an openly licensed published version -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
