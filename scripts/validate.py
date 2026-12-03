#!/usr/bin/env python3
"""Validate every Coherence Vault record against schema/vocab.yaml, the bibliography, and basic physics.

Usage:  python scripts/validate.py          (exit code 1 if any error)
        python scripts/validate.py --strict (warnings also fail)
"""
from __future__ import annotations

import csv
import math
import re
import statistics
import sys
from collections import defaultdict

from import_zotero import arxiv_id, earliest_year, real_doi
from qvlib import (CANDIDATES_PATH, SERIES_DIR, T2_QUANTITIES, load_sources, load_vocab, read_bib,
                   series_points, to_si)

REQ_SOURCE = ["citekey", "curation", "devices", "measurements"]
REQ_DEVICE = ["id", "type"]
REQ_MEAS = ["device", "quantity", "value", "unit", "statistic", "data_location"]
# PyYAML reads YAML 1.1, where 6.57e6 and 8e-4 are strings. A float needs a point and a signed exponent.
YAML11_HINT = re.compile(r"^[+-]?\d+(\.\d*)?[eE][+-]?\d+$")


def num_error(v) -> str:
    return " (write it as 6.57e+6 or 8.0e-4, because YAML 1.1 reads 6.57e6 as text)" if isinstance(v, str) and YAML11_HINT.match(v) else ""


REQ_SERIES = ["id", "device", "kind", "quantity", "unit", "columns", "method", "data_location"]
PEAK_STATS = ("best", "max_single", "single")
# Per-label T2 <= 2 T1 also holds for time averages, because it holds for every pair that is averaged.
LABEL_STATS = PEAK_STATS + ("time_avg",)
INLINE_LIMIT = 200          # larger series belong in data/series/<citekey>/<id>.csv
SUMMARY_TOL = 0.05          # stated median or mean vs the per_device series it came from


def check_basis(entry: dict, tag: str, vocab: dict, E) -> None:
    """A quantity whose vocabulary entry lists `bases` needs a `basis` from that list, and no other quantity takes one.

    The basis says what kind of number is stored (a decay rate or the rate over 2 pi, a whole-mode or an intrinsic loss
    tangent, the EJ of a whole SQUID or of one junction), so that a query never mixes them. A row whose source does
    not say takes `unstated`, which is never left implicit."""
    q, b = entry.get("quantity"), entry.get("basis")
    bases = (vocab["quantities"].get(q) or {}).get("bases")
    if bases is None:
        if b is not None:
            E(f"{tag}: basis is only for {sorted(k for k, v in vocab['quantities'].items() if v.get('bases'))}, not {q}")
    elif b is None:
        E(f"{tag}: {q} needs a basis, one of {list(bases)} (use unstated when the source does not say)")
    elif b not in bases:
        E(f"{tag}: basis '{b}' not allowed for {q}, use one of {list(bases)}")


def check_conditions(cond, tag: str, vocab: dict, E) -> None:
    if cond is None:
        return
    if not isinstance(cond, dict):
        E(f"{tag}: conditions must be a mapping")
        return
    for k, v in cond.items():
        spec = vocab["conditions"].get(k)
        if spec is None:
            E(f"{tag}: condition '{k}' not in vocab")
            continue
        t = spec["type"]
        num = isinstance(v, (int, float)) and not isinstance(v, bool)
        if t == "integer":
            ok = isinstance(v, int) and not isinstance(v, bool) and v > 0
        elif t == "number_or_sweet_spot":
            ok = num or v == "sweet_spot"
        else:
            ok = num
        if not ok:
            E(f"{tag}: condition {k}={v!r} is not a valid {t}")


