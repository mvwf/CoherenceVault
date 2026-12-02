// Coherence Vault website, #/fablab: how superconducting qubit chips and Josephson junctions are made, for students.
//   1. A template process, drawn as a cross-section that builds up step by step, filled in with what one paper
//      recorded at each step and how common each choice is across Coherence Vault.
//   2. Shadow-evaporated junctions (Dolan bridge, Manhattan) and overlap junctions, with the evaporation geometry live.
//   3. From the room-temperature resistance of a junction to EJ, EC and the qubit frequency (fab-engine.js and
//      levels-engine.js), with the junction values, spreads and aging that Coherence Vault papers report.
// The drawings are schematic and not to scale. Computed values are shown as model values and never stored.
"use strict";

// Three significant figures for every number this page prints (core.js fmt(v, d) gives d + 2).
const f3 = v => fmt(v, 1);

const FL_STEPS = [
  { id: "substrate", title: "Substrate and cleaning", sec: "substrate",
    text: "A wafer of high-resistivity silicon or sapphire is cleaned (solvents, piranha, HF to remove the native oxide, sometimes an anneal) because every residue left at this interface will host lossy two-level systems." },
  { id: "film", title: "Base superconducting film", sec: "base_film",
    text: "A thin superconducting film (Al, Nb, Ta, TiN) is deposited over the whole wafer by sputtering, evaporation or molecular-beam epitaxy. Temperature, pressure and phase decide the grain structure and the oxide that later forms on top." },
  { id: "litho", title: "Lithography", sec: "patterning", field: "lithography",
    text: "Resist is spun on and exposed with light (laser writer, stepper, contact mask) or an electron beam, then developed, so it covers the parts of the film that will stay." },
  { id: "etch", title: "Etch the circuit", sec: "patterning", field: "etch",
    text: "The film is etched where the resist is open: wet acids, chlorine or fluorine plasmas. This defines the capacitor pads, resonators, feedline and ground plane. Etch damage and residues at the new edges are a known loss channel." },
  { id: "strip", title: "Strip the resist", sec: "post_treatment",
    text: "The resist is removed with solvents or an oxygen plasma, leaving the patterned film. The gap between two pads is where the junction will go." },
  { id: "jjlitho", title: "Junction lithography", sec: "junction", field: "lithography",
    text: "For shadow-evaporated junctions a bilayer resist is written with an electron beam: a thick bottom layer that develops faster (an undercut) and a thin top layer that can form a free-standing bridge or narrow trenches." },
  { id: "dep1", title: "First electrode", sec: "junction", field: "deposition",
    text: "Aluminum is evaporated at an angle. The undercut lets the tilted beam land on the substrate shifted from the opening in the top resist. An argon ion clean first removes the native oxide of the base film where the junction leads must make contact." },
  { id: "oxid", title: "Oxidation: the tunnel barrier", sec: "junction", field: "oxidation",
    text: "Oxygen, pure or mixed with argon, is let into the chamber for a set pressure and time, either static or flowing. One to two nanometres of AlOx grows on the first electrode. The dose (pressure times time) sets the barrier thickness, and with it the resistance-area product RA, which rises roughly as a power of the dose." },
  { id: "dep2", title: "Second electrode", sec: "junction", field: "method",
    text: "Aluminum is evaporated again from the opposite angle. Where it lands on the oxidized first electrode, the overlap is the Josephson junction. The resistance-area product divided by this area gives the junction resistance Rn = RA / A, and so EJ." },
  { id: "liftoff", title: "Lift-off and bandage", sec: "junction", field: "bandage",
    text: "The resist and the aluminum on top of it are dissolved away. Some processes add a bandage layer after an ion clean to make a clean galvanic contact between the junction leads and the base film." },
  { id: "post", title: "Post-processing", sec: "post_treatment", field: "steps",
    text: "Final cleans or treatments (solvents, oxygen ash, BOE or HF dips, anneals) remove resist residue and amorphous oxides from the surfaces, which are the main hosts of two-level-system loss." },
  { id: "package", title: "Dicing and packaging", sec: "packaging",
    text: "The wafer is diced into chips, which are glued or clamped into a sample box (copper or aluminum), wire-bonded to its connectors, and shielded from magnetic fields and infrared light before cooling down." },
];

const FL_METHODS = {
  dolan: { name: "Dolan bridge", text: "A free-standing resist bridge splits the opening. Two evaporations from opposite angles each pass beside the bridge, and their shadows meet under it. The overlap width is 2 h tan θ − b." },
  manhattan: { name: "Manhattan (cross-type)", text: "Two orthogonal trenches in a thick resist. The first evaporation runs along one trench, at an angle steep enough that the other trench's walls shadow its floor, and the second runs along the other. The junction is where the two lines cross, w1 × w2, which makes it less sensitive to resist thickness." },
  overlap: { name: "Overlap with bandage", text: "The two electrodes come from two separate lithography steps. Between them the wafer leaves vacuum, so the native oxide of the first electrode is ion-milled away before the barrier is grown in situ. No suspended resist is needed, which suits optical lithography and wafer-scale fabrication." },
};

// A schematic cross-section of the chip after step `upto` of FL_STEPS.
// Draw the strips of a line-of-sight deposition (QVFab.lineOfSight). X and Y map model coordinates (y up) to the
// SVG, k scales a thickness. under(strip) gives extra outward offset, so a second layer sits on the first.
// A group clipped to a rectangle, so a deposit traced past the edge of a drawing does not show.
function clipGroup(svg, x, y, w, hh) {
  const id = `flc${Math.random().toString(36).slice(2, 9)}`, defs = svgEl("defs", {}), cp = svgEl("clipPath", { id });
  cp.append(svgEl("rect", { x, y, width: w, height: hh })); defs.append(cp); svg.append(defs);
  const g = svgEl("g", { "clip-path": `url(#${id})` }); svg.append(g);
  return g;
}
function drawDeposit(svg, res, { X, Y, k = 1, fill, stroke, under = () => 0, onlyKept = false, cls = "" }) {
  res.strips.forEach(st => {
    if (onlyKept && st.on !== "floor" && st.on !== "solid-wall") return;
    const th = Math.max(1.2, st.thick * k), off = under(st) * k;
    let a;
    if (st.face === "top") { if (st.x1 - st.x0 <= 0) return; a = { x: X(st.x0), y: Y(st.y1) - off - th, width: X(st.x1) - X(st.x0), height: th }; }
    else {
      if (st.y1 - st.y0 <= 0) return;
      const x = X(st.x0), w = th;
      a = { x: st.face === "left" ? x - off - w : x + off, y: Y(st.y1), width: w, height: Y(st.y0) - Y(st.y1) };
    }
    svg.append(svgEl("rect", { ...a, fill, stroke: stroke || "none", "stroke-width": stroke ? 0.6 : 0, class: `fl-dep ${cls} fl-dep-${st.on}` }));
  });
}
// How much of one layer's metal sits where, from its strips: metal = strip length times film thickness.
function depositShares(res) {
  const m = { floor: 0, top: 0, wall: 0 };
  res.strips.forEach(st => { const len = st.face === "top" ? st.x1 - st.x0 : st.y1 - st.y0; if (len > 0) m[st.on === "solid-wall" ? "floor" : st.on] += len * st.thick; });
  const tot = m.floor + m.top + m.wall || 1;
  return { ...m, tot, fFloor: m.floor / tot, fTop: m.top / tot, fWall: m.wall / tot, wallOfOpening: m.wall / ((m.wall + m.floor) || 1) };
}
// Where layer b sits on layer a: if a coated the same face, b starts a's thickness further out.
const stackOn = a => st => (a.strips.some(q => q.edge === st.edge && (st.face === "top" ? q.x1 > st.x0 && q.x0 < st.x1 : q.y1 > st.y0 && q.y0 < st.y1)) ? a.strips.find(q => q.edge === st.edge).thick : 0);

