// Checks web/fab-engine.js against values computed independently from the CODATA 2018 exact constants.   node web/tests/fab.test.js
const path = require("path");
const F = require(path.join(__dirname, "..", "fab-engine.js"));
let fails = 0;
const near = (name, got, want, rel = 1e-3) => {
  const ok = Math.abs(got - want) <= rel * Math.abs(want);
  console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${got.toPrecision(6)} (expected ${want})`);
  if (!ok) fails++;
};
near("Phi0 (Wb)", F.Phi0, 2.067833848e-15, 1e-9);
near("EJ/h for Ic = 1 nA (GHz)", F.ejGHzFromIc(1e-9), 0.496684, 1e-5);          // Phi0 Ic / (2 pi h)
near("EC/h for C = 80 fF (GHz)", F.ecGHzFromC(80), 0.242128, 1e-5);             // e^2 / (2 C h)
near("C for EC/h = 0.25 GHz (fF)", F.cFromEcGHz(0.25), 77.4809, 1e-5);
near("Al gap, Tc = 1.2 K (ueV)", F.gap_ueV(1.2), 182.412, 1e-5);                 // 1.764 kB Tc
near("Ic Rn for Al, Tc = 1.2 K (uV)", F.icRnProduct_uV(1.2), 286.532, 1e-5);     // pi Delta / 2e
near("EJ round trip through Rn", F.ejGHzFromRn(F.rnFromEjGHz(15)), 15, 1e-12);
near("EJ/h for Rn = 10 kOhm, Al (GHz)", F.ejGHzFromRn(1e4, 1.2), 14.2316, 1e-5);
near("frequency spread from a 4.6 % Rn spread", F.freqSpreadFromRnSpread(4.6), 2.3, 1e-12);
near("Dolan overlap, h 0.5, 30 deg, bridge 0.2", F.dolanOverlap(0.5, 30, 0.2), 2 * 0.5 * Math.tan(Math.PI / 6) - 0.2, 1e-12);
const m = F.manhattan(0.7, 45, 0.2, 0.15);
if (!(m.shadowsOther1 && m.shadowsOther2 && Math.abs(m.area - 0.03) < 1e-12)) { console.log("FAIL manhattan shadow condition"); fails++; } else console.log("ok   manhattan shadow condition");
// Line-of-sight deposition. A trench of width 1 in a resist of height 2 on a substrate.
const trench = [{ x: -10, y: -1, w: 21, h: 1, kind: "substrate" }, { x: -10, y: 0, w: 10, h: 2, kind: "resist" }, { x: 1, y: 0, w: 10, h: 2, kind: "resist" }];
const v = F.lineOfSight(trench, 0, { t: 1, xa: -5, xb: 6 });
near("vertical beam: floor gets the opening width", v.area.floor, 1, 1e-2);
near("vertical beam: resist top gets the rest", v.area.top, 10, 1e-2);
const st = (v.strips.find(s => s.on === "floor") || {});
near("vertical beam: floor strip spans the opening", st.x1 - st.x0, 1, 1e-2);
// At 45 deg the shadow h tan(theta) = 2 exceeds the opening: nothing reaches the floor, all of it hits the far wall.
const w = F.lineOfSight(trench, 45, { t: 1, xa: -5, xb: 6 });
if (w.area.floor > 1e-9) { console.log("FAIL steep beam reaches the floor"); fails++; } else console.log("ok   steep beam: the floor of a narrow trench gets nothing (Manhattan shadowing)");
near("steep beam: wall metal equals what entered the opening", w.area.wall, 1 * Math.cos(Math.PI / 4), 2e-2);
const wall = w.strips.find(s => s.on === "wall");
near("steep beam: wall strip height = opening / tan(theta)", wall.y1 - wall.y0, 1, 2e-2);
near("steep beam: wall film thickness t sin(theta)", wall.thick, Math.sin(Math.PI / 4), 1e-9);
// Shallow 20 deg: shadow 2 tan 20 = 0.728, floor strip 1 - 0.728 wide.
const s20 = F.lineOfSight(trench, 20, { t: 1, xa: -5, xb: 6 });
const fl = s20.strips.find(s => s.on === "floor");
near("20 deg: floor strip width = w - h tan(theta)", fl.x1 - fl.x0, 1 - 2 * Math.tan(20 * Math.PI / 180), 5e-2);   // sampled with rays about 0.01 apart
process.exit(fails ? 1 : 0);
