/* compare-engine.js: the arithmetic behind the Compare page (compare.js). Pure functions, tested by
 * web/tests/compare.test.js.
 *
 * Every number the Compare page plots is a stored value, shown in a display unit. The one conversion it offers is
 * between a qubit quality factor and its relaxation time, Q = 2 pi f T1. It uses the frequency the same paper states
 * for the same qubit, and a value without a stated frequency is left out (never estimated). Medians and the
 * cumulative fraction are summaries of the plotted values, drawn as analysis and never stored.
 */
(function (root) {
  "use strict";

  // Display unit per quantity: [unit text, factor from SI]. Times in microseconds, frequencies in GHz, rates in MHz.
  const TIME = ["µs", 1e6], GHZ = ["GHz", 1e-9], MHZ = ["MHz", 1e-6];
  const DISPLAY = {
    T1: TIME, T2R: TIME, T2E: TIME, T2CPMG: TIME, T1_purcell: TIME, T_phi: TIME,
    f01: GHZ, f_readout: GHZ, f_res: GHZ, mode_freq: GHZ,
    anharmonicity: MHZ, chi: MHZ, two_chi: MHZ, g_qr: MHZ, g_qq: MHZ, kappa: MHZ, kappa_ext: MHZ, kappa_int: MHZ,
    EJ: GHZ, EL: GHZ, EC: MHZ,
    Ic: ["nA", 1e9], C_sigma: ["fF", 1e15], Jc: ["µA/µm²", 1e-6],
  };
  // The unit a quantity is shown in, and the value of a row in that unit. Quantities not in the table keep their SI
  // value (quality factors, loss tangents, percentages and ratios are already dimensionless).
  const displayUnit = quantity => (DISPLAY[quantity] || ["", 1])[0];
  const toDisplay = (quantity, valueSI) => valueSI * (DISPLAY[quantity] || ["", 1])[1];

  // Q = 2 pi f T1, with f in GHz and T1 in microseconds (so the 1e9 and 1e-6 give 1e3).
  const qFromT1 = (t1us, fGHz) => 2 * Math.PI * fGHz * t1us * 1e3;
  const t1FromQ = (q, fGHz) => q / (2 * Math.PI * fGHz * 1e3);

  // Median of a list (the mean of the middle two for an even count).
  function median(xs) {
    const s = xs.filter(Number.isFinite).slice().sort((a, b) => a - b);
    if (!s.length) return NaN;
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  // Empirical cumulative distribution: the sorted values with the fraction of values at or below each one.
  function ecdf(xs) {
    const s = xs.filter(Number.isFinite).slice().sort((a, b) => a - b);
    return s.map((x, i) => ({ x, f: (i + 1) / s.length }));
  }

  // The same ECDF as a staircase, for drawing: flat to the right of each value, then a vertical step up.
  function ecdfSteps(xs) {
    const pts = ecdf(xs), out = [];
    pts.forEach((p, i) => { out.push({ x: p.x, y: i ? pts[i - 1].f : 0 }, { x: p.x, y: p.f }); });
    return out;
  }

  // A repeatable horizontal offset in [-w, w] for the i-th point of a strip, so a strip plot looks the same each time.
  const jitter = (i, w = 0.28) => (((i * 0.6180339887) % 1) * 2 - 1) * w;

  // A pin is one device of one paper. It is written "citekey~device" in a share link, "," between pins.
  const pinId = (citekey, device) => `${citekey}~${device}`;
  const parsePin = s => { const i = String(s).lastIndexOf("~"); return i > 0 ? { citekey: s.slice(0, i), device: s.slice(i + 1) } : null; };
  const parsePins = s => [...new Set(String(s || "").split(",").filter(Boolean))].filter(p => parsePin(p));

  // The values of one field across the pinned columns are "same" when every stated value is equal and at least two
  // columns state it. A row is "differs" when two stated values differ, and "partial" when only one column states it.
  function agreement(values) {
    const stated = values.filter(v => v !== "" && v != null).map(v => (Array.isArray(v) ? v.join(", ") : String(v)));
    if (stated.length < 2) return "partial";
    return stated.every(v => v === stated[0]) && stated.length === values.length ? "same" : stated.every(v => v === stated[0]) ? "partial" : "differs";
  }

  // A drive line in Qublitz's Fridge Noise Explorer (https://mvwf.github.io/qublitz/qublitz/fridge-noise.html), which models
  // thermal noise through attenuators on five stages: room temperature, 50 K, 4 K, still and mixing chamber. A line loads
  // there exactly when every attenuator states its dB and sits on 50 K, 4 K, still or the mixing chamber (at most 60 dB per
  // stage, the explorer's limit). The explorer's own stage temperatures are used, with the mixing chamber at the stated base
  // temperature. Returns { url, exact }: exact = false links to the explorer's published-wiring table instead, which also
  // models a cold plate.
  const QUBLITZ_FRIDGE = "https://mvwf.github.io/qublitz/qublitz/fridge-noise.html";
  const FRIDGE_ROW = { "50K": 1, "4K": 2, still: 3, mxc: 4 };
  function qublitzFridge(line, baseMK) {
    const att = ((line && line.parts) || []).filter(p => p.part === "attenuator" && !p.optional);
    const A = [0, 0, 0, 0, 0];
    const exact = att.length > 0 && att.every(p => typeof p.dB === "number" && isFinite(p.dB) && FRIDGE_ROW[p.stage] != null);
    if (exact) att.forEach(p => { A[FRIDGE_ROW[p.stage]] += p.dB * (p.count || 1); });
    if (!exact || A.some(v => v > 60)) return { url: `${QUBLITZ_FRIDGE}?from=qvault#qvCard`, exact: false };
    const mxc = typeof baseMK === "number" && baseMK > 0 && baseMK < 1000 ? +(baseMK / 1000).toPrecision(4) : 0.01;
    return { url: `${QUBLITZ_FRIDGE}?T=${[300, 50, 4, 0.7, mxc].join(",")}&A=${A.join(",")}&from=qvault`, exact: true };
  }

  const api = { DISPLAY, displayUnit, toDisplay, qFromT1, t1FromQ, median, ecdf, ecdfSteps, jitter, pinId, parsePin, parsePins, agreement, qublitzFridge };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.QVCompare = api;
})(typeof window !== "undefined" ? window : globalThis);
