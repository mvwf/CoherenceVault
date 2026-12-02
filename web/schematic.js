// Coherence Vault website, circuit schematics of devices. The topology comes from schematic-engine.js (only recorded fields);
// this file draws it with the symbols the papers use: a cross for a Josephson junction, two crosses in a loop for a
// SQUID, a chain of crosses for a junction array, plates for capacitors, a coil for an inductor, a thick bar for a
// transmission-line resonator, a rounded box for a 3D cavity, port boxes with ground. Signal runs left to right:
// drive, qubit, coupling, readout, coupling, filter, port. Anything the record does not state is drawn dashed and
// faint, never guessed: its "not stated" label shows with the "Show unstated parts" toggle, and the legend under the
// drawing always counts the unstated parts. Stored circuit parameters are written next to their element.
// Every element is a group <g class="sch-el" data-part=key> (keys from QVSchematic.parts) that explains itself on
// hover, tap or keyboard focus, with the tooltip of the drawn diagrams (attachTip in diagrams.js).
// Under a qubit's drawing, a loss budget (lossPanel): the coherence limits the standard models give from stored inputs
// (QVSchematic.lossBudget), always labelled as model values, against the measured T1 on a log axis, with the element
// each channel belongs to tinted on the drawing. Missing inputs are named, never guessed.
"use strict";

const SCH = { W: 760, H: 300, rail: 262 };

