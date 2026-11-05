// Q-Vault website, drawn diagrams: the cryostat wiring of a setup, a sketch of a qubit design and a sketch of a
// junction style. Everything is drawn from the record's fields, nothing is copied from a paper. Sketches are not to
// scale, and a field the record does not have is drawn as a dashed placeholder, never guessed.
"use strict";

const STAGE_ORDER = ["not_stated", "room_temperature", "50K", "4K", "still", "cold_plate", "mxc", "sample"];
const STAGE_LABEL = { room_temperature: "Room temp.", "50K": "50 K", "4K": "4 K", still: "Still", cold_plate: "Cold plate", mxc: "Mixing chamber", sample: "Sample shield", not_stated: "Stage not stated" };
const OUTPUT_ROLES = ["output"];
const AMPS = ["hemt", "jpa", "twpa", "amplifier"];
const PART_SHORT = {
  attenuator: "ATT", lowpass_filter: "LPF", highpass_filter: "HPF", bandpass_filter: "BPF", ir_filter: "IR", dc_block: "DC block",
  bias_tee: "Bias tee", directional_coupler: "Coupler", isolator: "ISO", circulator: "CIRC", switch: "Switch",
  jpa: "JPA", twpa: "TWPA", hemt: "HEMT", amplifier: "AMP", other: "Other",
};
const ROLE_LABEL = { input: "Input", drive: "Drive", readout_input: "Readout in", output: "Output", flux: "Flux", drive_flux: "XY + Z", pump: "Pump", other: "Other" };
// What each line role carries, in the order the breakdown on the Setups page lists them.
const ROLE_ORDER = ["drive", "readout_input", "input", "flux", "drive_flux", "pump", "output", "other"];
const ROLE_LONG = {
  drive: "Qubit drive (XY or charge line)",
  readout_input: "Readout input",
  input: "Shared input (drive and readout on one line, or a resonator's only probe line)",
  flux: "Flux (Z, coupler and coil bias)",
  drive_flux: "Drive and flux on one line (XY + Z)",
  pump: "Amplifier pump (TWPA, JPA, SPA)",
  output: "Readout output (back up to the amplifiers)",
  other: "Other lines (for example DC gate bias)",
};

// An SVG element with a hover title.
const titled = (el, t) => { el.append(svgEl("title", {}, t)); return el; };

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
// A line's name: its label from the figure, with its role added only when the label does not already say it.
const lineName = ln => {
  const role = ROLE_LABEL[ln.role] || ln.role;
  if (!ln.label) return role;
  return ln.label.toLowerCase().includes(String(role).split(" ")[0].toLowerCase()) ? ln.label : `${ln.label} (${role.toLowerCase()})`;
};
// The total of an input line as text: the paper's stated total, the sum of the listed attenuators, or "not recorded".
const lineTotalText = ln => ln.stated_attenuation_dB != null ? `${fmt(ln.stated_attenuation_dB)} dB stated`
  : lineAttenuation(ln) ? `Σ ${fmt(lineAttenuation(ln))} dB` : "not recorded";
// Sum of the stated attenuators of a line. Drawn on the diagram, never stored.
const lineAttenuation = ln => (ln.parts || []).filter(p => p.part === "attenuator" && !p.optional && p.dB != null)
  .reduce((a, p) => a + p.dB * (p.count || 1), 0);