function processSection(upto, d, method) {
  const f = d?.fabrication || {};
  const M = filmColor(f.base_film?.material || d?.base_metal || "Al"), S = substrateColor(f.substrate?.material || d?.substrate || "Si");
  const AL = "#eef1f4", OX = "#ff4d9d", R1 = "#8a5bb8", R2 = "#c79be8";
  const alStroke = { stroke: "#5fb4ff", "stroke-width": 1.2 };
  const W = 640, H = 230, base = 168, film = 12;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "fl-section", role: "img", "aria-label": `Cross-section after step ${upto + 1}: ${FL_STEPS[upto].title}` });
  const R = (x, y, w, hh, fill, extra = {}) => svg.append(svgEl("rect", { x, y, width: w, height: hh, fill, ...extra }));
  const T = (x, y, txt, cls = "fl-lbl", anchor = "middle") => svg.append(svgEl("text", { x, y, "text-anchor": anchor, class: cls }, txt));
  const at = id => upto >= FL_STEPS.findIndex(s => s.id === id);
  R(0, 0, W, H, "var(--rx-bg-2, #0b1024)");
  if (at("package")) {
    R(10, 30, W - 20, H - 40, "#7a5236", { rx: 10, opacity: 0.85 });
    R(30, 50, W - 60, H - 70, "var(--rx-bg-2, #0b1024)", { rx: 6 });
    T(W / 2, 24, `${words(f.packaging?.enclosure_material || "sample box")}`, "fl-lbl small");
  }
  const sx = at("package") ? 60 : 20, sw = at("package") ? W - 120 : W - 40;
  R(sx, base, sw, H - base - (at("package") ? 22 : 8), S, { rx: 2 });
  T(sx + 8, H - (at("package") ? 32 : 16), f.substrate?.material ? `${niceMaterial(words(f.substrate.material))} substrate` : "substrate", "fl-lbl small", "start");
  const padL = [sx, 270], padR = [370, sx + sw];   // the two capacitor pads after etching, gap 270..370
  // Base film: whole wafer, then patterned.
  if (at("film")) {
    if (at("etch")) { R(padL[0], base - film, padL[1] - padL[0], film, M); R(padR[0], base - film, padR[1] - padR[0], film, M); }
    else R(sx, base - film, sw, film, M);
    T(sx + 8, base + 14, f.base_film?.material ? `${f.base_film.material} film${f.base_film.thickness_nm ? ", " + f3(f.base_film.thickness_nm) + " nm" : ""}` : "base film", "fl-lbl small", "start");
  }
  // Circuit resist (litho, etch).
  if (at("litho") && !at("strip")) {
    R(padL[0], base - film - 16, padL[1] - padL[0], 16, R1, { opacity: 0.85 }); R(padR[0], base - film - 16, padR[1] - padR[0], 16, R1, { opacity: 0.85 });
    T(320, base - film - 22, "resist, opened by lithography", "fl-lbl small");
  }
  if (at("etch") && !at("strip")) [300, 320, 340].forEach(x => svg.append(svgEl("path", { d: `M${x} 70 v${base - 80}`, class: "fl-arrow" })));
  // Junction resist from jjlitho until liftoff. Dolan and double-angle processes use a bilayer with an undercut (and a
  // bridge for Dolan). A Manhattan junction uses one thick resist with two crossing trenches; this cut runs along trench 1,
  // and trench 2 crosses it at the centre (x 300 to 340).
  const jjL = 252, jjR = 388, hB = 44, hT = 8, yB = base - hB, bridge = method === "dolan", manh = method === "manhattan";
  const cross = [300, 340];
  const now = id => upto === FL_STEPS.findIndex(s => s.id === id);
  if (at("jjlitho") && !at("liftoff")) {
    if (manh) {
      R(sx, yB - film - hT, jjL - sx, hB + hT, R1, { opacity: 0.85 }); R(jjR, yB - film - hT, sx + sw - jjR, hB + hT, R1, { opacity: 0.85 });
      T(150, yB - film - 20, "thick resist, cut along trench 1 (trench 2 crosses at the centre)", "fl-lbl small");
    } else {
      R(sx, yB - film, jjL - 18 - sx, hB, R1, { opacity: 0.8 }); R(jjR + 18, yB - film, sx + sw - jjR - 18, hB, R1, { opacity: 0.8 });
      R(sx, yB - film - hT, jjL - sx, hT, R2); R(jjR, yB - film - hT, sx + sw - jjR, hT, R2);
      if (bridge) R(312, yB - film - hT, 16, hT, R2);
      T(110, yB - film - 14, method === "overlap" ? "resist for the second electrode (schematic: overlap junctions use two lithography steps)" : bridge ? "bilayer resist with undercut and bridge" : "bilayer resist with undercut", "fl-lbl small");
    }
  }
  // Junction electrodes, deposited by line of sight through the resist (QVFab.lineOfSight). The beam lands on whatever
  // it meets first: the top resist, the sidewalls, the bridge, and the floor. Only the metal on the floor stays;
  // everything on the resist leaves with it at lift-off. The angle is illustrative: the records give the method, not
  // the tilt, so the drawing says so.
  const ANG = 35, tAl = 5, mdl = y => base - y;
  const ext = 400;   // the resist and wafer continue past the drawing; traced past it, clipped at its edge
  const ground = [{ x: sx - ext, y: -(H - base), w: sw + 2 * ext, h: H - base, kind: "substrate" },
    { x: padL[0], y: 0, w: padL[1] - padL[0], h: film, kind: "film" }, { x: padR[0], y: 0, w: padR[1] - padR[0], h: film, kind: "film" },
    { x: sx - ext, y: 0, w: padL[0] - sx + ext, h: film, kind: "film" }, { x: padR[1], y: 0, w: ext, h: film, kind: "film" }];
  const geo = manh
    ? [...ground, { x: sx - ext, y: film, w: jjL - sx + ext, h: hB + hT, kind: "resist" }, { x: jjR, y: film, w: sx + sw - jjR + ext, h: hB + hT, kind: "resist" }]
    : [...ground,
      { x: sx - ext, y: film, w: jjL - 18 - sx + ext, h: hB, kind: "resist" }, { x: jjR + 18, y: film, w: sx + sw - jjR - 18 + ext, h: hB, kind: "resist" },
      { x: sx - ext, y: film + hB, w: jjL - sx + ext, h: hT, kind: "resist" }, { x: jjR, y: film + hB, w: sx + sw - jjR + ext, h: hT, kind: "resist" },
      ...(bridge ? [{ x: 312, y: film + hB, w: 16, h: hT, kind: "resist" }] : [])];
  const dep1 = QVFab.lineOfSight(geo, ANG, { t: tAl, xa: sx, xb: sx + sw });
  let dep2;
  if (manh) {
    // The second evaporation runs along trench 2, perpendicular to this cut. Seen in this plane it arrives straight
    // down; the walls of trench 1 shadow its floor everywhere except where trench 2 crosses, so on the floor it lands
    // only in the crossing. (Its metal on the walls of trench 2 lies out of this plane.)
    const v = QVFab.lineOfSight(geo, 0, { t: tAl, xa: sx, xb: sx + sw });
    // Everything that is not resist (substrate and base film alike) receives it only inside the crossing.
    const onResist = st => st.on === "top" || st.on === "wall";
    dep2 = { strips: v.strips.filter(onResist).concat(v.strips.filter(st => !onResist(st) && st.face === "top")
      .map(st => ({ ...st, x0: Math.max(st.x0, cross[0]), x1: Math.min(st.x1, cross[1]) })).filter(st => st.x1 > st.x0)) };
  } else dep2 = QVFab.lineOfSight(geo, -ANG, { t: tAl, xa: sx, xb: sx + sw });
  const depG = clipGroup(svg, sx, 0, sw, H);
  const drawOpts = { X: x => x, Y: mdl, k: 1, onlyKept: at("liftoff") };
  const tan = Math.tan(ANG * Math.PI / 180);
  // Of the metal that falls through the openings, how much reaches the floor (stays) and how much the sidewalls
  // (lifted off). One denominator for every caption; the metal on the resist top depends only on how much resist the
  // drawing shows, so it is not given as a share.
  const through = sh => `${Math.round((1 - sh.wallOfOpening) * 100)} % of what falls through the opening reaches the floor and stays, ${Math.round(sh.wallOfOpening * 100)} % coats the resist sidewalls`;
  if (at("dep1")) {
    if (now("dep1")) [-1, 1].forEach(k => svg.append(svgEl("path", { d: `M${250 + k * 22 - 120 * tan} ${yB - 120} L${250 + k * 22} ${yB - film - hT}`, class: "fl-beam" })));
    drawDeposit(depG, dep1, { ...drawOpts, fill: AL, stroke: "#5fb4ff" });
    if (now("dep1")) T(W / 2, 22, `First Al, tilted ${ANG}° (illustrative angle${manh ? ", along trench 1" : ""}): ${through(depositShares(dep1))}. The metal on the resist top is lifted off too.`, "fl-lbl small");
  }
  if (at("oxid")) {
    // The oxygen reaches every exposed surface of the first layer, on the resist as well as on the floor.
    drawDeposit(depG, { strips: dep1.strips.map(st => ({ ...st, thick: 0.4 })) }, { ...drawOpts, fill: OX, under: st => dep1.strips.find(q => q.edge === st.edge)?.thick || 0, k: 1 });
    if (now("oxid")) {
      T(W / 2, 22, "AlOx grows on all of the first aluminum, about 1 nm; only the part under the second layer becomes the barrier", "fl-lbl small");
      for (let i = 0; i < 10; i++) svg.append(svgEl("circle", { cx: 280 + (i * 37) % 80, cy: 60 + (i * 23) % 50, r: 3, class: "fl-o2" }));
    }
  }
  if (at("dep2")) {
    if (now("dep2")) {
      if (manh) {   // the beam comes along trench 2, out of the page: drawn as the usual symbol for an arrow towards the reader
        svg.append(svgEl("circle", { cx: 320, cy: yB - 70, r: 9, class: "fl-beam-dot" }));
        svg.append(svgEl("circle", { cx: 320, cy: yB - 70, r: 2.5, class: "fl-beam-dot fill" }));
      } else [-1, 1].forEach(k => svg.append(svgEl("path", { d: `M${390 + k * 22 + 120 * tan} ${yB - 120} L${390 + k * 22} ${yB - film - hT}`, class: "fl-beam" })));
    }
    const below = stackOn(dep1);
    drawDeposit(depG, dep2, { ...drawOpts, fill: "#c9ced4", stroke: "#5fb4ff", under: st => below(st) + 0.6 });
    // The junction: where the second layer lands on the oxidised first layer on the floor.
    const f1 = dep1.strips.filter(q => q.on === "floor"), f2 = dep2.strips.filter(q => q.on === "floor");
    f1.forEach(a => f2.forEach(b2 => { if (a.edge !== b2.edge) return; const lo = Math.max(a.x0, b2.x0), hi = Math.min(a.x1, b2.x1);
      if (hi - lo > 2) svg.append(svgEl("rect", { x: lo, y: mdl(a.y1) - 14, width: hi - lo, height: 16, class: "fl-jj" })); }));
    if (now("dep2")) {
      T(W / 2, 22, manh ? "Second Al runs along trench 2 (out of this plane, ⊙): on the floor it lands only where the trenches cross"
        : `Second Al from the opposite side: ${through(depositShares(dep2))}`, "fl-lbl small");
      T(W / 2, 38, manh ? "The junction is the crossing of the two lines, w1 × w2" : "Junctions form wherever the second layer lands on the first on the floor", "fl-lbl small");
    }
  }
  if (at("liftoff") && !at("post")) T(W / 2, 22, "Lift-off: the resist dissolves and takes the aluminum on its top and sidewalls with it", "fl-lbl small");
  if (at("liftoff")) {
    // Where the leads on the floor end, next to each pad. A bandage is a conformal film over the step: it lies on the
    // pad, runs down the edge of the base film and onto the lead, after an ion clean of both surfaces.
    const floor = [...dep1.strips, ...dep2.strips].filter(q => q.on === "floor" && q.ri === 0 && q.x1 > q.x0);
    const leftLead = Math.min(...floor.map(q => q.x0)), rightLead = Math.max(...floor.map(q => q.x1));
    const gapL = leftLead - padL[1], gapR = padR[0] - rightLead;
    if (f.junction?.bandage || method === "overlap") {
      const t = 4, BAND = "#f0d9a0";
      const band = (padEdge, lead, dir) => {
        const x0 = dir < 0 ? padEdge - 16 : padEdge, reach = dir < 0 ? Math.max(lead + 10, padEdge + t) : Math.min(lead - 10, padEdge - t);
        R(dir < 0 ? padEdge - 16 : padEdge, base - film - t, 16, t, BAND);                                   // on the pad
        R(dir < 0 ? padEdge : padEdge - t, base - film - t, t, film + t, BAND);                              // down the edge
        R(dir < 0 ? padEdge : reach, base - t - tAl, Math.abs(reach - padEdge), t, BAND);                    // onto the lead
        return x0;
      };
      band(padL[1], leftLead, -1); band(padR[0], rightLead, 1);
      T(padL[1] - 10, base - film - 14, "bandage", "fl-lbl small");
    } else if (gapL > 3 || gapR > 3) {
      T(W / 2, 40, "In this one cut the leads stop short of the pads; in the device they run out of the plane and overlap the base film", "fl-lbl small");
    }
  }
  if (at("post") && !at("package")) T(W / 2, 40, (f.post_treatment?.steps || []).map(words).join(" → ") || "final clean", "fl-lbl");
  if (at("package") && f.packaging?.wirebonded !== false)
    [90, W - 90].forEach(x => svg.append(svgEl("path", { d: `M${x} ${base - film} q 0 -60 ${x < W / 2 ? -40 : 40} -70`, class: "fl-bond" })));
  svg.querySelectorAll("text").forEach(t => svg.append(t));     // labels above every layer
  return svg;
}

