#!/usr/bin/env python3
"""Find which Coherence Vault papers cite which, from open citation indexes, and write data/citations/edges.csv.

For every entry in the bibliography this looks up the paper's reference list by its DOI and its arXiv ID in
OpenAlex (open, CC0 metadata) and, as a second source for preprints that OpenAlex lists without references, in the
Semantic Scholar Graph API. An edge citing -> cited is kept only when both papers are in Coherence Vault. Each edge records
which index reported it (openalex, semanticscholar or both), so a reviewer can see how solid it is.

    python scripts/citations.py                      # bib/cvault.bib, writes data/citations/edges.csv
    python scripts/citations.py --bib a.bib --bib b.bib   # several bibliographies (union of their entries)
    python scripts/citations.py --offline            # rebuild edges from the cached API answers only

The raw API answers are cached in data/citations/cache/ (one JSON file per index), so a rerun only asks about new
papers and the edges can be rebuilt without the network. No contact details are sent with the requests.
It also writes data/citations/counts.csv, each paper's total citation count in OpenAlex and in Semantic Scholar (with
the date, because counts grow). build.py turns both into data/build/cvault_citations.csv and cvault_citation_counts.csv.
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "citations"
UA = {"User-Agent": "citation-graph-script/1.0"}   # generic client name: no project, repository or contact details


def read_bib(paths):
    out = {}
    for p in paths:
        for e in re.split(r"\n(?=@)", Path(p).read_text(encoding="utf-8")):
            m = re.match(r"@\w+\{([^,]+),", e)
            if not m:
                continue
            f = lambda k: (re.search(rf"^\s*{k}\s*=\s*\{{(.*?)\}},?\s*$", e, re.M | re.I) or [None, ""])[1].strip()
            doi = f("doi").lower().removeprefix("https://doi.org/")
            arx = re.sub(r"v\d+$", "", f("eprint")).lower()
            out[m.group(1)] = {"doi": doi, "arxiv": arx}
    return out


def get(url, data=None, tries=6):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=json.dumps(data).encode() if data is not None else None,
                                         headers={**UA, **({"Content-Type": "application/json"} if data is not None else {})})
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and i < tries - 1:
                time.sleep(5 * 2 ** i); continue
            if e.code == 404:
                return None
            raise
        except (urllib.error.URLError, TimeoutError):
            if i < tries - 1:
                time.sleep(5 * 2 ** i); continue
            raise


def norm_doi(d):
    return (d or "").lower().removeprefix("https://doi.org/")


def openalex(bib, cache):
    """cache: {doi: {"id": W.., "refs": [W..]} or None}. Asks about every DOI and arXiv DOI not cached yet."""
    want = set()
    for b in bib.values():
        if b["doi"]:
            want.add(b["doi"])
        if b["arxiv"]:
            want.add(f"10.48550/arxiv.{b['arxiv']}")
    todo = sorted(d for d in want - set(cache) if "/" in d)
    for i in range(0, len(todo), 40):
        chunk = todo[i:i + 40]
        filt = "doi:" + "|".join(urllib.parse.quote(d, safe="/") for d in chunk)
        url = f"https://api.openalex.org/works?filter={filt}&select=id,doi,referenced_works&per-page=50"
        res = get(url) or {"results": []}
        found = {norm_doi(w.get("doi")): w for w in res.get("results", [])}
        for d in chunk:
            w = found.get(d)
            cache[d] = {"id": w["id"].rsplit("/", 1)[-1], "refs": [r.rsplit("/", 1)[-1] for r in w.get("referenced_works", [])]} if w else None
        print(f"openalex {min(i + 40, len(todo))}/{len(todo)}", flush=True)
        time.sleep(1)
    return cache


def semanticscholar(bib, cache):
    """cache: {"DOI:x" or "ARXIV:y": {"refs": [{"doi":..,"arxiv":..}]} or None}."""
    ids = []
    for b in bib.values():
        if b["arxiv"]:
            ids.append(f"ARXIV:{b['arxiv']}")
        elif b["doi"]:
            ids.append(f"DOI:{b['doi']}")
    todo = [x for x in ids if x not in cache]
    for i in range(0, len(todo), 100):
        chunk = todo[i:i + 100]
        res = get("https://api.semanticscholar.org/graph/v1/paper/batch?fields=references.externalIds", {"ids": chunk}) or []
        for x, p in zip(chunk, res):
            if p is None:
                cache[x] = None
                continue
            refs = []
            for r in p.get("references") or []:
                ex = r.get("externalIds") or {}
                refs.append({"doi": norm_doi(ex.get("DOI")), "arxiv": (ex.get("ArXiv") or "").lower()})
            cache[x] = {"refs": refs}
        print(f"semanticscholar {min(i + 100, len(todo))}/{len(todo)}", flush=True)
        time.sleep(3)
    return cache


def edges(bib, oa, s2):
    # identifiers -> citekey
    by_doi = {}
    by_arxiv = {}
    by_oa = {}
    for k, b in bib.items():
        if b["doi"]:
            by_doi[b["doi"]] = k
        if b["arxiv"]:
            by_arxiv[b["arxiv"]] = k
            by_doi[f"10.48550/arxiv.{b['arxiv']}"] = k
    for d, w in oa.items():
        if w and d in by_doi:
            by_oa[w["id"]] = by_doi[d]
    found = {}
    for k, b in bib.items():
        for d in (b["doi"], f"10.48550/arxiv.{b['arxiv']}" if b["arxiv"] else ""):
            w = oa.get(d) if d else None
            for r in (w or {}).get("refs", []):
                c = by_oa.get(r)
                if c and c != k:
                    found.setdefault((k, c), set()).add("openalex")
        x = s2.get(f"ARXIV:{b['arxiv']}") if b["arxiv"] else s2.get(f"DOI:{b['doi']}")
        for r in (x or {}).get("refs", []):
            c = by_doi.get(r["doi"]) or by_arxiv.get(re.sub(r"v\d+$", "", r["arxiv"]))
            if c and c != k:
                found.setdefault((k, c), set()).add("semanticscholar")
    return found


def counts(bib, use_s2=True):
    """Total citation counts, which change over time, so they are fetched fresh: {citekey: (openalex, semanticscholar)}.

    OpenAlex lists a preprint and its published version as separate works, so the larger of the two counts is used
    (adding them would count a paper that cites both twice). Semantic Scholar merges versions itself."""
    oa = {}
    dois = {}
    for k, b in bib.items():
        for d in (b["doi"], f"10.48550/arxiv.{b['arxiv']}" if b["arxiv"] else ""):
            if d:
                dois[d] = k
    todo = sorted(dois)
    for i in range(0, len(todo), 40):
        chunk = todo[i:i + 40]
        filt = "doi:" + "|".join(urllib.parse.quote(d, safe="/") for d in chunk)
        res = get(f"https://api.openalex.org/works?filter={filt}&select=doi,cited_by_count&per-page=50") or {"results": []}
        for w in res.get("results", []):
            k = dois.get(norm_doi(w.get("doi")))
            if k:
                oa[k] = max(oa.get(k, 0), w.get("cited_by_count") or 0)
        time.sleep(1)
    s2 = {}
    ids = [(k, f"ARXIV:{b['arxiv']}" if b["arxiv"] else f"DOI:{b['doi']}") for k, b in bib.items() if b["arxiv"] or b["doi"]] if use_s2 else []
    for i in range(0, len(ids), 400):
        chunk = ids[i:i + 400]
        try:
            res = get("https://api.semanticscholar.org/graph/v1/paper/batch?fields=citationCount", {"ids": [x for _, x in chunk]}) or []
        except urllib.error.HTTPError as e:      # throttled: keep the counts already on file for these papers
            print(f"semanticscholar counts skipped ({e.code}); earlier counts are kept", flush=True)
            break
        for (k, _), p in zip(chunk, res):
            if p:
                s2[k] = p.get("citationCount")
        time.sleep(3)
    return {k: (oa.get(k), s2.get(k)) for k in bib}


def references(bib, oa, s2):
    """Length of each paper's full reference list: {citekey: n}. OpenAlex may hold the preprint and the published
    version as two works with different lists, so the longest list is used, and likewise against Semantic Scholar."""
    out = {}
    for k, b in bib.items():
        lists = [(oa.get(d) or {}).get("refs") or [] for d in (b["doi"], f"10.48550/arxiv.{b['arxiv']}" if b["arxiv"] else "") if d]
        x = s2.get(f"ARXIV:{b['arxiv']}") if b["arxiv"] else s2.get(f"DOI:{b['doi']}")
        lists.append((x or {}).get("refs") or [])
        out[k] = max(len(l) for l in lists)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bib", action="append")
    ap.add_argument("--offline", action="store_true")
    ap.add_argument("--no-s2", action="store_true", help="skip Semantic Scholar")
    o = ap.parse_args()
    bib = read_bib(o.bib or [ROOT / "bib" / "cvault.bib"])
    (OUT / "cache").mkdir(parents=True, exist_ok=True)
    oa_p, s2_p = OUT / "cache" / "openalex.json", OUT / "cache" / "semanticscholar.json"
    oa = json.loads(oa_p.read_text()) if oa_p.exists() else {}
    s2 = json.loads(s2_p.read_text()) if s2_p.exists() else {}
    if not o.offline:
        oa = openalex(bib, oa); oa_p.write_text(json.dumps(oa, sort_keys=True, indent=0))
        if not o.no_s2:
            s2 = semanticscholar(bib, s2); s2_p.write_text(json.dumps(s2, sort_keys=True, indent=0))
    # keep edges for papers outside this run's bibliography (another branch's papers) by merging with the old file
    old = {}
    ep = OUT / "edges.csv"
    if ep.exists():
        for r in csv.DictReader(ep.open()):
            if r["citing"] not in bib:
                old[(r["citing"], r["cited"])] = set(r["source"].split("+"))
    found = {**old, **edges(bib, oa, s2)}
    with ep.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["citing", "cited", "source"])
        for (a, b), src in sorted(found.items()):
            w.writerow([a, b, "+".join(sorted(src))])
    import datetime
    today = datetime.date.today().isoformat()
    cp = OUT / "counts.csv"
    old_counts = {r["citekey"]: r for r in csv.DictReader(cp.open())} if cp.exists() else {}
    if not o.offline:
        for k, (a, b) in counts(bib, use_s2=not o.no_s2).items():
            prev = old_counts.get(k, {})
            if b is None and prev.get("semanticscholar") not in (None, ""):
                b = prev["semanticscholar"]           # Semantic Scholar not asked or throttled: keep its last count
            old_counts[k] = {**prev, "citekey": k, "openalex": a if a is not None else "", "semanticscholar": b if b is not None else "", "date": today}
    # how many works each paper cites in total, from the cached reference lists (the larger of the two indexes)
    for k, n in references(bib, oa, s2).items():
        if k in old_counts and n:
            old_counts[k]["reference_count"] = n
    with cp.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["citekey", "openalex", "semanticscholar", "reference_count", "date"], extrasaction="ignore")
        w.writeheader()
        w.writerows(sorted(({"reference_count": "", **r} for r in old_counts.values()), key=lambda r: r["citekey"]))
    cov = sum(1 for k, b in bib.items() if any((oa.get(d) or {}).get("refs") for d in (b["doi"], f"10.48550/arxiv.{b['arxiv']}")) or
              ((s2.get(f"ARXIV:{b['arxiv']}") if b["arxiv"] else s2.get(f"DOI:{b['doi']}")) or {}).get("refs"))
    print(f"{len(bib)} papers, {cov} with a reference list, {len(found)} citation links inside Coherence Vault -> {ep.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
