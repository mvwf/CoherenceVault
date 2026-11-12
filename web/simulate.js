// Coherence Vault website, the Simulate page. It makes SYNTHETIC measurement traces from a stored T1, T2 or Q:
// a T1 decay, a Ramsey or echo trace, or a resonator's S21. Then it fits the trace and compares the fit
// with the number it started from. The models are the ones in labs/cvlabs.py. Nothing made here is a
// measurement, and every download says SYNTHETIC in its first line.
"use strict";

// ------------------------------------------------------------------ random numbers (seeded, so a link reproduces a trace)

function rngFrom(seed) {
  let a = (Number(seed) >>> 0) || 1;
  const uni = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(1 - uni())) * Math.cos(2 * Math.PI * uni());
  // Exact for small counts, normal approximation when n p (1 - p) is large enough for it to be accurate.
  const binomial = (n, p) => {
    if (n * p * (1 - p) > 25) return Math.min(n, Math.max(0, Math.round(n * p + Math.sqrt(n * p * (1 - p)) * normal())));
    let k = 0;
    for (let i = 0; i < n; i++) if (uni() < p) k++;
    return k;
  };
  return { uni, normal, binomial };
}

// ------------------------------------------------------------------ the experiments (same models as labs/cvlabs.py)

const SIM = {
  readout(pE, fg, fe) { return fe * pE + (1 - fg) * (1 - pE); },
  t1(T1, t, o, rng) { return t.map(x => rng.binomial(o.shots, SIM.readout(o.piFid * Math.exp(-x / T1), o.fg, o.fe)) / o.shots); },
  ramsey(T2, det, t, o, rng) { return t.map(x => rng.binomial(o.shots, SIM.readout(0.5 * (1 - Math.exp(-x / T2) * Math.cos(2 * Math.PI * det * x)), o.fg, o.fe)) / o.shots); },
  echo(T2, t, o, rng) { return t.map(x => rng.binomial(o.shots, SIM.readout(0.5 * (1 - Math.exp(-x / T2)), o.fg, o.fe)) / o.shots); },
  // Notch-type resonator, Probst et al., Rev. Sci. Instrum. 86, 024706 (2015), without cable delay.
  s21(f, fr, Qi, Qc, phi, a, alpha) {
    const Ql = 1 / (1 / Qi + Math.cos(phi) / Qc);
    return SIM.s21x(2 * Ql * (f / fr - 1), Ql / Qc, phi, a, alpha);
  },
  // The same in terms of x = 2 Ql (f/fr - 1) and k = Ql/Qc:  a e^{i alpha} [1 - k e^{i phi} (1 - i x) / (1 + x^2)]
  s21x(x, k, phi, a, alpha) {
    const c = Math.cos(phi), s = Math.sin(phi), d = 1 + x * x;
    const re = 1 - k * (c + s * x) / d, im = -k * (s - c * x) / d;
    const ca = Math.cos(alpha), sa = Math.sin(alpha);
    return [a * (re * ca - im * sa), a * (re * sa + im * ca)];
  },
};

// ------------------------------------------------------------------ least squares (Levenberg-Marquardt, numerical Jacobian)

function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-300) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}

function inverse(A) {
  const n = A.length;
  const cols = A.map((_, j) => solve(A, A.map((__, i) => (i === j ? 1 : 0))));
  return cols.some(c => !c) ? null : A.map((_, i) => cols.map(c => c[i]));
}

function lmFit(resid, p0, { maxIter = 300 } = {}) {
  let p = p0.slice(), r = resid(p), cost = r.reduce((s, v) => s + v * v, 0), lambda = 1e-3;
  const jac = q => {
    const J = r.map(() => new Array(q.length));
    q.forEach((v, j) => {
      const step = 1e-6 * Math.max(Math.abs(v), 1e-2), qq = q.slice();
      qq[j] = v + step;
      const r2 = resid(qq);
      r2.forEach((x, i) => { J[i][j] = (x - r[i]) / step; });
    });
    return J;
  };
  let J = jac(p);
  for (let it = 0; it < maxIter; it++) {
    const n = p.length;
    const JTJ = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (__, b) => J.reduce((s, row) => s + row[a] * row[b], 0)));
    const JTr = Array.from({ length: n }, (_, a) => J.reduce((s, row, i) => s + row[a] * r[i], 0));
    const A = JTJ.map((row, a) => row.map((v, b) => (a === b ? v * (1 + lambda) + 1e-30 : v)));
    const dp = solve(A, JTr.map(v => -v));
    if (!dp) break;
    const pn = p.map((v, i) => v + dp[i]), rn = resid(pn), cn = rn.reduce((s, v) => s + v * v, 0);
    if (Number.isFinite(cn) && cn < cost) {
      const done = (cost - cn) / cost < 1e-10;
      p = pn; r = rn; cost = cn; lambda = Math.max(lambda / 3, 1e-12); J = jac(p);
      if (done) break;
    } else {
      lambda *= 4;
      if (lambda > 1e12) break;
    }
  }
  const n = p.length, dof = Math.max(1, r.length - n);
  const JTJ = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (__, b) => J.reduce((s, row) => s + row[a] * row[b], 0)));
  const inv = inverse(JTJ);
  const cov = inv ? inv.map(row => row.map(v => v * cost / dof)) : null;
  const err = cov ? cov.map((row, i) => Math.sqrt(Math.abs(row[i]))) : p.map(() => NaN);
  return { p, err, cov, cost, dof };
}

