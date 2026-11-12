// Coherence Vault website, site search: the box in the top bar (press / to focus it) and the #/search page.
// It finds pages, papers (title, every author, citekey, DOI, arXiv ID, journal, institution), devices (type, metals,
// substrate, junction, process choices and qubit labels), named setup components and quantities. Matching and
// ranking are in search-engine.js.
"use strict";

const SEARCH_KINDS = [["Page", "Pages"], ["Paper", "Papers"], ["Device", "Devices"], ["Component", "Setup components"], ["Quantity", "Quantities"], ["Material", "Materials"]];
const SEARCH_PAGES = [
  ["explore", "Explore", "Filter every stored value by quantity, device, material and tier", "data values table filter plot"],
  ["figures", "Figures", "Every table and curve, replotted", "plots series curves tables"],
  ["parameters", "Parameters", "Frequencies, anharmonicity, EJ, EC, kappa, chi, g of each qubit", "circuit parameters sheet audit consistency design files"],
  ["sql", "SQL", "Query the whole database in your browser", "query database sqlite"],
  ["download", "Download", "Tables as CSV, the SQLite database, records and BibTeX", "export csv bibtex"],
  ["compare", "Compare", "Pinned devices side by side, overlays across papers", "tray pin overlay side by side"],
  ["analyze", "Analyze", "Within-paper effects, groups by fabrication choice, setups and components", "effects confounded matched distributions"],
  ["analyze?tab=groups", "Analyze: by fabrication choice", "A quantity across papers, grouped by material or process", "groups metal substrate deposition etch"],
  ["analyze?tab=setups", "Analyze: setups and components", "Parts by stage, component catalogue, attenuation budgets", "wiring attenuation catalogue amplifier hemt twpa jpa"],
  ["benchmark", "Benchmark", "Where your device or paper stands, by material and by year", "benchmark rank percentile where do I stand compare my device my qubit my paper preprint arxiv upload submit duplicate T1 trend by year Schoelkopf law"],
  ["fabrication", "Fabrication", "Qubit designs, materials and every recorded process step", "process materials substrate film junction"],
  ["fablab", "Fab Lab", "How chips and Josephson junctions are made, from resistance to EJ", "junction dolan manhattan shadow evaporation resistance ambegaokar baratoff"],
  ["setups", "Setups", "Cryostat wiring of every paper, drawn the same way", "fridge wiring cryostat attenuation"],
  ["levels", "Levels", "Transmon and fluxonium energy levels from EJ, EC and EL", "scqubits spectrum anharmonicity charge dispersion"],
  ["physics", "Physics of the data", "Loss tangent, dephasing, Purcell, TLS saturation, fluctuations and progress, with predict-first questions", "physics lifetime relaxation decoherence what limits T1 coherence loss tangent quality factor T2 2T1 dephasing Tphi purcell readout TLS two-level systems photon number fluctuations doubling pattern correlation"],
  ["timeline", "Timeline of coherence records", "Which papers set each T1, T2, resonator Qi and cavity record, and what they changed", "timeline history milestones record progress over time best T1 ever first millisecond transmon fluxonium cavity resonator Qi"],
  ["quiz", "Test yourself", "Questions built from stored values: Q from T1, pure dephasing, loss tangent, within-paper effects", "quiz test yourself questions practice exercise homework class students check understanding"],
  ["about", "About Coherence Vault", "Why it exists, license, how to cite, NSF support", "about license cite citation nsf funding open source mit cc by"],
  ["feedback", "Feedback", "Send comments, ideas or private feedback", "feedback contact email comment idea help"],
  ["privacy", "Privacy", "What the anonymous usage counts contain, and how to opt out", "privacy usage counts tracking opt out cookies data collection"],
  ["report", "Report a wrong number", "Tell the curators a stored value looks wrong", "report error wrong number correction mistake"],
  ["simulate", "Simulate", "Synthetic T1, Ramsey, echo and resonator data, with fits", "synthetic fit decay ramsey"],
  ["edit", "Add data", "Write a record and check it with the validator", "editor record contribute"],
  ["suggest", "Suggest a paper", "Propose a paper by DOI or arXiv ID", "doi arxiv propose"],
  ["tasks", "To-do", "Papers to read, numbers to confirm, figures to digitize", "queue curation intake"],
  ["tools", "Tools", "Command-line and notebook tools", "scripts notebooks labs"],
  ["help", "Help", "How Coherence Vault works, the vocabulary and the units", "vocabulary units schema how"],
];

