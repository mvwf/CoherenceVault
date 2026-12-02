#!/usr/bin/env python3
"""Checks the `basis` field (schema/schema.md, "Bases"): the validator rule, the 2 pi of a rate stored as Gamma/2pi in
value_si, and the parameter sheet's EJ cell. No network.   python scripts/test_basis.py"""
from __future__ import annotations

import math
import sys

from qvlib import load_vocab, parameter_rows, to_si_basis
from validate import check_basis

fails = 0
VOCAB = load_vocab()


def check(name: str, ok: bool, got: object = "") -> None:
    global fails
    print(f"{'ok  ' if ok else 'FAIL'} {name}{'' if ok else f': got {got}'}")
    fails += 0 if ok else 1


def errors(entry: dict) -> list[str]:
    out: list[str] = []
    check_basis(entry, "m", VOCAB, out.append)
    return out


check("every quantity with bases offers unstated", all("unstated" in v["bases"] for v in VOCAB["quantities"].values() if v.get("bases")))
check("Gamma1, Gamma_phi, tan_delta and EJ have bases",
      {q for q, v in VOCAB["quantities"].items() if v.get("bases")} == {"Gamma1", "Gamma_phi", "tan_delta", "EJ"})
check("a tan_delta without a basis is an error", len(errors({"quantity": "tan_delta"})) == 1, errors({"quantity": "tan_delta"}))
check("a tan_delta with basis intrinsic passes", errors({"quantity": "tan_delta", "basis": "intrinsic"}) == [])
check("a basis from another quantity is an error", len(errors({"quantity": "EJ", "basis": "mode"})) == 1)
check("a basis on T1 is an error", len(errors({"quantity": "T1", "basis": "unstated"})) == 1)
check("T1 without a basis passes", errors({"quantity": "T1"}) == [])

check("Gamma/2pi of 1 per us is the decay rate 2 pi x 1e6 per s",
      math.isclose(to_si_basis(1.0, "1/us", "decay_rate_over_2pi"), 2 * math.pi * 1e6))
check("a decay rate is converted as it is", to_si_basis(3.0, "1/ms", "decay_rate") == 3e3)
check("an unstated rate stays as printed", to_si_basis(3.0, "1/ms", "unstated") == 3e3)
check("a quantity without basis converts as before", to_si_basis(2.0, "us") == 2e-6)

rec = {"devices": [{"id": "D1", "type": "transmon", "qubit": {"junction_config": "asymmetric_squid"}}],
       "measurements": [
           {"device": "D1", "quantity": "EJ", "basis": "per_junction", "value": 2.465, "unit": "GHz", "statistic": "reported"},
           {"device": "D1", "quantity": "EJ", "basis": "per_junction", "value": 8.045, "unit": "GHz", "statistic": "reported"},
           {"device": "D1", "quantity": "EC", "value": 352, "unit": "MHz", "statistic": "reported"}]}
rows = parameter_rows("test", rec)
check("one junction's EJ never fills the EJ cell", len(rows) == 1 and rows[0].get("EJ_GHz") is None, rows)
rec["measurements"].append({"device": "D1", "quantity": "EJ", "basis": "element", "value": 12.0, "unit": "GHz", "statistic": "reported"})
rows = parameter_rows("test", rec)
check("an element EJ fills it", rows[0].get("EJ_GHz") == 12.0, rows)
rec["measurements"][-1]["basis"] = "unstated"
check("an unstated EJ leaves it empty", parameter_rows("test", rec)[0].get("EJ_GHz") is None)

sys.exit(1 if fails else 0)
