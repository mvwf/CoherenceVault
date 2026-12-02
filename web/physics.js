// Coherence Vault website, #/physics: the physics behind the stored numbers. Each section pairs a short explanation and a
// model the reader can drive (physics-engine.js, tested by web/tests/physics.test.js) with the stored data, asks the
// reader to predict what the data show before revealing it, and ends with a pattern computed from the data. Every
// model curve and every derived number on this page is computed in the browser and labelled as such. Nothing is stored.
"use strict";

const PH_SECTIONS = [
  ["loss", "Loss and frequency"], ["dephasing", "T1, T2 and dephasing"], ["purcell", "Readout and the Purcell limit"],
  ["tls", "Two-level systems in resonators"], ["fluctuations", "One number hides a distribution"],
  ["progress", "How fast coherence improves"], ["hunt", "Your own pattern hunt"]];

// Answers to the predict-first questions, kept for this visit so a redraw does not hide the data again.
const phAnswered = {};

// How points can be coloured. Each takes a parameter-sheet row (or any row with citekey, device_id, type, base_metal).
const PH_COLOR_BY = {
  metal: ["Base metal", r => metalGroup(r.base_metal)],
  substrate: ["Substrate", r => niceMaterial(phDev(r).fab_substrate_material || "") || "not stated"],
  junction: ["Junction method", r => words(phDev(r).fab_junction_method || "") || "not stated"],
  deposition: ["Film deposition", r => words(phDev(r).fab_base_film_deposition || "") || "not stated"],
  type: ["Device type", r => words(r.type || "") || "not stated"],
  era: ["Publication year", r => { const y = +(QV.sourceMap[r.citekey]?.year || 0); return !y ? "not stated" : y < 2016 ? "before 2016" : y < 2021 ? "2016 to 2020" : y < 2024 ? "2021 to 2023" : "2024 on"; }],
  paper: ["Paper", r => sourceLabel(r.citekey)],
};
const phDevMap = () => (QV._phDev ||= Object.fromEntries(QV.devices.map(d => [selKey(d.citekey, d.device_id), d])));
const phDev = r => phDevMap()[selKey(r.citekey, r.device_id)] || {};

// Grouped dot layers like scatter(): the three largest groups get colours, the rest is grey "Other".
function phDotLayers(points) {
  const counts = {};
  points.forEach(p => { counts[p.group] = (counts[p.group] || 0) + 1; });
  const top = Object.keys(counts).filter(g => g && g !== "not stated").sort((a, b) => counts[b] - counts[a] || a.localeCompare(b)).slice(0, 3);
  const layers = [];
  const others = points.filter(p => !top.includes(p.group));
  if (others.length) layers.push({ type: "dots", points: others, color: "var(--series-other)", label: top.length ? "Other" : (others[0].group || "all") });
  const colors = groupColors(top);
  top.forEach(g => layers.push({ type: "dots", points: points.filter(p => p.group === g), color: colors[g], label: `${g} (${counts[g]})` }));
  return layers;
}
const phLogSpace = (lo, hi, n = 48) => Array.from({ length: n }, (_, i) => 10 ** (Math.log10(lo) + (Math.log10(hi) - Math.log10(lo)) * i / (n - 1)));
const phN = (v, d = 3) => (Number.isFinite(v) ? String(+(+v).toPrecision(d)) : "n/a");
const phPct = x => `${Math.round(x * 100)} %`;
const phSci = v => { if (!Number.isFinite(v)) return "∞"; const e = Math.floor(Math.log10(Math.abs(v))); const m = v / 10 ** e; return Math.abs(e) < 4 ? phN(v, 3) : `${+m.toFixed(m < 9.95 ? 1 : 0)}×10${superscript(e)}`; };

// A slider over a logarithmic range, showing its value with show(v). onInput(v) on every move.
function phLogSlider(label, lo, hi, value, show, onInput, help) {
  const out = h("output", {}, show(value));
  const rng = h("input", { type: "range", min: Math.log10(lo), max: Math.log10(hi), step: 0.01, value: Math.log10(value), "aria-label": label });
  rng.addEventListener("input", () => { const v = 10 ** +rng.value; out.textContent = show(v); onInput(v); });
  const el = h("label.ph-slider", { title: help || "" }, h("span", {}, label), rng, out);
  el.set = v => { rng.value = Math.log10(v); out.textContent = show(v); };
  return el;
}
function phLinSlider(label, lo, hi, step, value, show, onInput, help) {
  const out = h("output", {}, show(value));
  const rng = h("input", { type: "range", min: lo, max: hi, step, value, "aria-label": label });
  rng.addEventListener("input", () => { out.textContent = show(+rng.value); onInput(+rng.value); });
  const el = h("label.ph-slider", { title: help || "" }, h("span", {}, label), rng, out);
  el.set = v => { rng.value = v; out.textContent = show(v); };
  return el;
}
function phSeg(options, value, onPick, label) {
  const box = h("div.chips.ph-seg", { role: "radiogroup", "aria-label": label });
  const draw = () => box.replaceChildren(...options.map(([v, text]) => h("button.chip", { type: "button", role: "radio", "aria-checked": String(v === value),
    onclick: () => { if (v === value) return; value = v; draw(); onPick(v); } }, text)));
  draw();
  return box;
}
function phColorPick(value, onPick) {
  return h("label.ph-pick", {}, h("span", {}, "Colour by"), h("select", { onchange: e => onPick(e.target.value) },
    Object.entries(PH_COLOR_BY).map(([k, [t]]) => h("option", { value: k, selected: k === value }, t))));
}

// A predict-first card. The chart below it stays blurred until the reader picks an answer (or skips). The right
// answer is computed from the data by the caller, so it follows the database as it grows. `page` names the page in the
// usage counts (the Timeline uses these cards too).
function phPredict(id, question, choices, answer, explain, body, page = "physics") {
  const wrap = h("div.ph-reveal");
  const card = h("div.ph-predict.panel");
  const draw = () => {
    const picked = phAnswered[id];
    wrap.classList.toggle("ph-hidden", picked == null);
    wrap.toggleAttribute("inert", picked == null);
    const head = h("p.ph-q", {}, h("b", {}, "Predict first. "), question);
    if (picked == null) {
      card.replaceChildren(head, h("div.chips", {}, choices.map((c, i) => h("button.chip", { type: "button", onclick: () => { phAnswered[id] = i; window.QVUsage?.event(page, "predict", { section: id, right: i === answer, value: i, outcome: `${id}:${i === answer ? "right" : "wrong"}` }); draw(); } }, c)),
        h("button.chip.ph-skip", { type: "button", onclick: () => { phAnswered[id] = -1; window.QVUsage?.event(page, "predict", { section: id, skipped: true, outcome: `${id}:skip` }); draw(); } }, "Just show me")));
    } else {
      const right = picked === answer;
      card.replaceChildren(head, h("p.ph-result", {},
        picked < 0 ? "" : h(`b.${right ? "ph-right" : "ph-wrong"}`, {}, right ? "Right. " : `Not quite, you picked "${choices[picked]}". `),
        `The data say: ${choices[answer]}. `, explain()));
    }
  };
  draw();
  wrap.append(body);
  return h("div", {}, card, wrap);
}
const phStats = items => h("div.ph-stats", {}, items.filter(Boolean).map(([v, t]) => h("div", {}, h("b", {}, v), h("span", {}, t))));
const phNote = (...kids) => h("p.small.muted", {}, ...kids);

// ------------------------------------------------------------------ 1. loss and frequency

