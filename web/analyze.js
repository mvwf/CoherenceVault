// Coherence Vault website, the Analyze page: three ways to read across the database.
//   Effects   what a recorded change did inside one paper (an etch, a clean, an enclosure, a film thickness),
//             with the confounding and matched-group checks of analyze-engine.js, and design variables as curves
//   Groups    one quantity across papers, grouped by a fabrication, design or packaging choice
//   Setups    the cryostat wiring of every setup: parts by stage, a catalogue of models, attenuation budgets, and
//             the wiring next to the coherence and thermal population of the devices it measured
// Every point is a stored value. Medians, quartiles, ratios and sums are computed here and labelled so.
"use strict";

const OUTCOMES = ["T1", "T2R", "T2E", "T2CPMG", "Q", "Qi_SP", "Qi_LP", "Qi_HP", "Q_TLS0", "Q_other", "tan_delta"];
// Recorded sub-device variables that a paper changes on purpose, with how they are grouped on the page.
const EFFECT_VARS = {
  base_metal_etch: ["Base-metal etch", "Fabrication"], surface_treatment: ["Surface treatment", "Fabrication"],
  piranha_clean: ["Piranha clean", "Fabrication"], substrate_etch: ["Substrate etch", "Fabrication"], thin_al_layer: ["Thin Al layer", "Fabrication"],
  film_thickness_nm: ["Base-film thickness", "Fabrication"], junction_area_um2: ["Junction area (µm²)", "Design"], geometry: ["Geometry", "Design"],
  purcell_filter: ["Purcell filter", "Packaging and shielding"], al_coated_enclosure: ["Al-coated enclosure", "Packaging and shielding"],
  mylar_shielding: ["Mylar shielding", "Packaging and shielding"], enclosure_lid_removed: ["Enclosure lid removed", "Packaging and shielding"],
  packaging: ["Packaging", "Packaging and shielding"], cooldown: ["Cooldown", "Measurement"],
};
const BOOL_VARS = ["piranha_clean", "substrate_etch", "thin_al_layer", "purcell_filter", "al_coated_enclosure", "mylar_shielding", "enclosure_lid_removed"];
const CONTINUOUS_VARS = { p_MS: "Metal-substrate participation p_MS", ej_ec: "EJ/EC", film_thickness_nm: "Base-film thickness (nm)", junction_area_um2: "Junction area (µm²)" };
// What each recorded variable means, in plain words (schema/vocab.yaml, sub_device_attributes, has the stored form).
const VAR_INFO = {
  base_metal_etch: "How the base film was etched to pattern the circuit: a wet etch, an optimized wet etch, a chlorine or fluorine dry etch, or reactive-ion etching.",
  surface_treatment: "Chemical treatment of the finished chip before it was cooled down: none (native oxide), a buffered-oxide etch (BOE), a longer BOE, or a triacid clean.",
  piranha_clean: "Whether the fabrication included piranha cleans (sulfuric acid and hydrogen peroxide), which strip organic residue.",
  substrate_etch: "Whether the bare substrate was etched before the base film was deposited (the sapphire etch of Place 2021, for example).",
  thin_al_layer: "Whether the aluminium of the Josephson junction was thinner than in the paper's standard process.",
  film_thickness_nm: "Thickness of the base film, in nm, as the paper states it for each device. The base film is the superconducting layer that the ground plane, " +
    "resonators and qubit capacitor pads are etched from (Al, Nb, Ta, TiN and so on, the device's base metal). It is not the thin aluminium of the Josephson junction. " +
    "A thicker film puts less of the electric field in its surfaces, but it also changes the film's grain structure and kinetic inductance.",
  junction_area_um2: "Area of the Josephson junction in µm², designed or estimated as the paper states.",
  geometry: "Layout of the device in the paper's words: pad shape and gap for a qubit, centre-line width and gap for a resonator.",
  purcell_filter: "Whether the qubit is read out through a Purcell filter, which stops it from decaying through the readout line.",
  al_coated_enclosure: "Whether the sample box was coated with aluminium, which superconducts and screens stray fields.",
  mylar_shielding: "Whether the package had extra (aluminized) Mylar shielding against infrared light.",
  enclosure_lid_removed: "Whether the lid of the sample box was off during the measurement (a packaging test of Place 2021).",
  packaging: "The package or sample holder, in the paper's words.",
  cooldown: "Which cooldown of the same chip a value comes from. A difference between cooldowns is run-to-run spread, not a design change.",
  p_MS: "Fraction of the electric-field energy of the mode stored in the thin interface between the metal and the substrate, as the paper computed it. " +
    "If loss sits in that interface, the quality factor falls as p_MS rises.",
  ej_ec: "Ratio of the Josephson energy to the charging energy of a transmon, EJ/EC, as the paper states it.",
};
const VAR_UNIT = { film_thickness_nm: "nm", junction_area_um2: "µm²" };
const levelText = (variable, v) => (BOOL_VARS.includes(variable) ? (v === "1" ? "yes" : v === "0" ? "no" : v)
  : VAR_UNIT[variable] && v !== "" && v != null ? `${v} ${VAR_UNIT[variable]}` : words(v));
// The material a base-film thickness refers to, from the devices of one table ("Al film", "Ta film").
const filmOf = (variable, pts) => {
  if (variable !== "film_thickness_nm") return "";
  const m = [...new Set(pts.map(p => p.fab_base_film_material || metalGroup(p.base_metal)).filter(x => x && x !== "not stated"))];
  return m.length ? `${m.join(" and ")} film` : "base film";
};
const EVIDENCE = {
  clear: ["clear", "The 95 % bootstrap interval of the ratio lies on one side of 1 and, when a rank test is possible, its p is below 0.05"],
  unresolved: ["unresolved", "The 95 % bootstrap interval of the ratio includes 1 (or the rank test's p is 0.05 or more), so these devices do not settle the direction"],
  few: ["too few", "A level has fewer than 3 values, too few for an interval"],
  confounded: ["confounded", "Every changed device also differs in another recorded way"],
};
// One-line explanations of the statistics, shown on hover or focus wherever the term appears.
const TERMS = {
  p: "If the change did nothing, the chance the ranks would split at least this unevenly. It is not the chance that the effect is real, and it says nothing about how big the effect is (the ratio does).",
  ci: "Resample these devices many times and recompute the ratio: 95 % of the recomputed ratios land in this range. It says how far the ratio could move with devices like these, not the chance that the true ratio is inside it, and it trusts the measured devices to be typical.",
  confounded: "Every device with this change also differs in another recorded way, so the ratio mixes the two changes and cannot be credited to either.",
  minp: "An exact rank test has only C(n1 + n2, n1) equally likely ways to split the ranks, so its two-sided p can never be smaller than 2 divided by that count. With 3 against 3 that floor is 0.10, whatever the values are.",
  multiplicity: "Each test alone is wrong 1 time in 20 when nothing is going on. Look at 40 comparisons and about 2 come out clear by chance. Holm and Benjamini-Hochberg raise the bar so the list as a whole keeps that error rate.",
  holm: "Holm: the smallest p must beat 0.05/m, the next 0.05/(m-1), and so on, which keeps the chance of even one false clear call at 5 %.",
  bh: "Benjamini-Hochberg: the i-th smallest p must beat 0.05·i/m, which keeps the expected share of false calls among the clear calls at 5 %. Less strict than Holm.",
};
const term = (text, key) => h("span", { title: TERMS[key], tabindex: 0, "aria-label": `${text}. ${TERMS[key]}`, style: "text-decoration:underline dotted;text-decoration-color:var(--muted);text-underline-offset:2px;cursor:help" }, text);
const qUnit = q => QVCompare.displayUnit(q);
const qVal = (q, si) => QVCompare.toDisplay(q, Number(si));
const withUnit = (q, v) => `${fmt(v, 3)}${qUnit(q) ? " " + qUnit(q) : ""}`;
// Append children, skipping the null and false of optional parts (Node.append would print them).
const put = (box, ...kids) => box.append(...kids.flat().filter(k => k != null && k !== false && k !== ""));
const STRATA_COLORS = [1, 2, 3, 4, 5, 6].map(i => `var(--series-${i})`);