// envelope: "V" or "I", which standing-wave envelope to draw along a transmission-line resonator (the other one is
// drawn fainter when the coupling to the line is inductive, so the coil's current antinode is visible too).
function circuitSchematic(d, { key = null, envelope = "V" } = {}) {
  const t = QVSchematic.topology(d);
  if (!t) return null;
  const notes = [];   // facts that are not elements (how the drive enters, sharing, a neighbour), shown in the caption
  const svg = svgEl("svg", { viewBox: `0 0 ${SCH.W} ${SCH.H}`, class: "schematic", role: "img", "aria-label": `Circuit schematic of ${d.id}` });
  const defs = svgEl("defs", {});
  defs.innerHTML = '<marker id="schArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="dip-head"/></marker>';
  svg.append(defs);
  const g = svgEl("g", {}); svg.append(g);
  let cur = g;   // the group strokes go into: the element being drawn
  const S = (tag, a, txt) => { const e = svgEl(tag, a, txt); cur.append(e); return e; };
  // Draw one element into its own group (reused if the element is drawn in several places).
  const groups = {};
  // One group per element, created in signal order so Tab walks the circuit from the drive to the port.
  QVSchematic.parts(t).forEach(p => { groups[p.key] = g.appendChild(svgEl("g", { class: "sch-el", "data-part": p.key })); });
  const part = (key, fn) => {
    const prev = cur;
    cur = groups[key] || (groups[key] = g.appendChild(svgEl("g", { class: "sch-el", "data-part": key })));
    try { fn(); } finally { cur = prev; }
  };
  const line = (x1, y1, x2, y2, dashed = false) => S("line", { x1, y1, x2, y2, class: dashed ? "sw dash" : "sw" });
  const path = (d_, dashed = false, cls = "") => S("path", { d: d_, class: `sw ${dashed ? "dash" : ""} ${cls}`.trim() });
  const text = (x, y, s, cls = "sl", anchor = "middle") => S("text", { x, y, "text-anchor": anchor, class: cls }, s);
  const ground = (x, y) => { line(x, y, x, y + 8); line(x - 10, y + 8, x + 10, y + 8); line(x - 6, y + 12, x + 6, y + 12); line(x - 2, y + 16, x + 2, y + 16); };
  // Symbols. Each draws between two points on a vertical (x, y1-y2) or horizontal (x1-x2, y) wire.
  const jjV = (x, y1, y2, small = false) => { const m = (y1 + y2) / 2, r = small ? 6 : 9; line(x, y1, x, y2); line(x - r, m - r, x + r, m + r); line(x - r, m + r, x + r, m - r); };
  const capV = (x, y1, y2, dashed = false) => { const m = (y1 + y2) / 2; line(x, y1, x, m - 4, dashed); line(x, m + 4, x, y2, dashed); line(x - 12, m - 4, x + 12, m - 4, dashed); line(x - 12, m + 4, x + 12, m + 4, dashed); };
  const capH = (x1, x2, y, dashed = false) => { const m = (x1 + x2) / 2; line(x1, y, m - 4, y, dashed); line(m + 4, y, x2, y, dashed); line(m - 4, y - 12, m - 4, y + 12, dashed); line(m + 4, y - 12, m + 4, y + 12, dashed); };
  const coilV = (x, y1, y2) => { const n = 4, h = (y2 - y1 - 16) / n; line(x, y1, x, y1 + 8); let p = `M${x},${y1 + 8}`; for (let i = 0; i < n; i++) p += ` a6,${h / 2} 0 0 1 0,${h}`; path(p); line(x, y2 - 8, x, y2); };
  const coilH = (x1, x2, y) => { const n = 3, w = (x2 - x1 - 12) / n; line(x1, y, x1 + 6, y); let p = `M${x1 + 6},${y}`; for (let i = 0; i < n; i++) p += ` a${w / 2},6 0 0 1 ${w},0`; path(p); line(x2 - 6, y, x2, y); };
  const arrayV = (x, y1, y2, n) => { line(x, y1, x, y2); [0.25, 0.4, 0.6, 0.75].forEach(f => { const m = y1 + (y2 - y1) * f; line(x - 5, m - 5, x + 5, m + 5); line(x - 5, m + 5, x + 5, m - 5); }); text(x + 12, (y1 + y2) / 2 + 4, `array${n ? `, N = ${n}` : ""}`, "sl small", "start"); };
  const port = (x, y, label) => { S("rect", { x: x - 16, y: y - 12, width: 32, height: 24, rx: 3, class: "sw port" }); text(x, y + 4, label, "sl small"); ground(x, y + 12); };
  const notStated = (x, y, s) => text(x, y, s, "sl ns");
  // A hanger tap: the resonator meets the through feedline at x = tapX. Capacitive coupling is a capacitor from the
  // resonator down to the line; inductive coupling is a mutual inductance, one coil from the resonator's end to ground
  // and one in the feedline, with no galvanic path between them. The feedline runs from fx1 to fx2 at y = fy.
  // hangerTap draws the coupling element, hangerFeed the feedline around it (two hover targets).
  const hangerTap = (tapX, yTop, fy, kind, stated) => {
    if (kind === "inductive" || kind === "mixed") {
      coilV(tapX, yTop, yTop + 40); ground(tapX, yTop + 40); coilH(tapX - 24, tapX + 24, fy);
      text(tapX + 16, (yTop + 40 + fy) / 2 + 4, "M", "sl sym");
    } else if (kind === "pin") line(tapX, yTop, tapX, fy); else capV(tapX, yTop, fy, !stated);
  };
  const hangerFeed = (tapX, fy, kind, fx1, fx2) => {
    if (kind === "inductive" || kind === "mixed") { line(fx1, fy, tapX - 24, fy); line(tapX + 24, fy, fx2, fy); }
    else line(fx1, fy, fx2, fy);
  };
  // Where a hanger tap sits along a resonator from x1 to x2 (a quarter-wave's short at x2): a capacitor wants a voltage
  // antinode (the open end of a lambda/4, either end of a lambda/2), a coil a current antinode (the short of a
  // lambda/4, the middle of a lambda/2).
  const tapAt = (kind, inductive, x1, x2) => (kind === "cpw_quarter_wave" ? (inductive ? x2 - 26 : x1 + 26)
    : kind === "cpw_half_wave" && inductive ? (x1 + x2) / 2 : x1 + 30);
  const mark = (x, y, s, anchor = "middle") => text(x, y, s, "sl val", anchor);
  // The standing-wave envelope along a transmission-line resonator drawn as a bar from x1 to x2 at y (a quarter-wave's
  // short at x2): |V| or |I| from the engine, as a faint filled curve inside the bar, the other envelope fainter and
  // dashed when the coupling to the line is inductive (a coil sits at a current antinode). The ends are labelled
  // "open" / "short". Nothing here is a stored value: it is the textbook mode shape of the stated resonator kind.
  // shortLabelAt: where the "short" label of a quarter-wave goes (its grounded end differs between the drawings).
  const drawEnvelope = (kind, x1, x2, y, couplingKind, shortLabelAt) => {
    const ends = QVSchematic.envelopeEnds(kind);
    if (!ends) return;
    const other = envelope === "V" ? "I" : "V", inductive = QVSchematic.couplesTo(couplingKind) === "I";
    const grp = svgEl("g", { class: "sch-env" }); cur.append(grp);
    svg.envelopeNote = `The faint curve is the |${envelope}| envelope along the ${kind === "cpw_quarter_wave" ? "λ/4" : "λ/2"} resonator (${envelope === "V"
      ? kind === "cpw_quarter_wave" ? "voltage antinode at the open end, node at the short" : "voltage antinodes at both open ends, node in the middle"
      : kind === "cpw_quarter_wave" ? "current antinode at the short, node at the open end" : "current antinode in the middle, nodes at the open ends"}). `
      + "Capacitors couple where the voltage is largest and coils where the current is largest. It is the textbook mode shape of the stated resonator kind, not a stored value.";
    const amp = 12, base = y + 6, px = s => x1 + s.x * (x2 - x1), py = s => base - s.v * amp;
    const curve = (which, faint) => {
      const pts = QVSchematic.envelope(kind, which, 40);
      const color = which === "V" ? "var(--text)" : "#e0a72e";
      const d_ = pts.map((s, i) => `${i ? "L" : "M"}${px(s).toFixed(1)},${py(s).toFixed(1)}`).join(" ");
      if (!faint) grp.append(svgEl("path", { d: `${d_} L${x2},${base} L${x1},${base} Z`, fill: color, "fill-opacity": "0.14", stroke: "none" }));
      grp.append(svgEl("path", { d: d_, fill: "none", stroke: color, "stroke-width": faint ? 1 : 1.3, "stroke-opacity": faint ? 0.45 : 0.75,
        "stroke-dasharray": faint ? "3 2" : null, "stroke-linejoin": "round" }));
    };
    if (inductive) curve(other, true);
    curve(envelope, false);
    const lbl = (x, yy, s, anchor) => S("text", { x, y: yy, "text-anchor": anchor, class: "sl small" }, s);
    lbl(x1 + 2, y + 21, ends[0], "start");
    if (ends[1] === "short") lbl(shortLabelAt[0], shortLabelAt[1], "short", "middle"); else lbl(x2 - 2, y + 21, ends[1], "end");
  };

  // Stored parameters of this device (median and range when it has several qubits).
  const rows = key ? QV.params.filter(r => r.citekey === key && r.device_id === d.id) : [];
  const pv = (col, unit, digits = 3) => {
    const vs = rows.map(r => r[col]).filter(x => x !== "" && x != null).map(Number).filter(Number.isFinite);
    if (!vs.length) return "";
    const f = x => String(+x.toPrecision(digits));
    const lo = Math.min(...vs), hi = Math.max(...vs);
    return `${lo === hi ? f(lo) : `${f(lo)} to ${f(hi)}`}${unit ? " " + unit : ""}`;
  };

  if (t.kind === "resonator") { drawResonatorOnly(t); svg.partGroups = groups; svg.notes = notes; return svg; }

  // ---------------- qubit
  const nodeY = 92, botY = t.core.ground === "grounded" ? SCH.rail : 212;
  const qx0 = 190, SP = 92;   // first branch and branch spacing
  const el = t.core.element;
  // Top node wire across the qubit's branches.
  const branchXs = [qx0, qx0 + SP, ...(t.core.superL ? [qx0 + 2 * SP] : [])];
  const qRight = branchXs[branchXs.length - 1];
  line(qx0 - 40, nodeY, qRight + 40, nodeY);
  part("ground", () => line(qx0, botY, qRight, botY, t.core.ground !== "grounded" && !t.core.groundStated));
  // Nonlinear element.
  part("junction", () => {
    if (el.kind === "junction") { jjV(qx0, nodeY, botY); if (!el.stated) notStated(qx0, botY + 18, "junctions not stated"); text(qx0 - 14, (nodeY + botY) / 2 + 4, "EJ", "sl sym", "end"); }
    else if (el.kind === "squid") {
      const m = (nodeY + botY) / 2, l = qx0 - 18, r = qx0 + 18;
      line(qx0, nodeY, qx0, m - 30); line(l, m - 30, r, m - 30); line(l, m + 30, r, m + 30); line(qx0, m + 30, qx0, botY);
      jjV(l, m - 30, m + 30); jjV(r, m - 30, m + 30, el.symmetric === false);
      text(qx0, m + 4, "Φ", "sl sym");
      text(qx0 - 6, botY + 16, el.symmetric === true ? "symmetric SQUID" : el.symmetric === false ? "asymmetric SQUID" : "SQUID", "sl small", "end");
    } else if (el.kind === "loop") {
      const m = (nodeY + botY) / 2, l = qx0 - 22, r = qx0 + 22;
      line(qx0, nodeY, qx0, m - 40); line(l, m - 40, r, m - 40); line(l, m + 40, r, m + 40); line(qx0, m + 40, qx0, botY);
      jjV(l, m - 40, m, true); jjV(l, m, m + 40, true); jjV(r, m - 40, m + 40, true);
      text(r + 5, m - 16, "αEJ", "sl small", "start"); text(qx0, m + 4, "Φ", "sl sym");
      text(qx0 - 6, botY + 16, `${el.n || 3}-junction loop${el.alpha ? `, α = ${el.alpha}` : ""}`, "sl small", "end");
    } else if (el.kind === "nanowire") {
      jjV(qx0, nodeY, botY); S("circle", { cx: qx0, cy: (nodeY + botY) / 2, r: 14, class: "sw" });
      line(qx0 - 34, (nodeY + botY) / 2, qx0 - 16, (nodeY + botY) / 2); text(qx0 - 38, (nodeY + botY) / 2 + 4, "gate", "sl small", "end");
    }
  });
  // Shunt capacitor.
  part("shunt", () => {
    capV(qx0 + SP, nodeY, botY, !t.core.shunt.stated);
    text(qx0 + SP + 16, (nodeY + botY) / 2 - 2, "CΣ", "sl sym", "start");
    text(qx0 + SP + 16, (nodeY + botY) / 2 + 14, t.core.shunt.stated ? words(t.core.shunt.geometry) : "geometry not stated", t.core.shunt.stated ? "sl small" : "sl ns", "start");
  });
  // Superinductance of a fluxonium.
  if (t.core.superL) part("superL", () => {
    const x = qx0 + 2 * SP;
    if (t.core.superL.kind === "junction_array") arrayV(x, nodeY, botY, t.core.superL.n);
    else { coilV(x, nodeY, botY); text(x + 12, (nodeY + botY) / 2 + 4, `EL (${words(t.core.superL.kind)})`, "sl small", "start"); }
  });
  // Floating qubit: the second island couples to ground through its own capacitance.
  const mid = qx0 + SP / 2;
  part("ground", () => {
    if (t.core.ground === "floating") { capV(mid, botY, SCH.rail, true); text(mid + 16, botY + 30, "second island to ground", "sl small", "start"); }
    else if (!t.core.ground) { line(mid, botY, mid, SCH.rail, true); notStated(mid + 4, SCH.rail - 6, "grounded or floating: not stated"); }
  });
  ground(80, SCH.rail); line(30, SCH.rail, SCH.W - 30, SCH.rail);
  // Qubit parameters.
  const qp = [pv("f01_GHz", "GHz") && `f01 ${pv("f01_GHz", "GHz")}`, pv("anharmonicity_MHz", "MHz") && `α ${pv("anharmonicity_MHz", "MHz")}`,
    pv("EJ_GHz", "GHz") && `EJ ${pv("EJ_GHz", "GHz")}`, pv("EC_MHz", "MHz") && `EC ${pv("EC_MHz", "MHz")}`, pv("EL_GHz", "GHz") && `EL ${pv("EL_GHz", "GHz")}`,
    pv("EJ_EC_x", "") && `EJ/EC ${pv("EJ_EC_x", "")}`].filter(Boolean);
  part("qubit", () => {
    qp.slice(0, 4).forEach((s, i) => mark(qx0 - 46, 22 + i * 15, s, "start"));
    text((qx0 + qRight) / 2, nodeY - 12, words(t.type), "sl title");
  });
  // The qubit's charge dipole: between its two islands when it floats, between its island and ground when grounded.
  // Every capacitive line (drive, readout) couples to the qubit through this dipole, so each attaches to one end of it.
  if (t.core.dipole) part("dipole", () => {
    const ax = qx0 + (el.kind === "loop" ? SP * 0.72 : SP / 2), y2 = t.core.ground === "grounded" ? SCH.rail - 4 : botY - 4;   // between the junction and the capacitor
    S("line", { x1: ax, y1: nodeY + 6, x2: ax, y2, class: "sw dipole", "marker-start": "url(#schArrow)", "marker-end": "url(#schArrow)" });
    text(ax, nodeY + 22, "dipole", "sl dip");
    text(qx0 - 6, nodeY + 14, t.core.ground === "floating" ? "island 1" : "island", "sl small", "end");
    if (t.core.ground === "floating") text(qx0 - 6, botY - 6, "island 2", "sl small", "end");
  });

  // Flux bias. When the qubit has a loop but the record does not say how flux reaches it, a faint dashed coil marks
  // the unknown, with no claim about whether it is a line or a coil.
  const loopX = qx0 - 28, fy = (nodeY + botY) / 2 + 10;
  const fk = t.flux.kind;
  if (fk !== "none") part("flux", () => {
    if (fk === "on_chip_line" || fk === "line_and_coil") { coilV(loopX - 30, fy, fy + 44); ground(loopX - 30, fy + 44); text(loopX - 42, fy + 26, "flux line, M", "sl small", "end"); }
    if (fk === "global_coil" || fk === "line_and_coil") { S("circle", { cx: loopX - 30, cy: fy - 22, r: 8, class: "sw" }); S("circle", { cx: loopX - 30, cy: fy - 22, r: 2, class: "sw fill" }); text(loopX - 44, fy - 18, "B from a coil", "sl small", "end"); }
    if (fk === "unknown") { S("circle", { cx: loopX - 30, cy: fy + 10, r: 12, class: "sw dash" }); text(loopX - 30, fy + 15, "Φ", "sl sym ns-sym"); text(loopX - 46, fy + 14, "flux bias not stated", "sl ns", "end"); }
  });

  // Drive. When the record does not say how the qubit is driven, a faint dashed port stands in for it.
  const dk = t.drive.kind;
  part("drive", () => {
    if (dk === "dedicated" || dk === "dedicated_shared") {
      port(46, nodeY, "drive"); capH(62, qx0 - 40, nodeY);
      text(96, nodeY - 18, dk === "dedicated_shared" ? "shared drive line" : `drive line${t.drive.filter && t.drive.filter !== "none" ? ` (${words(t.drive.filter)} filter)` : ""}`, "sl small");
    } else if (!t.drive.stated) {
      S("rect", { x: 30, y: nodeY - 12, width: 32, height: 24, rx: 3, class: "sw dash" }); capH(62, qx0 - 40, nodeY, true);
      notStated(80, nodeY - 18, "drive not stated");
    } else S("rect", { x: 30, y: nodeY - 12, width: 32, height: 24, rx: 3, class: "hit-only" });   // driven another way (caption): a target for its card
  });

  // Qubit to readout coupling.
  const cx1 = qRight + 40, cx2 = qRight + 84, rx1 = cx2, ro = t.readout;
  const gtxt = pv("g_qr_MHz", "MHz");
  part("qcoupling", () => {
    if (ro.qubitCoupling.kind === "inductive") { coilV(cx1 + 10, nodeY, nodeY + 40); coilV(cx2 - 10, nodeY, nodeY + 40); text((cx1 + cx2) / 2, nodeY + 58, "M", "sl sym"); }
    else if (ro.qubitCoupling.kind === "galvanic") line(cx1, nodeY, cx2, nodeY);
    else capH(cx1, cx2, nodeY, !ro.qubitCoupling.stated);
    // Next to a cavity or lumped box the label ends at the coupler, clear of the box.
    const boxed = /cavity|lumped/.test(ro.resonator.kind || "");
    text(boxed ? cx2 - 4 : (cx1 + cx2) / 2, nodeY - 34, ro.qubitCoupling.stated ? (gtxt ? `g ${gtxt}` : "Cg") : "coupling not stated", ro.qubitCoupling.stated ? (gtxt ? "sl val" : "sl small") : "sl ns", boxed ? "end" : "middle");
  });

  // Readout element.
  const rk = ro.resonator.kind;
  const room = (ro.filter && ro.filter.kind !== "feedline_filter" ? 102 : 0) + (ro.port.kind === "reflection" ? 40 : 0);
  const rx2 = rx1 + Math.max(110, 170 - room);
  // A quarter-wave with a capacitive (or unstated) coupling to a non-hanger port gets that coupling routed over its
  // open end, so its label moves right to leave room.
  const q4cap = rk === "cpw_quarter_wave" && ro.port.kind !== "hanger" && !["inductive", "mixed", "pin"].includes(ro.feedCoupling.kind);
  part("resonator", () => {
    if (!ro.resonator.known) { S("rect", { x: rx1, y: nodeY - 22, width: rx2 - rx1, height: 44, rx: 4, class: "sw dash" }); notStated((rx1 + rx2) / 2, nodeY + 4, "readout not stated"); }
    else if (/^cpw|stripline|microstrip/.test(rk)) {
      S("rect", { x: rx1, y: nodeY - 7, width: rx2 - rx1, height: 14, rx: 2, class: "sw tl" });
      text((rx1 + rx2) / 2 + (q4cap ? 26 : 0), nodeY - 16, { cpw_quarter_wave: "λ/4 CPW resonator", cpw_half_wave: "λ/2 CPW resonator", stripline: "stripline resonator", microstrip: "microstrip resonator" }[rk] || "CPW resonator", "sl small");
      if (!{ cpw_quarter_wave: 1, cpw_half_wave: 1, stripline: 1, microstrip: 1 }[rk]) text((rx1 + rx2) / 2, nodeY - 30, "λ/4 or λ/2 not stated", "sl ns");
      if (rk === "cpw_quarter_wave") { line(rx2, nodeY, rx2 + 8, nodeY); ground(rx2 + 8, nodeY); }   // shorted end
      drawEnvelope(rk, rx1, rx2, nodeY, ro.feedCoupling.kind, [rx2 + 8, nodeY + 28]);
    } else if (rk === "lumped_lc") {
      S("rect", { x: rx1 + 30, y: nodeY - 26, width: 110, height: 150, rx: 6, class: "sw dash" });
      line(rx1, nodeY, rx2, nodeY); coilV(rx1 + 60, nodeY, nodeY + 110); capV(rx1 + 110, nodeY, nodeY + 110);
      line(rx1 + 60, nodeY + 110, rx1 + 110, nodeY + 110); line(rx1 + 85, nodeY + 110, rx1 + 85, SCH.rail);
      text(rx1 + 85, nodeY + 140, "lumped LC resonator", "sl small");
    } else if (/cavity/.test(rk)) {
      S("rect", { x: rx1, y: nodeY - 40, width: rx2 - rx1, height: 170, rx: 18, class: "sw cavity" });
      line(rx1, nodeY, rx1 + 50, nodeY); coilV(rx1 + 60, nodeY, nodeY + 100); capV(rx1 + 110, nodeY, nodeY + 100);
      line(rx1 + 50, nodeY, rx1 + 110, nodeY); line(rx1 + 60, nodeY + 100, rx1 + 110, nodeY + 100); line(rx1 + 85, nodeY + 100, rx1 + 85, SCH.rail);
      // Two short lines, clear of an input coupler that enters the cavity from above near its right side.
      text(rx1 + 14, nodeY - 22, rk === "cavity_3d_coaxial" ? "coaxial" : rk === "cavity_3d_rectangular" ? "rectangular" : "", "sl small", "start");
      text(rx1 + 14, nodeY - 8, "3D cavity", "sl small", "start");
      if (ro.cavities) notes.push(`The qubit also has ${ro.cavities} separate readout cavit${ro.cavities > 1 ? "ies" : "y"}. The cavity drawn is the one in the record.`);
    } else {
      // "none" (read out some other way) or "other": a labelled box, so the coupler does not dangle.
      S("rect", { x: rx1, y: nodeY - 22, width: rx2 - rx1, height: 44, rx: 4, class: "sw dash" });
      text((rx1 + rx2) / 2, nodeY + 4, rk === "none" ? "no readout resonator" : `readout: ${words(rk)}`, "sl small");
    }
    const rtxt = [pv("f_readout_GHz", "GHz") && `f_r ${pv("f_readout_GHz", "GHz")}`, pv("kappa_MHz", "MHz") && `κ ${pv("kappa_MHz", "MHz")}`,
      pv("chi_MHz", "MHz") && `χ ${pv("chi_MHz", "MHz")}`, pv("two_chi_MHz", "MHz") && `2χ ${pv("two_chi_MHz", "MHz")}`].filter(Boolean);
    const lumpedOr3D = rk === "lumped_lc" || /cavity/.test(rk || "");
    const envRow = QVSchematic.envelopeEnds(rk) ? 14 : 0;   // the envelope's end labels sit just under the bar
    rtxt.forEach((s, i) => mark(lumpedOr3D ? rx2 + 4 : rx1 + 54, (lumpedOr3D ? nodeY + 40 : nodeY + 28 + envRow) + i * 15, s, lumpedOr3D ? "start" : "middle"));
  });

  // Readout to the line, filter and port.
  let ox = rx2 + (rk === "cpw_quarter_wave" ? 30 : 14);   // clear of a quarter-wave's grounded end
  const fc = ro.feedCoupling;
  if (ro.port.kind === "hanger") {
    const fy2 = 212, indC = fc.kind === "inductive" || fc.kind === "mixed";
    const tapX = tapAt(rk, indC, rx1, rx2);
    part("fcoupling", () => {
      hangerTap(tapX, nodeY + 7, fy2, fc.kind, fc.stated);
      text(tapX + 14, (nodeY + fy2) / 2, fc.stated ? words(fc.kind) : "coupling not stated", fc.stated ? "sl small" : "sl ns", "start");
    });
    part("port", () => {
      hangerFeed(tapX, fy2, fc.kind, rx1 + 20, SCH.W - 50);
      port(rx1 + 4, fy2, "P1"); port(SCH.W - 34, fy2, "P2");
      text((rx1 + SCH.W - 50) / 2 + 30, fy2 + 20, ro.filter ? `feedline${ro.filter.kind === "feedline_filter" ? " (acts as Purcell filter)" : ` (with a ${words(ro.filter.kind)} Purcell filter on the line, not drawn)`}` : "feedline, measured in transmission", "sl small");
    });
  } else {
    const c2 = ox + 40, q4 = rk === "cpw_quarter_wave";
    part("fcoupling", () => {
      if (fc.kind === "inductive" || fc.kind === "mixed") {
        // Mutual inductance at the current antinode: for a quarter-wave that is the shorted end, so the first coil hangs
        // from that end's wire to ground, and the second coil, in the port line, also returns to ground.
        if (q4) line(rx2 + 10, nodeY, ox + 6, nodeY); else line(rx2, nodeY, ox + 6, nodeY);
        coilV(ox + 6, nodeY, nodeY + 40); ground(ox + 6, nodeY + 40); coilV(c2 - 6, nodeY, nodeY + 40); ground(c2 - 6, nodeY + 40);
        text((ox + c2) / 2, nodeY + 26, "M", "sl sym");
      }
      else if (fc.kind === "pin") { line(ox, nodeY, c2, nodeY); S("rect", { x: ox + 8, y: nodeY - 5, width: 22, height: 10, class: "sw" }); text((ox + c2) / 2, nodeY - 12, "pin", "sl small"); }
      else if (q4) {
        // A capacitor couples at a voltage antinode, the open end of a quarter-wave (the qubit's side), so the port line
        // is routed from there over the resonator to the chain on the right.
        const tx = rx1 + 10, ty = nodeY - 46;
        capV(tx, ty, nodeY - 7, !fc.stated); line(tx, ty, c2, ty); line(c2, ty, c2, nodeY);
      }
      else { line(rx2, nodeY, ox, nodeY); capH(ox, c2, nodeY, !fc.stated); }
      if (!fc.stated && fc.kind !== "pin") text((ox + c2) / 2, nodeY + 26, "not stated", "sl ns");
    });
    ox = c2;
    if (ro.filter && ro.filter.kind !== "feedline_filter") part("filter", () => {
      S("rect", { x: ox + 6, y: nodeY - 22, width: 96, height: 44, rx: 6, class: "sw filter" });
      line(ox, nodeY, ox + 6, nodeY); text(ox + 54, nodeY - 2, "Purcell filter", "sl small");
      const FT = { shared_quarter_wave: "shared λ/4", shared_half_wave: "shared λ/2", individual_resonator: "one per qubit", stepped_impedance: "stepped impedance", bandpass_other: "band-pass", unspecified: "type not stated" };
      text(ox + 54, nodeY + 14, FT[ro.filter.kind] || words(ro.filter.kind), "sl small");
      ox += 102;
    });
    const px = Math.min(ox + 56, SCH.W - 34);
    part("port", () => {
      line(ox, nodeY, px - 16, nodeY);
      if (ro.port.kind === "reflection") { S("circle", { cx: px - 34, cy: nodeY, r: 11, class: "sw" }); path(`M${px - 40},${nodeY - 3} a6,6 0 1 1 6,9`, false, "arrow"); port(px, nodeY, "P"); notes.push("Readout is measured in reflection through one port (a circulator separates the incoming and reflected signals)."); }
      else if (ro.port.kind === "inline_transmission") {
        port(px, nodeY, "out");
        const ix = ro.filter && ro.filter.kind !== "feedline_filter" ? ox - 50 : ro.threeD ? rx2 - 24 : rx1 + 110;   // the filter's input, else the resonator's
        port(ix - 44, nodeY - 66, "in"); line(ix - 28, nodeY - 66, ix, nodeY - 66); capV(ix, nodeY - 66, ro.filter && ro.filter.kind !== "feedline_filter" ? nodeY - 22 : nodeY - 7);
        notes.push("Readout is measured in transmission, from the input port to the output port.");
      }
      else if (ro.port.stated) port(px, nodeY, "P");
      else { S("rect", { x: px - 16, y: nodeY - 12, width: 32, height: 24, rx: 3, class: "sw dash" }); notStated(px - 20, nodeY + 46, "port not stated"); }
    });
  }
  // Drive through the readout path.
  if ((dk === "dedicated" || dk === "dedicated_shared") && t.core.dipole)
    notes.push(t.core.ground === "floating"
      ? "The drive line couples to island 1 only. A charge drive excites the qubit through the difference of its couplings to the two islands, the two ends of the dipole; a line coupled equally to both would not drive it."
      : "The drive line couples to the island, the end of the dipole that is not grounded.");
  if ((dk === "cavity_port" || dk === "readout_cavity_port") && t.readout.threeD)
    notes.push("In a 3D cavity the drive reaches the qubit through the cavity field, which couples to the antenna's dipole when the antenna lies along that field.");
  const DRIVE = { through_feedline: "The qubit is driven through the feedline, with the readout.", through_readout_resonator: "The qubit is driven through its readout resonator.",
    cavity_port: "The qubit is driven through a cavity port.", readout_cavity_port: "The qubit is driven through the readout cavity's port." };
  if (DRIVE[dk]) notes.push(DRIVE[dk]);
  if (t.coupler) notes.push(`Neighbouring qubits couple (${words(t.coupler.kind)}), not drawn here.`);
  if (t.sharing > 1) notes.push(`${t.sharing} qubits share each readout resonator.`);
  svg.notes = notes;
  svg.partGroups = groups;
  return svg;

  // ---------------- resonator-only device
  function drawResonatorOnly(t) {
    const y = 110, x1 = 220, x2 = 520, k = t.resonator.kind, cavityLike = /coaxial|rectangular|cylindrical|elliptical|cavity|lumped/.test(k);
    ground(80, SCH.rail); line(30, SCH.rail, SCH.W - 30, SCH.rail);
    part("resonator", () => {
      if (k === "lumped_lc") {
        S("rect", { x: x1 + 70, y: y - 30, width: 140, height: 150, rx: 6, class: "sw dash" });
        coilV(x1 + 110, y, y + 110); capV(x1 + 170, y, y + 110); line(x1 + 110, y, x1 + 170, y); line(x1 + 110, y + 110, x1 + 170, y + 110); line(x1 + 140, y + 110, x1 + 140, SCH.rail);
        text(x1 + 140, y - 38, `lumped LC (${[t.lumped.inductor && words(t.lumped.inductor) + " inductor", t.lumped.capacitor && words(t.lumped.capacitor) + " capacitor"].filter(Boolean).join(", ") || "elements not stated"})`, "sl small");
      } else if (/coaxial|rectangular|cylindrical|elliptical|cavity/.test(k)) {
        S("rect", { x: x1, y: y - 40, width: x2 - x1, height: 170, rx: 18, class: "sw cavity" });
        coilV(x1 + 120, y, y + 100); capV(x1 + 180, y, y + 100); line(x1 + 120, y, x1 + 180, y); line(x1 + 120, y + 100, x1 + 180, y + 100); line(x1 + 150, y + 100, x1 + 150, SCH.rail);
        text((x1 + x2) / 2, y - 48, { coaxial_quarter_wave: "coaxial λ/4 cavity", rectangular_3d: "rectangular 3D cavity", cylindrical_3d: "cylindrical 3D cavity", elliptical_srf: "elliptical SRF cavity cell" }[k] || "3D cavity", "sl small");
      } else {
        S("rect", { x: x1, y: y - 7, width: x2 - x1, height: 14, rx: 2, class: "sw tl" });
        text((x1 + x2) / 2, y - 16, k === "cpw_quarter_wave" ? "λ/4 CPW resonator" : k === "cpw_half_wave" ? "λ/2 CPW resonator" : k === "stripline" ? "stripline resonator" : "CPW resonator", "sl small");
        if (!["cpw_quarter_wave", "cpw_half_wave", "stripline"].includes(k)) text((x1 + x2) / 2, y - 30, "λ/4 or λ/2 not stated", "sl ns");
        if (k === "cpw_quarter_wave") { line(x2, y, x2 + 10, y); line(x2 + 10, y, x2 + 10, SCH.rail); }
        drawEnvelope(k, x1, x2, y, t.coupling.kind, [x2 + 10, y + 30]);
      }
      const fr = pv("f_res_GHz", "GHz"); if (fr) mark(cavityLike ? x2 + 14 : (x1 + x2) / 2, cavityLike ? y + 60 : y + 32, `f ${fr}`, cavityLike ? "start" : "middle");
    });
    const fy = 212, indC = t.coupling.kind === "inductive";
    if (t.port.kind === "hanger") {
      const tapX = tapAt(k, indC, x1, x2);
      part("coupling", () => hangerTap(tapX, y + 7, fy, t.coupling.kind, t.coupling.stated));
      part("port", () => {
        hangerFeed(tapX, fy, t.coupling.kind, 70, SCH.W - 70);
        port(54, fy, "P1"); port(SCH.W - 54, fy, "P2");
        text(SCH.W / 2, fy + 20, `feedline, measured in transmission${t.perFeedline ? `, ${t.perFeedline} resonators per line` : ""}`, "sl small");
      });
    } else if (t.port.kind === "reflection") {
      part("coupling", () => { line(x2, y, x2 + 60, y); S("rect", { x: x2 + 8, y: y - 5, width: 22, height: 10, class: "sw" }); });
      part("port", () => { port(x2 + 90, y, "P"); text(x2 + 50, y - 14, "reflection", "sl small"); });
    } else if (t.port.kind === "inline_transmission") {
      part("coupling", () => { line(120, y, x1, y); line(x2, y, SCH.W - 120, y); });
      part("port", () => { port(104, y, "in"); port(SCH.W - 104, y, "out"); });
    } else {
      part("coupling", () => { line(x2, y, x2 + 40, y, true); capH(x2 + 40, x2 + 80, y, true); });
      part("port", () => { S("rect", { x: x2 + 104, y: y - 12, width: 32, height: 24, rx: 3, class: "sw dash" }); notStated(SCH.W / 2, fy, "coupling and port not stated"); line(x2 + 80, y, x2 + 104, y, true); });
    }
  }
}

