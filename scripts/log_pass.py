#!/usr/bin/env python3
"""Work log of the full curation pass: one row per record in logs/full_pass.csv, and superseded values in
logs/version_log.csv. Parallel workers call this, so every write holds a lock on the file.

    python scripts/log_pass.py record --citekey place2020new --status done --worker "pass batch 2" \\
        --read "library vor.pdf (sha256 1a2b3c4d) + vor_supplement.pdf" --version VoR --vor-confirmed yes \\
        --checked 14 --added "3 conditions, setup W1, series S4" --tier B --flags "..."
    python scripts/log_pass.py supersede --citekey place2020new --field "D1 T1 best" \\
        --old "0.3 ms (arXiv:2003.00024v1)" --new "0.34 ms (VoR Table 1)"

    python scripts/log_pass.py finding --citekey place2020new --where "series S3 Q4" --stored "41 us" \\
        --source "14 us" --location "VoR Table 2" --kind value --action fixed --worker "verify 3"

status is done (every task of docs/FULL_PASS.md done for the version read), partial (some left, say which in
--flags) or skipped (nothing could be done, say why). --vor-confirmed is yes only when the version read is the
published version and every current number of the record was found in it.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import fcntl

from qvlib import LOG_DIR

LOGS = {"full_pass": LOG_DIR / "full_pass.csv", "params_pass": LOG_DIR / "params_pass.csv",
        "verify_pass": LOG_DIR / "verify_pass.csv", "intake_pass": LOG_DIR / "intake_pass.csv",
        "figure_pass": LOG_DIR / "figure_pass.csv"}
FINDINGS = LOG_DIR / "verify_findings.csv"
FINDING_COLS = ["date", "citekey", "where", "stored", "source", "location", "kind", "action", "worker", "note"]
VERSION_LOG = LOG_DIR / "version_log.csv"
COLS = ["date", "citekey", "status", "worker", "read", "version", "vor_confirmed", "checked", "superseded",
        "added", "tier", "flags"]


def append(path, row: list | dict, header: list | None = None) -> None:
    with open(path, "a+", newline="") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        fh.seek(0)
        empty = fh.read() == ""
        if isinstance(row, dict):
            w = csv.DictWriter(fh, fieldnames=header, lineterminator="\n")
            if empty:
                w.writeheader()
            w.writerow(row)
        else:
            csv.writer(fh, lineterminator="\n").writerow(row)
        fh.flush()
        fcntl.flock(fh, fcntl.LOCK_UN)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    ap.add_argument("--log", default="full_pass", choices=sorted(LOGS),
                    help="which pass: full_pass (docs/FULL_PASS.md), params_pass (docs/PARAMS_PASS.md), verify_pass (docs/VERIFY_PASS.md) or intake_pass (docs/INTAKE_PASS.md)")
    r = sub.add_parser("record")
    r.add_argument("--citekey", required=True)
    r.add_argument("--status", required=True, choices=["done", "partial", "skipped"])
    r.add_argument("--worker", default="")
    r.add_argument("--read", required=True, help="library files read, with the first 8 characters of each sha256")
    r.add_argument("--version", required=True, help="VoR or arXiv:XXXX.XXXXXvN")
    r.add_argument("--vor-confirmed", required=True, choices=["yes", "no", "na"],
                   help="yes: VoR read and every current number found in it. na: the work is not published")
    r.add_argument("--checked", type=int, default=0, help="current measurements and series checked")
    r.add_argument("--superseded", type=int, default=0, help="values marked superseded (each also logged with supersede)")
    r.add_argument("--added", default="", help="what was added: conditions, measurements, series, setups, blocks")
    r.add_argument("--tier", default="", help="the tier the record should have now, when it changed")
    r.add_argument("--flags", default="", help="what a reviewer should look at")
    s = sub.add_parser("supersede")
    s.add_argument("--citekey", required=True)
    s.add_argument("--field", required=True, help="device, quantity and statistic, for example 'D1 T1 best'")
    s.add_argument("--old", required=True, help="old value with its version")
    s.add_argument("--new", required=True, help="new value with its version and location")
    f = sub.add_parser("finding", help="verify pass: one row per error found (docs/VERIFY_PASS.md)")
    f.add_argument("--citekey", required=True)
    f.add_argument("--where", required=True, help="what in the record, e.g. 'measurement D1 T1 best' or 'series S3 Q4'")
    f.add_argument("--stored", required=True, help="what the record had")
    f.add_argument("--source", required=True, help="what the paper says")
    f.add_argument("--location", required=True, help="where in the version read, e.g. 'arXiv v2 Table I'")
    f.add_argument("--kind", required=True, choices=["value", "unit", "statistic", "device", "location", "condition",
                                                      "attribute", "missing", "other"])
    f.add_argument("--action", required=True, choices=["fixed", "superseded", "flagged"])
    f.add_argument("--worker", default="")
    f.add_argument("--note", default="")
    a = ap.parse_args()
    today = dt.date.today().isoformat()
    if a.cmd == "record":
        append(LOGS[a.log], {"date": today, "citekey": a.citekey, "status": a.status, "worker": a.worker, "read": a.read,
                     "version": a.version, "vor_confirmed": a.vor_confirmed, "checked": a.checked,
                     "superseded": a.superseded, "added": a.added, "tier": a.tier, "flags": a.flags}, COLS)
        print(f"logged {a.citekey} ({a.status}) -> logs/{a.log}.csv")
    elif a.cmd == "finding":
        append(FINDINGS, {"date": today, **{k: getattr(a, k) for k in FINDING_COLS[1:]}}, FINDING_COLS)
        print(f"logged finding {a.citekey} {a.where} -> logs/verify_findings.csv")
    else:
        append(VERSION_LOG, [today, a.citekey, a.field, a.old, a.new, f"{a.log.replace('_', ' ')}, superseded by the worker"])
        print(f"logged {a.citekey} {a.field} -> logs/version_log.csv")


if __name__ == "__main__":
    main()