// ------------------------------------------------------------------ a horizontal strip chart
// rows: [{label, sub, points: [{v, color, tip, label, hollow}], bounds: [{v, qualifier, color, tip, label, sel}], stats: {median, q1, q3},
// faded}]. One row per group, a box from the first to the third quartile, a tick at the median, every value a dot. A stated
// bound ("> 1 ms", "< 1e-6") is an arrow at the bound, or at the edge of the strip when it is off the scale, and is in no
// statistic. Long group names fit on the left.
function hStrip(rows, { xlabel = "", log = null, labelW = 240 } = {}) {
  const host = h("div.hstrip");
  const vals = rows.flatMap(r => r.points.map(p => p.v)).filter(v => Number.isFinite(v) && (log === false || v > 0));
  if (!vals.length) { host.append(h("p.muted", {}, "No values to show.")); return host; }
  if (log == null) log = Math.min(...vals) > 0 && Math.max(...vals) / Math.min(...vals) > 30;
  const W = 900, rowH = 30, top = 8, bottom = 42, H = top + rows.length * rowH + bottom;
  const t = log ? Math.log10 : v => v;
  let lo = Math.min(...vals.map(t)), hi = Math.max(...vals.map(t));
  if (hi === lo) { lo -= log ? 0.5 : Math.abs(lo) * 0.1 || 1; hi += log ? 0.5 : Math.abs(hi) * 0.1 || 1; }
  const pad = (hi - lo) * 0.04; lo -= pad; hi += pad;
  const X = v => labelW + (t(v) - lo) / (hi - lo) * (W - labelW - 16);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": xlabel, class: "hstrip-svg" });
  for (const v of axisTicks(lo, hi, log)) {
    svg.append(svgEl("line", { x1: X(v), x2: X(v), y1: top, y2: H - bottom, class: "grid" }));
    svg.append(svgEl("text", { x: X(v), y: H - bottom + 16, class: "tick", "text-anchor": "middle" }, tickText(v)));
  }
  svg.append(svgEl("text", { x: (W + labelW) / 2, y: H - 6, class: "label", "text-anchor": "middle" }, xlabel));
  const bind = attachTip(host);
  const items = [];
  rows.forEach((r, i) => {
    const y = top + i * rowH + rowH / 2;
    const g = svgEl("g", { opacity: r.faded ? 0.55 : 1 });
    if (i % 2 === 0) g.append(svgEl("rect", { x: 0, y: y - rowH / 2, width: W, height: rowH, class: "hstrip-band" }));
    const name = r.label.length > 34 ? r.label.slice(0, 33) + "…" : r.label;
    const lt = svgEl("text", { x: 4, y: y - 1, class: "hstrip-label" }, name);
    if (name !== r.label) lt.append(svgEl("title", {}, r.label));
    g.append(lt);
    // Clicking a group's name selects its devices (shift adds), the same as a box around the row.
    const rowKeys = [...new Set(r.points.flatMap(p => (p.sel ? [p.sel] : p.selMany || [])))];
    if (rowKeys.length) {
      lt.classList.add("hstrip-pick");
      lt.setAttribute("tabindex", "0");
      lt.setAttribute("role", "button");
      lt.setAttribute("aria-label", `Select the ${rowKeys.length} devices of ${r.label}`);
      const pick = e => (e.shiftKey ? QVSel.add(rowKeys) : QVSel.keys().length === rowKeys.length && rowKeys.every(QVSel.has) ? QVSel.clear() : QVSel.replace(rowKeys));
      lt.addEventListener("click", pick);
      lt.addEventListener("keydown", e => { if (e.key === "Enter") pick(e); });
    }
    if (r.sub) g.append(svgEl("text", { x: 4, y: y + 11, class: "hstrip-sub" }, r.sub));
    const s = r.stats;
    if (s && s.n >= 3 && Number.isFinite(s.q1)) g.append(svgEl("rect", { x: X(s.q1), y: y - 9, width: Math.max(1, X(s.q3) - X(s.q1)), height: 18, rx: 3, class: "hstrip-box" }));
    r.points.filter(p => Number.isFinite(p.v) && (!log || p.v > 0)).forEach((p, j) => {
      const c = svgEl("circle", { cx: X(p.v), cy: y + QVCompare.jitter(j, 7), r: 3.6, class: `hstrip-dot${p.hollow ? " hollow" : ""}`,
        style: p.hollow ? `stroke:${p.color};fill:var(--surface)` : `fill:${p.color}` });
      if (p.tip) bind(c, p.tip, p.label || "");
      if (p.sel) {
        linkPoint(c, p.sel);
        items.push({ x: X(p.v), y: Number(c.getAttribute("cy")), key: p.sel });
        // The same click as every other chart: the action menu (this listener runs before the tooltip's own).
        c.addEventListener("click", e => {
          e.stopImmediatePropagation(); e.preventDefault();
          if (e.shiftKey || e.metaKey || e.ctrlKey) QVSel.toggle([p.sel]); else pointMenu(e.clientX || e.clientY ? e : null, p.sel, c);
        }, true);
        c.addEventListener("keydown", e => { if (e.key === "Enter") { e.stopImmediatePropagation(); pointMenu(null, p.sel, c); } }, true);
      }
      else if (p.selMany) {
        items.push(...p.selMany.map(k => ({ x: X(p.v), y: Number(c.getAttribute("cy")), key: k })));
        c.dataset.selMany = [...new Set(p.selMany)].join(" ");   // a paper's dot lights up when any of its devices is selected
        c.addEventListener("click", e => { e.stopImmediatePropagation(); e.preventDefault(); QVSel.toggle([...new Set(p.selMany)]); }, true);
      }
      g.append(c);
    });
    // The median goes on top of the dots, so it stays visible in a dense group.
    if (s && s.n >= 2 && Number.isFinite(s.median)) g.append(svgEl("line", { x1: X(s.median), x2: X(s.median), y1: y - 12, y2: y + 12, class: "hstrip-median" }));
    // Bounds: an arrow in the lower part of the band pointing the way the true value lies, clamped to the strip.
    (r.bounds || []).filter(b => Number.isFinite(b.v) && (!log || b.v > 0)).forEach((b, j) => {
      const x = Math.max(labelW + 8, Math.min(W - 18, X(b.v))), yy = y + 11 + (j % 2) * 3, right = b.qualifier === ">";
      const d = right ? `M${x - 8},${yy - 3.5} h5 l5,3.5 l-5,3.5 h-5 z` : `M${x + 8},${yy - 3.5} h-5 l-5,3.5 l5,3.5 h5 z`;
      const a = svgEl("path", { d, class: "hstrip-dot", style: `fill:${b.color};opacity:.85` });
      if (b.tip) bind(a, b.tip, b.label || "");
      if (b.sel) { linkPoint(a, b.sel); items.push({ x, y: yy, key: b.sel }); a.addEventListener("click", e => { e.stopImmediatePropagation(); e.preventDefault(); if (e.shiftKey || e.metaKey || e.ctrlKey) QVSel.toggle([b.sel]); else pointMenu(e.clientX || e.clientY ? e : null, b.sel, a); }, true); }
      g.append(a);
    });
    svg.append(g);
  });
  host.prepend(svg);
  const nBounds = rows.reduce((n, r) => n + (r.bounds || []).length, 0);
  if (items.length || nBounds) {
    if (items.length) { enableBrush(svg, items, { x0: labelW - 8, x1: W, y0: top, y1: H - bottom }); QVSel.paint(host); }
    host.append(h("p.small.muted.select-hint", {}, items.length ? "Click a dot for its paper, Compare and Select. Drag a box or click a group's name to select many (shift adds). " : "",
      nBounds ? `Arrows are stated bounds (${nBounds} here, "> x" pointing right, "< x" left): they sit at the bound, or at the edge of the strip when it is off the scale, and are left out of the median and the box.` : ""));
  }
  return host;
}

// ------------------------------------------------------------------ data

// A bound ("> 1 ms", "< 1e-6") is not a measured value: it is shown where it is stored but kept out of every statistic.
const isBound = r => r.qualifier === ">" || r.qualifier === "<";
// The stated bounds of one stored table, drawn as arrows next to its measured values.
const tableBounds = (key, sid) => QV.points.filter(p => p.kind === "per_device" && p.status === "current" && p.citekey === key && p.series_id === sid && p.value_si !== "" && isBound(p));
const boundText = (q, b) => `${b.qualifier} ${withUnit(q, qVal(q, b.value_si))}`;

// Per-device points of the outcome quantities, grouped by stored table (series).
function seriesTables() {
  const by = {};
  QV.points.filter(p => p.kind === "per_device" && p.status === "current" && OUTCOMES.includes(p.quantity) && p.value_si !== "" && !isBound(p))
    .forEach(p => (by[`${p.citekey}|${p.series_id}`] ||= []).push(p));
  return Object.values(by);
}

// Every within-paper comparison: one per table, variable and changed level.
function allEffects() {
  if (QV._effects) return QV._effects;
  const out = [];
  for (const pts of seriesTables()) {
    const q = pts[0].quantity;
    const rows = pts.map(p => ({ v: qVal(q, p.value_si), attrs: p, p }));
    const varying = Object.keys(EFFECT_VARS).filter(k => new Set(pts.map(p => p[k])).size > 1);
    for (const variable of varying) {
      const e = QVAnalyze.effect(rows, variable, varying.filter(o => o !== variable));
      if (!e || e.levels.length > 6) continue;
      e.comparisons.forEach(c => out.push({ id: `${pts[0].citekey}|${pts[0].series_id}|${variable}|${c.level}`, key: pts[0].citekey, sid: pts[0].series_id,
        quantity: q, variable, effect: e, c, pts, rows, where: pts[0].data_location, verdict: QVAnalyze.verdict(q, c.ratio),
        s: QVAnalyze.strength(rows, e, c, { variable }), film: filmOf(variable, pts) }));
    }
  }
  QV._effects = out;
  return out;
}

// One bar per ratio on a log scale from 1/10 to 10, centred on 1, with its 95 % interval as a whisker.
function ratioBar(ratio, verdict, ci) {
  const w = 120, x = v => w / 2 + Math.max(-1, Math.min(1, Math.log10(v))) * (w / 2);
  const svg = svgEl("svg", { viewBox: `0 0 ${w} 14`, width: w, height: 14, class: `ratio-bar ${verdict}` });
  svg.append(svgEl("line", { x1: w / 2, x2: w / 2, y1: 0, y2: 14, class: "ratio-one" }));
  svg.append(svgEl("rect", { x: Math.min(x(ratio), w / 2), y: 3, width: Math.max(1.5, Math.abs(x(ratio) - w / 2)), height: 8, rx: 2, class: "ratio-fill" }));
  if (ci && Number.isFinite(ci.lo)) {
    svg.append(svgEl("line", { x1: x(ci.lo), x2: x(ci.hi), y1: 7, y2: 7, class: "ratio-ci" }));
    [ci.lo, ci.hi].forEach(v => svg.append(svgEl("line", { x1: x(v), x2: x(v), y1: 4, y2: 10, class: "ratio-ci" })));
  }
  return h("span.ratio", { title: ci ? `×${sig(ratio)}, 95 % interval ×${sig(ci.lo)} to ×${sig(ci.hi)}` : null }, svg, h("b", {}, `×${sig(ratio)}`));
}

// n significant figures (fmt keeps two more, for stored values).
const sig = (v, n = 3) => (Number.isFinite(v) ? String(+v.toPrecision(n)) : "");
const evidenceBadge = e => h(`span.badge.ev-${e.s.evidence}`, { title: e.s.evidence === "confounded" ? TERMS.confounded : EVIDENCE[e.s.evidence][1], tabindex: 0 }, EVIDENCE[e.s.evidence][0]);
const ciText = s => (s.ci ? `×${sig(s.ci.lo)} – ×${sig(s.ci.hi)}` : "");
const pText = p => (p == null || !Number.isFinite(p) ? "" : p < 0.001 ? "p < 0.001" : `p = ${sig(p, 2)}`);
// " (the smallest 3 vs 3 can give)" when the test's p sits at its floor, so a reader sees that n, not the data, set it.
const minPNote = s => (s.test && s.test.method === "exact" && s.minP != null && s.test.p <= s.minP * (1 + 1e-9) ? ` (the smallest ${s.nChanged} vs ${s.nBase} can give)` : "");
const ADJ = { holm: "Holm", bh: "Benjamini-Hochberg" };
const adjName = k => ADJ[k] || "";
// What one comparison changes, in words: "Al film: 150 nm → 300 nm".
const changeText = e => `${e.film ? e.film + ": " : ""}${levelText(e.variable, e.effect.baseline)} → ${levelText(e.variable, e.c.level)}`;

