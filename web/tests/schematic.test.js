// Checks web/schematic-engine.js: the topology follows the recorded fields and never invents what is not stated.
//   node web/tests/schematic.test.js
const path = require("path");
const S = require(path.join(__dirname, "..", "schematic-engine.js"));
let fails = 0;
const yes = (name, cond) => { console.log(`${cond ? "ok  " : "FAIL"} ${name}`); if (!cond) fails++; };

const xmon = S.topology({ type: "transmon", qubit: { junction_config: "single_junction", capacitor_geometry: "xmon", readout_resonator: "cpw_quarter_wave",
  readout_coupling: "capacitive", feedline_coupling: "inductive", readout_port: "hanger", drive_line: "through_readout_resonator", flux_bias: "none" } });
yes("xmon is grounded", xmon.core.ground === "grounded");
yes("single junction stated", xmon.core.element.kind === "junction" && xmon.core.element.stated);
yes("quarter-wave hanger, inductive to the feedline", xmon.readout.resonator.kind === "cpw_quarter_wave" && xmon.readout.port.kind === "hanger" && xmon.readout.feedCoupling.kind === "inductive");
yes("everything stated", S.completeness(xmon).missing.length === 0);

const bare = S.topology({ type: "transmon", qubit: { readout: "planar_resonator", tunability: "flux_tunable" } });
yes("planar readout without kind is CPW, not stated", bare.readout.resonator.kind === "cpw_unspecified" && !bare.readout.resonator.stated);
yes("a tunable qubit without flux_bias gets no invented flux line", bare.flux.kind === "unknown" && !bare.flux.stated);
yes("junctions not stated when junction_config is missing", !bare.core.element.stated);
yes("missing items are listed", S.completeness(bare).missing.includes("measurement port") && S.completeness(bare).missing.includes("flux bias"));

const squid = S.topology({ type: "transmon", qubit: { junction_config: "squid", flux_bias: "line_and_coil" } });
yes("squid without symmetry", squid.core.element.kind === "squid" && squid.core.element.symmetric === null);
yes("line and coil", squid.flux.kind === "line_and_coil");

const flx = S.topology({ type: "fluxonium", qubit: { superinductance: "junction_array", n_array_junctions: 300, capacitor_geometry: "double_pad", readout_resonator: "lumped_lc" } });
yes("fluxonium has an array of 300", flx.core.superL.kind === "junction_array" && flx.core.superL.n === 300);
yes("double pad is floating", flx.core.ground === "floating");
yes("lumped readout", flx.readout.resonator.kind === "lumped_lc");

const cav = S.topology({ type: "fluxonium", qubit: { readout_resonator: "cavity_3d_rectangular", readout_port: "inline_transmission" } });
yes("3D cavity couples through a pin by default", cav.readout.threeD && cav.readout.feedCoupling.kind === "pin" && !cav.readout.feedCoupling.stated);

const fq = S.topology({ type: "flux_qubit", qubit: { n_loop_junctions: 3, qubits_per_resonator: 2 } });
yes("flux qubit loop of 3", fq.core.element.kind === "loop" && fq.core.element.n === 3);
yes("shared resonator", fq.sharing === 2);