let searchIndex = null;
function buildSearchIndex() {
  if (searchIndex) return searchIndex;
  const idx = [];
  SEARCH_PAGES.forEach(([route, title, sub, words]) => idx.push({ kind: "Page", title, sub, href: `#/${route}`, boost: 2,
    fields: [{ text: title, w: 4 }, { text: sub, w: 1 }, { text: words, w: 1 }] }));
  const bibOf = Object.fromEntries(QV.bib.map(e => [e.key, e.fields]));
  QV.sources.forEach(s => {
    const f = bibOf[s.citekey] || {};
    const title = plainBib(f.title) || s.title || s.citekey;
    idx.push({ kind: "Paper", title, sub: `${sourceLabel(s.citekey)} · ${plainBib(f.journal || s.journal)}`, href: `#/paper/${encodeURIComponent(s.citekey)}`, boost: 1,
      fields: [{ text: title, w: 3 }, { text: plainBib(f.author || s.first_author), w: 2 }, { text: `${s.citekey} ${sourceLabel(s.citekey)}`, w: 3 },
        { text: `${s.doi} ${s.arxiv}`, w: 2 }, { text: `${plainBib(f.journal || s.journal)} ${s.year}`, w: 1 }, { text: `${s.institution} ${s.key_variable}`, w: 1 }] });
  });
  QV.devices.forEach(d => {
    const labels = QV.params.filter(r => r.citekey === d.citekey && r.device_id === d.device_id && r.label).map(r => r.label).join(" ");
    const proc = ["fab_base_film_deposition", "fab_patterning_etch", "fab_patterning_lithography", "fab_junction_lithography", "fab_junction_deposition",
      "fab_substrate_preparation", "fab_post_treatment_steps", "fab_packaging_enclosure_material", "qubit_capacitor_geometry", "qubit_junction_config", "qubit_tunability",
      "qubit_readout", "fab_base_film_material", "fab_substrate_material"].map(k => words(d[k] || "")).join(" ");
    idx.push({ kind: "Device", title: `${sourceLabel(d.citekey)} · ${d.device_id}`, href: `#/paper/${encodeURIComponent(d.citekey)}`,
      sub: [words(d.type), d.base_metal, d.substrate && "on " + niceMaterial(d.substrate), d.junction_stack].filter(Boolean).join(" · "),
      pin: [d.citekey, d.device_id],
      fields: [{ text: `${sourceLabel(d.citekey)} ${d.device_id} ${d.citekey}`, w: 2 }, { text: `${words(d.type)} ${d.base_metal} ${d.substrate} ${d.architecture}`, w: 3 },
        { text: `${d.junction_stack} ${d.junction_method} ${proc}`, w: 2 }, { text: labels, w: 2 }, { text: d.device_notes, w: 0.5 }] });
  });
  const models = {};
  QV.sources.forEach(s => ((QV.record(s.citekey) || {}).setups || []).forEach(w => (w.lines || []).forEach(ln => (ln.parts || []).filter(p => p.model).forEach(p => {
    const m = (models[p.model.trim()] ||= { parts: new Set(), papers: new Set() });
    m.parts.add(PART_NAME[p.part] || words(p.part)); m.papers.add(s.citekey);
  }))));
  Object.entries(models).forEach(([model, m]) => idx.push({ kind: "Component", title: model, href: `#/analyze?tab=setups&find=${encodeURIComponent(model)}`,
    sub: `${[...m.parts].join(", ")} · ${m.papers.size} paper${m.papers.size === 1 ? "" : "s"}`,
    fields: [{ text: model, w: 3 }, { text: [...m.parts].join(" "), w: 2 }] }));
  const counts = {};
  QV.meas.forEach(r => { counts[r.quantity] = (counts[r.quantity] || 0) + 1; });
  Object.entries(QV.vocab.quantities || {}).forEach(([q, v]) => idx.push({ kind: "Quantity", title: q, sub: `${v.meaning || ""}${counts[q] ? ` · ${counts[q]} values` : ""}`,
    href: `#/explore?quantity=${encodeURIComponent(q)}`, boost: counts[q] ? 1 : 0, fields: [{ text: q.replace(/_/g, " "), w: 4 }, { text: q, w: 4 }, { text: v.meaning || "", w: 1 }] }));
  const metals = {};
  QV.devices.forEach(d => { const g = metalGroup(d.base_metal); if (g !== "not stated") metals[g] = (metals[g] || 0) + 1; });
  Object.entries(metals).forEach(([g, n]) => idx.push({ kind: "Material", title: `${g} as base metal`, sub: `${n} device${n === 1 ? "" : "s"} · coherence grouped by base metal`,
    href: `#/analyze?tab=groups&by=metal`, fields: [{ text: g, w: 4 }, { text: "base metal film material", w: 1 }] }));
  searchIndex = idx;
  return idx;
}