// The cryostat diagram of one setup: plates as horizontal rules, one column per line, parts in signal order.
function cryostatDiagram(w) {
  const lines = w.lines || [];
  const used = new Set(lines.flatMap(l => (l.parts || []).map(p => p.stage)));
  const stages = STAGE_ORDER.filter(s => !["room_temperature", "not_stated"].includes(s) || used.has(s));
  const byLine = lines.map(ln => {
    const g = {};
    (ln.parts || []).forEach(p => (g[p.stage] ||= []).push(p));
    // Output parts are listed from the sample up, so within a stage they are drawn bottom to top.
    if (OUTPUT_ROLES.includes(ln.role)) Object.values(g).forEach(a => a.reverse());
    return g;
  });
  const PH = 26, GAP = 8, COL = 112, LEFT = 112, TOP = 62;
  const rows = Object.fromEntries(stages.map(s => [s, Math.max(1, ...byLine.map(g => (g[s] || []).length))]));
  const bandH = s => 22 + rows[s] * (PH + GAP);
  const yOf = {};
  let y = TOP;
  stages.forEach(s => { yOf[s] = y; y += bandH(s); });
  const chipY = y + 6, H = chipY + 64, W = LEFT + COL * lines.length + 24;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "cryostat", role: "img",
    "aria-label": `Cryostat wiring with ${lines.length} lines: ${lines.map(l => ROLE_LABEL[l.role] || l.role).join(", ")}` });
  const colX = i => LEFT + COL * i + COL / 2;

  // Sample shield as a rounded box around the sample band and the chip.
  if (stages.includes("sample"))
    svg.append(svgEl("rect", { x: LEFT - 10, y: yOf.sample + 4, width: COL * lines.length + 20, height: H - yOf.sample - 10, rx: 14, class: "cry-shield" }));
  stages.forEach(s => {
    if (s !== "sample") svg.append(svgEl("line", { x1: 8, x2: W - 8, y1: yOf[s], y2: yOf[s], class: s === "not_stated" ? "cry-plate unknown" : "cry-plate" }));
    svg.append(svgEl("text", { x: 8, y: yOf[s] + 16, class: "cry-stage" }, STAGE_LABEL[s] || s));
  });
  // The chip at the bottom, with every line ending on it.
  const chipW = Math.max(80, COL * (lines.length - 1) + 40);
  svg.append(svgEl("rect", { x: LEFT + COL * lines.length / 2 - chipW / 2, y: chipY + 10, width: chipW, height: 30, rx: 4, class: "cry-chip" }));
  svg.append(svgEl("text", { x: LEFT + COL * lines.length / 2, y: chipY + 30, class: "cry-chip-text", "text-anchor": "middle" }, `Device ${(w.devices || []).join(", ")}`));

  lines.forEach((ln, i) => {
    const x = colX(i), out = OUTPUT_ROLES.includes(ln.role);
    svg.append(svgEl("line", { x1: x, x2: x, y1: 40, y2: chipY + 10, class: `cry-wire role-${ln.role}` }));
    // The line's name, a tag with its role, and an arrow for the direction of the signal.
    const name = `${ln.label || ROLE_LABEL[ln.role] || ln.role}${ln.count > 1 ? ` ×${ln.count}` : ""}`;
    svg.append(titled(svgEl("text", { x, y: 13, "text-anchor": "middle", class: "cry-line" }, name.length > 17 ? name.slice(0, 16) + "…" : name), name));
    const tag = ROLE_LABEL[ln.role] || ln.role, tw = 8 + tag.length * 6.2;
    svg.append(titled(svgEl("rect", { x: x - tw / 2, y: 19, width: tw, height: 15, rx: 7.5, class: `cry-role role-${ln.role}` }), ROLE_LONG[ln.role] || ln.role));
    svg.append(svgEl("text", { x, y: 30, "text-anchor": "middle", class: "cry-role-text" }, tag));
    svg.append(svgEl("path", { d: out ? `M${x - 5} 48 L${x} 38 L${x + 5} 48` : `M${x - 5} 40 L${x} 50 L${x + 5} 40`, class: "cry-arrow" }));
    stages.forEach(s => {
      (byLine[i][s] || []).forEach((p, k) => {
        const py = yOf[s] + 14 + k * (PH + GAP), g = svgEl("g", { class: `cry-part ${p.optional ? "optional" : ""} part-${p.part}` });
        g.append(svgEl("title", {}, partTitle(p)));
        if (AMPS.includes(p.part)) {
          const d = out ? `M${x - 22} ${py + PH} L${x + 22} ${py + PH} L${x} ${py} Z` : `M${x - 22} ${py} L${x + 22} ${py} L${x} ${py + PH} Z`;
          g.append(svgEl("path", { d, class: "cry-amp" }));
          g.append(svgEl("text", { x: x + 26, y: py + PH / 2 + 4, class: "cry-text" }, partText(p)));
        } else if (["isolator", "circulator"].includes(p.part)) {
          g.append(svgEl("circle", { cx: x, cy: py + PH / 2, r: PH / 2 - 1, class: "cry-box" }));
          g.append(svgEl("path", { d: `M${x - 6} ${py + PH / 2 + 3} A6 6 0 1 1 ${x + 5} ${py + PH / 2 + 4}`, class: "cry-glyph" }));
          g.append(svgEl("text", { x: x + PH / 2 + 4, y: py + PH / 2 + 4, class: "cry-text" }, partText(p) + (p.count > 1 ? ` ×${p.count}` : "")));
        } else {
          const bw = 74;
          g.append(svgEl("rect", { x: x - bw / 2, y: py, width: bw, height: PH, rx: 3, class: p.part === "attenuator" ? "cry-box att" : "cry-box filt" }));
          g.append(svgEl("text", { x, y: py + PH / 2 + 4, "text-anchor": "middle", class: "cry-text in-box" }, partText(p) + (p.count > 1 ? ` ×${p.count}` : "")));
        }
        svg.append(g);
      });
    });
    const att = lineAttenuation(ln);
    const sum = ln.stated_attenuation_dB != null ? `${fmt(ln.stated_attenuation_dB)} dB stated` : att ? `Σ ${fmt(att)} dB` : "";
    if (sum) svg.append(svgEl("text", { x, y: H - 6, "text-anchor": "middle", class: "cry-sum" }, sum));
  });
  return svg;
}

// One setup as a card: the diagram, then the facts and every part with its model.
function setupCard(key, w, s, cur) {
  const facts = [["Fridge", w.fridge], ["Base temperature", w.base_temperature_mK != null ? `${fmt(w.base_temperature_mK)} mK` : ""],
    ["Shielding", (w.shielding || []).map(words).join(", ")], ["Devices", (w.devices || []).join(", ")]].filter(([, v]) => v);
  return h("article.setup-card", {},
    h("header", {}, h("h3", {}, `${w.id} · ${(w.lines || []).map(l => l.label || ROLE_LABEL[l.role] || l.role).join(", ")}`),
      h("p.small.muted", {}, w.fridge || "Fridge not stated")),
    h("div.setup-body", {},
      h("div.cryostat-wrap", {}, cryostatDiagram(w)),
      h("div", {},
        h("dl.fab-dl", {}, facts.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])),
        w.details ? h("p.small.fab-details", {}, w.details) : null,
        h("details.parts", {}, h("summary", {}, "Every part, in signal order"),
          (w.lines || []).map(ln => h("div", {}, h("h5", {}, `${lineName(ln)}${ln.count > 1 ? ` ×${ln.count}` : ""}`),
            h("ol.small", {}, (ln.parts || []).map(p => h("li", {}, `${STAGE_LABEL[p.stage] || p.stage}: ${partTitle(p)}`))),
            ln.details ? h("p.small.muted", {}, ln.details) : null))),
        whereLine(s, w, cur),
        h("p.small.muted", {}, "Drawn from the record, not copied from the paper. Σ is the sum of the listed attenuators, a drawing aid that is not stored. \"Stated\" is the paper's own total. Dashed parts are used in only some measurements."))));
}

