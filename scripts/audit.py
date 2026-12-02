#!/usr/bin/env python3
"""Audit the database for internal consistency, beyond the schema rules that validate.py enforces.

    python scripts/audit.py              # print the findings, write data/build/cvault_audit.csv
    python scripts/audit.py --only KEY   # one record

validate.py decides whether a record may enter the database. This script asks a different question:
do the numbers a record stores agree with each other and with the physics that links them? Every
finding names the record, the device and the values involved, so that a person can open the paper at
the stated data_location and decide. A finding is a lead, not a verdict, and the script never edits a
record. Values it computes (an implied frequency, a refit) appear only in the finding, never in the
database, following rule 1 of CLAUDE.md.

Checks

* q_vs_t1. Per sub-device label, a stored qubit Q against 2 pi f T1 from the stored T1 of the same label,
  with f from the sub-device's mode_freq_GHz or a single device frequency. Without a single frequency, the
  frequency that Q and T1 imply must fall inside the device's stated frequency range.
* q_vs_t1_headline. The same for headline measurements of one statistic, when the device states a range
  (validate.py already covers a single frequency).
* qi_power. A resonator's low-power Qi may not exceed its high-power Qi or its fitted Q_other, and its
  single-photon Qi may not fall below the series sum of the fitted Q_TLS0 and Q_other, label by label.
* qi_qc. Loaded, internal and coupling Q must satisfy 1/Ql = 1/Qi + 1/Qc when all three are stored.
* tls_refit. Every Qi versus photon number sweep is refit with the standard TLS model
  1/Qi = (1/Q_TLS0) / (1 + n/n_c)^beta + 1/Q_other, and the fit is compared with the stored fit values.
* rate_vs_time. A stored Gamma1 and T1 of one device and statistic must be reciprocal.
* t2_order. Per label, a Ramsey T2 well above the echo T2 is unusual and worth a look.
* range. Every value converted to SI must sit in a plausible window for its quantity.
* summary. A stated median or mean against the per-device table of the same device and quantity (the
  numbers behind validate.py's warning, with the subset of labels used).
* duplicate. Two current measurements of one device, quantity, statistic, labels and conditions with
  different values.
* superseded_log. A superseded value whose record has no row in logs/version_log.csv.
* version_form. A source_version that is neither VoR nor arXiv:NNNN.NNNNNvN.
* transmon_f01, anharmonicity_ec, ej_ec_ratio. A transmon's f01 against sqrt(8 EJ EC) - EC, its anharmonicity
  against -EC, and a stated EJ/EC against EJ and EC, per sub-device on the parameter sheet.
* chi_model. A stored chi (or two_chi) against the transmon dispersive shift 2 g^2 alpha / (Delta (Delta + alpha)),
  with alpha taken as -|alpha| because a stored magnitude is allowed.
  A factor of two usually means the source's convention was filed under the wrong one of chi and two_chi.
* purcell. A measured T1 may not exceed the Purcell limit the source states.
* tier_method. A record whose tier is D (abstract only) while it stores tables read from the full text.
"""
from __future__ import annotations

import argparse
import csv
import math
import re
import statistics
import sys
from collections import defaultdict
from pathlib import Path


sys.path.insert(0, str(Path(__file__).resolve().parent))
from qvlib import BUILD_DIR, LOG_DIR, load_sources, parameter_rows, series_points, sub_device_map, to_si, to_si_basis, T2_QUANTITIES  # noqa: E402

