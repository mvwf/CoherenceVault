"""Shared helpers for Coherence Vault scripts: paths, YAML records, a small BibTeX reader/writer.

The BibTeX handling is intentionally minimal (no third-party parser) so that the repository
runs anywhere with Python 3.9+ and PyYAML. It understands the format written by Coherence Vault itself:
one `field = {value},` per line with balanced braces.
"""
from __future__ import annotations

import csv
import math
import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
SOURCES_DIR = ROOT / "data" / "sources"
BUILD_DIR = ROOT / "data" / "build"
BIB_PATH = ROOT / "bib" / "cvault.bib"
CANDIDATES_PATH = ROOT / "bib" / "candidates.bib"   # accepted papers not yet curated
VOCAB_PATH = ROOT / "schema" / "vocab.yaml"
LOG_DIR = ROOT / "logs"

TIME_UNITS = {"ns": 1e-9, "us": 1e-6, "ms": 1e-3, "s": 1.0}
# Factors to SI for every other unit in schema/vocab.yaml. Units not listed here (1, percent, dBm,
# Phi0) are stored as they are.
SI_FACTORS = {**TIME_UNITS, "min": 60.0, "h": 3600.0, "d": 86400.0,
              "1/ns": 1e9, "1/us": 1e6, "1/ms": 1e3, "1/s": 1.0,
              "mK": 1e-3, "K": 1.0, "Hz": 1.0, "kHz": 1e3, "MHz": 1e6, "GHz": 1e9, "fF": 1e-15, "nH": 1e-9,
              # junctions: Ohm, A, V, m2, Ohm m2, A/m2, and TLS per Hz
              "Ohm": 1.0, "kOhm": 1e3, "MOhm": 1e6, "nA": 1e-9, "uA": 1e-6, "mA": 1e-3, "uV": 1e-6, "mV": 1e-3,
              "nm2": 1e-18, "um2": 1e-12, "Ohm um2": 1e-12, "uA/um2": 1e6, "A/cm2": 1e4, "1/GHz": 1e-9}
SERIES_DIR = ROOT / "data" / "series"   # large series as CSV, data/series/<citekey>/<series id>.csv
T2_QUANTITIES = ("T2R", "T2E", "T2CPMG", "T2DD", "T2")


def load_vocab() -> dict:
    return yaml.safe_load(VOCAB_PATH.read_text())


def load_sources() -> dict[str, dict]:
    out = {}
    for p in sorted(SOURCES_DIR.glob("*.yaml")):
        out[p.stem] = yaml.safe_load(p.read_text())
    return out


def to_si(value: float, unit: str) -> float:
    return value * SI_FACTORS.get(unit, 1.0)


def to_si_basis(value: float, unit: str, basis: str | None = None) -> float:
    """to_si for the build's value_si columns. A rate stored as Gamma/2pi (basis decay_rate_over_2pi) is multiplied by
    2 pi, so that value_si of Gamma1 and Gamma_phi is the decay rate 1/T in 1/s. An `unstated` rate stays as printed."""
    return to_si(value, unit) * (2 * math.pi if basis == "decay_rate_over_2pi" else 1.0)


def sub_device_map(device: dict) -> dict[str, dict]:
    """label -> {physical, cooldown, <attributes>} for a device's sub_devices, as flat columns."""
    out = {}
    for sd in device.get("sub_devices") or []:
        row = {"physical": None if sd.get("physical") is None else str(sd["physical"]), "cooldown": sd.get("cooldown")}
        row.update({k: int(v) if isinstance(v, bool) else v for k, v in (sd.get("attributes") or {}).items()})
        out[str(sd.get("label"))] = row
    return out


def design_columns(vocab: dict) -> list[str]:
    """Flat column names of the qubit and fabrication blocks: qubit_<field> and fab_<section>_<field>."""
    cols = [f"qubit_{k}" for k in vocab["qubit_fields"]] + ["qubit_data_location", "qubit_source_version"]
    cols += [f"resonator_{k}" for k in vocab.get("resonator_fields", {})] + ["resonator_data_location"]
    cols += [f"fab_{k}" for k in vocab["fabrication_fields"]]
    for sec, fields in vocab["fabrication_sections"].items():
        cols += [f"fab_{sec}_{k}" for k in fields]
    return cols


def design_map(device: dict) -> dict:
    """A device's qubit and fabrication blocks as flat columns. Lists join with '; ', booleans are 1 and 0."""
    def cell(v):
        return "; ".join(map(str, v)) if isinstance(v, list) else int(v) if isinstance(v, bool) else v
    out = {f"qubit_{k}": cell(v) for k, v in (device.get("qubit") or {}).items()}
    out.update({f"resonator_{k}": cell(v) for k, v in (device.get("resonator") or {}).items() if k != "source_version"})
    for k, v in (device.get("fabrication") or {}).items():
        if isinstance(v, dict):
            out.update({f"fab_{k}_{f}": cell(x) for f, x in v.items()})
        else:
            out[f"fab_{k}"] = cell(v)
    return out