function setupSection(key, rec, s) {
  const cur = rec.curation || {};
  const setups = rec.setups || [];
  return [h("div.section-head", {}, h("h2", {}, "Measurement setup"),
    h("p.muted", {}, setups.length ? "The cryostat wiring as the paper draws or describes it, part by part."
      : "The cryostat wiring of this paper is not recorded yet. It is on the to-do list.")),
    setups.length ? h("div.setup-cards", {}, setups.map(w => setupCard(key, w, s, cur))) : ""];
}

// Sketch of a qubit design from its qubit block. Not to scale. Unrecorded parts are dashed placeholders.
function deviceSketch(d) {
  const q = d.qubit || {}, f = d.fabrication || {};
  const W = 340, H = 170, cx = 120, cy = 92;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "sketch", role: "img",
    "aria-label": `Sketch of ${d.id}: ${[q.capacitor_geometry, q.junction_config, q.superinductance, q.readout].filter(Boolean).map(words).join(", ") || "design not recorded"}` });
  svg.append(svgEl("rect", { x: 1, y: 1, width: W - 2, height: H - 2, rx: 10, class: "sk-ground" }));
  const pad = (x, y, w, hh, extra = {}) => svg.append(svgEl("rect", { x, y, width: w, height: hh, rx: 3, class: "sk-metal", ...extra }));
  let jx = cx, jy = cy, jAxis = "h";
  switch (q.capacitor_geometry) {
    case "double_pad": pad(cx - 92, cy - 30, 76, 60); pad(cx + 16, cy - 30, 76, 60); break;
    case "single_pad": pad(cx - 50, cy - 62, 100, 50); jy = cy - 2; jAxis = "v"; svg.append(svgEl("rect", { x: 14, y: cy + 10, width: 212, height: 8, class: "sk-metal" })); break;
    case "xmon":
      svg.append(svgEl("path", { d: `M${cx - 8} ${cy - 66} h16 v50 h50 v16 h-50 v22 h-16 v-22 h-50 v-16 h50 z`, class: "sk-metal" }));
      jy = cy + 18; jAxis = "v"; svg.append(svgEl("rect", { x: 14, y: cy + 34, width: 212, height: 8, class: "sk-metal" })); break;
    case "concentric":
      svg.append(svgEl("circle", { cx, cy, r: 26, class: "sk-metal" }));
      svg.append(svgEl("circle", { cx, cy, r: 52, class: "sk-ring" })); jx = cx + 39; break;
    case "interdigitated": {
      const comb = (x0, dir) => { pad(x0, cy - 44, 10, 88); for (let i = 0; i < 5; i++) pad(dir > 0 ? x0 + 10 : x0 - 56, cy - 40 + i * 18 + (dir > 0 ? 0 : 9), 56, 6); };
      comb(cx - 72, 1); comb(cx + 62, -1); jy = cy + 58; break;
    }
    case "merged_element": pad(cx - 82, cy - 30, 72, 60); pad(cx + 10, cy - 30, 72, 60);
      svg.append(svgEl("rect", { x: cx - 10, y: cy - 30, width: 20, height: 60, class: "sk-junction-wide" })); jx = null; break;
    case "parallel_plate": pad(cx - 60, cy - 40, 100, 60); pad(cx - 40, cy - 20, 100, 60, { class: "sk-metal top" }); jx = cx + 70; jy = cy + 45; break;
    case "3d_antenna": svg.append(svgEl("rect", { x: 10, y: 22, width: 220, height: 140, rx: 18, class: "sk-cavity" }));
      pad(cx - 100, cy - 6, 88, 12); pad(cx + 12, cy - 6, 88, 12); break;
    default:
      svg.append(svgEl("rect", { x: cx - 80, y: cy - 36, width: 160, height: 72, rx: 6, class: "sk-unknown" }));
      svg.append(svgEl("text", { x: cx, y: cy - 44, "text-anchor": "middle", class: "sk-note" }, q.capacitor_geometry ? `capacitor: ${words(q.capacitor_geometry)}` : "capacitor not recorded"));
  }
  if (jx != null) junctionGlyph(svg, jx, jy, q.junction_config, jAxis, f.junction?.method);
  if (q.superinductance) {
    const yA = cy + 44, n = 9;
    svg.append(svgEl("path", { d: `M${cx - 50} ${cy + 30} V${yA} H${cx + 50} V${cy + 30}`, class: "sk-wire" }));
    for (let i = 0; i < n; i++) {
      const x = cx - 44 + i * 11;
      svg.append(q.superinductance === "junction_array" ? svgEl("rect", { x, y: yA - 4, width: 7, height: 8, class: "sk-jj-small" })
        : svgEl("path", { d: `M${x} ${yA} q3 -7 6 0 q3 7 6 0`, class: "sk-wire" }));
    }
    svg.append(svgEl("text", { x: cx, y: yA + 20, "text-anchor": "middle", class: "sk-note" },
      `${words(q.superinductance)}${q.n_array_junctions ? `, ${fmt(q.n_array_junctions)} junctions` : ""}`));
  }
  // Readout on the right: the feedline across the top, then (when recorded) the Purcell filter, then the readout
  // resonator meander down to the qubit. A filter always sits between the resonator and the feedline.
  const rx = 262, planar = q.readout === "planar_resonator" || (q.purcell_filter && q.readout !== "3d_cavity");
  if (planar) {
    svg.append(svgEl("rect", { x: 196, y: 8, width: W - 202, height: 5, rx: 2, class: "sk-metal" }));
    svg.append(svgEl("text", { x: W - 8, y: 26, "text-anchor": "end", class: "sk-note" }, "feedline"));
    if (q.purcell_filter) {
      svg.append(svgEl("path", { d: `M${rx} 13 V18 M${rx} 34 V48`, class: "sk-wire" }));
      svg.append(svgEl("rect", { x: rx - 14, y: 18, width: 28, height: 16, rx: 3, class: "sk-filter" }));
      svg.append(svgEl("path", { d: `M${rx - 8} 26 q4 -6 8 0 q4 6 8 0`, class: "sk-wire" }));
      svg.append(svgEl("text", { x: rx - 18, y: 30, "text-anchor": "end", class: "sk-note" }, "Purcell filter"));
    } else {
      svg.append(svgEl("path", { d: `M${rx} 13 V40 M${rx - 7} 40 h14 M${rx - 7} 44 h14 M${rx} 44 V48`, class: "sk-wire" }));
    }
    const known = q.readout === "planar_resonator";
    svg.append(svgEl("path", { d: `M${rx} 48 h-10 v10 h20 v10 h-20 v10 h20 v10 h-10 v12 H${q.capacitor_geometry === "double_pad" ? cx + 94 : cx + 60}`,
      class: known ? "sk-wire" : "sk-wire sk-unknown" }));
    svg.append(svgEl("text", { x: rx + 16, y: 74, class: "sk-note" }, known ? "resonator" : "resonator ?"));
  } else if (q.readout === "3d_cavity" && q.capacitor_geometry !== "3d_antenna") {
    svg.append(svgEl("rect", { x: 6, y: 6, width: W - 12, height: H - 12, rx: 16, class: "sk-cavity" }));
    svg.append(svgEl("text", { x: W - 14, y: 20, "text-anchor": "end", class: "sk-note" }, "3D cavity"));
  } else if (!q.readout) {
    svg.append(svgEl("text", { x: rx, y: 18, "text-anchor": "middle", class: "sk-note" }, "readout ?"));
  }
  // Stated design dimensions, as labels only. The drawing itself is not to scale.
  const dims = [q.pad_length_um != null && q.pad_width_um != null ? `pads ${fmt(q.pad_length_um)} × ${fmt(q.pad_width_um)} µm` : "",
    q.pad_gap_um != null ? `gap ${fmt(q.pad_gap_um)} µm` : ""].filter(Boolean).join(", ");
  svg.append(svgEl("text", { x: 12, y: H - 10, class: "sk-note" }, dims || "not to scale"));
  return svg;
}