// Where the record states each quantity of a device: the data_location of its current measurements and per-device
// series, for the explain cards (the parameter sheet keeps the values but merges their sources).
function schematicWhere(key, devId, quantity) {
  if (!key) return [];
  const locs = [...(QV.meas || []).filter(r => r.citekey === key && r.device_id === devId && r.quantity === quantity).map(r => r.data_location),
    ...(QV.points || []).filter(r => r.citekey === key && r.device_id === devId && r.quantity === quantity && r.status === "current").map(r => r.data_location)];
  return [...new Set(locs.filter(Boolean))];
}

// The figure for a paper page: the schematic drawn at the card's width (panned sideways on a phone), a legend that
// counts the parts the record does not state with a toggle for their labels, and an explain card on every element.
// A transmission-line resonator gets a toggle between its voltage and current standing-wave envelopes.
function schematicFigure(d, key) {
  let env = "V", showNS = false;
  const t = QVSchematic.topology(d);
  if (!t) return null;
  const c = QVSchematic.completeness(t);
  const P = QVSchematic.parts(t);
  const faint = new Set([...P.filter(p => !p.stated).map(p => p.key), ...c.missing.map(m => QVSchematic.MISSING_PART[m]).filter(Boolean)]);
  const rkind = t.kind === "qubit" ? t.readout.resonator.kind : t.resonator.kind;
  const hasEnv = !!QVSchematic.envelopeEnds(rkind);
  const rows = key ? QV.params.filter(r => r.citekey === key && r.device_id === d.id) : [];
  const block = t.kind === "qubit" ? d.qubit : d.resonator;
  const blockWhere = block && block.data_location;
  // How the record states an element's kind, from the topology.
  const recorded = k => {
    if (t.kind === "resonator") return { resonator: t.resonator.stated && t.resonator.kind, coupling: t.coupling.kind, port: t.port.kind }[k];
    const ro = t.readout;
    return { junction: d.qubit?.junction_config, shunt: t.core.shunt.geometry, superL: t.core.superL?.kind, ground: d.qubit?.ground_connection || (t.core.groundStated ? t.core.ground : null),
      drive: t.drive.kind, flux: t.flux.stated && t.flux.kind, qcoupling: ro.qubitCoupling.kind, resonator: ro.resonator.stated && ro.resonator.kind,
      fcoupling: ro.feedCoupling.stated && ro.feedCoupling.kind, filter: ro.filter?.kind, port: ro.port.kind }[k] || null;
  };
  const valueText = col => {
    const vs = rows.map(r => r[col]).filter(x => x !== "" && x != null).map(Number).filter(Number.isFinite);
    if (!vs.length) return null;
    const lo = Math.min(...vs), hi = Math.max(...vs), [label, unit] = PARAM_LABELS[col] || [col, ""];
    return `${label} ${lo === hi ? fmt(lo) : `${fmt(lo)} to ${fmt(hi)}`}${unit ? " " + unit : ""}${vs.length > 1 ? ` (${vs.length} qubits)` : ""}`;
  };
  const cardHtml = (p, svg) => {
    const info = QVSchematic.partInfo(p.key, t) || { name: p.key, what: "", why: "" };
    const out = [`<b>${esc(info.name)}</b>`, `<span class="sch-row cv-learn">${esc(info.what)}</span>`];
    if (faint.has(p.key)) out.push(`<span class="sch-row sch-ns">Not stated in the record. Drawn faint and dashed as a placeholder, not a guess.</span>`);
    else {
      const r = recorded(p.key);
      if (r && typeof r === "string") out.push(`<span class="sch-row tip-muted">Recorded as ${esc(words(r).replace(/ unspecified$/, ", exact kind not stated"))}${blockWhere ? `<span class="cv-research">, ${esc(blockWhere)}</span>` : ""}</span>`);
    }
    for (const col of p.values) {
      const v = valueText(col);
      if (!v) continue;
      const where = schematicWhere(key, d.id, col.replace(/_(GHz|MHz|us|fF|x|mK|percent)$/, ""));
      out.push(`<span class="sch-row tip-model">${esc(v)}${where.length ? `<span class="cv-research tip-muted"> · ${esc(where.slice(0, 3).join("; "))}${where.length > 3 ? ` and ${where.length - 3} more` : ""}</span>` : ""}</span>`);
    }
    if (p.key === "resonator" && svg.envelopeNote) out.push(`<span class="sch-row tip-muted">${esc(svg.envelopeNote)}</span>`);
    if (info.why) out.push(`<span class="sch-row cv-learn"><span class="sch-k">Coherence</span> ${esc(info.why)}</span>`);
    return out.join("");
  };

  const fig = h("figure.sketch-fig.schematic-fig", {});
  const scroll = h("div.sch-scroll", {});
  const host = h("div.sch-host", {}, scroll);
  const bind = attachTip(host);
  let svg = null, budget = null;
  const render = () => {
    const next = circuitSchematic(d, { key, envelope: env });
    next.classList.toggle("show-ns", showNS);
    next.setAttribute("role", "group");
    for (const p of P) {
      const grp = next.partGroups[p.key];
      if (!grp || !grp.childNodes.length) continue;
      if (faint.has(p.key)) grp.classList.add("ns-part");
      const info = QVSchematic.partInfo(p.key, t);
      bind(grp, cardHtml(p, next), `${info ? info.name : p.key}${faint.has(p.key) ? ", not stated" : ""}`);
    }
    if (svg) scroll.replaceChild(next, svg); else scroll.append(next);
    svg = next;
    addHitAreas(svg);
    tintSchematic(svg, budget);
  };
  render();
  // The loss budget of a qubit (model values), with the elements its channels belong to tinted on the drawing.
  const loss = t.kind === "qubit" && key ? lossPanel(d, key, b => { budget = b; tintSchematic(svg, b); }) : null;

  const envBtn = which => h("button.chip", { type: "button", "aria-pressed": String(env === which), "data-env": which,
    title: which === "V" ? "Where the voltage is largest a capacitor couples best" : "Where the current is largest a coil (mutual inductance) couples best",
    onclick: () => { if (env === which) return; env = which; render();
      fig.querySelectorAll(".sch-env-toggle .chip").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.env === env))); } }, which === "V" ? "voltage |V|" : "current |I|");
  const toggle = hasEnv ? h("div.chips.sch-env-toggle", { role: "group", "aria-label": "Standing-wave envelope" },
    h("span.small.muted", {}, "Envelope along the resonator"), envBtn("V"), envBtn("I")) : null;
  const nsBtn = c.missing.length ? h("button.chip.sch-ns-toggle", { type: "button", "aria-pressed": "false",
    onclick: e => { showNS = !showNS; svg.classList.toggle("show-ns", showNS); e.currentTarget.setAttribute("aria-pressed", String(showNS)); } }, "Show unstated parts") : null;
  const legend = h("div.sch-legend.small", {},
    h("span.sch-key", {}, h("i.sch-sw.solid", { "aria-hidden": "true" }), "stated in the record"),
    c.missing.length ? h("span.sch-key", {}, h("i.sch-sw.faint", { "aria-hidden": "true" }),
      `faint and dashed, not stated in the record (${c.missing.length} of ${c.total} parts: ${c.missing.join(", ")})`) : h("span.sch-key", {}, `All ${c.total} parts are stated`),
    nsBtn,
    h("span.muted.sch-hint", {}, "Hover over, tap or Tab to any part to see what it is."));
  fig.append(...[host, legend, toggle, loss,
    svg.notes?.length ? h("ul.schematic-notes.small", {}, svg.notes.map(n => h("li", {}, n))) : null,
    h("figcaption.small.muted", {}, `Circuit schematic drawn from the record, signal running left to right. Values next to elements are stored parameters, ranges span the device's ${t.kind === "qubit" ? "qubits" : "resonators"}.`,
      hasEnv ? ` The faint curve along the resonator is the standing-wave envelope of the stated resonator kind (${rkind === "cpw_quarter_wave" ? "λ/4, open end on the left, short on the right" : "λ/2, open at both ends"}), a textbook mode shape, not a stored value.` : "")].filter(Boolean));
  return fig;
}

