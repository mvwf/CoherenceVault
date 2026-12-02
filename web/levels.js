// Coherence Vault website, #/levels: energy levels of transmon and fluxonium qubits, computed in the browser by levels-engine.js
// with the Hamiltonians and conventions of scqubits (and checked against it by web/tests/levels.test.js). A device from
// the parameter sheet can be loaded, so the model can be compared with the values the paper states. Everything this
// page computes is a model value, labelled as such, and never stored.
"use strict";

const LV_TRANSMON_TYPES = ["transmon", "xmon", "merged_element_transmon", "gatemon"];
const lvNum = v => (v === "" || v == null ? null : Number(v));

// Devices of the parameter sheet that carry enough for a model: EJ and EC (or EJ/EC and EC) for a transmon, and EJ,
// EC and EL for a fluxonium. EJ = (EJ/EC) x EC is a model input here, never a stored value.
function levelSources() {
  const out = [];
  (QV.params || []).forEach(r => {
    const ej = lvNum(r.EJ_GHz), ec = r.EC_MHz !== "" ? lvNum(r.EC_MHz) / 1e3 : null, el = lvNum(r.EL_GHz), ratio = lvNum(r.EJ_EC_x);
    const tag = `${sourceLabel(r.citekey)} · ${r.device_id}${r.label ? " " + r.label : ""}`;
    if (r.type === "fluxonium" && ej && ec && el)
      out.push({ kind: "fluxonium", r, EJ: ej, EC: ec, EL: el, text: `${tag} (EJ ${fmt(ej)}, EC ${fmt(ec)}, EL ${fmt(el)} GHz)` });
    else if (LV_TRANSMON_TYPES.includes(r.type) && ec && (ej || ratio))
      out.push({ kind: "transmon", r, EJ: ej || ratio * ec, EC: ec, fromRatio: !ej, text: `${tag} (EJ ${fmt(ej || ratio * ec)}${ej ? "" : " from EJ/EC"}, EC ${fmt(ec)} GHz)` });
  });
  return out;
}

// The stored values of a parameter-sheet row next to the model, as table rows.
function modelVsStored(model, r) {
  const rows = [["f01", model.f01, lvNum(r?.f01_GHz), "GHz"], ["anharmonicity", model.anharmonicity * 1e3, lvNum(r?.anharmonicity_MHz), "MHz"]];
  return h("table.lv-compare", {}, h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", {}, "Model"), h("th", {}, "Paper"), h("th", {}, "Difference"))),
    h("tbody", {}, rows.map(([name, m, s, u]) => {
      // Many papers print |alpha|, so the comparison uses magnitudes for the anharmonicity.
      const sv = s == null ? null : name === "anharmonicity" ? Math.sign(m) * Math.abs(s) : s;
      return h("tr", {}, h("th", {}, name), h("td", {}, `${fmt(m, 4)} ${u}`), h("td", {}, sv == null ? "not stored" : `${fmt(s, 4)} ${u}`),
        h("td", {}, sv == null ? "" : `${((m / sv - 1) * 100).toFixed(1)} %`));
    })));
}