// Lumped-element circuit of a qubit and its readout, from the record's type and qubit block: the qubit on the left,
// a coupling capacitor, the readout resonator (or 3D cavity mode), the Purcell filter when there is one, and the
// feedline. A part the record does not state is drawn dashed. It shows the circuit kind, not values.
function circuitSketch(d) {
  const q = d.qubit || {}, type = d.type;
  const W = 400, H = 160, TOP = 34, GND = 134;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "sketch circuit", role: "img",
    "aria-label": `Circuit of ${d.id}: ${words(type)}${q.readout ? `, read out through a ${words(q.readout)}` : ""}${q.purcell_filter ? " with a Purcell filter" : ""}` });
  const P = (dd, cls = "sk-wire") => svg.append(svgEl("path", { d: dd, class: cls }));
  const T = (x, y, t, a = "middle", cls = "sk-note") => svg.append(svgEl("text", { x, y, "text-anchor": a, class: cls }, t));
  const unknown = c => (c ? "sk-wire" : "sk-wire sk-unknown");
  // vertical elements between the top node and ground
  const cap = (x, cls = "sk-wire") => P(`M${x} ${TOP} V${(TOP + GND) / 2 - 3} M${x - 10} ${(TOP + GND) / 2 - 3} h20 M${x - 10} ${(TOP + GND) / 2 + 3} h20 M${x} ${(TOP + GND) / 2 + 3} V${GND}`, cls);
  const ind = (x, cls = "sk-wire") => { const m = (TOP + GND) / 2; P(`M${x} ${TOP} V${m - 20} ` + Array.from({ length: 4 }, () => "q8 5 0 10").join(" ") + ` V${GND}`, cls); };
  const jj = (x, y, s = 1) => {
    svg.append(svgEl("path", { d: `M${x - 6 * s} ${y - 6 * s} L${x + 6 * s} ${y + 6 * s} M${x + 6 * s} ${y - 6 * s} L${x - 6 * s} ${y + 6 * s}`, class: "sk-jj-x" }));
  };
  const jjBranch = (x, cls = "sk-wire") => { const m = (TOP + GND) / 2; P(`M${x} ${TOP} V${GND}`, cls); jj(x, m); };
  const squid = (x, asym) => {
    const m = (TOP + GND) / 2;
    P(`M${x} ${TOP} V${m - 16} M${x - 12} ${m - 16} h24 v32 h-24 z M${x} ${m + 16} V${GND}`);
    jj(x - 12, m, 0.9); jj(x + 12, m, asym ? 0.55 : 0.9);
    P(`M${x + 34} ${m + 18} q-10 -10 0 -20 q10 -10 0 -20`, "sk-flux"); T(x + 40, m - 22, "Φ", "start");
  };
  const array = (x, cls) => { const m = (TOP + GND) / 2; P(`M${x} ${TOP} V${GND}`, cls); for (let i = -2; i <= 2; i++) jj(x, m + i * 11, 0.45); };

  // ---- the qubit
  let qx0 = 30, qx1;
  const tunable = q.tunability === "flux_tunable" || ["symmetric_squid", "asymmetric_squid"].includes(q.junction_config);
  if (type === "fluxonium") {
    cap(40, unknown(q.capacitor_geometry)); jjBranch(80, unknown(q.junction_config));
    if (q.superinductance === "junction_array") array(120);
    else ind(120, unknown(q.superinductance));
    qx1 = 120; P(`M40 ${TOP} H${qx1}`);
    T(20, 12, "fluxonium: C ∥ JJ ∥ L", "start");
    T(128, GND - 8, q.superinductance ? words(q.superinductance) : "L ?", "start");
  } else if (type === "flux_qubit") {
    const m = (TOP + GND) / 2;
    P(`M50 ${TOP} V${m - 26} H110 V${m + 26} H50 V${TOP} M80 ${m + 26} V${GND}`);
    jj(50, m); jj(110, m); jj(80, m - 26, 0.7);
    T(80, m + 4, "Φ"); T(20, 12, "flux qubit: loop with junctions", "start");
    qx1 = 110; P(`M50 ${TOP} H${qx1}`);
  } else {
    cap(45, unknown(q.capacitor_geometry));
    if (type === "gatemon" || q.junction_config === "nanowire_junction") {
      const m = (TOP + GND) / 2;
      P(`M95 ${TOP} V${m - 9} M95 ${m + 9} V${GND}`); svg.append(svgEl("rect", { x: 89, y: m - 9, width: 12, height: 18, rx: 3, class: "sk-filter" }));
      P(`M101 ${m} h14`); T(118, m + 4, "V_g", "start");
      T(20, 12, "gatemon: C ∥ gate-tuned junction", "start");
    } else if (tunable && q.junction_config !== "single_junction") {
      squid(95, q.junction_config === "asymmetric_squid");
      T(20, 12, "transmon: C ∥ SQUID", "start");
    } else {
      jjBranch(95, unknown(q.junction_config));
      T(20, 12, `transmon: C ∥ JJ${q.junction_config ? "" : " ?"}`, "start");
    }
    qx1 = 95; P(`M45 ${TOP} H${qx1}`);
  }
  // ---- coupling capacitor in series along the top
  const series = (x, label) => { P(`M${x - 14} ${TOP} H${x - 3} M${x - 3} ${TOP - 9} v18 M${x + 3} ${TOP - 9} v18 M${x + 3} ${TOP} H${x + 14}`); if (label) T(x, TOP + 22, label); };
  let x = qx1 + 14;
  P(`M${qx1} ${TOP} H${x}`);
  const ro = q.readout;
  if (ro === "3d_cavity") {
    series(x + 14, "g"); x += 28;
    cap(x + 16); ind(x + 56); P(`M${x} ${TOP} H${x + 56}`);
    T(x + 36, 24, "cavity mode");
    svg.append(svgEl("rect", { x: 22, y: 18, width: x + 70 - 22, height: GND - 10, rx: 14, class: "sk-cavity" }));
    T(x + 66, GND + 14, "3D cavity", "end");
    x += 56; series(x + 14, "port"); x += 28;
    P(`M${x} ${TOP} H${x + 16}`); x += 16;
    svg.append(svgEl("circle", { cx: x + 5, cy: TOP, r: 5, class: "sk-metal" })); T(x + 5, TOP + 22, "pin");
    x += 20;
  } else if (ro === "planar_resonator" || q.purcell_filter || ro === "other") {
    const known = ro === "planar_resonator";
    series(x + 14, "g"); x += 28;
    cap(x + 16, unknown(known)); ind(x + 56, unknown(known)); P(`M${x} ${TOP} H${x + 56}`, unknown(known));
    T(x + 36, 24, known ? "resonator" : ro === "other" ? "readout (other)" : "resonator ?");
    x += 56;
    if (q.purcell_filter) {
      series(x + 14, "κ"); x += 28;
      cap(x + 16); ind(x + 56); P(`M${x} ${TOP} H${x + 56}`);
      T(x + 36, 24, "Purcell filter"); x += 56;
    }
    series(x + 14, q.purcell_filter ? "" : "κ"); x += 28;
    P(`M${x} ${TOP} H${x + 10}`); x += 10;
    svg.append(svgEl("rect", { x, y: 10, width: 5, height: GND - 10, class: "sk-feed" }));
    T(x + 10, GND - 4, "feedline", "start");
    x += 50;
  } else {
    svg.append(svgEl("rect", { x: x + 6, y: TOP - 14, width: 110, height: 60, rx: 6, class: "sk-unknown" }));
    T(x + 61, TOP + 20, "readout not recorded");
    x += 120;
  }
  // ground rail under everything, and the drawing cropped to what was drawn
  P(`M14 ${GND} H${x}`, "sk-ground-rail");
  T(16, GND + 14, "ground", "start");
  svg.setAttribute("viewBox", `0 0 ${Math.max(x + 6, 200)} ${H}`);
  svg.style.width = `${Math.max(x + 6, 200)}px`;
  return svg;
}