// Forest plot: one row per comparison, its ratio and 95 % interval on a log axis. Faded rows are confounded or rest
// on too few values. Clicking a row opens it.
function forest(list, onPick) {
  const host = h("div.forest");
  const rows = list.filter(e => Number.isFinite(e.c.ratio) && e.c.ratio > 0);
  if (!rows.length) return host;
  const W = 900, labelW = 330, rowH = 22, top = 6, bottom = 40, H = top + rows.length * rowH + bottom;
  const vals = rows.flatMap(e => [e.c.ratio, e.s.ci?.lo, e.s.ci?.hi]).filter(v => Number.isFinite(v) && v > 0);
  let lo = Math.log10(Math.min(0.5, ...vals)), hi = Math.log10(Math.max(2, ...vals));
  lo = Math.max(lo, -2); hi = Math.min(hi, 2);
  const pad = (hi - lo) * 0.04; lo -= pad; hi += pad;
  const X = v => labelW + (Math.max(lo, Math.min(hi, Math.log10(v))) - lo) / (hi - lo) * (W - labelW - 16);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Ratio of each comparison with its 95 % interval", class: "forest-svg" });
  for (const v of axisTicks(lo, hi, true)) {
    svg.append(svgEl("line", { x1: X(v), x2: X(v), y1: top, y2: H - bottom, class: "grid" }));
    svg.append(svgEl("text", { x: X(v), y: H - bottom + 16, class: "tick", "text-anchor": "middle" }, `×${tickText(v)}`));
  }
  svg.append(svgEl("line", { x1: X(1), x2: X(1), y1: top, y2: H - bottom, class: "forest-one" }));
  svg.append(svgEl("text", { x: (W + labelW) / 2, y: H - 6, class: "label", "text-anchor": "middle" }, "changed median ÷ baseline median, with its 95 % bootstrap interval"));
  const bind = attachTip(host);
  rows.forEach((e, i) => {
    const y = top + i * rowH + rowH / 2, faded = e.s.evidence === "confounded" || e.s.evidence === "few" || e.dropped;
    const g = svgEl("g", { class: `forest-row ev-${e.s.evidence}${faded ? " faded" : ""}${e.dropped ? " dropped" : ""}`, tabindex: 0, role: "button" });
    if (i % 2 === 0) g.append(svgEl("rect", { x: 0, y: y - rowH / 2, width: W, height: rowH, class: "hstrip-band" }));
    const name = `${sourceLabel(e.key)} · ${e.quantity} · ${levelText(e.variable, e.effect.baseline)} → ${levelText(e.variable, e.c.level)}`;
    g.append(svgEl("text", { x: 4, y: y + 4, class: "hstrip-label" }, name.length > 52 ? name.slice(0, 51) + "…" : name));
    if (e.s.ci) g.append(svgEl("line", { x1: X(e.s.ci.lo), x2: X(e.s.ci.hi), y1: y, y2: y, class: "forest-ci" }));
    g.append(svgEl("circle", { cx: X(e.c.ratio), cy: y, r: 4.5, class: `forest-dot ${e.verdict}` }));
    bind(g, `<b>${esc(sourceLabel(e.key))}</b> · ${esc(e.quantity)} (${esc(e.sid)})<br>${esc(EFFECT_VARS[e.variable][0])}: ${esc(changeText(e))}` +
      `<br>ratio ×${esc(sig(e.c.ratio))}${e.s.ci ? `, 95 % interval ${esc(ciText(e.s))}` : ""}${e.s.test ? `<br>Mann-Whitney ${esc(pText(e.s.test.p))}${esc(minPNote(e.s))}` : ""}` +
      `${e.padj != null ? `<br>adjusted for ${esc(adjName(e.adj))}: ${esc(pText(e.padj))}${e.dropped ? ", no longer clear" : ""}` : ""}` +
      `<br>${esc(EVIDENCE[e.s.evidence][0])}: ${esc(EVIDENCE[e.s.evidence][1].toLowerCase())}<br><span class="tip-muted">Click to open</span>`, name);
    g.addEventListener("click", () => onPick(e));
    g.addEventListener("keydown", ev => { if (ev.key === "Enter") onPick(e); });
    svg.append(g);
  });
  host.prepend(svg);
  return host;
}

function controlBadge(e) {
  const c = e.c;
  if (c.control === "only_change") return h("span.badge.ctl-only", { title: "No other recorded variable changes across these devices" }, "only this changes");
  if (c.control === "matched") return h("span.badge.ctl-matched", { title: `Devices that agree on ${e.effect.alsoVaries.map(v => EFFECT_VARS[v]?.[0] || v).join(", ")} compared with each other, ratios ${c.groupRatios.map(r => "×" + fmt(r, 2)).join(", ")}` }, `matched in ${c.matchedGroups} group${c.matchedGroups === 1 ? "" : "s"}`);
  return h("span.badge.ctl-confounded", { title: TERMS.confounded },
    `confounded with ${e.effect.alsoVaries.map(v => (EFFECT_VARS[v]?.[0] || v).toLowerCase()).join(", ")}`);
}

// ------------------------------------------------------------------ Effects tab

// The whole bootstrap behind one interval, not only its two ends: every resampled ratio as a histogram on a log axis
// with its running share (the staircase), the 95 % interval, and controls for the number of resamples and the seed so
// a reader sees how much the interval itself moves. With 3 devices a side the median of a resample is always one of
// those 3 values, so the ratio takes at most 9 values and the staircase has a few tall steps.
function bootstrapPanel(e, { open = false } = {}) {
  let reps = 2000, seed = 1, drawn = false;
  const body = h("div");
  const box = h("details", { open: open ? "" : null, style: "margin:4px 0 10px" },
    h("summary.small", {}, `Show the bootstrap behind this interval (${levelText(e.variable, e.c.level)} against ${levelText(e.variable, e.effect.baseline)})`), body);
  const draw = () => {
    drawn = true;
    const s = reps === 2000 && seed === 1 ? e.s : QVAnalyze.strength(e.rows, e.effect, e.c, { variable: e.variable, seed, reps });
    const ci = s.ci, xs = ci ? ci.samples.filter(v => v > 0) : [];
    body.replaceChildren();
    const chip = (label, pressed, onclick, title) => h("button.chip", { type: "button", "aria-pressed": pressed ? "true" : "false", title, onclick }, label);
    const seedBox = h("input", { type: "number", value: seed, min: 0, step: 1, style: "width:5.5em", "aria-label": "seed of the random generator",
      onchange: ev => { seed = Math.max(0, Math.floor(Number(ev.target.value) || 0)); draw(); } });
    body.append(h("div.compare-controls", {},
      h("span.small", {}, "resamples "), h("div.chips", {}, [200, 2000, 10000].map(n => chip(String(n), reps === n, () => { reps = n; draw(); },
        n === 2000 ? "What the page uses" : n === 200 ? "Few resamples: the interval wobbles from seed to seed" : "Many resamples: the interval settles, but no more than the devices allow"))),
      h("label.small", {}, "seed ", seedBox), chip("another seed", false, () => { seed += 1; draw(); }, "Draw the same number of resamples from a different starting point")));
    if (!xs.length) { body.append(h("p.small.muted", {}, "No interval: a level has no values to resample.")); return; }
    // The drawing. Each distinct ratio gets its own bar when there are few (the staircase), equal bins in log space otherwise.
    const W = 640, H = 170, left = 8, right = 8, top = 10, bottom = 34, PH = H - top - bottom;
    const distinct = [...new Set(xs)];
    const lxs = xs.map(Math.log10);
    let lo = Math.min(...lxs, Math.log10(e.c.ratio), 0), hi = Math.max(...lxs, Math.log10(e.c.ratio), 0);
    if (hi - lo < 0.1) { lo -= 0.05; hi += 0.05; }
    const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
    const X = v => left + (Math.log10(v) - lo) / (hi - lo) * (W - left - right);
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "hstrip-svg", role: "img", style: "max-width:640px",
      "aria-label": `Histogram of ${xs.length} bootstrap ratios, 95 % interval ×${sig(ci.lo)} to ×${sig(ci.hi)}` });
    for (const v of axisTicks(lo, hi, true)) {
      svg.append(svgEl("line", { x1: X(v), x2: X(v), y1: top, y2: top + PH, class: "grid" }));
      svg.append(svgEl("text", { x: X(v), y: top + PH + 14, class: "tick", "text-anchor": "middle" }, `×${tickText(v)}`));
    }
    let bars;
    if (distinct.length <= 30) {
      const counts = {}; xs.forEach(v => { counts[v] = (counts[v] || 0) + 1; });
      bars = distinct.sort((a, b) => a - b).map(v => ({ x0: X(v) - 3, x1: X(v) + 3, n: counts[v] }));
    } else {
      const nb = 40, step = (hi - lo) / nb, counts = new Array(nb).fill(0);
      lxs.forEach(l => { counts[Math.min(nb - 1, Math.floor((l - lo) / step))]++; });
      bars = counts.map((n, i) => ({ x0: left + i / nb * (W - left - right), x1: left + (i + 1) / nb * (W - left - right), n }));
    }
    const maxN = Math.max(...bars.map(b => b.n));
    bars.filter(b => b.n).forEach(b => svg.append(svgEl("rect", { x: b.x0, width: Math.max(1, b.x1 - b.x0 - 0.5), y: top + PH - b.n / maxN * PH, height: b.n / maxN * PH, class: "hstrip-box" })));
    // The running share of resamples at or below each ratio: a staircase, with one step per distinct value.
    let d = `M${X(xs[0])},${top + PH}`, k = 0;
    for (let i = 0; i < xs.length; i++) { if (i + 1 < xs.length && xs[i + 1] === xs[i]) continue; k = i + 1; d += ` H${X(xs[i])} V${top + PH - k / xs.length * PH}`; }
    d += ` H${W - right}`;
    svg.append(svgEl("path", { d, fill: "none", style: "stroke:var(--text);stroke-width:1.6", "aria-hidden": "true" }));
    [0.025, 0.975].forEach(q => svg.append(svgEl("line", { x1: left, x2: W - right, y1: top + PH - q * PH, y2: top + PH - q * PH, class: "grid", style: "stroke-dasharray:3 4" })));
    svg.append(svgEl("line", { x1: X(1), x2: X(1), y1: top, y2: top + PH, class: "forest-one" }));
    [ci.lo, ci.hi].forEach(v => svg.append(svgEl("line", { x1: X(v), x2: X(v), y1: top, y2: top + PH, class: "forest-ci", style: "stroke-dasharray:5 3" })));
    svg.append(svgEl("circle", { cx: X(e.c.ratio), cy: top + PH + 4, r: 4, class: `forest-dot ${e.verdict}` }));
    svg.append(svgEl("text", { x: left + (W - left - right) / 2, y: H - 4, class: "label", "text-anchor": "middle" }, "ratio of each resample, changed median ÷ baseline median"));
    const page = e.s.ci;
    const same = reps === 2000 && seed === 1;
    const n1 = s.nChanged, n2 = s.nBase;
    body.append(h("div.hstrip", {}, svg),
      h("p.small.muted", {}, `Bars: how many resamples gave each ratio. Line: the share of resamples at or below it, which climbs from 0 to 1. The dot is the ratio shown, ×${sig(e.c.ratio)}, ` +
        `the dashed uprights are the 2.5 % and 97.5 % points (the interval), and the dashed rules the 2.5 % and 97.5 % levels of the line.`),
      h("p.small", {}, h("b", {}, `${xs.length} resamples, seed ${seed}: `), `95 % interval ×${sig(ci.lo)} – ×${sig(ci.hi)}`,
        same ? " (what the page shows)." : ` (the page shows ×${sig(page.lo)} – ×${sig(page.hi)} from 2000 resamples with seed 1).`,
        ` ${distinct.length} distinct value${distinct.length === 1 ? "" : "s"} among them. `,
        distinct.length <= 30 ? h("span", {}, h("b", {}, "A staircase: "), `with ${n1} and ${n2} devices a side${e.c.control === "matched" ? " inside each matched group" : ""}, the median of a resample ` +
          `can only be one of a handful of values, so the ratio jumps between steps instead of spreading out. The interval's ends then sit on steps too, and adding resamples cannot make it finer. Only more devices can.`) : ""),
      s.test ? h("p.small", {}, h("b", {}, "Rank test: "), `Mann-Whitney ${pText(s.test.p)}`, s.test.method === "exact" ? ". " : " (normal approximation, because some values tie). ",
        term("Smallest p this n can give", "minp"), ` with an exact test: 2/C(${n1 + n2}, ${n1}) = 2/${QVAnalyze.choose(n1 + n2, n1).toLocaleString("en-US")} = ${fmt(s.minP, 3)}. `,
        s.minP >= 0.05 && s.test.method === "exact" ? h("span", {}, h("b", {}, `So ${n1} against ${n2} can never reach p < 0.05`), ", however far apart the values are, and this comparison cannot count as clear. More devices would change that, a bigger effect would not.")
          : s.minP >= 0.05 ? h("span", {}, h("b", {}, `So ${n1} against ${n2} values can hardly separate anything`), ": the approximation used here has no hard floor, but it rests on the same few devices. More devices would change that, a bigger effect would not.") : "") : null);
  };
  box.addEventListener("toggle", () => { if (box.open && !drawn) draw(); });
  if (open) draw();
  return box;
}

