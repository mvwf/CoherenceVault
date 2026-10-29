#!/usr/bin/env python3
"""Validate every Q-Vault record against schema/vocab.yaml, the bibliography, and basic physics.

Usage:  python scripts/validate.py          (exit code 1 if any error)
        python scripts/validate.py --strict (warnings also fail)
"""
from __future__ import annotations

import math
import re
import sys
from collections import defaultdict

from import_zotero import arxiv_id, earliest_year, real_doi
from qvlib import CANDIDATES_PATH, T2_QUANTITIES, load_sources, load_vocab, read_bib, to_si

REQ_SOURCE = ["citekey", "curation", "devices", "measurements"]
REQ_DEVICE = ["id", "type"]
REQ_MEAS = ["device", "quantity", "value", "unit", "statistic", "data_location"]
PEAK_STATS = ("best", "max_single", "single")


def main() -> int:
    strict = "--strict" in sys.argv
    vocab = load_vocab()
    sources = load_sources()
    _, bib = read_bib()
    bibmap = {e["key"]: e for e in bib}
    errors, warnings = [], []
    E = lambda k, msg: errors.append(f"[{k}] {msg}")
    W = lambda k, msg: warnings.append(f"[{k}] {msg}")

    dup = [k for k in bibmap if sum(e["key"] == k for e in bib) > 1]
    for k in set(dup):
        E(k, "duplicate citekey in bib")

    for stem, s in sources.items():
        for r in REQ_SOURCE:
            if r not in s:
                E(stem, f"missing source key '{r}'")
        if s.get("citekey") != stem:
            E(stem, f"citekey '{s.get('citekey')}' does not match file name")
        b = bibmap.get(stem)
        if b is None:
            E(stem, "no matching entry in bib/qvault.bib")
        cur = s.get("curation") or {}
        tier = cur.get("tier")
        if tier not in vocab["tiers"]:
            E(stem, f"tier '{tier}' not in vocab")
        if b is not None:
            bf = b["fields"]
            for req in ("qv_status", "qv_extracted_from", "qv_tier", "qv_vor_checked"):
                if req not in bf:
                    E(stem, f"bib entry missing {req}")
            if bf.get("qv_tier") and bf.get("qv_tier") != tier:
                E(stem, f"tier mismatch: yaml {tier} vs bib {bf.get('qv_tier')}")
            if bf.get("qv_status") not in vocab["source_statuses"]:
                E(stem, f"qv_status '{bf.get('qv_status')}' not in vocab")
            if bf.get("qv_status") == "published" and not bf.get("doi"):
                W(stem, "published but no DOI in bib (run scripts/sync_bib.py)")

        devs = {}
        for d in s.get("devices") or []:
            for r in REQ_DEVICE:
                if r not in d:
                    E(stem, f"device missing '{r}'")
            if d.get("id") in devs:
                E(stem, f"duplicate device id {d.get('id')}")
            devs[d.get("id")] = d
            if d.get("type") not in vocab["device_types"]:
                E(stem, f"device {d.get('id')}: type '{d.get('type')}' not in vocab")

        if not s.get("measurements"):
            W(stem, "no measurements (qualitative source)")
        peak = defaultdict(lambda: defaultdict(float))
        by_stat = defaultdict(dict)
        for i, m in enumerate(s.get("measurements") or []):
            tag = f"measurement {i}"
            for r in REQ_MEAS:
                if r not in m:
                    E(stem, f"{tag}: missing '{r}'")
            q, u, st = m.get("quantity"), m.get("unit"), m.get("statistic")
            if m.get("device") not in devs:
                E(stem, f"{tag}: unknown device '{m.get('device')}'")
            if q not in vocab["quantities"]:
                E(stem, f"{tag}: quantity '{q}' not in vocab")
            elif u not in vocab["quantities"][q]["units"]:
                E(stem, f"{tag}: unit '{u}' not allowed for {q}")
            if st not in vocab["statistics"]:
                E(stem, f"{tag}: statistic '{st}' not in vocab")
            qual = m.get("qualifier")
            if qual is not None and qual not in vocab["qualifiers"]:
                E(stem, f"{tag}: qualifier '{qual}' not in vocab")
            if st == "bound" and qual not in ("<", ">"):
                E(stem, f"{tag}: statistic 'bound' needs qualifier < or >")
            if m.get("status", "current") not in vocab["measurement_statuses"]:
                E(stem, f"{tag}: status '{m.get('status')}' not in vocab")
            v = m.get("value")
            if not isinstance(v, (int, float)) or v <= 0:
                E(stem, f"{tag}: value must be a positive number")
                continue
            if m.get("status", "current") != "current":
                continue
            # A T1 lower bound (">") or a T2 upper bound ("<") cannot prove a violation, so skip those.
            skip = (q == "T1" and qual == ">") or (q in T2_QUANTITIES and qual == "<")
            if q in ("T1",) + T2_QUANTITIES and st in PEAK_STATS and not skip:
                peak[m.get("device")][q] = max(peak[m.get("device")][q], to_si(v, u))
            if q in ("T1", "Q"):
                by_stat[(m.get("device"), st)][q] = to_si(v, u)

        for dev, vals in peak.items():
            t1 = vals.get("T1", 0.0)
            t2 = max((vals.get(k, 0.0) for k in T2_QUANTITIES), default=0.0)
            if t1 and t2 and t2 > 2 * t1 * 1.0001:
                E(stem, f"device {dev}: peak T2 {t2:.3g} s exceeds 2*T1 {2*t1:.3g} s")

        for (dev, st), vals in by_stat.items():
            d = devs.get(dev) or {}
            f0, f1 = d.get("freq_GHz_min"), d.get("freq_GHz_max")
            if "T1" in vals and "Q" in vals and f0 and f0 == f1:
                qcalc = 2 * math.pi * f0 * 1e9 * vals["T1"]
                if abs(qcalc - vals["Q"]) / vals["Q"] > 0.25:
                    W(stem, f"device {dev} ({st}): Q {vals['Q']:.3g} vs 2*pi*f*T1 {qcalc:.3g}")

    for k in bibmap:
        if k not in sources:
            W(k, "bib entry has no data/sources record")

    # Intake queue (bib/candidates.bib): accepted papers with no record yet. Keys are provisional.
    if CANDIDATES_PATH.exists():
        _, cands = read_bib(CANDIDATES_PATH)
        ids = {}
        for e in bib:
            for i in (real_doi(e["fields"]), arxiv_id(e["fields"])):
                if i:
                    ids[i] = e["key"]
        seen = set()
        for e in cands:
            k, f = e["key"], e["fields"]
            if k in bibmap or k in seen:
                E(k, "candidate key already used in bib/qvault.bib or twice in bib/candidates.bib")
            seen.add(k)
            if k in sources:
                E(k, "has a data/sources record, so move its entry from bib/candidates.bib to bib/qvault.bib")
            if f.get("qv_status") not in vocab["source_statuses"]:
                E(k, f"qv_status '{f.get('qv_status')}' not in vocab")
            doi, aid = real_doi(f), arxiv_id(f)
            if not (doi or aid):
                E(k, "candidate has neither a DOI nor an arXiv ID")
            for i in (doi, aid):
                if i and i in ids:
                    E(k, f"same work as {ids[i]} ({i})")
            yr, m = earliest_year(f, aid), re.match(r"[a-z]+(\d{4})", k)
            if yr and m and int(m.group(1)) != yr:
                W(k, f"provisional key year {m.group(1)} but earliest known version is {yr}, rename before promotion")

    for w in warnings:
        print("WARN ", w)
    for e in errors:
        print("ERROR", e)
    print(f"\n{len(sources)} sources, {sum(len(s.get('measurements') or []) for s in sources.values())} measurements, "
          f"{len(errors)} errors, {len(warnings)} warnings")
    return 1 if errors or (strict and warnings) else 0


if __name__ == "__main__":
    sys.exit(main())