// ------------------------------------------------------------------ fits of the synthetic traces

function fitExp(t, y) {
  const B0 = y[y.length - 1], A0 = y[0] - B0, target = B0 + A0 / Math.E;
  const k = y.findIndex(v => (A0 > 0 ? v <= target : v >= target));
  const T0 = t[k > 0 ? k : Math.floor(t.length / 3)] || t[t.length - 1] / 3;
  const f = lmFit(([A, T, B]) => t.map((x, i) => A * Math.exp(-x / T) + B - y[i]), [A0, T0, B0]);
  return { A: f.p[0], T: f.p[1], B: f.p[2], dT: f.err[1], model: x => f.p[0] * Math.exp(-x / f.p[1]) + f.p[2] };
}

function fitRamsey(t, y, det) {
  const B0 = y.reduce((s, v) => s + v, 0) / y.length, A0 = -(Math.max(...y) - Math.min(...y)) / 2;
  const model = ([A, T, f, ph, B], x) => A * Math.exp(-x / T) * Math.cos(2 * Math.PI * f * x + ph) + B;
  const fit = lmFit(q => t.map((x, i) => model(q, x) - y[i]), [A0, t[t.length - 1] / 3, det, 0, B0]);
  return { T: fit.p[1], dT: fit.err[1], f: fit.p[2], df: fit.err[2], model: x => model(fit.p, x) };
}

// Complex notch fit. The parameters are scaled so the solver sees numbers of order one.
function fitS21(f, I, Q) {
  const mag = I.map((v, i) => Math.hypot(v, Q[i]));
  const edge = [0, 1, 2, f.length - 3, f.length - 2, f.length - 1];
  const a0 = edge.reduce((s, i) => s + mag[i], 0) / edge.length;
  const alpha0 = Math.atan2(edge.reduce((s, i) => s + Q[i], 0), edge.reduce((s, i) => s + I[i], 0));
  const k = mag.indexOf(Math.min(...mag)), fr0 = f[k], depth = mag[k] / a0;
  const half = (1 + depth * depth) / 2;
  let lo = k, hi = k;
  while (lo > 0 && (mag[lo] / a0) ** 2 < half) lo--;
  while (hi < f.length - 1 && (mag[hi] / a0) ** 2 < half) hi++;
  const Ql0 = fr0 / Math.max(f[hi] - f[lo], f[1] - f[0]), Qc0 = Ql0 / Math.max(1 - depth, 0.05);
  const unpack = ([u, lql, lqc, phi, a, alpha]) => {
    const Ql = 10 ** lql, Qc = 10 ** lqc, fr = fr0 * (1 + u / Ql0);
    const Qi = 1 / (1 / Ql - Math.cos(phi) / Qc);
    return { fr, Ql, Qc, phi, a, alpha, Qi };
  };
  // Detunings from fr0 keep their precision, where f / fr - 1 at GHz would lose a small shift of fr to rounding.
  const det = f.map(x => x - fr0);
  const resid = q => {
    const P = unpack(q), out = [], shift = q[0] * fr0 / Ql0;
    if (!(P.Qi > 0)) return f.flatMap(() => [1e3, 1e3]);
    det.forEach((d, i) => { const [re, im] = SIM.s21x(2 * P.Ql * (d - shift) / P.fr, P.Ql / P.Qc, P.phi, P.a, P.alpha); out.push(re - I[i], im - Q[i]); });
    return out;
  };
  const fit = lmFit(resid, [0, Math.log10(Ql0), Math.log10(Qc0), 0, a0, alpha0]);
  const P = unpack(fit.p);
  // The error of Qi = 1 / (1/Ql - cos(phi)/Qc) from the full covariance, because Ql, Qc and phi are correlated.
  const grad = fit.p.map((v, j) => {
    const step = 1e-6 * Math.max(Math.abs(v), 1e-2), qq = fit.p.slice();
    qq[j] = v + step;
    return (unpack(qq).Qi - P.Qi) / step;
  });
  const dQi = fit.cov ? Math.sqrt(Math.abs(grad.reduce((s, gi, i) => s + grad.reduce((s2, gj, j) => s2 + gi * fit.cov[i][j] * gj, 0), 0))) : NaN;
  return { ...P, dQi, dQc: P.Qc * Math.LN10 * fit.err[2], model: x => SIM.s21(x, P.fr, P.Qi, P.Qc, P.phi, P.a, P.alpha) };
}

