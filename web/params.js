// Coherence Vault website, the circuit parameter sheet, design files and the consistency audit.
// Every cell on these pages is a value stored in a record. Nothing is computed here, except the audit's
// own comparisons, which scripts/audit.py makes and which are shown as findings, never as data.
"use strict";

// Column of data/build/cvault_parameters.csv -> [short label, unit shown, long meaning].
const PARAM_LABELS = {
  f01_GHz: ["f01", "GHz", "Qubit 0-1 frequency"],
  anharmonicity_MHz: ["α", "MHz", "Anharmonicity α/2π"],
  EJ_GHz: ["EJ", "GHz", "Josephson energy EJ/h"],
  EC_MHz: ["EC", "MHz", "Charging energy EC/h"],
  EL_GHz: ["EL", "GHz", "Inductive energy EL/h"],
  EJ_EC_x: ["EJ/EC", "", "Ratio EJ/EC as stated"],
  C_sigma_fF: ["CΣ", "fF", "Total shunt capacitance"],
  f_readout_GHz: ["f readout", "GHz", "Readout resonator frequency"],
  kappa_MHz: ["κ", "MHz", "Readout linewidth κ/2π (total)"],
  kappa_ext_MHz: ["κ ext", "MHz", "Readout external coupling rate κex/2π"],
  chi_MHz: ["χ", "MHz", "Dispersive shift χ/2π (half the g-e shift)"],
  two_chi_MHz: ["2χ", "MHz", "Full dispersive shift 2χ/2π"],
  g_qr_MHz: ["g", "MHz", "Qubit-resonator coupling g/2π"],
  T1_purcell_us: ["T1 Purcell", "µs", "Purcell limit stated by the paper"],
  f_res_GHz: ["f res", "GHz", "Resonator or cavity mode frequency"],
  T1_us: ["T1", "µs", "Energy relaxation time"],
  T2R_us: ["T2R", "µs", "Ramsey coherence time"],
  T2E_us: ["T2E", "µs", "Echo coherence time"],
  Q_x: ["Q", "", "Qubit quality factor"],
  Qi_SP_x: ["Qi (1 photon)", "", "Internal Q near one photon"],
  Qc_x: ["Qc", "", "Coupling Q"],
  P_excited_percent: ["P(e)", "%", "Residual excited-state population"],
  T_eff_mK: ["T eff", "mK", "Effective qubit temperature"],
};
const paramCols = () => Object.keys(PARAM_LABELS).filter(c => QV.params.length && c in QV.params[0]);
const paramHead = c => { const [l, u] = PARAM_LABELS[c]; return u ? `${l} (${u})` : l; };
const paperCell = r => h("span", {}, paperLink(r.citekey), h("br"), h("small.muted", {}, sourceLabel(r.citekey)));

// The parameter rows of a set of papers as a table, with only the columns that hold a value.
function paramTable(rows, { showPaper = true, limit = 50 } = {}) {
  if (!rows.length) return h("p.muted", {}, "No circuit parameters stored yet.");
  const cols = paramCols().filter(c => rows.some(r => r[c] !== ""));
  return table(rows, [
    ...(showPaper ? [["citekey", "Paper", paperCell]] : []),
    ["device_id", "Device"], ["label", "Qubit or resonator", r => r.label || h("span.muted", {}, "whole device")],
    ...cols.map(c => [c, paramHead(c), r => r[c] === "" ? "" : fmt(Number(r[c]), 4)]),
    ["sources", "Where", r => h("small.muted", {}, r.sources)], ["", "", r => h("span.row-actions", {}, levelsLink(r), qublitzLink(r), qublitzReadoutLink(r), pinButton(r.citekey, r.device_id))]],
  { limit, onRow: showPaper ? r => go(`paper/${r.citekey}`) : null, selKey: r => selKey(r.citekey, r.device_id) });
}

