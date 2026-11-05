"""Shared helpers for Q-Vault scripts: paths, YAML records, a small BibTeX reader/writer.

The BibTeX handling is intentionally minimal (no third-party parser) so that the repository
runs anywhere with Python 3.9+ and PyYAML. It understands the format written by Q-Vault itself:
one `field = {value},` per line with balanced braces.
"""
from __future__ import annotations

import csv
import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
SOURCES_DIR = ROOT / "data" / "sources"
BUILD_DIR = ROOT / "data" / "build"
BIB_PATH = ROOT / "bib" / "qvault.bib"
CANDIDATES_PATH = ROOT / "bib" / "candidates.bib"   # accepted papers not yet curated
VOCAB_PATH = ROOT / "schema" / "vocab.yaml"
LOG_DIR = ROOT / "logs"

TIME_UNITS = {"ns": 1e-9, "us": 1e-6, "ms": 1e-3, "s": 1.0}
# Factors to SI for every other unit in schema/vocab.yaml. Units not listed here (1, percent, dBm,
# Phi0) are stored as they are.
SI_FACTORS = {**TIME_UNITS, "min": 60.0, "h": 3600.0, "d": 86400.0,
              "1/ns": 1e9, "1/us": 1e6, "1/ms": 1e3, "1/s": 1.0,
              "mK": 1e-3, "K": 1.0, "MHz": 1e6, "GHz": 1e9,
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


def sub_device_map(device: dict) -> dict[str, dict]:
    """label -> {physical, cooldown, <attributes>} for a device's sub_devices, as flat columns."""
    out = {}
    for sd in device.get("sub_devices") or []:
        row = {"physical": None if sd.get("physical") is None else str(sd["physical"]), "cooldown": sd.get("cooldown")}
        row.update({k: int(v) if isinstance(v, bool) else v for k, v in (sd.get("attributes") or {}).items()})
        out[str(sd.get("label"))] = row
    return out


def metal_group(base_metal) -> str:
    """The element symbol a free-text base_metal starts with, so 'Nb (Ta-capped)' groups as Nb. Same rule as the website."""
    m = re.match(r"[A-Z][a-z]?(?:[A-Z][a-z]?)*(?:/[A-Z][a-z]?)?", str(base_metal or ""))
    return m.group(0) if m else "not stated"


SUBSTRATE_WORDS = {"si": "silicon", "sapphire": "sapphire", "quartz": "quartz", "gaas": "GaAs", "sic": "SiC", "other": "other"}


def substrate_group(device: dict) -> str:
    """Substrate material: the fabrication record's when present, else grouped from the free text. Same rule as the website."""
    mat = ((device.get("fabrication") or {}).get("substrate") or {}).get("material")
    if mat in SUBSTRATE_WORDS:
        return SUBSTRATE_WORDS[mat]
    t = str(device.get("substrate") or "")
    sa, si = bool(re.search("sapph", t, re.I)), bool(re.search(r"\bSi\b|silicon", t, re.I))
    return "sapphire and Si" if sa and si else "sapphire" if sa else "silicon" if si else "other" if t else "not stated"


def design_columns(vocab: dict) -> list[str]:
    """Flat column names of the qubit and fabrication blocks: qubit_<field> and fab_<section>_<field>."""
    cols = [f"qubit_{k}" for k in vocab["qubit_fields"]] + ["qubit_data_location", "qubit_source_version"]
    cols += [f"fab_{k}" for k in vocab["fabrication_fields"]]
    for sec, fields in vocab["fabrication_sections"].items():
        cols += [f"fab_{sec}_{k}" for k in fields]
    return cols


def design_map(device: dict) -> dict:
    """A device's qubit and fabrication blocks as flat columns. Lists join with '; ', booleans are 1 and 0."""
    def cell(v):
        return "; ".join(map(str, v)) if isinstance(v, list) else int(v) if isinstance(v, bool) else v
    out = {f"qubit_{k}": cell(v) for k, v in (device.get("qubit") or {}).items()}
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
    repo = os.environ.get("GITHUB_REPOSITORY", "mvwf/MARQUIS_Q_VAULT")
    base = f"https://github.com/{repo}/compare/main...{urllib.parse.quote(branch)}?"
    url = base + urllib.parse.urlencode({"expand": "1", "title": title, "body": body})
    return url if len(url) <= 7500 else base + urllib.parse.urlencode({"expand": "1", "title": title})
