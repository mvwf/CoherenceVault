// Coherence Vault website, two Learn pages built on the stored numbers.
//   #/timeline  How coherence records moved: one dot per paper, the record so far, and each paper that set a new record
//               (a milestone) with what that paper changed, in its record's own words. A predict-first question opens it.
//   #/quiz      Test yourself: a seeded set of questions drawn from stored values (Q from T1, pure dephasing, loss
//               tangent bounds, within-paper effects, materials across papers, when a record fell). Every answer links
//               to the paper and table it came from. The same ?seed= gives the same set, so a set can be shared.
// The arithmetic is in learn-engine.js (tests/learn.test.js). Every derived number is computed in the browser and is
// never stored.
"use strict";

// ------------------------------------------------------------------ data for both pages

const TL_RES = ["resonator_cpw", "resonator_lumped", "resonator_stripline"];
const TL_TRACKS = {
  t1_transmon: { label: "Transmon T1", q: ["T1"], types: () => ["transmon"], unit: "µs", scale: 1e6, what: "transmon T1" },
  t1_fluxonium: { label: "Fluxonium T1", q: ["T1"], types: () => ["fluxonium"], unit: "µs", scale: 1e6, what: "fluxonium T1" },
  t2: { label: "Qubit T2", q: ["T2E", "T2R", "T2", "T2CPMG"], types: () => QUBIT_TYPES(), unit: "µs", scale: 1e6, what: "qubit T2 (echo, Ramsey or CPMG)" },
  qi: { label: "Resonator Qi at one photon", q: ["Qi_SP"], types: () => TL_RES, unit: "", scale: 1, what: "single-photon resonator Qi" },
  cavity: { label: "3D cavity T1", q: ["T1"], types: () => ["cavity_3d"], unit: "µs", scale: 1e6, what: "3D cavity T1" },
};

// Every stored value of one track, as rows the engine reads: headline measurements and per-device table values.
// `peaks`: also count a "max_single" value, the single best measurement while T1 fluctuates. It is real but not typical,
// so the records leave it out unless the reader asks for it.
function tlRows(track, peaks = false) {
  const t = TL_TRACKS[track], types = new Set(t.types()), qs = new Set(t.q);
  const year = k => QV.sourceMap[k]?.year;
  const take = r => types.has(r.type) && qs.has(r.quantity) && r.value_si !== "" && (peaks || r.statistic !== "max_single");
  return [
    ...QV.meas.filter(take).map(r => ({ ...r, value: +r.value_si * t.scale, year: year(r.citekey), from: "headline" })),
    ...QV.points.filter(r => r.status === "current" && r.kind === "per_device" && take(r)).map(r => ({ ...r, value: +r.value_si * t.scale, year: year(r.citekey), from: "table" })),
  ];
}
const tlVal = (track, v) => (TL_TRACKS[track].unit ? `${phN(v, 3)} ${TL_TRACKS[track].unit}` : phSci(v));
const lnPaper = key => h("a", { href: `#/paper/${encodeURIComponent(key)}` }, sourceLabel(key));
// What a device is, from its record: type, base metal on substrate, junction method.
function tlDevice(r) {
  const d = phDev(r);
  const metal = r.base_metal || d.base_metal, sub = niceMaterial(r.substrate || d.substrate || "");
  return [words(r.type || d.type || ""), metal ? `${metal}${sub ? " on " + sub : ""}` : "", d.junction_method ? `${words(d.junction_method)} junction` : ""].filter(Boolean).join(", ");
}

// The milestones of one track, with the threshold question.
function tlModel(track, peaks = false) {
  const pts = QVLearn.bestPerPaper(tlRows(track, peaks));
  const ms = QVLearn.milestones(pts);
  const thr = QVLearn.niceThreshold(ms);
  const passed = thr ? QVLearn.firstPassing(ms, thr) : null;
  return { pts, ms, thr, passed, y0: pts.length ? pts[0].x : null, y1: pts.length ? pts[pts.length - 1].x : null };
}

// ------------------------------------------------------------------ #/timeline