// Shadow-evaporation geometry for the junction section: side view (Dolan) or top view (Manhattan, overlap).
function junctionGeometry(st) {
  const W = 560, H = 250, svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "fl-section", role: "img", "aria-label": `${FL_METHODS[st.method].name} junction geometry` });
  const R = (x, y, w, hh, fill, extra = {}) => svg.append(svgEl("rect", { x, y, width: w, height: hh, fill, ...extra }));
  const T = (x, y, txt, cls = "fl-lbl", anchor = "middle") => svg.append(svgEl("text", { x, y, "text-anchor": anchor, class: cls }, txt));
  R(0, 0, W, H, "var(--rx-bg-2, #0b1024)");
  const AL1 = "#dfe3e7", AL2 = "#b7bdc5", px = 160;          // pixels per micrometre
  if (st.method === "dolan") {
    // Side view through the bridge, to scale. Both evaporations are traced by line of sight (QVFab.lineOfSight), so the
    // drawing shows every place the aluminum lands, not only the electrodes.
    const base = 214, cx = W / 2, open = 0.9, u = st.u ?? 0.35, tt = 0.07, tAl = st.t ?? 0.03, half = (W - 40) / 2 / px;
    const X = x => cx + x * px, Y = y => base - y * px;
    const far = half + 3;   // the resist continues past the drawing
    const geo = [{ x: -far, y: -0.2, w: 2 * far, h: 0.2, kind: "substrate" },
      { x: -far, y: 0, w: far - open - u, h: st.h, kind: "resist" }, { x: open + u, y: 0, w: far - open - u, h: st.h, kind: "resist" },
      { x: -far, y: st.h, w: far - open, h: tt, kind: "resist" }, { x: open, y: st.h, w: far - open, h: tt, kind: "resist" },
      { x: -st.b / 2, y: st.h, w: st.b, h: tt, kind: "resist" }];
    const d1 = QVFab.lineOfSight(geo, st.theta, { t: tAl, xa: -half, xb: half, n: 1600 }), d2 = QVFab.lineOfSight(geo, -st.theta, { t: tAl, xa: -half, xb: half, n: 1600 });
    R(20, base, W - 40, 0.2 * px, "#3b3848");
    const g = clipGroup(svg, 20, 0, W - 40, H);
    if (!st.liftoff) {
      geo.slice(1).forEach(r => g.append(svgEl("rect", { x: X(r.x), y: Y(r.y + r.h), width: r.w * px, height: r.h * px, fill: r.h === tt ? "#c79be8" : "#8a5bb8", opacity: r.h === tt ? 1 : 0.8 })));
      T(cx, Y(st.h + tt) - 26, `bridge ${f3(st.b)} µm`, "fl-lbl small");
      T(28, Y(st.h / 2), `h = ${f3(st.h)} µm`, "fl-lbl small", "start");
    }
    const k = px * (st.exaggerate ? 3 : 1);
    drawDeposit(g, d1, { X, Y, k, fill: "#7fd3ff", onlyKept: st.liftoff });
    drawDeposit(g, d2, { X, Y, k, fill: "#ff9ad5", under: stackOn(d1), onlyKept: st.liftoff });
    // The junction comes from the traced metal: where the second layer's floor strip overlaps the first's. The simple
    // formula 2 h tan(theta) - b assumes openings wide enough for both shadows; at large angles the openings (and the top
    // resist) clip the strips, so the formula overstates the overlap. The overlaps away from the bridge are the leads'
    // large junctions, in series with the small one; they are marked, not counted.
    const ovs = [];
    d1.strips.filter(a => a.on === "floor" && a.ri === 0).forEach(a => d2.strips.filter(b2 => b2.on === "floor" && b2.ri === 0).forEach(b2 => {
      const lo = Math.max(a.x0, b2.x0), hi = Math.min(a.x1, b2.x1); if (hi - lo > 1e-3) ovs.push([lo, hi]); }));
    const mid = ovs.slice().sort((p, q) => Math.abs((p[0] + p[1]) / 2) - Math.abs((q[0] + q[1]) / 2))[0];
    const central = mid && Math.abs((mid[0] + mid[1]) / 2) < open / 2 ? mid : null;
    const ov = central ? central[1] - central[0] : 0, ovF = QVFab.dolanOverlap(st.h, st.theta, st.b);
    ovs.filter(p => p !== central).forEach(p => g.append(svgEl("rect", { x: X(p[0]), y: base - 2 * tAl * k - 4, width: (p[1] - p[0]) * px, height: 2 * tAl * k + 5, class: "fl-jj-outer" })));
    if (central) svg.append(svgEl("rect", { x: X(central[0]), y: base - 2 * tAl * k - 6, width: ov * px, height: 2 * tAl * k + 8, class: "fl-jj" }));
    svg.traceOverlap = ov;
    if (!st.liftoff) {
      const tn = Math.tan(st.theta * Math.PI / 180);
      [[1, "#7fd3ff"], [-1, "#ff9ad5"]].forEach(([kk, c]) => [-open / 2, open / 2].forEach(xc => {
        const yt = Math.min(st.h + tt + 0.3, (base - 70) / px), xs = xc - kk * (yt - st.h - tt) * tn;
        if (yt > st.h + tt) svg.append(svgEl("path", { d: `M${X(xs)} ${Y(yt)} L${X(xc)} ${Y(st.h + tt)}`, class: "fl-beam", style: `stroke:${c}` }));
      }));
      T(40, 58, "evaporation 1", "fl-lbl small", "start"); T(W - 40, 58, "evaporation 2", "fl-lbl small", "end");
    }
    T(cx, 22, `θ = ±${f3(st.theta)}°   shift h·tanθ = ${f3(QVFab.shadowShift(st.h, st.theta))} µm   junction overlap ${f3(ov)} µm (traced)`, "fl-lbl");
    if (ov > 0 && Math.abs(ovF - ov) > 0.1 * ov) T(cx, 42, `formula 2h·tanθ − b = ${f3(ovF)} µm ignores the finite openings`, "fl-lbl small warn");
    if (ovs.length > 1) T(cx, H - 6, "Dashed boxes: the leads' own large overlaps, in series with the junction under the bridge", "fl-lbl small");
    if (st.liftoff) T(cx, 60, "After lift-off: only the metal that reached the floor is left", "fl-lbl small");
    if (ov <= 0) T(cx, 40, "The shadows do not meet under the bridge: no junction. Tilt more or use a thicker bottom resist.", "fl-lbl warn");
    svg.depShares = [depositShares(d1), depositShares(d2)];
  } else if (st.method === "manhattan") {
    const cx = W / 2, cy = 130, w1 = st.w1 * px, w2 = st.w2 * px, m = QVFab.manhattan(st.h, st.theta, st.w1, st.w2);
    R(40, cy - w1 / 2, W - 80, w1, "#3b3848"); R(cx - w2 / 2, 20, w2, H - 40, "#3b3848");
    T(52, cy - w1 / 2 - 6, `trench 1, ${f3(st.w1)} µm`, "fl-lbl small", "start"); T(cx + w2 / 2 + 6, 52, `trench 2, ${f3(st.w2)} µm`, "fl-lbl small", "start");
    R(40, cy - w1 / 2, W - 80, w1, AL1, { opacity: 0.85 });
    if (!m.shadowsOther1) R(cx - w2 / 2, 20, w2, H - 40, AL1, { opacity: 0.35 });
    R(cx - w2 / 2, 20, w2, H - 40, AL2, { opacity: 0.85 });
    svg.append(svgEl("rect", { x: cx - w2 / 2, y: cy - w1 / 2, width: w2, height: w1, class: "fl-jj" }));
    T(W / 2, H - 6, `junction ${f3(st.w1)} × ${f3(st.w2)} = ${f3(m.area)} µm²   shadow h·tanθ = ${f3(m.shift)} µm`, "fl-lbl");
    svg.querySelectorAll("text").forEach(t => svg.append(t));
    if (!m.shadowsOther1 || !m.shadowsOther2) {
      T(W / 2, 16, "Angle too shallow: a layer also reaches the floor of the other trench,", "fl-lbl warn");
      T(W / 2, 32, "making a stray junction. Tilt more or use a thicker resist.", "fl-lbl warn");
    }
  } else {
    const cx = W / 2, cy = 125, w1 = st.w1 * px, w2 = st.w2 * px;
    R(40, cy - w1 / 2, cx - 40 + w2, w1, AL1);
    R(cx - w2 / 2, 20, w2, cy - 20 + w1 / 2 + 30, AL2, { opacity: 0.9 });
    svg.append(svgEl("rect", { x: cx - w2 / 2, y: cy - w1 / 2, width: w2, height: w1, class: "fl-jj" }));
    R(cx - w2 / 2 - 8, 14, w2 + 16, 24, "#f0d9a0", { opacity: 0.85 }); T(cx, 30, "bandage", "fl-lbl small dark");
    T(cx, H - 18, `junction ${f3(st.w1)} × ${f3(st.w2)} = ${f3(st.w1 * st.w2)} µm²: two lithography steps, ion mill, in-situ oxidation`, "fl-lbl");
  }
  svg.querySelectorAll("text").forEach(t => svg.append(t));
  return svg;
}