const res = S.topology({ type: "resonator_cpw", resonator: { kind: "cpw_quarter_wave", feedline_coupling: "capacitive", port: "hanger" } });
yes("resonator-only topology", res.kind === "resonator" && res.resonator.kind === "cpw_quarter_wave" && S.completeness(res).missing.length === 0);
yes("resonator without block: kind from type, not stated", S.topology({ type: "resonator_lumped" }).resonator.kind === "lumped_lc" && !S.topology({ type: "resonator_lumped" }).resonator.stated);
yes("other device types draw nothing", S.topology({ type: "josephson_junction" }) === null);
// The dipole a drive couples to
yes("double pad: dipole between the islands", flx.core.dipole === "island_to_island");
yes("xmon: dipole from island to ground", xmon.core.dipole === "island_to_ground");
yes("unknown grounding: no dipole drawn", bare.core.dipole === null);
// Standing-wave envelopes along a transmission-line resonator (drawn with the open end of a lambda/4 on the left).
const close = (a, b) => Math.abs(a - b) < 1e-9;
yes("lambda/4: voltage antinode at the open end, node at the short", close(S.envelopeAt("cpw_quarter_wave", "V", 0), 1) && close(S.envelopeAt("cpw_quarter_wave", "V", 1), 0));
yes("lambda/4: current node at the open end, antinode at the short", close(S.envelopeAt("cpw_quarter_wave", "I", 0), 0) && close(S.envelopeAt("cpw_quarter_wave", "I", 1), 1));
yes("lambda/2: voltage antinodes at both ends, node in the middle", close(S.envelopeAt("cpw_half_wave", "V", 0), 1) && close(S.envelopeAt("cpw_half_wave", "V", 1), 1) && close(S.envelopeAt("cpw_half_wave", "V", 0.5), 0));
yes("lambda/2: current antinode in the middle", close(S.envelopeAt("cpw_half_wave", "I", 0.5), 1) && close(S.envelopeAt("cpw_half_wave", "I", 0), 0));
yes("V and I envelopes are in quadrature (V^2 + I^2 = 1)", [0, 0.2, 0.5, 0.8, 1].every(x => ["cpw_quarter_wave", "cpw_half_wave"].every(k => close(S.envelopeAt(k, "V", x) ** 2 + S.envelopeAt(k, "I", x) ** 2, 1))));
const samp = S.envelope("cpw_quarter_wave", "V", 10);
yes("envelope sampling: n + 1 points from x = 0 to 1, values in [0, 1]", samp.length === 11 && samp[0].x === 0 && samp[10].x === 1 && samp.every(p => p.v >= 0 && p.v <= 1) && close(samp[5].v, Math.cos(Math.PI / 4)));
yes("no envelope for a lumped or 3D resonator", S.envelope("lumped_lc", "V") === null && S.envelopeAt("cavity_3d_rectangular", "I", 0.5) === null && S.envelopeEnds("lumped_lc") === null);
yes("end labels: open/short for lambda/4, open/open for lambda/2", S.envelopeEnds("cpw_quarter_wave").join("-") === "open-short" && S.envelopeEnds("cpw_half_wave").join("-") === "open-open");
yes("a coil couples to the current, a capacitor to the voltage", S.couplesTo("inductive") === "I" && S.couplesTo("mixed") === "I" && S.couplesTo("capacitive") === "V" && S.couplesTo(null) === "V");
// The elements a drawing explains, and their plain-language cards
const keys = t => S.parts(t).map(p => p.key);
yes("xmon: elements in signal order, every one stated", keys(xmon).join(" ") === "qubit drive junction shunt ground dipole qcoupling resonator fcoupling port"
  && S.parts(xmon).every(p => p.stated));
yes("a fixed-frequency qubit gets no flux element", !keys(xmon).includes("flux"));
yes("a tunable qubit with no flux_bias gets an unstated flux element", S.parts(bare).find(p => p.key === "flux").stated === false);
yes("fluxonium has a superinductance element", keys(flx).includes("superL"));
yes("unstated parts follow the topology", ["junction", "shunt", "qcoupling", "fcoupling", "port", "drive", "resonator"].every(k => S.parts(bare).find(p => p.key === k).stated === false));
yes("every missing item of completeness maps to a drawn element", [bare, cav, fq, S.topology({ type: "resonator_lumped" })].every(t =>
  S.completeness(t).missing.every(m => keys(t).includes(S.MISSING_PART[m]))));
yes("stored values sit on their element", S.parts(xmon).find(p => p.key === "qcoupling").values.includes("g_qr_MHz")
  && S.parts(xmon).find(p => p.key === "resonator").values.includes("kappa_MHz") && S.parts(res).find(p => p.key === "resonator").values.includes("f_res_GHz"));