function tlChart(track, by, m) {
  const t = TL_TRACKS[track], msKeys = new Set(m.ms.map(p => p.r.citekey));
  const tip = p => `<b>${esc(sourceLabel(p.r.citekey))}</b><br>best stored ${esc(t.what)} ${esc(tlVal(track, p.y))}` +
    ` (${esc(p.r.quantity)}, ${esc(p.r.statistic || "single")}, ${esc(p.r.data_location || "")})<br>${esc(tlDevice(p.r))}` +
    (msKeys.has(p.r.citekey) ? "<br><b>set a new record</b>" : "");
  const dots = m.pts.map(p => ({ x: p.x, y: p.y, group: PH_COLOR_BY[by][1](p.r), sel: selKey(p.r.citekey, p.r.device_id), tip: tip(p) }));
  const step = m.ms.flatMap((p, i) => [...(i ? [{ x: p.x, y: m.ms[i - 1].y }] : []), { x: p.x, y: p.y }]).concat(m.ms.length ? [{ x: m.y1, y: m.ms.at(-1).y }] : []);
  const ring = m.ms.map((p, i) => ({ x: p.x, y: p.y, sel: selKey(p.r.citekey, p.r.device_id), tip: `<b>Milestone ${i + 1}: ${esc(sourceLabel(p.r.citekey))}</b><br>${esc(tlVal(track, p.y))}` + (p.gain ? `, ${esc(phN(p.gain, 2))}× the record before` : ", the first stored value") }));
  return plot({ layers: [...phDotLayers(dots),
    { type: "line", label: "record so far", color: "var(--text)", width: 1.5, points: step },
    { type: "dots", label: "milestone (new record)", color: "var(--accent)", hollow: true, r: 7, points: ring }],
  xlabel: "publication year", ylabel: `best ${t.what} in the paper${t.unit ? ` (${t.unit})` : ""}`, logy: true, height: 360,
  xdomain: [m.y0 - 0.5, m.y1 + 0.5] });
}

function tlList(track, m) {
  if (!m.ms.length) return h("p.muted", {}, "No stored values yet.");
  return h("ol.tl-list", {}, m.ms.map((p, i) => {
    const s = QV.sourceMap[p.r.citekey] || {};
    return h("li.tl-item", {},
      h("div.tl-year", {}, String(p.x)),
      h("div.tl-body", {},
        h("p.tl-head", {}, h("b", {}, `${i + 1}. `), lnPaper(p.r.citekey), ": ", h("b", {}, tlVal(track, p.y)),
          p.gain ? h("span.muted", {}, ` (${phN(p.gain, 2)}× the record before)`) : h("span.muted", {}, " (the first stored value)")),
        s.key_variable ? h("p.tl-what", {}, h("span.muted", {}, "What the paper varies: "), s.key_variable) : "",
        h("p.small.muted", {}, [tlDevice(p.r), `${p.r.quantity}, ${p.r.statistic || "single"}, ${p.r.data_location || "location not stated"}`].filter(Boolean).join(" · "))));
  }));
}

route("timeline", (main, _args, params) => {
  const track = TL_TRACKS[params.get("track")] ? params.get("track") : "t1_transmon";
  const by = PH_COLOR_BY[params.get("by")] ? params.get("by") : "metal";
  const peaks = params.get("peaks") === "1";
  const t = TL_TRACKS[track], m = tlModel(track, peaks);
  const set = (k, v) => { const p = Object.fromEntries(new URLSearchParams(location.hash.split("?")[1] || "")); p[k] = v; go("timeline", p); };
  const controls = h("div.ph-controls.filters", {},
    h("div.ph-pick", {}, h("span", {}, "Record of"), phSeg(Object.entries(TL_TRACKS).map(([k, v]) => [k, v.label]), track, v => set("track", v), "Which record")),
    h("div.ph-pick", {}, h("span", {}, "Single best shots"), phSeg([["0", "Leave out"], ["1", "Include"]], peaks ? "1" : "0", v => set("peaks", v === "1" ? "1" : ""), "Single best shots")),
    phColorPick(by, v => set("by", v)));
  const body = h("div", {}, tlChart(track, by, m),
    phStats([m.ms.length ? [tlVal(track, m.ms.at(-1).y), `stored record (${sourceLabel(m.ms.at(-1).r.citekey)}, ${m.ms.at(-1).x})`] : null,
      m.ms.length > 1 ? [`${phN(m.ms.at(-1).y / m.ms[0].y, 2)}×`, `gain from ${m.ms[0].x} to ${m.ms.at(-1).x}`] : null,
      [m.ms.length, "papers that set a new record"], [m.pts.length, "papers with a value"]]),
    phNote(`One dot per paper: the largest ${t.what} it reports, from its headline values and its per-device tables. Stated bounds ("> x") are left out. `,
      peaks ? "Single best shots are included: the highest single measurement while the value fluctuated, which can sit well above the typical value. " : "Single best shots (the highest single measurement while the value fluctuated) are left out, because they sit above what the device typically does. Include them to see how far a lucky moment reaches. ",
      "Hover a dot for the value, the table it came from and the device. Coherence Vault is a curated collection, so a record here is the record among these papers, not necessarily the record in the field. ",
      track.startsWith("t1") ? h("span", {}, "To fit the doubling time and check whether the past predicted the future, see ", h("a", { href: "#/physics" }, "How fast coherence improves"), ".") : ""),
    h("h2", { id: "milestones" }, "Milestones"),
    h("p", {}, "Each paper that beat every earlier one, oldest first. The line under each says what that paper set out to change, from its record. Open a paper to see every device, value and process step."),
    tlList(track, m));
  main.append(
    h("h1", {}, "Timeline of coherence records"),
    h("p.lede", {}, "How far superconducting circuits have come, paper by paper. Pick a record, guess when it moved, then see which papers moved it and what they changed."),
    controls,
    m.thr && m.passed && m.y1 > m.y0 + 3
      ? (() => { const c = QVLearn.yearChoices(m.passed, m.y0, m.y1);
        return phPredict(`tl_${track}${peaks ? "_peaks" : ""}`, `When did the stored ${t.what} record first reach ${tlVal(track, m.thr)}?`, c.choices, c.answer,
          () => { const p = m.ms.find(x => x.y >= m.thr); return h("span", {}, `${lnPaper(p.r.citekey).textContent} reached ${tlVal(track, p.y)} in ${p.x}. `,
            m.ms[0].y < m.thr ? `The first stored value, in ${m.ms[0].x}, was ${tlVal(track, m.ms[0].y)}.` : ""); }, body, "timeline"); })()
      : body);
});