def check_sub_devices(stem: str, d: dict, vocab: dict, E) -> list[str]:
    """Check a device's sub_devices list and return its labels."""
    sds, tag = d.get("sub_devices"), f"device {d.get('id')}"
    if not isinstance(sds, list) or not sds:
        E(stem, f"{tag}: sub_devices must be a non-empty list")
        return []
    spec, labels = vocab["sub_device_attributes"], []
    for j, sd in enumerate(sds):
        if not isinstance(sd, dict) or sd.get("label") in (None, ""):
            E(stem, f"{tag} sub_device {j}: needs a label")
            continue
        lb = str(sd["label"])
        if lb in labels:
            E(stem, f"{tag}: sub_device label '{lb}' repeated")
        labels.append(lb)
        extra = set(sd) - {"label", "physical", "cooldown", "attributes", "notes"}
        if extra:
            E(stem, f"{tag} sub_device {lb}: unknown keys {sorted(extra)}")
        cd = sd.get("cooldown")
        if cd is not None and (not isinstance(cd, int) or isinstance(cd, bool) or cd < 1):
            E(stem, f"{tag} sub_device {lb}: cooldown must be a positive integer")
        attrs = sd.get("attributes") or {}
        if not isinstance(attrs, dict):
            E(stem, f"{tag} sub_device {lb}: attributes must be a mapping")
            continue
        for k, v in attrs.items():
            a = spec.get(k)
            if a is None:
                E(stem, f"{tag} sub_device {lb}: attribute '{k}' not in vocab")
                continue
            t = a["type"]
            if t == "boolean":
                ok = isinstance(v, bool)
            elif t == "number":
                ok = isinstance(v, (int, float)) and not isinstance(v, bool)
            elif t == "text":
                ok = isinstance(v, str) and v.strip() != ""
            else:
                ok = v in a.get("values", [])
            if not ok:
                E(stem, f"{tag} sub_device {lb}: {k}={v!r} is not a valid {t}"
                        + (f" {a['values']}" if t == "enum" else "") + num_error(v))
    return labels


def typed_ok(a: dict, v) -> bool:
    """Is v a valid value for the vocabulary field spec a (text, number, boolean, enum or list)?"""
    t = a["type"]
    if t == "boolean":
        return isinstance(v, bool)
    if t in ("number", "number_or_room_temperature"):
        return (isinstance(v, (int, float)) and not isinstance(v, bool)) or (t != "number" and v == "room_temperature")
    if t == "text":
        return isinstance(v, str) and v.strip() != ""
    if t == "list":
        return isinstance(v, list) and bool(v) and all(x in a.get("values", []) for x in v)
    if t == "text_list":
        return isinstance(v, list) and bool(v) and all(isinstance(x, str) and x.strip() for x in v)
    return v in a.get("values", [])


def check_fields(spec: dict, block, tag: str, E, skip=()) -> None:
    if not isinstance(block, dict) or not block:
        E(f"{tag}: must be a non-empty mapping")
        return
    for k, v in block.items():
        if k in skip:
            continue
        a = spec.get(k)
        if a is None:
            E(f"{tag}: '{k}' not in vocab")
        elif not typed_ok(a, v):
            E(f"{tag}: {k}={v!r} is not a valid {a['type']}"
              + (f" {a['values']}" if a.get("values") else "") + num_error(v))


def check_located(block: dict, tag: str, E) -> None:
    if not str(block.get("data_location") or "").strip():
        E(f"{tag}: needs a data_location, say where in the paper this is described")


def check_qubit(stem: str, d: dict, vocab: dict, E) -> None:
    q, tag = d.get("qubit"), f"device {d.get('id')} qubit"
    if d.get("type") not in vocab["qubit_device_types"]:
        E(stem, f"{tag}: only devices of type {vocab['qubit_device_types']} take a qubit block")
    spec = {**vocab["qubit_fields"], "data_location": {"type": "text"}, "source_version": {"type": "text"}}
    check_fields(spec, q, tag, lambda m: E(stem, m))
    if isinstance(q, dict):
        check_located(q, tag, lambda m: E(stem, m))


RESONATOR_TYPES = {"resonator_cpw", "resonator_lumped", "resonator_stripline", "cavity_3d"}


