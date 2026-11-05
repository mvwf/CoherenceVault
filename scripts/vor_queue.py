#!/usr/bin/env python3
"""Write logs/vor_queue.csv: the curation to-do list, one row per (citekey, task).

Tasks, in priority order:
  sync_bib          bibliographic fields not yet verified against doi.org
  confirm_pub       preprint with a publication hint; find the published version
  check_vor         published under an open license, but numbers not yet checked against it
  newer_arxiv       a newer arXiv version exists than the one numbers were read from
  full_text         tier D (abstract only); re-extract from the full text
  qualitative       no numeric measurements yet
  fabrication       a device has no fabrication block, or a qubit has no qubit block
  setup             a measured device is in no `setups` entry (cryostat wiring not recorded)
  digitize          a figure listed under pending_figures still needs digitizing into a series
  human_verify      no person has checked the numbers yet
  confirm_arxiv     sync_bib.py found a likely retitled arXiv version (qv_arxiv_candidate) to confirm
  new_source        in bib/candidates.bib, accepted but not yet curated (run /curate <citekey>)
"""
from __future__ import annotations

import csv
import re

import export_web
from qvlib import CANDIDATES_PATH, LOG_DIR, load_sources, load_vocab, read_bib

ORDER = ["sync_bib", "confirm_pub", "confirm_arxiv", "check_vor", "newer_arxiv", "full_text", "qualitative",
         "fabrication", "setup", "digitize", "human_verify", "new_source"]
QUBIT_TYPES = load_vocab()["qubit_device_types"]


def library_vor() -> set[str]:
    """Citekeys whose version of record is in the paper library (logs/library_manifest.csv, scripts/library.py)."""
    path = LOG_DIR / "library_manifest.csv"
    if not path.exists():
        return set()
    return {r["citekey"] for r in csv.DictReader(open(path, newline="")) if r["kind"] == "vor"}


def main() -> None:
    sources = load_sources()
    vor_in_library = library_vor()
    _, bib = read_bib()
    rows = []
    for e in bib:
        k, f = e["key"], e["fields"]
        s = sources.get(k, {})
        cur = s.get("curation", {})
        if not str(f.get("qv_bib_status", "")).startswith("crossref_verified"):
            rows.append((k, "sync_bib", f.get("qv_bib_status", "")))
        if f.get("qv_status") == "preprint_with_publication_hint":
            rows.append((k, "confirm_pub", f.get("qv_publication_hint", "")))
        # Q-Vault uses open sources only, so a published version is checked only when an openly licensed copy is
        # in the paper library. A paywalled one is not a task anybody can do.
        if f.get("qv_status") == "published" and f.get("qv_vor_checked") != "yes" and k in vor_in_library:
            rows.append((k, "check_vor", f"numbers from {f.get('qv_extracted_from')}; the openly licensed VoR is in the paper library"))
        m_read = re.search(r"v(\d+)$", f.get("qv_extracted_from", ""))
        m_last = re.search(r"v(\d+)$", f.get("qv_arxiv_latest", ""))
        if m_last and (not m_read or int(m_last.group(1)) > int(m_read.group(1))) and "VoR" not in f.get("qv_extracted_from", ""):
            rows.append((k, "newer_arxiv", f"read {f.get('qv_extracted_from')}, latest {f.get('qv_arxiv_latest')}"))
        if cur.get("tier") == "D":
            rows.append((k, "full_text", "abstract only"))
        if not s.get("measurements") and not s.get("series"):
            rows.append((k, "qualitative", "no numeric values"))
        missing = [d.get("id") for d in s.get("devices") or [] if "fabrication" not in d
                   or (d.get("type") in QUBIT_TYPES and "qubit" not in d)]
        if missing:
            rows.append((k, "fabrication", f"record qubit design and fabrication for {', '.join(map(str, missing))}"))
        wired = {d for w in s.get("setups") or [] for d in w.get("devices") or []}
        measured = {m.get("device") for m in s.get("measurements") or []} | {x.get("device") for x in s.get("series") or []}
        unwired = sorted(str(d) for d in measured - wired if d)
        if unwired:
            rows.append((k, "setup", f"record the cryostat wiring for {', '.join(unwired)}"))
        for fig in s.get("pending_figures") or []:
            rows.append((k, "digitize", f"{fig.get('figure')}: {fig.get('what')}"))
        if not cur.get("human_verified"):
            rows.append((k, "human_verify", ""))
    cands = read_bib(CANDIDATES_PATH)[1] if CANDIDATES_PATH.exists() else []
    for e in bib + cands:
        if e["fields"].get("qv_arxiv_candidate"):
            rows.append((e["key"], "confirm_arxiv", f"is arXiv:{e['fields']['qv_arxiv_candidate']} the same work?"))
    for e in cands:
        rows.append((e["key"], "new_source", e["fields"].get("qv_bib_status", "")))
    rows.sort(key=lambda r: (ORDER.index(r[1]), r[0]))
    LOG_DIR.mkdir(exist_ok=True)
    out = LOG_DIR / "vor_queue.csv"
    with open(out, "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["citekey", "task", "detail"])
        w.writerows(rows)
    counts = {t: sum(r[1] == t for r in rows) for t in ORDER}
    print("\n".join(f"{t:<14}{n}" for t, n in counts.items()))
    print(f"-> {out}")
    export_web.export()                               # the website's to-do page reads this file


if __name__ == "__main__":
    main()