yes("resonator-only device: resonator, coupling, port", keys(res).join(" ") === "resonator coupling port");
const allCards = [xmon, bare, squid, flx, cav, fq, res].flatMap(t => S.parts(t).map(p => [p.key, S.partInfo(p.key, t)]));
yes("every element has a name, a what and a coherence sentence", allCards.every(([, c]) => c && c.name && c.what && c.why));
yes("card text has no em dashes or semicolons", allCards.every(([, c]) => !/[—;]/.test(c.what + c.why + c.name)));
yes("the readout card names the Purcell effect", /Purcell/.test(S.partInfo("resonator", xmon).why));
yes("a SQUID card talks about flux noise", /flux noise/i.test(S.partInfo("junction", squid).why));
// Loss budget: coherence limits from stored values (model values). Inputs are real records, the hand checks in comments.
const near = (a, b, tol = 1e-3) => Math.abs(a / b - 1) < tol;
// riste2012millisecond D1: g 66 MHz, kappa 0.72 MHz, f01 4.387 GHz, f_r 6.551 GHz. Delta = -2164 MHz,
// T1 = Delta^2 / (2 pi kappa g^2) = 4682896 / (2 pi 0.72 4356) = 237.6 us (the paper states 240 us).
const riste = S.lossBudget({ type: "transmon", f01_GHz: "4.387", f_readout_GHz: "6.551", kappa_MHz: "0.72", g_qr_MHz: "66", T1_us: "140", T1_purcell_us: "240" });
yes("Purcell from g: riste2012millisecond 237.6 us", near(riste.channels[0].T1_us, 237.637) && riste.channels[0].via === "g");
yes("the paper's own Purcell limit is carried as stored", riste.statedPurcell_us === 240);
yes("Purcell limits riste's qubit (238 us against 140 us measured), 59 % of the decay", riste.answer === "purcell" && near(riste.limiting.share, 140 / 237.637));
// sung2020multi D1: chi 0.115 MHz, alpha -207.3 MHz, f01 3.5435, f_r 7.249 GHz, kappa 4.18 MHz.
// g^2 = chi |Delta (Delta + alpha) / alpha| = 0.115 * 3705.5 * 3912.8 / 207.3 = 8043, g = 89.68 MHz, T1 = 65.0 us.
const sung = S.lossBudget({ type: "transmon", f01_GHz: 3.5435, f_readout_GHz: 7.249, kappa_MHz: 4.18, chi_MHz: 0.115, anharmonicity_MHz: -207.3, T1_us: 58 });
yes("g from chi for a transmon: sung2020multi g 89.7 MHz, T1 65.0 us", sung.channels[0].via === "chi" && near(sung.channels[0].inputs.g_MHz, 89.68, 1e-3) && near(sung.channels[0].T1_us, 65.0, 1e-3));
yes("two_chi is halved, and a positive alpha is read as -|alpha|", near(S.lossBudget({ type: "transmon", f01_GHz: 3.5435, f_readout_GHz: 7.249, kappa_MHz: 4.18, two_chi_MHz: 0.23, anharmonicity_MHz: 207.3 }).channels[0].T1_us, 65.0, 1e-3));
yes("inside the straddling regime chi does not give g", S.lossBudget({ type: "transmon", f01_GHz: 5, f_readout_GHz: 4.9, kappa_MHz: 1, chi_MHz: 1, anharmonicity_MHz: -200 }).channels[0].T1_us === null);
// daum2025parasitic D1 AA: p_MS 3.63e-4, tan 0.0078 (normalised to MS), f01 4.785 GHz. T1 = 1/(2 pi 4785 MHz 3.63e-4 0.0078) = 11.75 us.
const daum = S.lossBudget({ type: "transmon", f01_GHz: 4.785, f_readout_GHz: 7.397, kappa_MHz: 2.439, g_qr_MHz: 63, T1_us: 13,
  participation: { value: 3.63e-4, kind: "p_MS" }, tanSurface: { value: 0.0078, statistic: "fit_parameter" } });