def check_resonator(stem: str, d: dict, vocab: dict, E) -> None:
    """The optional resonator design block of a resonator or cavity device, checked like the qubit block."""
    r, tag = d.get("resonator"), f"device {d.get('id')} resonator"
    if d.get("type") not in RESONATOR_TYPES:
        E(stem, f"{tag}: only devices of type {sorted(RESONATOR_TYPES)} take a resonator block")
    spec = {**vocab["resonator_fields"], "data_location": {"type": "text"}, "source_version": {"type": "text"}}
    check_fields(spec, r, tag, lambda m: E(stem, m))
    if isinstance(r, dict):
        check_located(r, tag, lambda m: E(stem, m))


def check_fabrication(stem: str, d: dict, vocab: dict, E) -> None:
    f, tag = d.get("fabrication"), f"device {d.get('id')} fabrication"
    secs = vocab["fabrication_sections"]
    check_fields(vocab["fabrication_fields"], f, tag, lambda m: E(stem, m), skip=secs)
    if not isinstance(f, dict):
        return
    check_located(f, tag, lambda m: E(stem, m))
    for name in secs:
        if name in f:
            check_fields(secs[name], f[name], f"{tag} {name}", lambda m: E(stem, m))


def check_setups(stem: str, s: dict, devs: dict, vocab: dict, E) -> None:
    """The record's `setups` list: cryostat wiring, each line a list of parts in signal order."""
    setups = s.get("setups")
    if not isinstance(setups, list) or not setups:
        E(stem, "setups: must be a non-empty list")
        return
    part_spec = {**vocab["setup_part_fields"],
                 "stage": {"type": "enum", "values": list(vocab["setup_stages"])},
                 "part": {"type": "enum", "values": list(vocab["setup_parts"])}}
    ids = set()
    for i, w in enumerate(setups):
        tag = f"setup {w.get('id', i) if isinstance(w, dict) else i}"
        check_fields(vocab["setup_fields"], w, tag, lambda m: E(stem, m), skip=("lines",))
        if not isinstance(w, dict):
            continue
        check_located(w, tag, lambda m: E(stem, m))
        if not w.get("id") or w.get("id") in ids:
            E(stem, f"{tag}: needs a unique id (W1, W2, ...)")
        ids.add(w.get("id"))
        for d in w.get("devices") or []:
            if d not in devs:
                E(stem, f"{tag}: unknown device '{d}'")
        if not w.get("devices"):
            E(stem, f"{tag}: needs devices, the device ids measured in this setup")
        lines = w.get("lines")
        if not isinstance(lines, list) or not lines:
            E(stem, f"{tag}: needs lines, each with a role and its parts")
            continue
        for j, ln in enumerate(lines):
            lt = f"{tag} line {j}"
            check_fields(vocab["setup_line_fields"], ln, lt, lambda m: E(stem, m), skip=("parts",))
            if not isinstance(ln, dict):
                continue
            if "role" not in ln:
                E(stem, f"{lt}: needs a role")
            parts = ln.get("parts")
            if not isinstance(parts, list) or not parts:
                E(stem, f"{lt}: needs parts, listed in signal order")
                continue
            for k, pt in enumerate(parts):
                check_fields(part_spec, pt, f"{lt} part {k}", lambda m: E(stem, m))
                if isinstance(pt, dict) and not ("stage" in pt and "part" in pt):
                    E(stem, f"{lt} part {k}: needs stage and part")