// Results grouped by kind, each group in rank order.
function groupedResults(q, perKind = Infinity) {
  const all = QVSearch.search(buildSearchIndex(), q);
  return { all, groups: SEARCH_KINDS.map(([k, label]) => [label, all.filter(e => e.kind === k).slice(0, perKind)]).filter(([, es]) => es.length) };
}

// ------------------------------------------------------------------ the box in the top bar

(function searchBox() {
  const input = document.getElementById("search-input");
  const panel = document.getElementById("search-results");
  if (!input || !panel) return;
  let active = -1, items = [];
  const close = () => { panel.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; };
  const open = () => { panel.hidden = false; input.setAttribute("aria-expanded", "true"); };
  const highlight = i => {
    items.forEach((a, j) => a.setAttribute("aria-selected", j === i ? "true" : "false"));
    active = i;
    if (items[i]) { items[i].scrollIntoView({ block: "nearest" }); input.setAttribute("aria-activedescendant", items[i].id); }
  };
  const draw = () => {
    const q = input.value.trim();
    if (!q) { close(); return; }
    const { all, groups } = groupedResults(q, 4);
    items = [];
    panel.replaceChildren(...(groups.length ? groups.map(([label, es]) => h("div.sr-group", {}, h("div.sr-kind", {}, label), es.map(e => {
      const a = h("a.sr-item", { href: e.href, role: "option", id: `sr-${items.length}`, onclick: () => { close(); input.blur(); } },
        h("span.sr-title", {}, e.title), e.sub ? h("span.sr-sub", {}, e.sub) : null);
      items.push(a);
      return a;
    }))) : [h("p.sr-empty", {}, `Nothing matches “${q}”. Try fewer words, an author, a material or a part number.`)]),
    all.length ? (() => { const a = h("a.sr-all", { href: `#/search?q=${encodeURIComponent(q)}`, role: "option", id: `sr-${items.length}`, onclick: close }, `See all ${all.length} results →`); items.push(a); return a; })() : "");
    open();
    highlight(items.length ? 0 : -1);
  };
  let t;
  input.addEventListener("input", () => { clearTimeout(t); t = setTimeout(draw, 80); });
  input.addEventListener("focus", () => { if (input.value.trim()) draw(); });
  input.addEventListener("keydown", e => {
    if (e.key === "ArrowDown" && items.length) { e.preventDefault(); highlight((active + 1) % items.length); }
    else if (e.key === "ArrowUp" && items.length) { e.preventDefault(); highlight((active - 1 + items.length) % items.length); }
    else if (e.key === "Enter") { e.preventDefault(); const a = items[active]; if (a) { location.hash = a.getAttribute("href"); close(); input.blur(); } else if (input.value.trim()) go("search", { q: input.value.trim() }); }
    else if (e.key === "Escape") { if (!panel.hidden) close(); else { input.value = ""; input.blur(); } e.stopPropagation(); }
  });
  document.addEventListener("click", e => { if (!e.target.closest(".search")) close(); });
  // "/" or Ctrl/Cmd+K focuses the box from anywhere except a text field.
  document.addEventListener("keydown", e => {
    const typing = e.target.closest("input, textarea, select, [contenteditable]");
    if ((e.key === "/" && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) { e.preventDefault(); input.focus(); input.select(); }
  });
})();

// ------------------------------------------------------------------ the results page

route("search", (main, _args, params) => {
  const q = params.get("q") || "";
  const box = h("input.search-page-input", { type: "search", value: q, placeholder: "Search papers, devices, parts, quantities", "aria-label": "Search Coherence Vault",
    onkeydown: e => { if (e.key === "Enter") go("search", { q: e.target.value.trim() }); } });
  const out = h("div");
  main.append(h("h1", {}, "Search"), box, out);
  if (!q) { out.append(h("p.muted", {}, "Type an author, a title word, a material (Ta, TiN, sapphire), a process (piranha, Dolan), a part number (LNF, XMA) or a quantity (T1, tan_delta). Press / anywhere to search.")); return; }
  const { all, groups } = groupedResults(q);
  out.append(h("p.muted", {}, `${all.length} result${all.length === 1 ? "" : "s"} for “${q}”.`),
    ...groups.map(([label, es]) => h("section.sr-section", {}, h("h2", {}, `${label} (${es.length})`),
      h("ul.sr-list", {}, es.map(e => h("li", {}, h("a", { href: e.href }, h("b", {}, e.title)), e.sub ? h("span.muted", {}, ` · ${e.sub}`) : null,
        e.pin ? [" ", pinButton(e.pin[0], e.pin[1])] : null))))));
  setTimeout(() => box.focus(), 0);
});