function effectDetail(e) {
  const { effect: ef, variable, quantity: q } = e;
  const strataKeys = ef.alsoVaries;
  const keyOf = p => strataKeys.map(o => `${EFFECT_VARS[o]?.[0] || o} ${levelText(o, p[o]) || "not stated"}`).join(", ");
  const strata = [...new Set(e.pts.filter(p => p[variable] !== "").map(keyOf))];
  const colorOf = p => (strata.length <= STRATA_COLORS.length ? STRATA_COLORS[strata.indexOf(keyOf(p))] : "var(--series-1)");
  const bounds = tableBounds(e.key, e.sid);
  const rows = ef.levels.map(l => {
    const pts = e.pts.filter(p => String(p[variable]) === l), bs = bounds.filter(b => String(b[variable]) === l);
    return { label: `${levelText(variable, l)}${l === ef.baseline ? " (baseline)" : ""}`, sub: `${pts.length} device${pts.length === 1 ? "" : "s"}${bs.length ? ` · ${bs.length} bound${bs.length === 1 ? "" : "s"} not used` : ""}`,
      stats: ef.byLevel[l], bounds: bs.map(b => ({ v: qVal(q, b.value_si), qualifier: b.qualifier, color: colorOf(b), label: b.label, sel: selKey(b.citekey, b.device_id),
        tip: `<b>${esc(sourceLabel(b.citekey))} · ${esc(b.device_id)}${b.label ? " · " + esc(b.label) : ""}</b><br>${esc(q)} ${esc(boundText(q, b))}: a stated bound, not a measured value, so it is left out of the median and the ratio<br><span class="tip-muted">${esc(b.data_location)}</span>` })),
      points: pts.map(p => ({ v: qVal(q, p.value_si), color: colorOf(p), label: p.label, sel: selKey(p.citekey, p.device_id),
        tip: `<b>${esc(sourceLabel(p.citekey))} · ${esc(p.device_id)}${p.label ? " · " + esc(p.label) : ""}</b><br>${esc(q)} = ${esc(withUnit(q, qVal(q, p.value_si)))}${p.statistic ? ` (${esc(words(p.statistic))})` : ""}` +
          `<table class="tip-table">${Object.keys(EFFECT_VARS).filter(k => p[k] !== "").map(k => `<tr${k === variable ? ' class="tip-hl"' : ""}><th>${esc(EFFECT_VARS[k][0])}</th><td>${esc(levelText(k, p[k]))}</td></tr>`).join("")}` +
          `${p.p_MS ? `<tr><th>p_MS</th><td>${esc(fmt(p.p_MS, 3))}</td></tr>` : ""}</table><span class="tip-muted">${esc(p.data_location)}</span><br><span class="tip-muted">Click for options</span>` })) };
  });
  const same = allEffects().filter(x => x.key === e.key && x.sid === e.sid && x.variable === variable);
  const label = {
    title: `${EFFECT_VARS[variable][0]} in ${sourceLabel(e.key)}: ${q} of table ${e.sid}`,
    definition: `**${EFFECT_VARS[variable][0]}** (\`${variable}\`): ${VAR_INFO[variable] || ""}`,
    control: e.c.control === "matched" ? `matched in ${e.c.matchedGroups} groups` : e.c.control === "only_change" ? "only this changes" : "confounded",
  };
  return h("article.panel.effect-detail", {},
    h("h3", {}, `${EFFECT_VARS[variable][0]}${e.film ? ` (${e.film})` : ""} in ${sourceLabel(e.key)}: ${q} of ${e.sid}`),
    h("p.small.muted", {}, `${e.where} · `, h("a", { href: `#/paper/${encodeURIComponent(e.key)}` }, "open the paper record")),
    VAR_INFO[variable] ? h("p.small.var-def", {}, h("b", {}, `${EFFECT_VARS[variable][0]}: `), VAR_INFO[variable]) : null,
    hStrip(rows, { xlabel: `${q}${qUnit(q) ? ` (${qUnit(q)})` : ""}` }),
    strata.length > 1 ? h("div.legend", {}, strata.slice(0, STRATA_COLORS.length).map((s, i) => h("span", {}, h("i", { style: `background:${STRATA_COLORS[i]}` }), s))) : null,
    h("div.effect-stats", {}, same.map(x => h("div.effect-line", {},
      h("span", {}, `${levelText(variable, x.c.level)} against ${levelText(variable, ef.baseline)}: `), ratioBar(x.c.ratio, x.verdict, x.s.ci),
      h("span.small", {}, x.s.ci ? [" ", term("95 % interval", "ci"), ` ${ciText(x.s)}`] : "",
        x.s.test ? [" · ", term("Mann-Whitney p", "p"), ` ${pText(x.s.test.p).replace(/^p /, "")}${minPNote(x.s)}`] : "",
        x.c.control === "matched" ? ` · median of ${x.c.matchedGroups} matched groups, ${x.s.agree} of ${x.c.matchedGroups} point the same way (pooled ×${sig(x.c.pooled)})` : "",
        ` · n = ${x.s.nBase} and ${x.s.nChanged} `), evidenceBadge(x)))),
    same.map(x => bootstrapPanel(x, { open: x.id === e.id })),
    h("p.small.muted", {}, strata.length > 1 ? "Colours are groups of devices that agree on every other recorded variable. Comparing within one colour holds those variables fixed. " : "",
      "Boxes span the middle half of each level, the tick is its median (computed here, not stored). Hover over or tap a dot for the device. ",
      bounds.length ? `${bounds.length} stated bound${bounds.length === 1 ? "" : "s"} (arrows) ${bounds.length === 1 ? "is" : "are"} drawn but used in no statistic. ` : "",
      "The interval comes from resampling the devices of each level 2000 times (for matched groups, the groups and then the devices inside them)."),
    QVPy.panel(`cvault_${e.key}_${e.sid}_${variable}`, QVPy.effectCells(e, label), { note: "A notebook that loads these devices from the site's CSV files and redoes this comparison, interval and test included." }));
}