def series_points(citekey: str, s: dict) -> list[dict]:
    """Points of a series as dicts keyed by its `columns`, read inline or from `points_file`."""
    cols = s.get("columns") or []
    if s.get("points_file"):
        with open(SERIES_DIR / citekey / s["points_file"], newline="") as fh:
            rows = list(csv.reader(fh))[1:]
        return [dict(zip(cols, (_num(v) for v in r))) for r in rows if r]
    return [dict(zip(cols, p)) for p in s.get("points") or []]


def _num(v: str):
    """CSV cells are text. Numbers become floats, empty cells None, labels and qualifiers stay text."""
    if v == "":
        return None
    try:
        return float(v)
    except ValueError:
        return v


# ---------------------------------------------------------------- BibTeX

_ENTRY_RE = re.compile(r"@(\w+)\s*\{\s*([^,\s]+)\s*,(.*?)\n\}", re.S)


def _split_fields(body: str) -> dict[str, str]:
    fields, i, n = {}, 0, len(body)
    while i < n:
        m = re.compile(r"\s*([A-Za-z_][\w-]*)\s*=\s*").match(body, i)
        if not m:
            break
        name, i = m.group(1), m.end()
        if i < n and body[i] == "{":
            depth, j = 0, i
            while j < n:
                if body[j] == "{":
                    depth += 1
                elif body[j] == "}":
                    depth -= 1
                    if depth == 0:
                        break
                j += 1
            value, i = body[i + 1 : j], j + 1
        elif i < n and body[i] == '"':
            j = body.index('"', i + 1)
            value, i = body[i + 1 : j], j + 1
        else:
            m2 = re.compile(r"[^,\n]+").match(body, i)
            value, i = m2.group(0).strip(), m2.end()
        fields[name.lower() if not name.startswith("qv_") else name] = value.strip()
        m3 = re.compile(r"\s*,?").match(body, i)
        i = m3.end()
    return fields


def read_bib(path: Path = BIB_PATH) -> tuple[str, list[dict]]:
    """Return (header_comment, entries). Each entry: {'type','key','fields'}."""
    return parse_bib(path.read_text())


def parse_bib(text: str) -> tuple[str, list[dict]]:
    """read_bib for BibTeX text, for example a file read from another git branch."""
    first = text.find("@")
    header = text[:first] if first > 0 else ""
    entries = []
    for m in _ENTRY_RE.finditer(text):
        entries.append({"type": m.group(1).lower(), "key": m.group(2), "fields": _split_fields(m.group(3))})
    return header, entries


FIELD_ORDER = ["author", "title", "journal", "booktitle", "publisher", "volume", "number", "pages",
               "month", "year", "doi", "url", "eprint", "archiveprefix", "primaryclass"]


def format_entry(e: dict) -> str:
    f = e["fields"]
    keys = [k for k in FIELD_ORDER if k in f] + sorted(k for k in f if k not in FIELD_ORDER)
    lines = [f"@{e['type']}{{{e['key']},"]
    for k in keys:
        name = "archivePrefix" if k == "archiveprefix" else ("primaryClass" if k == "primaryclass" else k)
        lines.append(f"  {name:<20}= {{{f[k]}}},")
    lines[-1] = lines[-1].rstrip(",")
    lines.append("}")
    return "\n".join(lines)


def write_bib(header: str, entries: list[dict], path: Path = BIB_PATH) -> None:
    path.write_text(header.rstrip() + "\n\n" + "\n\n".join(format_entry(e) for e in entries) + "\n")


def pr_link(branch: str, title: str, body: str = "") -> str:
    """A link that opens GitHub's new-pull-request page for `branch`, with title and description filled in.

    The bots use it when the repository does not let GitHub Actions open pull requests, so a person opens
    it with one click. The description is left out if the link would be too long for a browser.
    """
    import os
    import urllib.parse
    repo = os.environ.get("GITHUB_REPOSITORY", "mvwf/CoherenceVault")
    base = f"https://github.com/{repo}/compare/main...{urllib.parse.quote(branch)}?"
    url = base + urllib.parse.urlencode({"expand": "1", "title": title, "body": body})
    return url if len(url) <= 7500 else base + urllib.parse.urlencode({"expand": "1", "title": title})


# ---------------------------------------------------------------- parameter sheet

# The parameter sheet: stored values only, pivoted to one row per sub-device (or per device when it has one).
# Each column is (quantity, display unit). A cell takes a per-device table value first, then a measurement
# that names exactly that label (or a device without labels), preferring the statistics in PARAM_STATS order.
PARAM_QUANTITIES = [("f01", "GHz"), ("anharmonicity", "MHz"), ("EJ", "GHz"), ("EC", "MHz"), ("EL", "GHz"),
                    ("EJ_EC", "1"), ("C_sigma", "fF"), ("f_readout", "GHz"), ("kappa", "MHz"), ("kappa_ext", "MHz"), ("chi", "MHz"),
                    ("two_chi", "MHz"), ("g_qr", "MHz"), ("T1_purcell", "us"), ("f_res", "GHz"), ("T1", "us"),
                    ("T2R", "us"), ("T2E", "us"), ("Q", "1"), ("Qi_SP", "1"), ("Qc", "1"), ("P_excited", "percent"), ("T_eff", "mK")]