function phLoss(by) {
  const P = QVPhysics, QT = QUBIT_TYPES();
  const rows = QV.params.filter(r => QT.includes(r.type) && P.num(r.T1_us) > 0 && P.num(r.f01_GHz) > 0);
  // ps, tanS, tanB: the participation model the reader builds, 1/Q = p_s tan δ_s + (1 − p_s) tan δ_bulk.
  const st = { q: 1e6, axis: "T1", by, ps: 1e-3, tanS: 1e-3, tanB: 1e-7 };
  const box = h("div"), stats = h("div"), chartBox = h("div"), partStats = h("div");
  const qs = rows.map(r => P.qFromT1(+r.T1_us, +r.f01_GHz));
  const medF = P.median(rows.map(r => +r.f01_GHz));
  const qSlider = phLogSlider("Line of constant Q (or click the chart)", 1e4, 1e8, st.q, phSci, v => { st.q = v; draw(); }, "Every qubit on this line has the same quality factor, and so the same loss tangent. Click anywhere on the chart to put the line through that point.");
  const medQ = P.median(qs);
  // The test of a frequency-independent loss tangent: a constant tan δ means Q, not T1, is flat in frequency. A falling T1
  // fits almost any loss model, so the test uses Q = 2πf01·T1, within each paper (same fabrication), for transmons only
  // (fluxonium and flux qubits relax through other channels and do not follow one tan δ). |ρ| below 0.3 counts as flat.
  const perPaper = {};
  rows.filter(r => r.type === "transmon").forEach(r => (perPaper[r.citekey] ||= []).push(r));
  const within = Object.entries(perPaper).filter(([, v]) => v.length >= 5).map(([k, v]) => ({ k, s: QVAnalyze.spearman(v.map(r => +r.f01_GHz), v.map(r => P.qFromT1(+r.T1_us, +r.f01_GHz))) })).filter(x => x.s && Number.isFinite(x.s.rho));
  const FLAT = 0.3, flat = within.filter(x => Math.abs(x.s.rho) < FLAT), qFalls = within.filter(x => x.s.rho <= -FLAT), qRises = within.filter(x => x.s.rho >= FLAT);
  const nonTransmon = rows.filter(r => r.type !== "transmon").length;
  const draw = () => {
    const fs = rows.map(r => +r.f01_GHz), flo = Math.min(...fs) * 0.9, fhi = Math.max(...fs) * 1.1;
    const pts = rows.map(r => {
      const q = P.qFromT1(+r.T1_us, +r.f01_GHz);
      return { x: +r.f01_GHz, y: st.axis === "T1" ? +r.T1_us : q, group: PH_COLOR_BY[st.by][1](r), sel: selKey(r.citekey, r.device_id),
        tip: paramTip(r, ["f01_GHz", "T1_us"]) + `<br><span class="tip-model">Q = 2πf01T1 = ${esc(phSci(q))}, loss tangent 1/Q = ${esc(phSci(1 / q))}</span>` };
    });
    const iso = (q, label, extra) => ({ type: "line", label, ...extra, points: phLogSpace(flo, fhi).map(f => ({ x: f, y: st.axis === "T1" ? P.t1FromQ(q, f) : q })) });
    const pm = P.participationQ(st.ps, st.tanS, st.tanB);
    const layers = [...phDotLayers(pts),
      ...[1e5, 1e6, 1e7].filter(q => Math.abs(Math.log10(q / st.q)) > 0.05).map(q => iso(q, null, { color: "var(--muted)", dash: "3 4", width: 1, opacity: 0.6 })),
      iso(pm.q, `participation model: Q = ${phSci(pm.q)} from p_s tan δ_s + (1 − p_s) tan δ_bulk`, { color: "var(--series-2)", width: 2, dash: "8 4" }),
      iso(st.q, `Q = ${phSci(st.q)} (tan δ = ${phSci(1 / st.q)})`, { color: "var(--accent)", width: 2.5 })];
    chartBox.replaceChildren(plot({ layers, xlabel: "Qubit frequency f01 (GHz)", ylabel: st.axis === "T1" ? "T1 (µs)" : "Q = 2π f01 T1 (computed)",
      logx: fhi / flo > 30, logy: true, height: 340,
      readout: (f, y) => `Q here ${phSci(st.axis === "T1" ? P.qFromT1(y, f) : y)}`,
      onPick: (f, y) => { st.q = Math.min(1e8, Math.max(1e4, st.axis === "T1" ? P.qFromT1(y, f) : y)); qSlider.set(st.q); draw(); } }),
    phNote(`${QV_TOUCH ? "Tap an empty spot on the chart to put the line through it; tap a dot to see its paper." : "Click anywhere on the chart to put the line through that point; hover a dot to join it to the other qubits of its paper."} Each dot is one qubit with a stored T1 and f01. Grey dashed lines are Q = 10⁵, 10⁶ and 10⁷. Q is computed here, never stored. ${nonTransmon ? `${nonTransmon} fluxonium and flux-qubit points are shown for context: at their low frequencies the same loss tangent gives a different T1 = Q/2πf, and their matrix elements and thermal population differ, so they need not sit on the transmon line (colour by device type to see them).` : ""}`));
    const above = qs.filter(q => q >= st.q).length;
    stats.replaceChildren(phStats([[`${above} of ${qs.length}`, `qubits (${phPct(above / qs.length)}) have Q above ${phSci(st.q)}`],
      [phSci(medQ), "median Q of all these qubits"], [phSci(1 / medQ), "median effective loss tangent 1/Q"],
      within.length ? [`${flat.length} of ${within.length}`, `transmon papers (5 or more qubits) where Q is flat in f01 (|ρ| < ${FLAT}), as a constant loss tangent predicts`] : null]));
    // The participation model's own numbers. Its Q is the dashed line on the chart; T1 is quoted at the median f01 of
    // the qubits shown, so it can be compared with their T1 directly. All computed from the sliders, nothing stored.
    const beat = qs.filter(q => q > pm.q).length;
    partStats.replaceChildren(phStats([[phSci(pm.q), `Q = 1 / (p_s tan δ_s + (1 − p_s) tan δ_bulk) with 1/Q = ${phSci(pm.invQ)}`],
      [`${phN(P.t1FromQ(pm.q, medF), 3)} µs`, `T1 = Q / 2πf at the median f01 of these qubits, ${phN(medF, 3)} GHz`],
      [phPct(pm.surfaceShare), "of the loss comes from the surface layer"],
      [`${beat} of ${qs.length}`, `stored qubits have a Q above this model's: a surface this lossy cannot explain them`]]));
  };
  const controls = h("div.ph-controls.filters", {},
    qSlider,
    h("div.ph-pick", {}, h("span", {}, "Vertical axis"), phSeg([["T1", "T1"], ["Q", "Q"]], st.axis, v => { st.axis = v; draw(); }, "Vertical axis")),
    phColorPick(st.by, v => { st.by = v; draw(); }));
  const partControls = h("div.ph-controls.filters", {},
    phLogSlider("Surface participation p_s", 1e-4, 1e-2, st.ps, v => `${phN(v * 100, 2)} %`, v => { st.ps = v; draw(); }, "Fraction of the electric-field energy stored in the lossy surface layers (metal-air, metal-substrate, substrate-air). Simulated participations for planar transmons are typically 10⁻⁴ to 10⁻²."),
    phLogSlider("Surface loss tangent tan δ_s", 1e-4, 1e-2, st.tanS, phSci, v => { st.tanS = v; draw(); }, "Loss tangent of the amorphous surface oxides, where the TLS live"),
    phLogSlider("Bulk loss tangent tan δ_bulk", 1e-8, 1e-6, st.tanB, phSci, v => { st.tanB = v; draw(); }, "Loss tangent of the substrate, which holds the rest of the energy. Reported low-power values are a few 10⁻⁸ for sapphire and around 10⁻⁷ for high-resistivity silicon."));
  draw();
  const buckets = [{ hi: 1e5 }, { lo: 1e5, hi: 1e6 }, { lo: 1e6, hi: 1e7 }, { lo: 1e7 }];
  box.append(
    h("p", {}, "A qubit loses energy to its surroundings at a rate set by how lossy those surroundings are, measured by a loss tangent tan δ. ",
      "A qubit at frequency f with quality factor Q relaxes in ", h("b", {}, "T1 = Q / 2πf"), ", and 1/Q is its effective loss tangent: the sum over materials of each region's loss tangent weighted by the fraction of the electric-field energy stored there, ",
      "1/Q = Σ pᵢ tan δᵢ. A surface oxide with tan δ ~ 10⁻³ holding 0.1 % of the energy costs as much as a bulk with tan δ ~ 10⁻⁶ holding all of it. So if every qubit had the same effective loss, ",
      "T1 would fall as 1/f: the dots would follow one of the sloping lines. Move the line to see how much of the data a single loss tangent explains, ",
      "and switch the axis to Q to take the frequency out."),
    phPredict("loss", "What is the median quality factor Q = 2πf01·T1 of the qubits in Coherence Vault?",
      ["below 10⁵", "10⁵ to 10⁶", "10⁶ to 10⁷", "above 10⁷"], P.bucketOf(medQ, buckets),
      () => `The median is ${phSci(medQ)} over ${qs.length} qubits, an effective loss tangent of ${phSci(1 / medQ)}. This 1/Q lumps every loss channel together: dielectric loss at surfaces and interfaces, which is likely the largest for most transmons (the bulk substrates are far better than this number, a few 10⁻⁸ for sapphire and around 10⁻⁷ for high-resistivity silicon at low power, so the loss sits in thin surfaces and interfaces that hold a small part of the field), but also Purcell decay, quasiparticles and radiation.`,
      h("div", {}, controls, chartBox, stats,
        within.length ? phNote(`Within each transmon paper (same fabrication), how Q = 2πf01·T1 varies with f01: flat (|ρ| < ${FLAT}) in ${flat.map(x => sourceLabel(x.k)).join(", ") || "none"}; `,
          `falls in ${qFalls.map(x => sourceLabel(x.k)).join(", ") || "none"}; rises in ${qRises.map(x => sourceLabel(x.k)).join(", ") || "none"}. `,
          "A constant loss tangent predicts a flat Q. Where Q still falls with frequency, the qubits on one chip probably differ in more than frequency (pad geometry, participation, coupling to TLS or to the readout). Switch the axis to Q to see it.") : "",
        h("h3", {}, "Build a loss tangent from its parts"),
        h("p", {}, "Split the energy between a thin lossy surface and the bulk: ", h("b", {}, "1/Q = p_s tan δ_s + (1 − p_s) tan δ_bulk"), ". ",
          "The result is the dashed line on the chart. Set p_s to 0.1 %, tan δ_s to 10⁻³ and the bulk to its lowest value to reproduce the claim above: a surface that holds a thousandth of the energy sets Q near 10⁶. ",
          "Then raise the bulk loss tangent and watch how little it matters until the surface term is beaten. These are model numbers, computed here, not values from any paper."),
        partControls, partStats)));
  return box;
}

// ------------------------------------------------------------------ 2. dephasing