OUT = BUILD_DIR / "cvault_audit.csv"
REVIEWED = LOG_DIR / "audit_reviewed.csv"   # findings a curator looked at: citekey,check,device,match,resolution,reviewed_by,date
QUBIT_TYPES = {"transmon", "fluxonium", "flux_qubit", "gatemon", "xmon", "merged_element_transmon", "qubit"}
LOW_POWER = ("Qi_SP", "Qi_LP")
TOL_Q = 0.25          # same tolerance as validate.py for Q = 2 pi f T1
TOL_RANGE = 0.10      # slack on a stated frequency range
# Plausible windows in SI, wide on purpose: a value outside is almost surely a unit or transcription slip.
RANGES = {
    "T1": (1e-9, 100.0), "T2R": (1e-9, 100.0), "T2E": (1e-9, 100.0), "T2CPMG": (1e-9, 100.0),
    "T2DD": (1e-9, 100.0), "T2": (1e-9, 100.0), "Q": (1e2, 1e13), "Qi_SP": (1e2, 1e13),
    "Qi_LP": (1e2, 1e13), "Qi_HP": (1e2, 1e13), "Qi": (1e2, 1e13), "Qc": (1e1, 1e12),
    "Q_TLS0": (1e2, 1e13), "Q_other": (1e2, 1e13), "tan_delta": (1e-11, 1.0),
    "F1Q": (50, 100), "F2Q": (50, 100), "readout_error": (0, 50), "yield": (0, 100),
    "Gamma1": (1e-2, 1e9), "Gamma_phi": (1e-2, 1e9),
    "f01": (1e7, 3e10), "f_readout": (1e8, 3e10), "f_res": (1e7, 3e10), "anharmonicity": (-2e10, 2e10),
    "EJ": (1e7, 1e12), "EC": (1e5, 5e10), "EL": (1e5, 5e10), "EJ_EC": (0.1, 1e4),
    "kappa": (1.0, 1e9), "chi": (-1e9, 1e9), "two_chi": (-1e9, 1e9), "g_qr": (1e4, 5e9),
    "g_qq": (1e3, 5e9), "zz": (-1e9, 1e9), "T_eff": (1e-3, 1.0), "P_excited": (0, 100),
}


class Findings:
    def __init__(self) -> None:
        self.rows: list[dict] = []

    def add(self, key, device, check, severity, detail, where="") -> None:
        self.rows.append({"citekey": key, "device": device or "", "check": check, "severity": severity,
                          "detail": detail, "where": where, "resolution": ""})


def cur(x: dict) -> bool:
    return x.get("status", "current") == "current"


def fmt(v: float) -> str:
    return f"{v:.3g}"


def single_freq(dev: dict) -> float | None:
    lo, hi = dev.get("freq_GHz_min"), dev.get("freq_GHz_max")
    if lo is not None and hi is not None and abs(hi - lo) <= 1e-9 * max(1, abs(hi)):
        return float(lo)
    return None


def label_table(key: str, rec: dict, dev_id: str, quantity: str, stat: set[str] | None = None) -> dict[str, tuple]:
    """label -> (value_si, series id, data_location) for current per_device series of one quantity."""
    out = {}
    for s in rec.get("series") or []:
        if not cur(s) or s.get("device") != dev_id or s.get("kind") != "per_device" or s.get("quantity") != quantity:
            continue
        if stat is not None and s.get("statistic", "single") not in stat:
            continue
        for p in series_points(key, s):
            if p.get("value") is None or p.get("qualifier"):
                continue
            out.setdefault(str(p.get("label")), (to_si(float(p["value"]), s["unit"]), s["id"], s.get("data_location", "")))
    return out


def label_freqs(dev: dict) -> dict[str, float]:
    return {lab: float(a["mode_freq_GHz"]) * 1e9 for lab, a in sub_device_map(dev).items()
            if isinstance(a.get("mode_freq_GHz"), (int, float))}


# ---------------------------------------------------------------- checks

def check_q_vs_t1(key, rec, dev, F) -> None:
    did = dev["id"]
    for stat_set in ({"single", "best", "max_single"}, {"time_avg"}, {"median"}, {"mean"}):
        qs = label_table(key, rec, did, "Q", stat_set)
        t1 = label_table(key, rec, did, "T1", stat_set)
        if not qs or not t1:
            continue
        fl, f0 = label_freqs(dev), single_freq(dev)
        lo, hi = dev.get("freq_GHz_min"), dev.get("freq_GHz_max")
        for lab in sorted(set(qs) & set(t1)):
            q, sq, _ = qs[lab]
            t, st, _ = t1[lab]
            f = fl.get(lab) or (f0 * 1e9 if f0 else None)
            if f:
                ratio = q / (2 * math.pi * f * t)
                if abs(ratio - 1) > TOL_Q:
                    F.add(key, did, "q_vs_t1", "warn",
                          f"label {lab}: Q {fmt(q)} ({sq}) is {ratio:.2f} x 2 pi f T1 with f {f / 1e9:.3f} GHz and T1 {fmt(t * 1e6)} us ({st})",
                          f"{sq}, {st}")
            elif lo is not None and hi is not None:
                fi = q / (2 * math.pi * t) / 1e9
                if not (lo * (1 - TOL_RANGE) <= fi <= hi * (1 + TOL_RANGE)):
                    F.add(key, did, "q_vs_t1", "warn",
                          f"label {lab}: Q {fmt(q)} ({sq}) and T1 {fmt(t * 1e6)} us ({st}) imply f {fi:.2f} GHz, outside the stated {lo} to {hi} GHz",
                          f"{sq}, {st}")


