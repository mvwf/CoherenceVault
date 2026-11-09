/* fab3d-engine.js: the chip model behind the Fab Lab's 3D view and its cross-section (fab3d.js). Pure functions,
 * tested by web/tests/fab3d.test.js.
 *
 * A region around one qubit is described as layers of axis-aligned rectangles in micrometres: the substrate, the
 * base film (ground plane with its etched gaps, the feedline, a readout resonator and the qubit pads), the surface
 * oxide, the junction electrodes and barrier, bandages, and the resists that exist only during some steps. Each
 * layer knows the process step that deposits it and the step that removes it, so the chip can be shown as built up
 * to any step of the Fab Lab.
 *
 * stack() places the layers in deposition order as conformal boxes: a rectangle is split wherever the layers below
 * it change height, and each piece sits on the highest surface under it. So the top electrode climbs over the bottom
 * one exactly where they overlap, and the cross-section is the same boxes cut by a line.
 *
 * Shapes follow the qubit block of the record (capacitor geometry, pad sizes when stated). Thicknesses are the
 * stated ones when the record has them (base film) and otherwise drawn at an illustrative value that the page labels
 * as such. Nothing here is stored.
 */
(function (root) {
  "use strict";

  const STEP = { substrate: 0, film: 1, litho: 2, etch: 3, strip: 4, jjlitho: 5, dep1: 6, oxid: 7, dep2: 8, liftoff: 9, post: 10, package: 11 };
  const NEVER = 99;

  // ---------------------------------------------------------------- rectangle algebra
  const R = (x0, y0, x1, y1) => ({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) });
  const area = r => (r.x1 - r.x0) * (r.y1 - r.y0);
  const inside = (r, x, y) => x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1;
  const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const uniq = a => [...new Set(a.map(v => +v.toFixed(6)))].sort((p, q) => p - q);

  // Disjoint rectangles covering {points of `bound` for which keep(x, y) is truthy}, from the grid of all breakpoints.
  // Cells are merged along x, then rows with the same x-runs are merged along y. Only cells with the same keep() value
  // merge, so a caller can return a label (such as a height) to keep differently labelled cells apart. Each rectangle
  // carries its label as .key.
  function decompose(bound, cutRects, keep) {
    const xs = uniq([bound.x0, bound.x1, ...cutRects.flatMap(r => [r.x0, r.x1])].filter(x => x >= bound.x0 && x <= bound.x1));
    const ys = uniq([bound.y0, bound.y1, ...cutRects.flatMap(r => [r.y0, r.y1])].filter(y => y >= bound.y0 && y <= bound.y1));
    let open = [], out = [];
    for (let j = 0; j < ys.length - 1; j++) {
      const ym = (ys[j] + ys[j + 1]) / 2, runs = [];
      for (let i = 0; i < xs.length - 1; i++) {
        const key = keep((xs[i] + xs[i + 1]) / 2, ym);
        if (key === false || key == null) continue;
        const last = runs[runs.length - 1];
        if (last && last.x1 === xs[i] && last.key === key) last.x1 = xs[i + 1];
        else runs.push({ x0: xs[i], x1: xs[i + 1], key });
      }
      const next = [];
      for (const run of runs) {
        const prev = open.find(o => o.x0 === run.x0 && o.x1 === run.x1 && o.key === run.key);
        if (prev) { prev.y1 = ys[j + 1]; next.push(prev); open = open.filter(o => o !== prev); }
        else next.push({ x0: run.x0, x1: run.x1, y0: ys[j], y1: ys[j + 1], key: run.key });
      }
      out.push(...open);
      open = next;
    }
    return out.concat(open);
  }
  const subtract = (outer, holes) => decompose(outer, holes, (x, y) => !holes.some(r => inside(r, x, y)));
  const union = rects => rects.length ? decompose(R(Math.min(...rects.map(r => r.x0)), Math.min(...rects.map(r => r.y0)), Math.max(...rects.map(r => r.x1)), Math.max(...rects.map(r => r.y1))),
    rects, (x, y) => rects.some(r => inside(r, x, y))) : [];
  const intersect = (a, bs) => union(bs.filter(b => overlaps(a, b)).map(b => R(Math.max(a.x0, b.x0), Math.max(a.y0, b.y0), Math.min(a.x1, b.x1), Math.min(a.y1, b.y1))));

  // A coplanar-waveguide path: centre conductor of width w and gaps g, from a polyline. Returns {center, holes}.
  function cpw(points, w, g) {
    const center = [], holes = [];
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]];
      const c = R(Math.min(a[0], b[0]) - w / 2, Math.min(a[1], b[1]) - w / 2, Math.max(a[0], b[0]) + w / 2, Math.max(a[1], b[1]) + w / 2);
      center.push(c);
      holes.push(R(c.x0 - g, c.y0 - g, c.x1 + g, c.y1 + g));
    }
    return { center, holes };
  }

  // ---------------------------------------------------------------- the design

  // Junction electrodes along a line from contact A to contact B (each a point on a pad or the ground edge), with the
  // junction at J. Returns rectangles in the local frame mapped to the plane.
  function junction(method, A, B, J) {
    const vertical = Math.abs(B[1] - A[1]) > Math.abs(B[0] - A[0]);
    // Local frame: u along A -> B, v across. map(u0, v0, u1, v1) -> plane rectangle.
    const ua = vertical ? A[1] : A[0], ub = vertical ? B[1] : B[0], uj = vertical ? J[1] : J[0], vj = vertical ? J[0] : J[1];
    const s = ub > ua ? 1 : -1;
    const map = (u0, v0, u1, v1) => vertical ? R(vj + v0, u0, vj + v1, u1) : R(u0, vj + v0, u1, vj + v1);
    const fw = 0.2, lw = 1.0, reach = 1.5, over = 3;       // finger width, lead width, finger length, contact overlap (um)
    const al1 = [], al2 = [];
    const leadA = (to, v = 0) => map(ua - s * over, v - lw / 2, to, v + lw / 2);
    const leadB = (from, v = 0) => map(from, v - lw / 2, ub + s * over, v + lw / 2);
    if (method === "manhattan") {
      al1.push(leadA(uj - s * reach), map(uj - s * reach, -fw / 2, uj + s * 0.5, fw / 2));
      al2.push(leadB(uj - s * 0.1, 2.2), map(uj - fw / 2, -0.5, uj + fw / 2, 2.2 + lw / 2));
    } else if (method === "overlap") {
      al1.push(leadA(uj + s * 0.5), map(uj - s * reach, -0.5, uj + s * 0.5, 0.5));
      al2.push(leadB(uj - s * 0.5), map(uj - s * 0.5, -0.5, uj + s * reach, 0.5));
    } else {
      al1.push(leadA(uj - s * reach), map(uj - s * reach, -fw / 2, uj + s * fw / 2, fw / 2));
      al2.push(leadB(uj + s * reach), map(uj - s * fw / 2, -fw / 2, uj + s * reach, fw / 2));
    }
    const contacts = [map(ua - s * over, -lw, ua, lw), map(ub, -lw, ub + s * over, lw)];
    if (method === "manhattan") contacts[1] = map(ub, 2.2 - lw, ub + s * over, 2.2 + lw);
    return { al1: union(al1), al2: union(al2), contacts, J };
  }

  const NATIVE_OXIDE = [[/^Ta/i, "Ta₂O₅"], [/^Nb/i, "NbOₓ"], [/TiN/i, "TiOₓNᵧ"], [/^Al/i, "AlOₓ"], [/^Re/i, "ReOₓ"]];
  const nativeOxide = m => (NATIVE_OXIDE.find(([re]) => re.test(m || "")) || [null, "native oxide"])[1];

  // spec: {geometry, padL, padW, padGap, film: {material, thickness_nm, capping}, substrate: {material, thickness_um},
  //        junction: {method, bandage, ion_clean, stack}}
  function layout(spec = {}) {
    const notes = [];
    // A qubit in a 3D cavity whose design is not recorded is drawn as the usual antenna-pad 3D transmon.
    const inCavity = !spec.geometry && packageKind(spec) !== "pcb";
    const geo = ["double_pad", "single_pad", "xmon", "3d_antenna"].includes(spec.geometry) ? spec.geometry : inCavity ? "3d_antenna" : "double_pad";
    if (spec.geometry && geo !== spec.geometry) notes.push(`The ${String(spec.geometry).replace(/_/g, " ")} design is drawn as a double pad.`);
    if (!spec.geometry) notes.push(inCavity ? "The capacitor design is not recorded; the qubit sits in a 3D cavity, so an antenna-pad 3D transmon is drawn." : "The capacitor design is not recorded, so a double-pad transmon is drawn.");
    const L = spec.padL || 300, W = spec.padW || 150, gap = spec.padGap || 60;
    const threeD = geo === "3d_antenna";
    const region = threeD ? R(0, 0, 2 * L + gap + 400, Math.max(W, 200) + 400) : R(0, 0, 1400, 1000);
    const cx = (region.x0 + region.x1) / 2, cy = threeD ? (region.y0 + region.y1) / 2 : 330;
    let pads = [], pocket = [], A, B, J = [cx, cy], claw = null;
    if (geo === "xmon") {
      const arm = Math.max(L, 120) * 0.6, aw = 24, g = 24;
      pads = union([R(cx - arm, cy - aw / 2, cx + arm, cy + aw / 2), R(cx - aw / 2, cy - arm, cx + aw / 2, cy + arm)]);
      pocket = [R(cx - arm - g, cy - aw / 2 - g, cx + arm + g, cy + aw / 2 + g), R(cx - aw / 2 - g, cy - arm - g, cx + aw / 2 + g, cy + arm + g)];
      A = [cx, cy - arm]; B = [cx, cy - arm - g]; J = [cx, cy - arm - g / 2];
      claw = R(cx - 40, cy + arm + 8, cx + 40, cy + arm + 20);
    } else if (geo === "single_pad") {
      pads = [R(cx - L / 2, cy - W / 2, cx + L / 2, cy + W / 2)];
      pocket = [R(cx - L / 2 - 60, cy - W / 2 - 60, cx + L / 2 + 60, cy + W / 2 + 60)];
      A = [cx, cy - W / 2]; B = [cx, cy - W / 2 - 60]; J = [cx, cy - W / 2 - 30];
      claw = R(cx - 40, cy + W / 2 + 20, cx + 40, cy + W / 2 + 40);
    } else {
      pads = [R(cx - gap / 2 - L, cy - W / 2, cx - gap / 2, cy + W / 2), R(cx + gap / 2, cy - W / 2, cx + gap / 2 + L, cy + W / 2)];
      if (!threeD) pocket = [R(pads[0].x0 - 50, cy - W / 2 - 60, pads[1].x1 + 50, cy + W / 2 + 70)];
      A = [cx - gap / 2, cy]; B = [cx + gap / 2, cy];
      claw = threeD ? null : R(cx + gap / 2 + L / 2 - 40, cy + W / 2 + 25, cx + gap / 2 + L / 2 + 40, cy + W / 2 + 45);
    }
    // Junction methods of the vocabulary: cross_type is the Manhattan geometry, overlap is drawn as recorded, and the
    // others (double_angle without a named geometry, bridge_free, merged_element, ...) are drawn as a Dolan junction.
    const jm = spec.junction?.method;
    const method = jm === "manhattan" || jm === "cross_type" ? "manhattan" : jm === "overlap" ? "overlap" : "dolan";
    if (jm === "double_angle") notes.push("The paper names a double-angle evaporation without its geometry, so a Dolan bridge is drawn.");
    else if (jm && !["manhattan", "cross_type", "overlap", "dolan"].includes(jm)) notes.push(`The ${String(jm).replace(/_/g, " ")} junction is drawn as a Dolan-bridge junction.`);
    if (!jm) notes.push("The junction method is not recorded, so a Dolan-bridge junction is drawn.");
    const jj = junction(method, A, B, J);

    // Feedline, resonator and ground plane (not on a 3D-cavity chip).
    let ground = [], lines = [];
    if (!threeD) {
      const feed = cpw([[region.x0, 930], [region.x1, 930]], 10, 6);
      const top = pocket.reduce((m, r) => Math.max(m, r.y1), 0);
      const endX = claw ? (claw.x0 + claw.x1) / 2 : cx;
      const pts = [[250, 900], [650, 900], [650, 860]];
      let y = 860, left = true;
      while (y - 60 > top + 40) { pts.push([left ? 250 : 1150, y]); y -= 60; pts.push([left ? 250 : 1150, y]); left = !left; }
      pts.push([endX, y], [endX, claw ? claw.y1 : top]);
      const res = cpw(pts, 10, 6);
      lines = union([...feed.center, ...res.center, ...(claw ? [claw] : [])]);
      ground = subtract(region, [...feed.holes, ...res.holes, ...pocket]);
    }
    const film = spec.film || {}, sub = spec.substrate || {};
    const tFilm = film.thickness_nm ? film.thickness_nm / 1000 : 0.15;
    const ionClean = !!spec.junction?.ion_clean;
    const metal = union([...ground, ...lines, ...pads]);
    const oxideRects = ionClean ? metal.flatMap(r => subtract(r, jj.contacts.filter(c => overlaps(c, r)))) : metal;
    const filmName = film.material || "metal";
    const junctionArea = union(jj.al1.flatMap(a => intersect(a, jj.al2)));
    const leadsFoot = union([...jj.al1, ...jj.al2]);
    const bilayer = subtract(region, leadsFoot.map(r => R(r.x0 - 0.05, r.y0 - 0.05, r.x1 + 0.05, r.y1 + 0.05)));

    const layers = [
      { id: "substrate", name: "Substrate", material: sub.material || "not stated", kind: "substrate", step: STEP.substrate, until: NEVER, rects: [region],
        t: null, stated: !!sub.thickness_um, statedText: sub.thickness_um ? `${sub.thickness_um} µm thick (stated), drawn cut short` : "thickness not stated, drawn cut short" },
      { id: "blanket", name: `${filmName} film, before patterning`, material: filmName, kind: "film", step: STEP.film, until: STEP.etch, rects: [region], t: tFilm, stated: !!film.thickness_nm },
      { id: "etchresist", name: "Etch resist (patterned)", material: "resist", kind: "resist", step: STEP.litho, until: STEP.strip, rects: metal, t: 1.0, stated: false },
      { id: "ground", name: "Ground plane", material: filmName, kind: "film", step: STEP.etch, until: NEVER, rects: ground, t: tFilm, stated: !!film.thickness_nm },
      { id: "lines", name: "Feedline and readout resonator", material: filmName, kind: "film", step: STEP.etch, until: NEVER, rects: lines, t: tFilm, stated: !!film.thickness_nm },
      { id: "pads", name: geo === "xmon" ? "Qubit cross (capacitor)" : "Qubit pads (capacitor)", material: filmName, kind: "film", step: STEP.etch, until: NEVER, rects: pads, t: tFilm, stated: !!film.thickness_nm },
      // The native oxide covers every film surface from the strip; where the junction leads must make contact, the ion
      // clean just before the first evaporation removes it, so from that step on the contacts are open.
      { id: "surfox0", name: film.capping ? "Capping layer" : `Surface oxide (${nativeOxide(filmName)})`, material: film.capping || nativeOxide(filmName), kind: "oxide",
        step: STEP.strip, until: ionClean ? STEP.dep1 : NEVER, rects: metal, t: 0.005, stated: false },
      ...(ionClean ? [{ id: "surfox", name: film.capping ? "Capping layer (ion-cleaned at the contacts)" : `Surface oxide (${nativeOxide(filmName)}), ion-cleaned at the contacts`, material: film.capping || nativeOxide(filmName), kind: "oxide",
        step: STEP.dep1, until: NEVER, rects: oxideRects, t: 0.005, stated: false }] : []),
      { id: "bilayer", name: "Junction resist (bilayer)", material: "resist", kind: "resist", step: STEP.jjlitho, until: STEP.liftoff, rects: bilayer, t: 1.0, stated: false },
      { id: "al1", name: "Bottom electrode (first Al)", material: "Al", kind: "al", step: STEP.dep1, until: NEVER, rects: jj.al1, t: 0.03, stated: false },
      { id: "al1x", name: "Al on the resist (lifted off later)", material: "Al", kind: "al", step: STEP.dep1, until: STEP.liftoff, rects: bilayer, t: 0.03, stated: false },
      // Oxidation coats the whole bottom electrode. Only where the top electrode lands on it is it the tunnel barrier.
      { id: "alox", name: "Oxide on the bottom electrode (AlOx)", material: "AlOx", kind: "alox", step: STEP.oxid, until: NEVER,
        rects: jj.al1.flatMap(a => subtract(a, junctionArea.filter(j => overlaps(a, j)))), t: 0.002, stated: false },
      { id: "barrier", name: "Tunnel barrier: the junction (AlOx)", material: "AlOx", kind: "barrier", step: STEP.oxid, until: NEVER, rects: junctionArea, t: 0.002, stated: false },
      { id: "al2", name: "Top electrode (second Al)", material: "Al", kind: "al2", step: STEP.dep2, until: NEVER, rects: jj.al2, t: 0.06, stated: false },
      { id: "al2x", name: "Al on the resist (lifted off later)", material: "Al", kind: "al", step: STEP.dep2, until: STEP.liftoff, rects: bilayer, t: 0.06, stated: false },
    ];
    if (spec.junction?.bandage) layers.push({ id: "bandage", name: "Bandage contacts", material: "Al", kind: "bandage", step: STEP.liftoff, until: NEVER,
      rects: jj.contacts.map(c => R((c.x0 + c.x1) / 2 - 4, (c.y0 + c.y1) / 2 - 4, (c.x0 + c.x1) / 2 + 4, (c.y0 + c.y1) / 2 + 4)), t: 0.15, stated: false });
    return { region, layers: layers.filter(l => l.rects.length), geometry: geo, method, junction: J, junctionArea, contacts: jj.contacts, notes, ionClean,
      pocket, pads, scopes: {
        region,
        qubit: pocket.length ? R(Math.min(...pocket.map(r => r.x0)) - 40, Math.min(...pocket.map(r => r.y0)) - 40, Math.max(...pocket.map(r => r.x1)) + 40, Math.max(...pocket.map(r => r.y1)) + 40)
          : R(pads[0].x0 - 60, Math.min(...pads.map(r => r.y0)) - 60, pads[pads.length - 1].x1 + 60, Math.max(...pads.map(r => r.y1)) + 60),
        junction: R(J[0] - 4, J[1] - 4, J[0] + 4, J[1] + 4),
      } };
  }

  // ---------------------------------------------------------------- the whole chip and its package

  // A chip size stated anywhere in the record's text ("5.3 x 5.3 mm2 chip", "a 20 x 10 mm Si chip"). Volumes (mm3)
  // are not chip sizes. Returns {a, b, text} in mm with a >= b, or null.
  function chipSize(texts) {
    for (const t of texts || []) {
      const m = String(t || "").match(/(\d+(?:\.\d+)?)\s*(?:x|×|by)\s*(\d+(?:\.\d+)?)\s*mm(?![³3])/i);
      if (m) { const a = +m[1], b = +m[2]; if (a >= 1 && b >= 1 && a <= 50 && b <= 50) return { a: Math.max(a, b), b: Math.min(a, b), text: m[0] }; }
    }
    return null;
  }

  // The package kind from the record: a coaxial (tunnel) cavity, a rectangular 3D cavity, or a sample box with a PCB.
  function packageKind(spec = {}) {
    const enc = String(spec.package?.enclosure || "");
    if (/coax|tunnel|lambda\s*\/\s*4|λ\/4|cylindr/i.test(enc)) return "coax";
    if (spec.readout === "3d_cavity" || spec.geometry === "3d_antenna" || /cavity|waveguide/i.test(enc)) return "cavity";
    return "pcb";
  }

  // The whole die around the region of layout(): the ground plane continues to the chip edges and the feedline runs
  // out to a bond pad (launcher) at each end. A 3D-cavity chip is the bare die with the antenna pads. Only the finished
  // chip, so every layer here has until = NEVER.
  function chipLayout(model, spec = {}) {
    const reg = model.region, threeD = model.geometry === "3d_antenna", notes = [];
    const size = spec.chip || null;
    let w = size ? size.a * 1000 : threeD ? 6000 : 5000, hh = size ? size.b * 1000 : threeD ? 2000 : 5000;
    if (!size) notes.push(`The chip size is not stated, so a typical ${w / 1000} × ${hh / 1000} mm die is drawn.`);
    const minW = reg.x1 - reg.x0 + (threeD ? 400 : 1000), minH = reg.y1 - reg.y0 + (threeD ? 400 : 1000);
    if (w < minW || hh < minH) { w = Math.max(w, minW); hh = Math.max(hh, minH); notes.push("The drawn region is larger than the stated chip, so the die is drawn larger."); }
    const cx = (reg.x0 + reg.x1) / 2, cy = (reg.y0 + reg.y1) / 2;
    const die = R(cx - w / 2, cy - hh / 2, cx + w / 2, cy + hh / 2);
    const L = id => model.layers.find(l => l.id === id);
    const launchers = [], extraLines = [], holes = [];
    if (!threeD) {
      const fy = 930;
      for (const side of [-1, 1]) {
        const edge = side < 0 ? die.x0 : die.x1, inner = side < 0 ? reg.x0 : reg.x1;
        const pad = R(edge - side * 150, fy - 100, edge - side * 400, fy + 100);
        const feed = cpw([[edge - side * 400, fy], [inner, fy]], 10, 6);
        extraLines.push(pad, ...feed.center);
        holes.push(R(pad.x0 - 60, pad.y0 - 60, pad.x1 + 60, pad.y1 + 60), ...feed.holes);
        launchers.push({ side, pad, y: fy });
      }
    }
    const outside = threeD ? [] : subtract(die, [reg, ...holes]);
    const keep = ["substrate", "ground", "lines", "pads", "surfox", "al1", "barrier", "al2", "bandage"];
    const layers = model.layers.filter(l => l.until === NEVER && keep.includes(l.id)).map(l => {
      if (l.id === "substrate") return { ...l, rects: [die] };
      if (l.id === "ground") return { ...l, rects: [...l.rects, ...outside] };
      if (l.id === "lines") return { ...l, rects: union([...l.rects, ...extraLines]), name: "Feedline, launchers and readout resonator" };
      if (l.id === "surfox") return { ...l, rects: union([...l.rects, ...outside, ...extraLines]) };
      return l;
    });
    return { ...model, layers, region: die, die, launchers, chipNotes: notes, chipStated: !!size, chipText: size?.text || null };
  }

  // Parts of the package around the chip, in micrometres with the chip's top surface at z = 0. Boxes, cylinders
  // (axis x, y or z) and wires. Every dimension is illustrative except what the record states, which the page lists.
  const METAL = { al: "#c3cad3", cu: "#c8794a", al_coated_cu: "#cdd3db", gold: "#d8b04a", other: "#a7adb7" };
  function packageParts(chip, spec = {}) {
    const pk = spec.package || {}, kind = packageKind(spec), T = spec.substrateT || 500, die = chip.die, notes = [];
    const gold = /gold/i.test(pk.enclosure || "");
    const matKey = gold ? "gold" : pk.enclosure_material || null;
    const encMat = { al: "aluminium", cu: "copper", al_coated_cu: "Al-coated copper", other: "metal" }[pk.enclosure_material] || (gold ? "gold-plated copper" : "metal, not stated");
    const part = (id, name, material, color, extra = {}) => ({ id, name, material, kind: "pkg", color, step: STEP.package, until: NEVER, ...extra });
    const boxes = [], cyls = [], wires = [], parts = [];
    const box = (p, r, z0, z1) => boxes.push({ layer: p, x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1, z0, z1 });
    const cx = (die.x0 + die.x1) / 2, cy = (die.y0 + die.y1) / 2;
    const metalColor = METAL[matKey] || METAL.other;
    if (kind === "pcb") {
      const pocket = R(die.x0 - 150, die.y0 - 150, die.x1 + 150, die.y1 + 150);
      const out = R(pocket.x0 - 6000, pocket.y0 - 4500, pocket.x1 + 6000, pocket.y1 + 4500);
      const base = part("base", "Sample box (base)", encMat, metalColor, { opacity: 1, lift: 0 });
      const pcb = part("pcb", "Printed circuit board", "PCB laminate", "#3c7462", { opacity: 1, lift: 0 });
      const cuG = part("pcbground", "PCB ground copper", "Cu, often gold-plated", "#d6a84c", { opacity: 1, lift: 0 });
      const cuS = part("pcbtrace", "PCB signal traces", "Cu, often gold-plated", "#e8c46a", { opacity: 1, lift: 0 });
      const lid = part("lid", "Lid", encMat, metalColor, { opacity: 0.22, lift: 9000 });
      const conn = part("conn", "Coaxial connectors", "gold-plated brass", "#d8b04a", { opacity: 1, lift: 0 });
      parts.push(base, pcb, cuG, cuS, conn, lid);
      box(base, out, -T - 2500, -T);
      subtract(out, [pocket]).forEach(r => box(pcb, r, -T, 0));
      const traceHoles = [], traces = [];
      for (const ln of chip.launchers) {
        const x0 = ln.side < 0 ? pocket.x0 : pocket.x1, x1 = ln.side < 0 ? out.x0 + 600 : out.x1 - 600;
        const t = cpw([[x0, ln.y], [x1, ln.y]], 300, 200);
        traces.push(...t.center); traceHoles.push(...t.holes);
        cyls.push({ layer: conn, axis: "x", c: [ln.side < 0 ? out.x0 - 1200 : out.x1 + 1200, ln.y, 900], r: 1100, len: 3000 });
        cyls.push({ layer: conn, axis: "x", c: [ln.side < 0 ? out.x0 + 200 : out.x1 - 200, ln.y, 120], r: 120, len: 1400 });
      }
      subtract(out, [pocket, ...traceHoles]).forEach(r => box(cuG, r, 0, 35));
      traces.forEach(r => box(cuS, r, 0, 35));
      // The lid: a frame around the PCB and a roof, open above the chip so it can be seen through.
      const wall = 1500;
      for (const r of [R(out.x0, out.y0, out.x1, out.y0 + wall), R(out.x0, out.y1 - wall, out.x1, out.y1), R(out.x0, out.y0 + wall, out.x0 + wall, out.y1 - wall), R(out.x1 - wall, out.y0 + wall, out.x1, out.y1 - wall)]) box(lid, r, 35, 3000);
      box(lid, out, 3000, 4500);
      if (pk.wirebonded !== false) {
        const bond = part("bonds", "Wirebonds", "Al wire, about 25 µm", "#eef2f6", { opacity: 1, lift: 0, statedText: pk.wirebonded ? "wirebonded (stated)" : "wirebonds not stated, drawn as typical" });
        parts.push(bond);
        const arc = (a, b) => { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.max(a[2], b[2]) + 300]; return [a, [a[0] + (m[0] - a[0]) * 0.3, a[1] + (m[1] - a[1]) * 0.3, m[2]], [b[0] + (m[0] - b[0]) * 0.3, b[1] + (m[1] - b[1]) * 0.3, m[2] - 60], b]; };
        for (const ln of chip.launchers) for (const dy of [-50, 0, 50]) {
          const px = (ln.pad.x0 + ln.pad.x1) / 2;
          wires.push({ layer: bond, r: 12.5, pts: arc([px, ln.y + dy, 0.2], [ln.side < 0 ? pocket.x0 - 500 : pocket.x1 + 500, ln.y + dy * 2, 35]) });
        }
        // Ground bonds every 600 um around the edge, away from the launchers.
        const edges = [["x", die.y0, -1], ["x", die.y1, 1], ["y", die.x0, -1], ["y", die.x1, 1]];
        for (const [along, at, s] of edges) {
          const lo = along === "x" ? die.x0 : die.y0, hi = along === "x" ? die.x1 : die.y1;
          for (let u = lo + 300; u <= hi - 300; u += 600) {
            if (along === "y" && chip.launchers.some(ln => Math.abs(u - ln.y) < 450)) continue;
            const a = along === "x" ? [u, at - s * 120, 0.2] : [at - s * 120, u, 0.2];
            const b = along === "x" ? [u, at + s * 450, 35] : [at + s * 450, u, 35];
            wires.push({ layer: bond, r: 12.5, pts: arc(a, b) });
          }
        }
      } else notes.push("The paper says the chip is not wirebonded, so no bonds are drawn.");
      return { kind, parts, boxes, cyls, wires, notes, scope: out, zTop: 4500, zBot: -T - 2500 };
    }
    if (kind === "cavity") {
      // A rectangular cavity machined in two halves split at the chip's surface. The chip spans the narrow width with
      // its ends held in grooves in the walls.
      const ix = Math.max(2600, (die.x1 - die.x0) / 2 - 900), iy = 12000, ih = 4000, wall = 3000;
      const inner = R(cx - ix, cy - iy, cx + ix, cy + iy), out = R(inner.x0 - wall, inner.y0 - wall, inner.x1 + wall, inner.y1 + wall);
      const lo = part("cavlo", "Cavity, lower half", encMat, metalColor, { opacity: 0.5, lift: 0 });
      const hi = part("cavhi", "Cavity, upper half", encMat, metalColor, { opacity: 0.25, lift: 12000 });
      const pin = part("pins", "Coupling pins and connectors", "gold-plated brass, PTFE", "#d8b04a", { opacity: 1, lift: 0 });
      parts.push(lo, hi, pin);
      const ring = (p, z0, z1) => subtract(out, [inner]).forEach(r => box(p, r, z0, z1));
      box(lo, out, -ih - wall, -ih);
      // The grooves: the lower walls stop at the chip's bottom where the die crosses them.
      const groove = R(die.x0 - 50, die.y0 - 50, die.x1 + 50, die.y1 + 50);
      subtract(out, [inner]).flatMap(r => subtract(r, [groove])).forEach(r => box(lo, r, -ih, 0));
      subtract(out, [inner]).flatMap(r => intersect(r, [groove])).forEach(r => box(lo, r, -ih, -T));
      ring(hi, 0, ih);
      box(hi, out, ih, ih + wall);
      for (const s of [-1, 1]) {
        cyls.push({ layer: pin, axis: "y", c: [cx, cy + s * (iy + wall / 2 + 300), ih * 0.5], r: 250, len: wall + 1200 });
        cyls.push({ layer: pin, axis: "y", c: [cx, cy + s * (iy + wall + 1500), ih * 0.5], r: 1100, len: 3000 });
      }
      return { kind, parts, boxes, cyls, wires, notes, scope: out, zTop: ih + wall, zBot: -ih - wall };
    }
    // Coaxial lambda/4 cavity: a bore with a centre stub, the chip in a tunnel that reaches into the bore.
    const rb = 4000, xb = die.x1 + rb - 1500, rt = Math.max(1200, (die.y1 - die.y0) / 2 + 500);
    const body = part("coaxbody", "Cavity body", encMat, metalColor, { opacity: 0.16, lift: 0 });
    const bore = part("coaxbore", "Cavity bore (vacuum)", "vacuum", "#9fd3ff", { opacity: 0.12, lift: 0 });
    const stub = part("stub", "Centre stub (λ/4)", encMat, metalColor, { opacity: 1, lift: 0 });
    const tun = part("tunnel", "Tunnel holding the chip", "vacuum", "#9fd3ff", { opacity: 0.14, lift: 0 });
    parts.push(body, bore, stub, tun);
    const out = R(die.x0 - 2000, cy - rb - 3000, xb + rb + 3000, cy + rb + 3000);
    box(body, out, -16000, 6000);
    cyls.push({ layer: bore, axis: "z", c: [xb, cy, -6000], r: rb, len: 20000 });
    cyls.push({ layer: stub, axis: "z", c: [xb, cy, -11000], r: 1000, len: 10000 });
    cyls.push({ layer: tun, axis: "x", c: [(die.x0 - 2000 + xb) / 2, cy, -T / 2], r: rt, len: xb - die.x0 + 2000 });
    return { kind, parts, boxes, cyls, wires, notes, scope: out, zTop: 6000, zBot: -16000 };
  }

  // ---------------------------------------------------------------- stacking and cutting

  // Boxes of the layers present after `step` (all when step is null), each piece sitting on the highest surface below
  // it. minT: smallest thickness drawn (in um), so nanometre layers stay visible. subT: drawn substrate thickness.
  function stack(model, { step = null, minT = 0, subT = 20, only = null } = {}) {
    const present = model.layers.filter(l => (step == null ? l.until === NEVER : l.step <= step && step < l.until) && (!only || only.includes(l.id)));
    const placed = [];
    for (const l of present) {
      if (l.kind === "substrate") { l.rects.forEach(r => placed.push({ layer: l, ...r, z0: -subT, z1: 0 })); continue; }
      const t = Math.max(l.t, minT);
      for (const r of l.rects) {
        const under = placed.filter(b => overlaps(b, r));
        // Pieces of r labelled by the height of the surface under them, so a piece never spans two heights.
        const height = (x, y) => under.filter(b => inside(b, x, y)).reduce((m, b) => Math.max(m, b.z1), 0);
        const pieces = under.length ? decompose(r, under, height) : [{ ...r, key: 0 }];
        for (const p of pieces) placed.push({ layer: l, x0: p.x0, y0: p.y0, x1: p.x1, y1: p.y1, z0: p.key, z1: p.key + t });
      }
    }
    return placed;
  }

  // The boxes cut by the line y = at (axis "x", lateral coordinate x) or x = at (axis "y"), within [lo, hi] of the
  // lateral coordinate: segments {layer, a0, a1, z0, z1}.
  function cut(boxes, axis, at, lo = -Infinity, hi = Infinity) {
    const out = [];
    for (const b of boxes) {
      const hit = axis === "x" ? b.y0 <= at && at <= b.y1 : b.x0 <= at && at <= b.x1;
      if (!hit) continue;
      const a0 = Math.max(lo, axis === "x" ? b.x0 : b.y0), a1 = Math.min(hi, axis === "x" ? b.x1 : b.y1);
      if (a1 > a0) out.push({ layer: b.layer, a0, a1, z0: b.z0, z1: b.z1 });
    }
    return out;
  }

  const api = { STEP, R, area, inside, overlaps, decompose, subtract, union, intersect, cpw, junction, layout, stack, cut, nativeOxide, chipSize, packageKind, chipLayout, packageParts };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.QVFab3D = api;
})(typeof window !== "undefined" ? window : globalThis);