// Manhattan junction seen across each trench. The evaporation that runs along a trench looks vertical in its
// cross-section and reaches the floor; the one that runs along the other trench crosses it at theta and, when the
// resist is deep enough (h tan(theta) > w), lands only on the far wall and the resist top, all lifted off.
function manhattanSections(st) {
  const box = h("div.fl-msec");
  [[st.w1, "trench 1", "#7fd3ff", "#ff9ad5"], [st.w2, "trench 2", "#ff9ad5", "#7fd3ff"]].forEach(([w, name, cAlong, cAcross], i) => {
    const W = 400, H = 230, px = Math.min(150, 150 / Math.max(st.h, 0.8)), base = 200, half = W / 2 / px, tAl = 0.03, k = px * 2.5;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "fl-section", role: "img", "aria-label": `Cross-section across ${name}` });
    const R = (x, y, ww, hh, fill, extra = {}) => svg.append(svgEl("rect", { x, y, width: ww, height: hh, fill, ...extra }));
    const T = (x, y, txt, cls = "fl-lbl small", anchor = "middle") => svg.append(svgEl("text", { x, y, "text-anchor": anchor, class: cls }, txt));
    R(0, 0, W, H, "var(--rx-bg-2, #0b1024)");
    const X = x => W / 2 + x * px, Y = y => base - y * px;
    const far = half + 3;
    const geo = [{ x: -far, y: -0.15, w: 2 * far, h: 0.15, kind: "substrate" }, { x: -far, y: 0, w: far - w / 2, h: st.h, kind: "resist" }, { x: w / 2, y: 0, w: far - w / 2, h: st.h, kind: "resist" }];
    R(0, base, W, 0.15 * px, "#3b3848");
    const g = clipGroup(svg, 0, 0, W, H);
    if (!st.liftoff) geo.slice(1).forEach(r => g.append(svgEl("rect", { x: X(r.x), y: Y(r.y + r.h), width: r.w * px, height: r.h * px, fill: "#8a5bb8", opacity: 0.8 })));
    const along = QVFab.lineOfSight(geo, 0, { t: tAl, xa: -half, xb: half }), across = QVFab.lineOfSight(geo, i ? -st.theta : st.theta, { t: tAl, xa: -half, xb: half });
    const first = i ? across : along, second = i ? along : across;
    drawDeposit(g, first, { X, Y, k, fill: i ? cAcross : cAlong, onlyKept: st.liftoff });
    drawDeposit(g, second, { X, Y, k, fill: i ? cAlong : cAcross, under: stackOn(first), onlyKept: st.liftoff });
    const sh = depositShares(across);
    T(W / 2, 16, `Across ${name} (${f3(w)} µm)`, "fl-lbl");
    T(W / 2, 32, `the evaporation along it reaches the floor`, "fl-lbl small");
    T(W / 2, 46, sh.fFloor > 0.001 ? `the other one: ${Math.round(sh.wallOfOpening * 100)} % of what enters hits the wall, ${Math.round((1 - sh.wallOfOpening) * 100)} % the floor` : "the other one lands only on the wall and the top", sh.fFloor > 0.001 ? "fl-lbl small warn" : "fl-lbl small");
    svg.querySelectorAll("text").forEach(t => svg.append(t));
    box.append(h("div.retro-panel.fl-canvas", {}, svg));
  });
  return box;
}