yes("dielectric limit from participation: daum2025parasitic AA 11.75 us", near(daum.channels[1].T1_us, 11.7473));
yes("dielectric limits daum's AA, within the 20 % scatter of its 13 us T1", daum.answer === "dielectric" && daum.channels[1].consistent);
const miss = S.lossBudget({ type: "transmon", f01_GHz: 5, T1_us: 50 });
yes("missing inputs are named, nothing is guessed", miss.computed.length === 0 && miss.channels[0].missing.some(m => /f_r/.test(m)) && miss.channels[0].missing.some(m => /κ/.test(m)) && miss.answer === null);
yes("a stated Purcell filter stops the single-mode formula", S.lossBudget({ type: "transmon", f01_GHz: 5, f_readout_GHz: 7, kappa_MHz: 1, g_qr_MHz: 100, purcellFilter: true }).channels[0].T1_us === null);
yes("no transmon formula for a fluxonium", S.lossBudget({ type: "fluxonium", f01_GHz: 0.163, f_readout_GHz: 7.54, kappa_MHz: 20.2, g_qr_MHz: 40 }).channels[0].T1_us === null);
// mencia2025raising D1 A: the leading-order formula gives 8.9 us against a measured 150 us, so it does not hold there.
const bad = S.lossBudget({ type: "transmon", f01_GHz: 6.85, f_readout_GHz: 20.93, kappa_MHz: 11.46, g_qr_MHz: 556, T1_us: 150 });
yes("a limit far below the measured T1 is marked and left out of the answer", !bad.channels[0].consistent && bad.limiting === null && bad.answer === null && bad.rest === 1);
yes("a far limit leaves the decay to something not modelled", S.lossBudget({ type: "transmon", f01_GHz: 4.9692, f_readout_GHz: 10.9754, kappa_MHz: 0.1, g_qr_MHz: 164.5, T1_us: 84 }).answer === "other");
// Physics audit 2026-12-01: two channels each explaining 45 % leave 10 % unmodelled, so the answer is a channel, not
// "other". f01 5 GHz, f_r 7 GHz, kappa 1 MHz, g 100 MHz: Purcell T1 = 2000^2 / (2 pi 1 100^2) = 63.66 us. The
// dielectric limit is set to the same 63.66 us, and the measured T1 to 0.45 x 63.66 = 28.65 us.
const pt45 = 1 / (2 * Math.PI * 5e9 * 63.662e-6);
const two45 = S.lossBudget({ type: "transmon", f01_GHz: 5, f_readout_GHz: 7, kappa_MHz: 1, g_qr_MHz: 100, T1_us: 28.648,
  participation: { value: pt45 / 1e-3, kind: "p_MS" }, tanSurface: { value: 1e-3, statistic: "fit_parameter" } });
yes("45/45/10: shares 45 % and 45 %, unmodelled share 1 - 0.90 = 10 %", near(two45.computed[0].share, 0.45, 1e-3) && near(two45.computed[1].share, 0.45, 1e-3) && near(two45.rest, 0.10, 1e-2));
yes("45/45/10: the answer is a modelled channel, not \"other\"", two45.answer === "purcell" || two45.answer === "dielectric");
// 30/30/40: the leftover 40 % is larger than either channel, so "other", although it is less than half.
const three = S.lossBudget({ type: "transmon", f01_GHz: 5, f_readout_GHz: 7, kappa_MHz: 1, g_qr_MHz: 100, T1_us: 0.3 * 63.662,
  participation: { value: pt45 / 1e-3, kind: "p_MS" }, tanSurface: { value: 1e-3, statistic: "fit_parameter" } });
yes("30/30/40: leftover 40 % exceeds every channel, so \"other\"", near(three.rest, 0.4, 1e-3) && three.answer === "other");
// One channel: "other" exactly when the channel explains less than half (rest = 1 - share > share).
const one = t1 => S.lossBudget({ type: "transmon", f01_GHz: 5, f_readout_GHz: 7, kappa_MHz: 1, g_qr_MHz: 100, T1_us: t1 }).answer;
yes("one channel at 55 % is the answer, at 45 % the leftover wins", one(0.55 * 63.662) === "purcell" && one(0.45 * 63.662) === "other");
yes("flux-line channel only with an on-chip flux line, with its missing inputs", S.lossBudget({ fluxLine: true }).channels.some(c => c.key === "flux" && c.missing.length) && !S.lossBudget({}).channels.some(c => c.key === "flux"));
yes("surface loss tangent: fitted MS value before a bound, never the junction or bulk", S.pickSurfaceTan([
  { value: "0.00089", statistic: "bound", notes: "Substrate-metal interface" }, { value: "0.0035", statistic: "fit_parameter", notes: "interface loss tangent of the Josephson junction region" },
  { value: "0.00083", statistic: "fit_parameter", notes: "Substrate-metal interface loss tangent from the alternative fit" }, { value: "5e-7", statistic: "reported", notes: "Bulk Si dielectric loss tangent" }]).value === "0.00083");
process.exit(fails ? 1 : 0);