def check_q_vs_t1_headline(key, rec, dev, F) -> None:
    did, lo, hi = dev["id"], dev.get("freq_GHz_min"), dev.get("freq_GHz_max")
    if lo is None or hi is None or single_freq(dev):
        return
    by = defaultdict(dict)
    for m in rec.get("measurements") or []:
        if cur(m) and m.get("device") == did and m.get("quantity") in ("Q", "T1") and not m.get("qualifier") \
                and not (m.get("conditions") or {}).get("freq_GHz"):
            by[(m["statistic"], m.get("per_device_statistic"), tuple(m.get("labels") or ()))][m["quantity"]] = (to_si(m["value"], m["unit"]), m.get("data_location", ""))
    for (stat, _pds, labs), d in by.items():
        if "Q" in d and "T1" in d and stat in ("best", "median", "mean", "single", "max_single"):
            fi = d["Q"][0] / (2 * math.pi * d["T1"][0]) / 1e9
            if not (lo * (1 - TOL_RANGE) <= fi <= hi * (1 + TOL_RANGE)):
                F.add(key, did, "q_vs_t1_headline", "warn",
                      f"{stat} Q {fmt(d['Q'][0])} and T1 {fmt(d['T1'][0] * 1e6)} us imply f {fi:.2f} GHz, outside the stated {lo} to {hi} GHz"
                      + (f" (labels {', '.join(labs)})" if labs else ""),
                      f"{d['Q'][1]} / {d['T1'][1]}")


def check_qi_power(key, rec, dev, F) -> None:
    did = dev["id"]
    tabs = {q: label_table(key, rec, did, q) for q in ("Qi_SP", "Qi_LP", "Qi_HP", "Q_TLS0", "Q_other")}
    for low in LOW_POWER:
        for lab in sorted(tabs[low]):
            ql = tabs[low][lab][0]
            for high in ("Qi_HP", "Q_other"):
                if lab in tabs[high] and ql > tabs[high][lab][0] * 1.05:
                    F.add(key, did, "qi_power", "warn",
                          f"label {lab}: {low} {fmt(ql)} exceeds {high} {fmt(tabs[high][lab][0])}",
                          f"{tabs[low][lab][1]}, {tabs[high][lab][1]}")
            if low == "Qi_SP" and lab in tabs["Q_TLS0"] and lab in tabs["Q_other"]:
                floor = 1 / (1 / tabs["Q_TLS0"][lab][0] + 1 / tabs["Q_other"][lab][0])
                if ql < floor * 0.9:
                    F.add(key, did, "qi_power", "warn",
                          f"label {lab}: Qi_SP {fmt(ql)} is below the zero-power model value {fmt(floor)} from Q_TLS0 and Q_other",
                          f"{tabs[low][lab][1]}")
    # headline values of one device
    hv = defaultdict(list)
    for m in rec.get("measurements") or []:
        if cur(m) and m.get("device") == did and not m.get("qualifier") and not m.get("labels"):
            hv[(m["quantity"], m["statistic"])].append(m["value"])
    for stat in ("median", "mean", "best"):
        for low in LOW_POWER:
            a, b = hv.get((low, stat)), hv.get(("Qi_HP", stat))
            if a and b and len(a) == 1 and len(b) == 1 and a[0] > b[0] * 1.05:
                F.add(key, did, "qi_power", "warn", f"{stat} {low} {fmt(a[0])} exceeds {stat} Qi_HP {fmt(b[0])}")


def check_qi_qc(key, rec, dev, F) -> None:
    did = dev["id"]
    qi, qc, ql = (label_table(key, rec, did, q) for q in ("Qi", "Qc", "Ql"))
    for lab in sorted(set(qi) & set(qc) & set(ql)):
        pred = 1 / (1 / qi[lab][0] + 1 / qc[lab][0])
        if abs(ql[lab][0] / pred - 1) > 0.1:
            F.add(key, did, "qi_qc", "warn", f"label {lab}: Ql {fmt(ql[lab][0])} vs {fmt(pred)} from Qi and Qc")


LO_P = [math.log(1e2), math.log(1e2), math.log(1e-4), 0.05]     # bounds of the TLS fit parameters
HI_P = [math.log(1e12), math.log(1e12), math.log(1e9), 1.5]


