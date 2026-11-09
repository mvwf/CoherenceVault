/* schematic-engine.js: the topology of a device's circuit, read from its record, for the circuit schematics on paper
 * pages (schematic.js draws them). Pure, tested by web/tests/schematic.test.js.
 *
 * Every element comes from a recorded field. A field the record does not have is marked `stated: false`, and the
 * drawing shows it dashed and labelled "not stated" instead of guessing. In particular a flux line is drawn only when
 * flux_bias says there is one, and a readout coupling or port only when the record says which.
 */
(function (root) {
  "use strict";
  const QUBIT_TYPES = ["transmon", "fluxonium", "flux_qubit", "gatemon"];
  const RESONATOR_TYPES = ["resonator_cpw", "resonator_lumped", "resonator_stripline", "cavity_3d"];
  const is3D = v => /^cavity_3d|^rectangular_3d|^cylindrical_3d|^elliptical|^coaxial/.test(v || "");

  // The qubit's nonlinear element and shunt, from type, junction_config, superinductance and the loop fields.
  function qubitCore(d) {
    const q = d.qubit || {};
    const jc = q.junction_config;
    const tunable = q.tunability === "flux_tunable" || /squid/.test(jc || "");
    let element;
    if (d.type === "flux_qubit" || jc === "multi_junction") element = { kind: "loop", n: q.n_loop_junctions || null, alpha: q.small_junction_ratio || null, stated: !!(jc || d.type === "flux_qubit") };
    else if (d.type === "gatemon" || jc === "nanowire_junction") element = { kind: "nanowire", gate: true, stated: true };
    else if (/squid/.test(jc || "")) element = { kind: "squid", symmetric: jc === "symmetric_squid" ? true : jc === "asymmetric_squid" ? false : null, stated: true };
    else element = { kind: "junction", stated: jc === "single_junction" };
    const superL = d.type === "fluxonium" ? { kind: q.superinductance || "junction_array", n: q.n_array_junctions || null, stated: !!q.superinductance } : null;
    const geom = q.capacitor_geometry || null;
    const ground = q.ground_connection || (["double_pad", "3d_antenna", "parallel_plate"].includes(geom) ? "floating" : ["xmon", "single_pad"].includes(geom) ? "grounded" : null);
    // The charge dipole a capacitive drive or readout line couples to: island to island when floating, island to ground
    // when grounded, unknown when neither is recorded.
    const dipole = ground === "floating" ? "island_to_island" : ground === "grounded" ? "island_to_ground" : null;
    return { element, superL, shunt: { geometry: geom, stated: !!geom }, ground, groundStated: !!q.ground_connection || !!geom, tunable, dipole };
  }

  function flux(q, tunable, loop) {
    if (q.flux_bias) return { kind: q.flux_bias, stated: true };
    return tunable || loop ? { kind: "unknown", stated: false } : { kind: "none", stated: true };
  }

  // Readout element and how it reaches the outside.
  function readout(q) {
    const res = q.readout_resonator || (q.readout === "3d_cavity" ? "cavity_3d_unspecified" : q.readout === "planar_resonator" ? "cpw_unspecified" : null);
    return {
      resonator: { kind: res, stated: !!q.readout_resonator, known: !!res },
      qubitCoupling: { kind: q.readout_coupling || null, stated: !!q.readout_coupling },
      feedCoupling: { kind: q.feedline_coupling || (is3D(res) ? "pin" : null), stated: !!q.feedline_coupling },
      port: { kind: q.readout_port || null, stated: !!q.readout_port },
      filter: q.purcell_filter === true || q.purcell_filter_type ? { kind: q.purcell_filter_type || "unspecified", stated: true }
        : q.purcell_filter === false ? null : null,
      threeD: is3D(res),
      cavities: q.readout_cavities || 0,
    };
  }

  function drive(q) {
    return q.drive_line ? { kind: q.drive_line, filter: q.drive_line_filter || null, stated: true } : { kind: null, stated: false };
  }

  // The whole topology of a device, or null when there is nothing to draw.
  function topology(d) {
    if (!d) return null;
    if (QUBIT_TYPES.includes(d.type)) {
      const q = d.qubit || {};
      const core = qubitCore(d);
      return {
        kind: "qubit", type: d.type, core,
        flux: flux(q, core.tunable, core.element.kind === "loop" || d.type === "fluxonium"),
        readout: readout(q), drive: drive(q),
        coupler: q.coupler && q.coupler !== "none" ? { kind: q.coupler } : null,
        sharing: q.qubits_per_resonator > 1 ? q.qubits_per_resonator : 1,
        recorded: !!d.qubit,
      };
    }
    if (RESONATOR_TYPES.includes(d.type)) {
      const r = d.resonator || {};
      const kind = r.kind || (d.type === "resonator_lumped" ? "lumped_lc" : d.type === "cavity_3d" ? "rectangular_3d" : d.type === "resonator_stripline" ? "stripline" : "cpw_unspecified");
      return { kind: "resonator", type: d.type, resonator: { kind, stated: !!r.kind },
        coupling: { kind: r.feedline_coupling || null, stated: !!r.feedline_coupling },
        port: { kind: r.port || null, stated: !!r.port },
        lumped: { capacitor: r.lumped_capacitor || null, inductor: r.lumped_inductor || null },
        perFeedline: r.n_per_feedline || null, recorded: !!d.resonator };
    }
    return null;
  }

  // How much of the topology the record states, for the caption: stated elements out of drawn ones.
  function completeness(t) {
    if (!t) return { stated: 0, total: 0, missing: [] };
    const items = t.kind === "qubit"
      ? [["junctions", t.core.element.stated], ["shunt capacitor", t.core.shunt.stated], ["readout element", t.readout.resonator.stated],
        ["qubit-readout coupling", t.readout.qubitCoupling.stated], ["readout coupling to the line", t.readout.feedCoupling.stated],
        ["measurement port", t.readout.port.stated], ["drive line", t.drive.stated], ["flux bias", t.flux.stated]]
      : [["resonator kind", t.resonator.stated], ["coupling", t.coupling.stated], ["port", t.port.stated]];
    return { stated: items.filter(i => i[1]).length, total: items.length, missing: items.filter(i => !i[1]).map(i => i[0]) };
  }

  // Standing-wave envelopes along a transmission-line resonator, as a fraction x of its length from the end drawn on the
  // left (x = 0) to the end drawn on the right (x = 1). A quarter-wave is drawn with its open end on the left and its
  // short on the right, so |V| = |cos(pi x / 2)| (antinode at the open end, node at the short) and |I| = |sin(pi x / 2)|.
  // A half-wave is open at both ends, so |V| = |cos(pi x)| (antinodes at both ends, node in the middle) and
  // |I| = |sin(pi x)| (antinode in the middle). Other resonator kinds have no envelope here (null). A capacitor couples best where |V| is
  // largest and a coil where |I| is largest, which is where the drawings put the taps (tapAt in schematic.js).
  const ENVELOPES = {
    cpw_quarter_wave: { V: x => Math.abs(Math.cos(Math.PI * x / 2)), I: x => Math.abs(Math.sin(Math.PI * x / 2)), ends: ["open", "short"] },
    cpw_half_wave: { V: x => Math.abs(Math.cos(Math.PI * x)), I: x => Math.abs(Math.sin(Math.PI * x)), ends: ["open", "open"] },
  };
  function envelopeAt(kind, which, x) {
    const e = ENVELOPES[kind];
    return e && e[which] ? e[which](Math.min(1, Math.max(0, x))) : null;
  }
  // n + 1 samples [{x, v}] of the envelope, x from 0 to 1, or null when the kind has none.
  function envelope(kind, which, n = 48) {
    if (!ENVELOPES[kind] || !ENVELOPES[kind][which]) return null;
    return Array.from({ length: n + 1 }, (_, i) => ({ x: i / n, v: envelopeAt(kind, which, i / n) }));
  }
  const envelopeEnds = kind => (ENVELOPES[kind] ? ENVELOPES[kind].ends.slice() : null);
  // Which envelope a coupling element rides on: a capacitor the voltage, a coil (mutual inductance) the current.
  const couplesTo = couplingKind => (couplingKind === "inductive" || couplingKind === "mixed" ? "I" : "V");

  const api = { topology, completeness, qubitCore, envelope, envelopeAt, envelopeEnds, couplesTo, QUBIT_TYPES, RESONATOR_TYPES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.QVSchematic = api;
})(typeof window !== "undefined" ? window : globalThis);
