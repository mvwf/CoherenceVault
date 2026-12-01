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

  // The elements a schematic draws, each a hover target, in signal order: key, whether the record states it, and the
  // stored quantities that belong to it (parameter-sheet columns, quantity_unit). The drawing groups each element's
  // strokes under its key, and the explain card reads its text from partInfo.
  const QUBIT_VALUES = {
    qubit: ["f01_GHz", "anharmonicity_MHz", "T1_us", "T2R_us", "T2E_us"],
    junction: ["EJ_GHz", "EJ_EC_x"], shunt: ["EC_MHz", "C_sigma_fF"], superL: ["EL_GHz"],
    qcoupling: ["g_qr_MHz", "chi_MHz", "two_chi_MHz"], resonator: ["f_readout_GHz", "kappa_MHz", "T1_purcell_us"],
    fcoupling: ["kappa_ext_MHz"], filter: ["T1_purcell_us"],
  };
  const RES_VALUES = { resonator: ["f_res_GHz", "Qi_SP_x", "Q_x"], coupling: ["Qc_x"] };
  function parts(t) {
    if (!t) return [];
    const P = (key, stated, values = []) => ({ key, stated: !!stated, values });
    if (t.kind === "resonator")
      return [P("resonator", t.resonator.stated, RES_VALUES.resonator), P("coupling", t.coupling.stated, RES_VALUES.coupling), P("port", t.port.stated)];
    const V = QUBIT_VALUES, ro = t.readout;
    return [
      P("qubit", t.recorded, V.qubit),
      P("drive", t.drive.stated),
      ...(t.flux.kind === "none" ? [] : [P("flux", t.flux.stated)]),
      P("junction", t.core.element.stated, V.junction),
      P("shunt", t.core.shunt.stated, V.shunt),
      ...(t.core.superL ? [P("superL", t.core.superL.stated, V.superL)] : []),
      P("ground", t.core.groundStated),
      ...(t.core.dipole ? [P("dipole", t.core.groundStated)] : []),
      P("qcoupling", ro.qubitCoupling.stated, V.qcoupling),
      P("resonator", ro.resonator.stated, V.resonator),
      P("fcoupling", ro.feedCoupling.stated, V.fcoupling),
      ...(ro.filter && ro.filter.kind !== "feedline_filter" ? [P("filter", true, V.filter)] : []),
      P("port", ro.port.stated),
    ];
  }
  // Which drawn element each item of completeness() belongs to, so an unstated item fades the right element.
  const MISSING_PART = { "junctions": "junction", "shunt capacitor": "shunt", "readout element": "resonator", "qubit-readout coupling": "qcoupling",
    "readout coupling to the line": "fcoupling", "measurement port": "port", "drive line": "drive", "flux bias": "flux",
    "resonator kind": "resonator", "coupling": "coupling", "port": "port" };

  // Plain-language text of each element for its explain card: its name, what it is and does (one sentence), and how it
  // affects coherence (one sentence). Physics in the usual textbook terms (Koch et al. 2007 for the transmon and the
  // Purcell effect, Manucharyan et al. 2009 for fluxonium, Krantz et al. 2019 for readout and lines).
  function partInfo(key, t) {
    const q = t && t.kind === "qubit", el = q ? t.core.element.kind : null;
    switch (key) {
      case "qubit": return { name: t.type === "fluxonium" ? "Fluxonium qubit" : t.type === "flux_qubit" ? "Flux qubit" : t.type === "gatemon" ? "Gatemon qubit" : "Transmon qubit",
        what: "A superconducting circuit whose two lowest energy levels store one bit of quantum information.",
        why: "Its T1 and T2 are set by every loss channel drawn here together, so the weakest one limits the qubit." };
      case "junction":
        if (el === "squid") return { name: "SQUID (two junctions in a loop)",
          what: "Two Josephson junctions in a loop act as one junction whose strength the magnetic flux through the loop tunes, so the qubit frequency can be changed.",
          why: "Flux noise in the loop jitters the frequency and dephases the qubit, least at the sweet spot where the frequency does not change with flux." };
        if (el === "loop") return { name: "Junction loop",
          what: "Three or more junctions in a superconducting loop, where the flux through the loop sets which way a persistent current circulates.",
          why: "Away from its symmetry point the qubit is sensitive to flux noise, which dephases it, and defects in the junctions add energy loss." };
        if (el === "nanowire") return { name: "Gate-tuned nanowire junction",
          what: "A semiconductor nanowire between superconducting leads acts as a junction whose strength a gate voltage tunes.",
          why: "Charge noise on the gate shifts the junction and dephases the qubit, and loss in the semiconductor limits T1." };
        return { name: "Josephson junction",
          what: "Two superconductors separated by a thin oxide barrier act as a nonlinear inductor, which spaces the energy levels unevenly so two of them can be the qubit.",
          why: "Defects in the oxide barrier (two-level systems) and quasiparticles tunnelling through it absorb the qubit's energy and shorten T1." };
      case "shunt": return { name: "Shunt capacitor CΣ",
        what: "The large capacitor across the junction sets the charging energy EC and makes the qubit insensitive to stray charge.",
        why: "Most of the qubit's electric field lives in this capacitor, so lossy oxides on its surfaces and the substrate under it (dielectric loss) often set T1." };
      case "superL": return { name: "Superinductance",
        what: "A very large inductance, usually a long chain of junctions, in parallel with the small junction, which gives fluxonium its low transition frequency.",
        why: "At a low frequency the same dielectric loss removes energy more slowly, which is why fluxonium T1 can reach milliseconds, while phase slips in the array can still limit it." };
      case "ground": return t.core.ground === "floating"
        ? { name: "Second island", what: "The qubit floats, with two islands and neither tied to ground, and the second island reaches ground only through its stray capacitance.",
          why: "Where the qubit's field meets the ground plane and the substrate it picks up surface and substrate loss." }
        : t.core.ground === "grounded"
          ? { name: "Ground connection", what: "One side of the junction is tied to the ground plane, so the qubit has a single island.",
            why: "Where the qubit's field meets the ground plane and the substrate it picks up surface and substrate loss." }
          : { name: "Grounded or floating", what: "A qubit is either grounded on one side or floating with two islands, and the record does not say which.",
            why: "Where the qubit's field meets the ground plane and the substrate it picks up surface and substrate loss." };
      case "dipole": return { name: "Charge dipole",
        what: "The axis along which the qubit's charge oscillates, and every capacitive line reaches the qubit through it.",
        why: "Every line that couples to this dipole is also a path by which the qubit's energy can leave." };
      case "flux": {
        const k = q ? t.flux.kind : null;
        return { name: "Flux bias",
          what: k === "global_coil" ? "A coil outside the chip applies a magnetic field that sets the flux through the loop and so the qubit frequency."
            : k === "on_chip_line" || k === "line_and_coil" ? "A current in this on-chip line threads magnetic flux through the loop to tune the qubit frequency."
              : "Something sets the flux through the loop, and the record does not say whether it is an on-chip line or a coil.",
          why: "Noise in the bias current dephases a tunable qubit, and an on-chip line's mutual inductance also lets the qubit decay into it." };
      }
      case "drive": return { name: "Drive line",
        what: "Microwave pulses arrive through this line to rotate the qubit state.",
        why: "The drive line is also a way out, so a weaker coupling means less decay into it but needs stronger pulses." };
      case "qcoupling": return { name: "Qubit to readout coupling",
        what: "Couples the qubit to its readout resonator with strength g, so the resonator frequency shifts with the qubit state (the dispersive shift χ).",
        why: "A stronger coupling reads the qubit faster but lets more of its energy leak out through the resonator (Purcell decay)." };
      case "resonator": return q
        ? { name: "Readout resonator", what: "A resonator whose frequency depends on the qubit state, so a tone sent through it reads the qubit without driving it.",
          why: "The readout resonator lets the qubit leak photons into the line, which limits T1 (the Purcell effect), and stray photons left in it dephase the qubit." }
        : { name: "Resonator", what: "A superconducting resonator measured on its own, a standard way to study the loss of a material or process.",
          why: "Its internal quality factor Qi measures the same surface and dielectric loss that limits qubit T1." };
      case "fcoupling": return { name: "Resonator to line coupling",
        what: "Couples the readout resonator to the measurement line, which sets how fast photons leave it (its linewidth κ).",
        why: "A larger κ empties the resonator faster for quick readout but also speeds the qubit's Purcell decay." };
      case "coupling": return { name: "Coupling to the line",
        what: "Couples the resonator to the measurement line and sets its coupling quality factor Qc.",
        why: "The internal loss Qi is measured most accurately when Qc is not far from Qi." };
      case "filter": return { name: "Purcell filter",
        what: "A filter between the readout resonator and the line that passes the readout tone and blocks the qubit frequency.",
        why: "By blocking the qubit frequency it lets a fast readout coexist with a long T1." };
      case "port": return { name: q && t.readout.port.kind === "hanger" || !q && t.port.kind === "hanger" ? "Feedline and ports" : "Measurement port",
        what: "Where the readout signal enters and leaves the chip, through cables to the amplifiers.",
        why: "Thermal photons arriving from warmer stages along this line dephase the qubit, which is why the lines are attenuated and filtered." };
      default: return null;
    }
  }

  // ---------------- loss budget: coherence limits from stored values, by the standard models
  // physics-engine.js has the Purcell formula and Q <-> T1. Loaded lazily: in the browser it is a later script.
  const phys = () => (typeof module !== "undefined" && module.exports ? require("./physics-engine.js") : root.QVPhysics);
  const num = v => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  const TRANSMON_LIKE = ["transmon", "gatemon"];

  // Purcell limit through the readout resonator. Leading-order Purcell rate gamma = kappa (g / Delta)^2 (Houck et al.,
  // PRL 101, 080502 (2008), Koch et al., PRA 76, 042319 (2007) Sec. V), with Delta = f01 - f_readout, all frequencies
  // divided by 2 pi, so T1 = 1 / (2 pi kappa (g/Delta)^2) (QVPhysics.purcellT1).
  // When g is not stored, it follows from the dispersive shift of a transmon, chi = g^2 alpha / (Delta (Delta + alpha))
  // (Koch et al. 2007, Eq. 3.12 with alpha = -EC), so g^2 = |chi Delta (Delta + alpha) / alpha|. chi is half the g-e
  // shift (two_chi / 2). The transmon's alpha is negative, and papers often print |alpha|, so -|alpha| is used.
  function purcell(r) {
    const out = { key: "purcell", part: "resonator", name: "Purcell decay through the readout resonator", T1_us: null, missing: [], notes: [], inputs: {} };
    const f = num(r.f01_GHz), fr = num(r.f_readout_GHz), k = num(r.kappa_MHz), g = num(r.g_qr_MHz);
    const chi = num(r.chi_MHz) != null ? Math.abs(num(r.chi_MHz)) : num(r.two_chi_MHz) != null ? Math.abs(num(r.two_chi_MHz)) / 2 : null;
    const a = num(r.anharmonicity_MHz);
    if (f == null) out.missing.push("qubit frequency f01");
    if (fr == null) out.missing.push("readout frequency f_r");
    if (!(k > 0)) out.missing.push("readout linewidth κ");
    // The formula with a stored g holds for a transmon, whose g is the 0-1 coupling. For a fluxonium or flux qubit the
    // stored g is usually a bare coupling, and the rate needs the transition's matrix element, which is not recorded.
    if (!TRANSMON_LIKE.includes(r.type)) out.missing.push(`the 0-1 transition matrix element (this model is for a transmon, not a ${String(r.type || "qubit").replace(/_/g, " ")})`);
    else if (!(g > 0)) {
      if (!(chi > 0)) out.missing.push("coupling g or dispersive shift χ");
      else if (a == null || a === 0) out.missing.push("anharmonicity α (needed to get g from χ)");
    }
    // A Purcell filter changes the line's impedance at the qubit frequency, which this single-mode formula cannot know.
    if (r.purcellFilter) out.missing.push("the Purcell filter's response (the record states a filter, which the single-mode formula leaves out)");
    if (out.missing.length) return out;
    const delta = (f - fr) * 1e3;   // MHz
    if (delta === 0) { out.missing.push("a qubit detuned from its resonator (f01 equals f_r)"); return out; }
    out.inputs = { f01_GHz: f, f_readout_GHz: fr, kappa_MHz: k, delta_MHz: delta };
    let gg = g;
    if (g > 0) { out.via = "g"; out.inputs.g_MHz = g; }
    else {
      const al = -Math.abs(a);
      if (delta * (delta + al) <= 0) { out.missing.push("a qubit outside the straddling regime (f_r lies between f12 and f01. χ still gives g there, with the opposite sign, but the formula is unreliable near the edges of that regime, so g from χ is not used)"); return out; }
      gg = Math.sqrt(chi * Math.abs(delta * (delta + al) / al));
      out.via = "chi"; Object.assign(out.inputs, { chi_MHz: chi, alpha_MHz: al, g_MHz: gg });
    }
    out.T1_us = phys().purcellT1(gg, delta, k);
    const ratio = gg / Math.abs(delta);
    out.inputs.g_over_delta = ratio;
    if (ratio > 0.2) out.notes.push(`g/Δ = ${ratio.toFixed(2)}, near the edge of the dispersive regime, so the leading-order formula is rough.`);
    return out;
  }

  // Dielectric loss of the surfaces: 1/Q = p tan(delta) for the interface the paper's participation refers to (the
  // participation model, Wenner et al., APL 99, 113513 (2011), Wang et al., APL 107, 162601 (2015)), so
  // T1 = Q / (2 pi f01) (QVPhysics.t1FromQ). p is the stored participation of this qubit (p_MS, or the total surface
  // participation spr), tan(delta) a stored loss tangent of the same device that the record ties to that interface.
  function dielectric(r) {
    const out = { key: "dielectric", part: "shunt", name: "Dielectric loss at the surfaces", T1_us: null, missing: [], notes: [], inputs: {} };
    const f = num(r.f01_GHz), p = r.participation, tan = r.tanSurface;
    if (f == null) out.missing.push("qubit frequency f01");
    if (!p || !(p.value > 0)) out.missing.push("surface participation p of this qubit");
    if (!tan || !(tan.value > 0)) out.missing.push("a surface loss tangent tan δ");
    if (out.missing.length) return out;
    const q = 1 / (p.value * tan.value);
    out.T1_us = phys().t1FromQ(q, f);
    out.inputs = { f01_GHz: f, p: p.value, p_kind: p.kind, tan_delta: tan.value, Q: q };
    if (tan.statistic === "bound") out.notes.push("The paper gives this loss tangent as an upper bound, so the limit is a lower bound on T1.");
    return out;
  }

  // Channels the record does not have the inputs for, with what is missing. Not computed, only named.
  function notModelled(r) {
    const out = [];
    if (r.fluxLine) out.push({ key: "flux", part: "flux", name: "Decay into the flux line", T1_us: null, notes: [],
      missing: ["mutual inductance M between the flux line and the loop", "the line's impedance"] });
    out.push({ key: "junction", part: "junction", name: "Quasiparticles and defects in the junction", T1_us: null, notes: [],
      missing: ["quasiparticle density x_qp with the gap of the junction film, or a junction loss tangent with its participation"] });
    return out;
  }

  // The loss budget of one qubit (a parameter-sheet row, numbers or strings, plus purcellFilter, fluxLine, participation
  // {value, kind} and tanSurface {value, statistic}). Every limit is a model value computed from stored inputs, never
  // stored. Rates add: 1/T1 = sum of 1/T1_i, so share_i = (1/T1_i) / (1/T1 measured) is the fraction of the measured
  // decay rate the channel explains (null without a measured T1, at most 1), and rest is what the modelled channels
  // leave over.
  function lossBudget(r) {
    const channels = [purcell(r), dielectric(r)];
    const computed = channels.filter(c => c.T1_us > 0);
    const t1 = num(r.T1_us);
    const modelRate = computed.reduce((s, c) => s + 1 / c.T1_us, 0);
    // A limit well below the measured T1 (by more than a typical 20 % scatter of T1) cannot hold: the model does not
    // apply to this qubit. Such a channel is still shown, marked, and left out of the shares, the tint and the answer.
    computed.forEach(c => {
      c.consistent = !(t1 > 0 && c.T1_us < 0.8 * t1);
      c.share = t1 > 0 ? Math.min(1, t1 / c.T1_us) : null;
      if (!c.consistent) c.notes.push(c.key === "purcell"
        ? "This limit is shorter than the measured T1, so the leading-order formula does not hold for this qubit. Far from the resonator the coupling and the line's response change with frequency, which the formula leaves out (Houck et al. 2008)."
        : "This limit is shorter than the measured T1, so an input is pessimistic for this qubit (for example a loss tangent given as an upper bound or fitted across many qubits).");
    });
    const good = computed.filter(c => c.consistent);
    const limiting = good.length ? good.reduce((a, b) => (b.T1_us < a.T1_us ? b : a)) : null;
    // The unmodelled share is 1 minus the sum of the modelled shares (at least 0).
    const rest = t1 > 0 ? Math.max(0, 1 - good.reduce((s, c) => s + c.share, 0)) : null;
    return {
      T1_us: t1, statedPurcell_us: num(r.T1_purcell_us),
      channels: [...channels, ...notModelled(r)], computed, limiting,
      combined_us: modelRate > 0 ? 1 / modelRate : null,
      rest,
      // The predict-first answer is the largest share of the measured decay rate. The limiting channel has the largest
      // modelled share, so "other" wins only when the leftover rest exceeds every modelled channel.
      answer: !(t1 > 0) || !limiting ? null : rest > limiting.share ? "other" : limiting.key,
    };
  }

  // A stored loss tangent that the record ties to the surface the participation refers to: its notes name the
  // metal-substrate interface (MS, SM) or an effective surface loss tangent, and not the junction or the bulk. Fitted
  // values come before bounds. Rows: [{value, statistic, notes, data_location}].
  function pickSurfaceTan(rows) {
    const ok = rows.filter(m => num(m.value) > 0 && /metal[- ]substrate|substrate[- ]metal|\bMS\b|\bSM\b|p_MS|effective surface/i.test(m.notes || "")
      && !/junction|bulk/i.test(m.notes || ""));
    const rank = m => ({ fit_parameter: 0, reported: 1, single: 1, bound: 2 }[m.statistic] ?? 3);
    return ok.sort((a, b) => rank(a) - rank(b))[0] || null;
  }

  const api = { topology, completeness, qubitCore, parts, partInfo, MISSING_PART, lossBudget, pickSurfaceTan, envelope, envelopeAt, envelopeEnds, couplesTo, QUBIT_TYPES, RESONATOR_TYPES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.QVSchematic = api;
})(typeof window !== "undefined" ? window : globalThis);
