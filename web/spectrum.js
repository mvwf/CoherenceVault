// Coherence Vault website: the spectrum view on a device card of a paper page. For each qubit of the device whose record
// holds enough for a model (the rule of #/levels: EJ and EC, or EJ/EC and EC, for a transmon; EJ, EC and EL for a
// fluxonium), it draws the model f01 (and f12, lightly) against external flux over one period, marks the sweet spots
// and the operating point, and lays the stated f01 over it as a band. The physics is in spectrum-engine.js (tested in
// web/tests/spectrum.test.js) on top of levels-engine.js (checked against scqubits). Model values are labelled as such
// and never stored.
"use strict";

const SPEC_COLORS = { spread: "var(--series-1)", f01: "var(--series-1)", f12: "var(--muted)", band: "var(--series-3)", sweet: "var(--rx-gold, #f5b73c)", op: "var(--series-5, #d6336c)", hl: "var(--rx-gold, #f5b73c)" };

// The spectrum figure for device d of paper key, or null when no qubit of it has enough for a model.
function spectrumFigure(d, key) {
  if (!window.QVSpectrum || !window.QVLevels) return null;
  const rows = (QV.params || []).filter(r => r.citekey === key && r.device_id === d.id);
  const meas = (QV.meas || []).filter(m => m.citekey === key && m.device_id === d.id);
  const items = rows.map(r => {
    const x = QVSpectrum.recordInputs(r, meas, d, rows.length === 1);
    return { r, x, model: QVSpectrum.buildModel(x) };
  }).filter(it => it.model);
  if (!items.length) return null;
  let cur = 0;
  const body = h("div.spec-body");
  const fig = h("figure.panel.spec-fig", {},
    h("figcaption", {}, h("b", {}, "Spectrum against flux"), " ", h("span.small.muted", {}, "model from stored EJ, EC, computed in your browser, not stored")),
    items.length > 1 ? h("div.chips.spec-pick", { role: "group", "aria-label": "Qubit" }, items.map((it, i) =>
      h("button.chip", { type: "button", "aria-pressed": String(i === cur), onclick: e => {
        cur = i; e.currentTarget.parentNode.querySelectorAll("button").forEach((b, j) => b.setAttribute("aria-pressed", String(j === i))); draw();
      } }, it.r.label || `qubit ${i + 1}`))) : null,
    body);
  function draw() { body.replaceChildren(...spectrumPanel(items[cur], key, d.id, fig)); }
  draw();
  return fig;
}

// Names of the stored inputs, for the curve label.
function specInputs(m) {
  if (m.kind === "fluxonium") return "EJ, EC, EL";
  if (m.kind === "squid") return m.ejSource === "max" ? "EJmax, EC" : m.ejSource === "ratio" ? "EJ/EC, EC" : "EJ, EC";
  return m.fromRatio ? "EJ/EC, EC" : "EJ, EC";
}

