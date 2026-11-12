// Coherence Vault website, drawn diagrams: the cryostat wiring of a setup, a sketch of a qubit design and a sketch of a
// junction style. Everything is drawn from the record's fields, nothing is copied from a paper. Sketches are not to
// scale, and a field the record does not have is drawn as a dashed placeholder, never guessed. Hovering, tapping or
// tabbing to a part of a diagram explains what it is, with the model or part number the paper gives.
"use strict";

const STAGE_ORDER = ["not_stated", "room_temperature", "50K", "4K", "still", "cold_plate", "mxc", "sample"];
const STAGE_LABEL = { room_temperature: "Room temp.", "50K": "50 K", "4K": "4 K", still: "Still", cold_plate: "Cold plate", mxc: "Mixing chamber", sample: "Sample shield", not_stated: "Stage not stated" };
// What each plate is, in general terms. Typical temperatures describe dilution refrigerators in general, they are
// not values from the paper (the paper's own base temperature is shown when the record has it).
const STAGE_INFO = {
  room_temperature: "Outside the fridge. Signal generators, room-temperature amplifiers and mixers sit here.",
  "50K": "First pulse-tube stage, typically 40 to 60 K. Mostly heat sinking of the coaxial lines.",
  "4K": "Second pulse-tube stage, typically 3 to 4 K. The HEMT amplifier usually sits here.",
  still: "Still plate, typically about 1 K.",
  cold_plate: "Cold plate, typically about 50 to 100 mK.",
  mxc: "Mixing chamber plate, the coldest stage (typically 10 to 20 mK).",
  sample: "Inside the sample shield, next to the chip.",
  not_stated: "The paper does not say which stage these parts are on.",
};
const OUTPUT_ROLES = ["output"];
const AMPS = ["hemt", "jpa", "twpa", "amplifier"];
const PART_SHORT = {
  attenuator: "ATT", lowpass_filter: "LPF", highpass_filter: "HPF", bandpass_filter: "BPF", ir_filter: "IR", dc_block: "DC block",
  bias_tee: "Bias tee", directional_coupler: "Coupler", isolator: "ISO", circulator: "CIRC", switch: "Switch",
  jpa: "JPA", twpa: "TWPA", hemt: "HEMT", amplifier: "AMP", other: "Other",
};
const PART_NAME = {
  attenuator: "Attenuator", lowpass_filter: "Low-pass filter", highpass_filter: "High-pass filter", bandpass_filter: "Band-pass filter",
  ir_filter: "Infrared (Eccosorb-type) filter", dc_block: "DC block", bias_tee: "Bias tee", directional_coupler: "Directional coupler",
  isolator: "Isolator", circulator: "Circulator", switch: "Microwave switch", jpa: "Josephson parametric amplifier (JPA)",
  twpa: "Traveling-wave parametric amplifier (TWPA)", hemt: "HEMT amplifier", amplifier: "Amplifier", other: "Other part",
};
// What a part does, in general terms (not a fact about the paper).
const PART_INFO = {
  attenuator: "Absorbs microwave power, and with it the thermal noise from warmer stages, so the line arrives near the stage temperature.",
  lowpass_filter: "Passes signals below its cutoff and blocks higher-frequency noise.",
  highpass_filter: "Blocks signals below its cutoff.",
  bandpass_filter: "Passes only a band of frequencies around the measurement tones.",
  ir_filter: "Lossy-dielectric filter that absorbs infrared and high-frequency radiation, which can break Cooper pairs.",
  dc_block: "Blocks DC and very low frequencies, which also breaks ground loops.",
  bias_tee: "Combines a DC bias with a microwave signal on one line.",
  directional_coupler: "Couples a fraction of the signal (given in dB) into the line while isolating the reverse direction.",
  isolator: "Passes signals in one direction only, so noise from the amplifiers cannot travel back to the sample.",
  circulator: "Routes signals between three ports in one rotation direction. Used to separate the input and the reflected output, or as an isolator.",
  switch: "Selects which of several samples or lines is connected.",
  jpa: "Near quantum-limited amplifier at the coldest stage, the first amplifier of the readout chain.",
  twpa: "Broadband near quantum-limited amplifier at the coldest stage, the first amplifier of the readout chain.",
  hemt: "Low-noise transistor amplifier, usually at 4 K. It sets the noise of the chain when no parametric amplifier precedes it.",
  amplifier: "Amplifier of the output chain.",
  other: "A part the vocabulary has no name for, see the details.",
};
const ROLE_LABEL = { input: "Input", drive: "Drive", readout_input: "Readout in", output: "Output", flux: "Flux", pump: "Pump", other: "Other" };
const ROLE_INFO = {
  input: "Carries both drive and readout tones down to the chip.",
  drive: "Carries the qubit drive pulses down to the chip.",
  readout_input: "Carries the readout tones down to the chip.",
  output: "Carries the readout signal from the chip up to the amplifiers.",
  flux: "Carries DC or fast flux bias for tunable qubits or couplers.",
  pump: "Carries the pump tone of a parametric amplifier.",
  other: "A line of another kind, see the details.",
};

function partText(p) {
  if (p.part === "attenuator") return `${fmt(p.dB)} dB`;
  const base = PART_SHORT[p.part] || p.part;
  if (p.cutoff_GHz != null) return `${base} ${fmt(p.cutoff_GHz)} GHz`;
  if (p.part === "directional_coupler" && p.dB != null) return `${base} ${fmt(p.dB)} dB`;
  return base;
}
function partTitle(p) {
  return [words(p.part) + (p.count > 1 ? ` ×${p.count}` : ""), p.dB != null ? `${fmt(p.dB)} dB` : "", p.cutoff_GHz != null ? `cutoff ${fmt(p.cutoff_GHz)} GHz` : "",
    p.gain_dB != null ? `gain ${fmt(p.gain_dB)} dB` : "", p.model || "", p.optional ? "only in some measurements" : "", p.details || ""].filter(Boolean).join(" · ");
}
// Tooltip text of a part: name, model or part number first, then the stated values, then what the part does.
function partTip(p, ln) {
  const rows = [
    `<b>${esc(PART_NAME[p.part] || words(p.part))}${p.count > 1 ? ` ×${p.count}` : ""}</b>`,
    p.model ? `<span class="tip-model">${esc(p.model)}</span>` : `<span class="tip-muted">Model not stated in the paper</span>`,
    [p.dB != null ? (p.part === "directional_coupler" ? `coupling ${esc(fmt(p.dB))} dB` : `${esc(fmt(p.dB))} dB`) : "",
      p.cutoff_GHz != null ? `cutoff ${esc(fmt(p.cutoff_GHz))} GHz` : "", p.gain_dB != null ? `gain ${esc(fmt(p.gain_dB))} dB` : ""].filter(Boolean).join(", "),
    `${esc(STAGE_LABEL[p.stage] || p.stage)} · ${esc(ln.label || ROLE_LABEL[ln.role] || ln.role)} line`,
    p.optional ? `<i>Used in only some measurements</i>` : "",
    p.details ? `<span class="tip-detail">${esc(p.details)}</span>` : "",
    `<span class="tip-muted">${esc(PART_INFO[p.part] || "")}</span>`];
  return rows.filter(Boolean).join("<br>");
}
const partLabel = p => `${PART_NAME[p.part] || words(p.part)}${p.model ? ", " + p.model : ""}${p.dB != null ? ", " + fmt(p.dB) + " dB" : ""} at ${STAGE_LABEL[p.stage] || p.stage}`;
// Sum of the stated attenuators of a line. Drawn on the diagram, never stored.
const lineAttenuation = ln => (ln.parts || []).filter(p => p.part === "attenuator" && !p.optional && p.dB != null)
  .reduce((a, p) => a + p.dB * (p.count || 1), 0);

