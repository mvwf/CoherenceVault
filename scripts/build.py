#!/usr/bin/env python3
"""Build the flat views of Coherence Vault from data/sources + bib/cvault.bib.

Outputs (never edit these by hand):
  data/build/cvault_measurements.csv   one row per measurement, joined with device and citation
  data/build/cvault_sources.csv        one row per source
  data/build/cvault_series_points.csv  one row per series point, joined with device and citation
  data/build/cvault_series_summary.csv derived count, min, median, mean, max of each per_device series
  data/build/cvault_sub_devices.csv    one row per sub-device with its attributes
  data/build/cvault_devices.csv        one row per device entry with its qubit design and fabrication
  data/build/cvault_setup_parts.csv    one row per part of each cryostat wiring line, in signal order
  data/build/cvault_resources.csv      one row per design file, code or data link a source makes available
  data/build/cvault_parameters.csv     one row per qubit or resonator: its stored circuit parameters and coherence side by side
  data/build/cvault.sqlite             tables: sources, devices, measurements, series_points,
                                       series_summary, sub_devices, setup_parts (gitignored)

value_si is the stored value in SI units, with one exception that RATE_NOTE states: a rate stored as Gamma/2pi is
multiplied by 2 pi, so value_si of Gamma1 and Gamma_phi is always the decay rate 1/T in 1/s, except for rates whose
basis is unstated. The `basis` column says which kind of number each Gamma1, Gamma_phi, tan_delta and EJ row is.
"""
from __future__ import annotations

import csv
import re
import sqlite3
import statistics

import audit
import export_web
from qvlib import (BUILD_DIR, PARAM_COLS, parameter_rows, design_columns, design_map, load_sources, load_vocab, read_bib, series_points,
                   sub_device_map, to_si, to_si_basis)

RATE_NOTE = ("rates: value_si of Gamma1 and Gamma_phi is the decay rate 1/T in 1/s. Rows with basis decay_rate_over_2pi "
             "(stored as Gamma/2pi) are multiplied by 2 pi, decay_rate rows are converted as they are, and unstated rows "
             "stay as printed (the decay rate or 1/(2 pi) of it)")

CITE_COLS = ["citing", "cited", "source"]   # source: which open index reported the link
OA_COLS = ["citekey", "published_open", "license", "url", "oa_status", "date"]   # scripts/open_access.py
COUNT_COLS = ["citekey", "openalex", "semanticscholar", "reference_count", "date"]   # total citations and references of each paper, and when they were read

SRC_COLS = ["citekey", "first_author", "last_author", "pi_lab", "year", "title", "journal", "volume", "pages", "doi", "arxiv",
            "qv_status", "qv_extracted_from", "qv_vor_checked", "tier", "human_verified", "institution",
            "key_variable", "proposal_ref", "n_devices_records", "n_measurements", "n_series"]
# qubit_* and fab_* columns come from the device's qubit and fabrication blocks, empty where not recorded.
DEV_COLS = ["citekey", "device_id", "type", "architecture", "base_metal", "base_metal_phase", "substrate",
            "junction_stack", "junction_method", "freq_GHz_min", "freq_GHz_max", "n_devices", "device_notes"] + \
    design_columns(load_vocab())
COND_COLS = list(load_vocab()["conditions"])
# The SI unit that to_si converts each stored unit to. Units not listed are already SI or dimensionless.
SI_UNIT = {**{u: "s" for u in ("ns", "us", "ms", "s")}, **{u: "1/s" for u in ("1/ns", "1/us", "1/ms", "1/s")},
           **{u: "Ohm" for u in ("Ohm", "kOhm", "MOhm")}, **{u: "A" for u in ("nA", "uA", "mA")}, **{u: "V" for u in ("uV", "mV")},
           "nm2": "m2", "um2": "m2", "Ohm um2": "Ohm m2", "uA/um2": "A/m2", "A/cm2": "A/m2", "1/GHz": "1/Hz",
           "min": "s", "h": "s", "d": "s", "mK": "K", "K": "K", **{u: "Hz" for u in ("Hz", "kHz", "MHz", "GHz")}, "fF": "F", "nH": "H"}