# A quantity listed here enters the sheet only with this basis. One junction's EJ of a SQUID or of a multi-junction loop
# (basis per_junction) is not the device's EJ, and neither is a value whose basis is unstated, so those cells stay empty.
PARAM_BASIS = {"EJ": "element"}
PARAM_STATS = ["time_avg", "single", "reported", "fit_parameter", "typical", "median", "mean", "best", "max_single"]
PARAM_COLS = ["citekey", "device_id", "label", "type", "base_metal", "substrate"] + \
             [f"{q}_{'x' if u == '1' else u}" for q, u in PARAM_QUANTITIES] + ["n_values", "sources"]


def parameter_rows(key: str, s: dict) -> list[dict]:
    """The record's stored values pivoted to one row per sub-device, for the parameter sheet."""
    want = dict(PARAM_QUANTITIES)
    rank = {st: i for i, st in enumerate(PARAM_STATS)}
    cells = {}    # (device, label) -> {quantity: (rank, value_si, where)}

    def put(dev, lab, q, v, unit, st, where, basis=None):
        if q not in want or st not in rank or not isinstance(v, (int, float)):
            return
        if q in PARAM_BASIS and basis != PARAM_BASIS[q]:
            return
        c = cells.setdefault((dev, lab), {})
        if q not in c or rank[st] < c[q][0]:
            c[q] = (rank[st], to_si(v, unit), where)

    for x in s.get("series") or []:
        if x.get("status", "current") != "current" or x.get("kind") != "per_device":
            continue
        for p in series_points(key, x):
            if p.get("qualifier") in (None, "", "~"):
                lb = p.get("label")
                lb = str(int(lb)) if isinstance(lb, float) and lb.is_integer() else str(lb)
                put(x["device"], lb, x["quantity"], p.get("value"), x["unit"], x.get("statistic", "single"),
                    f"{x['id']} {x.get('data_location', '')}", x.get("basis"))
    devs = {d["id"]: d for d in s.get("devices") or []}
    for m in s.get("measurements") or []:
        if m.get("status", "current") != "current" or m.get("qualifier") in ("<", ">"):
            continue
        d = devs.get(m.get("device")) or {}
        labs = [str(x) for x in m.get("labels") or []]
        has_labels = bool(d.get("labels") or d.get("sub_devices"))
        if len(labs) == 1:
            lab = labs[0]
        elif not labs and ((not has_labels and d.get("n_devices", 1) == 1) or (has_labels and d.get("n_devices") == 1)):
            # one physical device: its labels are cooldowns or variants, and an unlabelled value describes it
            lab = ""
        else:
            continue
        put(m["device"], lab, m["quantity"], m["value"], m["unit"], m["statistic"], m.get("data_location", ""), m.get("basis"))
    qubit_types = set(load_vocab()["qubit_device_types"])
    for d in devs.values():                     # stated sub-device attributes, ranked after every measurement
        for lab, a in sub_device_map(d).items():
            for attr, q in (("mode_freq_GHz", "f01" if d.get("type") in qubit_types else "f_res"), ("ej_ec", "EJ_EC")):
                if isinstance(a.get(attr), (int, float)):
                    c = cells.setdefault((d["id"], lab), {})
                    if q not in c:
                        c[q] = (len(rank), to_si(a[attr], "GHz" if attr == "mode_freq_GHz" else "1"),
                                f"sub-device attribute {attr}")
    rows = []
    for (dev, lab), c in cells.items():
        if not any(q in c for q in ("f01", "anharmonicity", "EJ", "EC", "EL", "f_readout", "kappa", "chi",
                                    "two_chi", "g_qr", "T1_purcell", "f_res", "C_sigma", "EJ_EC")):
            continue    # the sheet is for devices with circuit parameters, coherence alone is in the other tables
        d = devs.get(dev) or {}
        row = {"citekey": key, "device_id": dev, "label": lab, "type": d.get("type"), "base_metal": d.get("base_metal"),
               "substrate": d.get("substrate"), "n_values": len(c),
               "sources": "; ".join(sorted({w for _, _, w in c.values()}))}
        for q, u in PARAM_QUANTITIES:
            if q in c:
                v = c[q][1] / SI_FACTORS.get(u, 1.0)
                row[f"{q}_{'x' if u == '1' else u}"] = float(f"{v:.6g}")
        rows.append(row)
    return sorted(rows, key=lambda r: (r["device_id"], r["label"]))