// A tooltip shared by the elements of one diagram. Elements are reached by mouse, by touch (tap pins the tooltip,
// a second tap or a tap elsewhere releases it) and by keyboard (Tab focuses each element). Returns bind(el, html, label).
let tipSerial = 0;
function attachTip(host) {
  const tip = h("div.tooltip.diagram-tip", { hidden: true, role: "tooltip", id: `dtip${++tipSerial}` });
  host.append(tip);
  let pinned = null;
  const place = el => {
    const r = host.getBoundingClientRect(), e = el.getBoundingClientRect();
    const left = Math.max(0, Math.min(e.left - r.left + e.width / 2 - 150, r.width - 300));
    const above = e.top - r.top > 150;
    tip.classList.toggle("below", !above);
    tip.style.left = `${left}px`;
    tip.style.top = `${above ? e.top - r.top - 8 : e.bottom - r.top + 8}px`;
  };
  const show = (el, html) => {
    host.querySelectorAll(".hot.active").forEach(x => x.classList.remove("active"));
    el.classList.add("active");
    tip.innerHTML = html;
    tip.hidden = false;
    place(el);
    host.dispatchEvent(new CustomEvent("diagram-focus", { detail: el.dataset.key || null }));
  };
  const hide = () => {
    if (pinned) return;
    tip.hidden = true;
    host.querySelectorAll(".hot.active").forEach(x => x.classList.remove("active"));
    host.dispatchEvent(new CustomEvent("diagram-focus", { detail: null }));
  };
  document.addEventListener("click", e => { if (pinned && !host.contains(e.target)) { pinned = null; hide(); } });
  return (el, html, label) => {
    el.setAttribute("tabindex", "0");
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", label);
    el.setAttribute("aria-describedby", tip.id);
    el.classList.add("hot");
    el.addEventListener("mouseenter", () => { if (!pinned) show(el, html); });
    el.addEventListener("mouseleave", hide);
    el.addEventListener("focus", () => show(el, html));
    el.addEventListener("blur", () => { if (pinned === el) pinned = null; hide(); });
    el.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); pinned = pinned === el ? null : el; show(el, html); if (!pinned) hide(); });
    el.addEventListener("keydown", e => { if (e.key === "Escape") { pinned = null; el.blur(); } });
  };
}