// Thin strokes are hard to point at, so each element also gets a transparent rectangle over its bounding box, added once
// the drawing is on the page (a bounding box needs layout). The rectangles sit in one layer under the drawing, the
// smallest on top, so a stroke or label always reaches its own element first and a large element (the ground rail,
// a cavity) never covers a small one. A rectangle passes its pointer events on to its element.
function addHitAreas(svg, tries = 0) {
  if (!svg.isConnected) { if (tries < 120) requestAnimationFrame(() => addHitAreas(svg, tries + 1)); return; }
  if (svg.querySelector(".sch-hits")) return;
  const layer = svgEl("g", { class: "sch-hits", "aria-hidden": "true" });
  const boxes = [];
  svg.querySelectorAll(".sch-el").forEach(grp => {
    let b; try { b = grp.getBBox(); } catch { return; }
    if (b.width || b.height) boxes.push({ grp, b });
  });
  boxes.sort((p, q) => q.b.width * q.b.height - p.b.width * p.b.height).forEach(({ grp, b }) => {
    const r = svgEl("rect", { x: b.x - 5, y: b.y - 5, width: b.width + 10, height: b.height + 10, class: "sch-hit", "data-for": grp.dataset.part });
    for (const type of ["mouseenter", "mouseleave", "click"])
      r.addEventListener(type, e => { if (type === "click") e.stopPropagation(); grp.dispatchEvent(new MouseEvent(type, { bubbles: type === "click" })); });
    layer.append(r);
  });
  const first = svg.querySelector(":scope > g");
  svg.insertBefore(layer, first);
}