def check_resources(stem: str, s: dict, devs: dict, vocab: dict, E) -> None:
    """The record's `resources` list: links to layout files, code and raw data, never the files themselves."""
    res = s.get("resources")
    if not isinstance(res, list) or not res:
        E(stem, "resources: must be a non-empty list")
        return
    spec = {**vocab["resource_fields"],
            "kind": {"type": "enum", "values": list(vocab["resource_kinds"])},
            "availability": {"type": "enum", "values": list(vocab["resource_availability"])}}
    ids = set()
    for i, r in enumerate(res):
        tag = f"resource {r.get('id', i) if isinstance(r, dict) else i}"
        check_fields(spec, r, tag, lambda m: E(stem, m))
        if not isinstance(r, dict):
            continue
        for k in ("id", "kind", "availability", "data_location"):
            if not r.get(k):
                E(stem, f"{tag}: needs {k}")
        if r.get("id") in ids:
            E(stem, f"{tag}: duplicate id")
        ids.add(r.get("id"))
        url = r.get("url")
        if r.get("availability") == "open" and not url:
            E(stem, f"{tag}: an open resource needs its url")
        if url is not None and not str(url).startswith("https://"):
            E(stem, f"{tag}: url must start with https://")
        if url and str(url).lower().split("?")[0].endswith(".pdf"):
            E(stem, f"{tag}: link to the repository page, not to a PDF (rule 7)")
        for d in r.get("devices") or []:
            if d not in devs:
                E(stem, f"{tag}: unknown device '{d}'")