// The cryostat diagram of one setup: plates as horizontal rules, one column per line, parts in signal order.
// With interactive (the default) every part, plate, line and the chip explains itself on hover, tap or focus.
// Returns a positioned box that holds the drawing and its tooltip. devices maps device id -> device, for the chip.
function cryostatDiagram(w, { interactive = true, devices = {}, scale = 1.3 } = {}) {
  const lines = w.lines || [];
  const used = new Set(lines.flatMap(l => (l.parts || []).map(p => p.stage)));
  const stages = STAGE_ORDER.filter(s => !["room_temperature", "not_stated"].includes(s) || used.has(s));
  const byLine = lines.map((ln, li) => {
    const g = {};
    (ln.parts || []).forEach((p, pi) => (g[p.stage] ||= []).push({ ...p, _key: `${li}-${pi}` }));
    // Output parts are listed from the sample up, so within a stage they are drawn bottom to top.
    if (OUTPUT_ROLES.includes(ln.role)) Object.values(g).forEach(a => a.reverse());
    return g;
  });
  const PH = 30, GAP = 9, COL = 136, LEFT = 124, TOP = 54;
  const rows = Object.fromEntries(stages.map(s => [s, Math.max(1, ...byLine.map(g => (g[s] || []).length))]));
  const bandH = s => 24 + rows[s] * (PH + GAP);
  const yOf = {};
  let y = TOP;
  stages.forEach(s => { yOf[s] = y; y += bandH(s); });
  const chipY = y + 6, H = chipY + 70, W = LEFT + COL * lines.length + 24;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "cryostat", role: "group",
    style: interactive ? `width:${Math.round(W * scale)}px` : null,
    "aria-label": `Cryostat wiring with ${lines.length} lines: ${lines.map(l => ROLE_LABEL[l.role] || l.role).join(", ")}` });
  const host = h("div.diagram-host", {}, svg);
  const bind = interactive ? attachTip(host) : () => {};
  const colX = i => LEFT + COL * i + COL / 2;

  // Sample shield as a rounded box around the sample band and the chip.
  if (stages.includes("sample"))
    svg.append(svgEl("rect", { x: LEFT - 10, y: yOf.sample + 4, width: COL * lines.length + 20, height: H - yOf.sample - 10, rx: 14, class: "cry-shield" }));
  stages.forEach(s => {
    const g = svgEl("g", { class: "cry-stage-g" });
    // A wide transparent band makes the plate easy to hover.
    g.append(svgEl("rect", { x: 0, y: yOf[s] - 4, width: LEFT - 10, height: bandH(s), class: "cry-hit" }));
    if (s !== "sample") g.append(svgEl("line", { x1: 8, x2: W - 8, y1: yOf[s], y2: yOf[s], class: s === "not_stated" ? "cry-plate unknown" : "cry-plate" }));
    g.append(svgEl("text", { x: 8, y: yOf[s] + 17, class: "cry-stage" }, STAGE_LABEL[s] || s));
    const base = s === "mxc" && w.base_temperature_mK != null ? `<br>Base temperature in this paper: <b>${esc(fmt(w.base_temperature_mK))} mK</b>` : "";
    const fridge = s === "mxc" && w.fridge ? `<br>Fridge: ${esc(w.fridge)}` : "";
    bind(g, `<b>${esc(STAGE_LABEL[s] || s)}</b><br><span class="tip-muted">${esc(STAGE_INFO[s] || "")}</span>${base}${fridge}`, `${STAGE_LABEL[s] || s} plate`);
    svg.append(g);
  });
  // The chip at the bottom, with every line ending on it.
  const chipW = Math.max(90, COL * (lines.length - 1) + 50);
  const chip = svgEl("g", { class: "cry-chip-g" });
  chip.append(svgEl("rect", { x: LEFT + COL * lines.length / 2 - chipW / 2, y: chipY + 10, width: chipW, height: 34, rx: 4, class: "cry-chip" }));
  chip.append(svgEl("text", { x: LEFT + COL * lines.length / 2, y: chipY + 32, class: "cry-chip-text", "text-anchor": "middle" }, `Device ${(w.devices || []).join(", ")}`));
  const devText = (w.devices || []).map(id => { const d = devices[id]; return d ? `${esc(id)}: ${esc(words(d.type))}${d.base_metal ? ", " + esc(d.base_metal) : ""}${d.substrate ? " on " + esc(d.substrate) : ""}` : esc(id); }).join("<br>");
  const shield = (w.shielding || []).length ? `<br>Shielding: ${esc(w.shielding.map(words).join(", "))}` : "";
  bind(chip, `<b>Sample</b><br>${devText}${shield}`, `Sample: devices ${(w.devices || []).join(", ")}`);
  svg.append(chip);

  lines.forEach((ln, i) => {
    const x = colX(i), out = OUTPUT_ROLES.includes(ln.role);
    svg.append(svgEl("line", { x1: x, x2: x, y1: 28, y2: chipY + 10, class: "cry-wire" }));
    // Arrow for the direction of the signal, and the line name.
    const head = svgEl("g", { class: "cry-head" });
    head.append(svgEl("rect", { x: x - COL / 2 + 6, y: 2, width: COL - 12, height: 40, class: "cry-hit" }));
    head.append(svgEl("path", { d: out ? `M${x - 6} 37 L${x} 26 L${x + 6} 37` : `M${x - 6} 30 L${x} 41 L${x + 6} 30`, class: "cry-arrow" }));
    head.append(svgEl("text", { x, y: 17, "text-anchor": "middle", class: "cry-line" }, `${ln.label || ROLE_LABEL[ln.role] || ln.role}${ln.count > 1 ? ` ×${ln.count}` : ""}`));
    const att = lineAttenuation(ln);
    bind(head, [`<b>${esc(ln.label || "")} ${esc(ROLE_LABEL[ln.role] || ln.role)} line${ln.count > 1 ? ` ×${ln.count}` : ""}</b>`,
      `<span class="tip-muted">${esc(ROLE_INFO[ln.role] || "")}</span>`,
      ln.stated_attenuation_dB != null ? `Total attenuation stated by the paper: <b>${esc(fmt(ln.stated_attenuation_dB))} dB</b>` : "",
      att ? `Sum of the listed attenuators: ${esc(fmt(att))} dB (drawn, not stored)` : "",
      `${(ln.parts || []).length} parts, signal ${out ? "from the chip up" : "from room temperature down"}`,
      ln.details ? `<span class="tip-detail">${esc(ln.details)}</span>` : ""].filter(Boolean).join("<br>"),
      `${ln.label || ""} ${ROLE_LABEL[ln.role] || ln.role} line`);
    svg.append(head);
    stages.forEach(s => {
      (byLine[i][s] || []).forEach((p, k) => {
        const py = yOf[s] + 15 + k * (PH + GAP), g = svgEl("g", { class: `cry-part ${p.optional ? "optional" : ""} part-${p.part}`, "data-key": p._key });
        if (!interactive) g.append(svgEl("title", {}, partTitle(p)));
        if (AMPS.includes(p.part)) {
          const d = out ? `M${x - 25} ${py + PH} L${x + 25} ${py + PH} L${x} ${py} Z` : `M${x - 25} ${py} L${x + 25} ${py} L${x} ${py + PH} Z`;
          g.append(svgEl("path", { d, class: "cry-amp" }));
          g.append(svgEl("text", { x: x + 29, y: py + PH / 2 + 4, class: "cry-text" }, partText(p)));
        } else if (["isolator", "circulator"].includes(p.part)) {
          g.append(svgEl("circle", { cx: x, cy: py + PH / 2, r: PH / 2 - 1, class: "cry-box" }));
          g.append(svgEl("path", { d: `M${x - 7} ${py + PH / 2 + 3} A7 7 0 1 1 ${x + 6} ${py + PH / 2 + 4}`, class: "cry-glyph" }));
          g.append(svgEl("path", { d: `M${x + 3} ${py + PH / 2 + 1} L${x + 6} ${py + PH / 2 + 5} L${x + 9} ${py + PH / 2 + 1}`, class: "cry-glyph" }));
          g.append(svgEl("text", { x: x + PH / 2 + 5, y: py + PH / 2 + 4, class: "cry-text" }, partText(p) + (p.count > 1 ? ` ×${p.count}` : "")));
        } else {
          const bw = 86;
          g.append(svgEl("rect", { x: x - bw / 2, y: py, width: bw, height: PH, rx: 4, class: p.part === "attenuator" ? "cry-box att" : "cry-box filt" }));
          g.append(svgEl("text", { x, y: py + PH / 2 + 4, "text-anchor": "middle", class: "cry-text in-box" }, partText(p) + (p.count > 1 ? ` ×${p.count}` : "")));
        }
        if (p.model) g.append(svgEl("circle", { cx: x + (AMPS.includes(p.part) ? -27 : ["isolator", "circulator"].includes(p.part) ? -PH / 2 - 4 : -47), cy: py + 3, r: 2.6, class: "cry-model-dot" }));
        bind(g, partTip(p, ln), partLabel(p));
        svg.append(g);
      });
    });
    const sum = ln.stated_attenuation_dB != null ? `${fmt(ln.stated_attenuation_dB)} dB stated` : att ? `Σ ${fmt(att)} dB` : "";
    if (sum) svg.append(svgEl("text", { x, y: H - 8, "text-anchor": "middle", class: "cry-sum" }, sum));
  });
  return host;
}

// One setup as a card: the diagram, then the facts and every part with its model.
function setupCard(key, w, s, cur, rec) {
  const facts = [["Fridge", w.fridge], ["Base temperature", w.base_temperature_mK != null ? `${fmt(w.base_temperature_mK)} mK` : ""],
    ["Shielding", (w.shielding || []).map(words).join(", ")], ["Devices", (w.devices || []).join(", ")]].filter(([, v]) => v);
  const devices = Object.fromEntries((rec?.devices || []).map(d => [d.id, d]));
  const diagram = cryostatDiagram(w, { devices });
  const list = h("details.parts", {}, h("summary", {}, "Every part, in signal order"),
    (w.lines || []).map((ln, li) => h("div", {}, h("h5", {}, `${ln.label || ""} ${ROLE_LABEL[ln.role] || ln.role}${ln.count > 1 ? ` ×${ln.count}` : ""}`),
      h("ol.small", {}, (ln.parts || []).map((p, pi) => h("li", { "data-key": `${li}-${pi}` }, `${STAGE_LABEL[p.stage] || p.stage}: ${partTitle(p)}`))),
      ln.details ? h("p.small.muted", {}, ln.details) : null)));
  // Hovering a part highlights its row in the list, and hovering a row highlights the part.
  diagram.addEventListener("diagram-focus", e => list.querySelectorAll("li").forEach(li => li.classList.toggle("hl", li.dataset.key === e.detail)));
  list.querySelectorAll("li").forEach(li => {
    li.addEventListener("mouseenter", () => diagram.querySelector(`.cry-part[data-key="${li.dataset.key}"]`)?.classList.add("hl"));
    li.addEventListener("mouseleave", () => diagram.querySelector(`.cry-part[data-key="${li.dataset.key}"]`)?.classList.remove("hl"));
  });
  const nModel = (w.lines || []).flatMap(l => l.parts || []).filter(p => p.model).length;
  return h("article.setup-card", {},
    h("header", {}, h("h3", {}, `${w.id} · ${(w.lines || []).map(l => l.label || ROLE_LABEL[l.role] || l.role).join(", ")}`),
      h("p.small.muted", {}, w.fridge || "Fridge not stated"), qublitzSetupLink(key, w)),
    h("p.small.muted.diagram-hint", {}, "Hover over, tap or tab to any part, plate or line to see what it is",
      nModel ? `. A small dot marks the ${nModel} part${nModel === 1 ? "" : "s"} whose model or part number the paper gives.` : "."),
    h("div.cryostat-wrap", {}, diagram),
    h("div.setup-facts", {},
      h("dl.fab-dl", {}, facts.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])),
      w.details ? h("p.small.fab-details", {}, w.details) : null,
      list,
      whereLine(s, w, cur),
      h("p.small.muted", {}, "Drawn from the record, not copied from the paper. Σ is the sum of the listed attenuators, a drawing aid that is not stored. \"Stated\" is the paper's own total. Dashed parts are used in only some measurements.")));
}