// ------------------------------------------------------------------ which stored values can be simulated

const TIME_UNITS = { ns: 1e-9, us: 1e-6, ms: 1e-3, s: 1 };

// Turns a stored value into simulation settings, or null if it is not a T1, T2 or Q.
function simSpecFor(r) {
  const q = r.quantity, si = Number(r.value_si);
  if (!(si > 0)) return null;
  const freq = Number(r.freq_GHz) || (Number(r.freq_GHz_min) && Number(r.freq_GHz_max) ? (Number(r.freq_GHz_min) + Number(r.freq_GHz_max)) / 2 : Number(r.freq_GHz_min)) || "";
  const isRes = /resonator|cavity/.test(r.type || "");
  if (q === "T1") return { kind: "t1", value: si * 1e6 };
  if (["T2R", "T2", "T2star"].includes(q)) return { kind: "ramsey", value: si * 1e6 };
  if (["T2E", "T2CPMG", "T2DD"].includes(q)) return { kind: "echo", value: si * 1e6 };
  if (q === "tan_delta") return { kind: "s21", value: 1 / si, freq, note: "Qi = 1/tan δ, as if this loss were the only one" };
  if (/^Qi/.test(q) || q === "Q_TLS0" || (q === "Q" && isRes)) return { kind: "s21", value: si, freq };
  if (q === "Q" && freq) return { kind: "t1", value: si / (2 * Math.PI * freq * 1e9) * 1e6, note: `T1 = Q / (2π f) with f = ${fmt(freq)} GHz` };
  return null;
}

function simLink(r, extra = {}) {
  const s = simSpecFor(r);
  if (!s) return null;
  const p = { kind: s.kind, value: +s.value.toPrecision(4), src: r.citekey, from: `${r.device_id} ${r.quantity} = ${r.qualifier || ""}${fmt(r.value)} ${r.unit === "1" ? "" : r.unit}`.trim(), loc: r.data_location || "", ...extra };
  if (s.freq) p.freq = s.freq;
  if (s.note) p.note = s.note;
  return `#/simulate?${new URLSearchParams(p)}`;
}

// ------------------------------------------------------------------ the page

const SIM_KINDS = {
  t1: { title: "T1 decay", param: "T1 (us)", what: "Pi pulse, wait, measure. The excited population decays as exp(-t/T1)." },
  ramsey: { title: "Ramsey (T2*)", param: "T2 (us)", what: "Two pi/2 pulses with a detuned drive, the second with its phase reversed so the signal starts at zero. The fringes decay as exp(-t/T2)." },
  echo: { title: "Echo (T2E)", param: "T2 (us)", what: "pi/2, wait, pi, wait, pi/2. The signal decays as exp(-t/T2) toward one half." },
  s21: { title: "Resonator S21", param: "Qi", what: "Transmission past a notch-coupled resonator, fitted with the Probst circle model." },
};