// ------------------------------------------------------------------ #/quiz

const QZ_PER = { q_t1: 2, tphi: 2, loss: 1, effect: 2, group: 1, record: 1 };
const qzAnswers = {};   // seed|index -> picked choice, for this visit

const qubitRows = () => QV.params.filter(r => QUBIT_TYPES().includes(r.type));
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const fromLine = (key, where) => h("p.small.muted.qz-from", {}, "From the stored values of ", lnPaper(key), where ? `, ${where}` : "", ".");

function qzPools() {
  const L = QVLearn, pools = {};
  // Q from T1: qubit rows with a stored T1 and f01.
  pools.q_t1 = qubitRows().filter(r => +r.T1_us > 0 && +r.f01_GHz > 0).map(r => R => {
    const q = L.qFromT1Question({ T1_us: +r.T1_us, f_GHz: +r.f01_GHz }, R);
    return q && { ...q, key: r.citekey, where: r.sources,
      prompt: `${cap(words(r.type))} ${r.label || r.device_id} in ${sourceLabelShort(r.citekey)} has f01 = ${phN(+r.f01_GHz, 4)} GHz and T1 = ${phN(+r.T1_us, 3)} µs. What is its quality factor Q?`,
      show: v => phSci(v),
      explain: () => `Q = 2π f T1 = 2π × ${phN(+r.f01_GHz, 4)}×10⁹ Hz × ${phN(+r.T1_us, 3)}×10⁻⁶ s = ${phSci(q.value)}. Q counts how many radians the qubit oscillates before its energy falls to 1/e. Leaving out the 2π gives ${phSci(q.value / (2 * Math.PI))}, the most common slip.` };
  });
  // Pure dephasing: qubit rows with T1 and an echo (or else Ramsey) T2 below 2 T1.
  pools.tphi = qubitRows().filter(r => +r.T1_us > 0 && (+r.T2E_us > 0 || +r.T2R_us > 0)).map(r => R => {
    // The answer is computed from T1 and T2 rounded as the prompt shows them (three significant figures).
    const echo = +r.T2E_us > 0, t2 = +(echo ? +r.T2E_us : +r.T2R_us).toPrecision(3), t1 = +(+r.T1_us).toPrecision(3), name = echo ? "T2E (echo)" : "T2* (Ramsey)";
    const q = L.tphiQuestion({ T1_us: t1, T2_us: t2 }, R);
    return q && { ...q, key: r.citekey, where: r.sources,
      prompt: `${cap(words(r.type))} ${r.label || r.device_id} in ${sourceLabelShort(r.citekey)} has T1 = ${phN(t1, 3)} µs and ${name} = ${phN(t2, 3)} µs. What is its pure-dephasing time Tφ?`,
      show: v => `${phN(v, 3)} µs`,
      explain: () => `1/T2 = 1/(2T1) + 1/Tφ, so 1/Tφ = 1/${phN(t2, 3)} − 1/${phN(2 * t1, 4)} µs⁻¹ and Tφ = ${phN(q.value, 3)} µs. ` +
        `T2 is ${Math.round(q.ratio * 100)} % of its 2T1 limit, so ${q.ratio > 0.8 ? "energy decay sets most of T2 and extra dephasing is small" : q.ratio > 0.4 ? "energy decay and pure dephasing both matter" : "pure dephasing (flux or charge noise, photons in the readout resonator) limits T2, not energy decay"}. ` +
        "A common slip is dropping the factor 2 on T1." };
  });
  // Loss tangent bound from a single-photon Qi.
  pools.loss = QV.params.filter(r => TL_RES.includes(r.type) && +r.Qi_SP_x > 0).map(r => R => {
    const Qi = +r.Qi_SP_x, q = L.lossQuestion({ Qi }, R);
    return q && { ...q, key: r.citekey, where: r.sources,
      prompt: `Resonator ${r.label || r.device_id} in ${sourceLabelShort(r.citekey)} has a single-photon internal Q of ${phSci(Qi)}. If all its loss were in dielectrics, what is the largest the filling-weighted loss tangent F·tanδ could be?`,
      show: v => phSci(v),
      explain: () => `Internal loss adds up as 1/Qi = Σ pᵢ tanδᵢ + other losses, so F·tanδ ≤ 1/Qi = ${phSci(q.value)}. At one photon the two-level systems are not saturated, which is why the single-photon Qi is the number used to bound them. No 2π enters, because Q and tanδ are both per radian.` };
  });
  // Within-paper effects with clear evidence (Analyze's own verdicts).
  const OUT = { T1: "T1", T2E: "T2E", T2R: "T2*", Qi_SP: "single-photon Qi", Q: "Q" };
  pools.effect = (typeof allEffects === "function" ? allEffects() : [])
    .filter(e => e.s.evidence === "clear" && OUT[e.quantity] && Math.abs(Math.log(e.c.ratio)) > Math.log(1.3)).map(e => R => {
      const a = levelText(e.variable, e.effect.baseline), b = levelText(e.variable, e.c.level);
      if (!a || !b || a === b) return null;
      const flip = R() < 0.5, choices = flip ? [b, a] : [a, b], answer = (e.c.ratio > 1) === flip ? 0 : 1;
      const varName = EFFECT_VARS[e.variable]?.[0] || words(e.variable);
      return { kind: "effect", key: e.key, where: e.where, choices, answer, show: v => v,
        prompt: `${sourceLabelShort(e.key)} compared devices that differ in ${varName.toLowerCase()}: ${a} against ${b}. Which gave the higher median ${OUT[e.quantity]}?`,
        explain: () => h("span", {}, `The median ${OUT[e.quantity]} with ${b} is ${sig(e.c.ratio)}× the median with ${a}. Analyze rates this comparison as clear evidence: `,
          e.effect.alsoVaries?.length ? "matched devices hold the other recorded differences fixed. " : "it is the only recorded difference between these devices. ",
          h("a", { href: `#/analyze?q=${encodeURIComponent(e.quantity)}&v=${encodeURIComponent(e.variable)}` }, "See it in Analyze"), ".") };
    });
  // Base metal across papers: each paper's best transmon T1, grouped by base metal.
  const best = QVLearn.bestPerPaper(tlRows("t1_transmon"));
  const byMetal = {};
  best.forEach(p => { const g = metalGroup(p.r.base_metal); if (g !== "not stated") (byMetal[g] ||= []).push(p.y); });
  const metals = Object.keys(byMetal).filter(g => byMetal[g].length >= 4);
  pools.group = metals.flatMap((a, i) => metals.slice(i + 1).map(b => R => {
    const q = QVLearn.groupQuestion({ label: a, values: byMetal[a] }, { label: b, values: byMetal[b] }, R);
    return q && { ...q, key: null, show: v => `${v} base film`,
      prompt: `Take each paper's best transmon T1. Which papers reach the higher median: those with a ${q.choices[0]} base film or those with a ${q.choices[1]} base film?`,
      explain: () => h("span", {}, `Median best T1: ${q.choices[0]} ${phN(q.medians[0], 3)} µs over ${q.n[0]} papers, ${q.choices[1]} ${phN(q.medians[1], 3)} µs over ${q.n[1]} papers. `,
        "Papers differ in more than the metal (year, design, substrate, shielding), so this is a pattern in the collection, not the effect of the metal alone. Inside one paper, ",
        h("a", { href: "#/analyze" }, "Analyze"), " can hold the rest fixed.") };
  }));
  // When a record fell.
  pools.record = Object.keys(TL_TRACKS).map(track => R => {
    const m = tlModel(track), t = TL_TRACKS[track];
    if (!m.thr || !m.passed || !(m.y1 > m.y0 + 3)) return null;
    const c = QVLearn.yearChoices(m.passed, m.y0, m.y1), p = m.ms.find(x => x.y >= m.thr);
    return { kind: "record", key: p.r.citekey, where: p.r.data_location, choices: c.choices, answer: c.answer, show: v => v,
      prompt: `When did the stored ${t.what} record first reach ${tlVal(track, m.thr)}?`,
      explain: () => h("span", {}, `${sourceLabelShort(p.r.citekey)} reached ${tlVal(track, p.y)} in ${p.x}. `, h("a", { href: `#/timeline?track=${track}` }, "See every milestone on the Timeline"), ".") };
  });
  return pools;
}