function setupSection(key, rec, s) {
  const cur = rec.curation || {};
  const setups = rec.setups || [];
  return [h("div.section-head", {}, h("h2", {}, "Measurement setup"),
    h("p.muted", {}, setups.length ? "The cryostat wiring as the paper draws or describes it, part by part."
      : "The cryostat wiring of this paper is not recorded yet. It is on the to-do list.")),
    setups.length ? h("div.setup-cards", {}, setups.map(w => setupCard(key, w, s, cur, rec))) : ""];
}

// ------------------------------------------------------------------ design sketches
// A qubit design drawn the way an optical micrograph of the chip looks: a metal film (colour from the recorded base
// metal) over the substrate (colour from the recorded substrate), with the capacitor islands sitting in pockets etched
// down to the substrate, coplanar-waveguide lines as a bright centre trace inside dark gaps, and an SEM-style zoom on
// the junction. Shapes follow the qubit block. Sizes are not to scale, except that stated pad dimensions set the pad
// proportions. A field the record does not have is drawn as a dashed placeholder.

const FILM_COLORS = [[/NbTiN/i, "#a69c84"], [/NbN/i, "#9b927e"], [/TiN/i, "#caa45c"], [/^Ta|tantalum/i, "#cdc9c0"], [/^Nb|niobium/i, "#bcc1cb"],
  [/^Re/i, "#c5c7c9"], [/^Al|aluminum|aluminium/i, "#e1e5e9"]];
const niceMaterial = v => /^si$/i.test(v || "") ? "Si" : v || "";   // the vocabulary stores silicon as "si"
const filmColor = m => (FILM_COLORS.find(([re]) => re.test(m || "")) || [null, "#d3d7dc"])[1];
const substrateColor = s => /sapph/i.test(s || "") ? "#1d2631" : /\bSi\b|silicon/i.test(s || "") ? "#3b3848" : "#2b3038";
let sketchSerial = 0;

// Shade a hex colour by a factor (above 1 is lighter).
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(k >= 1 ? v + (255 - v) * (k - 1) : v * k))));
  return `#${c.map(v => v.toString(16).padStart(2, "0")).join("")}`;
}

// Stored circuit parameters of one device (from the parameter sheet), as a short tooltip block.
function deviceParamText(key, id) {
  const rows = (QV.params || []).filter(r => r.citekey === key && r.device_id === id);
  if (!rows.length) return "";
  const show = [["f01_GHz", "f01", "GHz"], ["anharmonicity_MHz", "α", "MHz"], ["EJ_EC_x", "EJ/EC", ""], ["f_readout_GHz", "readout", "GHz"],
    ["kappa_MHz", "κ", "MHz"], ["chi_MHz", "χ", "MHz"], ["two_chi_MHz", "2χ", "MHz"], ["g_qr_MHz", "g", "MHz"], ["T1_us", "T1", "µs"]];
  const parts = show.map(([c, l, u]) => {
    const v = rows.map(r => r[c]).filter(x => x !== "" && x != null).map(Number);
    if (!v.length) return "";
    const lo = Math.min(...v), hi = Math.max(...v);
    return `${l} ${lo === hi ? fmt(lo) : `${fmt(lo)} to ${fmt(hi)}`}${u ? " " + u : ""}`;
  }).filter(Boolean);
  return parts.length ? `<br><span class="tip-model">Stored: ${esc(parts.join(", "))}</span>${rows.length > 1 ? `<br><span class="tip-muted">over ${rows.length} qubits</span>` : ""}` : "";
}

// SEM-style top view of a junction style, drawn into g around (cx, cy) at scale s. Layers are greys, the overlap
// (the junction itself) is the brightest.
function semJunction(g, method, cx, cy, s = 1) {
  const R = (x, y, w, hh, cls) => g.append(svgEl("rect", { x: cx + x * s, y: cy + y * s, width: w * s, height: hh * s, class: cls }));
  switch (method) {
    case "manhattan": case "bridge_free": case "double_angle": case "cross_type":
      R(-50, -5, 70, 10, "sem-l1"); R(-5, -40, 10, 80, "sem-l2"); R(-5, -5, 10, 10, "sem-ov"); break;
    case "dolan":
      R(-52, -5, 56, 10, "sem-l1"); R(-6, -5, 58, 10, "sem-l2"); R(-6, -5, 10, 10, "sem-ov");
      R(6, -14, 6, 28, "sem-bridge"); break;
    case "overlap":
      R(-52, -6, 66, 12, "sem-l1"); R(-8, -11, 60, 22, "sem-l2"); R(-8, -6, 22, 12, "sem-ov"); break;
    case "merged_element":
      R(-52, -22, 52, 44, "sem-l1"); R(-14, -22, 66, 44, "sem-l2"); R(-14, -22, 14, 44, "sem-ov"); break;
    case "trilayer":
      R(-50, 4, 100, 12, "sem-l1"); R(-30, -2, 60, 6, "sem-ov"); R(-30, -14, 60, 12, "sem-l2"); break;
    case "nanowire":
      R(-52, -3, 104, 6, "sem-l1"); R(-16, -16, 32, 32, "sem-l2 gate"); break;
    default:
      g.append(svgEl("rect", { x: cx - 30 * s, y: cy - 20 * s, width: 60 * s, height: 40 * s, rx: 6, class: "sem-unknown" }));
  }
}

