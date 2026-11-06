// Checks web/fab3d-engine.js.   node web/tests/fab3d.test.js
const path = require("path");
const F = require(path.join(__dirname, "..", "fab3d-engine.js"));
let fails = 0;
const check = (name, ok, got) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}`}`); if (!ok) fails++; };
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const sumArea = rs => rs.reduce((s, r) => s + F.area(r), 0);
const disjoint = rs => rs.every((a, i) => rs.every((b, j) => i === j || !F.overlaps(a, b)));

// Rectangle algebra.
const outer = F.R(0, 0, 10, 10);
const holes = [F.R(2, 2, 4, 8), F.R(3, 5, 9, 6)];   // overlapping holes, union area 12 + 5 - 1 = 16... (2x6=12, 6x1=6, overlap 1x1)
const sub = F.subtract(outer, holes);
check("subtract: area = outer - union of holes", near(sumArea(sub), 100 - (12 + 6 - 1)), sumArea(sub));
check("subtract: pieces are disjoint", disjoint(sub), sub.length);
const un = F.union([F.R(0, 0, 2, 2), F.R(1, 1, 3, 3)]);
check("union area of two overlapping squares", near(sumArea(un), 7) && disjoint(un), sumArea(un));
check("intersect", near(sumArea(F.intersect(F.R(0, 0, 2, 2), [F.R(1, 1, 3, 3)])), 1), null);

// The junction area of each method is the overlap of its electrodes: 0.2 x 0.2 um for Dolan and Manhattan, 1 x 1 for
// an overlap junction.
for (const [m, want] of [["dolan", 0.04], ["manhattan", 0.04], ["overlap", 1]]) {
  const mdl = F.layout({ geometry: "double_pad", junction: { method: m } });
  check(`${m} junction area ${want} um^2`, near(sumArea(mdl.junctionArea), want, 1e-9), sumArea(mdl.junctionArea));
}

// Layout: stated pad sizes are used, the ground plane and pads do not overlap, and the film thickness is the stated one.
const m = F.layout({ geometry: "double_pad", padL: 400, padW: 120, padGap: 30, film: { material: "Ta", thickness_nm: 200 }, junction: { method: "dolan", bandage: true, ion_clean: true } });
const L = id => m.layers.find(l => l.id === id);
check("stated pad size", near(L("pads").rects[0].x1 - L("pads").rects[0].x0, 400) && near(L("pads").rects[0].y1 - L("pads").rects[0].y0, 120), L("pads").rects[0]);
check("ground and pads disjoint", disjoint([...L("ground").rects, ...L("pads").rects, ...L("lines").rects]), null);
check("film thickness stated", L("ground").t === 0.2 && L("ground").stated, L("ground").t);
check("bandage present when recorded", !!L("bandage"), null);
check("ion clean opens the oxide at the contacts", sumArea(L("surfox").rects) < sumArea([...L("ground").rects, ...L("lines").rects, ...L("pads").rects]) - 1, null);
check("unknown design noted", F.layout({}).notes.length === 2, F.layout({}).notes);

// Stacking: the top electrode sits on the barrier on the bottom electrode at the junction, and on the substrate away
// from it. Thicknesses Al1 0.03, AlOx 0.002, Al2 0.06.
const boxes = F.stack(m, { step: null });
const [jx, jy] = m.junction;
const at = (id, x, y) => boxes.filter(b => b.layer.id === id && x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1);
const top = at("al2", jx, jy)[0], away = at("al2", jx + 1.2, jy)[0];
check("Al2 on the barrier at the junction", top && near(top.z0, 0.032, 1e-9) && near(top.z1, 0.092, 1e-9), top && [top.z0, top.z1]);
check("Al2 on the substrate beside it", away && near(away.z0, 0, 1e-12), away && away.z0);
check("pads sit on the substrate", boxes.filter(b => b.layer.id === "pads").every(b => b.z0 === 0 && near(b.z1, 0.2)), null);
check("finished chip has no resist", !boxes.some(b => b.layer.kind === "resist"), null);

// Steps: before patterning the film is a blanket, during the junction steps the bilayer resist is present.
const at1 = F.stack(m, { step: 1 }).map(b => b.layer.id);
check("step 1: substrate and blanket film only", [...new Set(at1)].join(",") === "substrate,blanket", [...new Set(at1)]);
const at6 = new Set(F.stack(m, { step: 6 }).map(b => b.layer.id));
check("step 6: bilayer, first Al and Al on the resist", at6.has("bilayer") && at6.has("al1") && at6.has("al1x") && !at6.has("al2"), [...at6]);

check("cross_type is drawn as Manhattan", F.layout({ junction: { method: "cross_type" } }).method === "manhattan", null);
check("double_angle drawn as Dolan, with a note", F.layout({ geometry: "xmon", junction: { method: "double_angle" } }).notes.length === 1, F.layout({ geometry: "xmon", junction: { method: "double_angle" } }).notes);

// The oxide that coats the bottom electrode is the tunnel barrier only under the top electrode.
check("barrier = junction area, coating elsewhere", near(sumArea(L("barrier").rects), 0.04, 1e-9) && !L("alox").rects.some(r => F.overlaps(r, L("barrier").rects[0])), sumArea(L("barrier").rects));

// Minimum thickness keeps nanometre layers visible.
const thick = F.stack(m, { minT: 0.5 }).find(b => b.layer.id === "barrier");
check("minimum drawn thickness", near(thick.z1 - thick.z0, 0.5), thick.z1 - thick.z0);

// Cross-section through the junction along x shows Al1, the barrier and Al2 stacked there.
const seg = F.cut(boxes, "x", jy, jx - 0.05, jx + 0.05);
const ids = [...new Set(seg.map(s => s.layer.id))].sort().join(",");
check("cut through the junction", ids === "al1,al2,barrier,substrate", ids);
process.exit(fails ? 1 : 0);
