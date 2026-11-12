#!/usr/bin/env python3
"""The Coherence Vault paper library: open copies of the papers curators read, kept outside git, and a manifest of them.

The PDFs live in the lab folder (default /mnt/jumbo/fitzlab/papers/qvault, or $CVAULT_LIBRARY), one folder
per citekey. They are never committed and never published on the website (docs/PAPER_LIBRARY.md says why).
What the repo keeps is logs/library_manifest.csv: for every file its citekey, kind, version, SHA-256, page
count, the DOI or arXiv stamp found inside it, its license and where it came from. A curator who reads a
file can then say exactly which version a number came from, and anyone can check that they hold the same file.

Only open sources go in (CLAUDE.md rule 7): arXiv versions, and published versions under a Creative Commons
license. A published PDF without such a license is refused.

Commands:
  fetch-oa [keys]       Download open copies: the latest arXiv version, and the published version when OpenAlex
                        lists a copy under a Creative Commons license. No institutional access is used, and no
                        email address is sent anywhere.
  add <citekey> <pdf>   Add one open PDF by hand (for example an openly licensed supplement), with --kind,
                        --version and, for a published file, --license (cc-by, ...).
  check                 Re-hash every file and re-check the DOI inside it against bib/cvault.bib.
  status                One line per record: what the library holds and whether the version of record is there.
  path <citekey>        Print the library files of a record, for a curator or an agent to read.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

from qvlib import BIB_PATH, CANDIDATES_PATH, LOG_DIR, read_bib

LIBRARY = Path(os.environ.get("CVAULT_LIBRARY") or os.environ.get("QVAULT_LIBRARY", "/mnt/jumbo/fitzlab/papers/qvault"))
MANIFEST = LOG_DIR / "library_manifest.csv"
COLS = ["citekey", "file", "kind", "version", "sha256", "bytes", "pages", "doi_in_pdf", "arxiv_in_pdf",
        "check", "license", "origin", "added"]
# vor: the publisher's version of record. aam: author accepted manuscript. arxiv: a preprint version.
KINDS = ["vor", "vor_supplement", "aam", "arxiv", "arxiv_supplement", "other"]
ARXIV_STAMP = re.compile(r"arXiv:(\d{4}\.\d{4,5})(v\d+)")
DOI_RE = re.compile(r"\b(10\.\d{4,9}/[^\s\"<>]+)", re.I)
SUPP_RE = re.compile(r"supplementary|supplemental|supporting information|supplement\b", re.I)
UA = "Coherence Vault library tool (https://github.com/mvwf/MARQUIS_Q_VAULT)"


def norm_doi(d: str) -> str:
    return re.sub(r"[).,;\]]+$", "", d.strip().lower())


def local_copy(path: Path):
    """A temporary local copy. pdftotext and pdfinfo make many small reads, which take a minute on the CIFS share."""
    tmp = tempfile.NamedTemporaryFile(suffix=".pdf")
    shutil.copyfile(path, tmp.name)
    return tmp


def pdf_text(path: Path, last_page: int = 2) -> str:
    with local_copy(path) as tmp:
        r = subprocess.run(["pdftotext", "-l", str(last_page), tmp.name, "-"], capture_output=True, text=True)
    return r.stdout


def pdf_pages(path: Path) -> int | None:
    with local_copy(path) as tmp:
        r = subprocess.run(["pdfinfo", tmp.name], capture_output=True, text=True)
    m = re.search(r"^Pages:\s+(\d+)", r.stdout, re.M)
    return int(m.group(1)) if m else None


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def classify(path: Path, bib_doi: str) -> dict:
    """What a PDF is, from its own first pages. arXiv stamps its PDFs with arXiv:ID vN in the margin, and a
    publisher prints the DOI. The result is checked against the record's DOI. 'check' names anything a
    person should look at before trusting the kind."""
    text = pdf_text(path)
    stamp = ARXIV_STAMP.search(text)
    dois = {norm_doi(d) for d in DOI_RE.findall(text)}
    supp = bool(SUPP_RE.search(path.name) or SUPP_RE.search(text[:1500]))
    out = {"arxiv_in_pdf": "".join(stamp.groups()) if stamp else "", "check": ""}
    out["doi_in_pdf"] = bib_doi if bib_doi and bib_doi in dois else (sorted(dois)[0] if dois else "")
    if stamp:
        out["kind"], out["version"] = ("arxiv_supplement" if supp else "arxiv"), f"arXiv:{out['arxiv_in_pdf']}"
    elif bib_doi and bib_doi in dois:
        out["kind"], out["version"] = ("vor_supplement" if supp else "vor"), "VoR"
    elif dois and bib_doi:
        out["kind"], out["version"] = "other", ""
        out["check"] = f"DOI in PDF ({sorted(dois)[0]}) differs from the record ({bib_doi})"
    else:
        out["kind"], out["version"] = ("vor_supplement" if supp else "other"), ""
        out["check"] = ("supplement without a printed DOI, confirm it belongs to the published version" if supp
                        else "no DOI or arXiv stamp found, set --kind and --version by hand")
    return out


def read_manifest() -> list[dict]:
    if not MANIFEST.exists():
        return []
    return list(csv.DictReader(open(MANIFEST, newline="")))


def write_manifest(rows: list[dict]) -> None:
    rows.sort(key=lambda r: (r["citekey"], KINDS.index(r["kind"]) if r["kind"] in KINDS else 99, r["file"]))
    with open(MANIFEST, "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=COLS, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def bib_entries(candidates: bool = False) -> list[dict]:
    """Entries of bib/cvault.bib, plus bib/candidates.bib with candidates=True (papers queued for curation)."""
    out = list(read_bib(BIB_PATH)[1])
    if candidates and CANDIDATES_PATH.exists():
        have = {e["key"] for e in out}
        out += [e for e in read_bib(CANDIDATES_PATH)[1] if e["key"] not in have]
    return out


def bib_dois(candidates: bool = False) -> dict[str, str]:
    from import_zotero import real_doi
    return {e["key"]: real_doi(e["fields"]) for e in bib_entries(candidates)}


def target_name(citekey: str, info: dict, src: Path, taken: set[str]) -> str:
    """vor.pdf, vor_supplement.pdf, arxiv_v2.pdf ..., numbered when the name is taken by another file."""
    base = {"vor": "vor", "vor_supplement": "vor_supplement", "aam": "aam", "other": "other"}.get(info["kind"])
    if base is None:
        v = re.search(r"v\d+$", info["version"] or "")
        base = f"{info['kind']}_{v.group(0) if v else 'unknown'}"
    name, i = f"{base}.pdf", 2
    while name in taken:
        name, i = f"{base}_{i}.pdf", i + 1
    return name


def add_file(rows: list[dict], citekey: str, src: Path, info: dict, origin: str, license_: str = "",
             dry: bool = False, force: bool = False) -> str:
    """Copy src into the library and add its manifest row. A PDF whose DOI belongs to another work is refused."""
    if info.get("check", "").startswith("DOI in PDF") and not force:
        return f"{citekey}: REFUSED {src.name}, {info['check']} (another paper?). Use add --force if it is right."
    digest = sha256(src)
    have = [r for r in rows if r["citekey"] == citekey]
    if any(r["sha256"] == digest for r in have):
        return f"{citekey}: {src.name} already in the library"
    name = target_name(citekey, info, src, {r["file"] for r in have})
    if not dry:
        dest = LIBRARY / citekey / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dest)                    # contents only, the CIFS share refuses copied timestamps
        rows.append({"citekey": citekey, "file": name, "kind": info["kind"], "version": info["version"],
                     "sha256": digest, "bytes": src.stat().st_size, "pages": pdf_pages(src),
                     "doi_in_pdf": info.get("doi_in_pdf", ""), "arxiv_in_pdf": info.get("arxiv_in_pdf", ""),
                     "check": info.get("check", ""), "license": license_, "origin": origin,
                     "added": dt.date.today().isoformat()})
    flag = f"  CHECK: {info['check']}" if info.get("check") else ""
    return f"{citekey}: {src.name} -> {name} ({info['kind']} {info['version']}){flag}"


def cmd_add(a) -> int:
    rows, dois = read_manifest(), bib_dois()
    if a.citekey not in dois:
        sys.exit(f"{a.citekey} is not in bib/cvault.bib")
    info = classify(Path(a.pdf), dois[a.citekey])
    if (a.kind or info["kind"]) in ("vor", "vor_supplement", "aam") and not str(a.license or "").lower().startswith("cc"):
        sys.exit(f"{a.citekey}: a published or accepted version goes in only with an open license, pass --license cc-...")
    if a.kind:
        info.update(kind=a.kind, version=a.version or info["version"], check=f"kind set by hand: {a.note}" if a.note else "kind set by hand")
    print(add_file(rows, a.citekey, Path(a.pdf), info, a.origin, a.license or "", force=a.force))
    write_manifest(rows)
    return 0


def get(url: str, dest: Path | None = None):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = r.read()
    if dest is None:
        return data
    dest.write_bytes(data)
    return dest


def cmd_fetch_oa(a) -> int:
    """Open copies only. arXiv latest version, and a CC-licensed published version listed by OpenAlex."""
    rows, dois = read_manifest(), bib_dois(a.candidates)
    bib = {e["key"]: e["fields"] for e in bib_entries(a.candidates)}
    keys = a.keys or sorted(bib)
    tmpdir = tempfile.TemporaryDirectory()                 # downloads land on local disk, only the result goes to the share
    tmp = Path(tmpdir.name)
    for k in keys:
        f, have = bib.get(k, {}), {r["kind"] for r in rows if r["citekey"] == k}
        aid = re.sub(r"v\d+$", "", f.get("eprint", "")) if re.match(r"\d{4}\.\d{4,5}", f.get("eprint", "")) else ""
        if aid and "arxiv" not in have:
            time.sleep(3)                                     # arXiv asks for a few seconds between requests
            try:
                # Ask the API for the newest version and download exactly that one, so the version is known even
                # when the PDF carries no arXiv stamp (papers submitted as PDF are not stamped).
                api = get(f"https://export.arxiv.org/api/query?id_list={aid}").decode()
                vn = re.search(rf"arxiv\.org/abs/{re.escape(aid)}(v\d+)", api).group(1)
                time.sleep(3)
                p = get(f"https://arxiv.org/pdf/{aid}{vn}", tmp / f"{k}_arxiv.pdf")
                info = classify(p, dois.get(k, ""))
                if info["kind"] in ("other", "vor_supplement") and not info["arxiv_in_pdf"]:
                    info.update(kind="arxiv", version=f"arXiv:{aid}{vn}",
                                check="no arXiv stamp in the PDF, version is the one requested from arxiv.org")
                print(add_file(rows, k, p, info, f"arxiv.org (open), https://arxiv.org/pdf/{aid}{vn}", "arxiv.org terms"))
            except Exception as e:                            # noqa: BLE001  report and go on
                print(f"{k}: arXiv download failed ({e})")
        doi = dois.get(k)
        if doi and "vor" not in have:
            try:
                w = json.loads(get(f"https://api.openalex.org/works/doi:{doi}"))
            except Exception as e:                            # noqa: BLE001
                print(f"{k}: OpenAlex lookup failed ({e})")
                continue
            loc = next((l for l in [w.get("best_oa_location")] + (w.get("locations") or []) if l and l.get("pdf_url")
                        and l.get("version") == "publishedVersion" and str(l.get("license") or "").startswith("cc")), None)
            if not loc:
                print(f"{k}: no openly licensed published version, arXiv only")
                continue
            try:
                p = get(loc["pdf_url"], tmp / f"{k}_vor.pdf")
            except Exception as e:                            # noqa: BLE001
                print(f"{k}: published PDF download failed ({e})")
                continue
            if not p.read_bytes().startswith(b"%PDF"):
                print(f"{k}: the publisher returned a web page, not a PDF")
                continue
            try:
                print(add_file(rows, k, p, classify(p, doi), f"open access via OpenAlex ({loc['pdf_url']})", loc["license"]))
            except OSError as e:
                print(f"{k}: could not store the published PDF ({e})")
        write_manifest(rows)
    tmpdir.cleanup()
    return 0


def cmd_check(_a) -> int:
    rows, dois, bad = read_manifest(), bib_dois(True), 0   # candidates too: their files may be fetched before curation
    for r in rows:
        p = LIBRARY / r["citekey"] / r["file"]
        if not p.exists():
            print(f"MISSING  {r['citekey']}/{r['file']}")
            bad += 1
        elif sha256(p) != r["sha256"]:
            print(f"CHANGED  {r['citekey']}/{r['file']} no longer matches its manifest hash")
            bad += 1
        elif r["kind"] == "vor" and r["doi_in_pdf"] != dois.get(r["citekey"]):
            print(f"DOI      {r['citekey']}/{r['file']} says {r['doi_in_pdf'] or 'no DOI'}, the record says {dois.get(r['citekey'])}")
            bad += 1
        elif r["check"]:
            print(f"REVIEW   {r['citekey']}/{r['file']}: {r['check']}")
    print(f"{len(rows)} files, {bad} problems")
    return 1 if bad else 0


def cmd_status(_a) -> int:
    rows = read_manifest()
    by = {}
    for r in rows:
        by.setdefault(r["citekey"], []).append(r)
    for e in read_bib(BIB_PATH)[1]:
        k, f = e["key"], e["fields"]
        files = by.get(k, [])
        kinds = " ".join(f"{r['kind']}:{r['version'] or '?'}" for r in files) or "-"
        need = f.get("qv_status") == "published" and not any(r["kind"] == "vor" for r in files)
        print(f"{k:34} {'NEEDS VoR  ' if need else '           '} {kinds}")
    return 0


def cmd_path(a) -> int:
    for r in read_manifest():
        if r["citekey"] == a.citekey:
            print(f"{LIBRARY / r['citekey'] / r['file']}\t{r['kind']}\t{r['version']}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("add"); s.add_argument("citekey"); s.add_argument("pdf")
    s.add_argument("--kind", choices=KINDS); s.add_argument("--version", help="VoR or arXiv:XXXX.XXXXXvN")
    s.add_argument("--origin", default="added by hand"); s.add_argument("--license"); s.add_argument("--note", default="")
    s.add_argument("--force", action="store_true", help="add even when the DOI inside differs from the record")
    s = sub.add_parser("fetch-oa"); s.add_argument("keys", nargs="*")
    s.add_argument("--candidates", action="store_true", help="also fetch papers queued in bib/candidates.bib, before they are curated")
    sub.add_parser("check"); sub.add_parser("status")
    s = sub.add_parser("path"); s.add_argument("citekey")
    a = ap.parse_args()
    return {"add": cmd_add, "fetch-oa": cmd_fetch_oa, "check": cmd_check,
            "status": cmd_status, "path": cmd_path}[a.cmd](a)


if __name__ == "__main__":
    sys.exit(main())