route("fablab", (main, _args, params) => {
  // ---------------------------------------------------------------- part 1: the process of one paper
  const withFab = [];
  QV.sources.forEach(s => (QV.record(s.citekey)?.devices || []).forEach(d => { if (d.fabrication) withFab.push({ key: s.citekey, d }); }));
  const filled = x => Object.values(x.d.fabrication || {}).filter(v => v && typeof v === "object").reduce((a, v) => a + Object.keys(v).length, 0);
  const pickDefault = withFab.slice().sort((a, b) => filled(b) - filled(a))[0];
  let cur = withFab.find(x => x.key === params.get("key") && x.d.id === params.get("dev")) || pickDefault;
  let step = Math.min(FL_STEPS.length - 1, Math.max(0, +params.get("step") || 0));
  const devs = QV.devices.filter(d => d.fab_data_location);
  const tally = col => { const c = {}; devs.forEach(d => (d[col] || "").split("; ").filter(Boolean).forEach(v => { c[v] = (c[v] || 0) + 1; })); return Object.entries(c).sort((a, b) => b[1] - a[1]); };
  const TALLY_COL = { substrate: "fab_substrate_preparation", film: "fab_base_film_deposition", litho: "fab_patterning_lithography", etch: "fab_patterning_etch",
    jjlitho: "fab_junction_lithography", dep1: "fab_junction_deposition", dep2: "fab_junction_method", post: "fab_post_treatment_steps", package: "fab_packaging_enclosure_material" };

  const procBox = h("div.fl-proc");
  // The 3D model and cross-section follow the chosen device, and in "step by step" mode the chosen step.
  let viewerDev = null;
  const viewer = fab3dViewer({ onStep: i => { step = i; drawProc(); procBox.scrollIntoView({ behavior: "smooth", block: "start" }); } });
  const method = () => cur?.d.fabrication?.junction?.method === "manhattan" ? "manhattan" : cur?.d.fabrication?.junction?.method === "overlap" ? "overlap" : "dolan";
  const recordLines = s => {
    const f = cur?.d.fabrication || {};
    const block = f[s.sec];
    if (s.id === "strip") return [h("p.small.muted", {}, "Papers rarely describe the strip separately.")];
    if (!block) return [h("p.small.muted", {}, "Not stated in this paper.")];
    const entries = Object.entries(block).filter(([k, v]) => !["details", "data_location", "source_version"].includes(k) && (!s.field || k === s.field || ["junction"].includes(s.sec) && ["dep1"].includes(s.id) && ["ion_clean", "uhv", "deposition", "tool"].includes(k)));
    const out = entries.length ? [h("dl.fab-dl", {}, entries.flatMap(([k, v]) => [h("dt", {}, fieldLabel(k)), h("dd", {}, fabValue(v))]))] : [h("p.small.muted", {}, "This step is not stated in this paper.")];
    if (block.details && (!s.field || s.id === "oxid" || s.id === "dep2")) out.push(h("p.small.fab-details", {}, block.details));
    return out;
  };
  // When the record patterns the base film by lift-off, the first steps run the other way round (resist first, then
  // the film, then lift-off), so their texts change; the cross-section drawing keeps the etch route.
  const FL_LIFTOFF = {
    film: { title: "Base film by lift-off", text: "In this paper the base film is patterned by lift-off, so the order is reversed: resist is patterned first, the superconducting film (Al, Nb, Ta, TiN) is deposited over it, and dissolving the resist carries away the metal where it is not wanted. The drawing below follows the etch route; read these first steps with the order swapped." },
    litho: { title: "Lithography (lift-off mask)", text: "Resist is spun on and exposed with light or an electron beam, then developed, so it is open where the film will stay, the opposite of an etch mask. An undercut profile helps the solvent reach under the metal later." },
    etch: { title: "Deposit and lift off", text: "The film is deposited over the patterned resist. Dissolving the resist removes the metal on top of it and leaves the circuit where the resist was open. Lift-off edges carry resist residue and thin upturned rims, a known loss channel, which is why etched films are preferred for the lowest loss." },
    strip: { title: "After lift-off", text: "Lift-off has already removed the resist; a solvent or oxygen-plasma clean takes off what is left. The gap between two pads is where the junction will go." },
  };
  const stepFor = i => (cur?.d.fabrication?.patterning?.etch === "liftoff" && FL_LIFTOFF[FL_STEPS[i].id] ? { ...FL_STEPS[i], ...FL_LIFTOFF[FL_STEPS[i].id] } : FL_STEPS[i]);

  // ---- the oxidation dose model, shown next to the oxidation step. RA = RA0 (dose/dose0)^gamma is an empirical teaching
  // model: the reference point and the exponent are inputs, and the curve is never stored. Stored recipes are read
  // from fabrication.junction.oxidation (QVFab.parseOxidation, pressure and time only, the barrier oxidation before any
  // capping step) and plotted only when at least three devices also store an RA or Jc.
  const ox = { logDose: 2, gamma: 0.4, RA0: 800, dose0: 100, torr: false };   // dose in mbar.min internally
  const TORR = QVFab.MBAR_PER_TORR;
  const doseUnit = () => ox.torr ? "Torr·min" : "mbar·min";
  const inUnit = mbarMin => ox.torr ? mbarMin / TORR : mbarMin;
  const recipeRows = (() => {
    const meas = QV.meas.filter(m => (m.quantity === "RA" || m.quantity === "Jc") && Number(m.value) > 0);
    return QV.devices.filter(d => d.fab_junction_oxidation).map(d => {
      const p = QVFab.parseOxidation(d.fab_junction_oxidation);
      const own = meas.filter(m => m.citekey === d.citekey && m.device_id === d.device_id);
      return { citekey: d.citekey, device_id: d.device_id, text: d.fab_junction_oxidation, parsed: p, meas: own };
    });
  })();
  const parsedRows = recipeRows.filter(r => r.parsed);
  // One point per stored RA (or Jc, converted through Ambegaokar-Baratoff at Tc = 1.2 K, a model step) with a parsed dose.
  const dataPoints = parsedRows.flatMap(r => r.meas.map(m => {
    const RA = QVFab.raFromMeasurement(m, 1.2);   // from value_si, so a Jc stored in uA/um² is not read as A/cm²
    return { x: r.parsed.dose_mbar_min, y: RA, citekey: r.citekey, device_id: r.device_id, quantity: m.quantity, value: m.value, unit: m.unit, statistic: m.statistic,
      tip: `<b>${sourceLabel(r.citekey)}</b> · ${r.device_id}<br>${m.quantity} ${m.qualifier || ""}${f3(m.value)} ${m.unit}${m.statistic ? ` (${m.statistic})` : ""}${m.quantity === "Jc" ? "<br>RA from Jc through Ambegaokar-Baratoff at Tc = 1.2 K (model)" : ""}<br>recipe: ${r.text}` };
  }));
  const pointDevices = new Set(dataPoints.map(p => `${p.citekey}/${p.device_id}`));
  function doseModel() {
    const out = h("div");
    const slider = (key, label, min, max, step, show, parse) => {
      const num = h("input", { type: "number", step: "any", value: show(ox[key]), "aria-label": label });
      const rng = h("input", { type: "range", min, max, step, value: ox[key], "aria-label": label });
      rng.addEventListener("input", () => { ox[key] = +rng.value; num.value = show(ox[key]); drawOut(); });
      num.addEventListener("change", () => { const v = parse(+num.value); if (!Number.isFinite(v)) return; ox[key] = Math.min(max, Math.max(min, v)); rng.value = ox[key]; num.value = show(ox[key]); drawOut(); });
      return h("label.lv-slider", {}, h("span", {}, label), rng, num);
    };
    const doseSlider = slider("logDose", `Oxidation dose, pressure × time (${doseUnit()}, log scale)`, -1, 5.5, 0.01, v => +(inUnit(10 ** v)).toPrecision(3), v => Math.log10(v * (ox.torr ? TORR : 1)));
    const gammaSlider = slider("gamma", "Exponent γ (published fits: about 0.3 to 0.5)", 0.1, 1, 0.01, v => v, v => v);
    const refInput = (key, label, min) => { const i = h("input", { type: "number", min, step: "any", value: ox[key], "aria-label": label,
      onchange: e => { const v = +e.target.value; if (v > 0) { ox[key] = v; drawOut(); } else e.target.value = ox[key]; } }); return h("label.lv-slider", {}, h("span", {}, label), i); };
    const ra0 = refInput("RA0", "Reference RA₀ (Ω·µm²), your own calibration point", 1);
    const dose0 = refInput("dose0", "Reference dose₀ (mbar·min)", 1e-3);
    const unitBtn = torr => h("button.chip", { type: "button", "aria-pressed": String(ox.torr === torr), onclick: () => { ox.torr = torr; box.replaceWith(doseModel()); } }, torr ? "Torr·min" : "mbar·min");
    const box = h("div.panel.fl-dose", { style: "margin:12px 0 16px; padding:12px 14px" },
      h("h4", { style: "margin:0 0 6px" }, "Model: oxidation dose and the barrier's RA"),
      h("p.small", {}, "Pressure times time is the oxygen dose. In an empirical model the resistance-area product grows as a power of it, ",
        h("b", {}, "RA = RA₀ (dose / dose₀)^γ"), ", with exponents of roughly 0.3 to 0.5 in published fits. The reference point RA₀ at dose₀ is a calibration of one chamber, not a universal constant, so it is an input here. Everything below is a model for teaching, labelled as such, and never stored."),
      h("div.chips", { style: "margin:6px 0" }, h("span.small.muted", { style: "align-self:center" }, "Dose unit:"), unitBtn(false), unitBtn(true)),
      h("div.filters.lv-controls", {}, doseSlider, gammaSlider, ra0, dose0),
      out);
    function drawOut() {
      const dose = 10 ** ox.logDose, pw = { RA0: ox.RA0, dose0: ox.dose0, gamma: ox.gamma };
      const RA = QVFab.raFromDose(dose, pw);
      const curve = Array.from({ length: 66 }, (_, i) => { const lg = -1 + i * 6.5 / 65, d_ = 10 ** lg; return { x: inUnit(d_), y: QVFab.raFromDose(d_, pw) }; });
      const enough = pointDevices.size >= 3;
      const layers = [{ type: "line", color: "var(--series-1)", label: "model RA(dose)", points: curve },
        { type: "dots", color: "var(--rx-gold, #f5b73c)", r: 6, label: "your dose", points: [{ x: inUnit(dose), y: RA, tip: `model: dose ${f3(inUnit(dose))} ${doseUnit()}, RA ${f3(RA)} Ω·µm²` }] }];
      if (enough) layers.push({ type: "dots", color: "var(--series-2, #e0a72e)", r: 5, label: "Coherence Vault records (stored RA or Jc, stored recipe)", points: dataPoints.map(p => ({ ...p, x: inUnit(p.x) })) });
      const sendRA = () => { cst.RA = +RA.toPrecision(4); chainControls.querySelectorAll('input[aria-label="Barrier RA"]').forEach(i => { i.value = cst.RA; }); drawChain();
        document.getElementById("resistance")?.scrollIntoView({ behavior: "smooth", block: "start" }); };
      out.replaceChildren(
        h("div.fl-flow", { style: "margin:8px 0" },
          h("div.fl-link", {}, h("span", {}, "Dose"), h("b", {}, `${f3(inUnit(dose))} ${doseUnit()}`), h("small", {}, ox.torr ? `${f3(dose)} mbar·min` : `${f3(dose / TORR)} Torr·min`)),
          h("div.fl-link", {}, h("span", {}, "RA (model)"), h("b", {}, `${f3(RA)} Ω·µm²`), h("small", {}, `RA₀ (dose/dose₀)^γ with γ = ${f3(ox.gamma)}`)),
          h("div.fl-link", {}, h("span", {}, "Slope"), h("b", {}, `×${f3(2 ** ox.gamma)} per doubling`), h("small", {}, "doubling the dose multiplies RA by 2^γ"))),
        h("p.small", {}, h("button.secondary", { type: "button", onclick: sendRA }, "Use this RA in the calculator below"), " ",
          h("span.muted", {}, "so the dose runs through Rn, EJ and f01.")),
        h("figure.panel.lv-chart", {}, h("figcaption", {}, h("b", {}, "RA against oxidation dose (model)"), h("br"),
          h("small.muted", {}, enough ? `The line is the empirical power law with your settings. Points are Coherence Vault devices that store both a recipe with pressure and time and an RA or Jc (${pointDevices.size} devices).`
            : `The line is the empirical power law with your settings. Only ${pointDevices.size} device${pointDevices.size === 1 ? "" : "s"} in Coherence Vault store${pointDevices.size === 1 ? "s" : ""} both a recipe with pressure and time and an RA or Jc${pointDevices.size ? ` (${[...pointDevices].join(", ")})` : ""}, too few to plot against the model, so the curve stands alone.`)),
          plot({ xlabel: `oxidation dose (${doseUnit()})`, ylabel: "RA (Ω·µm²)", logx: true, logy: true, height: 280, aspect: 600, legend: enough, zoom: false, layers })),
        h("details", { style: "margin-top:6px" }, h("summary.small", {}, `Stored recipes with a pressure and a time (${parsedRows.length} of ${recipeRows.length} recorded oxidation recipes)`),
          h("p.small.muted", {}, "The dose is pressure × time of the barrier oxidation as the paper states it (capping oxidations left out). It is computed for display from the stored text and is not stored. RA or Jc is listed only when the same device stores one."),
          table(parsedRows.map(r => ({ citekey: r.citekey, device_id: r.device_id, p: r.parsed, dose: inUnit(r.parsed.dose_mbar_min), ra: r.meas, text: r.text })), [
            ["citekey", "Paper", r => paperLink(r.citekey)], ["device_id", "Device"],
            ["p", "Pressure, time (as stated)", r => `${r.p.pressure.value} ${r.p.pressure.unit}, ${r.p.time.value} ${r.p.time.unit}`],
            ["dose", `Dose (${doseUnit()})`, r => f3(r.dose)],
            ["ra", "Stored RA or Jc", r => r.ra.length ? r.ra.map(m => `${m.quantity} ${m.qualifier || ""}${f3(m.value)} ${m.unit}`).join("; ") : h("span.muted", {}, "none")],
            ["text", "Recipe", r => h("small", {}, r.text)]], { limit: 40 })));
    }
    drawOut();
    return box;
  }

  function drawProc() {
    const s = stepFor(step);
    if (cur && viewerDev !== cur) { viewerDev = cur; viewer.setDevice(cur.d, `${sourceLabel(cur.key)} · ${cur.d.id}`); }
    viewer.setStep(step);
    setParams({ key: cur?.key, dev: cur?.d.id, step: step || "", jj: parseHash().params.get("jj") || "" });
    const pick = h("select", { "aria-label": "Paper and device" }, withFab.map(x => h("option", { value: `${x.key}|${x.d.id}`, selected: x === cur }, `${sourceLabel(x.key)} · ${x.d.id} · ${words(x.d.type)}${x.d.base_metal ? " · " + x.d.base_metal : ""}`)));
    pick.addEventListener("change", () => { cur = withFab.find(x => `${x.key}|${x.d.id}` === pick.value); drawProc(); });
    const strip = h("ol.fl-steps", {}, FL_STEPS.map((x, i) => h("li", {}, h("button", { type: "button", class: i === step ? "on" : i < step ? "done" : "", "aria-current": i === step ? "step" : null,
      onclick: () => { step = i; drawProc(); } }, h("span", {}, String(i + 1)), x.title))));
    const counts = TALLY_COL[s.id] ? tally(TALLY_COL[s.id]).slice(0, 6) : [];
    // Previous / Next sit in a fixed row above the drawing, so they stay put while flipping through steps
    // (the text card below changes length from step to step).
    const go = (d, which) => { step = Math.min(FL_STEPS.length - 1, Math.max(0, step + d)); drawProc(); const b = procBox.querySelector(`.fl-nav [data-nav="${which}"]`); (b && !b.disabled ? b : procBox.querySelector(".fl-nav button:not([disabled])"))?.focus({ preventScroll: true });
      // On a small screen the drawing that just changed can sit below the fold: bring it into view.
      const cv = procBox.querySelector(".fl-canvas"), rc = cv?.getBoundingClientRect();
      if (rc && (rc.bottom > innerHeight || rc.top < 0)) cv.scrollIntoView({ behavior: "smooth", block: "nearest" }); };
    const nav = h("div.fl-nav", {},
      h("button.secondary", { type: "button", "data-nav": "prev", disabled: step === 0, onclick: () => go(-1, "prev") }, "← Previous"),
      h("span.fl-nav-pos", { "aria-live": "polite" }, `Step ${step + 1} of ${FL_STEPS.length}`),
      h("button", { type: "button", "data-nav": "next", disabled: step === FL_STEPS.length - 1, onclick: () => go(1, "next") }, "Next step →"));
    procBox.replaceChildren(
      h("div.fl-pick", {}, h("label", {}, "Process of ", pick), h("span.small.muted", {}, `${withFab.length} device entries record their process. `, cur ? paperLink(cur.key) : "")),
      strip,
      nav,
      h("div.fl-stage", {},
        h("div.retro-panel.fl-canvas", {}, processSection(step, cur?.d, method())),
        h("div.fl-card", {},
          h("h3", {}, `${step + 1}. ${s.title}`),
          h("p", {}, s.text),
          h("h4", {}, cur ? `In ${sourceLabel(cur.key)}, ${cur.d.id}` : "In this paper"),
          ...recordLines(s),
          counts.length ? h("div", {}, h("h4", {}, "Across Coherence Vault"), h("div.chips", {}, counts.map(([k, n]) => h("span.chip", {}, `${words(k)} · ${n}`)))) : null)),
      s.id === "oxid" ? doseModel() : null,
      h("p.small.muted", {}, "Schematic cross-section, not to scale. Colours of the film and substrate follow the record. Steps the paper does not describe still show the generic step."));
  }

  // ---------------------------------------------------------------- part 2: junction methods
  const jst = { method: FL_METHODS[params.get("jj")] ? params.get("jj") : method(),   // the chosen device's own method unless the link names one
    h: 0.6, theta: 25, b: 0.15, w1: 0.2, w2: 0.2, u: 0.35, t: 0.03, liftoff: false, exaggerate: true };
  const jjBox = h("div.fl-jjbox");
  const geoOut = h("div");
  // The Dolan area uses the overlap traced in the drawing (junctionGeometry sets jst.ovTraced), not the simple formula.
  const areaUm2 = () => jst.method === "dolan" ? (jst.ovTraced ?? QVFab.dolanOverlap(jst.h, jst.theta, jst.b)) * jst.w1 : jst.w1 * jst.w2;
  const jjSlider = (key, label, min, max, step, unit) => {
    const num = h("input", { type: "number", min, max, step, value: jst[key], "aria-label": label });
    const rng = h("input", { type: "range", min, max, step, value: jst[key], "aria-label": label });
    const set = v => { jst[key] = +v; num.value = v; rng.value = v; drawGeo(); drawChain(); };
    rng.addEventListener("input", () => set(rng.value)); num.addEventListener("change", () => set(num.value));
    return h("label.lv-slider", {}, h("span", {}, `${label}${unit ? " (" + unit + ")" : ""}`), rng, num);
  };
  function drawJJ() {
    const byMethod = {};
    QV.devices.forEach(d => { if (d.fab_junction_method) (byMethod[d.fab_junction_method] ||= new Set()).add(d.citekey); });
    const users = [...(byMethod[jst.method] || [])];
    if (jst.method === "dolan") (byMethod.double_angle || new Set()).forEach(k => users.includes(k) || users.push(k));
    jjBox.replaceChildren(
      h("div.segmented.fl-methods", { role: "radiogroup", "aria-label": "Junction method" }, Object.entries(FL_METHODS).map(([k, m]) =>
        h("button", { type: "button", role: "radio", "aria-checked": String(jst.method === k), onclick: () => { jst.method = k; setParams({ ...Object.fromEntries(parseHash().params), jj: k }); drawJJ(); drawChain(); } }, m.name))),
      h("p", {}, FL_METHODS[jst.method].text),
      h("div.filters.lv-controls", {}, ...(jst.method === "dolan"
        ? [jjSlider("h", "Bottom resist height h", 0.2, 1.2, 0.01, "µm"), jjSlider("theta", "Evaporation angle θ", 0, 60, 0.5, "°"), jjSlider("b", "Bridge width b", 0.05, 0.5, 0.005, "µm"),
          jjSlider("u", "Undercut of the bottom resist", 0.05, 0.6, 0.005, "µm"), jjSlider("t", "Aluminum per layer", 0.01, 0.1, 0.001, "µm"), jjSlider("w1", "Line width", 0.05, 1, 0.005, "µm")]
        : jst.method === "manhattan"
          ? [jjSlider("h", "Resist height h", 0.2, 1.5, 0.01, "µm"), jjSlider("theta", "Evaporation angle θ", 0, 70, 0.5, "°"), jjSlider("w1", "Trench 1 width", 0.05, 0.6, 0.005, "µm"), jjSlider("w2", "Trench 2 width", 0.05, 0.6, 0.005, "µm")]
          : [jjSlider("w1", "Bottom electrode width", 0.1, 2, 0.01, "µm"), jjSlider("w2", "Top electrode width", 0.1, 2, 0.01, "µm")])),
      geoOut,
      h("p.small.muted", {}, `Coherence Vault papers that use this method (${users.length}): `, ...users.slice(0, 18).flatMap((k, i) => [i ? ", " : "", h("a", { href: `#/paper/${encodeURIComponent(k)}`, title: k }, sourceLabel(k))]), users.length > 18 ? " and more" : ""));
    drawGeo();
  }
  function drawGeo() {
    const svg = junctionGeometry(jst);
    const toggles = jst.method === "overlap" ? null : h("div.chips.fl-dep-toggles", {},
      h("button.chip", { type: "button", "aria-pressed": String(!jst.liftoff), onclick: () => { jst.liftoff = false; drawGeo(); } }, "During evaporation"),
      h("button.chip", { type: "button", "aria-pressed": String(jst.liftoff), onclick: () => { jst.liftoff = true; drawGeo(); } }, "After lift-off"),
      jst.method === "dolan" ? h("button.chip", { type: "button", "aria-pressed": String(jst.exaggerate), title: "At true scale a 30 nm film is a hairline", onclick: () => { jst.exaggerate = !jst.exaggerate; drawGeo(); } }, "Film thickness ×3") : null);
    jst.ovTraced = jst.method === "dolan" ? svg.traceOverlap : undefined;
    const sh = svg.depShares;
    // One denominator everywhere: the metal that falls through the openings, split into what reaches the floor (it stays)
    // and what lands on the sidewalls (lifted off). The metal on the resist top depends only on how much resist the
    // drawing shows, so it is not turned into a percentage.
    const bar = (s, name, c) => { const fl = 1 - s.wallOfOpening; return h("div.fl-share", {}, h("span.fl-share-name", {}, name),
      h("span.fl-share-bar", { title: `${Math.round(fl * 100)} % reaches the floor, ${Math.round(s.wallOfOpening * 100)} % lands on sidewalls` },
        h("i.floor", { style: `width:${fl * 100}%;background:${c}` }), h("i.wall", { style: `width:${s.wallOfOpening * 100}%` })),
      h("small", {}, `${Math.round(fl * 100)} % reaches the floor and stays · ${Math.round(s.wallOfOpening * 100)} % on the sidewalls, lifted off`)); };
    geoOut.replaceChildren(toggles || "", h("div.retro-panel.fl-canvas", {}, svg),
      jst.method === "manhattan" ? manhattanSections(jst) : "",
      sh ? h("div.fl-shares", {}, h("p.small", {}, h("b", {}, "Where the aluminum goes. "),
        "Of the metal that falls through the openings, the bars show how much reaches the floor and how much coats the sidewalls of the undercut and the edges of the top resist. All the metal on the resist, top and sidewalls, is removed at lift-off; only the floor metal makes the junction and its leads."),
        bar(sh[0], "Evaporation 1", "#7fd3ff"), bar(sh[1], "Evaporation 2", "#ff9ad5"),
        h("p.small.muted", {}, "Line-of-sight model: a distant source sends a parallel beam, metal sticks where it first lands, a surface tilted to the beam gets a thinner film (t cos θ on the floor, t sin θ on a wall). Film growth that narrows the openings during a deposition is left out.")) : "",
      h("p.small", {}, `Junction area ${f3(areaUm2())} µm²${jst.method === "dolan" ? ", from the traced overlap" : ""}. This area feeds the calculator below.`));
  }

  // ---------------------------------------------------------------- part 3: resistance to EJ and f01
  const cst = { RA: 800, cool: 1.1, Tc: 1.2, C: 80, Rn: 0 };   // Rn > 0: a measured room-temperature Rn overrides RA x area
  const chainBox = h("div.fl-chain");
  const cSlider = (key, label, min, max, step, unit, help) => {
    const num = h("input", { type: "number", min, max, step, value: cst[key], "aria-label": label });
    const rng = h("input", { type: "range", min, max, step, value: cst[key], "aria-label": label });
    const set = v => { cst[key] = +v; num.value = v; rng.value = v; drawChain(false); };
    rng.addEventListener("input", () => set(rng.value)); num.addEventListener("change", () => set(num.value));
    return h("label.lv-slider", { title: help || "" }, h("span", {}, `${label}${unit ? " (" + unit + ")" : ""}`), rng, num);
  };
  const chainControls = h("div.filters.lv-controls", {},
    cSlider("RA", "Barrier RA", 10, 3000, 1, "Ω·µm²", "Resistance-area product, set by the oxidation"),
    cSlider("cool", "Rn(cold) / Rn(room temp.)", 1.0, 1.3, 0.005, "", "The tunnel resistance rises on cooling, typically by 10 to 20 % for Al/AlOx. Set it for your process"),
    h("label.lv-slider", { title: "A probe-station value replaces RA × area. Leave empty to use RA and the junction area above" },
      h("span", {}, "Measured Rn at room temp. (kΩ, optional)"),
      h("input", { type: "number", min: 0, step: 0.01, placeholder: "from RA × area", "aria-label": "Measured Rn at room temperature in kOhm",
        onchange: e => { cst.Rn = +e.target.value > 0 ? +e.target.value * 1e3 : 0; drawChain(false); } })),
    cSlider("Tc", "Electrode Tc", 0.9, 1.6, 0.01, "K", "Critical temperature of the aluminum electrodes, which sets the gap"),
    cSlider("C", "Total capacitance CΣ", 20, 200, 0.5, "fF", "Sets EC = e²/2CΣ"));
  const chainOut = h("div");
  function drawChain() {
    const A = Math.max(areaUm2(), 1e-4);
    const RnRT = cst.Rn > 0 ? cst.Rn : QVFab.rnFromRA(cst.RA, A), RnCold = RnRT * cst.cool;
    const Ic = QVFab.icFromRn(RnCold, cst.Tc), EJ = QVFab.ejGHzFromIc(Ic), EC = QVFab.ecGHzFromC(cst.C);
    const s = QVLevels.transmonSummary(EJ, EC);
    const dF = s.f01 - QVLevels.transmonSummary(EJ / 1.01, EC).f01;   // GHz, f01 shift for Rn 1 % higher
    const box = (label, v, note) => h("div.fl-link", {}, h("span", {}, label), h("b", {}, v), note ? h("small", {}, note) : null);
    const rns = Array.from({ length: 60 }, (_, i) => 1 + i * 0.5);
    const curve = rns.map(r => { const ej = QVFab.ejGHzFromRn(r * 1e3 * cst.cool, cst.Tc); return { x: r, y: QVLevels.transmonSummary(ej, EC).f01 }; });
    chainOut.replaceChildren(
      h("div.fl-flow", {},
        box("Area", `${f3(A)} µm²`, "from the junction above"),
        box("Rn at room temp.", `${f3(RnRT / 1e3)} kΩ`, cst.Rn > 0 ? "your measured value" : "RA / area, what a probe station measures"),
        box("Rn cold", `${f3(RnCold / 1e3)} kΩ`, `× ${f3(cst.cool)}`),
        box("Ic", `${f3(Ic * 1e9)} nA`, `π Δ / 2eRn, Δ = ${f3(QVFab.gap_ueV(cst.Tc))} µeV`),
        box("EJ / h", `${f3(EJ)} GHz`, "Φ0 Ic / 2πh"),
        box("EC / h", `${f3(EC * 1e3)} MHz`, `e² / 2CΣh, CΣ = ${f3(cst.C)} fF`),
        box("EJ / EC", f3(EJ / EC), EJ / EC < 20 ? "below 20: charge noise matters" : EJ / EC < 50 ? "20 to 50: charge dispersion still kHz to MHz" : "transmon regime (EJ/EC ≳ 50)"),
        box("f01", `${f3(s.f01)} GHz`, `α = ${f3(s.anharmonicity * 1e3)} MHz (scqubits model)`)),
      h("p.small", {}, h("a", { href: `#/levels?${new URLSearchParams({ kind: "transmon", EJ: +EJ.toFixed(4), EC: +EC.toFixed(4), ng: 0.5 })}` }, "Open these EJ and EC in the levels explorer"),
        ". As a rule of thumb a 1 % error in Rn moves f01 by about 0.5 %. Solved exactly, Rn 1 % higher (EJ / 1.01) lowers f01 by ", h("b", {}, `${f3(dF * 1e3)} MHz`), ` (${f3(100 * dF / s.f01)} %), a little more than half because f01 ≈ √(8EJEC) − EC.`),
      h("div.lv-charts", {}, h("figure.panel.lv-chart", {}, h("figcaption", {}, h("b", {}, "Qubit frequency against room-temperature resistance"), h("br"),
        h("small.muted", {}, `For CΣ = ${f3(cst.C)} fF and the settings above. This is how junction resistance is targeted before a cooldown.`)),
        plot({ xlabel: "Rn at room temperature (kΩ)", ylabel: "f01 (GHz)", height: 280, aspect: 600, legend: false,
          layers: [{ type: "line", color: "var(--series-1)", points: curve },
            { type: "dots", color: "var(--rx-gold, #f5b73c)", r: 6, points: [{ x: RnRT / 1e3, y: s.f01, tip: `Rn ${f3(RnRT / 1e3)} kΩ, f01 ${f3(s.f01)} GHz` }] }] }))));
  }

  // Coherence Vault junction values: resistance, spreads (with the predicted frequency spread) and aging.
  const JQ = ["Rn", "RA", "Ic", "Jc", "Rn_RSD", "Ic_RSD", "RA_RSD", "freq_RSD", "Rn_change"];
  const jm = QV.meas.filter(m => JQ.includes(m.quantity));
  // A paper often stores the junction spread on its junction device and the frequency spread on its qubit device, so
  // every frequency spread the same paper states is listed with its own context, rather than paired by guesswork.
  const freqByPaper = {};
  jm.filter(m => m.quantity === "freq_RSD").forEach(m => (freqByPaper[m.citekey] ||= []).push(m));
  const spreadRows = jm.filter(m => ["Rn_RSD", "Ic_RSD"].includes(m.quantity)).map(r => ({
    citekey: r.citekey, device_id: r.device_id, q: r.quantity, v: +r.value, pred: QVFab.freqSpreadFromRnSpread(+r.value),
    stated: freqByPaper[r.citekey] || [], notes: r.notes || "" }));

  main.append(
    h("h1", {}, "Fab Lab"),
    h("p.lede", {}, "How a superconducting qubit chip is made, how a Josephson junction is shadow-evaporated, and how the resistance measured at room temperature sets the qubit frequency. Every step is filled in from what the papers in Coherence Vault record."),
    h("h2", { id: "process" }, "How a chip is made"),
    procBox,
    h("h2", { id: "chip3d" }, "The chip in 3D and in cross-section"),
    h("p", {}, "The device chosen above as a 3D model of the region around one qubit: the ground plane with its etched gaps, the feedline and a readout resonator, the qubit's capacitor pads, and the Josephson junction between them, with every layer in the order it is deposited. Drag to turn it, scroll or pinch to zoom, shift-drag to pan. Choose a cut to open it, and the cross-section below shows the same model along that line. ",
      h("b", {}, "Build it step by step"), " shows the chip as it is after the step chosen above, resists and lift-off included."),
    viewer.el,
    h("h2", { id: "junctions" }, "How Josephson junctions are made"),
    jjBox,
    h("h2", { id: "resistance" }, "From room-temperature resistance to EJ and the qubit frequency"),
    h("p", {}, "After fabrication, every junction's resistance is measured at room temperature with a probe station. Because the critical current follows from the normal-state resistance (Ambegaokar and Baratoff), this one number predicts EJ, and with the capacitance, the qubit frequency, before the chip is ever cooled down."),
    chainControls, chainOut,
    h("h3", {}, "Spread: Rn scatter becomes frequency scatter"),
    h("p.small", {}, "Since f01 ∝ √EJ ∝ 1/√Rn, a relative spread s in Rn or Ic gives about s/2 in f01. Papers in Coherence Vault that report junction spreads, with the predicted frequency spread and, where stated, the measured one:"),
    spreadRows.length ? table(spreadRows, [["citekey", "Paper", r => paperLink(r.citekey)], ["device_id", "Device"], ["q", "Quantity"],
      ["v", "Spread (%)", r => f3(r.v)], ["pred", "Predicted f01 spread (%)", r => f3(r.pred)],
      ["stated", "f01 spreads the paper states (%)", r => r.stated.length ? h("ul.fl-stated", {}, r.stated.map(f => h("li", {}, h("b", {}, f3(f.value)), " ", h("small.muted", {}, `${f.device_id}: ${(f.notes || f.data_location || "").slice(0, 90)}`))))
        : h("span.muted", {}, "not stated")],
      ["notes", "Notes", r => h("small", {}, r.notes)]], { limit: 20 }) : h("p.muted", {}, "No junction spreads recorded yet."),
    h("h3", {}, "Every junction value in Coherence Vault"),
    table(jm.map(m => ({ ...m, method: (QV.devices.find(d => d.citekey === m.citekey && d.device_id === m.device_id) || {}).fab_junction_method || "" })), [
      ["citekey", "Paper", r => paperLink(r.citekey)], ["device_id", "Device"], ["quantity", "Quantity"],
      ["value_si", "Value", r => `${r.qualifier || ""}${f3(r.value)} ${r.unit === "1" ? "" : r.unit}`],
      ["days_after_fab", "Age", r => r.days_after_fab ? `${r.days_after_fab} d` : ""], ["method", "Method", r => words(r.method)],
      ["notes", "Notes", r => h("small", {}, r.notes)]], { limit: 15 }),
    h("p.small.muted", {}, "Aging: a junction whose Rn rises by d shifts f01 by about −d/2. Oxidation recipes as the papers state them are in each paper's fabrication record. All computed values on this page are models for teaching and are never stored."));
  drawProc();
  drawJJ();
  drawChain();
});
