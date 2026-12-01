/* spectrum-engine.js: the model spectrum of one qubit against external flux, for the device cards on a paper page
 * (web/spectrum.js draws it). Pure functions, no DOM. Tested in web/tests/spectrum.test.js.
 *
 * The levels come from levels-engine.js (the Hamiltonians of scqubits, checked against it by web/tests/levels.test.js):
 *   Transmon:   H = 4 EC (n - ng)^2 - EJ cos(phi), solved at the charge sweet spot ng = 1/2, as on #/levels.
 *   Fluxonium:  H = 4 EC n^2 + EL/2 phi^2 - EJ cos(phi - 2 pi Phi/Phi0) (scqubits.Fluxonium).
 * A flux-tunable transmon has a SQUID in place of the junction. Its effective Josephson energy is
 *   EJ(Phi) = EJmax sqrt(cos^2(pi Phi/Phi0) + d^2 sin^2(pi Phi/Phi0)),   d = (EJ2 - EJ1)/(EJ1 + EJ2),
 * (Koch et al., Phys. Rev. A 76, 042319 (2007), Sec. II B; Tinkham, Introduction to Superconductivity), which is
 * EJmax at Phi = 0 and d EJmax at Phi = Phi0/2, so a stated EJ range gives d = EJmin/EJmax.
 * Sweet spots (df01/dPhi = 0): the SQUID transmon at Phi = 0, and at Phi0/2 when d > 0 (for d = 0, EJ ~ |cos| has a cusp
 * there, not a zero slope); the fluxonium at 0 and Phi0/2, where its potential is symmetric (V(phi, Phi) = V(-phi, -Phi)).
 *
 * Charge-sensitive transmons: below EJ/EC of about 20 the transmon levels depend visibly on the offset charge ng, which
 * drifts in time (Koch et al. 2007, Sec. III, charge dispersion falling as exp(-sqrt(8 EJ/EC))). There a single line at
 * ng = 1/2 misrepresents the qubit, so f01 is given as the spread over ng from 0 to 1/2 (the spectrum is periodic in ng
 * with period 1 and even about 0 and 1/2, so [0, 1/2] covers every ng) and a stated f01 is compared with that spread.
 *
 * Every number here is a MODEL value computed from stored inputs. It is shown labelled as a model and never stored.
 */