function phDephasing(by) {
  const P = QVPhysics, QT = QUBIT_TYPES();
  const rows = QV.params.filter(r => QT.includes(r.type) && P.num(r.T1_us) > 0);
  const echo = rows.filter(r => P.num(r.T2E_us) > 0), ramsey = rows.filter(r => P.num(r.T2R_us) > 0);
  const ratio = (r, c) => +r[c] / (2 * +r.T1_us);
  const st = { kind: "both", tphi: 300, by };
  const tSlider = phLogSlider("Pure dephasing time Tφ (or click the chart)", 1, 1e5, st.tphi, v => `${phN(v, 3)} µs`, v => { st.tphi = v; draw(); }, "Click a point of the chart to draw the curve through it");
  const box = h("div"), chartBox = h("div"), cdfBox = h("div"), stats = h("div");
  const fracE = echo.filter(r => ratio(r, "T2E_us") >= 0.8).length / (echo.length || 1);
  const both = rows.filter(r => P.num(r.T2E_us) > 0 && P.num(r.T2R_us) > 0);
  const gain = P.median(both.map(r => +r.T2E_us / +r.T2R_us));
  const draw = () => {
    const pick = st.kind === "echo" ? [["T2E_us", "echo", echo]] : st.kind === "ramsey" ? [["T2R_us", "Ramsey", ramsey]] : [["T2E_us", "echo", echo], ["T2R_us", "Ramsey", ramsey]];
    const mk = (r, c, name) => {
      const t1 = +r.T1_us, t2 = +r[c], tp = P.tphi(t1, t2);
      // A T2 above 2T1 is impossible for one measurement. It comes from pairing values measured at different times or
      // with different statistics (a time-averaged T1 with a single T2), or from a value the paper itself doubts. Such
      // points are drawn hollow and say so, never hidden.
      const over = t2 > 2 * t1 * 1.02;
      return { x: t1, y: t2, sel: selKey(r.citekey, r.device_id), group: st.kind === "both" ? name : PH_COLOR_BY[st.by][1](r), hollow: over,
        tip: paramTip(r, ["T1_us", c]) + `<br><span class="tip-model">T2/2T1 = ${esc(phN(t2 / 2 / t1, 3))}, Tφ = ${Number.isFinite(tp) ? esc(phN(tp, 3)) + " µs" : "none measurable (T2 at or above 2T1)"}</span>` +
          (over ? `<br><b>Above the 2T1 limit:</b> these two stored values cannot come from one measurement. Check the record's notes: the values may come from different statistics or cooldowns, or the paper may flag them.` : "") };
    };
    const pts = pick.flatMap(([c, name, list]) => list.map(r => mk(r, c, name)));
    const t1s = pts.map(p => p.x), lo = Math.min(...t1s) * 0.8, hi = Math.max(...t1s) * 1.25;
    const layers = [...phDotLayers(pts),
      { type: "line", label: "T2 = 2T1, the limit with no pure dephasing", color: "var(--text)", width: 1.5, points: phLogSpace(lo, hi, 2).map(t => ({ x: t, y: 2 * t })) },
      { type: "line", label: "T2 = T1", color: "var(--muted)", dash: "3 4", width: 1, points: phLogSpace(lo, hi, 2).map(t => ({ x: t, y: t })) },
      { type: "line", label: `Model with Tφ = ${phN(st.tphi, 3)} µs`, color: "var(--accent)", width: 2.5, points: phLogSpace(lo, hi).map(t => ({ x: t, y: P.t2From(t, st.tphi) })) }];
    chartBox.replaceChildren(plot({ layers, xlabel: "T1 (µs)", ylabel: "T2 (µs)", logx: true, logy: true, height: 340,
      readout: (t1, t2) => { const tp = P.tphi(t1, t2); return t2 > 2 * t1 ? "above the 2T1 limit" : `Tφ here ${Number.isFinite(tp) ? phN(tp, 3) + " µs" : "∞"}`; },
      onPick: (t1, t2) => { const tp = P.tphi(t1, t2); if (Number.isFinite(tp)) { st.tphi = Math.min(1e5, Math.max(1, tp)); tSlider.set(st.tphi); draw(); } } }),
      phNote(`The accent curve is 1/T2 = 1/2T1 + 1/Tφ for the Tφ you set: qubits on it share that pure dephasing time. Under the curve, dephasing is worse; above it, better. ${pts.some(p => p.hollow) ? `Hollow points (${pts.filter(p => p.hollow).length}) sit above the 2T1 limit: their T1 and T2 cannot be from one measurement (see their tooltips). ` : ""}${st.kind === "both" ? "With both kinds shown, colour marks echo against Ramsey, so the colour-by choice applies when one kind is shown." : ""}`));
    const cdf = pick.map(([c, name, list], i) => ({ type: "line", label: `${name} (${list.length})`, color: SERIES_COLORS[i], width: 2,
      points: P.ecdf(list.map(r => ratio(r, c))) }));
    cdfBox.replaceChildren(plot({ layers: [...cdf, { type: "line", label: "the 2T1 limit", color: "var(--text)", dash: "3 4", width: 1, points: [{ x: 1, y: 0 }, { x: 1, y: 1 }] }],
      xlabel: "T2 / 2T1 (computed)", ylabel: "fraction of qubits at or below", logx: false, logy: false, height: 240, selectHint: false }));
  };
  stats.append(phStats([[phN(P.median(echo.map(r => ratio(r, "T2E_us"))), 2), `median T2E / 2T1 (${echo.length} qubits)`],
    [phN(P.median(ramsey.map(r => ratio(r, "T2R_us"))), 2), `median T2R / 2T1 (${ramsey.length} qubits)`],
    both.length ? [`${phN(gain, 2)}×`, `median gain of echo over Ramsey on the same ${both.length} qubits`] : null,
    [phPct(fracE), "of echo T2 values reach 80 % of 2T1"]]));
  const controls = h("div.ph-controls.filters", {},
    h("div.ph-pick", {}, h("span", {}, "Which T2"), phSeg([["both", "Both"], ["echo", "Echo"], ["ramsey", "Ramsey"]], st.kind, v => { st.kind = v; draw(); }, "Which T2")),
    tSlider,
    phColorPick(st.by, v => { st.by = v; draw(); }));
  draw();
  box.append(
    h("p", {}, "A qubit's superposition decays for two reasons: energy relaxation (T1) and random wandering of its frequency, pure dephasing (Tφ). ",
      "Together ", h("b", {}, "1/T2 = 1/2T1 + 1/Tφ"), ", so T2 can never exceed 2T1. A Ramsey experiment (T2R) feels all frequency noise. ",
      "An echo (T2E) flips the qubit halfway and cancels noise slower than the sequence, so the gap between echo and Ramsey shows how much of the noise is slow, ",
      "such as 1/f flux noise in a tunable qubit, or slowly drifting TLS defects pulling the qubit frequency. ",
      "The sum of rates assumes exponential decays; under 1/f noise a Ramsey decay is often Gaussian, and papers fit it in different ways, so compare T2 values from different papers with care."),
    phPredict("dephasing", "What fraction of qubits have an echo T2 that reaches at least 80 % of the 2T1 limit?",
      ["fewer than a quarter", "a quarter to 60 %", "more than 60 %"], P.bucketOf(fracE, [{ hi: 0.25 }, { lo: 0.25, hi: 0.6 }, { lo: 0.6 }]),
      () => `${phPct(fracE)} of ${echo.length} echo values reach 80 % of 2T1. ${fracE < 0.5 ? "Even with an echo, most qubits keep measurable pure dephasing." : "With an echo, most qubits are close to the T1 limit."}${both.length ? ` On the ${both.length} qubits with both, the echo lengthens T2 by a median ${phN(gain, 2)}×${gain > 1.2 ? ", a sign that much of the frequency noise is slow enough for the echo to cancel" : ", so little of the frequency noise is slow enough for an echo to cancel"}.` : ""}`,
      h("div", {}, controls, chartBox, h("h3", {}, "How close to the limit"), cdfBox, stats)));
  return box;
}

// ------------------------------------------------------------------ 3. Purcell

