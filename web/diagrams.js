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
const ROLE_LABEL = { input: "Input", drive: "Drive", readout_input: "Readout in", output: "Output", flux: "Flux", pump: "Pump", other: "Other" };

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
  const PH = 26, GAP = 8, COL = 112, LEFT = 112, TOP = 48;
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
    svg.append(svgEl("line", { x1: x, x2: x, y1: 26, y2: chipY + 10, class: "cry-wire" }));
    // Arrow for the direction of the signal, and the line name.
    svg.append(svgEl("path", { d: out ? `M${x - 5} 34 L${x} 24 L${x + 5} 34` : `M${x - 5} 28 L${x} 38 L${x + 5} 28`, class: "cry-arrow" }));
    svg.append(svgEl("text", { x, y: 16, "text-anchor": "middle", class: "cry-line" }, `${ln.label || ROLE_LABEL[ln.role] || ln.role}${ln.count > 1 ? ` ×${ln.count}` : ""}`));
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
  const W = 280, H = 170, cx = 120, cy = 92;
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
  // Readout on the right: resonator meander or cavity, with the Purcell filter between it and the feedline.
  const rx = 246;
  if (q.readout === "planar_resonator") {
    svg.append(svgEl("path", { d: `M${rx} 30 v12 h-10 v10 h20 v10 h-20 v10 h20 v10 h-10 v18 H${q.capacitor_geometry === "double_pad" ? cx + 94 : cx + 60}`, class: "sk-wire" }));
    svg.append(svgEl("text", { x: rx, y: 18, "text-anchor": "middle", class: "sk-note" }, "resonator"));
  } else if (q.readout === "3d_cavity" && q.capacitor_geometry !== "3d_antenna") {
    svg.append(svgEl("rect", { x: 6, y: 6, width: W - 12, height: H - 12, rx: 16, class: "sk-cavity" }));
    svg.append(svgEl("text", { x: W - 14, y: 20, "text-anchor": "end", class: "sk-note" }, "3D cavity"));
  } else if (!q.readout) {
    svg.append(svgEl("text", { x: rx, y: 18, "text-anchor": "middle", class: "sk-note" }, "readout ?"));
  }
  if (q.purcell_filter) {
    svg.append(svgEl("rect", { x: rx - 14, y: 120, width: 28, height: 14, rx: 3, class: "sk-filter" }));
    svg.append(svgEl("text", { x: rx, y: 150, "text-anchor": "middle", class: "sk-note" }, "Purcell filter"));
  }
  // Stated design dimensions, as labels only. The drawing itself is not to scale.
  const dims = [q.pad_length_um != null && q.pad_width_um != null ? `pads ${fmt(q.pad_length_um)} × ${fmt(q.pad_width_um)} µm` : "",
    q.pad_gap_um != null ? `gap ${fmt(q.pad_gap_um)} µm` : ""].filter(Boolean).join(", ");
  svg.append(svgEl("text", { x: 12, y: H - 10, class: "sk-note" }, dims || "not to scale"));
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
