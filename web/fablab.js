// Q-Vault website, #/fablab: how superconducting qubit chips and Josephson junctions are made, for students.
//   1. A template process, drawn as a cross-section that builds up step by step, filled in with what one paper
//      recorded at each step and how common each choice is across Q-Vault.
//   2. Shadow-evaporated junctions (Dolan bridge, Manhattan) and overlap junctions, with the evaporation geometry live.
//   3. From the room-temperature resistance of a junction to EJ, EC and the qubit frequency (fab-engine.js and
//      levels-engine.js), with the junction values, spreads and aging that Q-Vault papers report.
// The drawings are schematic and not to scale. Computed values are shown as model values and never stored.
"use strict";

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
    text: "Pure oxygen is let into the chamber for a set pressure and time. About a nanometre of AlOx grows on the first electrode. The exposure (pressure times time) sets the barrier, and with it the resistance-area product RA." },
  { id: "dep2", title: "Second electrode", sec: "junction", field: "method",
    text: "Aluminum is evaporated again from the opposite angle. Where it lands on the oxidized first electrode, the overlap is the Josephson junction. Its area times 1/RA sets the junction resistance, and so EJ." },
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
    T(sx + 8, base + 14, f.base_film?.material ? `${f.base_film.material} film${f.base_film.thickness_nm ? ", " + fmt(f.base_film.thickness_nm) + " nm" : ""}` : "base film", "fl-lbl small", "start");
  }
  // Circuit resist (litho, etch).
  if (at("litho") && !at("strip")) {
    R(padL[0], base - film - 16, padL[1] - padL[0], 16, R1, { opacity: 0.85 }); R(padR[0], base - film - 16, padR[1] - padR[0], 16, R1, { opacity: 0.85 });
    T(320, base - film - 22, "resist, opened by lithography", "fl-lbl small");
  }
  if (at("etch") && !at("strip")) [300, 320, 340].forEach(x => svg.append(svgEl("path", { d: `M${x} 70 v${base - 80}`, class: "fl-arrow" })));
  // Junction resist (bilayer) from jjlitho until liftoff.
  const jjL = 252, jjR = 388, hB = 44, hT = 8, yB = base - hB, bridge = method === "dolan";
  if (at("jjlitho") && !at("liftoff")) {
    R(sx, yB - film, jjL - 18 - sx, hB, R1, { opacity: 0.8 }); R(jjR + 18, yB - film, sx + sw - jjR - 18, hB, R1, { opacity: 0.8 });
    R(sx, yB - film - hT, jjL - sx, hT, R2); R(jjR, yB - film - hT, sx + sw - jjR, hT, R2);
    if (bridge) R(312, yB - film - hT, 16, hT, R2);
    T(110, yB - film - 14, method === "manhattan" ? "bilayer resist with two crossing trenches" : method === "overlap" ? "resist for the second electrode" : "bilayer resist with undercut and bridge", "fl-lbl small");
  }
  // Junction electrodes, deposited by line of sight through the resist (QVFab.lineOfSight). The beam lands on whatever
  // it meets first: the top resist, the sidewalls of the undercut, the bridge, and the floor. Only the metal on the floor
  // stays; everything on the resist leaves with it at lift-off.
  const ANG = 35, tAl = 5, mdl = y => base - y;
  const ext = 400;   // the resist and wafer continue past the drawing; traced past it, clipped at its edge
  const geo = [{ x: sx - ext, y: -(H - base), w: sw + 2 * ext, h: H - base, kind: "substrate" },
    { x: padL[0], y: 0, w: padL[1] - padL[0], h: film, kind: "film" }, { x: padR[0], y: 0, w: padR[1] - padR[0], h: film, kind: "film" },
    { x: sx - ext, y: 0, w: padL[0] - sx + ext, h: film, kind: "film" }, { x: padR[1], y: 0, w: ext, h: film, kind: "film" },
    { x: sx - ext, y: film, w: jjL - 18 - sx + ext, h: hB, kind: "resist" }, { x: jjR + 18, y: film, w: sx + sw - jjR - 18 + ext, h: hB, kind: "resist" },
    { x: sx - ext, y: film + hB, w: jjL - sx + ext, h: hT, kind: "resist" }, { x: jjR, y: film + hB, w: sx + sw - jjR + ext, h: hT, kind: "resist" },
    ...(bridge ? [{ x: 312, y: film + hB, w: 16, h: hT, kind: "resist" }] : [])];
  const dep1 = QVFab.lineOfSight(geo, ANG, { t: tAl, xa: sx, xb: sx + sw }), dep2 = QVFab.lineOfSight(geo, -ANG, { t: tAl, xa: sx, xb: sx + sw });
  const depG = clipGroup(svg, sx, 0, sw, H);
  const drawOpts = { X: x => x, Y: mdl, k: 1, onlyKept: at("liftoff") };
  if (at("dep1")) {
    if (!at("dep2")) [-1, 1].forEach(k => svg.append(svgEl("path", { d: `M${250 + k * 22 - 120 * Math.tan(ANG * Math.PI / 180)} ${yB - 120} L${250 + k * 22} ${yB - film - hT}`, class: "fl-beam" })));
    drawDeposit(depG, dep1, { ...drawOpts, fill: AL, stroke: "#5fb4ff" });
    if (at("dep1") && !at("oxid")) {
      const sh = depositShares(dep1);
      T(W / 2, 22, `First Al at +${ANG}°: ${Math.round(sh.fFloor * 100)} % lands on the floor and stays; ${Math.round(sh.fWall * 100)} % coats the resist sidewalls and ${Math.round(sh.fTop * 100)} % the resist top, both lifted off`, "fl-lbl small");
    }
  }
  if (at("oxid")) {
    // The oxygen reaches every exposed surface of the first layer, on the resist as well as on the floor.
    drawDeposit(depG, { strips: dep1.strips.map(st => ({ ...st, thick: 0.4 })) }, { ...drawOpts, fill: OX, under: st => dep1.strips.find(q => q.edge === st.edge)?.thick || 0, k: 1 });
    if (!at("dep2")) T(W / 2, 22, "AlOx grows on all of the first aluminum, about 1 nm; only the part under the second layer becomes the barrier", "fl-lbl small");
    if (!at("dep2")) for (let i = 0; i < 10; i++) svg.append(svgEl("circle", { cx: 280 + (i * 37) % 80, cy: 60 + (i * 23) % 50, r: 3, class: "fl-o2" }));
  }
  if (at("dep2")) {
    if (!at("liftoff")) [-1, 1].forEach(k => svg.append(svgEl("path", { d: `M${390 + k * 22 + 120 * Math.tan(ANG * Math.PI / 180)} ${yB - 120} L${390 + k * 22} ${yB - film - hT}`, class: "fl-beam" })));
    const below = stackOn(dep1);
    drawDeposit(depG, dep2, { ...drawOpts, fill: "#c9ced4", stroke: "#5fb4ff", under: st => below(st) + 0.6 });
    // The junction: where the second layer lands on the oxidised first layer on the floor.
    const f1 = dep1.strips.filter(q => q.on === "floor"), f2 = dep2.strips.filter(q => q.on === "floor");
    f1.forEach(a => f2.forEach(b2 => { if (a.edge !== b2.edge) return; const lo = Math.max(a.x0, b2.x0), hi = Math.min(a.x1, b2.x1);
      if (hi - lo > 2) svg.append(svgEl("rect", { x: lo, y: mdl(a.y1) - 14, width: hi - lo, height: 16, class: "fl-jj" })); }));
    if (!at("liftoff")) {
      const s1 = depositShares(dep1), s2 = depositShares(dep2), wall = (s1.wall + s2.wall) / (s1.tot + s2.tot), top = (s1.top + s2.top) / (s1.tot + s2.tot);
      T(W / 2, 22, `Both layers: ${Math.round((1 - wall - top) * 100)} % of the aluminum is on the floor, ${Math.round(wall * 100)} % on sidewalls, ${Math.round(top * 100)} % on the resist top`, "fl-lbl small");
      T(W / 2, 38, "Junctions form wherever the second layer lands on the first on the floor", "fl-lbl small");
    }
  }
  if (at("liftoff") && !at("post")) T(W / 2, 22, "Lift-off: the resist dissolves and takes the aluminum on its top and sidewalls with it", "fl-lbl small");
  if (at("liftoff") && (f.junction?.bandage || method === "overlap")) {
    R(244, base - film - 9, 42, 5, "#f0d9a0"); R(354, base - film - 9, 42, 5, "#f0d9a0");
    T(265, base - film - 14, "bandage", "fl-lbl small");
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
      T(cx, Y(st.h + tt) - 26, `bridge ${fmt(st.b)} µm`, "fl-lbl small");
      T(28, Y(st.h / 2), `h = ${fmt(st.h)} µm`, "fl-lbl small", "start");
    }
    const k = px * (st.exaggerate ? 3 : 1);
    drawDeposit(g, d1, { X, Y, k, fill: "#7fd3ff", onlyKept: st.liftoff });
    drawDeposit(g, d2, { X, Y, k, fill: "#ff9ad5", under: stackOn(d1), onlyKept: st.liftoff });
    const ov = QVFab.dolanOverlap(st.h, st.theta, st.b);
    if (ov > 0) svg.append(svgEl("rect", { x: cx - ov * px / 2, y: base - 2 * tAl * k - 6, width: ov * px, height: 2 * tAl * k + 8, class: "fl-jj" }));
    if (!st.liftoff) {
      const tn = Math.tan(st.theta * Math.PI / 180);
      [[1, "#7fd3ff"], [-1, "#ff9ad5"]].forEach(([kk, c]) => [-open / 2, open / 2].forEach(xc => {
        const yt = Math.min(st.h + tt + 0.3, (base - 70) / px), xs = xc - kk * (yt - st.h - tt) * tn;
        if (yt > st.h + tt) svg.append(svgEl("path", { d: `M${X(xs)} ${Y(yt)} L${X(xc)} ${Y(st.h + tt)}`, class: "fl-beam", style: `stroke:${c}` }));
      }));
      T(40, 58, "evaporation 1", "fl-lbl small", "start"); T(W - 40, 58, "evaporation 2", "fl-lbl small", "end");
    }
    T(cx, 22, `θ = ±${fmt(st.theta)}°   shift h·tanθ = ${fmt(QVFab.shadowShift(st.h, st.theta), 3)} µm   overlap = ${fmt(ov, 3)} µm`, "fl-lbl");
    if (st.liftoff) T(cx, 40, "After lift-off: only the metal that reached the floor is left", "fl-lbl small");
    if (ov <= 0) T(cx, 40, "The shadows do not meet under the bridge: no junction. Tilt more or use a thicker bottom resist.", "fl-lbl warn");
    svg.depShares = [depositShares(d1), depositShares(d2)];
  } else if (st.method === "manhattan") {
    const cx = W / 2, cy = 130, w1 = st.w1 * px, w2 = st.w2 * px, m = QVFab.manhattan(st.h, st.theta, st.w1, st.w2);
    R(40, cy - w1 / 2, W - 80, w1, "#3b3848"); R(cx - w2 / 2, 20, w2, H - 40, "#3b3848");
    T(52, cy - w1 / 2 - 6, `trench 1, ${fmt(st.w1)} µm`, "fl-lbl small", "start"); T(cx + w2 / 2 + 6, 34, `trench 2, ${fmt(st.w2)} µm`, "fl-lbl small", "start");
    R(40, cy - w1 / 2, W - 80, w1, AL1, { opacity: 0.85 });
    if (!m.shadowsOther1) R(cx - w2 / 2, 20, w2, H - 40, AL1, { opacity: 0.35 });
    R(cx - w2 / 2, 20, w2, H - 40, AL2, { opacity: 0.85 });
    svg.append(svgEl("rect", { x: cx - w2 / 2, y: cy - w1 / 2, width: w2, height: w1, class: "fl-jj" }));
    T(W / 2, H - 6, `junction ${fmt(st.w1)} × ${fmt(st.w2)} = ${fmt(m.area, 3)} µm²   shadow h·tanθ = ${fmt(m.shift, 3)} µm`, "fl-lbl");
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
    T(cx, H - 18, `junction ${fmt(st.w1)} × ${fmt(st.w2)} = ${fmt(st.w1 * st.w2, 3)} µm²: two lithography steps, ion mill, in-situ oxidation`, "fl-lbl");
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
    T(W / 2, 16, `Across ${name} (${fmt(w)} µm)`, "fl-lbl");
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
  function drawProc() {
    const s = FL_STEPS[step];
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
    const go = (d, which) => { step = Math.min(FL_STEPS.length - 1, Math.max(0, step + d)); drawProc(); const b = procBox.querySelector(`.fl-nav [data-nav="${which}"]`); (b && !b.disabled ? b : procBox.querySelector(".fl-nav button:not([disabled])"))?.focus({ preventScroll: true }); };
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
          counts.length ? h("div", {}, h("h4", {}, "Across Q-Vault"), h("div.chips", {}, counts.map(([k, n]) => h("span.chip", {}, `${words(k)} · ${n}`)))) : null)),
      h("p.small.muted", {}, "Schematic cross-section, not to scale. Colours of the film and substrate follow the record. Steps the paper does not describe still show the generic step."));
  }

  // ---------------------------------------------------------------- part 2: junction methods
  const jst = { method: params.get("jj") || "dolan", h: 0.6, theta: 25, b: 0.15, w1: 0.2, w2: 0.2, u: 0.35, t: 0.03, liftoff: false, exaggerate: true };
  const jjBox = h("div.fl-jjbox");
  const geoOut = h("div");
  const areaUm2 = () => jst.method === "dolan" ? QVFab.dolanOverlap(jst.h, jst.theta, jst.b) * jst.w1 : jst.w1 * jst.w2;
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
      h("p.small.muted", {}, `Q-Vault papers that use this method (${users.length}): `, ...users.slice(0, 18).flatMap((k, i) => [i ? ", " : "", paperLink(k)]), users.length > 18 ? " and more" : ""));
    drawGeo();
  }
  function drawGeo() {
    const svg = junctionGeometry(jst);
    const toggles = jst.method === "overlap" ? null : h("div.chips.fl-dep-toggles", {},
      h("button.chip", { type: "button", "aria-pressed": String(!jst.liftoff), onclick: () => { jst.liftoff = false; drawGeo(); } }, "During evaporation"),
      h("button.chip", { type: "button", "aria-pressed": String(jst.liftoff), onclick: () => { jst.liftoff = true; drawGeo(); } }, "After lift-off"),
      jst.method === "dolan" ? h("button.chip", { type: "button", "aria-pressed": String(jst.exaggerate), title: "At true scale a 30 nm film is a hairline", onclick: () => { jst.exaggerate = !jst.exaggerate; drawGeo(); } }, "Film thickness ×3") : null);
    const sh = svg.depShares;
    const bar = (s, name, c) => h("div.fl-share", {}, h("span.fl-share-name", {}, name),
      h("span.fl-share-bar", { title: `${Math.round(s.fFloor * 100)} % floor, ${Math.round(s.fWall * 100)} % sidewalls, ${Math.round(s.fTop * 100)} % resist top` },
        h("i.floor", { style: `width:${s.fFloor * 100}%;background:${c}` }), h("i.wall", { style: `width:${s.fWall * 100}%` }), h("i.top", { style: `width:${s.fTop * 100}%` })),
      h("small", {}, `${Math.round(s.fFloor * 100)} % stays on the floor · ${Math.round(s.fWall * 100)} % on sidewalls · ${Math.round(s.fTop * 100)} % on the resist top`));
    geoOut.replaceChildren(toggles || "", h("div.retro-panel.fl-canvas", {}, svg),
      jst.method === "manhattan" ? manhattanSections(jst) : "",
      sh ? h("div.fl-shares", {}, h("p.small", {}, h("b", {}, "Where the aluminum goes. "),
        `Over this ${fmt(2 * 1.625, 3)} µm window, of the metal that falls through the openings ${Math.round((sh[0].wallOfOpening + sh[1].wallOfOpening) / 2 * 100)} % lands on the sidewalls of the undercut and the edges of the top resist, not on the floor. All of it, and all the metal on the resist top, is removed at lift-off.`),
        bar(sh[0], "Evaporation 1", "#7fd3ff"), bar(sh[1], "Evaporation 2", "#ff9ad5"),
        h("p.small.muted", {}, "Line-of-sight model: a distant source sends a parallel beam, metal sticks where it first lands, a surface tilted to the beam gets a thinner film (t cos θ on the floor, t sin θ on a wall). Film growth that narrows the openings during a deposition is left out.")) : "",
      h("p.small", {}, `Junction area ${fmt(areaUm2(), 3)} µm². This area feeds the calculator below.`));
  }

  // ---------------------------------------------------------------- part 3: resistance to EJ and f01
  const cst = { RA: 800, cool: 1.0, Tc: 1.2, C: 80 };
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
    cSlider("cool", "Rn(cold) / Rn(room temp.)", 1.0, 1.3, 0.005, "", "The tunnel resistance rises on cooling. The ratio depends on the process, so measure it for yours"),
    cSlider("Tc", "Electrode Tc", 0.9, 1.6, 0.01, "K", "Critical temperature of the aluminum electrodes, which sets the gap"),
    cSlider("C", "Total capacitance CΣ", 20, 200, 0.5, "fF", "Sets EC = e²/2CΣ"));
  const chainOut = h("div");
  function drawChain() {
    const A = Math.max(areaUm2(), 1e-4);
    const RnRT = QVFab.rnFromRA(cst.RA, A), RnCold = RnRT * cst.cool;
    const Ic = QVFab.icFromRn(RnCold, cst.Tc), EJ = QVFab.ejGHzFromIc(Ic), EC = QVFab.ecGHzFromC(cst.C);
    const s = QVLevels.transmonSummary(EJ, EC);
    const box = (label, v, note) => h("div.fl-link", {}, h("span", {}, label), h("b", {}, v), note ? h("small", {}, note) : null);
    const rns = Array.from({ length: 60 }, (_, i) => 1 + i * 0.5);
    const curve = rns.map(r => { const ej = QVFab.ejGHzFromRn(r * 1e3 * cst.cool, cst.Tc); return { x: r, y: QVLevels.transmonSummary(ej, EC).f01 }; });
    chainOut.replaceChildren(
      h("div.fl-flow", {},
        box("Area", `${fmt(A, 3)} µm²`, "from the junction above"),
        box("Rn at room temp.", `${fmt(RnRT / 1e3, 4)} kΩ`, "RA / area, what a probe station measures"),
        box("Rn cold", `${fmt(RnCold / 1e3, 4)} kΩ`, `× ${fmt(cst.cool)}`),
        box("Ic", `${fmt(Ic * 1e9, 4)} nA`, `π Δ / 2eRn, Δ = ${fmt(QVFab.gap_ueV(cst.Tc), 4)} µeV`),
        box("EJ / h", `${fmt(EJ, 4)} GHz`, "Φ0 Ic / 2πh"),
        box("EC / h", `${fmt(EC * 1e3, 4)} MHz`, `e² / 2CΣh, CΣ = ${fmt(cst.C)} fF`),
        box("EJ / EC", fmt(EJ / EC, 4), EJ / EC < 20 ? "below 20: charge sensitive" : "transmon regime"),
        box("f01", `${fmt(s.f01, 4)} GHz`, `α = ${fmt(s.anharmonicity * 1e3, 4)} MHz (scqubits model)`)),
      h("p.small", {}, h("a", { href: `#/levels?${new URLSearchParams({ kind: "transmon", EJ: +EJ.toFixed(4), EC: +EC.toFixed(4), ng: 0.5 })}` }, "Open these EJ and EC in the levels explorer"),
        ". A 1 % error in Rn moves f01 by about 0.5 %, here ", h("b", {}, `${fmt(s.f01 * 5, 3)} MHz`), "."),
      h("div.lv-charts", {}, h("figure.panel.lv-chart", {}, h("figcaption", {}, h("b", {}, "Qubit frequency against room-temperature resistance"), h("br"),
        h("small.muted", {}, `For CΣ = ${fmt(cst.C)} fF and the settings above. This is how junction resistance is targeted before a cooldown.`)),
        plot({ xlabel: "Rn at room temperature (kΩ)", ylabel: "f01 (GHz)", height: 280, aspect: 600, legend: false,
          layers: [{ type: "line", color: "var(--series-1)", points: curve },
            { type: "dots", color: "var(--rx-gold, #f5b73c)", r: 6, points: [{ x: RnRT / 1e3, y: s.f01, tip: `Rn ${fmt(RnRT / 1e3, 4)} kΩ, f01 ${fmt(s.f01, 4)} GHz` }] }] }))));
  }

  // Q-Vault junction values: resistance, spreads (with the predicted frequency spread) and aging.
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
    h("p.lede", {}, "How a superconducting qubit chip is made, how a Josephson junction is shadow-evaporated, and how the resistance measured at room temperature sets the qubit frequency. Every step is filled in from what the papers in Q-Vault record."),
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
    h("p.small", {}, "Since f01 ∝ √EJ ∝ 1/√Rn, a relative spread s in Rn or Ic gives about s/2 in f01. Papers in Q-Vault that report junction spreads, with the predicted frequency spread and, where stated, the measured one:"),
    spreadRows.length ? table(spreadRows, [["citekey", "Paper", r => paperLink(r.citekey)], ["device_id", "Device"], ["q", "Quantity"],
      ["v", "Spread (%)", r => fmt(r.v)], ["pred", "Predicted f01 spread (%)", r => fmt(r.pred)],
      ["stated", "f01 spreads the paper states (%)", r => r.stated.length ? h("ul.fl-stated", {}, r.stated.map(f => h("li", {}, h("b", {}, fmt(f.value)), " ", h("small.muted", {}, `${f.device_id}: ${(f.notes || f.data_location || "").slice(0, 90)}`))))
        : h("span.muted", {}, "not stated")],
      ["notes", "Notes", r => h("small", {}, r.notes)]], { limit: 20 }) : h("p.muted", {}, "No junction spreads recorded yet."),
    h("h3", {}, "Every junction value in Q-Vault"),
    table(jm.map(m => ({ ...m, method: (QV.devices.find(d => d.citekey === m.citekey && d.device_id === m.device_id) || {}).fab_junction_method || "" })), [
      ["citekey", "Paper", r => paperLink(r.citekey)], ["device_id", "Device"], ["quantity", "Quantity"],
      ["value_si", "Value", r => `${r.qualifier || ""}${fmt(r.value)} ${r.unit === "1" ? "" : r.unit}`],
      ["days_after_fab", "Age", r => r.days_after_fab ? `${r.days_after_fab} d` : ""], ["method", "Method", r => words(r.method)],
      ["notes", "Notes", r => h("small", {}, r.notes)]], { limit: 15 }),
    h("p.small.muted", {}, "Aging: a junction whose Rn rises by d shifts f01 by about −d/2. Oxidation recipes as the papers state them are in each paper's fabrication record. All computed values on this page are models for teaching and are never stored."));
  drawProc();
  drawJJ();
  drawChain();
});