def tls_model(p: list[float], n: list[float]) -> list[float]:
    """log(1/Qi) for parameters log(Q_TLS0), log(Q_other), log(n_c), beta."""
    qt, qo, nc, beta = math.exp(p[0]), math.exp(p[1]), math.exp(p[2]), p[3]
    return [math.log(1 / qt / (1 + x / nc) ** beta + 1 / qo) for x in n]


def solve(A: list[list[float]], b: list[float]) -> list[float]:
    """Gaussian elimination with partial pivoting for the small normal equations of the fit."""
    k = len(b)
    M = [row[:] + [b[i]] for i, row in enumerate(A)]
    for c in range(k):
        piv = max(range(c, k), key=lambda r: abs(M[r][c]))
        M[c], M[piv] = M[piv], M[c]
        if abs(M[c][c]) < 1e-300:
            return [0.0] * k
        for r in range(c + 1, k):
            f = M[r][c] / M[c][c]
            for j in range(c, k + 1):
                M[r][j] -= f * M[c][j]
    x = [0.0] * k
    for c in reversed(range(k)):
        x[c] = (M[c][k] - sum(M[c][j] * x[j] for j in range(c + 1, k))) / M[c][c]
    return x


def sse(p, n, y) -> float:
    return sum((a - b) ** 2 for a, b in zip(tls_model(p, n), y))


def fit_tls(n: list[float], qi: list[float]) -> tuple[list[float], float] | None:
    """Least squares in log(1/Qi) by Levenberg-Marquardt from a small grid of starts. Returns (params, rms)."""
    y = [math.log(1 / q) for q in qi]
    lo, hi = math.log(max(min(n), 1e-3)), math.log(max(max(n), 1.0))
    best = None
    for i in range(5):
        nc0 = math.exp(lo + (hi - lo) * i / 4)
        for b0 in (0.2, 0.5):
            p = [math.log(min(qi)), math.log(max(qi) * 1.2), math.log(nc0), b0]
            lam = 1e-2
            for _ in range(200):
                f0 = tls_model(p, n)
                r = [a - b for a, b in zip(f0, y)]
                J = []
                for k in range(4):
                    dp = p[:]
                    dp[k] += 1e-6
                    J.append([(a - b) / 1e-6 for a, b in zip(tls_model(dp, n), f0)])
                A = [[sum(J[i][t] * J[j][t] for t in range(len(n))) for j in range(4)] for i in range(4)]
                g = [sum(J[i][t] * r[t] for t in range(len(n))) for i in range(4)]
                for i2 in range(4):
                    A[i2][i2] += lam * (A[i2][i2] + 1e-12)
                step = solve(A, [-x for x in g])
                pn = [min(max(a + d, l), h) for a, d, l, h in zip(p, step, LO_P, HI_P)]
                if sse(pn, n, y) < sum(x * x for x in r):
                    p, lam = pn, lam / 3
                    if math.sqrt(sum(d * d for d in step)) < 1e-9:
                        break
                else:
                    lam *= 4
                    if lam > 1e8:
                        break
            rms = math.sqrt(sse(p, n, y) / len(n))
            if best is None or rms < best[1]:
                best = (p, rms)
    return best


