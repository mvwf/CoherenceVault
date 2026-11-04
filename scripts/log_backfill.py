#!/usr/bin/env python3
"""Append one row to logs/fabrication_backfill.csv, the work log of the qubit and fabrication backfill.

Agents and curators call this once per record when they finish it (or give up on it), so that the work can be
picked up later by anyone: the log says what was read and what is still open, and `scripts/vor_queue.py` lists
every record that still has no fabrication block. The file is locked while writing, so parallel workers can
call it safely.

    python scripts/log_backfill.py --citekey place2020new --status done --read "VoR Methods" \
        --source-version VoR --devices-done D1 D2 --devices-skipped "D3: no process stated" \
        --junction-values "" --flags "existing Rn_RSD not found in v2" --worker "batch 4"

status is done (every device has its blocks), partial (some devices skipped, say why) or skipped (nothing
stated in the paper, say why in --flags).
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import fcntl

from qvlib import LOG_DIR

LOG = LOG_DIR / "fabrication_backfill.csv"
COLS = ["date", "citekey", "status", "worker", "read", "source_version", "devices_done", "devices_skipped",
        "junction_values", "flags"]


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--citekey", required=True)
    ap.add_argument("--status", required=True, choices=["done", "partial", "skipped"])
    ap.add_argument("--worker", default="")
    ap.add_argument("--read", required=True, help="what was read, e.g. 'VoR Methods + SI (open access)'")
    ap.add_argument("--source-version", required=True, help="VoR or arXiv:XXXX.XXXXXvN")
    ap.add_argument("--devices-done", nargs="*", default=[])
    ap.add_argument("--devices-skipped", nargs="*", default=[], help="'D2: why' for each")
    ap.add_argument("--junction-values", default="", help="junction numbers added, 'D3 Rn 7.2 kOhm mean (Table 1); ...'")
    ap.add_argument("--flags", default="", help="what a reviewer should look at")
    a = ap.parse_args()
    row = {"date": dt.date.today().isoformat(), "citekey": a.citekey, "status": a.status, "worker": a.worker,
           "read": a.read, "source_version": a.source_version, "devices_done": " ".join(a.devices_done),
           "devices_skipped": "; ".join(a.devices_skipped), "junction_values": a.junction_values, "flags": a.flags}
    LOG_DIR.mkdir(exist_ok=True)
    with open(LOG, "a+", newline="") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        fh.seek(0)
        new = fh.read() == ""
        w = csv.DictWriter(fh, fieldnames=COLS)
        if new:
            w.writeheader()
        w.writerow(row)
        fh.flush()
        fcntl.flock(fh, fcntl.LOCK_UN)
    print(f"logged {a.citekey} ({a.status}) -> {LOG.relative_to(LOG.parent.parent)}")


if __name__ == "__main__":
    main()
