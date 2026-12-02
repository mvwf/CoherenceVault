/* physics-engine.js: the models and arithmetic behind the Physics page (physics.js). Pure functions, tested by
 * web/tests/physics.test.js. Everything here is computed from stored values or from a model the reader controls.
 * Nothing it returns is stored.
 *
 * Units. Frequencies in GHz (f01, f) or MHz (g, detuning, kappa, all divided by 2 pi as papers print them), times in
 * microseconds, photon numbers and Q dimensionless, temperatures in mK.
 */
(function (root) {
  "use strict";

  const H = 6.62607015e-34, KB = 1.380649e-23;   // exact SI values (CODATA 2018)

  // Quality factor of a qubit with energy relaxation time T1 at frequency f: Q = 2 pi f T1 = omega T1.
  const qFromT1 = (t1_us, f_GHz) => 2 * Math.PI * f_GHz * 1e9 * t1_us * 1e-6;
  const t1FromQ = (q, f_GHz) => q / (2 * Math.PI * f_GHz * 1e9) * 1e6;

  // Participation model of dielectric loss: 1/Q = sum over regions of p_i tan delta_i, where p_i is the fraction of
  // the electric-field energy stored in region i (Wenner et al. 2011, Wang et al. 2015). Two regions here: a lossy
  // surface layer holding the fraction p_s of the energy and the bulk substrate holding the rest. Returns 1/Q, Q and
  // the share of the loss that comes from the surface.
  function participationQ(p_s, tanS, tanBulk) {
    const invQ = p_s * tanS + (1 - p_s) * tanBulk;
    return { invQ, q: 1 / invQ, surfaceShare: p_s * tanS / invQ };
  }

  // Pure dephasing time from 1/T2 = 1/(2 T1) + 1/Tphi. When T2 reaches 2 T1 (within the numbers as printed) there is
  // no measurable pure dephasing and Tphi is Infinity.
  function tphi(t1_us, t2_us) {
    const r = 1 / t2_us - 1 / (2 * t1_us);
    return r > 0 ? 1 / r : Infinity;
  }
  // T2 for a given T1 and Tphi (the inverse of tphi).
  const t2From = (t1_us, tphi_us) => 1 / (1 / (2 * t1_us) + (Number.isFinite(tphi_us) ? 1 / tphi_us : 0));

  // Purcell limit of a qubit coupled with strength g to a readout resonator of linewidth kappa at detuning delta, in
  // the dispersive limit (Koch et al. 2007, Houck et al. 2008): gamma = kappa (g / delta)^2. All three in MHz (/2 pi),
  // so the rate is 2 pi kappa (g/delta)^2 in 1/us and T1 in us.
  function purcellT1(g_MHz, delta_MHz, kappa_MHz) {
    return 1 / (2 * Math.PI * kappa_MHz * (g_MHz / delta_MHz) ** 2);
  }

  // Two-level-system loss of a resonator (Pappas et al. 2011, McRae et al. 2020 review):
  //   1/Qi(n, T) = (1/Q_TLS0) tanh(h f / 2 kB T) / (1 + n / n_c)^beta + 1/Q_other
  // Q_TLS0 = 1 / (F tan_delta_TLS) is the TLS-limited Q at low power and low temperature, Q_other collects every
  // power-independent loss, n_c is the critical photon number and beta about 0.5 for a uniform TLS bath.
  // The thermal factor tanh(h f / 2 kB T): the population difference of a TLS resonant with the mode, 1 when cold
  // (kB T << h f) and falling as T^-1 once kB T >> h f, which is what saturates the TLS thermally.
  const tlsThermal = (f_GHz, T_mK) => Math.tanh(H * f_GHz * 1e9 / (2 * KB * T_mK * 1e-3));
  // The temperature (mK) at which kB T = h f, the scale where thermal saturation sets in. 288 mK at 6 GHz.
  const tlsTemperatureOf = f_GHz => H * f_GHz * 1e9 / KB * 1e3;
  function tlsQi(n, { qtls0, qother, nc, beta = 0.5, f_GHz = 6, T_mK = 10 }) {
    return 1 / (tlsThermal(f_GHz, T_mK) / qtls0 / (1 + n / nc) ** beta + 1 / qother);
  }

  // Least-squares fit of the TLS model to points [{n, q}] in log Q, by a coarse grid then a shrinking local search.
  // Free: Q_TLS0, Q_other, n_c (beta fixed unless fitBeta). Temperature and frequency are taken as given. Returns the
  // parameters and the rms residual in decades.
  function fitTLS(points, { f_GHz = 6, T_mK = 10, beta = 0.5, fitBeta = false } = {}) {
    const pts = points.filter(p => p.n > 0 && p.q > 0);
    if (pts.length < 3) return null;
    const cost = v => {
      const m = { qtls0: 10 ** v[0], qother: 10 ** v[1], nc: 10 ** v[2], beta: v[3], f_GHz, T_mK };
      let s = 0;
      for (const p of pts) { const d = Math.log10(tlsQi(p.n, m)) - Math.log10(p.q); s += d * d; }
      return s / pts.length;
    };
    const qs = pts.map(p => Math.log10(p.q)), ns = pts.map(p => Math.log10(p.n));
    const qlo = Math.min(...qs), qhi = Math.max(...qs), nlo = Math.min(...ns), nhi = Math.max(...ns);
    let best = null;
    for (let a = qlo - 1; a <= qhi + 0.01; a += 0.25)
      for (let b = qlo; b <= qhi + 2.01; b += 0.25)
        for (let c = nlo - 2; c <= nhi + 1.01; c += 0.5) {
          const v = [a, b, c, beta], f = cost(v);
          if (!best || f < best.f) best = { v, f };
        }
    let step = [0.25, 0.25, 0.5, 0.1];
    const free = fitBeta ? [0, 1, 2, 3] : [0, 1, 2];
    for (let it = 0; it < 400 && step[0] > 1e-5; it++) {
      let moved = false;
      for (const k of free) for (const s of [-1, 1]) {
        const v = best.v.slice(); v[k] += s * step[k];
        if (k === 3 && (v[3] < 0.05 || v[3] > 1.5)) continue;
        const f = cost(v);
        if (f < best.f) { best = { v, f }; moved = true; }
      }
      if (!moved) step = step.map(x => x / 2);
    }
    return { qtls0: 10 ** best.v[0], qother: 10 ** best.v[1], nc: 10 ** best.v[2], beta: best.v[3], rms: Math.sqrt(best.f), n: pts.length };
  }

  // Median of a list of numbers.
  function median(xs) {
    const s = xs.filter(Number.isFinite).slice().sort((a, b) => a - b);
    if (!s.length) return NaN;
    const m = (s.length - 1) / 2;
    return (s[Math.floor(m)] + s[Math.ceil(m)]) / 2;
  }
  function quantile(xs, p) {
    const s = xs.filter(Number.isFinite).slice().sort((a, b) => a - b);
    if (!s.length) return NaN;
    const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
    return s[lo] + (s[hi] - s[lo]) * (i - lo);
  }

  // Empirical cumulative distribution as step points [{x, y}] for a line chart.
  function ecdf(xs) {
    const s = xs.filter(Number.isFinite).slice().sort((a, b) => a - b), n = s.length, out = [];
    s.forEach((x, i) => { out.push({ x, y: i / n }, { x, y: (i + 1) / n }); });
    return out;
  }

  // Rolling median over a window of w points (centred), for a fluctuating time series.
  function rollingMedian(ys, w) {
    const half = Math.floor(w / 2);
    return ys.map((_, i) => median(ys.slice(Math.max(0, i - half), Math.min(ys.length, i + half + 1))));
  }

  // Spread of a series: n, min, median, max, max/min, coefficient of variation, and the central 90 % range relative
  // to the median (how far a single measurement picked at random tends to sit from the typical value).
  function spread(ys) {
    const v = ys.filter(y => Number.isFinite(y) && y > 0);
    if (!v.length) return null;
    const mean = v.reduce((a, b) => a + b, 0) / v.length;
    const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, v.length - 1));
    const med = median(v);
    return { n: v.length, min: Math.min(...v), max: Math.max(...v), median: med, mean, cv: sd / mean,
      ratio: Math.max(...v) / Math.min(...v), p05: quantile(v, 0.05) / med, p95: quantile(v, 0.95) / med };
  }

  // Exponential growth of a frontier: the Theil-Sen slope of log2(y) against x (years), so 1/slope is the doubling
  // time. Points [{x, y}] with y > 0.
  function doubling(points) {
    const p = points.filter(q => Number.isFinite(q.x) && q.y > 0);
    const sl = [];
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++)
      if (p[j].x !== p[i].x) sl.push((Math.log2(p[j].y) - Math.log2(p[i].y)) / (p[j].x - p[i].x));
    if (!sl.length) return null;
    const slope = median(sl);
    const intercept = median(p.map(q => Math.log2(q.y) - slope * q.x));
    return { slope, intercept, years: slope > 0 ? 1 / slope : Infinity, at: x => 2 ** (intercept + slope * x), n: p.length };
  }

  // The running maximum of points sorted by x: the record frontier.
  function frontier(points) {
    const s = points.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y)).slice().sort((a, b) => a.x - b.x || b.y - a.y);
    const out = [];
    let best = -Infinity;
    for (const p of s) if (p.y > best) { best = p.y; out.push(p); }
    return out;
  }

  // Which of a set of buckets [{label, lo, hi}] a value falls in (lo inclusive, hi exclusive). For the
  // predict-then-check questions, whose right answer is always computed from the data shown.
  const bucketOf = (v, buckets) => buckets.findIndex(b => v >= (b.lo ?? -Infinity) && v < (b.hi ?? Infinity));

  // Numbers of a parameter-sheet row (strings, blank = missing) as numbers or null.
  const num = v => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

  // The leading-order Purcell limit of a parameter-sheet row, (delta/g)^2 / kappa with delta = f_readout - f01, from
  // its stored g, kappa, f_readout and f01, in us, or null when one of them is missing. This is a computed model
  // value, not the limit the paper states (T1_purcell_us), which may come from a fuller circuit model or include a
  // Purcell filter.
  // The leading-order formula is for a transmon-like qubit. For a fluxonium or flux qubit the stored g is a bare
  // coupling and the rate needs the 0-1 matrix element, so callers leave those types out.
  const TRANSMON_LIKE = ["transmon", "gatemon"];
  function purcellModelT1(r) {
    const g = num(r.g_qr_MHz), k = num(r.kappa_MHz), fr = num(r.f_readout_GHz), f = num(r.f01_GHz);
    if (!(g > 0) || !(k > 0) || fr == null || f == null || fr === f) return null;
    return purcellT1(g, (fr - f) * 1e3, k);
  }

  // Derived quantities a reader can plot in the pattern hunt. Each takes a parameter-sheet row and returns a number or
  // null, and says how it is computed. Only rows whose stored values allow it get a value.
  const DERIVED = {
    Q_from_T1: { label: "Q = 2π f01 T1", unit: "", how: "computed from the stored T1 and f01",
      f: r => (num(r.T1_us) && num(r.f01_GHz) ? qFromT1(num(r.T1_us), num(r.f01_GHz)) : null) },
    tan_eff: { label: "Effective loss tangent 1/Q", unit: "", how: "1 / (2π f01 T1)",
      f: r => (num(r.T1_us) && num(r.f01_GHz) ? 1 / qFromT1(num(r.T1_us), num(r.f01_GHz)) : null) },
    T2E_over_2T1: { label: "T2E / 2T1", unit: "", how: "1 means no pure dephasing left after an echo",
      f: r => (num(r.T1_us) && num(r.T2E_us) ? num(r.T2E_us) / (2 * num(r.T1_us)) : null) },
    T2R_over_2T1: { label: "T2R / 2T1", unit: "", how: "1 means no pure dephasing in a Ramsey experiment",
      f: r => (num(r.T1_us) && num(r.T2R_us) ? num(r.T2R_us) / (2 * num(r.T1_us)) : null) },
    Tphi_E: { label: "Tφ from echo", unit: "µs", how: "1/Tφ = 1/T2E − 1/2T1 (rows at the 2T1 limit left out)",
      f: r => { if (!num(r.T1_us) || !num(r.T2E_us)) return null; const v = tphi(num(r.T1_us), num(r.T2E_us)); return Number.isFinite(v) ? v : null; } },
    T1_over_purcell: { label: "T1 / Purcell limit", unit: "", how: "near 1 means readout coupling limits T1",
      f: r => (num(r.T1_us) && num(r.T1_purcell_us) ? num(r.T1_us) / num(r.T1_purcell_us) : null) },
    T1_over_purcell_model: { label: "T1 / Purcell limit from g, κ, Δ", unit: "", how: "limit (Δ/g)²/κ computed from the stored g, κ, f_readout and f01, transmons only (other qubits need the transition's matrix element)",
      f: r => { if (r.type && !TRANSMON_LIKE.includes(r.type)) return null; const m = purcellModelT1(r); return num(r.T1_us) && m ? num(r.T1_us) / m : null; } },
    detuning: { label: "Readout detuning f_r − f01", unit: "GHz", how: "computed from the stored f_readout and f01",
      f: r => (num(r.f_readout_GHz) && num(r.f01_GHz) ? num(r.f_readout_GHz) - num(r.f01_GHz) : null) },
    EJ_over_EC: { label: "EJ / EC", unit: "", how: "stored ratio, or EJ divided by EC",
      f: r => num(r.EJ_EC_x) ?? (num(r.EJ_GHz) && num(r.EC_MHz) ? num(r.EJ_GHz) / (num(r.EC_MHz) / 1e3) : null) },
  };

  const api = { H, KB, qFromT1, t1FromQ, participationQ, tphi, t2From, purcellT1, purcellModelT1, TRANSMON_LIKE, tlsThermal, tlsTemperatureOf,
    tlsQi, fitTLS, median, quantile, ecdf, rollingMedian, spread, doubling, frontier, bucketOf, num, DERIVED };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.QVPhysics = api;
})(typeof window !== "undefined" ? window : globalThis);
