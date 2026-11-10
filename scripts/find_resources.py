#!/usr/bin/env python3
"""Find the data, code and design files each paper points to, and propose `resources` entries for its record.

Two sources, both read by code:
* DataCite: Zenodo, figshare and university repositories register datasets and software with a link to the paper
  they supplement. Only a Dataset or Software record whose relation to the paper is IsSupplementTo,
  IsDocumentedBy or IsDescribedBy counts, so citing reports and figure images are left out.
* The paper's open arXiv PDF: repository links (Zenodo, figshare, Dryad, OSF, GitHub, GitLab, institutional data DOIs)
  in sentences about data or code, and data availability statements that say the files are available on request.

    python scripts/find_resources.py --pdfs DIR            # write .intake/resources_proposals.csv for review
    python scripts/find_resources.py --pdfs DIR --write    # also add the new entries to the records
    python scripts/find_resources.py --apply FILE          # add the rows of a reviewed proposals file (edit it first)

DIR holds arXiv PDFs named <id>v<N>.pdf (scripts/paperkit.py fetch). Descriptions are written by the script in its
own words, and the context sentence it found stays in the proposals file (never committed) for the reviewer.
An entry is added only when the record has no resource with the same URL (or, for on-request entries, no on-request
entry of the same kind).
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
UA = {"User-Agent": "citation-graph-script/1.0"}
OUT = ROOT / ".intake" / "resources_proposals.csv"

REPO = re.compile(r"(?:https?://)?(?:www\.)?("
                  r"zenodo\.org/(?:records?|record)/\d+|doi\.org/10\.5281/zenodo\.\d+|10\.5281/zenodo\.\d+|"
                  r"figshare\.com/[\w/.-]+|doi\.org/10\.6084/m9\.figshare\.[\d.v]+|10\.6084/m9\.figshare\.[\d.v]+|"
                  r"datadryad\.org/[\w/.:-]+|10\.5061/dryad\.\w+|osf\.io/\w{4,6}|"
                  r"github\.com/[\w-]+/[\w.-]+|gitlab\.com/[\w-]+/[\w.-]+|"
                  r"doi\.org/10\.6082/[\w.-]+|10\.6082/[\w.-]+|doi\.org/10\.4121/[\w.-]+|10\.4121/[\w.-]+|"
                  r"data\.4tu\.nl/[\w/.-]+|doi\.org/10\.3929/ethz-[\w-]+|10\.3929/ethz-[\w-]+)", re.I)
# Tools a paper uses, not files of its own.
THIRD_PARTY = re.compile(r"github\.com/(qutip|scqubits|qiskit|qiskit-community|Qiskit|sebastianprobst|"
                         r"openquantumhardware|scikit-rf|lmfit|qucat|zlatko-minev|pyEPR|aws-cqc|"
                         r"KQCircuits|iqm-finland|gdsfactory|flexcompute|qiboteam|quantify-os|QCoDeS|"
                         r"microsoft/Qcodes|ArtiQ|m-labs|qkitgroup|labscript-suite|Qcodes)\b", re.I)
ABOUT = re.compile(r"\b(data|dataset|code|codes|scripts?|software|layout|gds|design files?|available|repository|"
                   r"deposited|source files|notebooks?)\b", re.I)
ON_REQUEST = re.compile(r"(data|code|codes|files)[^.]{0,120}?(available|provided|obtained)[^.]{0,80}?"
                        r"(on|upon) (reasonable )?request", re.I)
STATEMENT = re.compile(r"(data|code) availability", re.I)


def bib() -> dict:
    out = {}
    for b in re.split(r"\n(?=@)", (ROOT / "bib" / "qvault.bib").read_text(encoding="utf-8")):
        m = re.match(r"@\w+\{([^,]+),", b)
        if m:
            f = lambda k: (re.search(rf"^\s*{k}\s*=\s*\{{(.*?)\}},?\s*$", b, re.M | re.I) or [None, ""])[1].strip()
            out[m.group(1)] = {"doi": f("doi").lower(), "arxiv": re.sub(r"v\d+$", "", f("eprint"))}
    return out


def kind_of(url: str, ctx: str) -> str:
    c = ctx.lower()
    if re.search(r"\bgds|layout|mask|design files?", c):
        return "layout"
    if not re.search(r"github|gitlab", url, re.I):      # a data repository holds data unless it says otherwise
        return "analysis_code" if re.search(r"\b(code|scripts?|notebooks?)\b", c) and not re.search(r"\bdata\b", c) else "raw_data"
    if re.search(r"simulat|hfss|sonnet|comsol", c):
        return "simulation"
    if re.search(r"github|gitlab", url) or re.search(r"\bcode|script|notebook|software", c):
        return "analysis_code"
    return "raw_data"


def norm_url(u: str) -> str:
    u = u.rstrip(".,;)").replace("http://", "https://")
    if re.match(r"10\.\d{4,}/", u):
        u = "doi.org/" + u
    return u if u.startswith("https://") else "https://" + u


def host_name(url: str) -> str:
    for h, n in (("zenodo", "Zenodo"), ("10.5281", "Zenodo"), ("figshare", "figshare"), ("10.6084", "figshare"),
                 ("dryad", "Dryad"), ("10.5061", "Dryad"), ("osf.io", "OSF"), ("github", "GitHub"), ("gitlab", "GitLab"),
                 ("10.6082", "the University of Chicago Knowledge repository"), ("10.4121", "4TU.ResearchData"),
                 ("4tu", "4TU.ResearchData"), ("ethz", "the ETH Research Collection")):
        if h in url.lower():
            return n
    return "a public repository"


def describe(kind: str, host: str) -> str:
    if kind == "other":
        return f"The publisher's supplementary material, hosted on {host}"
    return {"raw_data": f"Measured data behind the paper's figures, deposited on {host}",
            "analysis_code": f"Code repository on {host} linked from the paper",
            "layout": f"Chip layout or design files on {host}",
            "simulation": f"Simulation files on {host}"}[kind]


def datacite(ident: str) -> list[dict]:
    q = urllib.parse.quote(f'relatedIdentifiers.relatedIdentifier:"{ident}"')
    try:
        with urllib.request.urlopen(urllib.request.Request(f"https://api.datacite.org/dois?query={q}&page[size]=25", headers=UA), timeout=60) as r:
            data = json.load(r).get("data", [])
    except Exception:
        return []
    out, titles = [], set()
    for x in data:
        at = x["attributes"]
        typ = (at.get("types") or {}).get("resourceTypeGeneral")
        rel = [r for r in at.get("relatedIdentifiers") or [] if ident.lower() in str(r.get("relatedIdentifier", "")).lower()]
        title = (at.get("titles") or [{}])[0].get("title", "")
        own = re.search(r"\b(source data|data for|data (and|&) code|code for|dataset for|data supporting|"
                        r"supplementary data|replication|accompanying)\b", title, re.I)
        rels = {r.get("relationType") for r in rel}
        if typ in ("Dataset", "Software") and (rels & {"IsSupplementTo", "IsDocumentedBy", "IsDescribedBy"}
                                               or (own and rels & {"IsCitedBy", "IsReferencedBy"})):
            if title.lower() in titles:       # versions of one deposit share a title, keep the first
                continue
            titles.add(title.lower())
            lic = next((r.get("rightsIdentifier") or r.get("rights") for r in at.get("rightsList") or [] if r.get("rightsIdentifier") or r.get("rights")), "")
            out.append({"url": f"https://doi.org/{x['id']}", "kind": "analysis_code" if typ == "Software" else "raw_data",
                        "license": lic or "not_stated", "context": (at.get("titles") or [{}])[0].get("title", "")})
    return out


def pdf_pages(path: Path) -> list[str]:
    txt = subprocess.run(["pdftotext", "-q", str(path), "-"], capture_output=True, text=True).stdout
    return txt.split("\f")


def from_pdf(path: Path) -> list[dict]:
    pages = pdf_pages(path)
    out = []
    for n, page in enumerate(pages, 1):
        flat = re.sub(r"-\n(?=\w)", "", page)
        flat = re.sub(r"\s+", " ", flat)
        for m in REPO.finditer(flat):
            url = norm_url(m.group(0))
            if THIRD_PARTY.search(url) or re.match(r"\W{0,3}\[\d+\]", flat[m.end():m.end() + 6]) \
                    or re.search(r"\[\d+\][^\[]{0,200}$", flat[max(0, m.start() - 200):m.start()]) and "et al" in flat[max(0, m.start() - 200):m.start()]:
                continue                          # a tool the paper uses, or a link inside the reference list
            ctx = flat[max(0, m.start() - 220):m.end() + 60]
            if not ABOUT.search(ctx):
                continue
            where = "Data availability statement" if STATEMENT.search(ctx) else f"Main text, p. {n} of the arXiv version"
            out.append({"url": url, "kind": kind_of(url, ctx), "license": "not_stated", "context": ctx.strip(), "where": where})
        for m in ON_REQUEST.finditer(flat):
            ctx = flat[max(0, m.start() - 80):m.end() + 20]
            kind = "analysis_code" if re.search(r"\bcode", m.group(0), re.I) else "raw_data"
            where = "Code availability statement" if kind == "analysis_code" and STATEMENT.search(ctx) else \
                "Data availability statement" if STATEMENT.search(ctx) else f"Main text, p. {n} of the arXiv version"
            out.append({"url": "", "kind": kind, "license": "", "context": ctx.strip(), "where": where})
    return out


def newest_pdf(d: Path, arxiv: str) -> Path | None:
    if not arxiv:
        return None
    base = arxiv.replace("/", "_")
    have = sorted(d.glob(f"{base}v*.pdf"), key=lambda p: int(re.search(r"v(\d+)\.pdf$", p.name).group(1)))
    return have[-1] if have else None


def add_to_record(key: str, new: list[dict]) -> int:
    p = ROOT / "data" / "sources" / f"{key}.yaml"
    rec = yaml.safe_load(p.read_text())
    have = rec.get("resources") or []
    urls = {str(r.get("url") or "").rstrip("/").lower() for r in have}
    asked = {(r.get("kind"), r.get("availability")) for r in have if r.get("availability") == "on_request"}
    nid = len(have)
    lines = []
    for r in new:
        if r["url"] and r["url"].rstrip("/").lower() in urls:
            continue
        if not r["url"] and (r["kind"], "on_request") in asked:
            continue
        nid += 1
        avail = "open" if r["url"] else "on_request"
        desc = describe(r["kind"], host_name(r["url"])) if r["url"] else \
            ("The authors offer the data on request" if r["kind"] == "raw_data" else "The authors offer the analysis code on request")
        item = {"id": f"R{nid}", "kind": r["kind"], "availability": avail}
        if r["url"]:
            item["url"] = r["url"]
            item["license"] = r["license"] or "not_stated"
        item["description"] = desc
        item["data_location"] = r["where"]
        lines.append(yaml.safe_dump([item], sort_keys=False, allow_unicode=True, width=200).rstrip())
        urls.add(r["url"].rstrip("/").lower())
        asked.add((r["kind"], avail))
    if not lines:
        return 0
    text = p.read_text()
    if have:      # put the new items right after the existing list (top-level keys start at column 0)
        m = re.search(r"^resources:\n(?:(?:- |  ).*\n?)*", text, re.M)
        text = text[:m.end()].rstrip("\n") + "\n" + "\n".join(lines) + "\n" + text[m.end():]
    else:
        text = text.rstrip("\n") + "\nresources:\n" + "\n".join(lines) + "\n"
    p.write_text(text)
    return len(lines)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pdfs")
    ap.add_argument("--apply", help="a reviewed proposals CSV: add its rows to the records, nothing else")
    ap.add_argument("--write", action="store_true")
    ap.add_argument("--no-datacite", action="store_true")
    ap.add_argument("keys", nargs="*")
    a = ap.parse_args()
    if a.apply:
        by = {}
        for r in csv.DictReader(open(a.apply, encoding="utf-8")):
            by.setdefault(r["citekey"], []).append(r)
        n = sum(add_to_record(k, rs) for k, rs in by.items())
        print(f"{n} entries added to {len(by)} records from {a.apply}")
        return
    if not a.pdfs:
        ap.error("--pdfs is required unless --apply is given")
    b = bib()
    keys = a.keys or sorted(b)
    OUT.parent.mkdir(exist_ok=True)
    rows, added, with_res = [], 0, set()
    for k in keys:
        if not (ROOT / "data" / "sources" / f"{k}.yaml").exists():
            continue
        found = []
        if not a.no_datacite:
            for ident in filter(None, (b[k]["doi"], f"10.48550/arxiv.{b[k]['arxiv']}" if b[k]["arxiv"] else "")):
                for r in datacite(ident):
                    found.append({**r, "where": "DataCite record that names the dataset a supplement to the paper"})
                time.sleep(0.2)
        pdf = newest_pdf(Path(a.pdfs), b[k]["arxiv"])
        if pdf:
            found += from_pdf(pdf)
        seen, uniq = set(), []
        for r in found:
            sig = r["url"].rstrip("/").lower() or ("request", r["kind"])
            if sig not in seen:
                seen.add(sig)
                uniq.append(r)
        for r in uniq:
            rows.append({"citekey": k, "source": "datacite" if r["where"].startswith("DataCite") else "pdf", **{x: r[x] for x in ("kind", "url", "license", "where")}, "context": r["context"][:300]})
        if uniq:
            with_res.add(k)
        if a.write and uniq:
            added += add_to_record(k, uniq)
    with open(OUT, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["citekey", "source", "kind", "url", "license", "where", "context"])
        w.writeheader()
        w.writerows(rows)
    print(f"{len(rows)} proposals for {len(with_res)} papers -> {OUT.relative_to(ROOT)}" + (f", {added} entries added" if a.write else ""))


if __name__ == "__main__":
    main()