# Booleans are written as 1 and 0. Empty means the source does not state the attribute.
SUB_COLS = ["physical", "cooldown"] + list(load_vocab()["sub_device_attributes"])
SUBDEV_COLS = ["citekey", "device_id", "label"] + SUB_COLS + ["notes"]
MEAS_COLS = ["citekey", "device_id", "quantity", "basis", "value", "unit", "value_si", "statistic", "qualifier",
             "uncertainty", "uncertainty_si", "data_location", "source_version", "status", "tier", "notes", "labels",
             "n", "per_device_statistic"] + COND_COLS
POINT_COLS = ["citekey", "series_id", "device_id", "kind", "quantity", "basis", "label", "x_variable", "x", "x_unit", "x_si",
              "value", "unit", "value_si", "err", "err_si", "qualifier", "statistic", "method", "tier",
              "data_location", "source_version", "status"] + COND_COLS + SUB_COLS
RESOURCE_COLS = ["citekey", "resource_id", "kind", "availability", "url", "license", "devices", "description", "data_location"]
# One row per part of a setup line. position counts from 1 along the signal path of the line.
SETUP_COLS = ["citekey", "setup_id", "devices", "fridge", "base_temperature_mK", "shielding", "line", "role", "line_label",
              "line_count", "stated_attenuation_dB", "position", "stage", "part", "dB", "cutoff_GHz", "gain_dB", "count", "model", "optional",
              "details", "data_location", "source_version"]
# n_qualified counts bound or approximate points (> < ~), which enter the statistics at their stated value.
SUMMARY_COLS = ["citekey", "series_id", "device_id", "quantity", "basis", "statistic", "unit_si", "n", "n_qualified", "min_si", "median_si",
                "mean_si", "max_si", "method", "tier", "status", "derived"]


def family_name(a: str) -> str:
    """Family name of one BibTeX author, "Family, Given" or "Given Family"; particles such as "van" or "de" stay."""
    a = a.strip("{} ")
    if "," in a:
        return a.split(",")[0].strip()
    parts = a.split()
    for i, w in enumerate(parts[:-1]):          # "Jasper van Schijndel" -> "van Schijndel", "Nathalie P. de Leon" -> "de Leon"
        if w.lower() in ("van", "von", "de", "der", "den", "da", "di", "le", "la", "du", "del"):
            return " ".join(parts[i:])
    return parts[-1] if parts else ""


def author_names(author: str) -> list[str]:
    """The authors of a BibTeX author list, in order. A stray leading "and" (a collaboration name dropped in an export)
    is ignored."""
    return [n.strip("{} ") for n in re.split(r"\s+and\s+", " " + author.strip()) if n.strip("{} ")]


def first_author(author: str) -> str:
    """Family name of the first author."""
    names = author_names(author)
    return family_name(names[0]) if names else ""


def last_author(author: str) -> str:
    """Family name of the last author, who in this field is normally the principal investigator."""
    names = author_names(author)
    return family_name(names[-1]) if names else ""