def check_series(stem: str, s: dict, devs: dict, vocab: dict, E, W) -> None:
    """Schema, provenance and physics checks for the series of one source."""
    seen = set()
    by_label = defaultdict(dict)    # (device, statistic) -> {quantity: {label: value_si}}
    for i, x in enumerate(s.get("series") or []):
        sid = x.get("id", f"#{i}")
        tag = f"series {sid}"
        for r in REQ_SERIES:
            if r not in x:
                E(stem, f"{tag}: missing '{r}'")
        if "data_location" in x and not str(x.get("data_location") or "").strip():
            E(stem, f"{tag}: data_location is empty, say where in the paper the numbers are")
        if sid in seen:
            E(stem, f"duplicate series id {sid}")
        seen.add(sid)
        dev = devs.get(x.get("device"))
        if dev is None:
            E(stem, f"{tag}: unknown device '{x.get('device')}'")
        kind, q, u, cols = x.get("kind"), x.get("quantity"), x.get("unit"), x.get("columns") or []
        if kind not in vocab["series_kinds"]:
            E(stem, f"{tag}: kind '{kind}' not in vocab")
        if q not in vocab["quantities"]:
            E(stem, f"{tag}: quantity '{q}' not in vocab")
        elif u not in vocab["quantities"][q]["units"]:
            E(stem, f"{tag}: unit '{u}' not allowed for {q}")
        st = x.get("statistic", "single")
        if st not in vocab["statistics"]:
            E(stem, f"{tag}: statistic '{st}' not in vocab")
        if x.get("method") not in vocab["series_methods"]:
            E(stem, f"{tag}: method '{x.get('method')}' not in vocab")
        if x.get("method") == "digitized":
            dg = x.get("digitization") or {}
            for r in ("figure", "tool"):
                if r not in dg:
                    E(stem, f"{tag}: digitized series needs digitization.{r}")
        if x.get("status", "current") not in vocab["measurement_statuses"]:
            E(stem, f"{tag}: status '{x.get('status')}' not in vocab")
        check_conditions(x.get("conditions"), f"{tag}", vocab, lambda m: E(stem, m))
        check_basis(x, tag, vocab, lambda m: E(stem, m))

        bad = [c for c in cols if c not in vocab["series_columns"]]
        if bad or len(set(cols)) != len(cols) or "value" not in cols:
            E(stem, f"{tag}: columns {cols} must be distinct, include value, and come from {vocab['series_columns']}")
            continue
        if kind == "sweep":
            xv = x.get("x") or {}
            if "x" not in cols:
                E(stem, f"{tag}: a sweep needs an x column")
            if xv.get("variable") not in vocab["x_variables"]:
                E(stem, f"{tag}: x.variable '{xv.get('variable')}' not in vocab")
            elif xv.get("unit") not in vocab["x_variables"][xv["variable"]]["units"]:
                E(stem, f"{tag}: x.unit '{xv.get('unit')}' not allowed for {xv['variable']}")
        elif kind == "per_device":
            if "label" not in cols or "x" in cols or "x" in x:
                E(stem, f"{tag}: a per_device series needs a label column and no x")

        if ("points" in x) == ("points_file" in x):
            E(stem, f"{tag}: give exactly one of points or points_file")
            continue
        if "points_file" in x:
            f = SERIES_DIR / stem / x["points_file"]
            if "/" in x["points_file"] or not f.exists():
                E(stem, f"{tag}: points_file must be a file name in data/series/{stem}/")
                continue
            with open(f, newline="") as fh:
                head = next(csv.reader(fh), [])
            if head != cols:
                E(stem, f"{tag}: {x['points_file']} header {head} does not match columns {cols}")
                continue
        else:
            raw = x.get("points") or []
            if len(raw) > INLINE_LIMIT:
                W(stem, f"{tag}: {len(raw)} inline points, move to data/series/{stem}/{sid}.csv")
            if any(not isinstance(p, list) or len(p) != len(cols) for p in raw):
                E(stem, f"{tag}: every point must be a list of {len(cols)} entries {cols}")
                continue
        pts = series_points(stem, x)
        signed = (vocab["quantities"].get(x.get("quantity")) or {}).get("signed")
        if not pts:
            E(stem, f"{tag}: no points")
        labels = set((dev or {}).get("labels") or [])
        used = []
        for j, p in enumerate(pts):
            v = p.get("value")
            if not isinstance(v, (int, float)) or isinstance(v, bool) or (v <= 0 and not signed):
                E(stem, f"{tag} point {j}: value must be a positive number{num_error(v)}")
            if "x" in cols and (not isinstance(p.get("x"), (int, float)) or isinstance(p.get("x"), bool)):
                E(stem, f"{tag} point {j}: x must be a number{num_error(p.get('x'))}")
            e = p.get("err")
            if e is not None and (not isinstance(e, (int, float)) or e < 0):
                E(stem, f"{tag} point {j}: err must be a non-negative number or empty")
            ql = p.get("qualifier")
            if ql not in (None, "") and ql not in vocab["qualifiers"]:
                E(stem, f"{tag} point {j}: qualifier '{ql}' not in vocab")
            if "label" in cols:
                lb = p.get("label")
                if isinstance(lb, float) and lb.is_integer():
                    lb = str(int(lb))   # a numeric label read back from CSV
                used.append(str(lb))
                if str(lb) not in labels:
                    E(stem, f"{tag} point {j}: label '{lb}' not in device {x.get('device')} labels")
        if kind == "per_device" and len(used) != len(set(used)):
            E(stem, f"{tag}: repeated labels in a per_device series")
        if kind == "sweep" and x.get("label") is not None and str(x["label"]) not in labels:
            E(stem, f"{tag}: label '{x['label']}' not in device {x.get('device')} labels")

        # Collect per-label peak values for the T2 <= 2 T1 check.
        if (kind == "per_device" and x.get("status", "current") == "current" and st in LABEL_STATS
                and (q == "T1" or q in T2_QUANTITIES) and u in vocab["quantities"].get(q, {}).get("units", [])):
            d = by_label[(x.get("device"), st)].setdefault(q, {})
            for p, lb in zip(pts, used):
                ql, v = p.get("qualifier"), p.get("value")
                if not isinstance(v, (int, float)) or (q == "T1" and ql == ">") or (q in T2_QUANTITIES and ql == "<"):
                    continue
                d[lb] = max(d.get(lb, 0.0), to_si(v, u))

    for (dev, st), qs in by_label.items():
        t1 = qs.get("T1", {})
        for q in T2_QUANTITIES:
            for lb, t2 in qs.get(q, {}).items():
                if lb in t1 and t2 > 2 * t1[lb] * 1.03:
                    E(stem, f"device {dev} label {lb} ({st}): {q} {t2:.3g} s exceeds 2*T1 {2*t1[lb]:.3g} s by more than 3 % (rounding allowance)")


