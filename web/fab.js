// Coherence Vault website, qubit design and fabrication: the cards on a paper page and the #/fabrication overview.
"use strict";

const FAB_SECTIONS = [["substrate", "Substrate"], ["base_film", "Base film"], ["patterning", "Patterning"],
  ["junction", "Junction"], ["post_treatment", "After patterning"], ["packaging", "Packaging"]];
const QUBIT_FACETS = [["tunability", "Tunability"], ["junction_config", "Junctions"], ["capacitor_geometry", "Capacitor"],
  ["superinductance", "Superinductance"], ["readout", "Readout"]];
const FIELD_LABEL = {
  thickness_nm: "Thickness (nm)", thickness_um: "Thickness (µm)", anneal_C: "Anneal (°C)", deposition_temp_C: "Deposition temperature (°C)",
  resistivity_kohm_cm: "Resistivity (kΩ cm)", wafer_diameter_mm: "Wafer diameter (mm)", base_pressure_torr: "Base pressure (Torr)",
  uhv: "Ultrahigh vacuum", ion_clean: "Ion clean before contact", vendor_or_tool: "Made by", purcell_filter: "Purcell filter",
  junction_config: "Junctions", capacitor_geometry: "Capacitor", steps: "Steps",
};
const fieldLabel = k => FIELD_LABEL[k] || (k.charAt(0).toUpperCase() + k.slice(1)).replace(/_/g, " ");
const words = v => String(v).replace(/_/g, " ");
function fabValue(v) {
  if (Array.isArray(v)) return v.map(words).join(", ");
  if (v === true) return "yes";
  if (v === false) return "no";
  return typeof v === "number" ? fmt(v) : words(v);
}
const QUBIT_TYPES = () => QV.vocab.qubit_device_types || ["transmon", "fluxonium", "flux_qubit", "gatemon"];

// One definition list per block: enum, number and boolean fields as rows, then the free-text details below.
function fabList(block, spec = {}) {
  const rows = Object.entries(block || {}).filter(([k]) => !["details", "data_location", "source_version", "notes"].includes(k));
  return h("div", {},
    rows.length ? h("dl.fab-dl", {}, rows.flatMap(([k, v]) => [h("dt", { title: spec[k]?.meaning || "" }, fieldLabel(k)), h("dd", {}, fabValue(v))])) : null,
    block?.details ? h("p.small.fab-details", {}, block.details) : null);
}

function whereLine(s, block, cur) {
  const version = block.source_version || cur.source_version;
  return h("p.small.muted.fab-where", {}, "From ", h("b", {}, block.data_location), ` in ${version || "the version read"} · `,
    h("a", { href: paperURL(s, version), target: "_blank", rel: "noopener" }, "open the paper"));
}

// The "Qubit design and fabrication" section of a paper page.
function designSection(key, rec, s) {
  const cur = rec.curation || {};
  const devs = rec.devices || [];
  const recorded = devs.filter(d => d.qubit || d.fabrication).length;
  const cards = devs.map(d => {
    const head = h("header", {}, h("div.fig-title", {}, h("h3", {}, `${d.id} · ${words(d.type)}`), pinButton(key, d.id)),
      h("p.small.muted", {}, [d.base_metal, d.substrate, d.junction_stack].filter(Boolean).join(" · ")));
    if (!d.qubit && !d.fabrication && !d.resonator)
      return h("article.fab-card.empty", {}, head, h("p.muted", {}, "How this device was made is not recorded yet. ",
        h("a", { href: `#/edit/${encodeURIComponent(key)}` }, "Add it in the editor"), "."));
    const parts = [head];
    const isQubit = QUBIT_TYPES().includes(d.type), jMethod = d.fabrication?.junction?.method;
    if (isQubit || jMethod || d.resonator || QVSchematic.RESONATOR_TYPES.includes(d.type))
      // The circuit schematic first; the micrograph-style layout sketch only when the capacitor layout is recorded.
      parts.push(h("div.sketches", {}, schematicFigure(d, key), isQubit && d.qubit?.capacitor_geometry ? h("figure.sketch-fig", {}, deviceSketch(d, { key }),
          h("figcaption.small.muted", {}, `Drawn from the record in the style of an optical micrograph: ${niceMaterial(d.fabrication?.base_film?.material || d.base_metal) || "film not stated"} on ${niceMaterial(d.fabrication?.substrate?.material || d.substrate) || "substrate not stated"}. Not to scale. Hover over, tap or tab to a part to see what it is.`)) : null,
        jMethod ? h("figure", {}, junctionSketch(jMethod), h("figcaption.small.muted", {}, "Junction style, SEM-style top view")) : null));
    if (isQubit && typeof spectrumFigure === "function") parts.push(spectrumFigure(d, key));   // spectrum.js: model f01 against flux
    if (d.fabrication) parts.push(h("p.small", {}, h("a.chip", { href: `#/fablab?${new URLSearchParams({ key, dev: d.id })}` }, "Walk through this process in the Fab Lab")));
    if (d.qubit) parts.push(h("section", {}, h("h4", {}, "Qubit design"), fabList(d.qubit, QV.vocab.qubit_fields), whereLine(s, d.qubit, cur)));
    if (d.resonator) parts.push(h("section", {}, h("h4", {}, "Resonator design"), fabList(d.resonator, QV.vocab.resonator_fields || {}), whereLine(s, d.resonator, cur)));
    const f = d.fabrication;
    if (f) {
      const secs = FAB_SECTIONS.filter(([k]) => f[k]);
      parts.push(h("section", {}, h("h4", {}, "Fabrication"),
        f.facility ? h("p.small", {}, h("b", {}, "Facility "), f.facility) : null,
        h("div.fab-grid", {}, secs.map(([k, label]) => h("div.fab-sec", {}, h("h5", {}, label), fabList(f[k], QV.vocab.fabrication_sections?.[k])))),
        f.notes ? h("p.small", {}, f.notes) : null,
        whereLine(s, f, cur)));
    }
    return h("article.fab-card", {}, parts);
  });
  return [h("div.section-head", {}, h("h2", {}, "Qubit design and fabrication"),
    h("p.muted", {}, recorded ? "How each device was designed and made, in the paper's own terms. Differences between sub-devices are in the figure cards below."
      : "Not recorded for this paper yet. It is on the to-do list.")),
    h("div.fab-cards", {}, cards)];
}

