"""The transparency checklist of a record: for each item, whether the version read states it.

Most items are worked out from what the record already holds, since the full pass read every paper in full
and recorded fabrication, design, wiring and conditions wherever the paper gives them. The rest (raw data and
analysis code) come from the record's curated `transparency` block. States: stated, partly, not_found (in the
version read) and not_checked. An item is only not_found when the record has the fields for it and the
curation that fills them has been done; otherwise it is not_checked. build.py writes the result to
data/build/qvault_transparency.csv, and the website draws the checklist from that file.
"""
from __future__ import annotations

QUBIT_TYPES = {"transmon", "fluxonium", "flux_qubit", "gatemon"}
FILTERS = {"lowpass_filter", "highpass_filter", "bandpass_filter", "ir_filter"}
AMPS = {"hemt", "jpa", "twpa", "amplifier"}
COLS = ["citekey", "item", "state", "basis", "link"]


def _row(key, item, state, basis, link=""):
    return {"citekey": key, "item": item, "state": state, "basis": basis, "link": link}


def checklist(key: str, s: dict, vocab: dict) -> list[dict]:
    devs = s.get("devices") or []
    fabs = [d["fabrication"] for d in devs if d.get("fabrication")]
    setups = s.get("setups") or []
    lines = [ln for w in setups for ln in (w.get("lines") or [])]
    parts = [p for ln in lines for p in (ln.get("parts") or [])]
    meas = [m for m in (s.get("measurements") or []) if m.get("status", "current") == "current"]
    version = (s.get("curation") or {}).get("source_version", "the version read")
    out = []

    # Fabrication recipe: base-film deposition and the etch that patterns it.
    dep = any((f.get("base_film") or {}).get("deposition") for f in fabs)
    etch = any((f.get("patterning") or {}).get("etch") for f in fabs)
    if dep and etch:
        out.append(_row(key, "fab_recipe", "stated", "Deposition and etch are recorded"))
    elif fabs and (dep or etch or any(f.get("junction") for f in fabs)):
        out.append(_row(key, "fab_recipe", "partly", f"Recorded: {'deposition' if dep else 'etch' if etch else 'junction process only'}"))
    elif fabs:
        out.append(_row(key, "fab_recipe", "partly", "A fabrication block is recorded without deposition or etch"))
    else:
        out.append(_row(key, "fab_recipe", "not_found", f"No fabrication process recorded from {version}"))

    # Substrate preparation: cleaning, etching or annealing before deposition.
    subs = [f.get("substrate") or {} for f in fabs]
    if any(x.get("preparation") or x.get("anneal_C") is not None for x in subs):
        out.append(_row(key, "substrate_prep", "stated", "Preparation steps are recorded"))
    elif any(x.get("material") or x.get("grade") for x in subs):
        out.append(_row(key, "substrate_prep", "partly", "The substrate is named, its preparation is not recorded"))
    else:
        out.append(_row(key, "substrate_prep", "not_found", f"No substrate preparation recorded from {version}"))

    # Design values: the qubit design fields. Resonator geometry has no fields yet.
    qubits = [d for d in devs if d.get("type") in QUBIT_TYPES]
    qb = [d.get("qubit") or {} for d in qubits]
    dims = ("pad_length_um", "pad_width_um", "pad_gap_um", "n_array_junctions")
    if any(any(q.get(k) is not None for k in dims) for q in qb):
        out.append(_row(key, "design_values", "stated", "Design dimensions are recorded"))
    elif any(q for q in qb):
        out.append(_row(key, "design_values", "partly", "The design kind is recorded, not its dimensions"))
    elif qubits:
        out.append(_row(key, "design_values", "not_found", f"No qubit design recorded from {version}"))
    else:
        out.append(_row(key, "design_values", "not_checked", "Resonator and cavity geometry have no fields in the record yet"))

    # Wiring diagram.
    if not setups:
        out.append(_row(key, "wiring", "not_found", f"No wiring recorded from {version}"))
    elif any(p.get("stage") == "not_stated" for p in parts):
        out.append(_row(key, "wiring", "partly", "Some parts have no stated stage"))
    else:
        out.append(_row(key, "wiring", "stated", f"{len(setups)} setup{'s' if len(setups) > 1 else ''} recorded"))

    # Attenuation of every line that carries signals down.
    downs = [ln for ln in lines if ln.get("role") != "output" and ln.get("role") != "other"]
    known = [ln for ln in downs if ln.get("stated_attenuation_dB") is not None
             or any(p.get("part") == "attenuator" and p.get("dB") is not None for p in ln.get("parts") or [])]
    if not downs:
        out.append(_row(key, "attenuation", "not_found", "No input lines recorded"))
    elif len(known) == len(downs):
        out.append(_row(key, "attenuation", "stated", f"Attenuation known for all {len(downs)} input lines"))
    elif known:
        out.append(_row(key, "attenuation", "partly", f"Attenuation known for {len(known)} of {len(downs)} input lines"))
    else:
        out.append(_row(key, "attenuation", "not_found", "Input lines recorded without attenuation"))

    # Amplifier chain on the output lines.
    outs = [ln for ln in lines if ln.get("role") == "output"]
    amped = [ln for ln in outs if any(p.get("part") in AMPS for p in ln.get("parts") or [])]
    if not outs:
        out.append(_row(key, "amplifiers", "not_found", "No output line recorded"))
    elif len(amped) == len(outs):
        out.append(_row(key, "amplifiers", "stated", "Amplifiers recorded on every output line"))
    elif amped:
        out.append(_row(key, "amplifiers", "partly", f"Amplifiers recorded on {len(amped)} of {len(outs)} output lines"))
    else:
        out.append(_row(key, "amplifiers", "not_found", "Output lines recorded without amplifiers"))

    # Shielding (setup shielding or packaging) and filtering (filter parts).
    shield = any(w.get("shielding") for w in setups) or any(
        (f.get("packaging") or {}).get("magnetic_shield") or (f.get("packaging") or {}).get("ir_shielding") for f in fabs)
    filt = any(p.get("part") in FILTERS for p in parts)
    if shield and filt:
        out.append(_row(key, "shielding_filtering", "stated", "Shields and filters are recorded"))
    elif shield or filt:
        out.append(_row(key, "shielding_filtering", "partly", f"Only {'shielding' if shield else 'filtering'} is recorded"))
    elif setups:
        out.append(_row(key, "shielding_filtering", "not_found", "The recorded setups list no shields or filters"))
    else:
        out.append(_row(key, "shielding_filtering", "not_checked", "No setup recorded to check against"))

    # Measurement conditions: temperature, and photon number or power for resonator Q's.
    series = [x for x in (s.get("series") or []) if x.get("status", "current") == "current"]
    cond = lambda k: any((m.get("conditions") or {}).get(k) is not None for m in meas + series)
    xvars = {((sr.get("x") or {}).get("variable")) for sr in series}
    temp = cond("temperature_mK") or any(w.get("base_temperature_mK") is not None for w in setups) or "temperature" in xvars
    need_power = any(str(m.get("quantity", "")).startswith("Qi") for m in meas + series)
    power = cond("photon_number") or cond("power_dBm") or bool(xvars & {"photon_number", "power"})
    if temp and (power or not need_power):
        out.append(_row(key, "conditions", "stated", "Temperature" + (" and photon number or power" if need_power else "") + " recorded"))
    elif temp or power:
        out.append(_row(key, "conditions", "partly", "Recorded: " + ("temperature" if temp else "photon number or power")))
    else:
        out.append(_row(key, "conditions", "not_found", f"No measurement conditions recorded from {version}"))

    # Per-device numbers: digitized tables or figures, or figures still waiting to be digitized.
    if series or s.get("pending_figures"):
        n = len(series)
        out.append(_row(key, "per_device", "stated", f"{n} table{'s' if n != 1 else ''} or figures recorded" if n else "Figures with per-device data are listed for digitizing"))
    else:
        out.append(_row(key, "per_device", "not_found", "Only headline values recorded"))

    # Curated items.
    t = s.get("transparency") or {}
    for item in ("raw_data", "analysis_code"):
        e = t.get(item)
        if e:
            out.append(_row(key, item, e["state"], e.get("notes", ""), e.get("link", "")))
        else:
            out.append(_row(key, item, "not_checked", "Nobody has checked yet"))
    order = list(vocab["transparency_items"])
    return sorted(out, key=lambda r: order.index(r["item"]))