route("simulate", (main, _args, params) => {
  const st = {
    kind: SIM_KINDS[params.get("kind")] ? params.get("kind") : "t1",
    value: Number(params.get("value")) || 100,
    shots: Number(params.get("shots")) || 1000,
    n: Number(params.get("n")) || 0,
    seed: params.get("seed") || "1",
    fg: Number(params.get("fg")) || 0.97, fe: Number(params.get("fe")) || 0.92,
    freq: Number(params.get("freq")) || 6,
    qc: Number(params.get("qc")) || 0,
    noise: params.has("noise") ? Number(params.get("noise")) : 0.01,
    src: params.get("src") || "", from: params.get("from") || "", loc: params.get("loc") || "", note: params.get("note") || "",
  };
  const out = h("div.sim-out");
  const picker = buildPicker(st);
  const form = h("form.sim-form", { onsubmit: e => { e.preventDefault(); read(); run(); } });
  const read = () => {
    const fd = new FormData(form);
    for (const k of ["value", "shots", "n", "fg", "fe", "freq", "qc", "noise"]) if (fd.has(k)) st[k] = Number(fd.get(k));
    st.seed = fd.get("seed") || "1";
  };
  const drawForm = () => {
    const num = (name, label, value, attrs = {}) => h("label", {}, label, h("input", { name, type: "number", step: "any", value, ...attrs }));
    const kinds = h("div.segmented", { role: "radiogroup", "aria-label": "Experiment" }, Object.entries(SIM_KINDS).map(([k, v]) =>
      h("button", { type: "button", role: "radio", "aria-checked": k === st.kind ? "true" : "false", onclick: () => {
        if (k !== st.kind) { st.kind = k; st.src = st.from = st.loc = st.note = ""; st.n = 0; drawForm(); run(); }
      } }, v.title)));
    const fields = st.kind === "s21"
      ? [num("value", "Qi (internal Q)", st.value, { min: 1 }), num("qc", "Qc, 0 for Qc = Qi", st.qc, { min: 0 }),
        num("freq", "Resonance (GHz)", st.freq, { min: 0.01 }), num("noise", "Noise (of baseline)", st.noise, { min: 0 }),
        num("n", "Points, 0 for 401", st.n, { min: 0 }), h("label", {}, "Seed", h("input", { name: "seed", value: st.seed }))]
      : [num("value", SIM_KINDS[st.kind].param, st.value, { min: 1e-6 }), num("shots", "Shots per point", st.shots, { min: 1 }),
        num("n", "Delay points, 0 for auto", st.n, { min: 0 }), num("fg", "Readout F, ground", st.fg, { min: 0.5, max: 1 }),
        num("fe", "Readout F, excited", st.fe, { min: 0.5, max: 1 }), h("label", {}, "Seed", h("input", { name: "seed", value: st.seed }))];
    form.replaceChildren(kinds, h("p.muted.small", {}, SIM_KINDS[st.kind].what), h("div.sim-fields", {}, fields),
      h("div.actions", {}, h("button", { type: "submit" }, "Simulate and fit"),
        h("button.secondary", { type: "button", onclick: () => { read(); st.seed = String(1 + Math.floor(Math.random() * 1e6)); drawForm(); run(); } }, "New noise")));
  };
  const run = () => {
    setParams({ kind: st.kind, value: st.value, shots: st.kind === "s21" ? "" : st.shots, n: st.n || "", seed: st.seed,
      fg: st.kind === "s21" || st.fg === 0.97 ? "" : st.fg, fe: st.kind === "s21" || st.fe === 0.92 ? "" : st.fe,
      freq: st.kind === "s21" ? st.freq : "", qc: st.kind === "s21" && st.qc ? st.qc : "", noise: st.kind === "s21" && st.noise !== 0.01 ? st.noise : "",
      src: st.src, from: st.from, loc: st.loc, note: st.note });
    try { out.replaceChildren(...(st.kind === "s21" ? runS21(st) : runQubit(st))); }
    catch (err) { out.replaceChildren(h("div.notice.error", {}, String(err.message || err))); }
  };
  main.append(
    h("h1", {}, "Simulate"),
    h("p.lede", {}, "Make a synthetic measurement from a value in Coherence Vault, then fit it the way a lab would. This page is for learning and for planning experiments. The traces are made up, from the stored number and a noise model."),
    h("div.sim-layout", {}, h("div.panel", {}, picker, form), out));
  drawForm();
  run();
});