// Everything the sheet holds for one qubit or resonator, for a chart tooltip: the paper, the device, every stored
// parameter (the plotted ones first and highlighted), where the numbers are, and a model prediction when the stored
// EJ, EC (and EL) allow one. The model is computed here (levels-engine.js, checked against scqubits) and never stored.
function paramTip(r, plotted = []) {
  const s = QV.sourceMap[r.citekey] || {};
  const cols = [...plotted, ...paramCols().filter(c => !plotted.includes(c))].filter(c => r[c] !== "" && r[c] != null);
  const rows = cols.map(c => `<tr${plotted.includes(c) ? ' class="tip-hl"' : ""}><th>${esc(paramHead(c))}</th><td>${esc(fmt(Number(r[c]), 4))}</td></tr>`).join("");
  let model = "";
  const ej = r.EJ_GHz !== "" ? +r.EJ_GHz : null, ec = r.EC_MHz !== "" ? +r.EC_MHz / 1e3 : null, ratio = r.EJ_EC_x !== "" ? +r.EJ_EC_x : null;
  if (window.QVLevels && r.type === "fluxonium" && ej && ec && r.EL_GHz !== "") {
    const m = QVLevels.fluxoniumSummary(ej, ec, +r.EL_GHz, 0.5);
    model = `Model at Φext = Φ0/2: f01 ${fmt(m.f01 * 1e3, 4)} MHz, f12 ${fmt(m.f12, 4)} GHz`;
  } else if (window.QVLevels && ["transmon", "xmon", "merged_element_transmon", "gatemon"].includes(r.type) && ec && (ej || ratio)) {
    const m = QVLevels.transmonSummary(ej || ratio * ec, ec);
    model = `Model from ${ej ? "EJ, EC" : "EJ/EC, EC"}: f01 ${fmt(m.f01, 4)} GHz, α ${fmt(m.anharmonicity * 1e3, 4)} MHz, charge dispersion ${fmt(m.chargeDispersion01 * 1e3, 2)} MHz`;
  }
  return `<b>${esc(sourceLabel(r.citekey))} · ${esc(r.device_id)}${r.label ? " · " + esc(r.label) : ""}</b>` +
    `<br><span class="tip-muted">${esc((s.title || "").slice(0, 110))}${(s.title || "").length > 110 ? "…" : ""}${s.journal ? " · " + esc(s.journal) : ""}${s.year ? " " + esc(s.year) : ""}</span>` +
    `<br>${esc(words(r.type || ""))}${r.base_metal ? " · " + esc(r.base_metal) : ""}${r.substrate ? " on " + esc(r.substrate) : ""}` +
    `<table class="tip-table">${rows}</table>` +
    (model ? `<span class="tip-model">${esc(model)}</span><br><span class="tip-muted">computed with the scqubits Hamiltonian, not stored</span><br>` : "") +
    `<span class="tip-muted">From ${esc(r.sources)}</span><br><span class="tip-muted">Click for its paper, Compare and Select</span>`;
}

// A link to the levels explorer for a sheet row with enough parameters for a model.
function levelsLink(r) {
  const ec = r.EC_MHz !== "" ? +r.EC_MHz / 1e3 : null, ej = r.EJ_GHz !== "" ? +r.EJ_GHz : (r.EJ_EC_x !== "" && ec ? +r.EJ_EC_x * ec : null);
  const flux = r.type === "fluxonium";
  if (!ec || !ej || (flux && r.EL_GHz === "") || (!flux && !["transmon", "xmon", "merged_element_transmon", "gatemon"].includes(r.type))) return "";
  const q = new URLSearchParams({ kind: flux ? "fluxonium" : "transmon", EJ: +ej.toFixed(4), EC: +ec.toFixed(4), ...(flux ? { EL: r.EL_GHz, flux: 0.5 } : { ng: 0.5 }),
    src: `${r.citekey}|${r.device_id}|${r.label}` });
  return h("a.chip", { href: `#/levels?${q}`, title: "Explore the energy levels of this qubit", onclick: e => e.stopPropagation() }, "Levels");
}