POPULATION_STATS = ("median", "mean", "min", "max", "p10", "p90")


def check_summaries(stem: str, s: dict, W) -> None:
    """Warn when a stated median or mean disagrees with the per_device series of the same device.

    A measurement's `per_device_statistic` picks the series to compare with (for example the mean over
    qubits of each qubit's max_single T1), and a stated `n` that differs from the number of points means the
    statistic covers other devices too, so there is nothing to compare."""
    for m in s.get("measurements") or []:
        st = m.get("statistic")
        if st not in ("median", "mean") or m.get("status", "current") != "current" or m.get("qualifier"):
            continue
        want = (m["per_device_statistic"],) if m.get("per_device_statistic") else ("single", "time_avg")
        for x in s.get("series") or []:
            if x.get("kind") != "per_device" or x.get("status", "current") != "current" \
                    or x.get("statistic", "single") not in want:
                continue
            if x.get("device") != m.get("device") or x.get("quantity") != m.get("quantity"):
                continue
            only = set(map(str, m.get("labels") or []))
            try:
                vals = [to_si(p["value"], x["unit"]) for p in series_points(stem, x)
                        if not only or str(p.get("label")) in only]
            except (OSError, KeyError, TypeError):
                continue
            if not vals or not all(isinstance(v, (int, float)) for v in vals):
                continue
            if isinstance(m.get("n"), int) and m["n"] != len(vals):
                continue
            calc = statistics.median(vals) if st == "median" else statistics.fmean(vals)
            stated = to_si(m["value"], m["unit"])
            if stated and abs(calc - stated) / stated > SUMMARY_TOL:
                W(stem, f"device {m['device']}: stated {st} {m['quantity']} {stated:.3g} vs {calc:.3g} "
                        f"from series {x.get('id')} ({len(vals)} points)")


# Keys each list entry may have. A key outside these is almost always the rest of a value cut off at an unquoted
# comma inside a {...} entry (YAML ends a plain value at the comma), so it is an error. scripts/repair_split_values.py
# rebuilds such values from the original text.
ENTRY_KEYS = {
    "measurements": {"value", "unit", "statistic", "quantity", "device", "data_location", "notes", "conditions", "labels",
                     "uncertainty", "qualifier", "source_version", "n", "status", "per_device_statistic", "sub_device", "basis"},
    "pending_figures": {"figure", "what"},
    "series": {"id", "device", "kind", "quantity", "unit", "method", "columns", "points", "points_file", "data_location",
               "notes", "statistic", "conditions", "source_version", "x", "label", "digitization", "status", "basis"},
}


def check_entry_keys(stem: str, s: dict, E) -> None:
    for sec, ok in ENTRY_KEYS.items():
        for i, x in enumerate(s.get(sec) or []):
            extra = [str(k) for k in x if str(k) not in ok] if isinstance(x, dict) else []
            if extra:
                E(stem, f"{sec} {i}: unknown keys {extra[:3]}, probably a value cut at an unquoted comma; quote the value")


