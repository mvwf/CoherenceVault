// Checks web/spectrum-engine.js, the model spectrum against flux on the device cards of a paper page.
//   node web/tests/spectrum.test.js
// The levels themselves are checked against scqubits in levels.test.js; this file checks what is built on them: the
// SQUID formula, the mirrored sweep, the sweet spots, the inversion f01 -> flux and the reading of a record.
const path = require("path");
const S = require(path.join(__dirname, "..", "spectrum-engine.js"));
const L = require(path.join(__dirname, "..", "levels-engine.js"));

let fails = 0, n = 0;
const check = (ok, msg) => { n++; if (!ok) { fails++; console.log(`FAIL ${msg}`); } };
const close = (a, b, tol, msg) => check(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// SQUID EJ (Koch et al. 2007, Sec. II B): EJmax at 0, d EJmax at 1/2, symmetric SQUID EJmax |cos(pi Phi)|, and the
// two-junction form |EJ1 e^{i pi Phi} + EJ2 e^{-i pi Phi}| for any flux.
close(S.squidEJ(10, 0.3, 0), 10, 1e-12, "squidEJ at 0");
close(S.squidEJ(10, 0.3, 0.5), 3, 1e-12, "squidEJ at 1/2 is d EJmax");
close(S.squidEJ(10, 0, 0.2), 10 * Math.cos(Math.PI * 0.2), 1e-12, "symmetric SQUID");
for (const [EJ1, EJ2, f] of [[4, 6, 0.13], [7, 2, 0.37], [5, 5, 0.41]]) {
  const re = (EJ1 + EJ2) * Math.cos(Math.PI * f), im = (EJ2 - EJ1) * Math.sin(Math.PI * f);
  close(S.squidEJ(EJ1 + EJ2, (EJ2 - EJ1) / (EJ1 + EJ2), f), Math.hypot(re, im), 1e-12, `squidEJ two-junction form ${EJ1},${EJ2},${f}`);
}

// The sweep agrees with levels-engine at full resolution, and the mirrored half equals a direct solve.
const flx = { kind: "fluxonium", EJ: 4.372, EC: 0.89, EL: 0.511 };
for (const f of [0, 0.0104, 0.25, 0.5, 0.8]) {
  const E = L.fluxoniumLevels(flx.EJ, flx.EC, flx.EL, f, 3);
  close(S.levelsAt(flx, f).f01, E[1] - E[0], 1e-5 * (E[1] - E[0]), `fluxonium sweep grid N=${S.FLUX_N} at ${f}`);
}
const sw = S.sweep(flx, 20);
check(sw.length === 41 && sw[0].flux === 0 && sw[40].flux === 1, "sweep spans one period");
const p = sw.find(q => Math.abs(q.flux - 0.725) < 1e-9);
close(p.f01, S.levelsAt(flx, 0.725).f01, 1e-6, "mirrored point equals direct solve (fluxonium even about 1/2)");
const sq = { kind: "squid", EC: 0.227, EJmax: 13.51, d: 3.897 / 13.51 };
const T = L.transmonLevels(S.squidEJ(13.51, sq.d, 0.3), 0.227, 0.5, 3);
close(S.levelsAt(sq, 0.3).f01, T[1] - T[0], 1e-12, "squid f01 is the transmon at EJ(Phi)");
close(S.levelsAt(sq, 0.7).f01, S.levelsAt(sq, 0.3).f01, 1e-9, "squid spectrum even about 1/2");

// Sweet spots have zero slope; a symmetric SQUID has no sweet spot at 1/2.
for (const [m, s] of [[sq, 0], [sq, 0.5], [flx, 0], [flx, 0.5]]) {
  const h = 1e-4, slope = (S.levelsAt(m, s + h).f01 - S.levelsAt(m, s - h).f01) / (2 * h);
  const away = Math.abs(S.levelsAt(m, s + 0.1).f01 - S.levelsAt(m, s).f01) / 0.1;
  check(Math.abs(slope) < 1e-3 * away, `${m.kind} sweet spot ${s}: slope ${slope} against ${away} 0.1 away`);
}
check(S.sweetSpots({ kind: "squid", d: 0 }).join() === "0", "symmetric SQUID: one sweet spot");
check(S.sweetSpots(sq).join() === "0,0.5" && S.sweetSpots(flx).join() === "0,0.5" && !S.sweetSpots({ kind: "fixed" }).length, "sweet spot lists");
check(S.awayDirection(sq, 0) === "down" && S.awayDirection(sq, 0.5) === "up", "transmon: down from the top, up from the bottom");
check(S.awayDirection({ kind: "fluxonium", EJ: 5.57, EC: 1.08, EL: 0.64 }, 0.5) === "up", "fluxonium: up from half flux");

// Inversion: f01 -> flux, and null outside the model range.
const fTarget = S.levelsAt(sq, 0.21).f01;
close(S.fluxForF01(sq, fTarget), 0.21, 1e-8, "fluxForF01 inverts the squid curve");
check(S.fluxForF01(sq, 50) === null, "fluxForF01 null above the top");
check(S.fluxForF01({ kind: "fixed", EJ: 10, EC: 0.2 }, 4) === null, "fluxForF01 null for a fixed transmon");

// Reading a record (an2025zz D1 as built in data/build): QB1 is a single junction, QB2 a SQUID with a stated EJ range.
const dev = { qubit: { tunability: "mixed" }, sub_devices: [{ label: "QB1", attributes: { junction_config: "single_junction" } }, { label: "QB2", attributes: { junction_config: "squid" } }] };
const meas = [
  { quantity: "f01", value_si: "3952000000.0", statistic: "min", labels: "QB2", flux_Phi0: "" },
  { quantity: "f01", value_si: "5369000000.0", statistic: "max", labels: "QB2", flux_Phi0: "" },
  { quantity: "EJ", value_si: "3897000000.0", statistic: "min", labels: "QB2", flux_Phi0: "" },
  { quantity: "EJ", value_si: "13510000000.0", statistic: "max", labels: "QB2", flux_Phi0: "" }];
const qb1 = S.recordInputs({ type: "transmon", label: "QB1", EJ_GHz: "9.875", EC_MHz: "225.0", f01_GHz: "3.991" }, meas, dev, false);
const m1 = S.buildModel(qb1);
check(m1.kind === "fixed" && m1.EJ === 9.875 && m1.EC === 0.225, `QB1 fixed ${JSON.stringify(m1)}`);
check(S.operatingPoint(m1, qb1).how === "fixed" && S.statedBand(qb1).join() === "3.991,3.991", "QB1 operating point and band");
const qb2 = S.recordInputs({ type: "transmon", label: "QB2", EJ_GHz: "", EC_MHz: "227.0", f01_GHz: "4.4" }, meas, dev, false);
const m2 = S.buildModel(qb2);
check(m2.kind === "squid" && m2.EJmax === 13.51 && m2.dSource === "range" && Math.abs(m2.d - 3.897 / 13.51) < 1e-12, `QB2 squid ${JSON.stringify(m2)}`);
check(S.statedBand(qb2).join() === "3.952,5.369", "QB2 band is the stated range");
const op2 = S.operatingPoint(m2, qb2);
check(op2.how === "from_f01" && op2.fStated === 4.4 && Math.abs(S.levelsAt(m2, op2.flux).f01 - 4.4) < 1e-5, `QB2 operating point ${JSON.stringify(op2)}`);
// A SQUID without a stated EJ range or symmetry: symmetric assumed and said so; stated symmetric is "stated".
check(S.buildModel({ type: "transmon", EC: 0.3, EJ: 20, f01: [], junctionConfig: "squid", tunability: "flux_tunable" }).dSource === "assumed", "SQUID symmetric assumed");
check(S.buildModel({ type: "transmon", EC: 0.3, EJ: 20, f01: [], junctionConfig: "symmetric_squid" }).dSource === "stated", "symmetric SQUID stated");
check(S.buildModel({ type: "transmon", EC: 0.3, EJ: null, ratio: 50, f01: [] }).kind === "unknown", "tunability not stated");
check(S.buildModel({ type: "transmon", EC: 0.3, f01: [] }) === null && S.buildModel({ type: "fluxonium", EJ: 4, EC: 1, f01: [] }) === null, "not enough for a model");
// A stated flux (fluxonium coupler D2 at 0.0104 Phi0) and a stated sweet spot.
const d2 = S.recordInputs({ type: "fluxonium", label: "", EJ_GHz: "4.372", EC_MHz: "890.0", EL_GHz: "0.511", f01_GHz: "4.959" },
  [{ quantity: "f01", value_si: "4959000000.0", statistic: "reported", labels: "", flux_Phi0: "0.0104" }], {}, true);
check(JSON.stringify(S.operatingPoint(S.buildModel(d2), d2)) === JSON.stringify({ flux: 0.0104, fStated: 4.959, how: "flux" }), "stated flux");
const ss = S.recordInputs({ type: "fluxonium", label: "", EJ_GHz: "6.23", EC_MHz: "1250.0", EL_GHz: "0.86", f01_GHz: "0.255" },
  [{ quantity: "f01", value_si: "255000000.0", statistic: "reported", labels: "", flux_Phi0: "sweet_spot" }], {}, true);
check(S.operatingPoint(S.buildModel(ss), ss).flux === 0.5, "sweet_spot resolves to the nearest model sweet spot (half flux)");
// Labels: an unlabelled value belongs to a labelled row only when the device has one qubit row.
check(S.labelMatch({ labels: "QB1; QB2" }, "QB2", false) && !S.labelMatch({ labels: "" }, "QB2", false) && S.labelMatch({ labels: "" }, "QB2", true), "labelMatch");
close(S.wrap(-0.03373), 0.96627, 1e-12, "wrap into one period");

// Charge-sensitive transmons (EJ/EC below about 20): f01 is a spread over ng in [0, 1/2], with its ends at ng = 0 and
// 1/2, and a stated f01 is compared with the spread. pan2022engineering S1-Q1 (EJ 4.67, EC 1.4, EJ/EC 3.3) states
// 6.833 GHz, inside the spread. A deep transmon (EJ/EC 50) is not charge sensitive and keeps the plain comparison.
const cpb = { kind: "fixed", EJ: 4.67, EC: 1.4 };
check(S.chargeSensitive(cpb, 0) && !S.chargeSensitive({ kind: "fixed", EJ: 10, EC: 0.2 }, 0) && !S.chargeSensitive(flx, 0), "charge-sensitive threshold");
const cs = S.chargeSpread(cpb, 0), e0 = L.transmonLevels(4.67, 1.4, 0, 2), e5 = L.transmonLevels(4.67, 1.4, 0.5, 2);
close(cs.hi, Math.max(e0[1] - e0[0], e5[1] - e5[0]), 1e-12, "spread top at an end of [0, 1/2]");
close(cs.lo, Math.min(e0[1] - e0[0], e5[1] - e5[0]), 1e-12, "spread bottom at an end of [0, 1/2]");
const c1 = S.compareStated(cpb, 0, 6.833);
check(c1.charge && c1.pct === 0, `stated inside the spread ${JSON.stringify(c1)}`);
close(S.compareStated(cpb, 0, 8).pct, (cs.hi / 8 - 1) * 100, 1e-9, "stated above the spread: % from the top edge");
close(S.compareStated({ kind: "fixed", EJ: 10, EC: 0.2 }, 0, 4).pct, (S.levelsAt({ kind: "fixed", EJ: 10, EC: 0.2 }, 0).f01 / 4 - 1) * 100, 1e-9, "deep transmon: plain comparison");
const swc = S.sweep(sq, 20);
check(swc[0].f01lo === swc[0].f01hi && swc[20].f01hi > swc[20].f01lo, "SQUID spread appears only where EJ/EC is small (near half flux)");

console.log(`${n} spectrum checks, ${fails} failures`);
process.exit(fails ? 1 : 0);