def main() -> None:
    BUILD_DIR.mkdir(parents=True, exist_ok=True)
    sources = load_sources()
    _, bib = read_bib()
    bibmap = {e["key"]: e["fields"] for e in bib}
    src_rows, dev_rows, meas_rows, point_rows, summary_rows, sub_rows, setup_rows = [], [], [], [], [], [], []
    res_rows, param_rows = [], []
    for key, s in sources.items():
        b = bibmap.get(key, {})
        cur = s.get("curation", {})
        src_rows.append({
            "citekey": key, "first_author": first_author(b.get("author", "")), "last_author": last_author(b.get("author", "")),
            # The lab a paper comes from, shown after "et al." on the website: the record's pi_lab when a curator set it
            # (consortium author lists, co-last authors), otherwise the last author's family name.
            "pi_lab": s.get("pi_lab") or last_author(b.get("author", "")), "year": b.get("year"),
            "title": b.get("title"), "journal": b.get("journal"), "volume": b.get("volume"), "pages": b.get("pages"),
            "doi": b.get("doi"), "arxiv": b.get("eprint"), "qv_status": b.get("qv_status"),
            "qv_extracted_from": b.get("qv_extracted_from"), "qv_vor_checked": b.get("qv_vor_checked"),
            "tier": cur.get("tier"), "human_verified": cur.get("human_verified"), "institution": s.get("institution"),
            "key_variable": s.get("key_variable"), "proposal_ref": b.get("qv_proposal_ref"),
            "n_devices_records": len(s.get("devices") or []), "n_measurements": len(s.get("measurements") or []),
            "n_series": len(s.get("series") or []),
        })
        devs = {}
        for d in s.get("devices") or []:
            row = {"citekey": key, "device_id": d.get("id"), "device_notes": d.get("notes")}
            row.update(design_map(d))
            row.update({c: d.get(c) for c in DEV_COLS if c not in row})
            dev_rows.append(row)
            devs[d.get("id")] = row
            for sd in d.get("sub_devices") or []:
                lb = str(sd.get("label"))
                sub_rows.append({"citekey": key, "device_id": d.get("id"), "label": lb, "notes": sd.get("notes"),
                                 **sub_device_map({"sub_devices": [sd]})[lb]})
        for r in s.get("resources") or []:
            res_rows.append({"citekey": key, "resource_id": r.get("id"), "kind": r.get("kind"),
                             "availability": r.get("availability"), "url": r.get("url"), "license": r.get("license"),
                             "devices": " ".join(r.get("devices") or []), "description": r.get("description"),
                             "data_location": r.get("data_location")})
        param_rows.extend(parameter_rows(key, s))
        for w in s.get("setups") or []:
            for li, ln in enumerate(w.get("lines") or [], 1):
                for o, pt in enumerate(ln.get("parts") or [], 1):
                    setup_rows.append({
                        "citekey": key, "setup_id": w.get("id"), "devices": " ".join(w.get("devices") or []),
                        "fridge": w.get("fridge"), "base_temperature_mK": w.get("base_temperature_mK"),
                        "shielding": "; ".join(w.get("shielding") or []), "line": li, "role": ln.get("role"),
                        "line_label": ln.get("label"), "line_count": ln.get("count"),
                        "stated_attenuation_dB": ln.get("stated_attenuation_dB"), "position": o,
                        **{c: pt.get(c) for c in ("stage", "part", "dB", "cutoff_GHz", "gain_dB", "count", "model", "details")},
                        "optional": int(pt["optional"]) if "optional" in pt else None,
                        "data_location": w.get("data_location"),
                        "source_version": w.get("source_version", cur.get("source_version"))})
        subs = {d.get("id"): sub_device_map(d) for d in s.get("devices") or []}
        for m in s.get("measurements") or []:
            unc, basis = m.get("uncertainty"), m.get("basis")
            meas_rows.append({
                "citekey": key, "device_id": m.get("device"), "quantity": m.get("quantity"), "basis": basis, "value": m.get("value"),
                "unit": m.get("unit"), "value_si": to_si_basis(m["value"], m["unit"], basis), "statistic": m.get("statistic"),
                "qualifier": m.get("qualifier"), "uncertainty": unc,
                "uncertainty_si": to_si_basis(unc, m["unit"], basis) if unc is not None else None,
                "data_location": m.get("data_location"),
                "source_version": m.get("source_version", cur.get("source_version")),
                "status": m.get("status", "current"), "tier": cur.get("tier"), "notes": m.get("notes"),
                "labels": " ".join(map(str, m["labels"])) if m.get("labels") else None,
                "n": m.get("n"), "per_device_statistic": m.get("per_device_statistic"),
                **{c: (m.get("conditions") or {}).get(c) for c in COND_COLS},
            })
        for x in s.get("series") or []:
            pts = series_points(key, x)
            xv = x.get("x") or {}
            # Digitized points are Tier C whatever the record tier, because they were read off a figure.
            tier = "C" if x.get("method") == "digitized" else cur.get("tier")
            base = {"citekey": key, "series_id": x.get("id"), "device_id": x.get("device"), "kind": x.get("kind"),
                    "quantity": x.get("quantity"), "basis": x.get("basis"), "x_variable": xv.get("variable"), "x_unit": xv.get("unit"),
                    "unit": x.get("unit"), "statistic": x.get("statistic", "single"), "method": x.get("method"),
                    "tier": tier, "data_location": x.get("data_location"),
                    "source_version": x.get("source_version", cur.get("source_version")),
                    "status": x.get("status", "current"),
                    **{c: (x.get("conditions") or {}).get(c) for c in COND_COLS}}
            for p in pts:
                lb = p.get("label", x.get("label"))
                if isinstance(lb, float) and lb.is_integer():
                    lb = int(lb)
                err = p.get("err")
                point_rows.append({**base, **subs.get(x.get("device"), {}).get(str(lb), {}), "label": lb, "x": p.get("x"),
                                   "x_si": to_si(p["x"], xv.get("unit")) if p.get("x") is not None else None,
                                   "value": p["value"], "value_si": to_si_basis(p["value"], x["unit"], x.get("basis")),
                                   "err": err, "err_si": to_si_basis(err, x["unit"], x.get("basis")) if err is not None else None,
                                   "qualifier": p.get("qualifier") or None})
            if x.get("kind") == "per_device":
                vals = [to_si_basis(p["value"], x["unit"], x.get("basis")) for p in pts]
                summary_rows.append({
                    "citekey": key, "series_id": x.get("id"), "device_id": x.get("device"),
                    "quantity": x.get("quantity"), "basis": x.get("basis"), "statistic": x.get("statistic", "single"),
                    "unit_si": SI_UNIT.get(x["unit"], x["unit"]),
                    "n": len(vals), "n_qualified": sum(1 for p in pts if p.get("qualifier")), "min_si": min(vals), "median_si": statistics.median(vals),
                    "mean_si": statistics.fmean(vals), "max_si": max(vals), "method": x.get("method"),
                    "tier": tier, "status": x.get("status", "current"), "derived": "yes",
                })

    # Flat literature view: measurement + device + citation in one row
    flat_cols = MEAS_COLS + [c for c in DEV_COLS if c not in ("citekey", "device_id")] + \
        ["first_author", "year", "journal", "doi", "arxiv", "qv_status"]
    devkey = {(r["citekey"], r["device_id"]): r for r in dev_rows}
    srckey = {r["citekey"]: r for r in src_rows}
    with open(BUILD_DIR / "cvault_measurements.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=flat_cols)
        w.writeheader()
        for m in meas_rows:
            row = dict(m)
            row.update({c: devkey.get((m["citekey"], m["device_id"]), {}).get(c) for c in DEV_COLS if c not in ("citekey", "device_id")})
            row.update({c: srckey[m["citekey"]].get(c) for c in ["first_author", "year", "journal", "doi", "arxiv", "qv_status"]})
            w.writerow(row)
    with open(BUILD_DIR / "cvault_sources.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=SRC_COLS)
        w.writeheader()
        w.writerows(src_rows)
    point_flat = POINT_COLS + [c for c in DEV_COLS if c not in ("citekey", "device_id")] + \
        ["first_author", "year", "journal", "doi", "arxiv"]
    with open(BUILD_DIR / "cvault_series_points.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=point_flat)
        w.writeheader()
        for p in point_rows:
            row = dict(p)
            row.update({c: devkey.get((p["citekey"], p["device_id"]), {}).get(c) for c in DEV_COLS if c not in ("citekey", "device_id")})
            row.update({c: srckey[p["citekey"]].get(c) for c in ["first_author", "year", "journal", "doi", "arxiv"]})
            w.writerow(row)
    with open(BUILD_DIR / "cvault_devices.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=DEV_COLS)
        w.writeheader()
        w.writerows(dev_rows)
    with open(BUILD_DIR / "cvault_sub_devices.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=SUBDEV_COLS)
        w.writeheader()
        w.writerows(sub_rows)
    with open(BUILD_DIR / "cvault_setup_parts.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=SETUP_COLS)
        w.writeheader()
        w.writerows(setup_rows)
    for fname, cols, rows in (("cvault_resources.csv", RESOURCE_COLS, res_rows), ("cvault_parameters.csv", PARAM_COLS, param_rows)):
        with open(BUILD_DIR / fname, "w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=cols)
            w.writeheader()
            w.writerows(rows)
    with open(BUILD_DIR / "cvault_series_summary.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=SUMMARY_COLS)
        w.writeheader()
        w.writerows(summary_rows)

    # Citation links between papers in Coherence Vault (scripts/citations.py fetches them from OpenAlex and Semantic Scholar).
    cite_rows = []
    cite_src = BUILD_DIR.parent / "citations" / "edges.csv"
    if cite_src.exists():
        keys = {r["citekey"] for r in src_rows}
        with open(cite_src, newline="") as f:
            cite_rows = [r for r in csv.DictReader(f) if r["citing"] in keys and r["cited"] in keys]
    with open(BUILD_DIR / "cvault_citations.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=CITE_COLS)
        w.writeheader()
        w.writerows(cite_rows)

    count_rows = []
    count_src = BUILD_DIR.parent / "citations" / "counts.csv"
    if count_src.exists():
        keys = {r["citekey"] for r in src_rows}
        with open(count_src, newline="") as f:
            count_rows = [{c: r.get(c, "") for c in COUNT_COLS} for r in csv.DictReader(f) if r["citekey"] in keys]
    with open(BUILD_DIR / "cvault_citation_counts.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=COUNT_COLS)
        w.writeheader()
        w.writerows(count_rows)

    oa_rows = []
    oa_src = BUILD_DIR.parent / "open_access.csv"
    if oa_src.exists():
        keys = {r["citekey"] for r in src_rows}
        with open(oa_src, newline="") as f:
            oa_rows = [{c: r.get(c, "") for c in OA_COLS} for r in csv.DictReader(f) if r["citekey"] in keys]
    with open(BUILD_DIR / "cvault_open_access.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=OA_COLS)
        w.writeheader()
        w.writerows(oa_rows)

    db = BUILD_DIR / "cvault.sqlite"
    db.unlink(missing_ok=True)
    con = sqlite3.connect(db)
    for name, cols, rows in (("sources", SRC_COLS, src_rows), ("devices", DEV_COLS, dev_rows), ("measurements", MEAS_COLS, meas_rows),
                             ("series_points", POINT_COLS, point_rows), ("series_summary", SUMMARY_COLS, summary_rows),
                             ("sub_devices", SUBDEV_COLS, sub_rows), ("setup_parts", SETUP_COLS, setup_rows),
                             ("resources", RESOURCE_COLS, res_rows), ("parameters", PARAM_COLS, param_rows),
                             ("citations", CITE_COLS, cite_rows), ("citation_counts", COUNT_COLS, count_rows), ("open_access", OA_COLS, oa_rows)):
        con.execute(f"CREATE TABLE {name} ({', '.join(cols)})")
        con.executemany(f"INSERT INTO {name} VALUES ({', '.join('?' for _ in cols)})",
                        [[None if r.get(c) is None else (r[c] if isinstance(r[c], (int, float)) else str(r[c])) for c in cols] for r in rows])
    # Joined views for browsing (Datasette) and ad hoc SQL, so a reader does not have to write the joins.
    dcols = ", ".join(f"d.{c}" for c in DEV_COLS if c not in ("citekey", "device_id", "device_notes"))
    con.executescript(f"""
    CREATE VIEW measurements_flat AS
      SELECT m.*, {dcols},
             s.first_author, s.year, s.title, s.journal, s.doi, s.arxiv, s.institution
      FROM measurements m
      LEFT JOIN devices d ON d.citekey = m.citekey AND d.device_id = m.device_id
      LEFT JOIN sources s ON s.citekey = m.citekey;
    CREATE VIEW series_points_flat AS
      SELECT p.*, {dcols}, s.first_author, s.year, s.journal, s.doi
      FROM series_points p
      LEFT JOIN devices d ON d.citekey = p.citekey AND d.device_id = p.device_id
      LEFT JOIN sources s ON s.citekey = p.citekey;
    """)
    con.commit()
    con.close()
    print(f"built {len(src_rows)} sources, {len(dev_rows)} devices, {len(meas_rows)} measurements, "
          f"{len(point_rows)} series points -> {BUILD_DIR}")
    print(RATE_NOTE)
    findings = audit.write(audit.audit())             # data/build/cvault_audit.csv, consistency leads for curators
    print(f"audit: {findings} findings -> {audit.OUT.relative_to(audit.OUT.parents[2])}")
    export_web.export()                               # web/data/bundle.js for the website


if __name__ == "__main__":
    main()