// Horizontal bars for counts. One hue, values labelled directly, each bar a link when href is given.
function barList(counts, { href, total, unit = "" } = {}) {
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map(e => e[1]));
  if (!entries.length) return h("p.small.muted", {}, "Nothing recorded yet.");
  return h("ul.bars", {}, entries.map(([k, n]) => {
    const inner = [h("span.bar-label", { title: words(k) }, words(k)), h("span.bar-track", {}, h("span.bar-fill", { style: `width:${(100 * n / max).toFixed(1)}%` })),
      h("span.bar-n", {}, `${n}${unit}`)];
    return h("li", { title: total ? `${n} of ${total}` : "" }, href ? h("a", { href: href(k) }, inner) : h("div", {}, inner));
  }));
}

// Grouping of the free-text base_metal and substrate fields, for the overview only (nothing is stored).
const metalGroup = v => (String(v || "").match(/^[A-Z][a-z]?(?:[A-Z][a-z]?)*(?:\/[A-Z][a-z]?)?/) || ["not stated"])[0];
function substrateGroup(v) {
  const t = String(v || "");
  const sa = /sapph/i.test(t), si = /\bSi\b|silicon/i.test(t);
  return sa && si ? "sapphire and Si" : sa ? "sapphire" : si ? "silicon" : t ? "other" : "not stated";
}

function tally(rows, fn) {
  const c = {};
  rows.forEach(r => [].concat(fn(r)).filter(x => x != null && x !== "").forEach(x => { c[x] = (c[x] || 0) + 1; }));
  return c;
}