// The nonlinear element: one junction, a SQUID loop (two junctions), or a chain.
function junctionGlyph(svg, x, y, config, axis, method) {
  const jj = (cx, cy, s = 1) => {
    const g = svgEl("g", { class: "sk-jj" });
    g.append(svgEl("rect", { x: cx - 6 * s, y: cy - 6 * s, width: 12 * s, height: 12 * s, class: "sk-jj-box" }));
    g.append(svgEl("path", { d: `M${cx - 6 * s} ${cy - 6 * s} L${cx + 6 * s} ${cy + 6 * s} M${cx + 6 * s} ${cy - 6 * s} L${cx - 6 * s} ${cy + 6 * s}`, class: "sk-jj-x" }));
    g.append(svgEl("title", {}, `Josephson junction${method ? ", " + words(method) : ""}`));
    svg.append(g);
  };
  const along = axis === "h" ? (d => [x + d, y]) : (d => [x, y + d]);
  const across = axis === "h" ? (d => [x, y + d]) : (d => [x + d, y]);
  if (config === "symmetric_squid" || config === "asymmetric_squid") {
    const [a, b] = [across(-12), across(12)];
    svg.append(svgEl("rect", { x: Math.min(a[0], b[0]) - (axis === "h" ? 12 : 0), y: Math.min(a[1], b[1]) - (axis === "h" ? 0 : 12),
      width: axis === "h" ? 24 : 24, height: 24, class: "sk-loop" }));
    jj(...a, 0.9); jj(...b, config === "asymmetric_squid" ? 0.55 : 0.9);
  } else if (config === "multi_junction") {
    [-16, 0, 16].forEach(d => jj(...along(d), 0.75));
  } else if (config) {
    jj(x, y, 1);
  } else {
    svg.append(svgEl("rect", { x: x - 8, y: y - 8, width: 16, height: 16, class: "sk-unknown" }));
  }
}

