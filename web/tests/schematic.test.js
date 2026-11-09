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
process.exit(fails ? 1 : 0);