function qzCard(q, i, seed, onAnswer) {
  const id = `${seed}|${i}`, card = h("section.qz-card.panel", { id: `q${i + 1}` });
  const draw = () => {
    const picked = qzAnswers[id];
    const head = h("h3.qz-q", {}, h("span.qz-n", {}, `${i + 1}. `), q.prompt);
    const buttons = h("div.chips.qz-choices", { role: "group", "aria-label": `Answers to question ${i + 1}` }, q.choices.map((c, k) => h("button.chip", {
      type: "button", disabled: picked != null, "aria-pressed": String(picked === k),
      class: `chip${picked != null && k === q.answer ? " qz-right" : ""}${picked === k && k !== q.answer ? " qz-wrong" : ""}`,
      onclick: () => { qzAnswers[id] = k; window.QVUsage?.event("quiz", "answer", { qkind: q.kind, right: k === q.answer, value: i + 1, outcome: `${q.kind}:${k === q.answer ? "right" : "wrong"}` }); draw(); onAnswer(); } }, q.show(c))));
    if (picked == null) { card.replaceChildren(head, buttons); return; }
    const right = picked === q.answer;
    card.replaceChildren(head, buttons,
      h("p.ph-result", { role: "status" }, h(`b.${right ? "ph-right" : "ph-wrong"}`, {}, right ? "Right. " : "Not quite. "), q.explain()),
      q.key ? fromLine(q.key, q.where) : "");
  };
  draw();
  return card;
}

