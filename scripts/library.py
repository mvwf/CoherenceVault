#!/usr/bin/env python3
"""The Q-Vault paper library: the PDFs curators read, kept outside git, and a committed manifest of them.

The PDFs live in the lab folder (default /mnt/jumbo/fitzlab/papers/qvault, or $QVAULT_LIBRARY), one folder
per citekey. They are never committed and never published on the website (docs/PAPER_LIBRARY.md says why).
What the repo keeps is logs/library_manifest.csv: for every file its citekey, kind, version, SHA-256, page
count, the DOI or arXiv stamp found inside it, its license and where it came from. A curator who reads a
file can then say exactly which version a number came from, and anyone can check that they hold the same file.

Commands:
  ingest <export.bib>   Add the PDFs of a Zotero export (Export Collection with "Export Files" ticked, or a
                        BibTeX export whose file fields point at local PDFs). Each entry is matched to a
                        Q-Vault citekey by DOI, arXiv ID or title, and each PDF is classified by what it
                        contains (see classify). Use --dry-run first.
  add <citekey> <pdf>   Add one PDF by hand, with --kind and --version when the classifier cannot tell.
  fetch-oa [keys]       Download open copies only: the latest arXiv version, and the published version when
                        OpenAlex lists an open-access copy under a Creative Commons license. No institutional
                        access is used, and no email address is sent anywhere.
  check                 Re-hash every file and re-check the DOI inside it against bib/qvault.bib.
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

from import_zotero import group_zotero, load_qv, match, read_zotero
from qvlib import BIB_PATH, LOG_DIR, read_bib

LIBRARY = Path(os.environ.get("QVAULT_LIBRARY", "/mnt/jumbo/fitzlab/papers/qvault"))
MANIFEST = LOG_DIR / "library_manifest.csv"
COLS = ["citekey", "file", "kind", "version", "sha256", "bytes", "pages", "doi_in_pdf", "arxiv_in_pdf",
        "check", "license", "origin", "added"]
# vor: the publisher's version of record. aam: author accepted manuscript. arxiv: a preprint version.
KINDS = ["vor", "vor_supplement", "aam", "arxiv", "arxiv_supplement", "other"]
ARXIV_STAMP = re.compile(r"arXiv:(\d{4}\.\d{4,5})(v\d+)")
DOI_RE = re.compile(r"\b(10\.\d{4,9}/[^\s\"<>]+)", re.I)
SUPP_RE = re.compile(r"supplementary|supplemental|supporting information|supplement\b", re.I)
UA = "Q-Vault library tool (https://github.com/mvwf/MARQUIS_Q_VAULT)"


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


def bib_dois() -> dict[str, str]:
    from import_zotero import real_doi
    return {e["key"]: real_doi(e["fields"]) for e in read_bib(BIB_PATH)[1]}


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


def zotero_files(entry_file_field: str, bib_dir: Path) -> list[Path]:
    """PDF paths of a Zotero 'file' field. Relative paths (Export Files) resolve against the export folder."""
    out = []
    for att in re.split(r"(?<!\\);", entry_file_field or ""):
        parts = att.strip().rsplit(":", 1)
        if len(parts) != 2 or parts[1] != "application/pdf":
            continue
        p = parts[0].split(":", 1)[-1].replace("\\;", ";").replace("\\:", ":")
        path = Path(p) if p.startswith("/") else bib_dir / p
        if not path.exists() and (bib_dir / "files").exists():
            path = next((bib_dir / "files").rglob(Path(p).name), path)
        out.append(path)
    return out


def cmd_ingest(a) -> int:
    bib = Path(a.export)
    zot = read_zotero(bib)
    raw = {m.group(1): m.group(0) for m in re.finditer(r"@\w+\s*\{\s*([^,\s]+)\s*,.*?\n\}", bib.read_text(errors="replace"), re.S)}
    qv = [q for q in load_qv() if q["where"] == "qvault"]
    dois, rows, n = bib_dois(), read_manifest(), 0
    for g in group_zotero(zot):
        key, _ = match(g, qv)
        if not key:
            continue
        for e in g:
            ff = re.search(r"\bfile\s*=\s*\{(.*?)\}\s*,?\s*\n", raw.get(e["zkey"], ""), re.S)
            for p in zotero_files(ff.group(1) if ff else "", bib.parent):
                if not p.exists():
                    print(f"{key}: missing file {p}")
                    continue
                print(add_file(rows, key, p, classify(p, dois.get(key, "")), "zotero", dry=a.dry_run))
                n += 1
    if not a.dry_run:
        write_manifest(rows)
    print(f"{n} PDFs matched to Q-Vault records{' (dry run, nothing copied)' if a.dry_run else ''}")
    return 0


def cmd_add(a) -> int:
    rows, dois = read_manifest(), bib_dois()
    if a.citekey not in dois:
        sys.exit(f"{a.citekey} is not in bib/qvault.bib")
    info = classify(Path(a.pdf), dois[a.citekey])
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
    rows, dois = read_manifest(), bib_dois()
    bib = {e["key"]: e["fields"] for e in read_bib(BIB_PATH)[1]}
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
                print(f"{k}: no CC-licensed published PDF listed, use Zotero with your access")
                continue
            try:
                p = get(loc["pdf_url"], tmp / f"{k}_vor.pdf")
            except Exception as e:                            # noqa: BLE001
                print(f"{k}: published PDF download failed ({e}), use Zotero")
                continue
            if not p.read_bytes().startswith(b"%PDF"):
                print(f"{k}: the publisher returned a web page, not a PDF, use Zotero")
                continue
            try:
                print(add_file(rows, k, p, classify(p, doi), f"open access via OpenAlex ({loc['pdf_url']})", loc["license"]))
            except OSError as e:
                print(f"{k}: could not store the published PDF ({e})")
        write_manifest(rows)
    tmpdir.cleanup()
    return 0


def cmd_check(_a) -> int:
    rows, dois, bad = read_manifest(), bib_dois(), 0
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
    s = sub.add_parser("ingest"); s.add_argument("export"); s.add_argument("--dry-run", action="store_true")
    s = sub.add_parser("add"); s.add_argument("citekey"); s.add_argument("pdf")
    s.add_argument("--kind", choices=KINDS); s.add_argument("--version", help="VoR or arXiv:XXXX.XXXXXvN")
    s.add_argument("--origin", default="added by hand"); s.add_argument("--license"); s.add_argument("--note", default="")
    s.add_argument("--force", action="store_true", help="add even when the DOI inside differs from the record")
    s = sub.add_parser("fetch-oa"); s.add_argument("keys", nargs="*")
    sub.add_parser("check"); sub.add_parser("status")
    s = sub.add_parser("path"); s.add_argument("citekey")
    a = ap.parse_args()
    return {"ingest": cmd_ingest, "add": cmd_add, "fetch-oa": cmd_fetch_oa, "check": cmd_check,
            "status": cmd_status, "path": cmd_path}[a.cmd](a)


if __name__ == "__main__":
    sys.exit(main())