function spectrumPanel(it, key, devId, fig) {
  const S = QVSpectrum, m = it.model, x = it.x;
  const tunes = m.kind === "squid" || m.kind === "fluxonium";
  const sw = S.sweep(m);
  const band = S.statedBand(x);
  const op = S.operatingPoint(m, x);
  const spots = S.sweetSpots(m);
  const label = `f01, model from stored ${specInputs(m)}`;
  const f01At = f => S.levelsAt(m, f).f01;
  const phi = s => (s === 0 ? "Φ = 0" : `Φ = ${fmt(s, 1)} Φ0`);
  const ghz = v => `${fmt(v, 2)} GHz`;   // four significant figures

  // Where the operating point sits in the plotted period, and the model there.
  const opFlux = op && op.flux != null ? S.wrap(op.flux) : null;
  const opModel = tunes ? (opFlux != null ? S.levelsAt(m, opFlux) : null) : S.levelsAt(m, 0);
  // The sweet spot a reader is asked about: the one nearest the operating point, else the usual one (Φ = 0 for a SQUID
  // transmon, Φ0/2 for a fluxonium).
  const home = m.kind === "fluxonium" ? 0.5 : 0, dist = (a, b) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b));
  const askAt = tunes ? (opFlux != null ? spots.slice().sort((a, b) => dist(a, opFlux) - dist(b, opFlux))[0] : home) : null;
  // The flux at which the model is read out and compared with the record, and whether the transmon is charge sensitive
  // there (EJ/EC below about 20), in which case f01 is a spread over offset charge ng rather than one line.
  const refFlux = tunes ? (opFlux ?? home) : 0;
  const charge = S.chargeSensitive(m, refFlux);
  const spread = sw.some(p => p.f01hi - p.f01lo > 1e-9);

  const layers = (highlight) => {
    const L = [];
    if (band && (tunes || band[0] !== band[1])) L.push({ type: "band", color: SPEC_COLORS.band, opacity: 0.22, label: band[0] === band[1] ? `stated f01 ${ghz(band[0])} (record)` : `stated f01 ${fmt(band[0], 4)} to ${fmt(band[1], 4)} GHz (record)`,
      points: [{ x: 0, y: band[0] }, { x: 1, y: band[1] }] });
    if (tunes) L.push({ type: "line", color: SPEC_COLORS.f12, width: 1.2, opacity: 0.55, dash: "4 3", label: `f12, model`, points: sw.map(p => ({ x: p.flux, y: p.f12 })) });
    if (spread) L.push({ type: "area", color: SPEC_COLORS.spread, opacity: 0.25, label: "f01 spread over offset charge ng, 0 to 0.5 (model)",
      points: tunes ? sw.map(p => ({ x: p.flux, y: p.f01lo, y2: p.f01hi })) : [0.3, 0.7].map(f => ({ x: f, y: sw[0].f01lo, y2: sw[0].f01hi })) });
    // A qubit that does not tune: a short flat line, not a curve.
    L.push({ type: "line", color: SPEC_COLORS.f01, label: `${label}${spread ? " at ng = 0.5" : ""}${tunes ? "" : " (does not tune with flux)"}`, dash: tunes ? null : "6 4",
      points: tunes ? sw.map(p => ({ x: p.flux, y: p.f01 })) : [{ x: 0.3, y: sw[0].f01 }, { x: 0.7, y: sw[0].f01 }] });
    if (highlight != null) {
      const dir = highlight < 0.25 ? 1 : -1, seg = Array.from({ length: 13 }, (_, i) => highlight + dir * 0.15 * i / 12);
      L.push({ type: "line", color: SPEC_COLORS.hl, width: 4, label: "moving away from the sweet spot", points: seg.map(f => ({ x: f, y: f01At(f) })) });
    }
    if (spots.length) L.push({ type: "dots", color: SPEC_COLORS.sweet, hollow: true, r: 6, label: "sweet spot (model)",
      points: spots.concat(spots.includes(0) ? [1] : []).map(s => ({ x: s, y: f01At(s), tip: `<b>Sweet spot</b>, ${esc(phi(s))}<br>model f01 ${esc(ghz(f01At(s)))}<br><span class="tip-muted">f01 is flat in flux here</span>` })) });
    if (op && tunes && opFlux != null)
      L.push({ type: "dots", color: SPEC_COLORS.op, r: 5, label: op.how === "from_f01" ? "operating point (stated f01, model flux)" : "operating point (record)",
        points: [{ x: opFlux, y: op.fStated, tip: `<b>Operating point</b><br>stated f01 ${esc(ghz(op.fStated))}<br>` +
          (op.how === "flux" ? `stated flux ${esc(fmt(op.flux, 4))} Φ0${op.flux !== opFlux ? ` (drawn at ${esc(fmt(opFlux, 4))}, one period on)` : ""}`
            : op.how === "sweet_spot" ? "the record says sweet spot" : "flux not stated: placed where the model f01 equals the stated f01") }] });
    if (!tunes && op) L.push({ type: "dots", color: SPEC_COLORS.op, r: 5, label: "stated f01 (record)", points: [{ x: 0.5, y: op.fStated, tip: `stated f01 ${esc(ghz(op.fStated))}` }] });
    return L;
  };
  const plotBox = h("div.spec-plot");
  // A flat line gets a frequency axis of ±10 % around it, so a small model-to-stated gap is not blown up to fill the panel.
  const flat = [sw[0].f01lo, sw[0].f01hi, ...(band || [])], ydomain = tunes ? null : [Math.min(...flat) * 0.9, Math.max(...flat) * 1.1];
  const drawPlot = hl => plotBox.replaceChildren(plot({ xlabel: "external flux Φext / Φ0", ylabel: "frequency (GHz)", height: tunes ? 230 : 160, aspect: 520, legend: true, zoom: false, connect: false,
    xdomain: [0, 1], ydomain, layers: layers(hl) }));
  drawPlot(null);

  // Notes on what the model assumes, from what the record states.
  const notes = [];
  if (m.kind === "fixed") notes.push("Fixed-frequency transmon (one junction, no loop), so f01 does not tune with flux. The line is the model f01 at the stored EJ.");
  if (m.kind === "unknown") notes.push("The record does not say whether this qubit tunes with flux, so only the model f01 at the stored EJ is drawn, as a flat line.");
  if (m.kind === "squid") {
    if (m.dSource === "range") notes.push(`SQUID asymmetry d = EJmin/EJmax = ${fmt(x.EJmin, 4)}/${fmt(x.EJmax, 4)} = ${m.d.toFixed(3)}, from the stated EJ range.`);
    else if (m.dSource === "stated") notes.push("Symmetric SQUID, as the record states, so f01 falls toward zero at Φ0/2.");
    else notes.push(`Assumes a symmetric SQUID: the record ${m.statedAsymmetric ? "says the SQUID is asymmetric but gives no ratio" : "does not state the junction asymmetry"}. A real SQUID stays above zero at Φ0/2.`);
    if (m.ejSource !== "max") notes.push(`The stored ${m.ejSource === "ratio" ? "EJ/EC × EC" : "EJ"} is taken as EJmax at Φ = 0, since the record does not say at which flux it applies.`);
  }
  if (charge) notes.push(`EJ/EC = ${fmt(S.ejecAt(m, refFlux), 1)} is below about 20, so f01 depends on the offset charge ng, which drifts in time. The shaded band spans ng from 0 to 0.5, and the stated f01 is compared with the band, not with one line.`);
  else if (m.kind !== "fluxonium") notes.push(`Transmon levels at offset charge ng = 0.5, as on #/levels.${spread ? " Where EJ/EC falls below about 20 (near Φ0/2), the shaded band shows the spread over ng from 0 to 0.5." : ""}`);
  if (m.fromRatio) notes.push("EJ is the stored EJ/EC times the stored EC, a model input only.");

  // Readout: the model at the operating point (or at the sweet spot) and the stated value next to it.
  const ref = opModel || S.levelsAt(m, home);
  const where = tunes ? (opModel ? `at the operating point, ${phi(opFlux)}` : `at the sweet spot ${phi(home)} (the record states no operating flux)`) : "";
  const lo = Math.min(...sw.map(p => p.f01lo)), hi = Math.max(...sw.map(p => p.f01hi));
  // The bottom of the model range is compared only when the record fixes it (a fluxonium, or a SQUID with a stated EJ
  // range). An assumed symmetric SQUID goes to zero at Φ0/2 by assumption, and a stated minimum is often just the
  // lowest frequency the paper used.
  const bottomKnown = m.kind === "fluxonium" || m.dSource === "range";
  const rangeOff = tunes && band && band[0] !== band[1] && ((bottomKnown && Math.abs(lo / band[0] - 1) > 0.05) || Math.abs(hi / band[1] - 1) > 0.05);
  // A stated f01 at an unstated flux that the model curve never reaches: how far outside the model range it lies.
  const gap = tunes && op && op.how === "from_f01" && op.flux == null ? (op.fStated > hi ? (op.fStated / hi - 1) * 100 : (op.fStated / lo - 1) * 100) : null;
  const fCmp = op ? op.fStated : null;
  const cmp = fCmp != null && op.how !== "from_f01" ? S.compareStated(m, opFlux ?? refFlux, fCmp) : null, diff = cmp ? cmp.pct : null;
  const cs = charge ? S.chargeSpread(m, refFlux) : null;
  const readout = h("p.small.spec-readout", {},
    h("b", {}, "Model"), ` ${where ? where + ": " : ""}f01 ${cs ? `${fmt(cs.lo, 2)} to ${ghz(cs.hi)} over ng (${ghz(ref.f01)} at ng = 0.5)` : ghz(ref.f01)}, α ${fmt(ref.alpha * 1e3, 2)} MHz${cs ? " at ng = 0.5" : ""}.`,
    fCmp == null ? " No operating f01 stated." : ` Stated f01 ${ghz(fCmp)}${op.how === "from_f01" ? ", at a flux the record does not state" + (op.flux != null ? ", so the operating point is drawn where the model f01 equals it" : "") : ""}.`,
    cmp && cmp.charge ? (diff === 0 ? " The stated f01 lies inside the spread over ng." : h(Math.abs(diff) > 5 ? "span.spec-warn" : "span", {}, ` The stated f01 lies ${Math.abs(diff).toFixed(1)} % from the nearest edge of the spread over ng.`)) :
      diff != null && Math.abs(diff) > 5 ? h("span.spec-warn", {}, ` Model and stated f01 differ by ${diff.toFixed(1)} %.`) : "",
    tunes ? ` Model tuning range ${fmt(lo, 2)} to ${fmt(hi, 2)} GHz${band && band[0] !== band[1] ? `, stated ${fmt(band[0], 4)} to ${fmt(band[1], 4)} GHz` : ""}.` : "",
    rangeOff ? h("span.spec-warn", {}, bottomKnown ? " The model and stated ranges differ by more than 5 % at an end." : " The model maximum and the stated maximum differ by more than 5 %.") : "",
    gap == null ? "" : h(Math.abs(gap) > 5 ? "span.spec-warn" : "span", {}, ` The model never reaches the stated f01 at any flux: it lies ${Math.abs(gap).toFixed(1)} % ${gap > 0 ? "above" : "below"} the model's tuning range.`));

  // Link to #/levels with this qubit's inputs (EJ at the operating flux for a SQUID, since #/levels has no SQUID).
  const lvEJ = m.kind === "squid" ? S.squidEJ(m.EJmax, m.d, opFlux ?? 0) : m.EJ;
  const q = new URLSearchParams({ kind: m.kind === "fluxonium" ? "fluxonium" : "transmon", EJ: +lvEJ.toFixed(4), EC: +m.EC.toFixed(4),
    ...(m.kind === "fluxonium" ? { EL: m.EL, flux: +(opFlux ?? 0.5).toFixed(4) } : { ng: 0.5 }), src: `${key}|${devId}|${it.r.label || ""}` });
  const link = h("p.small", {}, h("a.chip", { href: `#/levels?${q}` }, "Open in #/levels with this device"));

  // Learn mode: why the sweet spot matters, and a prediction before the reveal.
  const learn = [h("p.small.cv-learn.spec-why", {}, tunes ? "Why it matters: at a sweet spot f01 is flat in flux, so slow flux noise shifts it only to second order and T2 is longest there."
    : "Why it matters: with one junction and no loop, flux cannot move this qubit, so flux noise does not dephase it, but its frequency is fixed when the chip is made.")];
  if (tunes && askAt != null) {
    const dir = S.awayDirection(m, askAt);
    const ans = h("p.small.spec-answer", { hidden: true });
    const pick = guess => {
      fig.classList.remove("spec-await");
      ans.hidden = false;
      ans.textContent = `${guess === dir ? "Right" : "Not quite"}: it goes ${dir}. ${askAt === 0 && m.kind === "squid" ? "Φ = 0 is the top of the SQUID curve, where EJ is largest, so any flux lowers EJ and f01." :
        m.kind === "squid" ? "Φ0/2 is the bottom of an asymmetric SQUID curve, where EJ is smallest." :
        dir === "up" ? "At Φ0/2 the two wells are degenerate and f01 is only their tunnel splitting, so any flux tilts the wells and raises it." : "f01 is at a maximum here."} The highlight shows the curve leaving the sweet spot.`;
      drawPlot(askAt);
    };
    fig.classList.add("spec-await");
    learn.push(h("div.cv-learn.spec-predict", {}, h("p.small", {}, h("b", {}, "Predict first. "), `Will this qubit's frequency go up or down as you move away from the sweet spot at ${phi(askAt)}?`),
      h("div.chips", {}, h("button.chip", { type: "button", onclick: () => pick("up") }, "Up"), h("button.chip", { type: "button", onclick: () => pick("down") }, "Down")), ans));
  } else fig.classList.remove("spec-await");

  return [plotBox, readout, h("ul.small.muted.spec-notes", {}, notes.map(n => h("li", {}, n))), ...learn, link];
}