def check_tls_refit(key, rec, F) -> None:
    for s in rec.get("series") or []:
        if not cur(s) or s.get("kind") != "sweep" or s.get("quantity") not in ("Qi",) \
                or (s.get("x") or {}).get("variable") != "photon_number":
            continue
        pts = [p for p in series_points(key, s) if p.get("value") and p.get("x") and not p.get("qualifier")]
        if len(pts) < 5:
            F.add(key, s["device"], "tls_refit", "info", f"series {s['id']}: {len(pts)} points, too few to refit")
            continue
        n = [float(p["x"]) for p in pts]
        qi = [float(p["value"]) for p in pts]
        res = fit_tls(n, qi)
        if res is None:
            continue
        p, rms = res
        qt, qo, nc, beta = math.exp(p[0]), math.exp(p[1]), math.exp(p[2]), p[3]
        lab = s.get("label")
        # A fit pinned at a parameter bound has a flat direction: its values are not determined by the data, differ
        # between machines in the last digits, and would make the committed audit table unreproducible.
        pinned = [nm for k, nm in enumerate(("Q_TLS0", "Q_other", "n_c", "beta"))
                  if abs(p[k] - LO_P[k]) < 1e-6 or abs(p[k] - HI_P[k]) < 1e-6]
        if pinned:
            F.add(key, s["device"], "tls_refit", "info",
                  f"series {s['id']}{' label ' + str(lab) if lab else ''}: the TLS model is not constrained by these "
                  f"{len(pts)} points ({', '.join(pinned)} at the fit bound), so no refit values are reported",
                  s.get("data_location", ""))
            continue
        text = (f"series {s['id']}{' label ' + str(lab) if lab else ''}: refit Q_TLS0 {fmt(qt)}, Q_other {fmt(qo)}, "
                f"n_c {fmt(nc)}, beta {beta:.2f}, rms {rms:.3f} in ln(1/Qi), {len(pts)} points")
        stored = {}
        for q in ("Q_TLS0", "Q_other"):
            t = label_table(key, rec, s["device"], q)
            if lab is not None and str(lab) in t:
                stored[q] = t[str(lab)][0]
            for m in rec.get("measurements") or []:     # only a value stated for the swept label compares
                if cur(m) and lab is not None and m.get("device") == s["device"] and m.get("quantity") == q and \
                        [str(x) for x in (m.get("labels") or [])] == [str(lab)]:
                    stored.setdefault(q, m["value"])
        sev = "info"
        for q, fitted in (("Q_TLS0", qt), ("Q_other", qo)):
            if q in stored:
                ratio = fitted / stored[q]
                text += f"; stored {q} {fmt(stored[q])} (refit / stored {ratio:.2f})"
                if not 0.5 <= ratio <= 2.0:
                    sev = "warn"
        if not stored:
            text += ("; no stored fit values for this label to compare" if lab is not None else
                     "; the sweep names no sub-device, so no stored fit value can be paired with it")
        F.add(key, s["device"], "tls_refit", sev, text, s.get("data_location", ""))


def check_rate_vs_time(key, rec, dev, F) -> None:
    did = dev["id"]
    by = defaultdict(dict)
    for m in rec.get("measurements") or []:
        if cur(m) and m.get("device") == did and m["quantity"] in ("T1", "Gamma1") and not m.get("qualifier"):
            k = (m["statistic"], tuple(m.get("labels") or ()), str(m.get("conditions") or {}))
            by[k][m["quantity"]] = to_si_basis(m["value"], m["unit"], m.get("basis"))   # Gamma1 as the decay rate 1/T1
            if m["quantity"] == "Gamma1":
                by[k]["basis"] = m.get("basis")
    for k, d in by.items():
        if "T1" in d and "Gamma1" in d:
            prod = d["T1"] * d["Gamma1"]
            # A rate of unstated basis may be Gamma1 or Gamma1/2pi, so either product passes.
            ok = 0.8 <= prod <= 1.25 or (d.get("basis") == "unstated" and 0.8 <= prod * 2 * math.pi <= 1.25)
            if not ok:
                F.add(key, did, "rate_vs_time", "warn", f"{k[0]} T1 {fmt(d['T1'])} s and Gamma1 {fmt(d['Gamma1'])} 1/s are not reciprocal (product {prod:.2f})")


def check_t2_order(key, rec, dev, F) -> None:
    did = dev["id"]
    for st in ({"single", "best", "max_single"}, {"time_avg"}, {"median"}, {"mean"}):
        r, e = label_table(key, rec, did, "T2R", st), label_table(key, rec, did, "T2E", st)
        for lab in sorted(set(r) & set(e)):
            if r[lab][0] > 1.2 * e[lab][0]:
                F.add(key, did, "t2_order", "info",
                      f"label {lab}: T2R {fmt(r[lab][0] * 1e6)} us exceeds T2E {fmt(e[lab][0] * 1e6)} us by {r[lab][0] / e[lab][0]:.2f}x",
                      f"{r[lab][1]}, {e[lab][1]}")


def check_ranges(key, rec, F) -> None:
    def test(q, v, unit, dev, where):
        if q not in RANGES or v is None:
            return
        si = to_si(float(v), unit)
        lo, hi = RANGES[q]
        if not lo <= si <= hi:
            F.add(key, dev, "range", "error", f"{q} = {v} {unit} is outside the plausible window {lo:g} to {hi:g} (SI)", where)
    for m in rec.get("measurements") or []:
        if cur(m):
            test(m["quantity"], m["value"], m["unit"], m.get("device"), m.get("data_location", ""))
            if m.get("uncertainty") is not None and m["uncertainty"] > abs(m["value"]) and m["quantity"] not in ("Rn_change",):
                F.add(key, m.get("device"), "range", "warn",
                      f"{m['quantity']} {m['value']} {m['unit']} has an uncertainty {m['uncertainty']} larger than the value",
                      m.get("data_location", ""))
    for s in rec.get("series") or []:
        if cur(s):
            for p in series_points(key, s):
                test(s["quantity"], p.get("value"), s["unit"], s.get("device"), f"series {s['id']}")