// ---------------- loss budget under the schematic (model values from stored inputs, never stored)
// Each modelled channel has a colour (the site's categorical series tokens) and the schematic element it belongs to.
const LOSS_COLOR = { purcell: "var(--series-2)", dielectric: "var(--series-4)" };
const LOSS_SHORT = { purcell: "Purcell (readout resonator)", dielectric: "Dielectric (surfaces)", flux: "Flux line", junction: "Junction" };
const cvMode = () => (window.CV && CV.mode ? CV.mode() : "research");

// The loss-budget inputs of each qubit of a device: its parameter-sheet row, whether the record states a Purcell filter
// (on the device or the sub-device), whether it has an on-chip flux line, its stored surface participation, and the
// stored surface loss tangent of the device (QVSchematic.pickSurfaceTan).
function lossInputs(d, key) {
  const q = d.qubit || {};
  const sub = Object.fromEntries((QV.subDevices || []).filter(s => s.citekey === key && s.device_id === d.id).map(s => [s.label, s]));
  const tanRows = (QV.meas || []).filter(m => m.citekey === key && m.device_id === d.id && m.quantity === "tan_delta");
  const tan = QVSchematic.pickSurfaceTan(tanRows);
  const yes = v => v === true || v === "1" || v === "True" || v === "true";
  return QV.params.filter(r => r.citekey === key && r.device_id === d.id).map(r => {
    const s = sub[r.label] || {};
    const p = Number(s.p_MS) > 0 ? { value: Number(s.p_MS), kind: "p_MS" } : Number(s.spr) > 0 ? { value: Number(s.spr), kind: "spr" } : null;
    return { ...r, purcellFilter: yes(q.purcell_filter) || !!q.purcell_filter_type || yes(s.purcell_filter),
      fluxLine: q.flux_bias === "on_chip_line" || q.flux_bias === "line_and_coil", participation: p,
      tanSurface: tan ? { value: Number(tan.value), statistic: tan.statistic, where: tan.data_location, notes: tan.notes } : null };
  });
}