route("quiz", (main, _args, params) => {
  let seed = parseInt(params.get("seed"), 10);
  if (!(seed > 0)) { seed = 1 + Math.floor(Math.random() * 99999); setParams({ seed }); }
  const R = QVLearn.rng(seed);
  const qs = QVLearn.questionSet(qzPools(), QZ_PER, R);
  const score = h("p.qz-score", { role: "status", "aria-live": "polite" });
  const tally = () => {
    const done = qs.map((q, i) => qzAnswers[`${seed}|${i}`]).filter(v => v != null);
    const right = qs.filter((q, i) => qzAnswers[`${seed}|${i}`] === q.answer).length;
    score.replaceChildren(done.length ? h("b", {}, `${right} of ${done.length} right`) : "", done.length === qs.length ? "." : done.length ? ` so far, ${qs.length - done.length} to go.` : `${qs.length} questions.`,
      done.length === qs.length ? " Every answer above links to the paper it came from." : "");
  };
  tally();
  main.append(
    h("h1", {}, "Test yourself"),
    h("p.lede", {}, "Questions built from the numbers in Coherence Vault: real qubits and resonators, real comparisons from inside papers, and the records over time. ",
      "Pick an answer to see the working and the paper it came from. Numbers worked out here are computed in your browser and never stored."),
    h("div.qz-bar", {}, score,
      h("button.secondary", { type: "button", onclick: () => go("quiz", { seed: 1 + Math.floor(Math.random() * 99999) }) }, "New set"),
      h("span.small.muted", {}, `Set ${seed}. The link to this page gives everyone the same questions, so a class can share it.`)),
    ...qs.map((q, i) => qzCard(q, i, seed, tally)),
    qs.length ? "" : h("p.muted", {}, "Not enough stored values to build questions."));
});