// A picker of every stored value that can be simulated, grouped by paper.
function buildPicker(st) {
  const rows = QV.meas.filter(r => simSpecFor(r));
  const sel = h("select", { onchange: e => {
    const r = rows[Number(e.target.value)];
    if (r) location.hash = simLink(r);
  } }, h("option", { value: "" }, `choose one of ${rows.length} stored values`),
  Object.entries(rows.reduce((g, r, i) => ((g[r.citekey] = g[r.citekey] || []).push([r, i]), g), {})).map(([key, list]) =>
    h("optgroup", { label: `${sourceLabel(key)}  (${key})` }, list.map(([r, i]) =>
      h("option", { value: i }, `${r.device_id} ${r.quantity} = ${r.qualifier || ""}${fmt(r.value)} ${r.unit === "1" ? "" : r.unit}, ${r.statistic}`)))));
  return h("div", {},
    h("label", {}, "Start from a value in Coherence Vault", sel),
    st.src ? h("div.from", {}, h("span.muted", {}, "Started from "), h("a", { href: `#/paper/${encodeURIComponent(st.src)}` }, sourceLabel(st.src)), ` ${st.from}`,
      st.loc ? h("span.muted", {}, `, ${st.loc}`) : null, st.note ? h("div.small.muted", {}, st.note) : null) : null);
}

function synthBanner() {
  return h("div.synthetic", { role: "note" }, h("b", {}, "SYNTHETIC"), " Made in your browser from the number above and a noise model. Not a measurement, and never stored in Coherence Vault.");
}

function runQubit(st) {
  const rng = rngFrom(st.seed);
  const T = st.value, o = { shots: Math.max(1, Math.round(st.shots)), piFid: 0.99, fg: st.fg, fe: st.fe };
  const span = st.kind === "t1" ? 5 * T : 3 * T;
  const n = st.n > 2 ? Math.round(st.n) : st.kind === "ramsey" ? 151 : 51;
  const t = Array.from({ length: n }, (_, i) => span * i / (n - 1));
  const det = 2 / T;    // two fringes per T2, so the fringes and the envelope both show
  const y = st.kind === "t1" ? SIM.t1(T, t, o, rng) : st.kind === "ramsey" ? SIM.ramsey(T, det, t, o, rng) : SIM.echo(T, t, o, rng);
  const fit = st.kind === "ramsey" ? fitRamsey(t, y, det) : fitExp(t, y);
  const truth = x => (st.kind === "t1" ? SIM.readout(o.piFid * Math.exp(-x / T), o.fg, o.fe)
    : st.kind === "ramsey" ? SIM.readout(0.5 * (1 - Math.exp(-x / T) * Math.cos(2 * Math.PI * det * x)), o.fg, o.fe)
      : SIM.readout(0.5 * (1 - Math.exp(-x / T)), o.fg, o.fe));
  const fine = Array.from({ length: 600 }, (_, i) => span * i / 599);
  const sd = Math.sqrt(0.25 / o.shots);
  const name = st.kind === "t1" ? "T1" : "T2";
  const pull = (fit.T - T) / fit.dT;
  const ok = Math.abs(pull) < 3;
  return [
    synthBanner(),
    h("div.result-grid", {},
      stat(`${name} you started from`, `${fmt(T)} us`),
      stat(`${name} from the fit`, `${fmt(fit.T)} ± ${fmt(fit.dT, 2)} us`),
      stat("Difference", `${fmt((fit.T / T - 1) * 100, 2)} %`, `${fmt(Math.abs(pull), 2)} σ ${ok ? "(within noise)" : "(larger than the fit error)"}`)),
    plot({
      xlabel: "delay (us)", ylabel: "fraction read as excited", height: 320,
      layers: [
        { type: "line", points: fine.map(x => ({ x, y: truth(x) })), color: "var(--series-other)", dash: "5 4", label: "model with the stored value" },
        { type: "line", points: fine.map(x => ({ x, y: fit.model(x) })), color: "var(--series-2)", label: "fit" },
        { type: "dots", points: t.map((x, i) => ({ x, y: y[i], err: sd, tip: `t = ${fmt(x)} us<br>P(read e) = ${fmt(y[i])}` })), color: "var(--series-1)", label: "synthetic data", r: 3.5 },
      ],
    }),
    h("p.small.muted", {}, `${n} delays from 0 to ${fmt(span)} us, ${o.shots} single shots each, pi pulse fidelity 0.99, readout fidelities ${o.fg} and ${o.fe}. `,
      st.kind === "ramsey" ? `Drive detuned by ${fmt(det)} MHz. ` : "", "Error bars are the shot noise at p = 1/2."),
    h("div.actions", {},
      h("button", { onclick: () => download(`cvault_SYNTHETIC_${st.kind}_${st.src || "custom"}.csv`, synthCSV(st, ["delay_us", "p_excited"], t.map((x, i) => [x, y[i]]))) }, "Download the trace (CSV)"),
      h("a.button.secondary", { href: "https://github.com/" + QV.repo + "/tree/main/labs", target: "_blank", rel: "noopener" }, "Fit it yourself in the student labs")),
  ];
}