COMPARABLE = {"single", "time_avg", "mean", "median"}   # table statistics whose median or mean means something


def check_summary(key, rec, dev, F) -> None:
    """A stated median or mean must match at least one comparable per_device table of the same quantity."""
    did = dev["id"]
    for m in rec.get("measurements") or []:
        if not cur(m) or m.get("device") != did or m["statistic"] not in ("median", "mean") or m.get("qualifier"):
            continue
        labs = {str(x) for x in (m.get("labels") or [])}
        stated = to_si(m["value"], m["unit"])
        want = {m["per_device_statistic"]} if m.get("per_device_statistic") else COMPARABLE
        tried = []
        for s in rec.get("series") or []:
            if not cur(s) or s.get("device") != did or s.get("kind") != "per_device" or s.get("quantity") != m["quantity"] \
                    or s.get("statistic", "single") not in want:
                continue
            vals = [to_si(float(p["value"]), s["unit"]) for p in series_points(key, s)
                    if p.get("value") is not None and not p.get("qualifier") and (not labs or str(p.get("label")) in labs)]
            if len(vals) < 2 or (isinstance(m.get("n"), int) and m["n"] != len(vals)):
                continue
            calc = statistics.median(vals) if m["statistic"] == "median" else statistics.fmean(vals)
            tried.append((s, calc, len(vals)))
        if tried and all(abs(c / stated - 1) > 0.05 for _, c, _ in tried):
            parts = "; ".join(f"{fmt(c / to_si(1, m['unit']))} over {n} points of {s['id']} ({s.get('data_location', '')}, {s.get('statistic', 'single')})"
                              for s, c, n in tried)
            F.add(key, did, "summary", "warn",
                  f"stated {m['statistic']} {m['quantity']} {m['value']} {m['unit']} ({m.get('data_location', '')}) matches no table: {parts}"
                  + (f", labels {sorted(labs)}" if labs else ", all labels"),
                  m.get("data_location", ""))


def check_duplicates(key, rec, F) -> None:
    seen = {}
    for m in rec.get("measurements") or []:
        if not cur(m):
            continue
        k = (m["device"], m["quantity"], m["statistic"], m.get("per_device_statistic"), m.get("n"), tuple(map(str, m.get("labels") or ())),
             tuple(sorted((m.get("conditions") or {}).items())), m.get("qualifier"))
        if k in seen and seen[k] != m["value"]:
            F.add(key, m["device"], "duplicate", "info",
                  f"two current {m['statistic']} {m['quantity']} values {seen[k]} and {m['value']} {m['unit']} that only their notes tell apart "
                  "(give them labels, conditions or separate devices so that a query can)",
                  m.get("data_location", ""))
        seen.setdefault(k, m["value"])


VERSION_RE = re.compile(r"^(VoR|arXiv:\d{4}\.\d{4,5}v\d+|arXiv:[a-z\-]+/\d{7}v\d+)$")


def check_versions(key, rec, logged: set[str], F) -> None:
    cv = (rec.get("curation") or {}).get("source_version")
    if cv and not VERSION_RE.match(str(cv)):
        F.add(key, "", "version_form", "warn", f"curation.source_version '{cv}' is not VoR or arXiv:NNNN.NNNNNvN")
    for d in rec.get("devices") or []:
        for blk in ("qubit", "fabrication"):
            v = (d.get(blk) or {}).get("source_version")
            if v and not VERSION_RE.match(str(v)):
                F.add(key, d["id"], "version_form", "warn", f"{blk} block source_version '{v}' is not VoR or arXiv:NNNN.NNNNNvN")
    for group in ("measurements", "series"):
        for x in rec.get(group) or []:
            v = x.get("source_version")
            if v and not VERSION_RE.match(str(v)):
                F.add(key, x.get("device"), "version_form", "warn" if cur(x) else "info",
                      f"{'' if cur(x) else 'superseded '}{group[:-1]} {x.get('quantity')} source_version '{v}' is not VoR or arXiv:NNNN.NNNNNvN")
            if not cur(x) and key not in logged:
                F.add(key, x.get("device"), "superseded_log", "warn",
                      f"superseded {group[:-1]} {x.get('quantity')} has no row for this record in logs/version_log.csv")


