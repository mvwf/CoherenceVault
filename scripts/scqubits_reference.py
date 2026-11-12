#!/usr/bin/env python3
"""Reference spectra from scqubits for the website's qubit levels solver (web/levels-engine.js).

    pip install scqubits            # not needed for anything else in Coherence Vault
    python scripts/scqubits_reference.py

The website cannot run scqubits (it needs QuTiP, which the in-browser Python does not have), so it solves the same
Hamiltonians itself. This script writes web/tests/levels_reference.json with the lowest energies scqubits gives for a
grid of transmon and fluxonium parameters, including the fluxonium parameters stored in Coherence Vault, and
web/tests/levels.test.js checks the website's solver against them. Run it again whenever levels-engine.js changes.
The reference values are model outputs for testing, never stored as data.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web" / "tests" / "levels_reference.json"


def main() -> int:
    try:
        import scqubits as scq
    except ImportError:
        print("scqubits is not installed: pip install scqubits", file=sys.stderr)
        return 1
    scq.settings.PROGRESSBAR_DISABLED = True
    cases = []
    # Transmon from the Cooper-pair box to the deep transmon regime, at and away from the charge sweet spot.
    for ec in (0.2, 0.3):
        for ratio in (1, 5, 20, 50, 100):
            for ng in (0.0, 0.25, 0.5):
                q = scq.Transmon(EJ=ratio * ec, EC=ec, ng=ng, ncut=30)
                cases.append({"kind": "transmon", "EJ": ratio * ec, "EC": ec, "ng": ng,
                              "evals": [float(x) for x in q.eigenvals(evals_count=6)]})
    # Fluxonium: generic values and the fits stored in Coherence Vault (nguyen2018high, ding2023high, somoroff2021millisecond).
    flux_sets = [(8.9, 2.5, 0.5, "generic"), (3.0, 0.84, 1.0, "nguyen2018high A"), (4.86, 0.84, 1.14, "nguyen2018high B"),
                 (1.65, 1.14, 0.19, "nguyen2018high G"), (6.27, 1.41, 0.80, "ding2023high A F1"),
                 (5.57, 1.08, 0.64, "somoroff2021millisecond")]
    for ej, ec, el, name in flux_sets:
        for flux in (0.5, 0.0, 0.3):
            q = scq.Fluxonium(EJ=ej, EC=ec, EL=el, flux=flux, cutoff=160)
            cases.append({"kind": "fluxonium", "EJ": ej, "EC": ec, "EL": el, "flux": flux, "name": name,
                          "evals": [float(x) for x in q.eigenvals(evals_count=6)]})
    OUT.write_text(json.dumps({"scqubits": scq.__version__, "cases": cases}, indent=1) + "\n")
    print(f"{len(cases)} cases from scqubits {scq.__version__} -> {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