// Wait for layout (a bounding box needs it), then run fn.
function afterLayout(el, fn, tries = 0) {
  if (el.isConnected) fn(); else if (tries < 120) requestAnimationFrame(() => afterLayout(el, fn, tries + 1));
}

// Tint the schematic element of each modelled channel, stronger for a larger share of the measured decay rate.
function tintSchematic(svg, budget) {
  afterLayout(svg, () => {
    svg.querySelectorAll(".sch-tint").forEach(e => e.remove());
    if (!budget) return;
    for (const c of budget.computed) {
      if (!c.consistent) continue;
      const grp = svg.querySelector(`.sch-el[data-part="${c.part}"]`);
      if (!grp) continue;
      // The box of the element's drawn geometry, without its labels, so the tint sits on the element itself.
      const boxes = [...grp.children].filter(e => e.tagName !== "text" && !e.classList.contains("sch-tint")).map(e => { try { return e.getBBox(); } catch { return null; } }).filter(x => x && (x.width || x.height));
      if (!boxes.length) continue;
      const x0 = Math.min(...boxes.map(q => q.x)), y0 = Math.min(...boxes.map(q => q.y));
      const b = { x: x0, y: y0, width: Math.max(...boxes.map(q => q.x + q.width)) - x0, height: Math.max(...boxes.map(q => q.y + q.height)) - y0 };
      const a = 0.08 + 0.3 * (c.share ?? 0.3);
      grp.insertBefore(svgEl("rect", { x: b.x - 8, y: b.y - 8, width: b.width + 16, height: b.height + 16, rx: 8, class: "sch-tint",
        style: `fill: ${LOSS_COLOR[c.key]}; fill-opacity: ${a.toFixed(2)}; stroke: ${LOSS_COLOR[c.key]}; stroke-opacity: 0.8` }), grp.firstChild);
    }
  });
}