def check_circuit(key, rec, F) -> None:
    """Hamiltonian consistency of the parameter sheet rows (stored values only, compared in the finding)."""
    for r in parameter_rows(key, rec):
        lab, did = r["label"] or "(device)", r["device_id"]
        g = {k: r.get(k) for k in r if r.get(k) not in (None, "")}
        tag = f"label {lab}"
        transmon = r["type"] in ("transmon", "xmon", "merged_element_transmon", "gatemon")
        f01, ej, ec, al = g.get("f01_GHz"), g.get("EJ_GHz"), g.get("EC_MHz"), g.get("anharmonicity_MHz")
        if transmon and f01 and ej and ec:
            pred = math.sqrt(8 * ej * ec / 1e3) - ec / 1e3
            if abs(f01 / pred - 1) > 0.10:
                F.add(key, did, "transmon_f01", "warn",
                      f"{tag}: f01 {f01} GHz vs sqrt(8 EJ EC) - EC = {pred:.3f} GHz from EJ {ej} GHz and EC {ec} MHz "
                      "(check the EC convention and whether f01 is at the sweet spot)", r["sources"])
        if transmon and al and ec and (ej is None or ej / (ec / 1e3) > 20):
            if not 0.7 <= abs(al) / ec <= 1.5:     # many papers print |alpha|, so compare magnitudes
                F.add(key, did, "anharmonicity_ec", "warn",
                      f"{tag}: |anharmonicity| {abs(al)} MHz vs EC {ec} MHz (a transmon has |alpha| close to EC, check the EC convention)",
                      r["sources"])
        if g.get("EJ_EC_x") and ej and ec:
            if abs(g["EJ_EC_x"] / (ej / (ec / 1e3)) - 1) > 0.05:
                F.add(key, did, "ej_ec_ratio", "warn", f"{tag}: stated EJ/EC {g['EJ_EC_x']} vs {ej / (ec / 1e3):.1f} from EJ and EC", r["sources"])
        fr, gq = g.get("f_readout_GHz"), g.get("g_qr_MHz")
        chi_full = g.get("two_chi_MHz") if g.get("two_chi_MHz") is not None else (2 * g["chi_MHz"] if g.get("chi_MHz") is not None else None)
        if transmon and f01 and fr and gq and al and chi_full is not None:
            d = (f01 - fr) * 1e3                                   # MHz
            al = -abs(al)    # a transmon's alpha is negative, and the vocabulary allows a stored magnitude
            if abs(d) > 5 * gq and abs(d + al) > 5 * gq:          # dispersive regime only
                pred = 2 * gq ** 2 * al / (d * (d + al))           # full g-e shift 2 chi in MHz
                ratio = abs(chi_full) / abs(pred)
                if not 0.5 <= ratio <= 2.0:
                    which = "two_chi" if g.get("two_chi_MHz") is not None else "chi"
                    hint = " (a factor near 2 suggests chi and two_chi are swapped)" if 1.6 < ratio < 2.5 or 0.4 < ratio < 0.62 else ""
                    F.add(key, did, "chi_model", "warn",
                          f"{tag}: stored {which} gives a g-e shift of {abs(chi_full):.3g} MHz, the transmon dispersive formula gives "
                          f"{abs(pred):.3g} MHz from g {gq} MHz, detuning {d:.0f} MHz and alpha {al} MHz{hint}", r["sources"])
        tp, t1 = g.get("T1_purcell_us"), g.get("T1_us")
        if tp and t1 and t1 > tp * 1.05:
            F.add(key, did, "purcell", "warn", f"{tag}: T1 {t1} us exceeds the stated Purcell limit {tp} us", r["sources"])


def check_t2_limit(key, rec, F) -> None:
    """T2 above 2 T1 on one row of the parameter sheet. One measurement cannot give that, so the pair comes from different
    statistics or cooldowns, or from a value the paper doubts. The website plots such points hollow; this lists them."""
    for r in parameter_rows(key, rec):
        t1 = r.get("T1_us")
        for c, name in (("T2E_us", "T2E"), ("T2R_us", "T2R")):
            t2 = r.get(c)
            if t1 in (None, "") or t2 in (None, ""):
                continue
            t1, t2 = float(t1), float(t2)
            if t1 > 0 and t2 > 2.04 * t1:
                F.add(key, r.get("device_id"), "t2_over_2t1", "warn",
                      f"{r.get('label') or 'device'}: {name} {fmt(t2)} us is {t2 / (2 * t1):.2f} x 2T1 (T1 {fmt(t1)} us); the two values cannot be from one measurement",
                      str(r.get("sources", "")))