function effectsTab(box, state, redraw) {
  const all = allEffects();
  const classes = [...new Set(Object.values(EFFECT_VARS).map(v => v[1]))];
  const qs = [...new Set(all.map(e => e.quantity))];
  const shownAll = all.filter(e => (!state.cls || EFFECT_VARS[e.variable][1] === state.cls) && (!state.q || e.quantity === state.q) && (!state.v || e.variable === state.v)
    && (state.conf || e.c.control !== "confounded"));
  // Many comparisons at once. The rank-test p values of every shown comparison are adjusted together (Holm or
  // Benjamini-Hochberg); a clear comparison whose adjusted p is 0.05 or more is greyed. Matched comparisons have no
  // rank test and are left as they are.
  const adj = ADJ[state.adj] ? state.adj : "";
  const padj = adj ? QVAnalyze.adjustP(shownAll.map(e => (e.s.test ? e.s.test.p : null)), adj) : null;
  const shown = shownAll.map((e, i) => ({ ...e, adj, padj: padj ? padj[i] : null, dropped: !!(padj && e.s.evidence === "clear" && !(padj[i] < 0.05)) }));
  const tested = shown.filter(e => e.s.test), clearN = shown.filter(e => e.s.evidence === "clear").length, survivors = shown.filter(e => e.s.evidence === "clear" && !e.dropped).length;
  const multiplicity = h("div.compare-controls", { style: "align-items:baseline" },
    h("p.small", { style: "margin:4px 0" }, h("b", {}, `${shown.length} comparison${shown.length === 1 ? "" : "s"} shown`), `, ${tested.length} with a rank test. `,
      tested.length ? h("span", {}, term("If none of these changes did anything", "multiplicity"), `, about ${tested.length}/20 ≈ ${(tested.length / 20).toFixed(1)} would still come out clear by chance. `) : "",
      adj ? h("span", {}, h("b", {}, `${survivors} of the ${clearN} clear comparison${clearN === 1 ? "" : "s"} survive ${ADJ[adj]} at 0.05`), `${clearN - survivors ? ", the rest are greyed" : ""}. `,
        shown.some(e => e.s.evidence === "clear" && !e.s.test) ? "Matched comparisons have no rank test and are left as they are." : "") : ""),
    tested.length ? h("div.chips", {}, [["", "No adjustment"], ["holm", "Holm"], ["bh", "Benjamini-Hochberg"]].map(([k, label]) =>
      h("button.chip", { type: "button", "aria-pressed": adj === k ? "true" : "false", title: k ? TERMS[k] : "Each comparison judged on its own at 0.05", onclick: () => { state.adj = k; redraw(); } }, label))) : null);
  // Per variable: how many papers, and in which direction the cleaner comparisons point.
  const byVar = {};
  all.filter(e => (!state.q || e.quantity === state.q)).forEach(e => (byVar[e.variable] ||= []).push(e));
  const varChips = h("div.effect-vars", {}, Object.entries(byVar).sort((a, b) => new Set(b[1].map(e => e.key)).size - new Set(a[1].map(e => e.key)).size).map(([v, es]) => {
    const clear = es.filter(e => e.s.evidence === "clear");
    const n = k => clear.filter(e => e.verdict === k).length;
    const un = es.filter(e => e.s.evidence === "unresolved").length, rest = es.length - clear.length - un;
    return h("button.effect-var", { type: "button", "aria-pressed": state.v === v ? "true" : "false", title: VAR_INFO[v] || "", onclick: () => { state.v = state.v === v ? "" : v; state.focus = ""; redraw(); } },
      h("b", {}, EFFECT_VARS[v][0]), h("small", {}, `${new Set(es.map(e => e.key)).size} paper${new Set(es.map(e => e.key)).size === 1 ? "" : "s"} · ${es.length} comparison${es.length === 1 ? "" : "s"}`),
      h("span.effect-tally", {}, h("span.better", { title: "clearly better: the 95 % interval lies above 1 (below 1 for a loss)" }, `▲ ${n("better")}`),
        h("span.worse", { title: "clearly worse: the 95 % interval lies on the other side of 1" }, `▼ ${n("worse")}`),
        h("span.flat", { title: "unresolved: the 95 % interval includes 1" }, `~ ${un}`),
        rest ? h("span.conf", { title: "confounded, or a level with fewer than 3 values: not counted" }, `? ${rest}`) : null));
  }));
  const focus = all.find(e => e.id === state.focus) || shown[0];
  const pickEffect = e => { state.focus = e.id; redraw(); document.querySelector(".effect-detail")?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const glossary = h("details.var-glossary", {}, h("summary", {}, "What each variable means"),
    h("dl", {}, Object.keys(EFFECT_VARS).flatMap(k => [h("dt", {}, EFFECT_VARS[k][0], h("small.muted", {}, ` ${k}`)), h("dd", {}, VAR_INFO[k] || "")])));
  const detail = focus ? effectDetail(focus) : null;
  put(box, 
    h("p", {}, "Many papers measure devices that differ in one recorded way: an etch, a clean, the thickness of the base film, an enclosure. Each row compares the median of a stored table at one level of that variable with its baseline, ",
      h("b", {}, "inside one paper"), ", so the lab, the design and the setup are the same. A comparison is ", h("i", {}, "confounded"), " when every changed device also differs in another recorded way. ",
      h("i", {}, "Matched"), " groups compare only devices that agree on everything else that is recorded. ",
      "Every ratio comes with a ", term("95 % bootstrap interval", "ci"), ", and it counts as ", h("i", {}, "clear"), " only when that interval lies on one side of 1 and the ",
      term("Mann-Whitney p", "p"), " (when the comparison has one) is below 0.05."),
    glossary,
    h("div.compare-controls", {},
      h("label", {}, "Quantity ", h("select", { onchange: e => { state.q = e.target.value; state.focus = ""; redraw(); } },
        h("option", { value: "" }, "every coherence quantity"), qs.map(q => h("option", { value: q, selected: q === state.q }, q)))),
      h("div.chips", {}, h("button.chip", { type: "button", "aria-pressed": state.cls ? "false" : "true", onclick: () => { state.cls = ""; redraw(); } }, "All"),
        classes.map(c => h("button.chip", { type: "button", "aria-pressed": state.cls === c ? "true" : "false", onclick: () => { state.cls = c; state.focus = ""; redraw(); } }, c))),
      h("label.chip.check", {}, h("input", { type: "checkbox", checked: state.conf, onchange: e => { state.conf = e.target.checked; redraw(); } }), " Show confounded")),
    varChips,
    h("p.small.muted", {}, "▲ clearly better, ▼ clearly worse (the 95 % interval lies on one side of 1), ~ unresolved (the interval includes 1), ? confounded or too few values. For a loss tangent lower is better. Click a variable to list only its comparisons."),
    state.v ? h("p.small.var-def", {}, h("b", {}, `${EFFECT_VARS[state.v][0]}: `), VAR_INFO[state.v] || "") : null,
    shown.length ? h("div", {}, h("h3.forest-title", {}, state.v ? `Every comparison of ${EFFECT_VARS[state.v][0].toLowerCase()}` : "Every comparison in this list"),
      multiplicity,
      forest(shown.slice(0, 40), pickEffect),
      shown.length > 40 ? h("p.small.muted", {}, `The first 40 of ${shown.length}. Choose a variable or quantity to narrow the list.`) : null) : null,
    detail || h("p.muted", {}, "No comparisons for this choice."),
    table(shown.map(e => ({ ...e, ratio: e.c.ratio, paper: sourceLabel(e.key), var: EFFECT_VARS[e.variable][0], ci: e.s.ci ? e.s.ci.lo : "",
      evidence: ["clear", "unresolved", "few", "confounded"].indexOf(e.s.evidence) })), [
      ["var", "Change", e => h("span", {}, h("b", {}, EFFECT_VARS[e.variable][0]), h("br"), h("small.muted.nowrap", {}, changeText(e)))],
      ["paper", "Paper", e => h("span", {}, h("a", { href: `#/paper/${encodeURIComponent(e.key)}`, onclick: ev => ev.stopPropagation() }, e.paper), h("br"), h("small.muted", {}, e.where))],
      ["quantity", "Measured", e => `${e.quantity} (${e.sid})`],
      ["base", "Baseline median", e => `${withUnit(e.quantity, e.effect.byLevel[e.effect.baseline].median)} (n = ${e.effect.byLevel[e.effect.baseline].n})`],
      ["changed", "Changed median", e => `${withUnit(e.quantity, e.effect.byLevel[e.c.level].median)} (n = ${e.effect.byLevel[e.c.level].n})`],
      ["ratio", "Effect", e => ratioBar(e.c.ratio, e.verdict, e.s.ci)],
      ["ci", term("95 % interval", "ci"), e => h("small", {}, ciText(e.s), e.s.test ? h("br") : null, e.s.test ? h("span.muted.nowrap", {}, term("Mann-Whitney", "p"), ` ${pText(e.s.test.p)}`) : null,
        e.s.test && minPNote(e.s) ? [h("br"), h("span.muted", {}, minPNote(e.s).trim())] : null,
        e.padj != null ? [h("br"), h("span.muted.nowrap", { title: TERMS[e.adj] }, `adjusted ${pText(e.padj)}`)] : null)],
      ["evidence", "Evidence", e => h("span", {}, evidenceBadge(e), e.dropped ? [h("br"), h("small.muted", {}, `not after ${ADJ[e.adj]}`)] : null)],
      ["control", "Control", e => controlBadge(e)]],
    { limit: 40, onRow: pickEffect }),
    h("p.small.muted", {}, `${shown.length} of ${all.length} comparisons from ${new Set(all.map(e => e.key)).size} papers. Click a row to see its devices. Medians, ratios, intervals and tests are computed here from the stored per-device values.`,
      " Stated bounds (\"> x\", \"< x\") are drawn as arrows in a comparison's strip but take part in no statistic."),
    state.v ? QVPy.panel(`cvault_every_${state.v}`, QVPy.everyEffectCells(state.v, EFFECT_VARS[state.v][0], VAR_INFO[state.v] || ""),
      { note: `A notebook that redoes every comparison of ${EFFECT_VARS[state.v][0].toLowerCase()} from the site's CSV files.` }) : null);

  // Design variables as curves: a quantity against p_MS, EJ/EC, film thickness or junction area, inside each paper.
  const cv = state.cv || "p_MS";
  const candidates = seriesTables().filter(pts => new Set(pts.map(p => p[cv]).filter(Boolean)).size >= 3);
  const qCount = {};
  candidates.forEach(t => { qCount[t[0].quantity] = (qCount[t[0].quantity] || 0) + 1; });
  const qsIn = Object.keys(qCount).sort((a, b) => qCount[b] - qCount[a]);
  const cq = qsIn.includes(state.cq) ? state.cq : qsIn.includes(state.q) ? state.q : qsIn[0];
  const tables = candidates.filter(t => t[0].quantity === cq);
  const logx = cv === "p_MS";
  // Per table: Spearman's rank correlation, and a Theil-Sen line of log10(value) against x (log10 x for p_MS).
  const fits = [];
  const layers = tables.flatMap((pts, i) => {
    const q = pts[0].quantity, color = STRATA_COLORS[i % STRATA_COLORS.length];
    const pp = pts.filter(p => p[cv] !== "").map(p => ({ x: Number(p[cv]), y: qVal(q, p.value_si),
      tip: `<b>${esc(sourceLabel(p.citekey))} · ${esc(p.label || p.device_id)}</b><br>${esc(CONTINUOUS_VARS[cv])} = ${esc(fmt(p[cv], 3))}<br>${esc(q)} = ${esc(withUnit(q, qVal(q, p.value_si)))}<br><span class="tip-muted">${esc(p.data_location)}</span>`,
      onclick: () => go(`paper/${p.citekey}`), sel: selKey(p.citekey, p.device_id) }));
    const ok = pp.filter(p => p.y > 0 && (logx ? p.x > 0 : Number.isFinite(p.x)));
    const tx = v => (logx ? Math.log10(v) : v);
    const sp = QVAnalyze.spearman(ok.map(p => p.x), ok.map(p => p.y));
    const ts = QVAnalyze.theilSen(ok.map(p => tx(p.x)), ok.map(p => Math.log10(p.y)));
    const out = [{ type: "dots", color, points: pp, label: `${sourceLabel(pts[0].citekey)} ${q} (${pts[0].series_id})` }];
    if (sp && ts) {
      const x0 = Math.min(...ok.map(p => tx(p.x))), x1 = Math.max(...ok.map(p => tx(p.x)));
      const line = Array.from({ length: 24 }, (_, k) => x0 + (x1 - x0) * k / 23).map(u => ({ x: logx ? 10 ** u : u, y: 10 ** (ts.intercept + ts.slope * u) }));
      out.push({ type: "line", color, points: line, width: 1.5, opacity: 0.8 });
      fits.push({ key: pts[0].citekey, sid: pts[0].series_id, color, n: sp.n, rho: sp.rho, p: sp.p, factor: 10 ** (ts.slope * (x1 - x0)),
        range: [Math.min(...ok.map(p => p.x)), Math.max(...ok.map(p => p.x))] });
    }
    return out;
  });
  put(box, h("h2", { id: "design-variable" }, "Against a design variable"),
    h("p", {}, "Inside one paper, a quantity against a design number the paper states for each device. Surface participation p_MS is the classic one: if loss sits in the metal-substrate interface, Q falls as p_MS rises."),
    h("div.compare-controls", {},
      h("div.chips", {}, Object.entries(CONTINUOUS_VARS).map(([k, label]) => h("button.chip", { type: "button", "aria-pressed": k === cv ? "true" : "false", onclick: () => { state.cv = k; redraw(); } }, label))),
      qsIn.length ? h("label", {}, "against ", h("select", { onchange: e => { state.cq = e.target.value; redraw(); } },
        qsIn.map(k => h("option", { value: k, selected: k === cq }, `${k} (${qCount[k]} table${qCount[k] === 1 ? "" : "s"})`)))) : null),
    VAR_INFO[cv] ? h("p.small.var-def", {}, h("b", {}, `${CONTINUOUS_VARS[cv]}: `), VAR_INFO[cv]) : null,
    layers.length ? plot({ layers, xlabel: CONTINUOUS_VARS[cv], ylabel: `${cq}${qUnit(cq) ? ` (${qUnit(cq)})` : ""}`,
      logx, logy: true, height: 340, aspect: 900 }) : h("p.muted", {}, "No table states this variable for three or more devices with a coherence value."),
    layers.length ? h("p.small.muted", {}, "One colour per stored table, with its Theil-Sen line (the median of the slopes between every pair of devices, which a few outliers cannot tip). ",
      "Hover over a point for the device, click it for its paper, Compare and Select.") : null,
    fits.length ? table(fits.map(f => ({ ...f, paper: sourceLabel(f.key) })), [
      ["paper", "Table", f => h("span", {}, h("i.swatch", { style: `background:${f.color}` }), " ", h("a", { href: `#/paper/${encodeURIComponent(f.key)}` }, f.paper), h("small.muted", {}, ` ${f.sid}`))],
      ["n", "Devices"],
      ["rho", "Spearman ρ", f => sig(f.rho, 2)],
      ["p", "p", f => (f.p < 0.001 ? "< 0.001" : sig(f.p, 2))],
      ["factor", `${cq} across the range`, f => `×${sig(f.factor, 2)} from ${fmt(f.range[0], 3)} to ${fmt(f.range[1], 3)}${VAR_UNIT[cv] ? " " + VAR_UNIT[cv] : ""}`]], { limit: 30 }) : null,
    fits.length ? h("p.small.muted", {}, "ρ near +1 or −1: the quantity rises or falls steadily with the variable. The p value is Spearman's (two-sided). ",
      "Devices of one paper often differ in more than this one number, so a trend here is a lead, not a cause.") : null,
    fits.length ? QVPy.panel(`cvault_${cq}_vs_${cv}`, QVPy.curveCells({ quantity: cq, variable: cv, label: CONTINUOUS_VARS[cv], logx, tables: fits.map(f => [f.key, f.sid]) }),
      { note: "A notebook that loads these tables from the site's CSV files and redoes the plot, the correlations and the lines." }) : null);
}

// ------------------------------------------------------------------ Groups tab

const yesNo = v => (v === "1" ? "yes" : v === "0" ? "no" : "");
const yearBin = y => { const n = Number(y); if (!n) return ""; const a = Math.floor((n - 1) / 5) * 5 + 1; return `${a}–${a + 4}`; };
const GROUP_BY = {
  metal: ["Base metal", d => [metalGroup(d.base_metal)]],
  substrate: ["Substrate", d => [substrateGroup(d.substrate)]],
  type: ["Qubit or resonator type", d => [words(d.type)]],
  architecture: ["Architecture", d => [d.architecture]],
  junction_stack: ["Junction stack", d => [d.junction_stack || d.fab_junction_stack]],
  fab_base_film_deposition: ["Film deposition", d => [words(d.fab_base_film_deposition)]],
  dep_temp: ["Film deposition temperature", d => [d.fab_base_film_deposition_temp_C === "room_temperature" ? "room temperature" : d.fab_base_film_deposition_temp_C ? "heated" : ""]],
  fab_patterning_lithography: ["Patterning lithography", d => [words(d.fab_patterning_lithography)]],
  fab_patterning_etch: ["Base-metal etch", d => [words(d.fab_patterning_etch)]],
  fab_substrate_preparation: ["Substrate preparation (each step)", d => QVAnalyze.tags(d.fab_substrate_preparation).map(words)],
  fab_post_treatment_steps: ["After patterning (each step)", d => QVAnalyze.tags(d.fab_post_treatment_steps).map(words)],
  fab_junction_method: ["Junction method", d => [words(String(d.fab_junction_method || d.junction_method || "").toLowerCase())]],
  fab_junction_lithography: ["Junction lithography", d => [words(d.fab_junction_lithography)]],
  fab_junction_deposition: ["Junction deposition", d => [words(d.fab_junction_deposition)]],
  qubit_capacitor_geometry: ["Capacitor geometry", d => [words(d.qubit_capacitor_geometry)]],
  qubit_junction_config: ["Junction configuration", d => [words(d.qubit_junction_config)]],
  qubit_tunability: ["Tunability", d => [words(d.qubit_tunability)]],
  enclosure: ["Enclosure material", d => [words(d.fab_packaging_enclosure_material)]],
  magnetic: ["Magnetic shield", d => [yesNo(d.fab_packaging_magnetic_shield)]],
  ir: ["Infrared shielding", d => [yesNo(d.fab_packaging_ir_shielding)]],
  year: ["Year (5-year bins)", d => [yearBin(QV.sourceMap[d.citekey]?.year)]],
};
// The table column behind each grouping, for the Python export (the page tidies some names, the column holds them as stored).
const GROUP_COLUMN = { fab_junction_method: "fab_junction_method", metal: "base_metal", substrate: "substrate", type: "type", architecture: "architecture", junction_stack: "junction_stack",
  fab_base_film_deposition: "fab_base_film_deposition", dep_temp: "fab_base_film_deposition_temp_C", fab_patterning_lithography: "fab_patterning_lithography",
  fab_patterning_etch: "fab_patterning_etch", fab_substrate_preparation: "fab_substrate_preparation", fab_post_treatment_steps: "fab_post_treatment_steps",
  fab_junction_lithography: "fab_junction_lithography", fab_junction_deposition: "fab_junction_deposition", qubit_capacitor_geometry: "qubit_capacitor_geometry",
  qubit_junction_config: "qubit_junction_config", qubit_tunability: "qubit_tunability", enclosure: "fab_packaging_enclosure_material",
  magnetic: "fab_packaging_magnetic_shield", ir: "fab_packaging_ir_shielding" };
const TYPICAL = ["median", "mean", "time_avg", "typical", "reported", "single"];
const BEST = ["best", "max_single", "max", "p90"];

function groupsTab(box, state, redraw) {
  const by = GROUP_BY[state.by] ? state.by : "metal";
  const src = state.src || "qubits";
  const devMap = {};
  QV.devices.forEach(d => { devMap[`${d.citekey}|${d.device_id}`] = d; });
  const quantities = src === "qubits" ? [...new Set(QV.points.filter(p => p.kind === "per_device" && OUTCOMES.includes(p.quantity)).map(p => p.quantity))]
    : [...new Set(QV.meas.filter(m => [...OUTCOMES, "T_eff", "P_excited", "x_qp"].includes(m.quantity)).map(m => m.quantity))];
  const q = quantities.includes(state.q) ? state.q : "T1";
  // Measured values go into the statistics. Stated bounds (bound = true) are drawn as arrows and used in none. A headline
  // bound ("Qi > 1e9", statistic "bound") belongs with the headline values, whichever headline statistic is chosen.
  const pick = bound => (src === "qubits"
    ? QV.points.filter(p => p.kind === "per_device" && p.status === "current" && p.quantity === q && p.value_si !== "" && isBound(p) === bound).map(p => ({ r: p, label: p.label }))
    : QV.meas.filter(m => m.quantity === q && m.value_si !== "" && isBound(m) === bound && ((src === "best" ? BEST : TYPICAL).includes(m.statistic) || (bound && m.statistic === "bound"))).map(m => ({ r: m, label: words(m.statistic) })))
    .map(({ r, label }) => {
      const d = devMap[`${r.citekey}|${r.device_id}`] || {};
      return { v: qVal(q, r.value_si), paper: r.citekey, dev: r.device_id, label, r, groups: GROUP_BY[by][1]({ ...d, citekey: r.citekey }).filter(Boolean) };
    }).filter(x => x.v > 0)
    // Qubit coherence compared with qubits: resonators and cavities report T1-like lifetimes on another scale.
    .filter(x => state.allTypes === "1" || !/^(T1|T2R|T2E|T2|T2CPMG|T2DD)$/.test(q) || QUBIT_TYPES().includes((devMap[`${x.paper}|${x.dev}`] || {}).type));
  const rows = pick(false), boundRows = pick(true);
  const boundsBy = Object.fromEntries(QVAnalyze.grouped(boundRows).map(g => [g.group, g.rows]));
  // Each paper counts once by default, so one paper with many qubits cannot set the order of the groups.
  if (state.weight !== "all") state.weight = "paper";
  let groups = QVAnalyze.grouped(rows, { perPaper: state.weight === "paper" });
  if (!state.showNS) groups = groups.filter(g => g.group !== "not stated");
  const lower = QVAnalyze.LOWER_IS_BETTER.includes(q);
  groups.sort((a, b) => (lower ? a.stats.median - b.stats.median : b.stats.median - a.stats.median));
  const stripRows = groups.map(g => ({
    label: g.group, sub: `${g.papers.length} paper${g.papers.length === 1 ? "" : "s"} · ${g.values.length} value${g.values.length === 1 ? "" : "s"}${(boundsBy[g.group] || []).length ? ` · ${boundsBy[g.group].length} bound${boundsBy[g.group].length === 1 ? "" : "s"} not used` : ""}`,
    faded: g.papers.length < 2, stats: g.stats,
    bounds: (boundsBy[g.group] || []).map(x => ({ v: x.v, qualifier: x.r.qualifier, color: "var(--series-1)", label: `${x.paper} ${x.label || ""}`, sel: selKey(x.paper, x.dev),
      tip: `<b>${esc(sourceLabel(x.paper))} · ${esc(x.dev)}${x.label ? " · " + esc(x.label) : ""}</b><br>${esc(q)} ${esc(boundText(q, x.r))}: a stated bound, not a measured value, so it is left out of the median and the box<br>${esc(GROUP_BY[by][0])}: ${esc(x.groups.join(", ") || "not stated")}<br><span class="tip-muted">${esc(x.r.data_location)}</span>` })),
    points: state.weight === "paper"
      ? g.values.map(x => ({ v: x.v, color: "var(--series-1)", label: x.paper, selMany: g.rows.filter(r => r.paper === x.paper).map(r => selKey(r.paper, r.dev)),
          tip: `<b>${esc(sourceLabel(x.paper))}</b><br>median of ${x.n} value${x.n === 1 ? "" : "s"} in this group: ${esc(withUnit(q, x.v))}<br><span class="tip-muted">computed here</span>` }))
      : g.values.map(x => ({ v: x.v, color: QV.tray.includes(QVCompare.pinId(x.paper, x.dev)) ? "var(--series-2)" : "var(--series-1)", label: `${x.paper} ${x.label}`, sel: selKey(x.paper, x.dev),
          tip: `<b>${esc(sourceLabel(x.paper))} · ${esc(x.dev)}${x.label ? " · " + esc(x.label) : ""}</b><br>${esc(q)} = ${esc(withUnit(q, x.v))}${x.r.statistic ? ` (${esc(words(x.r.statistic))})` : ""}` +
            `<br>${esc(GROUP_BY[by][0])}: ${esc(x.groups.join(", ") || "not stated")}<br><span class="tip-muted">${esc(x.r.data_location)}</span><br><span class="tip-muted">Click for options</span>` })),
  }));
  const opt = (name, entries, cur) => h("select", { onchange: e => { state[name] = e.target.value; redraw(); } }, entries.map(([k, label]) => h("option", { value: k, selected: k === cur }, label)));
  put(box, 
    h("p", {}, "One quantity across every paper, grouped by how the devices were made, designed or packaged. Groups are sorted by their median, best first. ",
      "A group from one paper (faded) is one lab's result, not a trend. Different labs also differ in many ways a single field does not capture, so read a gap between groups as a lead to follow up, not a cause."),
    h("div.compare-controls", {},
      h("label", {}, "Quantity ", opt("q", quantities.sort().map(k => [k, k]), q)),
      h("label", {}, "Group by ", opt("by", Object.entries(GROUP_BY).map(([k, v]) => [k, v[0]]), by)),
      h("label", {}, "Values ", opt("src", [["qubits", "every qubit in the tables"], ["typical", "headline median or mean"], ["best", "headline best"]], src)),
      src === "qubits" ? h("div.chips", {}, [["paper", "One per paper"], ["all", "Every value"]].map(([k, label]) =>
        h("button.chip", { type: "button", "aria-pressed": state.weight === k ? "true" : "false", title: k === "paper" ? "Each paper counts once, with the median of its values in the group (the default, so one prolific paper cannot set the order)" : "Every qubit counts once: papers with many qubits dominate", onclick: () => { state.weight = k; redraw(); } }, label))) : null,
      /^(T1|T2R|T2E|T2|T2CPMG|T2DD)$/.test(q) ? h("label.chip.check", { title: "Resonators and 3D cavities report lifetimes on another scale" }, h("input", { type: "checkbox", checked: state.allTypes === "1", onchange: e => { state.allTypes = e.target.checked ? "1" : ""; redraw(); } }), " Include resonators and cavities") : null,
      h("label.chip.check", {}, h("input", { type: "checkbox", checked: state.showNS, onchange: e => { state.showNS = e.target.checked; redraw(); } }), " Show “not stated”")),
    hStrip(stripRows, { xlabel: `${q}${qUnit(q) ? ` (${qUnit(q)})` : ""}` }),
    h("p.small.muted", {}, `${rows.length} values from ${new Set(rows.map(r => r.paper)).size} papers${boundRows.length ? `, and ${boundRows.length} stated bound${boundRows.length === 1 ? "" : "s"} drawn as arrows but used in no statistic` : ""}. `,
      GROUP_BY[by][0].includes("each step") ? "A device whose record lists several steps appears in each of their groups. " : "",
      "Boxes span the middle half of a group and the tick is its median (computed here). Pinned devices are in the second colour. Hover over or tap a dot for its source."),
    table(groups.map(g => ({ group: g.group, papers: g.papers.length, n: g.values.length, median: g.stats.median, q1: g.stats.q1, q3: g.stats.q3, min: g.stats.min, max: g.stats.max,
      best: (lower ? g.values.slice().sort((a, b) => a.v - b.v) : g.values.slice().sort((a, b) => b.v - a.v))[0]?.paper, list: g.papers })), [
      ["group", GROUP_BY[by][0]], ["papers", "Papers"], ["n", "Values"],
      ["median", h("span", {}, "Median", qUnit(q) ? h("span.unit", {}, ` (${qUnit(q)})`) : ""), g => fmt(g.median, 3)],
      ["q1", "Middle half", g => (g.n >= 3 ? `${fmt(g.q1, 3)} – ${fmt(g.q3, 3)}` : "")],
      ["min", "Range", g => `${fmt(g.min, 3)} – ${fmt(g.max, 3)}`],
      ["best", lower ? "Lowest from" : "Highest from", g => (g.best ? paperLink(g.best) : "")],
      ["list", "Papers in the group", g => h("small", {}, g.list.map(k => sourceLabel(k)).join(", "))]], { limit: 30 }),
    src === "qubits" && GROUP_COLUMN[by] ? QVPy.panel(`cvault_${q}_by_${GROUP_COLUMN[by]}`, QVPy.groupCells(q, GROUP_COLUMN[by], GROUP_BY[by][0].toLowerCase()),
      { note: `A notebook that groups every per-device ${q} by the column ${GROUP_COLUMN[by]} of the site's CSV files, with one median per paper.` }) : null);
}

// ------------------------------------------------------------------ Setups tab

function allSetups() {
  if (QV._setups) return QV._setups;
  QV._setups = QV.sources.flatMap(s => { const rec = QV.record(s.citekey) || {}; return (rec.setups || []).map(w => ({ key: s.citekey, w, rec })); });
  return QV._setups;
}
const INPUT_ROLES = ["input", "drive", "readout_input"];
const STAGE_COLORS = { room_temperature: "var(--series-other)", "50K": "var(--series-5)", "4K": "var(--series-2)", still: "var(--series-4)", cold_plate: "var(--series-3)", mxc: "var(--series-1)", sample: "var(--series-6)", not_stated: "var(--series-other)" };
// The devices a setup measured: its own list, or every device of the paper when the record does not narrow it.
const setupDevices = s => ((s.w.devices || []).length ? s.w.devices : (s.rec.devices || []).map(d => d.id));

function setupsTab(box, state, redraw) {
  const setups = allSetups();
  const stages = STAGE_ORDER;
  // 1. Which parts sit at which stage, counted over setups.
  const count = {}, where = {};
  setups.forEach(s => (s.w.lines || []).forEach(ln => (ln.parts || []).forEach(p => {
    const k = `${p.part}|${p.stage}`;
    (where[k] ||= new Set()).add(`${s.key}|${s.w.id}`);
    count[k] = where[k].size;
  })));
  const parts = Object.keys(PART_NAME).filter(pt => stages.some(st => count[`${pt}|${st}`]));
  const usedStages = stages.filter(st => parts.some(pt => count[`${pt}|${st}`]));
  const max = Math.max(1, ...Object.values(count));
  const cell = state.cell;
  const heat = h("div.table-wrap", {}, h("table.heat", {},
    h("thead", {}, h("tr", {}, h("th", {}, "Part"), usedStages.map(st => h("th", { scope: "col" }, STAGE_LABEL[st] || st)))),
    h("tbody", {}, parts.map(pt => h("tr", {}, h("th", { scope: "row", title: PART_INFO[pt] || "" }, PART_NAME[pt] || pt),
      usedStages.map(st => {
        const n = count[`${pt}|${st}`] || 0;
        return h("td", {}, n ? h("button.heat-cell", { type: "button", "aria-pressed": cell === `${pt}|${st}` ? "true" : "false", style: `--heat:${Math.round(12 + 70 * n / max)}%`,
          title: `${PART_NAME[pt] || pt} at ${STAGE_LABEL[st] || st}: ${n} setup${n === 1 ? "" : "s"}`, onclick: () => { state.cell = cell === `${pt}|${st}` ? "" : `${pt}|${st}`; redraw(); } }, n) : "");
      }))))));
  let cellList = null;
  if (cell) {
    const [pt, st] = cell.split("|");
    const rows = setups.flatMap(s => (s.w.lines || []).flatMap(ln => (ln.parts || []).filter(p => p.part === pt && p.stage === st)
      .map(p => ({ paper: s.key, setup: s.w.id, line: `${ln.label || ""} ${ROLE_LABEL[ln.role] || ln.role}`.trim(), model: p.model || "", values: partTitle(p), fridge: s.w.fridge || "" }))));
    cellList = h("div.panel", {}, h("h3", {}, `${PART_NAME[pt] || pt} at ${STAGE_LABEL[st] || st}`),
      table(rows, [["paper", "Paper", r => paperLink(r.paper)], ["setup", "Setup"], ["line", "Line"], ["model", "Model"], ["values", "As recorded", r => h("small", {}, r.values)], ["fridge", "Fridge"]], { limit: 30 }));
  }

  // 2. Component catalogue: every model or part number, with where it is used.
  const models = {};
  setups.forEach(s => (s.w.lines || []).forEach(ln => (ln.parts || []).filter(p => p.model).forEach(p => {
    const k = p.model.trim();
    const m = (models[k] ||= { model: k, parts: new Set(), stages: new Set(), setups: new Set(), papers: new Set() });
    m.parts.add(PART_NAME[p.part] || p.part); m.stages.add(STAGE_LABEL[p.stage] || p.stage); m.setups.add(`${s.key}|${s.w.id}`); m.papers.add(s.key);
  })));
  const fq = (state.find || "").toLowerCase();
  const catalogue = Object.values(models).map(m => ({ model: m.model, part: [...m.parts].join(", "), stage: [...m.stages].join(", "), n: m.setups.size, papers: [...m.papers] }))
    .filter(m => !fq || `${m.model} ${m.part} ${m.stage} ${m.papers.join(" ")}`.toLowerCase().includes(fq)).sort((a, b) => b.n - a.n || a.model.localeCompare(b.model));
  const findBox = h("input", { type: "search", value: state.find || "", placeholder: "Filter: a vendor, a part, a stage", "aria-label": "Filter the component catalogue",
    oninput: e => { state.find = e.target.value; clearTimeout(findBox._t); findBox._t = setTimeout(() => { redraw(); document.querySelector(".catalogue-find input")?.focus(); }, 250); } });

  // 3. Attenuation budget of each input line, by stage.
  const lines = setups.flatMap(s => (s.w.lines || []).filter(ln => INPUT_ROLES.includes(ln.role)).map(ln => ({ s, ln, by: QVAnalyze.attenuationByStage(ln.parts || [], STAGE_ORDER) })))
    .filter(x => x.by.length).map(x => ({ ...x, total: x.by.reduce((a, b) => a + b.dB, 0) })).sort((a, b) => b.total - a.total);
  const maxDb = Math.max(1, ...lines.map(x => Math.max(x.total, x.ln.stated_attenuation_dB || 0)));
  const budget = h("div.budget", {}, lines.map(x => h("div.budget-row", {},
    h("a.budget-label", { href: `#/paper/${encodeURIComponent(x.s.key)}`, title: `${x.s.key} ${x.s.w.id}` }, `${sourceLabel(x.s.key)} · ${x.s.w.id} · ${x.ln.label || ROLE_LABEL[x.ln.role]}`),
    h("div.budget-track", {}, x.by.map(b => h("span.budget-seg", { style: `width:${(100 * b.dB / maxDb).toFixed(2)}%;background:${STAGE_COLORS[b.stage]}`, title: `${STAGE_LABEL[b.stage] || b.stage}: ${fmt(b.dB)} dB` }, b.dB >= 8 ? fmt(b.dB) : "")),
      x.ln.stated_attenuation_dB != null ? h("span.budget-stated", { style: `left:${(100 * x.ln.stated_attenuation_dB / maxDb).toFixed(2)}%`, title: `Stated total ${fmt(x.ln.stated_attenuation_dB)} dB` }) : null),
    h("span.budget-n", {}, `${fmt(x.total)} dB`))));
  const stageLegend = h("div.legend", {}, STAGE_ORDER.filter(st => lines.some(x => x.by.some(b => b.stage === st))).map(st => h("span", {}, h("i", { style: `background:${STAGE_COLORS[st]}` }), STAGE_LABEL[st] || st)),
    h("span", {}, h("i.budget-stated-key"), "stated total"));

  // 4. The wiring next to the devices it measured.
  const OUT = { T_eff_mK: "Effective qubit temperature (mK)", P_excited_percent: "Residual excited population (%)", T2E_us: "T2 echo (µs)", T2R_us: "T2 Ramsey (µs)", T1_us: "T1 (µs)" };
  const outcome = OUT[state.y] ? state.y : "T2E_us";
  const xKind = state.x === "count" ? "count" : "att";
  const pts = [];
  setups.forEach(s => {
    const ins = (s.w.lines || []).filter(ln => INPUT_ROLES.includes(ln.role));
    if (!ins.length) return;
    const att = Math.max(...ins.map(ln => lineAttenuation(ln)));
    const nFilters = Math.max(...ins.map(ln => (ln.parts || []).filter(p => /filter/.test(p.part)).length));
    const x = xKind === "att" ? att : nFilters;
    if (xKind === "att" && !att) return;
    const devs = setupDevices(s);
    QV.params.filter(r => r.citekey === s.key && devs.includes(r.device_id) && r[outcome] !== "").forEach(r => pts.push({ key: s.key, x, y: Math.abs(Number(r[outcome])),
      tip: `<b>${esc(sourceLabel(s.key))} · ${esc(r.device_id)}${r.label ? " · " + esc(r.label) : ""}</b><br>${esc(OUT[outcome])} = ${esc(fmt(r[outcome], 4))}` +
        `<br>setup ${esc(s.w.id)}${s.w.fridge ? " · " + esc(s.w.fridge) : ""}<br>${xKind === "att" ? `Σ attenuators on the input line ${esc(fmt(att))} dB (computed)` : `${nFilters} filters on the input line`}` +
        `<br><span class="tip-muted">value from ${esc(r.sources)}</span>`, onclick: () => go(`paper/${s.key}`), sel: selKey(s.key, r.device_id) }));
  });

  // 5. The first amplifier of each output chain (parts are stored from the sample up).
  const first = {};
  setups.forEach(s => (s.w.lines || []).filter(ln => OUTPUT_ROLES.includes(ln.role)).forEach(ln => {
    const a = (ln.parts || []).find(p => AMPS.includes(p.part));
    const k = a ? (PART_NAME[a.part] || a.part) : "no amplifier recorded";
    first[k] = (first[k] || 0) + 1;
  }));

  put(box, 
    h("p", {}, `${setups.length} recorded setups from ${new Set(setups.map(s => s.key)).size} papers, read across: where each kind of part sits, which models labs use, how much attenuation each input line has, and the wiring next to the coherence of the devices it measured.`),
    h("h2", { id: "parts-by-stage" }, "Parts by stage"),
    h("p.small.muted", {}, "Number of setups with at least one such part at that stage. Click a number to list them with their models."),
    heat, cellList,
    h("h2", { id: "catalogue" }, "Component catalogue"),
    h("p.small.muted", {}, `${Object.keys(models).length} models or part numbers the papers name. A shared model is a starting point for a new setup, and the list shows who used it.`),
    h("div.catalogue-find", {}, findBox),
    table(catalogue, [["model", "Model or part number", m => h("b", {}, m.model)], ["part", "Part"], ["stage", "Stage"], ["n", "Setups"],
      ["papers", "Used in", m => h("span", {}, m.papers.flatMap((k, i) => [i ? ", " : "", paperLink(k)]))]], { limit: 25 }),
    h("h2", { id: "budget" }, "Attenuation budget of every input line"),
    h("p.small.muted", {}, "The listed attenuators of each drive, readout or combined input line, by stage (the sum is computed here, not stored). A mark shows the total when the paper states one. Hover over a segment for its stage."),
    stageLegend, budget,
    h("h2", { id: "wiring-outcome" }, "Wiring and the devices it measured"),
    h("p", {}, "Each dot is a qubit measured in a setup, at the setup's ", xKind === "att" ? "largest attenuator sum on an input line" : "largest number of filters on an input line",
      ". Thermal photons from a poorly attenuated line raise the effective qubit temperature and dephase the qubit, so these are the outcomes to look at. Many other things differ between labs, so read a trend as a lead."),
    h("div.compare-controls", {},
      h("div.chips", {}, [["att", "Σ attenuation"], ["count", "Filters"]].map(([k, label]) => h("button.chip", { type: "button", "aria-pressed": xKind === k ? "true" : "false", onclick: () => { state.x = k; redraw(); } }, label))),
      h("label", {}, "against ", h("select", { onchange: e => { state.y = e.target.value; redraw(); } }, Object.entries(OUT).map(([k, label]) => h("option", { value: k, selected: k === outcome }, label))))),
    pts.length >= 2 ? plot({ layers: [{ type: "dots", color: "var(--series-1)", points: pts }], xlabel: xKind === "att" ? "Σ attenuators on the input line (dB)" : "filters on the input line",
      ylabel: OUT[outcome], logy: outcome !== "P_excited_percent" && outcome !== "T_eff_mK", height: 320, aspect: 900, legend: false })
      : h("p.muted", {}, `Fewer than two qubits have both a recorded setup and a stored ${OUT[outcome].toLowerCase()}.`),
    h("p.small.muted", {}, `${pts.length} qubits from ${new Set(pts.map(p => p.key)).size} papers with a recorded setup. Click a dot for its paper, Compare and Select.`),
    h("h2", {}, "First amplifier of each output line"),
    h("p.small.muted", {}, "The amplifier closest to the sample sets the noise of the readout. Counted over recorded output lines."),
    barList(first, { unit: "" }));
}

// ------------------------------------------------------------------ the page

const ANALYZE_TABS = [["effects", "Within-paper effects"], ["groups", "By fabrication choice"], ["setups", "Setups and components"]];
route("analyze", (main, _args, params) => {
  const state = Object.fromEntries([...params.entries()]);
  state.tab = ANALYZE_TABS.some(([k]) => k === state.tab) ? state.tab : "effects";
  state.conf = state.conf === "1";
  state.showNS = state.showNS === "1";
  const body = h("div");
  const tabs = h("div.tabs", { role: "tablist" });
  const draw = () => {
    setParams({ ...state, conf: state.conf ? "1" : "", showNS: state.showNS ? "1" : "", tab: state.tab === "effects" ? "" : state.tab });
    tabs.replaceChildren(...ANALYZE_TABS.map(([k, label]) => h("button.tab", { type: "button", role: "tab", "aria-selected": state.tab === k ? "true" : "false",
      onclick: () => { state.tab = k; draw(); } }, label)));
    body.replaceChildren();
    try {
      body.append(HOWTO[state.tab]());
      ({ effects: effectsTab, groups: groupsTab, setups: setupsTab })[state.tab](body, state, draw);
    } catch (err) {
      console.error(err);
      body.append(h("div.notice.error", {}, String(err)));
    }
  };
  main.append(h("h1", {}, "Analyze"),
    h("p.lede", {}, "Read across the whole database: what a change in fabrication or packaging did inside one paper, how a quantity spreads across papers by how the devices were made, and how labs wire their fridges."),
    tabs, body);
  draw();
});
