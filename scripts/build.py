#!/usr/bin/env python3
"""Build the flat views of Q-Vault from data/sources + bib/qvault.bib.

Outputs (never edit these by hand):
  data/build/qvault_measurements.csv   one row per measurement, joined with device and citation
  data/build/qvault_sources.csv        one row per source
  data/build/qvault.sqlite             tables: sources, devices, measurements (gitignored)
"""
from __future__ import annotations

import csv
import sqlite3

from qvlib import BUILD_DIR, load_sources, read_bib, to_si

SRC_COLS = ["citekey", "first_author", "year", "title", "journal", "volume", "pages", "doi", "arxiv",
            "qv_status", "qv_extracted_from", "qv_vor_checked", "tier", "human_verified", "institution",
            "key_variable", "proposal_ref", "n_devices_records", "n_measurements"]
DEV_COLS = ["citekey", "device_id", "type", "architecture", "base_metal", "base_metal_phase", "substrate",
            "junction_stack", "junction_method", "freq_GHz_min", "freq_GHz_max", "n_devices", "device_notes"]
MEAS_COLS = ["citekey", "device_id", "quantity", "value", "unit", "value_si", "statistic", "qualifier",
             "uncertainty", "uncertainty_si", "data_location", "source_version", "status", "tier", "notes"]


def first_author(author: str) -> str:
    a = author.split(" and ")[0].strip("{} ")
    return a.split(",")[0]


def main() -> None:
    BUILD_DIR.mkdir(parents=True, exist_ok=True)
    sources = load_sources()
    _, bib = read_bib()
    bibmap = {e["key"]: e["fields"] for e in bib}
    src_rows, dev_rows, meas_rows = [], [], []
    for key, s in sources.items():
        b = bibmap.get(key, {})
        cur = s.get("curation", {})
        src_rows.append({
            "citekey": key, "first_author": first_author(b.get("author", "")), "year": b.get("year"),
            "title": b.get("title"), "journal": b.get("journal"), "volume": b.get("volume"), "pages": b.get("pages"),
            "doi": b.get("doi"), "arxiv": b.get("eprint"), "qv_status": b.get("qv_status"),
            "qv_extracted_from": b.get("qv_extracted_from"), "qv_vor_checked": b.get("qv_vor_checked"),
            "tier": cur.get("tier"), "human_verified": cur.get("human_verified"), "institution": s.get("institution"),
            "key_variable": s.get("key_variable"), "proposal_ref": b.get("qv_proposal_ref"),
            "n_devices_records": len(s.get("devices") or []), "n_measurements": len(s.get("measurements") or []),
        })
        devs = {}
        for d in s.get("devices") or []:
            row = {"citekey": key, "device_id": d.get("id"), "device_notes": d.get("notes")}
            row.update({c: d.get(c) for c in DEV_COLS if c not in row})
            dev_rows.append(row)
            devs[d.get("id")] = row
        for m in s.get("measurements") or []:
            unc = m.get("uncertainty")
            meas_rows.append({
                "citekey": key, "device_id": m.get("device"), "quantity": m.get("quantity"), "value": m.get("value"),
                "unit": m.get("unit"), "value_si": to_si(m["value"], m["unit"]), "statistic": m.get("statistic"),
                "qualifier": m.get("qualifier"), "uncertainty": unc,
                "uncertainty_si": to_si(unc, m["unit"]) if unc is not None else None,
                "data_location": m.get("data_location"),
                "source_version": m.get("source_version", cur.get("source_version")),
                "status": m.get("status", "current"), "tier": cur.get("tier"), "notes": m.get("notes"),
            })

    # Flat literature view: measurement + device + citation in one row
    flat_cols = MEAS_COLS + [c for c in DEV_COLS if c not in ("citekey", "device_id")] + \
        ["first_author", "year", "journal", "doi", "arxiv", "qv_status"]
    devkey = {(r["citekey"], r["device_id"]): r for r in dev_rows}
    srckey = {r["citekey"]: r for r in src_rows}
    with open(BUILD_DIR / "qvault_measurements.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=flat_cols)
        w.writeheader()
        for m in meas_rows:
            row = dict(m)
            row.update({c: devkey.get((m["citekey"], m["device_id"]), {}).get(c) for c in DEV_COLS if c not in ("citekey", "device_id")})
            row.update({c: srckey[m["citekey"]].get(c) for c in ["first_author", "year", "journal", "doi", "arxiv", "qv_status"]})
            w.writerow(row)
    with open(BUILD_DIR / "qvault_sources.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=SRC_COLS)
        w.writeheader()
        w.writerows(src_rows)

    db = BUILD_DIR / "qvault.sqlite"
    db.unlink(missing_ok=True)
    con = sqlite3.connect(db)
    for name, cols, rows in (("sources", SRC_COLS, src_rows), ("devices", DEV_COLS, dev_rows), ("measurements", MEAS_COLS, meas_rows)):
        con.execute(f"CREATE TABLE {name} ({', '.join(cols)})")
        con.executemany(f"INSERT INTO {name} VALUES ({', '.join('?' for _ in cols)})",
                        [[None if r.get(c) is None else (r[c] if isinstance(r[c], (int, float)) else str(r[c])) for c in cols] for r in rows])
    con.commit()
    con.close()
    print(f"built {len(src_rows)} sources, {len(dev_rows)} devices, {len(meas_rows)} measurements -> {BUILD_DIR}")


if __name__ == "__main__":
    main()