(function (root) {
  "use strict";
  const L = typeof module !== "undefined" && module.exports ? require("./levels-engine.js") : root.QVLevels;

  const TRANSMON_TYPES = ["transmon", "xmon", "merged_element_transmon", "gatemon"];
  const SQUID_CONFIGS = ["squid", "symmetric_squid", "asymmetric_squid"];
  const CHARGE_EJEC = 20;      // below this EJ/EC the f01 spread over ng is drawn (Koch et al. 2007, Sec. III)
  const FLUX_N = 401;          // phase-grid points for the fluxonium sweep; agrees with the default 1201 to ~1e-6 (tested)
  const num = v => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

  // Effective EJ of a SQUID (Koch et al. 2007, Sec. II B).
  function squidEJ(EJmax, d, flux) {
    const c = Math.cos(Math.PI * flux), s = Math.sin(Math.PI * flux);
    return EJmax * Math.sqrt(c * c + d * d * s * s);
  }

  // Does a measurement row belong to this parameter-sheet row? Labels are "A; B" lists. A row without a label takes
  // the unlabelled measurements; a labelled row takes those naming it, and unlabelled ones only when the device has
  // one qubit row (otherwise they could be anyone's).
  function labelMatch(m, label, single) {
    const ls = String(m.labels || "").split(";").map(s => s.trim()).filter(Boolean);
    if (!label) return !ls.length;
    return ls.includes(label) || (!ls.length && single);
  }

  // What the record states that the spectrum needs, for one parameter-sheet row r.
  //   meas: current measurement rows of the same device; dev: the device record (YAML); single: only qubit row of it.
  function recordInputs(r, meas, dev, single) {
    const mine = (meas || []).filter(m => labelMatch(m, r.label, single));
    const ghz = m => { const v = num(m.value_si); return v == null ? null : v / 1e9; };
    const ej = (stat) => { const m = mine.find(x => x.quantity === "EJ" && x.statistic === stat); return m ? ghz(m) : null; };
    const f01 = mine.filter(m => m.quantity === "f01" && ghz(m) != null).map(m => ({
      f: ghz(m), statistic: m.statistic, where: m.data_location || "",
      flux: m.flux_Phi0 === "sweet_spot" ? "sweet_spot" : num(m.flux_Phi0) }));
    const sub = (dev?.sub_devices || []).find(s => s.label === r.label);
    return {
      type: r.type, label: r.label || "",
      EJ: num(r.EJ_GHz), EC: num(r.EC_MHz) != null ? num(r.EC_MHz) / 1e3 : null, EL: num(r.EL_GHz), ratio: num(r.EJ_EC_x),
      f01Row: num(r.f01_GHz), alphaRow: num(r.anharmonicity_MHz),
      EJmax: ej("max"), EJmin: ej("min"), f01,
      junctionConfig: sub?.attributes?.junction_config || dev?.qubit?.junction_config || "",
      labelJunctionConfig: sub?.attributes?.junction_config || "",
      tunability: dev?.qubit?.tunability || "",
    };
  }

  // The model for one qubit, or null when the record lacks the inputs (the rule of #/levels, plus a stated EJmax for a
  // SQUID transmon). kind: fluxonium | squid | fixed | unknown (a transmon whose record does not say whether it tunes).
  function buildModel(x) {
    if (x.type === "fluxonium") {
      if (!(x.EJ && x.EC && x.EL)) return null;
      return { kind: "fluxonium", EJ: x.EJ, EC: x.EC, EL: x.EL };
    }
    if (!TRANSMON_TYPES.includes(x.type) || !x.EC) return null;
    const EJ = x.EJ || (x.ratio ? x.ratio * x.EC : null);
    let tune;
    if (x.labelJunctionConfig) tune = SQUID_CONFIGS.includes(x.labelJunctionConfig) ? "squid" : x.labelJunctionConfig === "single_junction" ? "fixed" : null;
    if (!tune && x.tunability === "fixed_frequency") tune = "fixed";
    if (!tune && x.tunability === "flux_tunable") tune = "squid";
    if (!tune && SQUID_CONFIGS.includes(x.junctionConfig)) tune = "squid";
    if (!tune && x.junctionConfig === "single_junction" && x.tunability !== "mixed") tune = "fixed";
    tune = tune || "unknown";
    if (tune === "squid") {
      const EJmax = x.EJmax || EJ;
      if (!EJmax) return null;
      let d = 0, dSource = "assumed";
      if (x.EJmax && x.EJmin != null && x.EJmin <= x.EJmax) { d = x.EJmin / x.EJmax; dSource = "range"; }
      else if (x.junctionConfig === "symmetric_squid") dSource = "stated";
      return { kind: "squid", EC: x.EC, EJmax, d, dSource, ejSource: x.EJmax ? "max" : x.EJ ? "stored" : "ratio",
        statedAsymmetric: x.junctionConfig === "asymmetric_squid" };
    }
    if (!EJ) return null;
    return { kind: tune, EJ, EC: x.EC, fromRatio: !x.EJ };
  }

  // EJ of a transmon at a flux (the SQUID formula for a tunable one), and EJ/EC there. null for a fluxonium.
  const ejAt = (model, flux) => (model.kind === "fluxonium" ? null : model.kind === "squid" ? squidEJ(model.EJmax, model.d, flux) : model.EJ);
  const ejecAt = (model, flux) => (model.kind === "fluxonium" ? null : ejAt(model, flux) / model.EC);
  const chargeSensitive = (model, flux) => model.kind !== "fluxonium" && ejecAt(model, flux) < CHARGE_EJEC;

  // Levels E0..E2 (relative to E0) at one flux, a transmon at offset charge ng (default 1/2, as on #/levels).
  function levelsAt(model, flux, ng = 0.5) {
    let E;
    if (model.kind === "fluxonium") E = L.fluxoniumLevels(model.EJ, model.EC, model.EL, flux, 3, FLUX_N);
    else E = L.transmonLevels(ejAt(model, flux), model.EC, ng, 3);
    return { f01: E[1] - E[0], f12: E[2] - E[1], alpha: (E[2] - E[1]) - (E[1] - E[0]) };
  }

  // The range of the transmon f01 over offset charge ng in [0, 1/2] at one flux, sampled at 11 values of ng (the extremes
  // sit at ng = 0 and 1/2 for the 0-1 transition, the samples between are a safeguard). {lo, hi} in GHz.
  function chargeSpread(model, flux) {
    const f = Array.from({ length: 11 }, (_, i) => levelsAt(model, flux, 0.05 * i).f01);
    return { lo: Math.min(...f), hi: Math.max(...f) };
  }

  // f01 and f12 over one flux period [0, 1]. Both spectra are even about 0 and about 1/2 (see the header), so only
  // [0, 1/2] is solved and mirrored. A fixed transmon is the same at every flux.
  function sweep(model, n = 40) {
    // Each point carries f01lo and f01hi, the spread over ng where the transmon is charge sensitive (equal to f01 elsewhere).
    const at = flux => { const s = levelsAt(model, flux), c = chargeSensitive(model, flux) ? chargeSpread(model, flux) : { lo: s.f01, hi: s.f01 }; return { ...s, f01lo: c.lo, f01hi: c.hi }; };
    if (model.kind !== "fluxonium" && model.kind !== "squid") {
      const s = at(0);
      return [0, 1].map(flux => ({ flux, ...s }));
    }
    const half = Array.from({ length: n + 1 }, (_, i) => ({ flux: 0.5 * i / n, ...at(0.5 * i / n) }));
    return half.concat(half.slice(0, -1).reverse().map(p => ({ ...p, flux: 1 - p.flux })));
  }

  function sweetSpots(model) {
    if (model.kind === "fluxonium") return [0, 0.5];
    if (model.kind === "squid") return model.d > 0 ? [0, 0.5] : [0];
    return [];
  }

  // Flux in [0, 1/2] where the model f01 equals f (bisection; f01 is monotonic on [0, 1/2] for both a SQUID transmon and
  // the usual fluxonium, and the result is checked). null when the model never reaches f.
  function fluxForF01(model, f) {
    if (model.kind !== "squid" && model.kind !== "fluxonium") return null;
    let a = 0, b = 0.5, fa = levelsAt(model, a).f01 - f, fb = levelsAt(model, b).f01 - f;
    if (fa * fb > 0) return null;
    for (let i = 0; i < 40; i++) {
      const m = 0.5 * (a + b), fm = levelsAt(model, m).f01 - f;
      if (fa * fm <= 0) { b = m; fb = fm; } else { a = m; fa = fm; }
    }
    const x = 0.5 * (a + b);
    return Math.abs(levelsAt(model, x).f01 - f) < 1e-6 * Math.max(1, f) ? x : null;
  }

  // The operating point the record states: a flux (number, or the sweet spot) with an f01, or only an f01. Range ends
  // (statistic min or max) are not operating points. Returns {flux, fStated, how} or null.
  //   how: "flux" (flux stated), "sweet_spot" (record says sweet spot; the model sweet spot nearest the stated f01 is
  //   used), "from_f01" (only f01 stated; the model flux where f01 matches), "fixed" (a qubit that does not tune).
  function operatingPoint(model, x) {
    const ops = x.f01.filter(e => !["min", "max"].includes(e.statistic));
    const withFlux = ops.find(e => e.flux != null);
    const fStated = withFlux ? withFlux.f : ops.length ? ops[0].f : x.f01Row;
    if (model.kind !== "squid" && model.kind !== "fluxonium") return fStated != null ? { flux: null, fStated, how: "fixed" } : null;
    if (withFlux && withFlux.flux !== "sweet_spot") return { flux: withFlux.flux, fStated, how: "flux" };
    if (withFlux) {
      const ss = sweetSpots(model).map(s => ({ s, err: Math.abs(levelsAt(model, s).f01 - fStated) })).sort((a, b) => a.err - b.err)[0];
      return { flux: ss.s, fStated, how: "sweet_spot" };
    }
    if (fStated == null) return null;
    return { flux: fluxForF01(model, fStated), fStated, how: "from_f01" };
  }

  // The stated f01 values of this qubit (operating value and range ends), as a band [lo, hi] in GHz.
  function statedBand(x) {
    const v = x.f01.map(e => e.f).concat(x.f01Row != null ? [x.f01Row] : []);
    return v.length ? [Math.min(...v), Math.max(...v)] : null;
  }

  // Which way f01 moves when the flux leaves sweet spot s (for the predict-first question): "up" or "down".
  function awayDirection(model, s) {
    const d = levelsAt(model, s + 0.05).f01 - levelsAt(model, s).f01;
    return d > 0 ? "up" : "down";
  }

  // Phi mapped into the plotted period [0, 1).
  const wrap = f => ((f % 1) + 1) % 1;

  // A stated f01 against the model at one flux: the signed % difference from the ng = 1/2 line, or, where the transmon is
  // charge sensitive, from the nearest edge of the spread over ng (0 when the stated value lies inside it).
  function compareStated(model, flux, fStated) {
    const line = levelsAt(model, flux).f01;
    if (!chargeSensitive(model, flux)) return { charge: false, model: line, pct: (line / fStated - 1) * 100 };
    const c = chargeSpread(model, flux);
    const pct = fStated < c.lo ? (c.lo / fStated - 1) * 100 : fStated > c.hi ? (c.hi / fStated - 1) * 100 : 0;
    return { charge: true, model: line, lo: c.lo, hi: c.hi, pct };
  }

  const api = { CHARGE_EJEC, ejecAt, chargeSensitive, chargeSpread, compareStated, squidEJ, labelMatch, recordInputs, buildModel, levelsAt, sweep, sweetSpots, fluxForF01, operatingPoint, statedBand, awayDirection, wrap, FLUX_N };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.QVSpectrum = api;
})(typeof window !== "undefined" ? window : globalThis);