// Top view of a junction style, from fabrication.junction.method. The overlap (the junction) is the dark area.
function junctionSketch(method) {
  const svg = svgEl("svg", { viewBox: "0 0 120 72", class: "jj-sketch", role: "img", "aria-label": `Junction style: ${words(method || "not recorded")}` });
  const layer = (x, y, w, hh, cls) => svg.append(svgEl("rect", { x, y, width: w, height: hh, class: cls }));
  switch (method) {
    case "manhattan": case "bridge_free": case "double_angle": case "cross_type":
      layer(10, 31, 70, 10, "jj-l1"); layer(55, 6, 10, 60, "jj-l2"); layer(55, 31, 10, 10, "jj-ov"); break;
    case "dolan":
      layer(8, 31, 54, 10, "jj-l1"); layer(50, 31, 62, 10, "jj-l2"); layer(50, 31, 12, 10, "jj-ov");
      svg.append(svgEl("rect", { x: 64, y: 24, width: 6, height: 24, class: "jj-bridge" })); break;
    case "overlap":
      layer(8, 30, 66, 12, "jj-l1"); layer(50, 26, 62, 20, "jj-l2"); layer(50, 30, 24, 12, "jj-ov"); break;
    case "merged_element":
      layer(8, 14, 52, 44, "jj-l1"); layer(44, 14, 68, 44, "jj-l2"); layer(44, 14, 16, 44, "jj-ov"); break;
    case "trilayer":
      layer(10, 44, 100, 12, "jj-l1"); layer(30, 38, 60, 6, "jj-ov"); layer(30, 26, 60, 12, "jj-l2"); break;
    case "nanowire":
      layer(8, 33, 104, 6, "jj-l1"); layer(44, 20, 32, 32, "jj-l2 gate"); break;
    default:
      svg.append(svgEl("rect", { x: 30, y: 16, width: 60, height: 40, rx: 6, class: "sk-unknown" }));
  }
  svg.append(svgEl("text", { x: 60, y: 69, "text-anchor": "middle", class: "sk-note" }, words(method || "not recorded")));
  return svg;
}

// Attenuation by line role, across every recorded setup: a strip chart of each line's total and a table of the
// typical attenuation at each plate. Totals are the paper's stated total, else the sum of the listed attenuators.
const median = a => { const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length ? (b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2) : null; };
const stageAtt = (ln, st) => (ln.parts || []).filter(p => p.stage === st && p.part === "attenuator" && !p.optional && p.dB != null)
  .reduce((a, p) => a + p.dB * (p.count || 1), 0);