// The loss panel of a device: a qubit picker when it has several, the dot plot of measured T1 against each modelled limit
// on a log axis, what is not modelled and why, the "How this is computed" fold (Research) and, in Learn mode, a plain
// explanation and a prediction to make before the plot shows. onBudget(budget) tints the schematic.
function lossPanel(d, key, onBudget) {
  const rows = lossInputs(d, key).map(r => ({ r, b: QVSchematic.lossBudget(r) }));
  const useful = rows.filter(x => x.b.computed.length);
  if (!rows.length) return null;
  const box = h("section.sch-loss", { "aria-label": "Loss budget" });
  const answered = new Set();
  let pick = useful.length ? rows.indexOf(useful[0]) : 0;
  const label = x => x.r.label || d.id;
  const where = q => schematicWhere(key, d.id, q).slice(0, 2).join("; ");
  // Three significant figures, times in µs up to 1000 and in ms or s above.
  const v = (x, u) => (u === "µs" && x >= 1e6 ? `${fmt(x / 1e6, 1)} s` : u === "µs" && x >= 1e3 ? `${fmt(x / 1e3, 1)} ms` : `${fmt(x, 1)}${u ? " " + u : ""}`);

  const render = () => {
    const { r, b } = rows[pick];
    const learnWait = cvMode() === "learn" && b.answer && !answered.has(pick);
    onBudget(learnWait ? null : b);
    const head = h("div.sch-loss-head", {}, h("h4", {}, "Where the energy goes"),
      h("span.sch-model-tag", {}, "model values from stored inputs"),
      rows.length > 1 ? h("label.small", {}, "Qubit ", h("select", { onchange: e => { pick = Number(e.target.value); render(); } },
        rows.map((x, i) => h("option", { value: i, selected: i === pick }, `${label(x)}${x.b.computed.length ? "" : " (no model inputs)"}`)))) : null);
    const lead = h("p.small.cv-learn", {}, "A qubit loses energy through several channels at once, and their decay rates add up (1/T1 is the sum of 1/T1 of every channel). ",
      "Each limit below is the T1 one channel alone would allow. A limit close to the measured T1 is the channel that dominates. A measured T1 far below every modelled limit means most of the loss comes from something the record does not let us model.");
    // Predict first (Learn): which channel limits T1?
    let predict = null;
    if (b.answer) {
      const opts = [...b.computed.filter(c => c.consistent).map(c => [c.key, LOSS_SHORT[c.key]]), ["other", "Something not modelled here"]];
      const fb = h("p.small.sch-feedback", { "aria-live": "polite" });
      const verdict = () => {
        const lim = b.limiting;
        const together = Math.round(100 * (1 - b.rest)), others = b.computed.filter(c => c.consistent).length > 1;
        return b.answer === "other"
          ? `Measured T1 is ${v(b.T1_us, "µs")} and the shortest modelled limit is ${v(lim.T1_us, "µs")}. The modelled channels ${others ? "together " : ""}explain ${together} % of the decay rate, so the largest part (${Math.round(100 * b.rest)} %) comes from loss not modelled here, such as surface defects or quasiparticles.`
          : `${LOSS_SHORT[b.answer]}. Its modelled limit, ${v(lim.T1_us, "µs")}, alone explains ${Math.round(100 * lim.share)} % of the measured decay rate (T1 ${v(b.T1_us, "µs")}), more than any other channel${others && together > Math.round(100 * lim.share) ? ` (the modelled channels together explain ${together} %)` : ""}.${Math.round(100 * b.rest) > 0 ? ` Loss not modelled here explains the remaining ${Math.round(100 * b.rest)} %.` : ""}`;
      };
      if (answered.has(pick)) fb.textContent = verdict();
      predict = h("div.sch-predict.cv-learn", {}, h("p.small", {}, h("b", {}, "Predict first. "), `Which channel do you think limits the T1 of ${label(rows[pick])}?`),
        h("div.chips", { role: "group", "aria-label": "Your prediction" }, opts.map(([k, name]) => h("button.chip", { type: "button",
          onclick: () => { answered.add(pick); render(); box.querySelector(".sch-feedback").textContent = (k === b.answer ? "Yes. " : "Not quite. ") + verdict(); } }, name))),
        fb);
    }
    // The dot plot: measured T1, each computed limit, and the limit the paper states (stored), on one log axis.
    const marks = [
      ...(b.T1_us > 0 ? [{ name: "Measured T1", val: b.T1_us, cls: "meas", note: "stored" }] : []),
      ...b.computed.map(c => ({ name: `${LOSS_SHORT[c.key]} limit`, val: c.T1_us, cls: c.key, note: c.consistent ? "model" : "model, does not hold here", color: LOSS_COLOR[c.key] })),
      ...(b.statedPurcell_us > 0 ? [{ name: "Purcell limit stated by the paper", val: b.statedPurcell_us, cls: "stated", note: "stored" }] : []),
    ];
    let plot = null;
    if (marks.length) {
      const lv = marks.map(m => Math.log10(m.val));
      const lo = Math.floor(Math.min(...lv) - 0.15), hi = Math.ceil(Math.max(...lv) + 0.15);
      const pos = x => `${(100 * (Math.log10(x) - lo) / (hi - lo)).toFixed(2)}%`;
      const ticks = []; for (let e = lo; e <= hi; e++) ticks.push(10 ** e);
      const tickTxt = x => (x >= 1e6 ? `${x / 1e6} s` : x >= 1e3 ? `${x / 1e3} ms` : `${x} µs`);
      const tLine = b.T1_us > 0 ? h("i.sch-t1-line", { style: `left:${pos(b.T1_us)}`, "aria-hidden": "true" }) : null;
      plot = h("div.sch-loss-bar", { role: "img", "aria-label": marks.map(m => `${m.name} ${v(m.val, "µs")} (${m.note})`).join(", ") },
        marks.map(m => h("div.sch-row", { title: `${m.name}: ${v(m.val, "µs")} (${m.note})` },
          h("span.sch-row-name", {}, m.color ? h("i.sch-dot-key", { style: `background:${m.color}` }) : null, m.name, h("small.muted", {}, ` ${m.note}`)),
          h("span.sch-track", {}, tLine && m.cls !== "meas" ? tLine.cloneNode() : null,
            h("i.sch-dot", { class: `sch-dot ${m.cls}`, style: `left:${pos(m.val)}${m.color ? `;background:${m.color}` : ""}` })),
          h("span.sch-row-val", {}, v(m.val, "µs")))),
        h("div.sch-row.sch-axis", { "aria-hidden": "true" }, h("span.sch-row-name.small.muted", {}, "log scale"),
          h("span.sch-track", {}, ticks.map(x => h("span.sch-tick", { style: `left:${pos(x)}` }, tickTxt(x)))), h("span", {})));
    }
    const tintKey = b.computed.some(c => c.consistent) ? h("p.small.sch-tint-key", {}, "Tint on the schematic shows where the modelled loss goes. ",
      b.computed.filter(c => c.consistent).map(c => h("span.sch-key", {}, h("i.sch-dot-key", { style: `background:${LOSS_COLOR[c.key]}` }),
        `${LOSS_SHORT[c.key]}, ${Math.round(100 * c.share)} % of the measured decay rate`)), " Stronger tint means a larger share.") : null;
    const missing = b.channels.filter(c => !(c.T1_us > 0));
    const notModelled = missing.length ? h("p.small.muted", {}, h("b", {}, "Not modelled for this qubit. "),
      missing.map(c => `${LOSS_SHORT[c.key]} needs ${c.missing.join(" and ")}.`).join(" ")) : null;
    const notes = b.computed.flatMap(c => c.notes.map(n => h("li", {}, `${LOSS_SHORT[c.key]}. ${n}`)));
    // How it is computed (Research): formulas, inputs with their locations, references.
    const how = b.computed.map(c => {
      const I = c.inputs;
      if (c.key === "purcell") return h("li", {}, h("b", {}, "Purcell. "),
        "T1 = Δ² / (2π κ g²), the leading-order rate κ (g/Δ)² with Δ = f01 − f_r, all frequencies over 2π (Houck et al., PRL 101, 080502 (2008), Koch et al., PRA 76, 042319 (2007)). ",
        `Inputs f01 ${v(I.f01_GHz, "GHz")} (${where("f01")}), f_r ${v(I.f_readout_GHz, "GHz")} (${where("f_readout")}), κ ${v(I.kappa_MHz, "MHz")} (${where("kappa")}), `,
        c.via === "g" ? `g ${v(I.g_MHz, "MHz")} (${where("g_qr")}). ` : `g ${v(I.g_MHz, "MHz")} computed from the transmon dispersive shift χ = g²α / (Δ(Δ + α)) with χ ${v(I.chi_MHz, "MHz")} (${where(r.chi_MHz ? "chi" : "two_chi")}) and α ${v(I.alpha_MHz, "MHz")} (${where("anharmonicity")}). `,
        `Δ = ${v(I.delta_MHz, "MHz")}, g/Δ = ${fmt(I.g_over_delta)}, so T1 = ${v(c.T1_us, "µs")}.`);
      return h("li", {}, h("b", {}, "Dielectric. "),
        "T1 = 1 / (2π f01 p tanδ), the participation model 1/Q = p tanδ (Wenner et al., APL 99, 113513 (2011), Wang et al., APL 107, 162601 (2015)). ",
        `Inputs f01 ${v(I.f01_GHz, "GHz")}, ${I.p_kind === "p_MS" ? "metal-substrate participation p_MS" : "surface participation"} ${fmt(I.p)} (sub-device ${r.label}), tanδ ${fmt(I.tan_delta)} (${r.tanSurface.where}, ${r.tanSurface.statistic.replace(/_/g, " ")}: ${r.tanSurface.notes}). `,
        `So Q = ${fmt(I.Q)} and T1 = ${v(c.T1_us, "µs")}.`);
    });
    const fold = how.length ? h("details.sch-how.cv-research", {}, h("summary", {}, "How this is computed"), h("ul.small", {}, how),
      h("p.small.muted", {}, "Model values are computed in your browser from the stored inputs and are never stored. A limit more than 20 % below the measured T1 cannot hold, so it is shown but left out of the tint and the shares.")) : null;
    box.replaceChildren(...[head, lead, predict,
      b.computed.length ? null : h("p.small.muted", {}, "The record does not have the inputs for any modelled channel of this qubit."),
      learnWait ? h("p.small.muted.cv-learn", {}, "Make your prediction to see the limits.") : plot,
      learnWait ? null : tintKey, notes.length && !learnWait ? h("ul.small.sch-loss-notes", {}, notes) : null, notModelled, fold].filter(Boolean));
  };
  render();
  if (window.CV && CV.onMode) CV.onMode(render);
  return box;
}