route("fabrication", (main, _args, params) => {
  const devs = QV.devices;
  const qubitTypes = QUBIT_TYPES();
  const qubits = devs.filter(d => qubitTypes.includes(d.type));
  const withFab = devs.filter(d => d.fab_data_location);
  const withQubit = qubits.filter(d => d.qubit_data_location);
  const papersOf = rows => new Set(rows.map(r => r.citekey)).size;
  const fKey = params.get("f") || "", fVal = params.get("v") || "";

  // Best headline T1 and Q of each device entry, to show next to its process.
  const best = {};
  QV.meas.forEach(m => {
    if (!["T1", "Q"].includes(m.quantity) || !["best", "max_single", "time_avg", "single", "median", "mean"].includes(m.statistic)) return;
    const k = `${m.citekey}/${m.device_id}/${m.quantity}`;
    if (!best[k] || Number(m.value_si) > Number(best[k].value_si)) best[k] = m;
  });
  const bestText = (d, q) => { const m = best[`${d.citekey}/${d.device_id}/${q}`]; return m ? `${m.qualifier || ""}${fmt(m.value)} ${m.unit === "1" ? "" : m.unit}` : ""; };

  const typeCount = {};
  devs.forEach(d => { (typeCount[d.type] ||= new Set()).add(d.citekey); });
  const papersByType = Object.fromEntries(Object.entries(typeCount).map(([k, v]) => [k, v.size]));

  // A panel of bars for one field. Clicking a bar lists the devices with that value in the process table.
  const facetPanel = (title, field, rows) => h("div.panel.facet", {},
    h("h3", {}, title), barList(tally(rows, r => (r[field] || "").split("; ").filter(Boolean)), { href: v => `#/fabrication?f=${field}&v=${encodeURIComponent(v)}` }));
  const groupPanel = (title, counts, href, note) => h("div.panel.facet", {}, h("h3", {}, title), barList(counts, { href }), h("p.small.muted", {}, note));

  const FAB_FACETS = [
    ["Substrate", "fab_substrate_material"], ["Substrate preparation", "fab_substrate_preparation"],
    ["Base film deposition", "fab_base_film_deposition"], ["Lithography", "fab_patterning_lithography"],
    ["Etch", "fab_patterning_etch"], ["Junction method", "fab_junction_method"],
    ["After patterning", "fab_post_treatment_steps"], ["Enclosure", "fab_packaging_enclosure_material"]];

  const shown = withFab.filter(d => !fKey || (d[fKey] || "").split("; ").includes(fVal));
  const joinParts = (...xs) => xs.filter(x => x !== "" && x != null).join(", ");
  const processTable = table(shown.map(d => ({
    ...d,
    substrate_txt: joinParts(words(d.fab_substrate_material || ""), d.fab_substrate_orientation, d.fab_substrate_preparation && `prep: ${words(d.fab_substrate_preparation)}`),
    film_txt: joinParts(d.fab_base_film_material, d.fab_base_film_phase, words(d.fab_base_film_deposition || ""),
      d.fab_base_film_deposition_temp_C && (d.fab_base_film_deposition_temp_C === "room_temperature" ? "room temperature" : `${d.fab_base_film_deposition_temp_C} °C`),
      d.fab_base_film_thickness_nm && `${d.fab_base_film_thickness_nm} nm`),
    pattern_txt: joinParts(words(d.fab_patterning_lithography || ""), words(d.fab_patterning_etch || "")),
    junction_txt: joinParts(words(d.fab_junction_method || ""), d.fab_junction_ion_clean === "1" ? "ion clean" : "", d.fab_junction_uhv === "1" ? "UHV" : ""),
    post_txt: words(d.fab_post_treatment_steps || ""),
    t1: bestText(d, "T1"), q: bestText(d, "Q"),
  })), [
    ["citekey", "Paper", r => h("span", {}, paperLink(r.citekey), h("br"), h("small.muted", {}, sourceLabel(r.citekey)))],
    ["device_id", "Device"], ["type", "Type", r => words(r.type)],
    ["substrate_txt", "Substrate"], ["film_txt", "Base film"], ["pattern_txt", "Patterning"], ["junction_txt", "Junction"],
    ["post_txt", "After patterning"], ["t1", "Best T1"], ["q", "Best Q"]], { limit: 50, onRow: r => go(`paper/${r.citekey}`) });

  main.append(
    h("h1", {}, "Qubits and fabrication"),
    h("p", {}, h("a.button", { href: "#/fablab" }, "Open the Fab Lab"), " ", h("span.muted", {}, "how chips and Josephson junctions are made, step by step, and how junction resistance sets EJ and the qubit frequency")),
    h("p.lede", {}, "Which qubits people measure, what they make them from, and how. Every process step on this page comes from the paper's methods, with its location, in the same way as the numbers."),
    h("div.coverage.panel", {},
      h("p", {}, h("b", {}, withFab.length), ` of ${devs.length} device entries in `, h("b", {}, papersOf(withFab)), ` of ${QV.sources.length} papers have a fabrication record, and `,
        h("b", {}, withQubit.length), ` of ${qubits.length} qubit entries have a qubit design record.`),
      h("div.meter", { role: "img", "aria-label": `${withFab.length} of ${devs.length} recorded` }, h("span", { style: `width:${(100 * withFab.length / Math.max(1, devs.length)).toFixed(1)}%` })),
      h("p.small", {}, "The rest are on the ", h("a", { href: "#/tasks?task=fabrication" }, "to-do list"), ". Anyone can add one in the ",
        h("a", { href: "#/edit" }, "editor"), ", and the validator checks it against the vocabulary.")),

    h("h2", {}, "What people measure"),
    h("div.facet-grid", {},
      groupPanel("Device type", papersByType, v => `#/explore?type=${encodeURIComponent(v)}`,
        "Papers with at least one device of each type. Click a bar to explore its values."),
      groupPanel("Base metal of qubits", tally(qubits, d => metalGroup(d.base_metal)), v => `#/explore?text=${encodeURIComponent(v)}`,
        "Qubit device entries, grouped from the base metal as written, so Nb (Ta-capped) counts as Nb."),
      groupPanel("Substrate of qubits", tally(qubits, d => substrateGroup(d.substrate)), null,
        "Qubit device entries, grouped from the substrate as written.")),

    h("h2", {}, "Qubit design"),
    h("p.muted", {}, `Recorded for ${withQubit.length} of ${qubits.length} qubit entries so far.`),
    h("div.facet-grid", {}, QUBIT_FACETS.map(([k, label]) => facetPanel(label, `qubit_${k}`, withQubit))),

    h("h2", {}, "Design gallery"),
    h("p.muted", {}, "A sketch of every qubit with a design record, drawn from its fields (not to scale). Dashed shapes are parts the paper does not state. Click one to open the paper."),
    designGallery(withQubit),

    h("h2", {}, "Josephson junctions"),
    h("p.muted", {}, "Junction numbers from every paper, whether the junctions were measured on their own (test structures, arrays) or inside a qubit. How each junction was made is in the device's fabrication record."),
    junctionTable(),

    h("h2", {}, "Fabrication choices"),
    h("p.muted", {}, `Across the ${withFab.length} device entries with a fabrication record. Click a bar to list those devices below.`),
    h("div.facet-grid", {}, FAB_FACETS.map(([label, field]) => facetPanel(label, field, withFab))),

    h("h2", { id: "process" }, "Every recorded process"),
    fKey ? h("p", {}, "Showing devices where ", h("b", {}, fieldLabel(fKey.replace(/^fab_|^qubit_/, ""))), " is ", h("b", {}, words(fVal)), ". ",
      h("a", { href: "#/fabrication" }, "Show all")) : "",
    processTable,
    h("p.small.muted", {}, "Best T1 and best Q are the largest headline values of the same device entry. In SQL, every fab_ and qubit_ column is in ",
      h("code", {}, "measurements_flat"), " and ", h("code", {}, "devices"), ". ",
      h("a", { href: `#/sql?${new URLSearchParams({ q: QV.queries.t1_by_fabrication?.sql || "SELECT * FROM devices" })}` }, "Try the saved query"), "."));
  if (fKey) document.getElementById("process")?.scrollIntoView();
});