function deviceSketch(d, { interactive = true, key = null } = {}) {
  const q = d.qubit || {}, f = d.fabrication || {};
  const W = 460, H = 300, cx = 196, cy = 172;
  const id = `sk${++sketchSerial}`;
  const nice = niceMaterial;
  const metalName = nice(f.base_film?.material || d.base_metal);
  const subName = nice(f.substrate?.material || d.substrate);
  const M = filmColor(metalName), S = substrateColor(subName), JJ = "#f1f3f5";
  const geom = q.capacitor_geometry, threeD = geom === "3d_antenna" || q.readout === "3d_cavity";
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "sketch micro", role: "group",
    "aria-label": `Sketch of ${d.id}: ${[geom, q.junction_config, q.superinductance, q.readout].filter(Boolean).map(words).join(", ") || "design not recorded"}, ${metalName || "metal not stated"} on ${subName || "substrate not stated"}` });
  const host = h("div.diagram-host.sketch-host", {}, svg);
  const bind = interactive ? attachTip(host) : () => {};
  const defs = svgEl("defs", {});
  defs.innerHTML = `
    <linearGradient id="${id}-m" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${W}" y2="${H}"><stop offset="0" stop-color="${shade(M, 1.18)}"/><stop offset=".55" stop-color="${M}"/><stop offset="1" stop-color="${shade(M, 0.82)}"/></linearGradient>
    <linearGradient id="${id}-s" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${W}" y2="${H}"><stop offset="0" stop-color="${shade(S, 1.12)}"/><stop offset="1" stop-color="${shade(S, 0.8)}"/></linearGradient>
    <radialGradient id="${id}-v" cx=".45" cy=".4" r=".75"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></radialGradient>
    <linearGradient id="${id}-cav" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${/cu|copper/i.test(f.packaging?.enclosure_material || "") ? "#7a5236" : "#6b7077"}"/><stop offset="1" stop-color="${/cu|copper/i.test(f.packaging?.enclosure_material || "") ? "#4a3122" : "#3f4348"}"/></linearGradient>
    <clipPath id="${id}-c"><rect x="0" y="0" width="${W}" height="${H}" rx="12"/></clipPath>
    <marker id="${id}-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="sk-arrowhead"/></marker>`;
  svg.append(defs);
  const root = svgEl("g", { "clip-path": `url(#${id}-c)` });
  svg.append(root);
  const metal = `url(#${id}-m)`, sub = `url(#${id}-s)`;
  const add = (parent, tag, attrs, text) => { const e = svgEl(tag, attrs, text); parent.append(e); return e; };
  const group = (tipHtml, label, cls = "") => { const g = svgEl("g", { class: `sk-el ${cls}` }); root.append(g); if (tipHtml) bind(g, tipHtml, label); return g; };
  // A coplanar-waveguide line: the gap (substrate) under a narrower centre trace (metal).
  const cpw = (g, dPath, w, gap) => {
    add(g, "path", { d: dPath, fill: "none", stroke: sub, "stroke-width": w + 2 * gap, "stroke-linejoin": "round" });
    add(g, "path", { d: dPath, fill: "none", stroke: metal, "stroke-width": w, "stroke-linejoin": "round" });
  };
  const filmTxt = `${esc(metalName || "film not stated")} on ${esc(subName || "substrate not stated")}`;
  const dims = [q.pad_length_um != null && q.pad_width_um != null ? `pads ${fmt(q.pad_length_um)} × ${fmt(q.pad_width_um)} µm` : "",
    q.pad_gap_um != null ? `gap ${fmt(q.pad_gap_um)} µm` : ""].filter(Boolean).join(", ");
  const params = key ? deviceParamText(key, d.id) : "";
  const capTip = `<b>Shunt capacitor${geom ? ": " + esc(words(geom)) : ""}</b><br>${filmTxt}${dims ? "<br>Stated " + esc(dims) : ""}${q.details ? `<br><span class="tip-detail">${esc(q.details)}</span>` : ""}${params}`;
  const jStack = f.junction?.stack || d.junction_stack, jMethod = f.junction?.method || "";
  const jTip = `<b>Josephson junction${q.junction_config ? ": " + esc(words(q.junction_config)) : ""}</b><br>${[jStack, jMethod && words(jMethod)].filter(Boolean).map(esc).join(", ") || "Stack and method not stated"}${f.junction?.details ? `<br><span class="tip-detail">${esc(f.junction.details)}</span>` : ""}`;

  // Background: the ground plane over the substrate, or for 3D designs a cavity with a substrate chip in it.
  if (threeD) {
    group(`<b>3D cavity</b><br>${esc(words(f.packaging?.enclosure_material || "enclosure material not stated"))}. The qubit chip sits inside and couples to the cavity mode through its antenna pads.`, "3D cavity");
    root.lastChild.append(svgEl("rect", { x: 0, y: 0, width: W, height: H, fill: `url(#${id}-cav)` }));
    const chip = group(`<b>Qubit chip</b><br>${esc(subName || "substrate not stated")} chip with the qubit pads, inside the cavity.`, "Qubit chip");
    add(chip, "rect", { x: 22, y: cy - 34, width: W - 44, height: 68, rx: 2, fill: sub, stroke: "rgba(255,255,255,.18)" });
  } else {
    const gnd = group(`<b>Ground plane</b><br>${filmTxt}. Dark areas are where the film is etched down to the substrate.`, "Ground plane");
    add(gnd, "rect", { x: 0, y: 0, width: W, height: H, fill: metal });
  }

  // Junction position and orientation, set by the capacitor shape.
  // couple: where the readout couples. drive: where a dedicated charge line must end so that it couples to the qubit's
  // dipole, facing one end of the dipole axis (pad to pad, or island to ground). dipole: the axis, for the marker.
  let jx = cx, jy = cy, jAxis = "h", couple = null, drive = null, dipole = null;
  const capG = group(capTip, `Capacitor ${geom ? words(geom) : "not recorded"}`);
  const pocket = (x, y, w, hh, rx = 4) => add(capG, "rect", { x, y, width: w, height: hh, rx, fill: sub });
  const island = (x, y, w, hh, rx = 3) => add(capG, "rect", { x, y, width: w, height: hh, rx, fill: metal, class: "sk-island" });
  switch (geom) {
    case "double_pad": case "merged_element": {
      let L = 104, P = 78, G = 22;
      if (q.pad_length_um && q.pad_width_um) {
        const k = Math.min(116 / q.pad_length_um, 104 / q.pad_width_um);
        L = q.pad_length_um * k; P = q.pad_width_um * k;
        if (q.pad_gap_um) G = Math.max(8, Math.min(60, q.pad_gap_um * k));
      }
      if (geom === "merged_element") G = 14;
      pocket(cx - G / 2 - L - 24, cy - P / 2 - 24, 2 * L + G + 48, P + 48, 6);
      island(cx - G / 2 - L, cy - P / 2, L, P); island(cx + G / 2, cy - P / 2, L, P);
      if (geom === "merged_element") { add(capG, "rect", { x: cx - G / 2, y: cy - P / 2, width: G, height: P, class: "sk-merged" }); jx = null; }
      couple = { x: cx + G / 2 + L + 12, y: cy };
      // The dipole runs pad to pad along x, so the drive faces the outer end of the other pad.
      drive = q.drive_side === "same_as_readout"   // the figure shows the drive at the readout pad: approach that pad from above
        ? { x: cx + G / 2 + L / 2, y: cy - P / 2 - 12, from: "top" }
        : { x: cx - G / 2 - L - 12, y: cy, from: "left" };
      dipole = { x1: cx - G / 2 - L / 2, y1: cy, x2: cx + G / 2 + L / 2, y2: cy, text: "dipole: pad to pad" };
      break;
    }
    case "xmon": {
      const A = 72, T = 18, gap = 10;
      const cross = `M${cx - T / 2} ${cy - A} h${T} v${A - T / 2} h${A - T / 2} v${T} h${-(A - T / 2)} v${A - T / 2} h${-T} v${-(A - T / 2)} h${-(A - T / 2)} v${-T} h${A - T / 2} z`;
      add(capG, "path", { d: cross, fill: sub, stroke: sub, "stroke-width": 2 * gap, "stroke-linejoin": "round" });
      add(capG, "path", { d: cross, fill: metal, class: "sk-island" });
      jx = cx; jy = cy + A + gap / 2 + 2; jAxis = "v";
      couple = { x: cx + A + gap + 10, y: cy };
      // Grounded: the dipole runs from the cross to the ground plane, so the drive faces the end of a free arm.
      drive = { x: cx - A - gap - 10, y: cy, from: "left" };
      dipole = { x1: cx, y1: cy - A / 2, x2: cx, y2: cy - A - gap, text: "dipole: island to ground" };
      break;
    }
    case "single_pad": {
      pocket(cx - 92, cy - 70, 184, 112, 6);
      island(cx - 72, cy - 54, 144, 66);
      jx = cx; jy = cy + 26; jAxis = "v";
      couple = { x: cx + 84, y: cy - 21 };
      drive = { x: cx - 84, y: cy - 21, from: "left" };
      dipole = { x1: cx, y1: cy - 21, x2: cx, y2: cy - 62, text: "dipole: island to ground" };
      break;
    }
    case "concentric": {
      add(capG, "circle", { cx, cy, r: 82, fill: sub });
      add(capG, "circle", { cx, cy, r: 64, fill: "none", stroke: metal, "stroke-width": 16, class: "sk-island" });
      add(capG, "circle", { cx, cy, r: 34, fill: metal, class: "sk-island" });
      jx = cx + 45; jy = cy;
      couple = { x: cx + 90, y: cy };
      drive = { x: cx - 90, y: cy, from: "left" };
      break;
    }
    case "interdigitated": {
      pocket(cx - 112, cy - 74, 224, 148, 6);
      island(cx - 96, cy - 60, 14, 120); island(cx + 82, cy - 60, 14, 120);
      for (let i = 0; i < 6; i++) {
        island(cx - 82, cy - 56 + i * 20, 150, 7, 2);
        island(cx - 68, cy - 46 + i * 20, 150, 7, 2);
      }
      jx = cx; jy = cy + 66; jAxis = "h";
      couple = { x: cx + 104, y: cy };
      drive = { x: cx - 104, y: cy, from: "left" };
      dipole = { x1: cx - 89, y1: cy + 70, x2: cx + 89, y2: cy + 70, text: "dipole: comb to comb" };
      break;
    }
    case "parallel_plate": {
      pocket(cx - 100, cy - 70, 200, 140, 6);
      island(cx - 76, cy - 50, 110, 80);
      add(capG, "rect", { x: cx - 40, y: cy - 26, width: 110, height: 80, rx: 3, fill: metal, "fill-opacity": 0.8, class: "sk-island top" });
      jx = cx + 80; jy = cy + 58; jAxis = "h";
      couple = { x: cx + 92, y: cy };
      drive = { x: cx - 92, y: cy, from: "left" };
      break;
    }
    case "3d_antenna": {
      island(48, cy - 9, 136, 18, 4); island(cx + 12, cy - 9, 136, 18, 4);
      jx = cx; jy = cy;
      break;
    }
    default: {
      add(capG, "rect", { x: cx - 100, y: cy - 60, width: 200, height: 120, rx: 6, fill: sub, "fill-opacity": 0.6 });
      add(capG, "rect", { x: cx - 100, y: cy - 60, width: 200, height: 120, rx: 6, class: "sk-dash" });
      add(capG, "text", { x: cx, y: cy - 38, "text-anchor": "middle", class: "sk-label" }, geom ? `capacitor: ${words(geom)}` : "capacitor not recorded");
      couple = { x: cx + 108, y: cy };
    }
  }

  // Superinductance of a fluxonium-type circuit: a chain below the pads.
  if (q.superinductance && threeD) {
    // On an antenna chip the superinductance closes the loop just below the junction.
    const sg = group(`<b>Superinductance: ${esc(words(q.superinductance))}</b>${q.n_array_junctions ? `<br>${esc(fmt(q.n_array_junctions))} junctions in the array` : ""}`, "Superinductance");
    const yA = cy + 24, x0 = cx - 40, x1 = cx + 40;
    add(sg, "path", { d: `M${x0} ${cy + 9} V${yA} H${x1} V${cy + 9}`, fill: "none", stroke: JJ, "stroke-width": 2 });
    for (let i = 0; i < 12; i++) {
      const x = x0 + 6 + i * (x1 - x0 - 12) / 11;
      if (q.superinductance === "junction_array") add(sg, "rect", { x: x - 2.5, y: yA - 3.5, width: 5, height: 7, fill: JJ, stroke: "rgba(0,0,0,.35)", "stroke-width": 0.5 });
      else add(sg, "path", { d: `M${x - 3} ${yA} q1.5 -5 3 0 q1.5 5 3 0`, fill: "none", stroke: JJ, "stroke-width": 1.2 });
    }
  }
  if (q.superinductance && !threeD) {
    const sg = group(`<b>Superinductance: ${esc(words(q.superinductance))}</b>${q.n_array_junctions ? `<br>${esc(fmt(q.n_array_junctions))} junctions in the array` : ""}`, "Superinductance");
    const yA = cy + 96, x0 = cx - 92, x1 = cx + 92;
    add(sg, "rect", { x: x0 - 14, y: cy + 30, width: x1 - x0 + 28, height: yA - cy - 12, rx: 4, fill: sub });
    add(sg, "path", { d: `M${x0} ${cy + 30} V${yA} H${x1} V${cy + 30}`, fill: "none", stroke: JJ, "stroke-width": 2.4 });
    const n = 16;
    for (let i = 0; i < n; i++) {
      const x = x0 + 10 + i * (x1 - x0 - 20) / (n - 1);
      if (q.superinductance === "junction_array") add(sg, "rect", { x: x - 3, y: yA - 4, width: 6, height: 8, fill: JJ, stroke: "rgba(0,0,0,.35)", "stroke-width": 0.6 });
      else add(sg, "path", { d: `M${x - 4} ${yA} q2 -6 4 0 q2 6 4 0`, fill: "none", stroke: JJ, "stroke-width": 1.4 });
    }
  }

  // Feedline, readout resonator and Purcell filter for planar readout.
  if (!threeD && q.readout === "planar_resonator") {
    const fl = group(`<b>Feedline</b><br>Coplanar-waveguide transmission line that carries the readout tones past the resonator.`, "Feedline");
    cpw(fl, `M0 34 H${W}`, 11, 6);
    if (q.purcell_filter) {
      const pf = group(`<b>Purcell filter</b><br>Filters the readout path so the qubit cannot decay into the feedline through its resonator. Drawn schematically.`, "Purcell filter");
      cpw(pf, `M236 68 H416`, 15, 6);
    }
    if (couple) {
      const rs = group(`<b>Readout resonator</b><br>Coplanar-waveguide resonator, coupled to the feedline at its top and to the qubit at its end. Length and number of meanders are drawn, not to scale.`, "Readout resonator");
      const top = q.purcell_filter ? 98 : 62, xa = 342, xb = 440, step = 19;
      let dPath = `M262 ${top} H${xb} V${top + step}`;
      let yy = top + step, left = true;
      while (yy + 2 * step < couple.y - 8) { dPath += ` H${left ? xa : xb} V${yy + step}`; yy += step; left = !left; }
      dPath += ` H${left ? xa : xb} V${couple.y} H${couple.x}`;
      cpw(rs, dPath, 5, 3.5);
      add(rs, "rect", { x: couple.x - 4, y: couple.y - 16, width: 7, height: 32, rx: 2, fill: metal, class: "sk-island" });
    }
  } else if (q.readout === "3d_cavity" || threeD) {
    // the cavity background stands for the readout
  } else if (!q.readout) {
    root.append(svgEl("text", { x: W - 14, y: 22, "text-anchor": "end", class: "sk-label" }, "readout not recorded"));
  }

  // Dedicated charge drive line, only when the record says there is one. It ends in an open stub facing one end of the
  // qubit's dipole axis: a charge drive couples through the difference between its capacitances to the two ends of
  // the dipole, so a line facing one pad drives the qubit, while one centred between two floating pads would couple to
  // both equally and not drive it. Drawn opposite the readout coupling, as in most layouts.
  if (dipole) {
    const dg = group(`<b>Dipole</b><br>The qubit's charge dipole runs ${esc(dipole.text.replace("dipole: ", ""))}. A charge drive or readout coupler excites the qubit only by coupling more strongly to one end of it than to the other.`, "Dipole");
    add(dg, "line", { x1: dipole.x1, y1: dipole.y1, x2: dipole.x2, y2: dipole.y2, class: "sk-dipole", "marker-start": `url(#${id}-arrow)`, "marker-end": `url(#${id}-arrow)` });
  }
  if (drive && ["dedicated", "dedicated_shared"].includes(q.drive_line) && !threeD) {
    const dg = group(`<b>Drive line</b><br>${q.drive_line === "dedicated_shared" ? "A drive line shared with a neighbouring qubit. " : ""}An open-ended charge line that ends facing one end of the qubit's dipole, so its field couples to the dipole and can drive transitions. Position drawn schematically.`, "Drive line");
    if (drive.from === "top") {
      add(dg, "path", { d: `M${drive.x} 14 V${drive.y + 2}`, class: "sk-line drive" });
      add(dg, "line", { x1: drive.x - 9, y1: drive.y + 2, x2: drive.x + 9, y2: drive.y + 2, class: "sk-line drive" });
      add(dg, "text", { x: drive.x + 12, y: 30, class: "sk-label" }, q.drive_line === "dedicated_shared" ? "shared drive line" : "drive line");
    } else {
      add(dg, "path", { d: `M14 ${drive.y} H${drive.x - 10}`, class: "sk-line drive" });
      add(dg, "line", { x1: drive.x - 10, y1: drive.y - 9, x2: drive.x - 10, y2: drive.y + 9, class: "sk-line drive" });
      add(dg, "text", { x: 18, y: drive.y - 12, class: "sk-label" }, q.drive_line === "dedicated_shared" ? "shared drive line" : "drive line");
    }
  }
  // An on-chip flux line only when the record says there is one (many tunable qubits are biased by an external coil).
  const tunable = ["on_chip_line", "line_and_coil"].includes(q.flux_bias);
  if (tunable && !threeD && jx != null) {
    const fg = group(`<b>Flux line</b><br>On-chip bias line that threads magnetic flux through the SQUID loop to tune the qubit frequency. It ends in a short to the ground plane next to the loop: the bias current returns through the ground, and the field of that current loop threads the SQUID. Drawn schematically.`, "Flux line");
    const fx = jx + 34;
    cpw(fg, `M${fx} ${H} V${jy + 30} H${jx + 10}`, 6, 4);
    add(fg, "rect", { x: jx + 10 - 3, y: jy + 30 - 7, width: 6, height: 14, fill: metal });   // the short to ground
  }

  // The junction with its leads.
  if (jx != null) {
    const jg = group(jTip, "Josephson junction", "sk-jj");
    const lead = (x1, y1, x2, y2) => add(jg, "line", { x1, y1, x2, y2, stroke: JJ, "stroke-width": 2.2 });
    const mark = (x, y, s = 1) => add(jg, "rect", { x: x - 3.5 * s, y: y - 3.5 * s, width: 7 * s, height: 7 * s, fill: "#ffffff", stroke: "#0d1116", "stroke-width": 0.8 });
    const span = 16;
    if (jAxis === "h") lead(jx - span, jy, jx + span, jy); else lead(jx, jy - span, jx, jy + span);
    if (/squid/.test(q.junction_config || "")) {
      const r = 9;
      add(jg, "rect", { x: jx - r, y: jy - r, width: 2 * r, height: 2 * r, fill: sub, stroke: JJ, "stroke-width": 2.2 });
      if (jAxis === "h") { mark(jx, jy - r, 0.9); mark(jx, jy + r, q.junction_config === "asymmetric_squid" ? 0.6 : 0.9); }
      else { mark(jx - r, jy, 0.9); mark(jx + r, jy, q.junction_config === "asymmetric_squid" ? 0.6 : 0.9); }
    } else if (q.junction_config === "multi_junction") {
      [-9, 0, 9].forEach(o => jAxis === "h" ? mark(jx + o, jy, 0.75) : mark(jx, jy + o, 0.75));
    } else if (q.junction_config === "nanowire_junction") {
      add(jg, "rect", { x: jx - 6, y: jy - 6, width: 12, height: 12, fill: "#8a6d3b", stroke: JJ, "stroke-width": 0.8 });
    } else if (q.junction_config) {
      mark(jx, jy);
    } else {
      add(jg, "rect", { x: jx - 7, y: jy - 7, width: 14, height: 14, class: "sk-dash" });
    }
    // SEM-style zoom on the junction style.
    if (jMethod) {
      const ix = W - 66, iy = H - 66, ir = 52;
      const zg = group(`<b>Zoom on the junction</b><br>SEM-style top view of the junction style: ${esc(words(jMethod))}. The brightest area is the overlap, the junction itself.${f.junction?.area_um2 ? `<br>Stated area ${esc(fmt(f.junction.area_um2))} µm²` : ""}`, "Junction zoom");
      add(zg, "line", { x1: jx, y1: jy, x2: ix - ir * 0.7, y2: iy - ir * 0.7, class: "sk-zoomline" });
      add(zg, "circle", { cx: jx, cy: jy, r: 14, class: "sk-zoomring" });
      const cp = svgEl("clipPath", { id: `${id}-z` }); cp.append(svgEl("circle", { cx: ix, cy: iy, r: ir })); defs.append(cp);
      const inner = svgEl("g", { "clip-path": `url(#${id}-z)` });
      inner.append(svgEl("circle", { cx: ix, cy: iy, r: ir, class: "sem-bg" }));
      semJunction(inner, jMethod, ix, iy, 0.86);
      zg.append(inner);
      add(zg, "circle", { cx: ix, cy: iy, r: ir, class: "sk-zoomring" });
    }
  }
  root.append(svgEl("rect", { x: 0, y: 0, width: W, height: H, fill: `url(#${id}-v)`, "pointer-events": "none" }));
  root.append(svgEl("text", { x: 12, y: H - 11, class: "sk-badge" }, dims ? `${dims} · not to scale` : "not to scale"));
  return host;
}