def check_tier(key, rec, F) -> None:
    tier = (rec.get("curation") or {}).get("tier")
    tab = [s["id"] for s in rec.get("series") or [] if cur(s) and s.get("method") == "table"]
    if tier == "D" and tab:
        F.add(key, "", "tier_method", "warn", f"tier D (abstract only) but stores tables {', '.join(tab)} read from the full text")


def audit(only: list[str] | None = None) -> Findings:
    F = Findings()
    src = load_sources()
    logged = set()
    with open(LOG_DIR / "version_log.csv", newline="") as fh:
        for r in csv.DictReader(fh):
            logged.add(r["citekey"])
    for key, rec in src.items():
        if only and key not in only:
            continue
        for dev in rec.get("devices") or []:
            check_q_vs_t1(key, rec, dev, F)
            check_q_vs_t1_headline(key, rec, dev, F)
            check_qi_power(key, rec, dev, F)
            check_qi_qc(key, rec, dev, F)
            check_rate_vs_time(key, rec, dev, F)
            check_t2_order(key, rec, dev, F)
            check_summary(key, rec, dev, F)
        check_tls_refit(key, rec, F)
        check_ranges(key, rec, F)
        check_duplicates(key, rec, F)
        check_versions(key, rec, logged, F)
        check_tier(key, rec, F)
        check_circuit(key, rec, F)
        check_t2_limit(key, rec, F)
    return F


SEVERITY_ORDER = {"error": 0, "warn": 1, "info": 2, "reviewed": 3}


def write(F: Findings, marked: bool = False) -> int:
    """Write the findings, marked against logs/audit_reviewed.csv, to data/build/cvault_audit.csv."""
    if not marked:
        mark_reviewed(F, quiet=True)
    F.rows.sort(key=lambda r: (SEVERITY_ORDER[r["severity"]], r["check"], r["citekey"]))
    with open(OUT, "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=["citekey", "device", "check", "severity", "detail", "where", "resolution"])
        w.writeheader()
        w.writerows(F.rows)
    return len(F.rows)


def mark_reviewed(F: Findings, quiet: bool = False) -> int:
    """Findings that match a row of logs/audit_reviewed.csv become 'reviewed' and carry its resolution."""
    if not REVIEWED.exists():
        return 0
    with open(REVIEWED, newline="") as fh:
        rows = list(csv.DictReader(fh))
    used = set()
    for f in F.rows:
        for i, r in enumerate(rows):
            if r["citekey"] == f["citekey"] and r["check"] == f["check"] and r.get("device", "") in ("", f["device"]) \
                    and r["match"] in f["detail"]:
                f["severity"], f["resolution"] = "reviewed", f"{r['resolution']} ({r['reviewed_by']}, {r['date']})"
                used.add(i)
                break
    for i, r in enumerate(rows):
        if not quiet and i not in used and (not a_only or r["citekey"] in a_only):
            print(f"note: reviewed row {i + 2} of {REVIEWED.name} matches no finding any more: {r['citekey']} {r['check']} '{r['match']}'")
    return len(used)


a_only: list[str] = []


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--only", nargs="*", help="citekeys to audit")
    ap.add_argument("--no-write", action="store_true", help="print only")
    a = ap.parse_args()
    global a_only
    a_only = a.only or []
    F = audit(a.only)
    mark_reviewed(F)
    order = SEVERITY_ORDER
    F.rows.sort(key=lambda r: (order[r["severity"]], r["check"], r["citekey"]))
    for r in F.rows:
        print(f"{r['severity'].upper():5} {r['check']:16} [{r['citekey']}] {r['device']}: {r['detail']}")
    counts = {s: sum(r["severity"] == s for r in F.rows) for s in order}
    print(f"\n{len(F.rows)} findings: {counts['error']} error, {counts['warn']} warn, {counts['info']} info, "
          f"{counts['reviewed']} reviewed")
    if not a.no_write and not a.only:
        write(F, marked=True)
        print(f"-> {OUT.relative_to(OUT.parents[2])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
