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
process.exit(fails ? 1 : 0);