function resourceTable(rows, { showPaper = true } = {}) {
  if (!rows.length) return h("p.muted", {}, "No design files, code or data links recorded yet.");
  const AV = { open: "open", on_request: "on request", restricted: "not shared" };
  return table(rows, [
    ...(showPaper ? [["citekey", "Paper", paperCell]] : []),
    ["kind", "What", r => words(r.kind)],
    ["availability", "Access", r => h(`span.badge${r.availability === "open" ? ".tier-B" : ""}`, {}, AV[r.availability] || r.availability)],
    ["url", "Link", r => r.url ? h("a", { href: r.url, target: "_blank", rel: "noopener" }, r.url.replace(/^https:\/\//, "").slice(0, 60)) : ""],
    ["license", "License"], ["devices", "Devices"], ["description", "Description", r => h("small", {}, r.description)],
    ["data_location", "Where the paper says so"]]);
}

const SEV_TEXT = { error: "Error", warn: "Needs a look", info: "Note", reviewed: "Reviewed" };
function auditTable(rows, { showPaper = true } = {}) {
  if (!rows.length) return h("p.muted", {}, "No findings.");
  return table(rows, [
    ["severity", "Status", r => h(`span.badge.sev-${esc(r.severity)}`, {}, SEV_TEXT[r.severity] || r.severity)],
    ...(showPaper ? [["citekey", "Paper", r => paperLink(r.citekey)]] : []),
    ["device", "Device"], ["check", "Check", r => words(r.check)],
    ["detail", "Finding", r => h("small", {}, r.detail)],
    ["resolution", "Resolution", r => h("small.muted", {}, r.resolution)]], { limit: 25 });
}

// Paper page sections, called from the paper route.
function paramSections(key) {
  const out = [];
  const rows = QV.params.filter(r => r.citekey === key);
  if (rows.length) out.push(h("h2", {}, "Circuit parameters"),
    h("p.muted", {}, "The stored frequencies, couplings and coherence of each qubit or resonator side by side. ",
      h("a", { href: "#/parameters" }, "Compare with other papers"), "."),
    paramTable(rows, { showPaper: false, limit: 100 }));
  const res = QV.resources.filter(r => r.citekey === key);
  if (res.length) out.push(h("h2", {}, "Design files, code and data"), resourceTable(res, { showPaper: false }));
  const aud = QV.audit.filter(r => r.citekey === key && r.severity !== "info");
  if (aud.length) out.push(h("h2", {}, "Consistency checks"),
    h("p.muted", {}, "What the audit noticed when it compared this record's numbers with each other. A finding is a lead for a curator, not a correction."),
    auditTable(aud, { showPaper: false }));
  return out;
}

route("parameters", (main, _args, params) => {
  const rows = QV.params;
  const cols = paramCols();
  const qubitTypes = QUBIT_TYPES();
  const kind = params.get("kind") || "all";
  // With ?sel=1 the page shows only the devices selected in any chart (linked views, charts.js and linked.js).
  const onlySel = params.get("sel") === "1" && QVSel.size() > 0;
  const shown = rows.filter(r => (kind === "all" || (kind === "qubits" ? qubitTypes.includes(r.type) : !qubitTypes.includes(r.type)))
    && (!onlySel || QVSel.has(selKey(r.citekey, r.device_id))));
  const filled = Object.fromEntries(cols.map(c => [c, rows.filter(r => r[c] !== "").length]));
  const numeric = cols.filter(c => filled[c] >= 3);

  // A scatter of any two parameters, coloured by base metal.
  let xs = params.get("x") || (numeric.includes("f01_GHz") ? "f01_GHz" : numeric[0]);
  let ys = params.get("y") || (numeric.includes("T1_us") ? "T1_us" : numeric[1]);
  const chartBox = h("div");
  const drawChart = () => {
    const pts = shown.filter(r => r[xs] !== "" && r[ys] !== "").map(r => ({
      x: Math.abs(Number(r[xs])), y: Math.abs(Number(r[ys])), group: metalGroup(r.base_metal), sel: selKey(r.citekey, r.device_id),
      tip: paramTip(r, [xs, ys]),
      onclick: () => go(`paper/${r.citekey}`) }));
    const spread = c => { const v = shown.map(r => Math.abs(Number(r[c]))).filter(v => v > 0); return v.length && Math.max(...v) / Math.min(...v) > 30; };
    chartBox.replaceChildren(pts.length >= 2
      ? scatter(pts, { xlabel: paramHead(xs) + (PARAM_LABELS[xs][0].match(/α|χ/) ? ", magnitude" : ""), ylabel: paramHead(ys), logx: spread(xs), logy: spread(ys) })
      : h("p.muted", {}, "Fewer than two rows hold both values."),
      h("p.small.muted", {}, `${pts.length} qubits or resonators. Signed values (α, χ) are plotted as magnitudes. Click a point for its paper, Compare and Select.`));
  };
  const pick = (val, set) => h("select", { onchange: e => { set(e.target.value); setParams({ x: xs, y: ys, kind: kind === "all" ? "" : kind, sel: onlySel ? "1" : "" }); drawChart(); } },
    numeric.map(c => h("option", { value: c, selected: c === val }, `${paramHead(c)}, ${PARAM_LABELS[c][2]}`)));

  const papers = new Set(rows.map(r => r.citekey)).size;
  const openAudit = QV.audit.filter(r => r.severity === "error" || r.severity === "warn");
  const reviewed = QV.audit.filter(r => r.severity === "reviewed");
  main.append(
    h("h1", {}, "Circuit parameters"),
    h("p.lede", {}, "Frequencies, couplings, dispersive shifts and coherence of each qubit and resonator, side by side. Every cell is a value read from the paper, with its location. Nothing on this page is computed."),
    h("div.coverage.panel", {},
      h("p", {}, h("b", {}, rows.length), " qubits and resonators from ", h("b", {}, papers), ` of ${QV.sources.length} papers have at least one circuit parameter.`),
      h("div.chips", {}, cols.filter(c => filled[c]).map(c => h("span.chip", { title: PARAM_LABELS[c][2] }, `${PARAM_LABELS[c][0]} · ${filled[c]}`))),
      h("p.small", {}, "Parameters live in each record as measurements and per-device tables (quantities f01, anharmonicity, EJ, EC, f_readout, kappa, chi, g_qr and more, see the ",
        h("a", { href: "#/help" }, "help page"), "). The sheet is ", h("code", {}, "data/build/cvault_parameters.csv"), " and the SQL table ", h("code", {}, "parameters"), ".")),
    h("h2", {}, "Compare two parameters"),
    numeric.length >= 2 ? h("div.filters", {}, h("label", {}, "x ", pick(xs, v => { xs = v; })), h("label", {}, "y ", pick(ys, v => { ys = v; }))) : "",
    chartBox,
    h("h2", {}, "Every qubit and resonator"),
    h("div.chips", {}, ["all", "qubits", "resonators"].map(k =>
      h("a.chip", { href: `#/parameters?kind=${k}${onlySel ? "&sel=1" : ""}`, "aria-current": k === kind ? "true" : "false" }, k === "all" ? "All" : k[0].toUpperCase() + k.slice(1))),
      QVSel.size() ? h("a.chip", { href: onlySel ? `#/parameters?kind=${kind}` : `#/parameters?kind=${kind}&sel=1`, "aria-current": onlySel ? "true" : "false",
        title: "Only the devices selected in a chart" }, `Only the selection (${QVSel.size()} devices)`) : null),
    paramTable(shown),
    h("button.secondary", { onclick: () => download("cvault_parameters.csv", toCSV(shown)) }, "Download these rows (CSV)"),

    h("h2", { id: "resources" }, "Design files, code and data"),
    h("p.muted", {}, "Layouts, design scripts, simulations and raw data that papers make available, with the access the paper states. Coherence Vault stores the link, never the files."),
    resourceTable(QV.resources),

    h("h2", { id: "audit" }, "Consistency checks"),
    h("p", {}, "The audit compares stored numbers with each other: Q with 2πfT1, low- with high-power Qi and the TLS fit, a refit of every Qi versus photon number curve, f01 with EJ and EC, χ with g, detuning and α, T1 with its Purcell limit, and stated medians with their tables. ",
      h("b", {}, openAudit.length), " findings need a look and ", h("b", {}, reviewed.length), " were reviewed (", h("code", {}, "logs/audit_reviewed.csv"), ")."),
    auditTable(QV.audit.filter(r => r.severity !== "info")),
    h("details", {}, h("summary", {}, `Notes (${QV.audit.filter(r => r.severity === "info").length}), such as values that only their notes tell apart`),
      auditTable(QV.audit.filter(r => r.severity === "info"))));
  if (numeric.length >= 2) drawChart();
});
