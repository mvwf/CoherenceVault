#!/usr/bin/env python3
"""Write web/data/bundle.js, the one data file of the Coherence Vault website (web/index.html).

The bundle holds the text of the files the command-line tools read, unchanged: the built tables, the
records, the bibliography, the schema, the to-do list and logs, the saved queries, and the scripts that
the website runs in the browser (submit_record.py, validate.py and the modules they import). Therefore the
website shows exactly what the command line sees, and its "Check" button runs the same validate.py.

It is a .js file rather than JSON so that web/index.html also works when opened straight from disk.
build.py calls this after writing data/build. The output is generated and not committed.

The built tables are also copied, unchanged, to web/data/csv/, so the published site serves them as plain CSV files
that a Python script or notebook can read by URL (the website's "Python and notebooks" page, web/pyexport.js).

    python scripts/export_web.py
"""
from __future__ import annotations

import datetime as dt
import json
import shutil
import subprocess

from qvlib import ROOT

OUT = ROOT / "web" / "data" / "bundle.js"
CSV_OUT = ROOT / "web" / "data" / "csv"
PATTERNS = [
    "data/build/*.csv",
    "data/sources/*.yaml",
    "data/series/**/*.csv",
    "bib/cvault.bib",
    "bib/candidates.bib",
    "schema/vocab.yaml",
    "schema/schema.md",
    "logs/vor_queue.csv",
    "logs/curation_log.csv",
    "logs/version_log.csv",
    "ui/metadata.yml",
    # what the editor's Check button runs in the browser
    "scripts/validate.py",
    "scripts/qvlib.py",
    "scripts/import_zotero.py",
    "scripts/submit_record.py",
]


def git(*args: str) -> str:
    r = subprocess.run(["git", *args], cwd=ROOT, text=True, capture_output=True)
    return r.stdout.strip() if r.returncode == 0 else ""


def export() -> dict:
    files = {}
    for pattern in PATTERNS:
        for p in sorted(ROOT.glob(pattern)):
            if p.is_file():
                files[p.relative_to(ROOT).as_posix()] = p.read_text(encoding="utf-8")
    remote = git("config", "--get", "remote.origin.url")
    repo = remote.removesuffix(".git").split("github.com")[-1].lstrip(":/") if "github.com" in remote else ""
    bundle = {
        "built": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "commit": git("rev-parse", "--short", "HEAD"),
        "branch": git("rev-parse", "--abbrev-ref", "HEAD"),
        "repo": repo or "mvwf/MARQUIS_Q_VAULT",
        "files": files,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text("window.CVAULT_BUNDLE = " + json.dumps(bundle, ensure_ascii=False, separators=(",", ":")) + ";\n",
                   encoding="utf-8")
    # The tables as plain files, for Python and notebooks. Replaced as a whole, so a dropped table does not linger.
    shutil.rmtree(CSV_OUT, ignore_errors=True)
    CSV_OUT.mkdir(parents=True)
    for p in sorted((ROOT / "data" / "build").glob("*.csv")):
        shutil.copyfile(p, CSV_OUT / p.name)
        # The project was called Q-Vault until November 2026. Qublitz and scripts saved before the rename read the
        # tables as qvault_*.csv, so the site serves a copy under that name as well.
        if p.name.startswith("cvault_"):
            shutil.copyfile(p, CSV_OUT / ("qvault_" + p.name[len("cvault_"):]))
    return bundle


if __name__ == "__main__":
    b = export()
    size = OUT.stat().st_size / 1024
    print(f"{len(b['files'])} files, {size:.0f} KB -> {OUT.relative_to(ROOT)}")