function roleBreakdown(setups) {
  const lines = setups.flatMap(({ key, w }) => (w.lines || []).map(ln => {
    const att = lineAttenuation(ln), stated = ln.stated_attenuation_dB;
    return { key, setup: w.id, ln, role: ln.role, total: stated != null ? stated : att || null, stated: stated != null,
      hasAtt: (ln.parts || []).some(p => p.part === "attenuator" && p.dB != null && !p.optional) };
  }));
  const roles = ROLE_ORDER.filter(r => lines.some(l => l.role === r));
  const stages = STAGE_ORDER.filter(st => lines.some(l => l.role !== "output" && stageAtt(l.ln, st) > 0));
  // Strip chart, one row per role that has any total
  const withTot = roles.filter(r => r !== "output" && lines.some(l => l.role === r && l.total != null));
  const W = 720, L = 190, R = 20, RH = 30, T = 10, max = Math.max(100, ...lines.map(l => l.total || 0));
  const X = v => L + (W - L - R) * v / max, H = T + RH * withTot.length + 30;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "role-strip", role: "img",
    "aria-label": "Total attenuation of every input line, grouped by what the line carries" });
  for (let v = 0; v <= max; v += 20) {
    svg.append(svgEl("line", { x1: X(v), x2: X(v), y1: T, y2: H - 24, class: "grid" }));
    svg.append(svgEl("text", { x: X(v), y: H - 8, "text-anchor": "middle", class: "tick" }, `${v} dB`));
  }
  withTot.forEach((r, i) => {
    const y = T + RH * i + RH / 2;
    svg.append(svgEl("text", { x: L - 10, y: y + 4, "text-anchor": "end", class: "cry-text" }, ROLE_LONG[r].split(" (")[0]));
    const mine = lines.filter(l => l.role === r && l.total != null);
    mine.forEach((l, k) => {
      const a = svgEl("a", { href: `#/paper/${encodeURIComponent(l.key)}` });
      a.append(titled(svgEl("circle", { cx: X(l.total), cy: y + ((k % 3) - 1) * 5, r: 5, class: `role-dot role-${r}${l.stated ? "" : " summed"}` }),
        `${l.key} · ${l.setup} · ${l.ln.label || ROLE_LABEL[r]}: ${fmt(l.total)} dB ${l.stated ? "stated" : "summed from the listed attenuators"}`));
      svg.append(a);
    });
    const m = median(mine.map(l => l.total));
    svg.append(svgEl("path", { d: `M${X(m)} ${y - 11} V${y + 11}`, class: "role-median" }));
  });
  const rows = roles.map(r => {
    const mine = lines.filter(l => l.role === r), tot = mine.filter(l => l.total != null).map(l => l.total);
    const row = { role: r, label: ROLE_LONG[r], n: mine.length, papers: new Set(mine.map(l => l.key)).size,
      total: tot.length ? `${fmt(median(tot))} dB` : "", total_n: median(tot), range: tot.length > 1 ? `${fmt(Math.min(...tot))} to ${fmt(Math.max(...tot))} dB` : "",
      known: `${tot.length} of ${mine.length}` };
    if (r === "output") {
      const iso = mine.map(l => (l.ln.parts || []).filter(p => ["isolator", "circulator"].includes(p.part) && !p.optional).reduce((a, p) => a + (p.count || 1), 0));
      const chains = {};
      mine.forEach(l => { const c = (l.ln.parts || []).filter(p => AMPS.includes(p.part) && !p.optional).map(p => PART_SHORT[p.part]).join(" → ") || "none listed"; chains[c] = (chains[c] || 0) + 1; });
      row.total = `${fmt(median(iso))} isolators or circulators (median)`;
      row.range = Object.entries(chains).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c, n]) => `${c} (${n})`).join("; ");
      row.known = "";
    }
    stages.forEach(st => {
      const att = mine.filter(l => l.hasAtt).map(l => stageAtt(l.ln, st));
      row[st] = r === "output" || !att.length ? "" : `${fmt(median(att))}`;
      row[st + "_t"] = att.length ? `median of ${att.length} lines with listed attenuators, range ${fmt(Math.min(...att))} to ${fmt(Math.max(...att))} dB` : "";
    });
    return row;
  });
  return [
    h("p.small.muted", {}, "Each dot is one line of one setup: filled when the paper states the line's total, hollow when it is the sum of the attenuators the paper lists. The bar is the median. Click a dot to open the paper."),
    h("div.role-strip-wrap", {}, svg),
    table(rows, [
      ["label", "Line", r => h("span", { title: r.label }, h("span", { class: `role-chip role-${r.role}` }, ROLE_LABEL[r.role]), h("br"), h("small", {}, r.label.split(" (")[0]))],
      ["n", "Lines", r => `${r.n} in ${r.papers} paper${r.papers > 1 ? "s" : ""}`, r => r.n],
      ["total", "Typical total", null, r => r.total_n], ["range", "Range, or amplifier chains on output"], ["known", "Total known"],
      ...stages.map(st => [st, `${STAGE_LABEL[st]} dB`, r => h("span", { title: r[st + "_t"] }, r[st]), r => (r[st] === "" ? null : Number(r[st]))])]),
    h("p.small.muted", {}, "Plate columns: the median attenuation at that plate over the lines of that kind whose attenuators are listed, counting 0 where a line has none at that plate. Hover a number for the range. Worked out from the records here, not stored."),
  ];
}