function runS21(st) {
  const rng = rngFrom(st.seed);
  const Qi = st.value, Qc = st.qc > 0 ? st.qc : Qi, fr = st.freq * 1e9, phi = 0.1, a = 0.8, alpha = 0.6;
  const Ql = 1 / (1 / Qi + Math.cos(phi) / Qc);
  const n = st.n > 10 ? Math.round(st.n) : 401, half = 4 * fr / Ql;
  const f = Array.from({ length: n }, (_, i) => fr - half + 2 * half * i / (n - 1));
  const s = f.map(x => SIM.s21(x, fr, Qi, Qc, phi, a, alpha));
  const I = s.map(([re]) => re + a * st.noise * rng.normal() / Math.SQRT2), Q = s.map(([, im]) => im + a * st.noise * rng.normal() / Math.SQRT2);
  const fit = fitS21(f, I, Q);
  const fine = Array.from({ length: 800 }, (_, i) => fr - half + 2 * half * i / 799);
  const db = ([re, im]) => 20 * Math.log10(Math.hypot(re, im));
  const pull = (fit.Qi - Qi) / fit.dQi;
  const toMHz = x => (x - fr) / 1e6;
  return [
    synthBanner(),
    h("div.result-grid", {},
      stat("Qi you started from", fmt(Qi)),
      stat("Qi from the fit", `${fmt(fit.Qi)} ± ${fmt(fit.dQi, 2)}`),
      stat("Difference", `${fmt((fit.Qi / Qi - 1) * 100, 2)} %`, `${fmt(Math.abs(pull), 2)} σ`),
      stat("Qc and fr from the fit", `${fmt(fit.Qc)}`, `fr = ${fmt(fit.fr / 1e9, 7)} GHz`)),
    h("div.two-charts", {},
      plot({
        xlabel: `detuning from ${fmt(st.freq)} GHz (MHz)`, ylabel: "|S21| (dB)", height: 300, aspect: 520,
        layers: [
          { type: "dots", points: f.map((x, i) => ({ x: toMHz(x), y: db([I[i], Q[i]]) })), color: "var(--series-1)", label: "synthetic data", r: 2.5 },
          { type: "line", points: fine.map(x => ({ x: toMHz(x), y: db(fit.model(x)) })), color: "var(--series-2)", label: "fit" },
        ],
      }),
      plot({
        xlabel: "Re S21", ylabel: "Im S21", height: 300, aspect: 340,
        layers: [
          { type: "dots", points: f.map((x, i) => ({ x: I[i], y: Q[i] })), color: "var(--series-1)", label: "synthetic data", r: 2.5 },
          { type: "line", points: fine.map(x => { const [re, im] = fit.model(x); return { x: re, y: im }; }), color: "var(--series-2)", label: "fit" },
        ],
      })),
    h("p.small.muted", {}, `${n} frequencies across ±${fmt(half / 1e6)} MHz. Qc = ${fmt(Qc)}, impedance mismatch φ = ${phi} rad, line gain ${a} and phase ${alpha} rad, complex noise ${st.noise} of the baseline. No cable delay, which the student lab 3 adds and calibrates.`),
    h("div.actions", {},
      h("button", { onclick: () => download(`cvault_SYNTHETIC_s21_${st.src || "custom"}.csv`, synthCSV(st, ["freq_Hz", "re_S21", "im_S21"], f.map((x, i) => [x, I[i], Q[i]]))) }, "Download the trace (CSV)"),
      h("a.button.secondary", { href: "https://github.com/" + QV.repo + "/tree/main/labs", target: "_blank", rel: "noopener" }, "Fit it yourself in the student labs")),
  ];
}

function stat(label, value, sub) {
  return h("div.stat", {}, h("span.muted", {}, label), h("b", {}, value), sub ? h("small.muted", {}, sub) : null);
}

function synthCSV(st, cols, rows) {
  const head = [
    "# SYNTHETIC DATA made by the Coherence Vault website Simulate page. Not a measurement.",
    `# experiment: ${SIM_KINDS[st.kind].title}; parameter: ${st.value}; seed: ${st.seed}`,
    st.src ? `# started from: ${st.src} ${st.from} (${st.loc})` : "# started from: a value typed in by hand",
    `# page: ${location.href}`,
  ];
  return head.join("\n") + "\n" + cols.join(",") + "\n" + rows.map(r => r.join(",")).join("\n") + "\n";
}