function phPurcell() {
  const P = QVPhysics;
  const rows = QV.params.filter(r => P.num(r.T1_us) > 0 && P.num(r.T1_purcell_us) > 0);
  // Qubits whose sheet stores g, kappa, f_readout and f01 as well as T1: the calculator can be run on them.
  // Only transmon-like qubits: for a fluxonium or flux qubit the stored g is a bare coupling and the rate needs the 0-1
  // matrix element, which the sheet does not store, so the leading-order formula does not apply to them.
  const withInputs = QV.params.filter(r => P.num(r.T1_us) > 0 && P.purcellModelT1(r) > 0);
  const modelRows = withInputs.filter(r => P.TRANSMON_LIKE.includes(r.type));
  const skipped = withInputs.filter(r => !modelRows.includes(r));
  // loaded: the sheet row whose g, kappa and detuning the sliders currently hold, or null when the reader has moved one.
  const st = { g: 80, delta: 1500, kappa: 2, alpha: -220, loaded: null };
  const box = h("div"), chartBox = h("div"), calcOut = h("div"), modelBox = h("div");
  const ratios = rows.map(r => +r.T1_us / +r.T1_purcell_us);
  const near2 = ratios.filter(x => x > 0.5).length;
  const sliders = {};
  let loadPick = null;
  const drawModelChart = t1p => {
    if (!modelRows.length) { modelBox.replaceChildren(h("p.muted", {}, "No qubit stores g, κ, f_readout and f01 together yet.")); return; }
    const pts = modelRows.map(r => {
      const m = P.purcellModelT1(r), t1 = +r.T1_us, ratio = t1 / m, over = t1 > m * 1.02;
      const d = (+r.f_readout_GHz - +r.f01_GHz) * 1e3, stated = P.num(r.T1_purcell_us), pf = phDev(r).qubit_purcell_filter;
      return { x: m, y: t1, group: sourceLabel(r.citekey), sel: selKey(r.citekey, r.device_id), hollow: over,
        tip: paramTip(r, ["T1_us", "g_qr_MHz", "kappa_MHz", "f_readout_GHz", "f01_GHz"]) +
          `<br><span class="tip-model">Model Purcell limit (Δ/g)²/κ = ${esc(phN(m, 3))} µs, computed here from the stored g, κ and Δ = f_readout − f01 = ${esc(phN(d, 4))} MHz, not stated by the paper.<br>Stored T1 / model limit = ${esc(phN(ratio, 3))}${stated ? `. The paper itself states a limit of ${esc(phN(stated, 3))} µs` : ""}</span>` +
          (over ? `<br><b>T1 above the leading-order limit:</b> the formula κ(g/Δ)² does not describe this circuit${pf ? " (it stores a Purcell filter)" : ""}. A Purcell filter, a resonator that is far from a single mode, or a κ defined differently in the paper all raise the real limit.` : "") +
          `<br><span class="tip-muted">Pick this qubit in the list above to load its g, κ and Δ into the calculator.</span>` };
    });
    const xs = pts.map(p => p.x).concat(t1p), lo = Math.min(...xs) * 0.7, hi = Math.max(...xs) * 1.4;
    const ys = pts.map(p => p.y), nOver = pts.filter(p => p.hollow).length;
    modelBox.replaceChildren(plot({ layers: [...phDotLayers(pts),
      { type: "line", label: "T1 = model limit", color: "var(--text)", width: 1.5, points: [{ x: lo, y: lo }, { x: hi, y: hi }] },
      { type: "line", label: "your design's limit", color: "var(--accent)", width: 2.5, points: [{ x: t1p, y: Math.min(...ys) * 0.8 }, { x: t1p, y: Math.max(...ys) * 1.2 }] }],
    xlabel: "Purcell limit (Δ/g)²/κ computed from the stored g, κ, f_readout and f01 (µs)", ylabel: "stored T1 (µs)", logx: true, logy: true, height: 320, readout: (x, y) => `T1 / model limit ${phPct(y / x)}` }),
    phNote(`${modelRows.length} transmons from ${new Set(modelRows.map(r => r.citekey)).size} papers store g, κ, f_readout and f01, so the calculator's formula can be run on each: the horizontal position is computed here, never stated. ` +
      `A point near the diagonal is limited by its readout according to this simplest model. ${nOver ? `${nOver} hollow point${nOver > 1 ? "s sit" : " sits"} above the diagonal: a measured T1 longer than κ(g/Δ)² allows, so the leading-order formula is wrong for that circuit (a Purcell filter, or a limit the paper computed with a fuller model; hover for its stated limit). ` : ""}` +
      `The chart above uses the limit the paper states, and this one the limit the formula gives from the same sheet. The two can differ.` +
      (skipped.length ? ` ${skipped.length} more qubit${skipped.length > 1 ? "s" : ""} (${[...new Set(skipped.map(r => words(r.type)))].join(", ")}: ${skipped.map(r => sourceLabel(r.citekey)).join(", ")}) store${skipped.length > 1 ? "" : "s"} the same inputs but ${skipped.length > 1 ? "are" : "is"} left out. The formula is for a transmon, and for other qubits the stored g is a bare coupling whose Purcell rate also needs the 0-1 transition's matrix element, which is not stored.` : "")));
  };
  const draw = () => {
    const t1p = P.purcellT1(st.g, st.delta, st.kappa);
    // Dispersive shift of a transmon below its resonator (Koch et al. 2007): chi = g^2/D * alpha/(D + alpha), D = f_q - f_r.
    const D = -st.delta, chi = st.g ** 2 / D * st.alpha / (D + st.alpha);
    const ncrit = (st.delta / (2 * st.g)) ** 2;
    calcOut.replaceChildren(phStats([[`${phN(t1p, 3)} µs`, "Purcell limit T1 = (Δ/g)² / κ, with κ = 2π × the linewidth κ/2π"], [`${phN(Math.abs(chi), 3)} MHz`, "dispersive shift |χ|/2π (half the g-e shift)"],
      [phN(2 * Math.abs(chi) / st.kappa, 2), "2χ / κ (readout is fastest near 1)"], [`${phN(1 / (2 * Math.PI * st.kappa) * 1e3, 3)} ns`, "resonator ring-down 1/κ"],
      [phN(ncrit, 3), "critical photon number n_crit = (Δ/2g)²; the formulas hold for g ≪ Δ and far fewer photons than this"]]),
      st.g / st.delta > 0.2 ? phNote(`g/Δ = ${phN(st.g / st.delta, 2)}: this is outside the dispersive regime (g ≪ Δ), where these leading-order formulas no longer apply. Lower g or raise Δ.`) : "",
      st.loaded ? (() => {
        const r = st.loaded, stated = P.num(r.T1_purcell_us), d = (+r.f_readout_GHz - +r.f01_GHz) * 1e3;
        return phNote(h("b", {}, `${sourceLabel(r.citekey)} ${r.device_id}${r.label ? " " + r.label : ""} loaded. `),
          `g, κ and Δ = f_readout − f01 = ${phN(d, 4)} MHz come from its parameter sheet${d < 0 ? " (the qubit sits above its resonator; the model uses |Δ|, and the χ shown assumes the usual layout, so read χ with care)" : ""}; α ${P.num(r.anharmonicity_MHz) ? "too" : "is unchanged, the sheet does not store it"}. ` +
          `Its stored T1 is ${phN(+r.T1_us, 3)} µs, ${phPct(+r.T1_us / t1p)} of the model limit computed here${stated ? `; the paper states a limit of ${phN(stated, 3)} µs` : ""}. ` +
          "Move any slider to leave the stored values.");
      })() : "");
    drawModelChart(t1p);
    if (!rows.length) { chartBox.replaceChildren(h("p.muted", {}, "No qubit has both a T1 and a stated Purcell limit yet.")); return; }
    const pts = rows.map(r => ({ x: +r.T1_purcell_us, y: +r.T1_us, group: sourceLabel(r.citekey), sel: selKey(r.citekey, r.device_id),
      tip: paramTip(r, ["T1_purcell_us", "T1_us"]) + `<br><span class="tip-model">T1 is ${esc(phPct(+r.T1_us / +r.T1_purcell_us))} of its Purcell limit</span>` }));
    const xs = pts.map(p => p.x).concat(t1p), lo = Math.min(...xs) * 0.7, hi = Math.max(...xs) * 1.4;
    const ys = pts.map(p => p.y);
    chartBox.replaceChildren(plot({ layers: [...phDotLayers(pts),
      { type: "line", label: "T1 = Purcell limit", color: "var(--text)", width: 1.5, points: [{ x: lo, y: lo }, { x: hi, y: hi }] },
      { type: "line", label: "your design's limit", color: "var(--accent)", width: 2.5, points: [{ x: t1p, y: Math.min(...ys) * 0.8 }, { x: t1p, y: Math.max(...ys) * 1.2 }] }],
    xlabel: "Purcell limit stated by the paper (µs)", ylabel: "measured T1 (µs)", logx: true, logy: true, height: 320, readout: (x, y) => `T1 / limit ${phPct(y / x)}` }),
    phNote(`Points should not sit above the diagonal line, where T1 equals its Purcell limit. ${pts.filter(p => p.y > p.x * 1.02).length ? `${pts.filter(p => p.y > p.x * 1.02).length} does: a stated limit is itself an estimate from the circuit model, and the paper may explain why it is exceeded (see the point's tooltip and the consistency checks on the Parameters page). ` : ""}A point close under the line is limited by its readout; far under it, something else limits T1.`));
  };
  const s = (key, label, lo, hi, step, unit, help) => (sliders[key] = phLinSlider(label, lo, hi, step, st[key], v => `${phN(v, 4)} ${unit}`, v => { st[key] = v; if (st.loaded) { st.loaded = null; if (loadPick) loadPick.value = ""; } draw(); }, help));
  // Load a stored qubit: its g, kappa and |f_readout - f01| go into the sliders (and alpha when the sheet stores it), so
  // the calculator shows the leading-order limit of a real device next to its stored T1.
  const load = r => {
    st.loaded = r; st.g = +r.g_qr_MHz; st.kappa = +r.kappa_MHz; st.delta = Math.abs(+r.f_readout_GHz - +r.f01_GHz) * 1e3;
    if (P.num(r.anharmonicity_MHz)) st.alpha = -Math.abs(+r.anharmonicity_MHz);
    ["g", "kappa", "delta", "alpha"].forEach(k => sliders[k].set(st[k]));
    window.QVUsage?.event("physics", "purcell_load", { citekey: r.citekey });
    draw();
  };
  loadPick = h("select", { "aria-label": "Load a stored qubit into the calculator", onchange: e => { const r = modelRows[+e.target.value]; if (r) load(r); } },
    h("option", { value: "" }, "choose a qubit…"),
    modelRows.map((r, i) => h("option", { value: i }, `${sourceLabel(r.citekey)} ${r.device_id}${r.label ? " " + r.label : ""}: g ${phN(+r.g_qr_MHz, 3)}, κ ${phN(+r.kappa_MHz, 3)}, Δ ${phN((+r.f_readout_GHz - +r.f01_GHz) * 1e3, 4)} MHz`)));
  const calc = h("div.ph-controls.filters", {},
    s("g", "Coupling g/2π", 5, 300, 1, "MHz", "Qubit-resonator coupling"), s("delta", "Detuning f_r − f_q (qubit below the resonator)", 100, 8000, 10, "MHz", "The χ shown assumes the qubit sits below its readout resonator, the usual layout"),
    s("kappa", "Resonator linewidth κ/2π", 0.1, 20, 0.1, "MHz", "How fast the readout resonator leaks to the line"), s("alpha", "Anharmonicity α/2π", -400, -50, 5, "MHz", "Transmon anharmonicity"),
    modelRows.length ? h("label.ph-pick", {}, h("span", {}, `Load a stored transmon (${modelRows.length} store g, κ, f_readout and f01)`), loadPick) : null);
  draw();
  box.append(
    h("p", {}, "To read a qubit out it is coupled to a resonator that leaks into the measurement line. The qubit then leaks through the resonator too: ",
      "the Purcell effect, ", h("b", {}, "1/T1 = κ (g/Δ)²"), ". Stronger coupling and a faster resonator give a bigger, faster readout signal (χ and κ) but a shorter Purcell limit. ",
      "Purcell filters break this trade-off. Set a design below and see where it would sit."),
    phPredict("purcell", "Is readout through the resonator what limits most of these qubits' T1?",
      ["yes, most are within a factor 2 of their Purcell limit", "no, most are far below it"], near2 / (rows.length || 1) >= 0.5 ? 0 : 1,
      () => `${near2} of ${rows.length} qubits reach half their Purcell limit, and the median T1 is ${phPct(P.median(ratios))} of it. The Purcell limit is a design ceiling that papers usually keep well above their T1, though only ${new Set(rows.map(r => r.citekey)).size} papers state one per qubit.`,
      h("div", {}, h("h3", {}, "Design a readout"), calc, calcOut, h("h3", {}, "Measured T1 against the Purcell limit the paper states"), chartBox,
        h("h3", {}, "The same qubits on the calculator's own terms"), modelBox)));
  return box;
}

// ------------------------------------------------------------------ 4. TLS

function phTLS() {
  const P = QVPhysics;
  const sweeps = {};
  QV.points.filter(r => r.status === "current" && r.kind === "sweep" && r.x_variable === "photon_number" && /^Qi/.test(r.quantity))
    .forEach(r => (sweeps[`${r.citekey}|${r.series_id}`] ||= []).push(r));
  const keys = Object.keys(sweeps);
  // view: Qi against photon number (with the stored points) or against temperature at the fixed photon number nfix.
  // fFrom, TFrom: whether the model's frequency and temperature come from the series' stored metadata or the sliders.
  const st = { key: keys[0] || "", qtls0: 1e6, qother: 5e7, nc: 1, beta: 0.5, T: 10, f: 6, view: "n", nfix: 1, fFrom: "slider", TFrom: "slider" };
  const box = h("div"), chartBox = h("div"), fitOut = h("div");
  const data = () => (sweeps[st.key] || []).map(r => ({ n: +r.x, q: +r.value_si || +r.value, r })).filter(p => p.n > 0 && p.q > 0);
  // What the series itself stores about its conditions: the resonator frequency (freq_GHz, else the device's mode
  // frequency) and the temperature, when the points carry them.
  const seriesMeta = () => { const r = (sweeps[st.key] || [])[0] || {}; return { f: P.num(r.freq_GHz) ?? P.num(r.mode_freq_GHz), T: P.num(r.temperature_mK) }; };
  const sliders = {};
  const draw = () => {
    const d = data(), ns = d.map(p => p.n);
    const m = { qtls0: st.qtls0, qother: st.qother, nc: st.nc, beta: st.beta, f_GHz: st.f, T_mK: st.T };
    const condition = `${st.fFrom === "series" ? "the series' stored" : "the slider's"} ${phN(st.f, 4)} GHz`;
    if (st.view === "T") {
      // Qi against temperature at fixed n: only the thermal factor tanh(hf / 2kT) changes, so Qi can only rise with T in
      // this model. Real resonators turn over above a few hundred mK when thermal quasiparticles appear, a loss this
      // model does not contain.
      const Tlo = 1, Thi = 1000, Tf = P.tlsTemperatureOf(st.f);
      const curve = phLogSpace(Tlo, Thi, 80).map(T => ({ x: T, y: P.tlsQi(st.nfix, { ...m, T_mK: T }) }));
      const ys = curve.map(p => p.y), yl = Math.min(...ys) / 1.5, yh = Math.max(...ys, st.qother) * 1.5;
      chartBox.replaceChildren(plot({ layers: [
        { type: "line", label: `TLS model at n = ${phN(st.nfix, 3)}, ${condition}`, color: "var(--accent)", width: 2.5, points: curve },
        { type: "line", label: "Q_other alone", color: "var(--muted)", dash: "3 4", width: 1, points: [{ x: Tlo, y: st.qother }, { x: Thi, y: st.qother }] },
        { type: "line", label: `kB T = h f at ${phN(Tf, 3)} mK`, color: "var(--text)", dash: "2 3", width: 1, points: [{ x: Tf, y: yl }, { x: Tf, y: yh }] },
        { type: "dots", label: `the temperature set below (${phN(st.T, 3)} mK${st.TFrom === "series" ? ", stored with the series" : ""})`, color: "var(--series-2)", r: 6,
          points: [{ x: st.T, y: P.tlsQi(st.nfix, m), tip: `<b>T = ${esc(phN(st.T, 3))} mK</b><br>model Qi = ${esc(phSci(P.tlsQi(st.nfix, m)))} at n = ${esc(phN(st.nfix, 3))}<br>tanh(hf/2kT) = ${esc(phN(P.tlsThermal(st.f, st.T), 3))}` }] }],
      xlabel: "temperature (mK)", ylabel: `internal Q at n = ${phN(st.nfix, 3)} (model)`, logx: true, logy: true, height: 320, ydomain: [yl, yh], selectHint: false,
        readout: T => `model Qi ${phSci(P.tlsQi(st.nfix, { ...m, T_mK: T }))}, tanh(hf/2kT) = ${phN(P.tlsThermal(st.f, T), 3)}` }),
      phNote(`Only the thermal factor tanh(hf / 2kB T) changes along this curve: cold TLS sit in their ground state and absorb, warm ones are as likely to emit as to absorb, so their loss fades once kB T passes h f (${phN(Tf, 3)} mK at ${phN(st.f, 4)} GHz). ` +
        "Therefore Qi can only rise with temperature in this model. Real resonators turn over above a few hundred mK, because thermal quasiparticles in the superconductor add a loss that grows as exp(−Δ/kB T), which this model leaves out. No stored sweep is drawn here: the points in Coherence Vault are against photon number, each at one stored temperature."));
      return;
    }
    const lo = Math.min(1e-3, ...ns) / 3, hi = Math.max(1e7, ...ns) * 3;
    const layers = [
      { type: "dots", label: d.length ? `${sourceLabel(d[0].r.citekey)}, ${d[0].r.data_location}` : "", color: "var(--series-1)",
        points: d.map(p => ({ x: p.n, y: p.q, sel: selKey(p.r.citekey, p.r.device_id), tip: `<b>${esc(sourceLabel(p.r.citekey))} · ${esc(p.r.device_id)}</b><br>n = ${esc(phN(p.n, 3))}, Qi = ${esc(phSci(p.q))}<br><span class="tip-muted">${esc(p.r.data_location)}</span>` })) },
      { type: "line", label: "TLS model", color: "var(--accent)", width: 2.5, points: phLogSpace(lo, hi, 80).map(n => ({ x: n, y: P.tlsQi(n, m) })) },
      { type: "line", label: "Q_other alone", color: "var(--muted)", dash: "3 4", width: 1, points: [{ x: lo, y: st.qother }, { x: hi, y: st.qother }] }];
    chartBox.replaceChildren(plot({ layers, xlabel: "average photon number n in the resonator", ylabel: "internal Q", logx: true, logy: true, height: 320,
      readout: n => `model Qi at this n ${phSci(P.tlsQi(n, m))}` }),
    phNote(`Model at ${condition} and ${st.TFrom === "series" ? "the series' stored" : "the slider's"} ${phN(st.T, 3)} mK. Switch the view to temperature to see the same model, at one photon number, warmed from 1 mK to 1 K.`));
  };
  const set = (k, v) => { st[k] = v; if (k === "f") st.fFrom = "slider"; if (k === "T") st.TFrom = "slider"; draw(); };
  sliders.qtls0 = phLogSlider("Q_TLS0, TLS-limited Q", 1e4, 1e9, st.qtls0, phSci, v => set("qtls0", v), "1 / (participation × TLS loss tangent)");
  sliders.qother = phLogSlider("Q_other, every other loss", 1e5, 1e10, st.qother, phSci, v => set("qother", v), "Power-independent losses: radiation, quasiparticles, vortices, bulk dielectric");
  sliders.nc = phLogSlider("Critical photon number n_c", 1e-3, 1e5, st.nc, v => phN(v, 3), v => set("nc", v), "Photon number where the TLS start to saturate");
  sliders.beta = phLinSlider("Exponent β", 0.1, 1, 0.01, st.beta, v => phN(v, 2), v => set("beta", v), "0.5 for a uniform bath of TLS, smaller when TLS interact");
  sliders.T = phLogSlider("Temperature", 5, 500, st.T, v => `${phN(v, 3)} mK`, v => set("T", v), "Thermal saturation through tanh(hf / 2kT). Set from the series when its points store a temperature.");
  sliders.f = phLinSlider("Resonator frequency", 1, 12, 0.1, st.f, v => `${phN(v, 3)} GHz`, v => set("f", v), "Set from the series when its points store a frequency.");
  sliders.nfix = phLogSlider("Photon number for the temperature view", 1e-3, 1e7, st.nfix, v => phN(v, 3), v => set("nfix", v), "The temperature view holds n fixed at this value. Qubits see their resonators near n = 1.");
  // Take the frequency and temperature the series stores, when it does, so the model is drawn under the conditions of
  // the points. The sliders then show the stored values and a moved slider overrides them.
  const applySeries = () => {
    const meta = seriesMeta();
    if (meta.f) { st.f = meta.f; st.fFrom = "series"; sliders.f.set(st.f); }
    if (meta.T) { st.T = meta.T; st.TFrom = "series"; sliders.T.set(st.T); }
  };
  const fit = () => {
    const r = P.fitTLS(data(), { f_GHz: st.f, T_mK: st.T, beta: st.beta, fitBeta: true });
    if (!r) { fitOut.replaceChildren(h("p.muted", {}, "Needs at least three points.")); return; }
    Object.assign(st, { qtls0: r.qtls0, qother: r.qother, nc: r.nc, beta: r.beta });
    ["qtls0", "qother", "nc", "beta"].forEach(k => sliders[k].set(st[k]));
    const cond = `${phN(st.T, 3)} mK (${st.TFrom === "series" ? "stored with the series" : "slider, the series does not store it"}) and ${phN(st.f, 4)} GHz (${st.fFrom === "series" ? "stored with the series" : "slider, the series does not store it"})`;
    fitOut.replaceChildren(phNote(`Least-squares fit in log Q to ${r.n} points, at ${cond}: Q_TLS0 ${phSci(r.qtls0)}, Q_other ${phSci(r.qother)}, n_c ${phN(r.nc, 3)}, β ${phN(r.beta, 2)}, rms residual ${phN(r.rms, 2)} decades. Computed here, not a value from the paper.${r.beta < 0.4 ? " A β well below 0.5 means the simple model of independent TLS does not describe this curve well (interacting TLS give a weaker power dependence), so read the numbers as a description, not an explanation." : ""}`));
    draw();
  };
  applySeries();
  draw();
  const d0 = data();
  const rises = d0.length >= 2 ? d0.slice().sort((a, b) => a.n - b.n) : [];
  const change = rises.length ? rises.at(-1).q / rises[0].q : 1;

  // Q_TLS0 against Q_other, resonator by resonator, where a paper stores both.
  const tls = {}, other = {};
  QV.points.filter(r => r.status === "current" && r.kind === "per_device").forEach(r => {
    const k = `${r.citekey}|${r.device_id}|${r.label}`;
    if (r.quantity === "Q_TLS0") tls[k] = r; else if (r.quantity === "Q_other") other[k] = r;
  });
  const pairs = Object.keys(tls).filter(k => other[k]).map(k => ({ t: tls[k], o: other[k] }));
  const tlsWins = pairs.filter(p => +p.t.value < +p.o.value).length;
  const pairChart = pairs.length ? plot({ layers: [...phDotLayers(pairs.map(p => ({ x: +p.o.value, y: +p.t.value, group: words(phDev(p.t).type || "") || "resonator", sel: selKey(p.t.citekey, p.t.device_id), hollow: +p.o.value > 1e9,
    tip: `<b>${esc(sourceLabel(p.t.citekey))} · ${esc(p.t.device_id)} · ${esc(p.t.label)}</b><br>Q_TLS0 ${esc(phSci(+p.t.value))}, Q_other ${esc(phSci(+p.o.value))}<br><span class="tip-muted">${esc(p.t.data_location)}</span>${+p.o.value > 1e9 ? "<br>Q_other above 10⁹: the fit barely constrains it, read it as a lower bound." : ""}` }))),
    { type: "line", label: "equal: TLS and other losses the same size", color: "var(--text)", width: 1.5, points: (() => { const v = pairs.flatMap(p => [+p.t.value, +p.o.value]); const lo = Math.min(...v) * 0.7, hi = Math.max(...v) * 1.4; return [{ x: lo, y: lo }, { x: hi, y: hi }]; })() }],
  xlabel: "Q_other (power-independent loss)", ylabel: "Q_TLS0 (TLS loss at low power)", logx: true, logy: true, height: 300 }) : h("p.muted", {}, "No resonator stores both Q_TLS0 and Q_other yet.");

  box.append(
    h("p", {}, "Amorphous oxides on every surface hold two-level systems (TLS): atomic defects that absorb microwave photons. At low power and low temperature they are ready to absorb, ",
      "so resonators and qubits lose energy to them. Drive harder, or warm up, and the TLS saturate: they can no longer absorb, and Q rises until other losses take over. ",
      "Qubits work at the single-photon end, so the low-power Q is the one that matters."),
    keys.length ? phPredict("tls", "As the drive power rises across this sweep, from the lowest to the highest photon number, what happens to the resonator's internal Q?",
      ["it rises", "it stays about the same", "it falls"], change > 1.5 ? 0 : change < 1 / 1.5 ? 2 : 1,
      () => `Across this sweep Q changes by ${phN(change, 2)}× from the lowest to the highest photon number. Saturating the TLS removes their loss, so the low-power Q is the hard one to raise. Press Fit to find the TLS and other losses that explain the curve.`,
      h("div", {}, h("div.ph-controls.filters", {}, keys.length > 1 ? h("label.ph-pick", {}, h("span", {}, "Power sweep"), h("select", { onchange: e => { st.key = e.target.value; fitOut.replaceChildren(); applySeries(); draw(); } },
        keys.map(k => h("option", { value: k }, `${sourceLabel(k.split("|")[0])} ${k.split("|")[1]}`)))) : null,
      h("div.ph-pick", {}, h("span", {}, "View"), phSeg([["n", "Qi against photon number"], ["T", "Qi against temperature"]], st.view, v => { st.view = v; draw(); }, "View")),
      ...Object.values(sliders), h("button", { type: "button", onclick: fit }, "Fit the model to the points")), fitOut, chartBox)) : h("p.muted", {}, "No Qi against photon number sweep is stored yet."),
    h("h3", {}, "Which loss dominates at low power?"),
    pairChart,
    pairs.length ? phNote(`${tlsWins} of ${pairs.length} resonators (${phPct(tlsWins / pairs.length)}) have Q_TLS0 below Q_other, so TLS are their largest loss at single-photon power. Both values are fits the papers report. Hollow points have Q_other above 10⁹, which the fits barely constrain: read those as lower bounds.`) : "");
  return box;
}

// ------------------------------------------------------------------ 5. fluctuations

function phFluct() {
  const P = QVPhysics;
  const groups = {};
  QV.points.filter(r => r.status === "current" && r.kind === "sweep" && ["time", "repetition"].includes(r.x_variable) && +r.value > 0)
    .forEach(r => (groups[`${r.citekey}|${r.series_id}`] ||= []).push(r));
  const keys = Object.keys(groups).sort((a, b) => groups[b].length - groups[a].length);
  const st = { key: keys[0] || "", w: 25 };
  const box = h("div"), chartBox = h("div"), cdfBox = h("div"), stats = h("div");
  const series = () => (groups[st.key] || []).slice().sort((a, b) => +a.x - +b.x);
  const draw = () => {
    const s = series();
    if (!s.length) { chartBox.replaceChildren(h("p.muted", {}, "No repeated measurement of one qubit is stored yet.")); return; }
    const y = s.map(r => +r.value), r0 = s[0], sp = P.spread(y), w = Math.min(st.w, y.length);
    const roll = P.rollingMedian(y, w);
    const xl = r0.x_variable === "time" ? `time (${r0.x_unit || ""})` : "repetition";
    chartBox.replaceChildren(plot({ layers: [
      { type: "dots", label: `${r0.quantity} (${s.length} measurements)`, color: "var(--series-1)", r: 2.5, opacity: 0.7,
        points: s.map(r => ({ x: +r.x, y: +r.value, sel: selKey(r.citekey, r.device_id), tip: `<b>${esc(sourceLabel(r.citekey))} · ${esc(r.device_id)}</b><br>${esc(r.x_variable)} ${esc(phN(+r.x, 4))}: ${esc(r.quantity)} = ${esc(phN(+r.value, 4))} ${esc(r.unit)}` })) },
      { type: "line", label: `rolling median of ${w}`, color: "var(--accent)", width: 2.5, points: s.map((r, i) => ({ x: +r.x, y: roll[i] })) },
      { type: "line", label: "median of all", color: "var(--text)", dash: "4 4", width: 1, points: [{ x: +s[0].x, y: sp.median }, { x: +s.at(-1).x, y: sp.median }] }],
    xlabel: xl, ylabel: `${r0.quantity} (${r0.unit})`, logy: false, height: 300, connect: false, readout: (x, v) => `${phPct(v / sp.median)} of the median` }),
    phNote(`${sourceLabel(r0.citekey)}, ${r0.data_location}. ${words(r0.type || "")}${r0.base_metal ? ", " + r0.base_metal : ""}.`));
    cdfBox.replaceChildren(plot({ layers: [{ type: "line", label: "", color: "var(--series-1)", width: 2, points: P.ecdf(y.map(v => v / sp.median)) },
      { type: "line", label: "", color: "var(--muted)", dash: "3 4", width: 1, points: [{ x: 1, y: 0 }, { x: 1, y: 1 }] }],
    xlabel: `${r0.quantity} / its median`, ylabel: "fraction at or below", logy: false, height: 220, selectHint: false }));
    stats.replaceChildren(phStats([[`${phN(sp.min, 3)} to ${phN(sp.max, 3)}`, `range of ${r0.quantity} (${r0.unit})`], [`${phN(sp.ratio, 2)}×`, "largest over smallest"],
      [`${phN(sp.cv * 100, 2)} %`, "coefficient of variation"], [`${phPct(sp.p05)} to ${phPct(sp.p95)}`, "of the median holds 90 % of single measurements"]]));
  };
  const controls = h("div.ph-controls.filters", {},
    keys.length > 1 ? h("label.ph-pick", {}, h("span", {}, "Series"), h("select", { onchange: e => { st.key = e.target.value; draw(); } },
      keys.map(k => { const r = groups[k][0]; return h("option", { value: k }, `${sourceLabel(r.citekey)} ${r.series_id}: ${r.quantity} against ${r.x_variable} (${groups[k].length})`); }))) : null,
    phLinSlider("Rolling-median window", 1, 101, 2, st.w, v => `${v} points`, v => { st.w = v; draw(); }));
  draw();
  const first = keys.length ? P.spread(groups[keys[0]].map(r => +r.value)) : null;

  // Headline against typical: devices that report both a best value and a typical one for T1.
  const BEST = ["best", "max", "max_single"], TYP = ["median", "mean", "time_avg"];
  const per = {};
  QV.meas.filter(r => r.quantity === "T1" && +r.value_si > 0).forEach(r => {
    const k = selKey(r.citekey, r.device_id), e = (per[k] ||= { r, best: 0, typ: 0 });
    if (BEST.includes(r.statistic)) e.best = Math.max(e.best, +r.value_si);
    if (TYP.includes(r.statistic)) e.typ = Math.max(e.typ, +r.value_si);
  });
  const hv = Object.values(per).filter(e => e.best && e.typ && e.best >= e.typ).map(e => ({ ...e, ratio: e.best / e.typ })).sort((a, b) => b.ratio - a.ratio);
  const headline = hv.length >= 3 ? h("div", {}, h("h3", {}, "Headline against typical"),
    h("p", {}, `${hv.length} devices report both a best (or maximum) T1 and a typical one (median, mean or time average). The best is a median ${phN(P.median(hv.map(e => e.ratio)), 2)}× the typical value, and up to ${phN(hv[0].ratio, 2)}×.`),
    plot({ layers: [{ type: "dots", color: "var(--series-2)", label: "", points: hv.map((e, i) => ({ x: e.ratio, y: e.typ * 1e6, sel: selKey(e.r.citekey, e.r.device_id),
      tip: `<b>${esc(sourceLabel(e.r.citekey))} · ${esc(e.r.device_id)}</b><br>best ${esc(phN(e.best * 1e6, 3))} µs, typical ${esc(phN(e.typ * 1e6, 3))} µs<br>${esc(words(e.r.type || ""))}, ${esc(e.r.base_metal || "")}` })) }],
    xlabel: "best T1 / typical T1", ylabel: "typical T1 (µs)", logx: false, logy: true, height: 260 }),
    phNote("When you compare papers, compare like with like: Explore and Compare show each value's statistic.")) : "";

  box.append(
    h("p", {}, "T1 is not a fixed property of a qubit. TLS defects drift in and out of resonance with it, quasiparticles come and go, and cosmic rays leave bursts of loss. ",
      "Measured again and again, one qubit gives a distribution of T1. A paper's single number can be the best, the median, the mean or one measurement, and these differ."),
    keys.length ? phPredict("fluct", "Measured over and over, how much larger is this qubit's largest value than its smallest?",
      ["less than 1.5×", "1.5× to 3×", "more than 3×"], P.bucketOf(first.ratio, [{ hi: 1.5 }, { lo: 1.5, hi: 3 }, { lo: 3 }]),
      () => `${phN(first.ratio, 2)}× over ${first.n} measurements. A single T1 measured on a good or a bad day can differ by that much, with nothing changed on the chip.`,
      h("div", {}, controls, chartBox, cdfBox, stats)) : h("p.muted", {}, "No repeated measurement is stored yet."),
    headline);
  return box;
}

// ------------------------------------------------------------------ 6. progress

function phProgress(by) {
  const P = QVPhysics, QT = QUBIT_TYPES();
  const best = {};
  const consider = (r, v) => {
    if (!QT.includes(r.type) || !(v > 0) || !QV.sourceMap[r.citekey]?.year) return;
    if (!best[r.citekey] || v > best[r.citekey].v) best[r.citekey] = { r, v };
  };
  QV.meas.filter(r => r.quantity === "T1").forEach(r => consider(r, +r.value_si * 1e6));
  QV.points.filter(r => r.status === "current" && r.kind === "per_device" && r.quantity === "T1").forEach(r => consider(r, +r.value_si * 1e6));
  const every = Object.values(best).map(({ r, v }) => ({ x: +QV.sourceMap[r.citekey].year, y: v, r }));
  const years = every.map(p => p.x), yMin = Math.min(...years), yMax = Math.max(...years);
  const yrs = [...new Set(years)].sort();
  // until: the year the reader stands in. Papers after it are hidden and the fit only sees the past, so the dashed
  // forecast can be checked against what came later.
  // types: transmons only (the intro is about transmons, and T1 = Q/2πf favours the low-frequency fluxonia) or every qubit.
  const st = { from: yMin, fitTo: "frontier", by, until: yMax, timer: null, types: "transmon" };
  const pool = () => (st.types === "transmon" ? every.filter(p => p.r.type === "transmon") : every);
  const box = h("div"), chartBox = h("div"), stats = h("div");
  const vals = every.map(p => p.y), ydom = [Math.min(...vals) / 1.6, Math.max(...vals) * 3];
  const fitOf = () => { const use = pool().filter(p => p.x >= st.from && p.x <= st.until); return use.length >= 2 ? P.doubling(st.fitTo === "frontier" ? P.frontier(use) : use) : null; };
  const draw = () => {
    const all = pool();
    const seen = all.filter(p => p.x <= st.until), later = all.filter(p => p.x > st.until);
    const fr = P.frontier(seen), d = fitOf();
    const frAll = P.frontier(all);
    const pts = seen.map(p => ({ x: p.x, y: p.y, group: PH_COLOR_BY[st.by][1](p.r), sel: selKey(p.r.citekey, p.r.device_id),
      tip: `<b>${esc(sourceLabel(p.r.citekey))}</b><br>best stored T1 ${esc(phN(p.y, 3))} µs (${esc(p.r.statistic || p.r.kind)})<br>${esc(words(p.r.type || ""))}, ${esc(p.r.base_metal || "")}${p.r.substrate ? " on " + esc(niceMaterial(p.r.substrate)) : ""}` }));
    const ghost = later.map(p => ({ x: p.x, y: p.y, tip: `<b>${esc(sourceLabel(p.r.citekey))}</b> (${p.x}, after the year you stand in)<br>best stored T1 ${esc(phN(p.y, 3))} µs` }));
    const step = f => f.flatMap((p, i) => [...(i ? [{ x: p.x, y: f[i - 1].y }] : []), { x: p.x, y: p.y }]);
    chartBox.replaceChildren(plot({ layers: [
      ...(ghost.length ? [{ type: "dots", label: `later papers (${ghost.length}), hidden from the fit`, color: "var(--series-other)", hollow: true, opacity: 0.45, points: ghost }] : []),
      ...phDotLayers(pts),
      ...(fr.length ? [{ type: "line", label: `record up to ${st.until}`, color: "var(--text)", width: 1.5, points: step(fr).concat([{ x: st.until, y: fr.at(-1).y }]) }] : []),
      ...(st.until < yMax ? [{ type: "line", label: "the record that followed", color: "var(--muted)", width: 1, dash: "2 3", points: step(frAll.filter(p => p.x >= (fr.at(-1)?.x ?? yMin))).concat([{ x: yMax, y: frAll.at(-1).y }]) }] : []),
      ...(d ? [{ type: "line", label: `fit ${st.from} to ${st.until}: doubles every ${phN(d.years, 2)} years`, color: "var(--accent)", width: 2.5, dash: "6 4",
        points: [{ x: Math.max(yMin, st.from), y: d.at(Math.max(yMin, st.from)) }, { x: yMax, y: d.at(yMax) }] }] : [])],
    xlabel: "publication year", ylabel: "best qubit T1 in the paper (µs)", logy: true, height: 340, xdomain: [yMin - 0.5, yMax + 0.5], ydomain: ydom,
      readout: (yr, t1) => (d ? `fit gives ${phN(d.at(yr), 3)} µs in ${Math.round(yr)}` : "") }),
    phNote(`One dot per paper: the largest T1 it reports for a ${st.types === "transmon" ? "transmon" : "qubit of any type"}, as stored. ${st.types === "transmon" ? "Switch to every type to add fluxonium and other qubits: at a lower frequency the same loss gives a longer T1 = Q/2πf, so they lead the record for a different reason than materials." : "Fluxonium qubits sit at much lower frequencies, where the same loss gives a longer T1 = Q/2πf, so their records are not a like-for-like gain over transmons."} Drag the year back to stand in the past: the fit only sees papers up to then, and its dashed forecast runs on to today, so you can check it against what came later. Papers in Coherence Vault are a curated set, so read the fit as a trend in this collection.`));
    const recNow = frAll.at(-1);
    stats.replaceChildren(phStats([fr.length ? [`${phN(fr.at(-1).y, 3)} µs`, `record up to ${st.until} (${sourceLabel(fr.at(-1).r.citekey)}, ${fr.at(-1).x})`] : null,
      d ? [`${phN(d.years, 2)} years`, `doubling time of the ${st.fitTo === "frontier" ? "record" : "per-paper best"}, ${st.from} to ${st.until}`] : null,
      d && st.until < yMax ? [`${phN(d.at(yMax), 3)} µs`, `forecast for ${yMax} from data up to ${st.until}; the actual record is ${phN(recNow.y, 3)} µs (${phN(recNow.y / d.at(yMax), 2)}× the forecast)`]
        : d ? [`${phN(2 ** (d.slope * 10), 3)}×`, "gain per decade at that rate"] : null,
      [seen.length, `papers with a ${st.types === "transmon" ? "transmon" : "qubit"} T1 up to ${st.until}`]]));
  };
  const until = phLinSlider("Stand in the year", yrs[Math.min(2, yrs.length - 1)], yMax, 1, st.until, v => String(v), v => { st.until = v; draw(); }, "Hide later papers and fit only the past");
  const play = h("button.secondary", { type: "button", onclick: () => {
    if (st.timer) { clearInterval(st.timer); st.timer = null; play.textContent = "Play the years"; return; }
    st.until = yrs[Math.min(2, yrs.length - 1)]; until.set(st.until); draw();
    play.textContent = "Pause";
    st.timer = setInterval(() => {
      if (!box.isConnected || st.until >= yMax) { clearInterval(st.timer); st.timer = null; play.textContent = "Play the years"; return; }
      st.until += 1; until.set(st.until); draw();
    }, 700);
  } }, "Play the years");
  const controls = h("div.ph-controls.filters", {},
    until, play,
    h("div.ph-pick", {}, h("span", {}, "Fit to"), phSeg([["frontier", "Record so far"], ["all", "Every paper's best"]], st.fitTo, v => { st.fitTo = v; draw(); }, "Fit to")),
    h("div.ph-pick", {}, h("span", {}, "Qubits"), phSeg([["transmon", "Transmons"], ["any", "Every type"]], st.types, v => { st.types = v; draw(); }, "Qubit types")),
    h("label.ph-pick", {}, h("span", {}, "Fit from year"), h("select", { onchange: e => { st.from = +e.target.value; draw(); } }, yrs.slice(0, -2).map(y => h("option", { value: y }, y)))),
    phColorPick(st.by, v => { st.by = v; draw(); }));
  draw();
  const d0 = fitOf();
  box.append(
    h("p", {}, "Transmon T1 has grown from a few microseconds in the first transmons (2007 and 2008) to around a millisecond today, through better materials, cleaner surfaces, 3D cavities and better shielding. ",
      "A straight line on a log axis is exponential growth. Fit it and read off the doubling time; then stand in an earlier year, or press Play, and see whether the past predicted the future."),
    d0 ? phPredict("progress", "In this collection, about how many years does it take for the record qubit T1 to double?",
      ["under 1.5 years", "1.5 to 4.5 years", "over 4.5 years"], P.bucketOf(d0.years, [{ hi: 1.5 }, { lo: 1.5, hi: 4.5 }, { lo: 4.5 }]),
      () => `A fit to the transmon record since ${yMin} doubles every ${phN(d0.years, 2)} years. Colour by base metal to see which materials set the recent records, and switch to every qubit type to see how fluxonium changes the picture.`,
      h("div", {}, controls, chartBox, stats)) : h("div", {}, controls, chartBox, stats));
  return box;
}

// ------------------------------------------------------------------ 7. pattern hunt

function phHunt(by, params) {
  const P = QVPhysics, QT = QUBIT_TYPES();
  const qubits = QV.params.filter(r => QT.includes(r.type));
  const stored = Object.keys(PARAM_LABELS).filter(c => qubits.filter(r => P.num(r[c]) != null).length >= 5);
  const vars = [...stored.map(c => ({ id: c, label: paramHead(c), long: PARAM_LABELS[c][2], f: r => P.num(r[c]), computed: false })),
    ...Object.entries(P.DERIVED).map(([id, d]) => ({ id, label: d.label + (d.unit ? ` (${d.unit})` : ""), long: d.how, f: d.f, computed: true }))]
    .filter(v => qubits.filter(r => v.f(r) != null).length >= 5);
  const byId = Object.fromEntries(vars.map(v => [v.id, v]));
  const yearOf = r => +(QV.sourceMap[r.citekey]?.year || 0);
  const allYears = qubits.map(yearOf).filter(Boolean), yMin = Math.min(...allYears), yMax = Math.max(...allYears);
  const st = { x: byId[params.get("hx")] ? params.get("hx") : "f01_GHz", y: byId[params.get("hy")] ? params.get("hy") : "T1_us", by,
    yLo: yMin, yHi: yMax, paperLines: false };
  const box = h("div"), chartBox = h("div"), stats = h("div"), sel = {};
  const IDEAS = [["f01_GHz", "T1_us", "Does T1 fall with frequency?"], ["T1_us", "T2E_over_2T1", "Do longer-lived qubits dephase less?"],
    ["detuning", "T1_us", "Do qubits far from their readout live longer?"], ["f01_GHz", "tan_eff", "Is the loss tangent the same at every frequency?"],
    ["T1_us", "T2R_us", "How does Ramsey T2 follow T1?"], ["EJ_over_EC", "T2E_us", "Does EJ/EC matter for echo T2?"]].filter(([a, b]) => byId[a] && byId[b]);
  const draw = () => {
    setParams({ hx: st.x, hy: st.y });
    const X = byId[st.x], Y = byId[st.y];
    const rows = qubits.filter(r => { const y = yearOf(r); return !y || (y >= st.yLo && y <= st.yHi); })
      .map(r => ({ r, x: X.f(r), y: Y.f(r) })).filter(p => p.x != null && p.y != null && Number.isFinite(p.x) && Number.isFinite(p.y));
    if (rows.length < 3) { chartBox.replaceChildren(h("p.muted", {}, "Fewer than three qubits hold both values.")); stats.replaceChildren(); return; }
    const pos = v => rows.every(p => p[v] > 0), wide = v => pos(v) && Math.max(...rows.map(p => p[v])) / Math.min(...rows.map(p => p[v])) > 30;
    const lx = wide("x"), ly = wide("y");
    const pts = rows.map(p => ({ x: p.x, y: p.y, group: PH_COLOR_BY[st.by][1](p.r), sel: selKey(p.r.citekey, p.r.device_id),
      tip: paramTip(p.r, [st.x, st.y].filter(c => PARAM_LABELS[c])) + ((X.computed || Y.computed) ? `<br><span class="tip-model">${X.computed ? esc(X.label) + " = " + esc(phN(p.x, 3)) + " " : ""}${Y.computed ? esc(Y.label) + " = " + esc(phN(p.y, 3)) : ""} (computed)</span>` : "") }));
    const tx = lx ? Math.log10 : v => v, ty = ly ? Math.log10 : v => v;
    const ts = QVAnalyze.theilSen(rows.map(p => tx(p.x)), rows.map(p => ty(p.y)));
    const xs = rows.map(p => p.x), xa = Math.min(...xs), xb = Math.max(...xs);
    const line = ts ? [xa, xb].map(xv => { const yv = ts.intercept + ts.slope * tx(xv); return { x: xv, y: ly ? 10 ** yv : yv }; }) : [];
    // Each paper's own Theil-Sen line, over its own x range, for papers with at least three qubits here.
    const own = {};
    rows.forEach(p => (own[p.r.citekey] ||= []).push(p));
    const paperLayers = st.paperLines ? Object.entries(own).filter(([, v]) => v.length >= 3).map(([k, v], i) => {
      const t = QVAnalyze.theilSen(v.map(p => tx(p.x)), v.map(p => ty(p.y)));
      if (!t) return null;
      const a = Math.min(...v.map(p => p.x)), b = Math.max(...v.map(p => p.x));
      return { type: "line", label: i ? null : "each paper's own trend", color: "var(--text)", width: 1.3, opacity: 0.7,
        points: [a, b].map(xv => { const yv = t.intercept + t.slope * tx(xv); return { x: xv, y: ly ? 10 ** yv : yv }; }) };
    }).filter(Boolean) : [];
    if (paperLayers.length && !paperLayers[0].label) paperLayers[0].label = "each paper's own trend";
    chartBox.replaceChildren(plot({ layers: [...phDotLayers(pts), ...paperLayers, ...(ts ? [{ type: "line", label: "Theil-Sen trend, all papers pooled", color: "var(--accent)", width: 2, dash: "6 4", points: line }] : [])],
      xlabel: X.label + (X.computed ? " (computed)" : ""), ylabel: Y.label + (Y.computed ? " (computed)" : ""), logx: lx, logy: ly, height: 340 }));
    const pooled = QVAnalyze.spearman(rows.map(p => p.x), rows.map(p => p.y));
    const per = {};
    rows.forEach(p => (per[p.r.citekey] ||= []).push(p));
    const within = Object.values(per).filter(v => v.length >= 5).map(v => QVAnalyze.spearman(v.map(p => p.x), v.map(p => p.y))).filter(s => s && Number.isFinite(s.rho));
    const wMed = P.median(within.map(s => s.rho));
    const agree = within.length && Number.isFinite(pooled?.rho) ? within.filter(s => Math.sign(s.rho) === Math.sign(pooled.rho)).length : 0;
    stats.replaceChildren(phStats([[rows.length, `qubits from ${Object.keys(per).length} papers`],
      [pooled && Number.isFinite(pooled.rho) ? phN(pooled.rho, 2) : "n/a", `Spearman ρ, all pooled${pooled && Number.isFinite(pooled.p) ? ` (p = ${phN(pooled.p, 2)})` : ""}`],
      within.length ? [phN(wMed, 2), `median ρ inside the ${within.length} papers with 5 or more qubits`] : null,
      within.length ? [`${agree} of ${within.length}`, "papers whose own trend has the pooled sign"] : null]),
      within.length && Number.isFinite(pooled?.rho) && Math.sign(wMed) !== Math.sign(pooled.rho) && Math.abs(pooled.rho) > 0.2
        ? h("p.notice", {}, h("b", {}, "Pooled and within-paper trends disagree. "), "The pooled trend is likely made by differences between labs or eras (Simpson's paradox), not by the variable itself. Colour by paper to see it.")
        : phNote("A pooled trend mixes labs, materials and years. Trust it more when the papers' own trends point the same way. ρ is a rank correlation: 1 or −1 is a perfectly monotonic relation, 0 none."));
    Object.entries(sel).forEach(([k, s]) => { s.value = st[k]; });
  };
  const pick = k => (sel[k] = h("select", { onchange: e => { st[k] = e.target.value; draw(); } },
    h("optgroup", { label: "Stored values" }, vars.filter(v => !v.computed).map(v => h("option", { value: v.id, selected: v.id === st[k], title: v.long }, `${v.label}, ${v.long}`))),
    h("optgroup", { label: "Computed from stored values" }, vars.filter(v => v.computed).map(v => h("option", { value: v.id, selected: v.id === st[k], title: v.long }, `${v.label}: ${v.long}`)))));
  const loSl = phLinSlider("Papers from year", yMin, yMax, 1, st.yLo, v => String(v), v => { st.yLo = Math.min(v, st.yHi); if (v > st.yHi) loSl.set(st.yLo); draw(); });
  const hiSl = phLinSlider("to year", yMin, yMax, 1, st.yHi, v => String(v), v => { st.yHi = Math.max(v, st.yLo); if (v < st.yLo) hiSl.set(st.yHi); draw(); });
  draw();
  box.append(
    h("p", {}, "Pick any two quantities of the qubits in Coherence Vault, stored or computed from stored values, and look for a pattern. ",
      "The page reports the trend over all papers together and inside each paper, because a trend across labs can come from how each lab works rather than from the physics. ",
      (QV_TOUCH ? "Tap a dot for its paper, turn on each paper's own trend line, narrow the years, or use Zoom to look closer." : "Hover a dot to join it to the other qubits of its paper, turn on each paper's own trend line, narrow the years, or drag a box with Zoom on to look closer.")),
    h("div.chips", {}, h("span.muted", {}, "Ideas: "), IDEAS.map(([a, b, t]) => h("button.chip", { type: "button", onclick: () => { st.x = a; st.y = b; draw(); } }, t))),
    h("div.ph-controls.filters", {}, h("label.ph-pick", {}, h("span", {}, "x"), pick("x")), h("label.ph-pick", {}, h("span", {}, "y"), pick("y")),
      h("button.secondary", { type: "button", onclick: () => { [st.x, st.y] = [st.y, st.x]; draw(); } }, "Swap axes"),
      h("div.ph-pick", {}, h("span", {}, "Trend lines"), phSeg([[false, "Pooled only"], [true, "Also each paper"]], st.paperLines, v => { st.paperLines = v; draw(); }, "Trend lines")),
      loSl, hiSl,
      phColorPick(st.by, v => { st.by = v; draw(); })),
    chartBox, stats);
  return box;
}

// ------------------------------------------------------------------ page

route("physics", (main, _args, params) => {
  const by = PH_COLOR_BY[params.get("by")] ? params.get("by") : "metal";
  const section = (id, title, body) => h("section.ph-section", { id: `ph-${id}` }, h("h2", { id }, title), body);
  const parts = { loss: () => phLoss(by), dephasing: () => phDephasing(by), purcell: phPurcell, tls: phTLS, fluctuations: phFluct, progress: () => phProgress(by), hunt: () => phHunt(by, params) };
  main.append(
    h("h1", {}, "Physics of the data"),
    h("p.lede", {}, "What sets the coherence of a superconducting qubit, shown with the numbers in Coherence Vault. Each section explains one piece of physics, lets you drive its model, ",
      "asks you to predict what the data show, then reveals the data and the pattern in it. Model curves and derived numbers are computed in your browser and are never stored."),
    ...PH_SECTIONS.map(([id, t]) => {
      try { return section(id, t, parts[id]()); } catch (err) { console.error(err); return section(id, t, h("div.notice.error", {}, "This section failed to draw: ", String(err))); }
    }));
});