def check_pending(stem: str, s: dict, E) -> None:
    for i, f in enumerate(s.get("pending_figures") or []):
        if not isinstance(f, dict) or not f.get("figure") or not f.get("what"):
            E(stem, f"pending_figures {i}: needs figure and what")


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
            E(stem, "no matching entry in bib/cvault.bib")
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
            if "qubit" in d:
                check_qubit(stem, d, vocab, E)
            if "resonator" in d:
                check_resonator(stem, d, vocab, E)
            if "fabrication" in d:
                check_fabrication(stem, d, vocab, E)
            lbs = d.get("labels")
            if d.get("sub_devices") is not None:
                if lbs is not None:
                    E(stem, f"device {d.get('id')}: give sub_devices or labels, not both")
                d["labels"] = check_sub_devices(stem, d, vocab, E)
            elif lbs is not None and (not isinstance(lbs, list) or len(set(map(str, lbs))) != len(lbs)):
                E(stem, f"device {d.get('id')}: labels must be a list of distinct names")
            elif lbs is not None:
                d["labels"] = [str(x) for x in lbs]

        if "setups" in s:
            check_setups(stem, s, devs, vocab, E)
        if "resources" in s:
            check_resources(stem, s, devs, vocab, E)
        if not s.get("measurements") and not s.get("series"):
            W(stem, "no measurements (qualitative source)")
        peak = defaultdict(lambda: defaultdict(float))
        by_stat = defaultdict(dict)
        for i, m in enumerate(s.get("measurements") or []):
            tag = f"measurement {i}"
            for r in REQ_MEAS:
                if r not in m:
                    E(stem, f"{tag}: missing '{r}'")
            if "data_location" in m and not str(m.get("data_location") or "").strip():
                E(stem, f"{tag}: data_location is empty, say where in the paper the number is")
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
            check_conditions(m.get("conditions"), tag, vocab, lambda msg: E(stem, msg))
            check_basis(m, tag, vocab, lambda msg: E(stem, msg))
            if "n" in m and (not isinstance(m["n"], int) or isinstance(m["n"], bool) or m["n"] < 1):
                E(stem, f"{tag}: n must be a positive integer (the number of devices the statistic covers)")
            pds = m.get("per_device_statistic")
            if pds is not None:
                if pds not in vocab["statistics"]:
                    E(stem, f"{tag}: per_device_statistic '{pds}' not in vocab")
                if st not in POPULATION_STATS:
                    E(stem, f"{tag}: per_device_statistic goes only with a statistic over devices {POPULATION_STATS}")
            dl = set((devs.get(m.get("device")) or {}).get("labels") or [])
            for lb in m.get("labels") or []:
                if str(lb) not in dl:
                    E(stem, f"{tag}: label '{lb}' not in device {m.get('device')} labels")
            v = m.get("value")
            signed = (vocab["quantities"].get(m.get("quantity")) or {}).get("signed")
            if not isinstance(v, (int, float)) or isinstance(v, bool) or (v <= 0 and not signed):
                E(stem, f"{tag}: value must be a positive number{num_error(v)}")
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
            if t1 and t2 and t2 > 2 * t1 * 1.03:
                E(stem, f"device {dev}: peak T2 {t2:.3g} s exceeds 2*T1 {2*t1:.3g} s by more than 3 % (rounding allowance)")

        for (dev, st), vals in by_stat.items():
            d = devs.get(dev) or {}
            f0, f1 = d.get("freq_GHz_min"), d.get("freq_GHz_max")
            if "T1" in vals and "Q" in vals and f0 and f0 == f1:
                qcalc = 2 * math.pi * f0 * 1e9 * vals["T1"]
                if abs(qcalc - vals["Q"]) / vals["Q"] > 0.25:
                    W(stem, f"device {dev} ({st}): Q {vals['Q']:.3g} vs 2*pi*f*T1 {qcalc:.3g}")

        check_series(stem, s, devs, vocab, E, W)
        check_summaries(stem, s, W)
        check_pending(stem, s, E)
        check_entry_keys(stem, s, E)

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
                E(k, "candidate key already used in bib/cvault.bib or twice in bib/candidates.bib")
            seen.add(k)
            if k in sources:
                E(k, "has a data/sources record, so move its entry from bib/candidates.bib to bib/cvault.bib")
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
          f"{sum(len(s.get('series') or []) for s in sources.values())} series, "
          f"{len(errors)} errors, {len(warnings)} warnings")
    return 1 if errors or (strict and warnings) else 0


if __name__ == "__main__":
    sys.exit(main())
