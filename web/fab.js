// Q-Vault website, qubit design and fabrication: the cards on a paper page and the #/fabrication overview.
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
  // A device whose fabrication block repeats an earlier device's (apart from where it is described) says so in one line.
  const fabKey = d => d.fabrication ? JSON.stringify({ ...d.fabrication, data_location: "", source_version: "", notes: "" }) : "";
  // Leaf fields of a fabrication block, as "section field" -> value, to tell how two devices' processes differ.
  const leaves = f => Object.entries(f || {}).flatMap(([k, v]) => (v && typeof v === "object" && !Array.isArray(v)
    ? Object.entries(v).map(([k2, v2]) => [`${k} ${k2}`, JSON.stringify(v2)]) : [[k, JSON.stringify(v)]]))
    .filter(([k]) => !["data_location", "source_version", "notes"].includes(k));
  const diffFrom = (a, b) => {
    const A = Object.fromEntries(leaves(a)), B = Object.fromEntries(leaves(b));
    return [...new Set([...Object.keys(A), ...Object.keys(B)])].filter(k => A[k] !== B[k]);
  };
  const cards = devs.map((d, i) => {
    const same = d.fabrication && devs.slice(0, i).find(e => fabKey(e) === fabKey(d));
    // A device whose process differs from an earlier one in a few fields shows only those fields.
    const near = !same && d.fabrication && devs.slice(0, i).map(e => ({ e, diff: e.fabrication ? diffFrom(e.fabrication, d.fabrication) : null }))
      .filter(x => x.diff && x.diff.length <= 3).sort((a, b) => a.diff.length - b.diff.length)[0];
    const head = h("header", {}, h("h3", {}, `${d.id} · ${words(d.type)}`),
      h("p.small.muted", {}, [d.base_metal, d.substrate, d.junction_stack].filter(Boolean).join(" · ")));
    if (!d.qubit && !d.fabrication)
      return h("article.fab-card.empty", {}, head, h("p.muted", {}, "How this device was made is not recorded yet. ",
        h("a", { href: `#/edit/${encodeURIComponent(key)}` }, "Add it in the editor"), "."));
    const parts = [head];
    const isQubit = QUBIT_TYPES().includes(d.type), jMethod = d.fabrication?.junction?.method;
    if (isQubit || jMethod)
      parts.push(h("div.sketches", {}, isQubit ? h("figure", {}, deviceSketch(d), h("figcaption.small.muted", {}, "Layout sketch, not to scale")) : null,
        isQubit ? h("figure", {}, circuitSketch(d), h("figcaption.small.muted", {}, "Circuit, from the recorded type and design fields")) : null,
        jMethod ? h("figure", {}, junctionSketch(jMethod), h("figcaption.small.muted", {}, "Junction style, top view")) : null));
    if (d.qubit) parts.push(h("section", {}, h("h4", {}, "Qubit design"), fabList(d.qubit, QV.vocab.qubit_fields), whereLine(s, d.qubit, cur)));
    const f = d.fabrication;
    if (f && same) parts.push(h("section", {}, h("h4", {}, "Fabrication"), h("p", {}, `Same process as ${same.id}, see above.`)));
    else if (f && near) {
      const val = path => { const [s, k] = path.split(" "); const v = k ? f[s]?.[k] : f[s]; return v == null ? "not stated" : fabValue(v); };
      parts.push(h("section", {}, h("h4", {}, "Fabrication"),
        h("p", {}, `Same process as ${near.e.id}, except:`),
        h("dl.fab-dl", {}, near.diff.flatMap(path => [h("dt", {}, path.split(" ").map(fieldLabel).join(", ")), h("dd", {}, val(path))])),
        f.details || f.notes ? h("p.small.fab-details", {}, f.details || f.notes) : null,
        whereLine(s, f, cur)));
    }
    else if (f) {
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
function barList(counts, { href, total, unit = "", selected = [], keepScroll = false } = {}) {
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map(e => e[1]));
  if (!entries.length) return h("p.small.muted", {}, "Nothing recorded yet.");
  return h("ul.bars", {}, entries.map(([k, n]) => {
    const inner = [h("span.bar-label", { title: words(k) }, words(k)), h("span.bar-track", {}, h("span.bar-fill", { style: `width:${(100 * n / max).toFixed(1)}%` })),
      h("span.bar-n", {}, `${n}${unit}`)];
    return h("li", { title: total ? `${n} of ${total}` : "", class: selected.includes(k) ? "selected" : "" }, href ? h("a", { href: href(k), "aria-pressed": selected.includes(k) ? "true" : "false", onclick: keepScroll ? () => { QV.keepScroll = window.scrollY; } : null }, inner) : h("div", {}, inner));
  }));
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
  // Filters: each field in the address holds values joined by "|". A device matches when, for every filtered field,
  // it has any of that field's values (so values of one card combine with "or", cards with "and").
  const FILTERABLE = ["type", "fab_base_film_material", "fab_substrate_material", "fab_substrate_preparation", "fab_base_film_deposition",
    "fab_patterning_lithography", "fab_patterning_etch", "fab_junction_method", "fab_post_treatment_steps", "fab_packaging_enclosure_material",
    ...QUBIT_FACETS.map(([k]) => `qubit_${k}`)];
  const filters = {};
  FILTERABLE.forEach(f => { const v = (params.get(f) || "").split("|").filter(Boolean); if (v.length) filters[f] = v; });
  if (params.get("f") && params.get("v")) filters[params.get("f")] = params.get("v").split("|").filter(Boolean);   // older links
  const filterHref = next => { const q = new URLSearchParams(); Object.entries(next).forEach(([f, v]) => v.length && q.set(f, v.join("|"))); return `#/fabrication${[...q].length ? "?" + q : ""}`; };
  const toggleHref = (field, v) => {
    const cur = filters[field] || [];
    return filterHref({ ...filters, [field]: cur.includes(v) ? cur.filter(x => x !== v) : cur.concat(v) });
  };
  const fKey = Object.keys(filters).length ? Object.keys(filters)[0] : "";

  // Best headline T1 and Q of each device entry, to show next to its process. Q is the qubit quality factor or,
  // for resonators, the internal Q (single-photon, low or high power), labelled with which one it is.
  const Q_FAMILY = ["Q", "Qi_SP", "Qi_LP", "Qi_HP"];
  const best = {};
  QV.meas.forEach(m => {
    const fam = m.quantity === "T1" ? "T1" : Q_FAMILY.includes(m.quantity) ? "Q" : null;
    if (!fam || !["best", "max_single", "time_avg", "single", "median", "mean"].includes(m.statistic)) return;
    const k = `${m.citekey}/${m.device_id}/${fam}`;
    if (!best[k] || Number(m.value_si) > Number(best[k].value_si)) best[k] = m;
  });
  const bestM = (d, q) => best[`${d.citekey}/${d.device_id}/${q}`];
  const bestText = (d, q) => {
    const m = bestM(d, q);
    if (!m) return "";
    const v = q === "T1" ? fmtTime(m.value_si) : fmt(m.value);
    return `${m.qualifier || ""}${v}${q === "Q" && m.quantity !== "Q" ? ` (${m.quantity})` : ""}`;
  };

  const typeCount = {};
  devs.forEach(d => { (typeCount[d.type] ||= new Set()).add(d.citekey); });
  const papersByType = Object.fromEntries(Object.entries(typeCount).map(([k, v]) => [k, v.size]));

  // A panel of bars for one field. Clicking a bar lists the devices with that value in the process table.
  const facetPanel = (title, field, rows) => h("div.panel.facet", {},
    h("h3", {}, title), barList(tally(rows, r => (r[field] || "").split("; ").filter(Boolean)), { href: v => toggleHref(field, v), selected: filters[field] || [], keepScroll: true }));
  const groupPanel = (title, counts, href, note) => h("div.panel.facet", {}, h("h3", {}, title), barList(counts, { href }), h("p.small.muted", {}, note));

  const FAB_FACETS = [
    ["Device type", "type"], ["Base film material", "fab_base_film_material"],
    ["Substrate", "fab_substrate_material"], ["Substrate preparation", "fab_substrate_preparation"],
    ["Base film deposition", "fab_base_film_deposition"], ["Lithography", "fab_patterning_lithography"],
    ["Etch", "fab_patterning_etch"], ["Junction method", "fab_junction_method"],
    ["After patterning", "fab_post_treatment_steps"], ["Enclosure", "fab_packaging_enclosure_material"]];

  const shown = withFab.concat(qubits.filter(d => !d.fab_data_location && Object.keys(filters).some(f => f.startsWith("qubit_"))))
    .filter(d => Object.entries(filters).every(([f, vals]) => (d[f] || "").split("; ").some(v => vals.includes(v))));
  const facetLabel = Object.fromEntries(FAB_FACETS.map(([l, f]) => [f, l]).concat(QUBIT_FACETS.map(([k, l]) => [`qubit_${k}`, l])));
  const joinParts = (...xs) => xs.filter(x => x !== "" && x != null).join(", ");
  const processTable = table(shown.map(d => ({
    ...d,
    substrate_txt: joinParts(words(d.fab_substrate_material || ""), d.fab_substrate_orientation, d.fab_substrate_preparation && `prep: ${words(d.fab_substrate_preparation)}`),
    film_txt: joinParts(d.fab_base_film_material, d.fab_base_film_phase, d.fab_base_film_capping_layer && `capped with ${d.fab_base_film_capping_layer}`, words(d.fab_base_film_deposition || ""),
      d.fab_base_film_deposition_temp_C && (d.fab_base_film_deposition_temp_C === "room_temperature" ? "room temperature" : `${d.fab_base_film_deposition_temp_C} °C`),
      d.fab_base_film_thickness_nm && `${d.fab_base_film_thickness_nm} nm`),
    pattern_txt: joinParts(words(d.fab_patterning_lithography || ""), words(d.fab_patterning_etch || "")),
    junction_txt: joinParts(words(d.fab_junction_method || ""), d.fab_junction_ion_clean === "1" ? "ion clean" : "", d.fab_junction_uhv === "1" ? "UHV" : ""),
    post_txt: words(d.fab_post_treatment_steps || ""),
    t1: bestText(d, "T1"), q: bestText(d, "Q"), t1_stat: bestM(d, "T1")?.statistic, q_stat: bestM(d, "Q")?.statistic, q_quantity: bestM(d, "Q")?.quantity,
    t1_si: Number(bestM(d, "T1")?.value_si), q_si: Number(bestM(d, "Q")?.value_si),
  })), [
    ["citekey", "Paper", r => h("span", {}, paperLink(r.citekey), h("br"), h("small.muted", {}, sourceLabel(r.citekey)))],
    ["device_id", "Device"], ["type", "Type", r => words(r.type)],
    ["substrate_txt", "Substrate"], ["film_txt", "Base film"], ["pattern_txt", "Patterning"], ["junction_txt", "Junction"],
    ["post_txt", "After patterning"], ["t1", "Best T1", r => r.t1 ? h("span", {}, r.t1, h("br"), h("small.muted", {}, statLabel(r.t1_stat))) : "", r => r.t1_si],
    ["q", "Best Q", r => r.q ? h("span", { title: quantityMeaning(r.q_quantity) }, r.q, h("br"), h("small.muted", {}, statLabel(r.q_stat))) : "", r => r.q_si]], { limit: 50, onRow: r => go(`paper/${r.citekey}`) });

  main.append(
    h("h1", {}, "Qubits and fabrication"),
    h("p.lede", {}, "Which qubits people measure, what they make them from, and how. Every process step on this page comes from the paper's methods, with its location, in the same way as the numbers."),
    h("div.coverage.panel", {},
      h("p", {}, h("b", {}, withFab.length), ` of ${devs.length} device entries in `, h("b", {}, papersOf(withFab)), ` of ${QV.sources.length} papers have a fabrication record, and `,
        h("b", {}, withQubit.length), ` of ${qubits.length} qubit entries have a qubit design record.`),
      h("div.meter", { role: "img", "aria-label": `${withFab.length} of ${devs.length} recorded` }, h("span", { style: `width:${(100 * withFab.length / Math.max(1, devs.length)).toFixed(1)}%` })),
      h("p.small", {}, "The rest are on the ", h("a", { href: "#/tasks?task=fabrication" }, "to-do list"), ". Anyone can add one in the ",
        h("a", { href: "#/edit" }, "editor"), ", and the validator checks it against the vocabulary.")),

    h("nav.toc", { "aria-label": "On this page" }, h("b", {}, "On this page: "),
      [["process", "Every recorded process"], ["choices", "Fabrication choices"], ["junctions", "Josephson junctions"], ["measure", "What people measure"],
        ["design", "Qubit design"], ["gallery", "Design sketches"]]
        .flatMap(([id, l], i) => [i ? " · " : "", h("a", { href: "#", onclick: ev => { ev.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }); } }, l)])),

    h("h2", { id: "process" }, "Every recorded process"),
    h("p.muted", {}, "One row per device entry, with its process and its best T1 and Q side by side. Click a column to sort, or use the bars under Fabrication choices to filter."),
    fKey ? h("p.note", {}, `Showing ${shown.length} devices where `,
      Object.entries(filters).flatMap(([f, vals], i) => [i ? " and " : "", h("b", {}, facetLabel[f] || fieldLabel(f.replace(/^fab_|^qubit_/, ""))), " is ",
        vals.flatMap((v, j) => [j ? " or " : "", h("a.chip.removable", { href: toggleHref(f, v), title: "Remove this filter" }, `${words(v)} ×`)])]),
      ". ", h("a", { href: "#/fabrication" }, "Clear all")) : "",
    processTable,
    h("p.small.muted", {}, "Best T1 and best Q are the largest headline values of the same device entry, whatever their statistic. For resonators Best Q is the internal Q, labelled with its kind. In SQL, every fab_ and qubit_ column is in ",
      h("code", {}, "measurements_flat"), " and ", h("code", {}, "devices"), ". A ~ before a value means the paper gives it as approximate. For resonators and cavities T1 is the photon lifetime. ",
      h("a", { href: `#/sql?${new URLSearchParams({ q: QV.queries.t1_by_fabrication?.sql || "SELECT * FROM devices" })}` }, "Try the saved query"), "."),

    h("h2", { id: "choices" }, "Fabrication choices"),
    h("p.muted", {}, `Across the ${withFab.length} device entries with a fabrication record. Click bars to filter the process table above: bars of one card combine with "or", cards with "and". `,
      fKey ? h("a", { href: "#", onclick: e => { e.preventDefault(); document.getElementById("process")?.scrollIntoView({ behavior: "smooth" }); } }, `See the ${shown.length} matching devices`) : ""),
    h("div.facet-grid", {}, FAB_FACETS.map(([label, field]) => facetPanel(label, field, withFab))),

    h("h2", { id: "junctions" }, "Josephson junctions"),
    h("p.muted", {}, "Junction numbers from every paper, whether the junctions were measured on their own (test structures, arrays) or inside a qubit. Hover a quantity to see what it means. How each junction was made is in the device's fabrication record."),
    junctionTable(),

    h("h2", { id: "measure" }, "What people measure"),
    h("div.facet-grid", {},
      groupPanel("Device type", papersByType, v => `#/explore?type=${encodeURIComponent(v)}`,
        "Papers with at least one device of each type. Click a bar to explore its values."),
      groupPanel("Base metal of qubits", tally(qubits, d => metalGroup(d.base_metal)), v => `#/explore?metal_group=${encodeURIComponent(v)}`,
        "Qubit device entries, grouped from the base metal as written, so Nb (Ta-capped) counts as Nb."),
      groupPanel("Substrate of qubits", tally(qubits, d => substrateMaterial(d)), v => `#/explore?substrate_group=${encodeURIComponent(v)}`,
        "Qubit device entries, grouped by substrate material.")),

    h("h2", { id: "design" }, "Qubit design"),
    h("p.muted", {}, `Recorded for ${withQubit.length} of ${qubits.length} qubit entries so far. Click a bar to list those qubits in the process table.`),
    h("div.facet-grid", {}, QUBIT_FACETS.map(([k, label]) => facetPanel(label, `qubit_${k}`, withQubit))),

    h("h2", { id: "gallery" }, "Design sketches"),
    h("details", {}, h("summary", {}, "Show sketches of the qubits whose capacitor or junctions are recorded"),
      h("p.muted", {}, "Drawn from each qubit's fields, not to scale. Dashed shapes are parts the paper does not state. Click one to open the paper."),
      designGallery(withQubit.filter(r => r.qubit_capacitor_geometry || r.qubit_junction_config || r.qubit_superinductance))));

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
    ["device_id", "Device"], ["type", "Device type", r => words(r.type)], ["quantity", "Quantity", quantityCell],
    ["value_si", "Value", r => `${r.qualifier || ""}${fmt(r.value)}${r.uncertainty ? " ± " + fmt(r.uncertainty) : ""} ${r.unit === "1" ? "" : r.unit}`],
    ["statistic", "Statistic"], ["age", "Age"], ["method", "Junction method"], ["data_location", "Where"],
    ["notes", "Notes", r => noteCell(r.notes)]], { limit: 25, onRow: r => go(`paper/${r.citekey}`) });
}

// Sketches of every qubit with a design record. The flat device rows are joined back to their records for the drawing.
function designGallery(rows) {
  if (!rows.length) return h("p.muted", {}, "No design records yet.");
  return h("div.design-gallery", {}, rows.map(r => {
    const d = (QV.record(r.citekey)?.devices || []).find(x => x.id === r.device_id);
    if (!d) return null;
    return h("a.panel.design-thumb", { href: `#/paper/${encodeURIComponent(r.citekey)}`, title: d.qubit?.details || "" },
      deviceSketch(d), h("p.small", {}, h("b", {}, r.citekey), ` · ${r.device_id} · ${words(r.type)}`, r.base_metal ? ` · ${r.base_metal}` : ""),
      h("p.small.muted", {}, [r.qubit_capacitor_geometry, r.qubit_junction_config, r.qubit_tunability].filter(Boolean).map(words).join(" · ")));
  }));
}