// Every junction-level value, with the junction process of its device next to it.
const JUNCTION_QUANTITIES = ["Rn", "RA", "Ic", "Jc", "gap_voltage", "Rn_RSD", "Ic_RSD", "RA_RSD", "JJ_area_sd", "Rn_change"];
function junctionTable() {
  const devKey = Object.fromEntries(QV.devices.map(d => [`${d.citekey}/${d.device_id}`, d]));
  const rows = QV.meas.filter(m => JUNCTION_QUANTITIES.includes(m.quantity)).map(m => {
    const d = devKey[`${m.citekey}/${m.device_id}`] || {};
    return { ...m, method: words(d.fab_junction_method || "") || (d.junction_method || ""), age: m.days_after_fab ? `${m.days_after_fab} d` : "" };
  });
  if (!rows.length) return h("p.muted", {}, "No junction values yet.");
  return table(rows, [
    ["citekey", "Paper", r => h("span", {}, paperLink(r.citekey), h("br"), h("small.muted", {}, sourceLabel(r.citekey)))],
    ["device_id", "Device"], ["type", "Device type", r => words(r.type)], ["quantity", "Quantity"],
    ["value_si", "Value", r => `${r.qualifier || ""}${fmt(r.value)}${r.uncertainty ? " ± " + fmt(r.uncertainty) : ""} ${r.unit === "1" ? "" : r.unit}`],
    ["statistic", "Statistic"], ["age", "Age"], ["method", "Junction method"], ["data_location", "Where"],
    ["notes", "Notes", r => h("small", {}, r.notes)]], { limit: 25, onRow: r => go(`paper/${r.citekey}`) });
}

// Sketches of every qubit with a design record. The flat device rows are joined back to their records for the drawing.
function designGallery(rows) {
  if (!rows.length) return h("p.muted", {}, "No design records yet.");
  return h("div.design-gallery", {}, rows.map(r => {
    const d = (QV.record(r.citekey)?.devices || []).find(x => x.id === r.device_id);
    if (!d) return null;
    return h("a.panel.design-thumb", { href: `#/paper/${encodeURIComponent(r.citekey)}`, title: d.qubit?.details || "" },
      deviceSketch(d, { interactive: false }), h("p.small", {}, h("b", {}, r.citekey), ` · ${r.device_id} · ${words(r.type)}`),
      h("p.small.muted", {}, [r.qubit_capacitor_geometry, r.qubit_junction_config, r.qubit_tunability].filter(Boolean).map(words).join(" · ")));
  }));
}