// Top view of a junction style, from fabrication.junction.method, in the grey tones of an SEM image.
function junctionSketch(method) {
  const svg = svgEl("svg", { viewBox: "0 0 160 110", class: "jj-sketch", role: "img", "aria-label": `Junction style: ${words(method || "not recorded")}` });
  svg.append(svgEl("rect", { x: 0, y: 0, width: 160, height: 110, rx: 10, class: "sem-bg" }));
  const g = svgEl("g", {});
  semJunction(g, method, 80, 50, 1.05);
  svg.append(g);
  svg.append(svgEl("text", { x: 80, y: 102, "text-anchor": "middle", class: "sem-label" }, words(method || "not recorded")));
  return svg;
}

// #/setups: every recorded cryostat wiring side by side, with what each paper measured in it.
route("setups", (main, _args, params) => {
  const setups = [];
  QV.sources.forEach(src => (QV.record(src.citekey)?.setups || []).forEach(w => setups.push({ key: src.citekey, w })));
  const measured = new Set(QV.meas.map(m => `${m.citekey}/${m.device_id}`));
  const wired = new Set(setups.flatMap(({ key, w }) => (w.devices || []).map(d => `${key}/${d}`)));
  const best = {};
  QV.meas.filter(m => m.quantity === "T1" && QUBIT_TYPES().includes(m.type)).forEach(m => { const k = `${m.citekey}/${m.device_id}`; if (!best[k] || +m.value_si > +best[k].value_si) best[k] = m; });
  const rows = setups.map(({ key, w }) => {
    const lines = w.lines || [];
    const inputs = lines.filter(l => !OUTPUT_ROLES.includes(l.role));
    const outs = lines.filter(l => OUTPUT_ROLES.includes(l.role));
    const amps = outs.flatMap(l => (l.parts || []).filter(p => AMPS.includes(p.part)).map(p => PART_SHORT[p.part] + (p.optional ? " (some)" : "")));
    // A device measured in several setups cannot credit its T1 to one of them.
    const solo = (w.devices || []).filter(d => setups.filter(x => x.key === key && (x.w.devices || []).includes(d)).length === 1);
    const t1 = solo.map(d => best[`${key}/${d}`]).filter(Boolean).sort((a, b) => b.value_si - a.value_si)[0];
    return { citekey: key, setup: w.id, devices: (w.devices || []).join(" "), fridge: w.fridge || "",
      att: inputs.map(l => `${l.label || ROLE_LABEL[l.role]}: ${l.stated_attenuation_dB != null ? fmt(l.stated_attenuation_dB) + " dB stated" : (l.parts || []).some(p => p.part === "attenuator" && p.dB > 0) ? "Σ " + fmt(lineAttenuation(l)) + " dB" : "no attenuators listed"}`).join(", "),
      isolators: outs.flatMap(l => l.parts || []).filter(p => ["isolator", "circulator"].includes(p.part) && !p.optional).reduce((a, p) => a + (p.count || 1), 0),
      amps: amps.join(" → ") || "", shielding: (w.shielding || []).map(words).join(", "),
      t1: t1 ? `${t1.qualifier || ""}${fmt(t1.value)} ${t1.unit}` : solo.length < (w.devices || []).length ? "device in several setups" : "" };
  });
  // The diagrams, a page at a time and filtered by what the setup holds (paper, fridge, part, model), so the page
  // stays short and quick on a phone.
  const PAGE = 12;
  let shownN = PAGE, filter = (params.get("find") || "").toLowerCase().trim();
  const textOf = ({ key, w }) => `${key} ${sourceLabel(key)} ${w.id} ${w.fridge || ""} ${(w.shielding || []).join(" ")} ${(w.lines || []).flatMap(l => [l.label, l.role, ...(l.parts || []).flatMap(p => [p.part, p.model])]).join(" ")}`.toLowerCase();
  const grid = h("div.setup-gallery"), more = h("div.more");
  const gallery = h("div", {}, h("div.gallery-tools", {},
    h("input", { type: "search", value: params.get("find") || "", placeholder: "Filter diagrams: a paper, a fridge, a part or a model", "aria-label": "Filter the diagrams",
      oninput: e => { filter = e.target.value.toLowerCase().trim(); shownN = PAGE; setParams({ find: e.target.value.trim() }); drawGallery(); } })), grid, more);
  function drawGallery() {
    const list = setups.filter(x => !filter || filter.split(/\s+/).every(t => textOf(x).includes(t)));
    // Each tile opens its paper; the Qublitz chip sits outside that link (links cannot nest).
    grid.replaceChildren(...list.slice(0, shownN).map(({ key, w }) => h("div.panel.setup-thumb", {},
      h("a.setup-thumb-link", { href: `#/paper/${encodeURIComponent(key)}` }, h("p", {}, h("b", {}, key), ` · ${w.id}`), cryostatDiagram(w, { interactive: false })),
      qublitzSetupLink(key, w))));
    more.replaceChildren(h("span.muted", {}, `Showing ${Math.min(shownN, list.length)} of ${list.length} diagrams`),
      list.length > shownN ? h("button.secondary", { type: "button", onclick: () => { shownN += PAGE; drawGallery(); } }, `Show ${Math.min(PAGE, list.length - shownN)} more`) : null,
      list.length > shownN ? h("button.link", { type: "button", onclick: () => { shownN = list.length; drawGallery(); } }, "Show all") : null);
  }
  main.append(
    h("h1", {}, "Measurement setups"),
    h("p.lede", {}, "How each paper wired its cryostat: attenuators, filters, isolators and amplifiers on every line, stage by stage. Each diagram is drawn from the record, not copied from the paper, so they compare directly."),
    h("div.coverage.panel", {},
      h("p", {}, h("b", {}, setups.length), ` setups recorded in `, h("b", {}, new Set(setups.map(x => x.key)).size), ` of ${QV.sources.length} papers, covering `,
        h("b", {}, [...measured].filter(k => wired.has(k)).length), ` of ${measured.size} measured device entries.`),
      h("div.meter", { role: "img", "aria-label": `${[...measured].filter(k => wired.has(k)).length} of ${measured.size} wired` },
        h("span", { style: `width:${(100 * [...measured].filter(k => wired.has(k)).length / Math.max(1, measured.size)).toFixed(1)}%` })),
      h("p.small", {}, "The rest are on the ", h("a", { href: "#/tasks?task=setup" }, "to-do list"), ".")),
    h("h2", {}, "Side by side"),
    rows.length ? table(rows, [
      ["citekey", "Paper", r => h("span", {}, paperLink(r.citekey), h("br"), h("small.muted", {}, sourceLabel(r.citekey)))],
      ["setup", "Setup"], ["devices", "Devices"], ["fridge", "Fridge"], ["att", "Input attenuation"],
      ["isolators", "Isolators on output"], ["amps", "Amplifiers"], ["shielding", "Shielding"], ["t1", "Best qubit T1 in it"]],
      { onRow: r => go(`paper/${r.citekey}`), limit: 15 }) : h("p.muted", {}, "No setups recorded yet."),
    h("p.small.muted", {}, "Σ sums the listed attenuators of a line, it is not stored. In SQL every part is a row of ",
      h("code", {}, "setup_parts"), "."),
    h("h2", {}, "Diagrams"),
    gallery);
  drawGallery();
});