route("levels", (main, _args, params) => {
  const sources = levelSources();
  const st = {
    kind: params.get("kind") === "fluxonium" ? "fluxonium" : "transmon",
    EJ: +params.get("EJ") || 15, EC: +params.get("EC") || 0.25, ng: params.has("ng") ? +params.get("ng") : 0.5,
    EL: +params.get("EL") || 0.8, flux: params.has("flux") ? +params.get("flux") : 0.5, src: params.get("src") || "",
  };
  if (st.kind === "fluxonium" && !params.get("EJ")) { st.EJ = 6; st.EC = 1.2; }
  let source = sources.find(s => `${s.r.citekey}|${s.r.device_id}|${s.r.label}` === st.src) || null;

  const controls = h("div.lv-controls.filters");
  const out = h("div.lv-out");
  const slider = (key, label, min, max, step, unit, help) => {
    const num = h("input", { type: "number", min, max, step, value: st[key], "aria-label": label });
    const rng = h("input", { type: "range", min, max, step, value: st[key], "aria-label": label });
    const set = v => { st[key] = +v; num.value = v; rng.value = v; source = null; st.src = ""; update(); };
    rng.addEventListener("input", () => set(rng.value));
    num.addEventListener("change", () => set(num.value));
    return h("label.lv-slider", { title: help }, h("span", {}, `${label}${unit ? " (" + unit + ")" : ""}`), rng, num, help ? h("small.lv-help", {}, help) : null);
  };
  const drawControls = () => {
    const pick = h("select", { "aria-label": "Load a device from Coherence Vault" },
      h("option", { value: "" }, sources.length ? `Load one of ${sources.length} devices from Coherence Vault` : "No device has enough parameters yet"),
      sources.map(s => h("option", { value: `${s.r.citekey}|${s.r.device_id}|${s.r.label}`, selected: source === s }, `${s.kind === "fluxonium" ? "Fluxonium" : "Transmon"}: ${s.text}`)));
    pick.addEventListener("change", () => {
      source = sources.find(s => `${s.r.citekey}|${s.r.device_id}|${s.r.label}` === pick.value) || null;
      if (source) Object.assign(st, { kind: source.kind, EJ: source.EJ, EC: source.EC, EL: source.EL || st.EL, src: pick.value,
        ng: source.kind === "transmon" ? 0.5 : st.ng, flux: 0.5 });
      drawControls(); update();
    });
    const kinds = h("div.segmented", { role: "radiogroup", "aria-label": "Qubit type" }, ["transmon", "fluxonium"].map(k =>
      h("button", { type: "button", role: "radio", "aria-checked": String(st.kind === k), onclick: () => {
        if (st.kind === k) return;
        Object.assign(st, k === "fluxonium" ? { kind: k, EJ: 6, EC: 1.2, EL: 0.8, flux: 0.5 } : { kind: k, EJ: 15, EC: 0.25, ng: 0.5 });
        source = null; st.src = ""; drawControls(); update();
      } }, k === "transmon" ? "Transmon" : "Fluxonium")));
    controls.replaceChildren(...[kinds, pick,
      slider("EJ", "EJ", 0.1, st.kind === "fluxonium" ? 20 : 80, 0.01, "GHz", "Josephson energy EJ/h"),
      slider("EC", "EC", 0.02, st.kind === "fluxonium" ? 3 : 2, 0.001, "GHz", "Charging energy EC/h = e²/2Ch"),
      st.kind === "fluxonium" ? slider("EL", "EL", 0.02, 3, 0.001, "GHz", "Inductive energy EL/h of the superinductance")
        : slider("ng", "ng", 0, 1, 0.01, "", "Offset charge in units of 2e"),
      st.kind === "fluxonium" ? slider("flux", "Φext / Φ0", 0, 1, 0.005, "", "External flux through the loop") : null].filter(Boolean));
  };

  const levelColors = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--rx-indigo, #8b7dff)", "var(--series-other)"];
  const tile = (v, label, title) => h("div", { title }, h("b", {}, v), h("span", {}, label));

  function update() {
    setParams({ kind: st.kind, EJ: +st.EJ.toFixed(4), EC: +st.EC.toFixed(4), ...(st.kind === "transmon" ? { ng: st.ng } : { EL: +st.EL.toFixed(4), flux: st.flux }), src: st.src });
    const parts = [];
    if (st.kind === "transmon") {
      const s = QVLevels.transmonSummary(st.EJ, st.EC);
      const E = QVLevels.transmonLevels(st.EJ, st.EC, st.ng, 5);
      const stats = h("div.stats", { style: "margin:0" },
        // Four significant figures for the spectrum, three for the dispersion: more digits than that mean nothing here.
        tile(`${fmt(E[1] - E[0], 2)} GHz`, `f01 at ng = ${fmt(st.ng)}`, "Lowest transition at the chosen offset charge"),
        tile(`${fmt((E[2] - E[1] - (E[1] - E[0])) * 1e3, 2)} MHz`, "anharmonicity α = f12 − f01"),
        tile(fmt(st.EJ / st.EC, 1), "EJ / EC", "Above about 50 the transmon approximation holds and the charge dispersion is below ~10 kHz; 20 to 50 is the crossover; below 20 the qubit is charge sensitive (Cooper-pair box)"),
        tile(`${fmt(s.chargeDispersion01 * 1e3, 1)} MHz${s.chargeDispersion01Resolved ? "" : " (asymptotic)"}`, "charge dispersion of f01",
          s.chargeDispersion01Resolved ? "How far f01 moves as ng goes from 0 to 0.5. It falls exponentially with √(8EJ/EC)"
            : "How far f01 moves as ng goes from 0 to 0.5. Too small for the solver to resolve, so this is the asymptotic formula of Koch et al. 2007, which falls as exp(−√(8EJ/EC))"),
        st.EJ / st.EC >= 20 ? tile(`${fmt(s.f01_approx, 2)} GHz`, "√(8EJEC) − EC", "The transmon approximation of f01 (Koch et al. 2007), for comparison")
          : tile("not valid here", "√(8EJEC) − EC", "The transmon approximation holds only for EJ/EC above about 20; below that, use the full model above"));
      parts.push(h("div.lv-charts", {}, stats, chargeChart()));
      // Levels against offset charge.
      const ngs = Array.from({ length: 101 }, (_, i) => i / 100);
      const sweep = ngs.map(ng => QVLevels.transmonLevels(st.EJ, st.EC, ng, 5));
      const ref = Math.min(...sweep.map(x => x[0]));
      parts.push(h("div.lv-charts", {},
        h("figure.panel.lv-chart", {}, h("figcaption", {}, h("b", {}, "Levels against offset charge"), h("br"), h("small.muted", {}, "Flat bands mean the qubit ignores charge noise. Lower EJ (or raise EC) to bring EJ/EC down and see the Cooper-pair box.")),
          plot({ xlabel: "offset charge ng (2e)", ylabel: "energy E − E0,min (GHz)", height: 300, aspect: 600, legend: true,
            layers: [0, 1, 2, 3, 4].map(i => ({ type: "line", color: levelColors[i], label: `level ${i}`, points: ngs.map((ng, j) => ({ x: ng, y: sweep[j][i] - ref })) }))
              .concat([{ type: "dots", color: "var(--rx-gold, #f5b73c)", r: 4, label: "chosen ng", points: E.map(y => ({ x: st.ng, y: y - ref, tip: `level at ng = ${fmt(st.ng)}: ${fmt(y - ref, 4)} GHz` })) }]) })),
        regimeChart()));
    } else {
      const E = QVLevels.fluxoniumLevels(st.EJ, st.EC, st.EL, st.flux, 5);
      parts.push(h("div.stats", {},
        tile(`${fmt((E[1] - E[0]) * 1e3, 4)} MHz`, `f01 at Φext = ${fmt(st.flux)} Φ0`),
        tile(`${fmt(E[2] - E[1], 4)} GHz`, "f12"),
        tile(`${fmt((E[2] - E[1]) / (E[1] - E[0]), 3)}`, "f12 / f01", "A fluxonium at half flux is far more anharmonic than a transmon"),
        tile(fmt(st.EJ / st.EC, 3), "EJ / EC"), tile(fmt(st.EJ / st.EL, 3), "EJ / EL", "About EJ/(π EL) wells of the cosine sit under the parabola: minima need |EL φ| < EJ, a range 2 EJ/EL wide, with one well every 2π")));
      const fl = Array.from({ length: 61 }, (_, i) => i / 60);
      const sweep = fl.map(f => QVLevels.fluxoniumLevels(st.EJ, st.EC, st.EL, f, 5));
      // The lowest three states on the phase grid of the solver, with the potential on the same grid.
      const S = QVLevels.fluxoniumStates(st.EJ, st.EC, st.EL, st.flux, 3);
      const phis = Array.from(S.phi);
      const V = phis.map(p => QVLevels.fluxoniumPotential(st.EJ, st.EL, st.flux, p));
      const vmin = Math.min(...V);
      const shown = [0, 1, 2];
      // Zoom to the part of the potential that holds the shown levels: a little above level 2, and only the phases
      // where V lies below that.
      const yTop = (E[2] - vmin) * 1.35;
      const xIn = phis.filter((p, j) => V[j] - vmin <= yTop);
      const xdomain = [Math.min(...xIn) - 0.3, Math.max(...xIn) + 0.3];
      const levelLines = shown.map(i => {
        // Each level drawn across the region where the potential lies below it (the classically allowed region).
        const inside = phis.filter((p, j) => V[j] <= E[i]);
        return { type: "line", color: levelColors[i], label: `level ${i}`, width: 1.4, points: inside.length ? [{ x: Math.min(...inside), y: E[i] - vmin }, { x: Math.max(...inside), y: E[i] - vmin }] : [] };
      });
      // |psi_i|^2 (a density per radian, sum psi^2 h = 1) drawn on its level line, scaled so the tallest hump takes a
      // fifth of the panel. The height is a picture, not an energy.
      const dens = shown.map(i => S.psi[i].map(x => x * x));
      const amp = 0.2 * yTop / Math.max(...dens.map(d => Math.max(...d)));
      const psiLines = shown.map(i => ({ type: "line", color: levelColors[i], label: `|ψ${i}|²`, dash: i === 1 ? "5 3" : null, opacity: 0.95,
        points: phis.map((p, j) => ({ x: p, y: E[i] - vmin + amp * dens[i][j] })) }));
      parts.push(h("div.lv-charts", {},
        h("figure.panel.lv-chart", {}, h("figcaption", {}, h("b", {}, "Levels against external flux"), h("br"), h("small.muted", {}, "At half a flux quantum the two lowest levels sit in neighbouring wells, so f01 is small and first-order insensitive to flux.")),
          plot({ xlabel: "external flux Φext / Φ0", ylabel: "energy E − E0 (GHz)", height: 300, aspect: 600, legend: true,
            layers: [1, 2, 3, 4].map(i => ({ type: "line", color: levelColors[i], label: `E${i} − E0`, points: fl.map((f, j) => ({ x: f, y: sweep[j][i] - sweep[j][0] })) })) })),
        h("figure.panel.lv-chart", {}, h("figcaption", {}, h("b", {}, "Potential, levels and wavefunctions"), h("br"),
          h("small.muted", {}, `V(φ) = EL φ²/2 − EJ cos(φ − 2π Φext/Φ0) at Φext = ${fmt(st.flux)} Φ0. Each level is drawn where V lies below it, and |ψ0|², |ψ1|² (dashed) and |ψ2|² sit on their own level in the same colour (height not to scale). `,
            "At half a flux quantum the two wells are mirror images, so ψ0 = (L + R)/√2 and ψ1 = (L − R)/√2 each spread over both wells and |ψ0|² ≈ |ψ1|²; a small detuning tilts the double well by far more than the tunnel splitting, so each state drops into its own well (slide to Φext = 0.45).")),
          plot({ xlabel: "phase φ (rad)", ylabel: "energy − min V (GHz)", height: 300, aspect: 600, legend: false, zoom: false, xdomain, ydomain: [0, yTop],
            layers: [{ type: "line", color: "var(--muted)", points: phis.map((p, j) => ({ x: p, y: V[j] - vmin })) }, ...levelLines, ...psiLines] }))));
    }
    if (source) {
      const model = st.kind === "transmon" ? QVLevels.transmonSummary(st.EJ, st.EC) : QVLevels.fluxoniumSummary(st.EJ, st.EC, st.EL, 0.5);
      parts.push(h("div.panel.lv-source", {},
        h("h3", {}, `Model against the paper: `, paperLink(source.r.citekey), ` ${source.r.device_id} ${source.r.label || ""}`),
        h("p.small.muted", {}, st.kind === "transmon" ? `Model at the charge sweet spot (ng = 0.5).${source.fromRatio ? " EJ is EJ/EC times EC, both stored, used here only as a model input." : ""}` : "Model at half a flux quantum, where the stored f01 of a fluxonium is usually measured."),
        modelVsStored(model, source.r),
        h("p.small.muted", {}, `Stored values: ${source.r.sources}. A difference of a few percent is normal: the paper's EJ and EC may be design values, fits of another model, or measured at another bias.`)));
    }
    out.replaceChildren(...parts);
  }

  // |psi_0|^2 and |psi_1|^2 of the transmon in the charge basis at the chosen ng, as bars over the charge states that
  // carry weight. The eigenvectors come from inverse iteration on the same tridiagonal matrix as the levels.
  function chargeChart() {
    const S = QVLevels.transmonStates(st.EJ, st.EC, st.ng, 2);
    const dens = S.psi.map(v => Array.from(v, x => x * x));
    const weighty = S.n.filter((_, j) => dens[0][j] + dens[1][j] > 1e-4);
    const lo = Math.min(weighty[0], Math.floor(st.ng) - 3), hi = Math.max(weighty[weighty.length - 1], Math.ceil(st.ng) + 3);
    const ns = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
    const at = n => n - S.n[0];                  // index of charge state n (S.n[0] = -ncut)
    const bars = (i, w) => ({ type: "line", color: levelColors[i], label: `|ψ${i}|²`, width: i ? 1.6 : 2,
      points: ns.flatMap(n => { const y = dens[i][at(n)]; return [{ x: n - w, y: 0 }, { x: n - w, y }, { x: n + w, y }, { x: n + w, y: 0 }]; }) });
    const tops = i => ({ type: "dots", color: levelColors[i], r: 3, points: ns.map(n => ({ x: n, y: dens[i][at(n)], tip: `|ψ${i}(n = ${n})|² = ${fmt(dens[i][at(n)], 3)}` })) });
    const ymax = Math.max(...dens[0], ...dens[1]);
    const n2 = dens[0].reduce((a, p, j) => a + p * (S.n[j] - st.ng) ** 2, 0);
    return h("figure.panel.lv-chart", {}, h("figcaption", {}, h("b", {}, "Wavefunctions in the charge basis"), h("br"),
      h("small.muted", {}, `|ψ0|² and |ψ1|² over the number n of Cooper pairs at ng = ${fmt(st.ng)}; ⟨(n − ng)²⟩ = ${fmt(n2, 3)} for ψ0, close to √(EJ/32EC) = ${fmt(Math.sqrt(st.EJ / (32 * st.EC)), 3)} deep in the transmon regime. `,
        "This is the picture behind the flat bands: the wider ψ spreads over charge states the more sharply the phase is defined, so the state sits deep in one well of −EJ cos φ and the offset charge, which only shifts the diagonal 4EC(n − ng)², can be gauged away up to tunnelling between wells, leaving a charge dispersion that falls as exp(−√(8EJ/EC)). ",
        "Bring EJ/EC below about 5 for the Cooper-pair box, where ψ0 is a single charge state at ng = 0 and (|0⟩ + |1⟩)/√2 at ng = 0.5.")),
      plot({ xlabel: "charge state n (Cooper pairs)", ylabel: "|ψ|²", height: 300, aspect: 600, legend: true, zoom: false, readout: false, connect: false,
        xticks: ns.map(n => [n, String(n)]), xdomain: [lo - 0.6, hi + 0.6], ydomain: [0, ymax * 1.12],
        layers: [bars(0, 0.38), bars(1, 0.24), tops(0), tops(1)] }));
  }

  // Anharmonicity against EJ/EC for the chosen EC, with the Coherence Vault transmons that store EJ/EC (or EJ and EC) and alpha.
  function regimeChart() {
    const xs = Array.from({ length: 80 }, (_, i) => Math.pow(10, Math.log10(5) + i * (Math.log10(1000) - Math.log10(5)) / 79));
    const curve = xs.map(x => { const E = QVLevels.transmonLevels(x * st.EC, st.EC, 0.5, 3); return { x, y: ((E[2] - E[1]) - (E[1] - E[0])) / st.EC }; });
    // Exact dispersion where the solver resolves it, and the Koch et al. 2007 asymptote across the whole range.
    const dispS = xs.map(x => ({ x, s: QVLevels.transmonSummary(x * st.EC, st.EC) }));
    const disp = dispS.filter(d => d.s.chargeDispersion01Resolved).map(d => ({ x: d.x, y: d.s.chargeDispersion01 / st.EC }));
    const dispK = dispS.map(d => ({ x: d.x, y: d.s.chargeDispersion01Asymptotic / st.EC }));
    const data = (QV.params || []).filter(r => LV_TRANSMON_TYPES.includes(r.type) && r.anharmonicity_MHz !== "" && r.EC_MHz !== "" && (r.EJ_EC_x !== "" || r.EJ_GHz !== ""))
      .map(r => {
        const ec = +r.EC_MHz / 1e3, x = r.EJ_EC_x !== "" ? +r.EJ_EC_x : +r.EJ_GHz / ec;
        return { x, y: -Math.abs(+r.anharmonicity_MHz / 1e3) / ec, group: "Coherence Vault", onclick: () => go(`paper/${r.citekey}`), sel: selKey(r.citekey, r.device_id),
          tip: `<b>${esc(sourceLabel(r.citekey))} ${esc(r.device_id)} ${esc(r.label)}</b><br>EJ/EC ${esc(fmt(x))}, EC ${esc(fmt(ec * 1e3))} MHz<br>|α| ${esc(fmt(Math.abs(+r.anharmonicity_MHz)))} MHz, α/EC ${esc(fmt(-Math.abs(+r.anharmonicity_MHz / 1e3) / ec))}<br><span class="muted">Click for options</span>` };
      });
    const fig = h("figure.panel.lv-chart", {}, h("figcaption", {}, h("b", {}, "Anharmonicity against EJ/EC"), h("br"),
      h("small.muted", {}, `From EJ/EC = 5 up, α/EC (at the sweet spot) tends to −1 deep in the transmon regime; the panel below shows the charge dispersion falling exponentially, on a log scale. Dots are Coherence Vault transmons that store α, EC and EJ/EC (${data.length} so far). The gold dot is your choice.`)),
      plot({ xlabel: "EJ / EC", ylabel: "α / EC   ·   dispersion / EC", logx: true, height: 300, aspect: 600, legend: true,
        layers: [{ type: "line", color: "var(--series-1)", label: "α / EC", points: curve },

          { type: "dots", color: "var(--series-3)", label: "Coherence Vault transmons", r: 5, points: data },
          { type: "dots", color: "var(--rx-gold, #f5b73c)", label: "your EJ/EC", r: 6, points: [{ x: st.EJ / st.EC, y: (() => { const E = QVLevels.transmonLevels(st.EJ, st.EC, 0.5, 3); return ((E[2] - E[1]) - (E[1] - E[0])) / st.EC; })(), tip: `EJ/EC ${fmt(st.EJ / st.EC)}` }] }] }));
    // The charge dispersion on its own log axis: it falls as exp(−√(8EJ/EC)), so it bends downward on log-log axes.
    fig.append(plot({ xlabel: "EJ / EC", ylabel: "charge dispersion / EC", logx: true, logy: true, height: 220, aspect: 600, legend: false, ydomain: [1e-10, 10],
      layers: [{ type: "line", color: "var(--series-2)", label: "charge dispersion / EC (exact)", points: disp },
        { type: "line", color: "var(--muted)", dash: "4 3", width: 1.2, label: "Koch asymptote", points: dispK.filter(p => p.y > 1e-10) },
        { type: "dots", color: "var(--rx-gold, #f5b73c)", label: "your EJ/EC", r: 6, points: [{ x: st.EJ / st.EC, y: QVLevels.transmonSummary(st.EJ, st.EC).chargeDispersion01 / st.EC }] }] }));
    return fig;
  }

  main.append(
    h("h1", {}, "Qubit energy levels"),
    h("p.lede", {}, "How the levels of a transmon or a fluxonium follow from EJ, EC and EL, and why a large EJ/EC protects a transmon from charge noise at the cost of anharmonicity. Load a device to compare the model with what the paper states."),
    h("p.small.muted", {}, "Computed in your browser with the Hamiltonians of ", h("a", { href: "https://scqubits.readthedocs.io", target: "_blank", rel: "noopener" }, "scqubits"),
      ": the transmon in the charge basis (H = 4EC(n − ng)² − EJ cos φ) and the fluxonium on a phase grid (H = 4EC n² + EL φ²/2 − EJ cos(φ − 2πΦext/Φ0)). A test checks every release against scqubits itself (agreement better than 10⁻⁶). Model values are never stored. For scqubits in Python, see the student lab ",
      h("a", { href: ghURL("tree/main/labs"), target: "_blank", rel: "noopener" }, "04_qubit_levels"), "."),
    controls, out);
  drawControls();
  update();
});
