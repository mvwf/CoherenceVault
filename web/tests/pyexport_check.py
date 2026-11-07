"""Runs the Python scripts the website exports and checks that they reproduce the website's numbers.

smoke.js, run with PY_EXPORT_DIR set, saves into that folder the script of one Analyze comparison (effect.py), the
ready-made scripts of the Python page (recipe*.py) and every within-paper comparison as the page computed it
(site_effects.json). This script then
  1. runs each saved script from start to finish against the built tables (QVAULT_DATA), and
  2. recomputes every comparison with the helper functions the exported scripts define, and checks the control, the
     counts, the ratio, the bootstrap interval, the Mann-Whitney p and the evidence against the page.

    PY_EXPORT_DIR=/tmp/qv node smoke.js
    QVAULT_DATA=data/build python web/tests/pyexport_check.py /tmp/qv
"""
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np

out = Path(sys.argv[1])
env = {**os.environ, "MPLBACKEND": "Agg"}
fails = 0
for script in sorted(out.glob("*.py")):
    r = subprocess.run([sys.executable, str(script)], env=env, capture_output=True, text=True, timeout=900)
    print(f"{'ok  ' if r.returncode == 0 else 'FAIL'} runs {script.name}")
    if r.returncode:
        print(r.stderr[-3000:])
        fails += 1

# The helpers are everything above the first cell that names a variable.
ns = {}
exec((out / "effect.py").read_text().split("\nCITEKEY, SERIES, VARIABLE = ")[0], ns)
pts = ns["qvault_table"]("qvault_series_points")
site = json.loads((out / "site_effects.json").read_text())
cache, worst, bad = {}, {"ratio": 0.0, "ci": 0.0, "p": 0.0}, []
for s in site:
    k = (s["key"], s["sid"], s["variable"])
    if k not in cache:
        cache[k] = ns["effect"](ns["per_device"](pts, s["key"], s["sid"]), s["variable"])
    r = cache[k][cache[k].level == s["level"]]
    if len(r) != 1:
        bad.append(f"{k} {s['level']}: not found in Python")
        continue
    r = r.iloc[0]
    control = {"only_change": "only this changes", "matched": "matched", "confounded": "confounded"}[s["control"]]
    if (r.control, r.baseline, r.n_baseline, r.n_changed, r.evidence) != (control, s["baseline"], s["nb"], s["nc"], s["evidence"]):
        bad.append(f"{k} {s['level']}: Python {r.control, r.baseline, r.n_baseline, r.n_changed, r.evidence}, "
                   f"page {control, s['baseline'], s['nb'], s['nc'], s['evidence']}")
    worst["ratio"] = max(worst["ratio"], abs(r.ratio / s["ratio"] - 1))
    if s["lo"]:
        worst["ci"] = max(worst["ci"], abs(r.ci_low / s["lo"] - 1), abs(r.ci_high / s["hi"] - 1))
    if s["p"] is not None:
        worst["p"] = max(worst["p"], abs(r.mann_whitney_p - s["p"]) / max(s["p"], 1e-12))
# The page's normal tail is good to 1.2e-7 (relative), everything else is the same arithmetic.
ok = not bad and worst["ratio"] < 1e-12 and worst["ci"] < 1e-12 and worst["p"] < 1e-6
print(f"{'ok  ' if ok else 'FAIL'} {len(site)} comparisons recomputed in Python, largest relative differences {worst}")
for b in bad[:20]:
    print("     ", b)
sys.exit(1 if fails or not ok else 0)