// #/setups: every recorded cryostat wiring side by side, with what each paper measured in it.
route("setups", main => {
  const setups = [];
  QV.sources.forEach(src => (QV.record(src.citekey)?.setups || []).forEach(w => setups.push({ key: src.citekey, w })));
  const measured = new Set(QV.meas.map(m => `${m.citekey}/${m.device_id}`));
  const wired = new Set(setups.flatMap(({ key, w }) => (w.devices || []).map(d => `${key}/${d}`)));
  const best = {};
  QV.meas.filter(m => m.quantity === "T1").forEach(m => { const k = `${m.citekey}/${m.device_id}`; if (!best[k] || +m.value_si > +best[k].value_si) best[k] = m; });
  const rows = setups.map(({ key, w }) => {
    const lines = w.lines || [];
    const inputs = lines.filter(l => !OUTPUT_ROLES.includes(l.role));
    const outs = lines.filter(l => OUTPUT_ROLES.includes(l.role));
    const amps = outs.flatMap(l => (l.parts || []).filter(p => AMPS.includes(p.part)).map(p => PART_SHORT[p.part] + (p.optional ? " (some)" : "")));
    // A device measured in several setups cannot credit its T1 to one of them.
    const solo = (w.devices || []).filter(d => setups.filter(x => x.key === key && (x.w.devices || []).includes(d)).length === 1);
    const t1 = solo.map(d => best[`${key}/${d}`]).filter(Boolean).sort((a, b) => b.value_si - a.value_si)[0];
    return { citekey: key, setup: w.id, devices: (w.devices || []).join(" "), fridge: w.fridge || "",
      att: inputs.map(l => `${lineName(l)}: ${lineTotalText(l)}`).join("; "),
      att_n: Math.max(-1, ...inputs.map(l => l.stated_attenuation_dB ?? (lineAttenuation(l) || -1))),
      isolators: outs.flatMap(l => l.parts || []).filter(p => ["isolator", "circulator"].includes(p.part) && !p.optional).reduce((a, p) => a + (p.count || 1), 0),
      amps: amps.join(" → ") || "", shielding: (w.shielding || []).map(words).join(", "),
      t1: t1 ? `${t1.qualifier || ""}${fmtTime(t1.value_si)}` : solo.length < (w.devices || []).length ? "device in several setups" : "",
      t1_si: t1 ? Number(t1.value_si) : null };
  });
  main.append(
    h("h1", {}, "Measurement setups"),
    h("p.lede", {}, "How each paper wired its cryostat: attenuators, filters, isolators and amplifiers on every line, stage by stage. Each diagram is drawn from the record, not copied from the paper, so they compare directly."),
    h("div.coverage.panel", {},
      h("p", {}, h("b", {}, setups.length), ` setups recorded in `, h("b", {}, new Set(setups.map(x => x.key)).size), ` of ${QV.sources.length} papers, covering `,
        h("b", {}, [...measured].filter(k => wired.has(k)).length), ` of ${measured.size} measured device entries.`),
      h("div.meter", { role: "img", "aria-label": `${[...measured].filter(k => wired.has(k)).length} of ${measured.size} wired` },
        h("span", { style: `width:${(100 * [...measured].filter(k => wired.has(k)).length / Math.max(1, measured.size)).toFixed(1)}%` })),
      h("p.small", {}, "The rest are on the ", h("a", { href: "#/tasks?task=setup" }, "to-do list"), ".")),
    h("h2", { id: "by-role" }, "Attenuation by line"),
    h("p", {}, "Lines are wired for what they carry. Drive and readout inputs are attenuated heavily to remove room-temperature noise, flux lines carry slow bias currents and in these records carry less attenuation, and output lines bring the signal up through isolators and amplifiers instead."),
    ...roleBreakdown(setups),
    h("h2", {}, "Side by side"),
    h("p.small.muted", {}, "Input attenuation: \"stated\" is the paper's own total for the line. Σ is the sum of the attenuators the paper lists stage by stage, worked out here and not stored. \"not recorded\" means the paper gives neither. Click a column to sort."),
    rows.length ? table(rows, [
      ["citekey", "Paper", r => h("span", {}, paperLink(r.citekey), h("br"), h("small.muted", {}, sourceLabel(r.citekey)))],
      ["setup", "Setup"], ["devices", "Devices"], ["fridge", "Fridge"], ["att", "Input attenuation", null, r => (r.att_n >= 0 ? r.att_n : null)],
      ["isolators", "Isolators on output"], ["amps", "Amplifiers"], ["shielding", "Shielding"], ["t1", "Best T1 in it", null, r => r.t1_si]],
      { onRow: r => go(`paper/${r.citekey}`) }) : h("p.muted", {}, "No setups recorded yet."),
    h("p.small.muted", {}, "Σ sums the listed attenuators of a line, it is not stored. In SQL every part is a row of ",
      h("code", {}, "setup_parts"), "."),
    h("h2", {}, "Diagrams"),
    h("details", {}, h("summary", {}, `Show all ${setups.length} wiring diagrams`),
      h("div.setup-gallery", {}, setups.map(({ key, w }) => h("a.panel.setup-thumb", { href: `#/paper/${encodeURIComponent(key)}` },
        h("p", {}, h("b", {}, key), ` · ${w.id}`), cryostatDiagram(w))))));
});
