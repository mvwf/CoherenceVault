// Q-Vault website, the pages. Each route(name, fn) draws one page into <main>.
"use strict";

const TIER_TEXT = { A: "raw data refit", B: "full text", C: "digitized figure", D: "abstract only" };
const tierBadge = t => h(`span.badge.tier-${esc(t || "x")}`, { title: TIER_TEXT[t] || "" }, `Tier ${t || "?"}`);
// Long notes are cut to three lines in tables. The full text is in the tooltip and on the paper page.
const noteCell = text => h("small.clamp", { title: text || "" }, text || "");
const paperLink = key => h("a", { href: `#/paper/${encodeURIComponent(key)}` }, key);

function sourceLabel(key) {
  const s = QV.sourceMap[key];
  return s ? `${s.first_author.replace(/^and /, "")} ${s.year}` : key;
}

// A sortable table. cols are [key, label, render?]. Rows beyond `limit` sit behind a "show all" button.
function table(rows, cols, { limit = 200, onRow } = {}) {
  let sortKey = null, dir = 1, shownN = limit;
  const wrap = h("div.table-wrap");
  const draw = () => {
    let rs = rows.slice();
    if (sortKey) {
      // A column can give its own sort value as a fourth entry (a number, for cells shown as formatted text).
      // Empty cells always go last, whichever the direction.
      const col = cols.find(c => c[0] === sortKey), val = r => (col && col[3] ? col[3](r) : r[sortKey]);
      const empty = v => v == null || v === "" || (typeof v === "number" && !Number.isFinite(v));
      rs.sort((a, b) => {
        const x = val(a), y = val(b);
        if (empty(x) || empty(y)) return empty(x) - empty(y);
        const nx = Number(x), ny = Number(y);
        return dir * (Number.isFinite(nx) && Number.isFinite(ny) ? nx - ny : String(x).localeCompare(String(y)));
      });
    }
    const shown = rs.slice(0, shownN);
    const thead = h("tr", {}, cols.map(([k, label]) =>
      h("th", { scope: "col" }, h("button.sort", {
        onclick: () => { dir = sortKey === k ? -dir : 1; sortKey = k; draw(); },
        "aria-sort": sortKey === k ? (dir > 0 ? "ascending" : "descending") : "none",
      }, label, sortKey === k ? (dir > 0 ? " ▲" : " ▼") : ""))));
    const body = shown.map(r => h("tr", onRow ? { class: "clickable", onclick: e => { if (e.target.tagName !== "A") onRow(r); } } : {},
      cols.map(([k, label, fn]) => h("td", { "data-label": label }, fn ? fn(r) : r[k]))));
    wrap.replaceChildren(h("table.rowcards", {}, h("thead", {}, thead), h("tbody", {}, body)));
    if (rs.length > shown.length)
      wrap.append(h("div.more", {}, h("span.muted", {}, `Showing ${shown.length} of ${rs.length}`),
        h("button.secondary", { onclick: () => { shownN += limit; draw(); } }, `Show ${Math.min(limit, rs.length - shown.length)} more`),
        h("button.link", { onclick: () => { shownN = rs.length; draw(); } }, "Show all")));
  };
  draw();
  return wrap;
}

// ------------------------------------------------------------------ Home

route("home", main => {
  const n = QV.sources.length, nm = QV.meas.length, np = QV.points.filter(p => p.status === "current").length;
  const verified = QV.sources.filter(s => s.human_verified === "True").length;
  main.append(
    h("section.hero", {},
      h("div.hero-text", {},
        h("p.eyebrow", {}, "MARQUIS Quantum Leap Challenge Institute"),
        h("h1", {}, "Coherence data for superconducting qubits, with the source of every number"),
        h("p.lede", {}, "Q-Vault collects T1, T2, quality factors and loss tangents from the literature. Each value records how the device was made, how it was measured, and the exact table or figure it came from."),
        h("p.trust-line.small", {}, "Values are read from open versions of the papers with the help of an AI assistant and reviewed before they are merged. ",
          h("b", {}, `${verified} of ${n} papers are verified by a person so far`), ", so treat values as leads. ", h("a", { href: "#/help?topic=rules" }, "How Q-Vault works")),
        h("form.search", { onsubmit: e => { e.preventDefault(); go("explore", { text: e.target.q.value }); } },
          h("label.visually-hidden", { for: "home-q" }, "Search"),
          h("input", { id: "home-q", name: "q", type: "search", placeholder: "Search, for example tantalum or sapphire" }),
          h("button", { type: "submit" }, "Search")),
        h("div.stats", {},
          statTile(n, "papers"), statTile(nm, "headline values"), statTile(np, "table and curve points"), statTile(QV.tasks.length, "open curation tasks"))),
      h("div.hero-chart.panel", {}, h("div.panel-head", {}, h("h2", {}, "Best qubit T1 in each paper"), h("a", { href: "#/explore?quantity=T1" }, "Explore all T1")), bestT1Chart(),
        h("p.small.muted", {}, "The largest T1 of any qubit in each paper, whatever its statistic (single trace, best, mean), so it shows the reach of each paper rather than typical values. Click a point to open the paper."))),
    h("section.cards", {},
      card("explore", "Explore the data", "Filter every value by quantity, device, material and tier, plot it, and download what you see.", "#/explore"),
      card("figure", "See the figures", "Every table and curve Q-Vault holds, replotted, with a link to where it appears in the paper.", "#/figures"),
      card("chip", "Qubits and fabrication", "Which qubits people measure, what they are made of, and every recorded process step from substrate to package.", "#/fabrication"),
      card("fridge", "Measurement setups", "Every recorded cryostat wiring drawn the same way: attenuation, filters, isolators and amplifiers per line.", "#/setups"),
      card("wave", "Simulate an experiment", "Turn a stored T1, T2 or Q into a synthetic decay, Ramsey trace or resonator sweep, and fit it.", "#/simulate"),
      card("sql", "Ask in SQL", "Run the saved queries or your own SQL against the whole database, right in the browser.", "#/sql"),
      card("plus", "Add or correct numbers", "Write a record in the editor, check it with the same validator the command line uses, and send it for review.", "#/edit"),
      card("bulb", "Suggest a paper", "Paste a DOI or arXiv ID. The site checks whether Q-Vault has it already and files the suggestion.", "#/suggest"),
      card("list", "Curation to-do list", "Papers waiting to be read, numbers to confirm against the published version, figures to digitize.", "#/tasks"),
      card("download", "Download", "Tables as CSV, the SQLite database, the bibliography and every record.", "#/download")),
    h("section.trust", {},
      h("div", {}, h("h2", {}, "Can I trust a number?"),
        h("p", {}, "Each value carries four labels. Together they say how far to rely on it."),
        h("p", {}, h("strong", {}, "Use tier D and unverified values as leads, not as inputs to quantitative fits."))),
      h("dl.trust-grid", {},
        h("div", {}, h("dt", {}, "Tier"), h("dd", {}, "A raw data, B full text, C digitized figure, D abstract only")),
        h("div", {}, h("dt", {}, "Version"), h("dd", {}, "The published version or the exact arXiv version it was read from")),
        h("div", {}, h("dt", {}, "Location"), h("dd", {}, "The table, figure or section in that version")),
        h("div", {}, h("dt", {}, "Verified"), h("dd", {}, `Whether a person has checked it. Today ${verified} of ${n} papers are.`)))));
});

function statTile(v, label) { return h("div", {}, h("b", {}, v), h("span", {}, label)); }

// The home page chart: for each paper, its largest current T1, coloured by base metal.
function bestT1Chart() {
  const best = {};
  QV.meas.filter(r => r.quantity === "T1" && r.year && !/resonator|cavity/.test(r.type || "")).forEach(r => {
    if (!best[r.citekey] || Number(r.value_si) > Number(best[r.citekey].value_si)) best[r.citekey] = r;
  });
  return scatter(Object.values(best).map(r => ({
    x: Number(r.year), y: Number(r.value_si) * 1e6, group: metalGroup(r.base_metal), hollow: r.tier === "D",
    tip: `<b>${esc(sourceLabel(r.citekey))}</b><br>T1 = ${esc(r.qualifier)}${esc(fmt(r.value))} ${esc(r.unit)} (${esc(r.statistic)})<br>${esc(r.type)}, ${esc(r.base_metal)} on ${esc(r.substrate)}`,
    onclick: () => go(`paper/${r.citekey}`),
  })), { xlabel: "year", ylabel: "T1 (µs)", height: 300, colors: METAL_COLORS });
}

const ICONS = {
  explore: "M3 3v18h18M7 15l4-4 3 3 6-6",
  figure: "M4 4h16v16H4zM4 15l5-5 4 4 3-3 4 4",
  wave: "M2 12c2.5 0 2.5-7 5-7s2.5 14 5 14 2.5-10 5-10 2.5 3 5 3",
  sql: "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zm0 0v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
  plus: "M12 5v14M5 12h14",
  bulb: "M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.6.6 1 1.4 1 2.5h6c0-1.1.4-1.9 1-2.5A6 6 0 0 0 12 3z",
  list: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
  download: "M12 4v12m0 0-5-5m5 5 5-5M4 20h16",
  chip: "M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4",
  fridge: "M4 4h16M6 9h12M8 14h8M9 19h6M12 2v20",
};
function icon(name) {
  const s = svgEl("svg", { viewBox: "0 0 24 24", class: "icon", "aria-hidden": "true" });
  s.append(svgEl("path", { d: ICONS[name] }));
  return s;
}

function card(ic, title, text, href) {
  return h("a.card", { href }, h("span.card-icon", {}, icon(ic)), h("h3", {}, title), h("p", {}, text));
}

// ------------------------------------------------------------------ Explore

const FACETS = [["quantity", "Quantity"], ["type", "Device type"], ["metal_group", "Base metal"], ["substrate_group", "Substrate"],
  ["statistic", "Statistic"], ["tier", "Tier"]];

// What a statistic or quantity code means, from the vocabulary, for tooltips and the glossary.
const statMeaning = s => (QV.vocab.statistics || {})[s] || "";
const quantityMeaning = q => (QV.vocab.quantities || {})[q]?.meaning || "";
const statCell = r => h("span.term", { title: statMeaning(r.statistic) }, r.statistic);
const quantityCell = r => h("span.term", { title: quantityMeaning(r.quantity) }, r.quantity);

// Search words: every word must match somewhere in the row. Element names also match their symbols.
const SEARCH_SYNONYMS = { tantalum: "ta", niobium: "nb", aluminum: "al", aluminium: "al", silicon: "si", titanium: "ti",
  nitride: "tin", sapphire: "sapphire", fluxonium: "fluxonium", resonator: "resonator" };
function rowMatches(r, text) {
  const hay = Object.values(r).join(" ").toLowerCase();
  return text.toLowerCase().split(/\s+/).filter(Boolean).every(w => {
    const alts = [w, SEARCH_SYNONYMS[w]].filter(Boolean);
    return alts.some(a => (a.length <= 3 ? new RegExp(`(^|[^a-z])${a}([^a-z]|$)`).test(hay) : hay.includes(a)));
  });
}
// The grouped fields the filters use, added to every measurement row once.
function withGroups(rows) {
  rows.forEach(r => { if (r.metal_group === undefined) { r.metal_group = metalGroup(r.base_metal); r.substrate_group = substrateMaterial(r); } });
  return rows;
}

const X_AXES = { year: "year", metal_group: "base metal", substrate_group: "substrate", type: "device type" };

route("explore", (main, _args, params) => {
  const state = Object.fromEntries(FACETS.map(([k]) => [k, params.get(k) || ""]));
  state.text = params.get("text") || "";
  state.all = params.get("all") === "1";
  state.color = params.get("color") || "metal_group";
  state.x = X_AXES[params.get("x")] ? params.get("x") : "year";
  const panel = h("form.filters", { onsubmit: e => e.preventDefault() });
  const out = h("div");
  main.append(h("h1", {}, "Explore"), h("p.muted", {}, "One row is one number, with its device, its paper and where in the paper it appears. Hover a statistic or quantity to see what it means, or read the ",
    h("a", { href: "#/help" }, "glossary"), ". Filters are kept in the address, so you can share a view as a link."), panel, out);

  const rowsFor = skip => withGroups(state.all ? QV.measAll : QV.meas).filter(r =>
    FACETS.every(([k]) => k === skip || !state[k] || r[k] === state[k]) && (!state.text || rowMatches(r, state.text)));

  const saveParams = () => setParams({ ...Object.fromEntries(FACETS.map(([k]) => [k, state[k]])), text: state.text, all: state.all ? "1" : "",
    color: state.color === "metal_group" ? "" : state.color, x: state.x === "year" ? "" : state.x });

  const draw = () => {
    saveParams();
    panel.replaceChildren(
      h("label", {}, "Search", h("input", { type: "search", value: state.text, placeholder: "for example tantalum sapphire", oninput: e => { state.text = e.target.value; drawResults(); } })),
      ...FACETS.map(([k, label]) => {
        const counts = {};
        rowsFor(k).forEach(r => { if (r[k]) counts[r[k]] = (counts[r[k]] || 0) + 1; });
        return h("label", {}, label, h("select", { onchange: e => { state[k] = e.target.value; draw(); } },
          h("option", { value: "" }, "any"),
          Object.keys(counts).sort((a, b) => counts[b] - counts[a]).map(v => h("option", { value: v, selected: v === state[k], title: k === "statistic" ? statMeaning(v) : k === "quantity" ? quantityMeaning(v) : "" }, `${v} (${counts[v]})`))));
      }),
      h("label.check", {}, h("input", { type: "checkbox", checked: state.all, onchange: e => { state.all = e.target.checked; draw(); } }), "include superseded values"),
      h("button.link", { type: "button", onclick: () => { FACETS.forEach(([k]) => { state[k] = ""; }); state.text = ""; draw(); } }, "Clear filters"));
    drawResults();
  };

  const drawResults = () => {
    saveParams();
    const rows = rowsFor(null);
    const quantities = new Set(rows.map(r => r.quantity));
    const plot = h("div");
    if (quantities.size === 1) {
      const q = [...quantities][0];
      const isTime = rows.some(r => ["ns", "us", "ms", "s"].includes(r.unit));
      // Categories on x get a slight spread so that points of one category do not sit on top of each other.
      const cats = state.x === "year" ? null : [...new Set(rows.map(r => r[state.x] || "not stated"))].sort();
      const xOf = (r, i) => (cats ? cats.indexOf(r[state.x] || "not stated") + ((i * 0.618) % 1 - 0.5) * 0.5 : Number(r.year));
      const stats = {};
      rows.forEach(r => { stats[r.statistic] = (stats[r.statistic] || 0) + 1; });
      const chart = h("div");
      chart.append(scatter(rows.map((r, i) => ({
        x: xOf(r, i), y: Number(r.value_si) * (isTime ? 1e6 : 1), group: r[state.color] || "not stated", hollow: r.tier === "D",
        tip: `<b>${esc(sourceLabel(r.citekey))}</b> ${esc(r.device_id)}<br>${esc(r.quantity)} = ${esc(r.qualifier)}${esc(fmt(r.value))} ${esc(r.unit === "1" ? "" : r.unit)} (${esc(r.statistic)})<br>${esc(r.base_metal)} on ${esc(r.substrate)}<br>Tier ${esc(r.tier)}, ${esc(r.data_location)}`,
        onclick: () => go(`paper/${r.citekey}`),
      })), { xlabel: X_AXES[state.x], ylabel: isTime ? `${q} (µs)` : q, logy: true, colors: state.color === "metal_group" ? METAL_COLORS : null,
        xticks: cats ? cats.map((c, i) => [i, c]) : null }));
      plot.append(
        h("div.row", {}, h("h2", {}, `${q} by ${X_AXES[state.x]}`),
          h("div.actions", {},
            h("label.inline", {}, "Along x ", h("select", { onchange: e => { state.x = e.target.value; drawResults(); } },
              Object.entries(X_AXES).map(([k, l]) => h("option", { value: k, selected: k === state.x }, l)))),
            h("label.inline", {}, "Colour by ", h("select", { onchange: e => { state.color = e.target.value; drawResults(); } },
              [["metal_group", "base metal"], ["substrate_group", "substrate"], ["type", "device type"], ["statistic", "statistic"], ["tier", "tier"]]
                .map(([c, l]) => h("option", { value: c, selected: c === state.color }, l)))),
            h("button.secondary", { type: "button", onclick: () => downloadSVG(chart, `qvault_${q}_by_${state.x}.svg`) }, "Download plot (SVG)"))),
        Object.keys(stats).length > 1 && !state.statistic
          ? h("p.note.small", {}, h("b", {}, "This plot mixes kinds of value: "), Object.entries(stats).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} (${n})`).join(", "),
            ". A best value and a median are not comparable. Pick one in the Statistic filter to compare like with like.")
          : "",
        chart);
    } else {
      plot.append(h("p.muted", {}, "Choose one quantity in the filters to plot it."));
    }
    const nPapers = new Set(rows.map(r => r.citekey)).size;
    out.replaceChildren(
      h("div.row", {}, h("p", {}, h("b", {}, rows.length), " values from ", h("b", {}, nPapers), " papers"),
        h("div.actions", {},
          h("button", { onclick: () => download("qvault_measurements_filtered.csv", toCSV(rows)) }, "Download these rows (CSV)"),
          h("a.small", { href: "#/help?topic=columns" }, "What the columns mean"),
          h("button.secondary", { onclick: () => go("sql", { q: exploreSQL(state) }) }, "Open as SQL"))),
      !rows.length && state.text ? h("p.note", {}, `Nothing matches "${state.text}". Every word has to match. Try fewer words, or the filters above (Base metal, Substrate).`) : "",
      plot,
      table(rows, [
        ["citekey", "Paper", r => h("span", {}, paperLink(r.citekey), h("br"), h("small.muted", {}, sourceLabel(r.citekey)))],
        ["device_id", "Device"],
        ["quantity", "Quantity", quantityCell],
        ["value_si", "Value", r => `${r.qualifier || ""}${fmt(r.value)} ${r.unit === "1" ? "" : r.unit}`],
        ["statistic", "Statistic", statCell],
        ["type", "Type"],
        ["base_metal", "Metal"],
        ["substrate", "Substrate"],
        ["tier", "Tier", r => tierBadge(r.tier)],
        ["data_location", "Where in the paper"],
        ["source_version", "Version"],
      ].concat(state.all ? [["status", "Status"]] : []), { limit: 50, onRow: r => go(`paper/${r.citekey}`) }));
  };
  draw();
});

function exploreSQL(state) {
  const where = [state.all ? null : "status = 'current'"];
  const sqlCol = { metal_group: "base_metal", substrate_group: "fab_substrate_material" };
  FACETS.forEach(([k]) => {
    if (!state[k]) return;
    const v = state[k].replace(/'/g, "''");
    if (k === "metal_group") where.push(`base_metal LIKE '${v}%'`);
    else if (k === "substrate_group") where.push(`(fab_substrate_material = '${({ silicon: "si", GaAs: "gaas", SiC: "sic" })[v] || v}' OR substrate LIKE '%${v === "silicon" ? "Si" : v}%')`);
    else where.push(`${k} = '${v}'`);
  });
  return `SELECT citekey, device_id, quantity, value, unit, statistic, type, base_metal, substrate, tier, data_location, source_version\nFROM measurements_flat\n${where.filter(Boolean).length ? "WHERE " + where.filter(Boolean).join("\n  AND ") + "\n" : ""}ORDER BY value_si DESC`;
}

// ------------------------------------------------------------------ Paper

route("paper", (main, [key]) => {
  const s = QV.sourceMap[key];
  const bib = QV.bib.find(e => e.key === key);
  const rec = QV.record(key);
  if (!s || !rec) { main.append(h("h1", {}, "Paper not found"), h("p", {}, `No record named ${key}. `, h("a", { href: "#/explore" }, "Back to Explore"))); return; }
  const f = bib?.fields || {};
  const links = [];
  if (s.doi) links.push(h("a", { href: `https://doi.org/${s.doi}`, target: "_blank", rel: "noopener" }, `doi:${s.doi}`));
  if (s.arxiv) links.push(h("a", { href: `https://arxiv.org/abs/${s.arxiv}`, target: "_blank", rel: "noopener" }, `arXiv:${s.arxiv}`));
  links.push(h("a", { href: ghURL(`blob/main/data/sources/${key}.yaml`), target: "_blank", rel: "noopener" }, "record on GitHub"));
  const meas = QV.measAll.filter(r => r.citekey === key);
  const cur = rec.curation || {};
  main.append(
    h("p.crumbs", {}, h("a", { href: "#/explore" }, "Explore"), " / ", key),
    h("h1", {}, plainBib(f.title) || s.title),
    h("p", {}, shortAuthors(plainBib(f.author) || s.first_author), h("br"), h("i", {}, plainBib(f.journal || s.journal)), s.year ? ` (${s.year})` : ""),
    h("p.links", {}, links.flatMap((a, i) => (i ? [" · ", a] : [a]))),
    h("dl.facts", {},
      fact("Tier", h("span", {}, tierBadge(s.tier), " ", TIER_TEXT[s.tier] || "")),
      fact("Read from", cur.source_version || s.qv_extracted_from),
      fact("Checked against the published version", s.qv_vor_checked === "yes" ? "yes" : "not yet"),
      fact("Verified by a person", s.human_verified === "True" ? "yes" : "not yet"),
      fact("Institution", s.institution),
      fact("What varies", s.key_variable),
      fact("Curated by", `${cur.curated_by || ""} ${cur.curated_date ? "on " + cur.curated_date : ""}`)),
    h("div.actions", {},
      h("a.button", { href: `#/edit/${encodeURIComponent(key)}` }, "Edit this record"),
      h("a.button.secondary", { href: `#/report?source=${encodeURIComponent(key)}` }, "Report a wrong number"),
      h("button.secondary", { onclick: async () => toast((await copyText(bib?.text || "")) ? "BibTeX copied" : "Copy failed, the entry is at the bottom of the page") }, "Copy BibTeX")),
    h("nav.toc", { "aria-label": "On this page" }, h("b", {}, "On this page: "),
      [["devices", "Devices"], ["values", "Values"], (rec.series || []).length ? ["figures", "Figures and tables"] : null,
        ["design", "Design and fabrication"], ["setup", "Measurement setup"], (rec.pending_figures || []).length ? ["pending", "Still to digitize"] : null]
        .filter(Boolean).flatMap(([id, l], i) => [i ? " · " : "", h("a", { href: "#", onclick: e => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }); } }, l)])),
    h("h2", { id: "devices" }, "Devices"),
    table((rec.devices || []).map(d => ({ ...d, freq: d.freq_GHz_min != null ? `${d.freq_GHz_min}${d.freq_GHz_max !== d.freq_GHz_min ? "–" + d.freq_GHz_max : ""}` : "" })), [
      ["id", "ID"], ["type", "Type"], ["base_metal", "Base metal"], ["substrate", "Substrate"], ["junction_stack", "Junction"],
      ["freq", "Frequency (GHz)"], ["n_devices", "Devices"], ["notes", "Notes", d => noteCell(d.notes)]]),
    h("h2", { id: "values" }, "Headline values"),
    meas.length ? table(meas, [
      ["device_id", "Device"], ["quantity", "Quantity", quantityCell],
      ["value_si", "Value", r => `${r.qualifier || ""}${fmt(r.value)}${r.uncertainty ? " ± " + fmt(r.uncertainty) : ""} ${r.unit === "1" ? "" : r.unit}`],
      ["statistic", "Statistic", statCell], ["data_location", "Where"], ["source_version", "Version"], ["status", "Status"],
      ["notes", "Notes", r => noteCell(r.notes)],
      ["", "", r => h("span.row-actions", {},
        simLink(r) ? h("a.chip", { href: simLink(r), title: "Make a synthetic trace from this value and fit it" }, "Simulate") : "",
        h("a.chip", { href: `#/report?${new URLSearchParams({ source: key, value: `${r.device_id} ${r.quantity} stored as ${r.qualifier || ""}${r.value} ${r.unit === "1" ? "" : r.unit} (${r.statistic}, ${r.data_location}): `, location: r.data_location || "" })}`, title: "Report a problem with this value" }, "Report"))]]) : h("p.muted", {}, "No numbers extracted yet."));
  const ds = designSection(key, rec, s), ss = setupSection(key, rec, s);
  if (ds[0]) ds[0].id = "design";
  if (ss[0]) ss[0].id = "setup";

  const series = rec.series || [];
  if (series.length) {
    main.append(h("div.section-head", { id: "figures" }, h("h2", {}, "Figures and tables"),
      h("p.muted", {}, "Replotted from the numbers Q-Vault holds, not copied from the paper. Each card says where the numbers are, so you can compare with the original.")));
    main.append(h("div.fig-grid", {}, series.map(sr => figureCard(key, sr))));
  }
  main.append(...ds, ...ss);
  if ((rec.pending_figures || []).length)
    main.append(h("h2", { id: "pending" }, "Figures still to digitize"),
      h("ul.pending", {}, rec.pending_figures.map(p => h("li", {}, h("b", {}, p.figure), ` ${p.what} `, h("a", { href: paperURL(s, cur.source_version), target: "_blank", rel: "noopener" }, "see it in the paper")))));
  main.append(
    h("details", {}, h("summary", {}, "The record as stored (YAML)"), h("pre.code", {}, QV.recordText(key))),
    h("details", {}, h("summary", {}, "BibTeX"), h("pre.code", {}, bib?.text || "")));
});

// The exact version a number was read from: an arXiv version, or the published version through its DOI.
function paperURL(s, version) {
  const v = String(version || "");
  if (/^arXiv:/i.test(v)) return `https://arxiv.org/abs/${v.replace(/^arXiv:/i, "")}`;
  if (s.doi) return `https://doi.org/${s.doi}`;
  return s.arxiv ? `https://arxiv.org/abs/${s.arxiv}` : "#";
}

const unitText = u => (u && u !== "1" ? ` (${u})` : "");

// One series of a paper as a card: the replotted points, where they are in the paper, the table, and links.
function figureCard(key, sr, { showPaper = false } = {}) {
  const s = QV.sourceMap[key];
  const pts = QV.points.filter(p => p.citekey === key && p.series_id === sr.id && p.status === "current");
  const all = QV.points.filter(p => p.citekey === key && p.series_id === sr.id);
  const unit = pts[0]?.unit || sr.unit || "";
  const xvar = sr.x_variable || pts[0]?.x_variable || "";
  const xnum = pts.length && pts.every(p => p.x !== "" && Number.isFinite(Number(p.x)));
  const ys = pts.map(p => Number(p.value)).filter(v => v > 0);
  const logy = ys.length > 1 && Math.max(...ys) / Math.min(...ys) > 30;
  let chart;
  if (pts.length <= 3) {
    // One to three values say more as numbers than as a plot.
    chart = h("ul.fig-values", {}, pts.map(p => h("li", {}, h("span.muted", {}, p.label || p.device_id || ""),
      h("b", {}, `${fmt(p.value)}${p.err ? " ± " + fmt(p.err) : ""}${unit && unit !== "1" ? " " + unit : ""}`),
      xnum ? h("small.muted", {}, `at ${xvar.replace(/_/g, " ")} = ${fmt(p.x)}${unitText(p.x_unit)}`) : null)));
  } else if (xnum) {
    const xs = pts.map(p => Number(p.x));
    // Time along x stays linear: a log time axis squeezes an even record into one corner.
    const logx = !/time|elapsed|hour|day|cooldown/i.test(xvar) && Math.min(...xs) > 0 && Math.max(...xs) / Math.min(...xs) > 100;
    chart = plot({
      xlabel: `${xvar.replace(/_/g, " ") || "x"}${unitText(pts[0].x_unit)}`, ylabel: `${sr.quantity}${unitText(unit)}`, logx, logy, height: 250, aspect: 560,
      layers: [{ type: "dots", color: "var(--series-1)", r: 3.5, points: pts.map(p => ({ x: Number(p.x), y: Number(p.value), err: Number(p.err) || 0,
        tip: `${esc(p.label || p.device_id)}<br>${esc(xvar)} = ${esc(fmt(p.x))}${esc(unitText(p.x_unit))}<br>${esc(sr.quantity)} = ${esc(fmt(p.value))}${p.err ? " ± " + esc(fmt(p.err)) : ""}${esc(unitText(p.unit))}` })) }],
    });
  } else {
    // A table of devices has no x axis, so the devices are sorted by value. The spread is what the figure shows.
    const sorted = pts.slice().sort((a, b) => Number(a.value) - Number(b.value));
    chart = plot({
      xlabel: "devices, sorted by value", ylabel: `${sr.quantity}${unitText(unit)}`, logy, height: 250, aspect: 560,
      xticks: sorted.length <= 12 ? sorted.map((p, i) => [i + 1, p.label || p.device_id]) : null,
      layers: [{ type: "dots", color: "var(--series-1)", r: 4, points: sorted.map((p, i) => ({ x: i + 1, y: Number(p.value), err: Number(p.err) || 0,
        tip: `${esc(p.label || p.device_id)}<br>${esc(sr.quantity)} = ${esc(fmt(p.value))}${p.err ? " ± " + esc(fmt(p.err)) : ""}${esc(unitText(p.unit))}` })) }],
    });
  }
  const median = ys.length ? ys.slice().sort((a, b) => a - b)[Math.floor(ys.length / 2)] : null;
  const simRow = median && pts[0] ? { ...pts[0], quantity: sr.quantity, value: median, value_si: Number(pts[0].value_si) / Number(pts[0].value) * median, qualifier: "", statistic: "median", data_location: sr.data_location } : null;
  const sim = simRow && simLink(simRow, { from: `median of ${sr.id} ${sr.quantity} = ${fmt(median)}${unitText(unit).replace(/[()]/g, "")}` });
  const version = pts[0]?.source_version || "";
  return h("article.fig-card", {},
    h("header", {},
      showPaper ? h("a.fig-paper", { href: `#/paper/${encodeURIComponent(key)}` }, sourceLabel(key), h("span.muted", {}, ` · ${plainBib(QV.bib.find(e => e.key === key)?.fields.title || s?.title || "")}`)) : null,
      h("h3", {}, `${sr.quantity}${xvar ? " vs " + xvar.replace(/_/g, " ") : " per device"}`),
      h("p.fig-meta", {}, h("span.chip.where", { title: "Where these numbers are in the paper" }, sr.data_location || "location not recorded"),
        tierBadge(pts[0]?.tier), h("span.muted", {}, ` ${pts.length} point${pts.length === 1 ? "" : "s"}, ${sr.method}${version ? ", " + version : ""}`))),
    chart,
    h("footer", {},
      h("a", { href: paperURL(s || {}, version), target: "_blank", rel: "noopener", title: `The numbers are in ${sr.data_location || "the paper"} of this version` }, `Open the paper (${version || "source"}) ↗`),
      sim ? h("a", { href: sim }, "Simulate") : null,
      h("button.link", { onclick: () => download(`${key}_${sr.id}.csv`, toCSV(all)) }, "CSV"),
      showPaper ? null : h("details", {}, h("summary", {}, "Numbers"),
        table(all, [["label", "Label"], ["device_id", "Device"], ["x", xvar || "x"], ["value", `${sr.quantity}${unitText(unit)}`], ["err", "Error"],
          ["surface_treatment", "Surface"], ["p_MS", "p_MS"], ["status", "Status"]].filter(([k]) => all.some(p => p[k] !== "" && (k !== "status" || p[k] !== "current"))), { limit: 30 }))));
}

// ------------------------------------------------------------------ Figures: every series of every paper

route("figures", (main, _args, params) => {
  const q = params.get("quantity") || "";
  const all = QV.sources.flatMap(s => ((QV.record(s.citekey) || {}).series || []).map(sr => ({ key: s.citekey, sr, year: Number(s.year) || 0 })));
  const counts = {};
  all.forEach(({ sr }) => { counts[sr.quantity] = (counts[sr.quantity] || 0) + 1; });
  const shown = all.filter(f => !q || f.sr.quantity === q).sort((a, b) => b.year - a.year);
  main.append(h("h1", {}, "Figures"),
    h("p.lede", {}, "Every table and curve in Q-Vault, replotted from the stored numbers. The original figures stay with their publishers, so each card links to the exact place in the paper the numbers came from."),
    h("div.chips", { role: "group", "aria-label": "Quantity" },
      h("a.chip", { href: "#/figures", "aria-current": q ? "false" : "true" }, `All (${all.length})`),
      Object.keys(counts).sort((a, b) => counts[b] - counts[a]).map(k => h("a.chip", { href: `#/figures?quantity=${encodeURIComponent(k)}`, "aria-current": k === q ? "true" : "false" }, `${k} (${counts[k]})`))),
    h("div.fig-grid", {}, shown.map(f => figureCard(f.key, f.sr, { showPaper: true }))));
});

function shortAuthors(a) {
  const names = String(a).replace(/^\s*and\s+/, "").split(/\s+and\s+/);
  return names.length > 6 ? `${names.slice(0, 5).join("; ")} et al. (${names.length} authors)` : names.join("; ");
}

function fact(k, v) { return v ? [h("dt", {}, k), h("dd", {}, v)] : []; }

// ------------------------------------------------------------------ SQL

route("sql", (main, _args, params) => {
  const saved = Object.entries(QV.queries);
  const first = params.get("q") || (saved[0]?.[1].sql ?? "SELECT * FROM measurements_flat LIMIT 20");
  const ta = h("textarea.code", { rows: 8, spellcheck: "false", "aria-label": "SQL query" }, first);
  const out = h("div");
  const run = async () => {
    out.replaceChildren(h("p.muted", {}, "Running..."));
    setParams({ q: ta.value });
    try {
      const db = await getSQL();
      const res = db.exec(ta.value);
      if (!res.length) { out.replaceChildren(h("p.muted", {}, "The query returned no rows.")); return; }
      const { columns, values } = res[res.length - 1];
      const rows = values.map(v => Object.fromEntries(columns.map((c, i) => [c, v[i] ?? ""])));
      out.replaceChildren(
        h("div.row", {}, h("p", {}, h("b", {}, rows.length), " rows"),
          h("button", { onclick: () => download("qvault_query.csv", toCSV(rows, columns)) }, "Download (CSV)")),
        table(rows, columns.map(c => [c, c, r => (c === "citekey" && QV.sourceMap[r[c]] ? paperLink(r[c]) : typeof r[c] === "number" ? fmt(r[c], 4) : r[c])])));
    } catch (err) {
      out.replaceChildren(h("div.notice.error", {}, String(err.message || err)));
    }
  };
  ta.addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); } });
  main.append(
    h("h1", {}, "SQL"),
    h("p.muted", {}, "The whole database runs in your browser, so nothing is sent anywhere. The tables have the same names and columns as the command-line build and the Datasette site, so a query works in all three."),
    h("div.sql-layout", {},
      h("div", {},
        h("label", {}, "Saved queries ", h("select", { onchange: e => { if (e.target.value) { ta.value = QV.queries[e.target.value].sql; run(); } } },
          h("option", { value: "" }, "choose one"), saved.map(([k, q]) => h("option", { value: k }, q.title || k)))),
        ta,
        h("div.actions", {}, h("button", { onclick: run }, "Run (Ctrl+Enter)"))),
      h("aside.schema", {}, h("h3", {}, "Tables"), h("div", { id: "schema" }, h("p.muted", {}, "Loading...")))),
    out);
  getSQL().then(db => {
    const box = document.getElementById("schema");
    if (!box) return;
    const names = db.exec("SELECT name, type FROM sqlite_master WHERE type IN ('table','view') ORDER BY type, name")[0].values;
    box.replaceChildren(...names.map(([n, t]) => {
      const cols = db.exec(`PRAGMA table_info(${n})`)[0]?.values.map(v => v[1]) || [];
      return h("details", {}, h("summary", {}, n, t === "view" ? h("small.muted", {}, " view") : ""), h("p.small", {}, cols.join(", ")));
    }));
    run();
  });
});

// ------------------------------------------------------------------ Suggest a paper

route("suggest", (main, _args, params) => {
  const result = h("div");
  const form = h("form.stack", { onsubmit: e => { e.preventDefault(); check(); } },
    h("label", {}, "DOI, arXiv ID or link", h("input", { name: "identifier", required: true, value: params.get("id") || "", placeholder: "10.1103/PhysRevX.13.041005 or 2301.07848 or https://arxiv.org/abs/2301.07848" })),
    h("label", {}, "What data does it report?", h("textarea", { name: "data", rows: 2, placeholder: "For example T1 of 20 transmons in a table, Qi vs photon number" })),
    h("label", {}, "Raw data or dataset link (optional)", h("input", { name: "dataset" })),
    h("label", {}, "Are you an author?", h("select", { name: "author" }, ["No", "Yes", "Yes, and I can share the raw data"].map(o => h("option", {}, o)))),
    h("label", {}, "Anything else? (optional)", h("textarea", { name: "notes", rows: 2 })),
    h("div.actions", {}, h("button", { type: "submit" }, "Check and continue")));
  const check = () => {
    const fd = Object.fromEntries(new FormData(form));
    const [kind, id] = parseIdentifier(fd.identifier);
    if (!kind) { result.replaceChildren(h("div.notice.error", {}, "That does not look like a DOI, an arXiv ID or a link containing one.")); return; }
    const hit = findWork(kind, id);
    if (hit?.where === "qvault") {
      result.replaceChildren(h("div.notice", {}, `Q-Vault already has this paper as `, paperLink(hit.entry.key), ". To correct or add numbers, ", h("a", { href: `#/edit/${hit.entry.key}` }, "edit its record"), "."));
      return;
    }
    if (hit?.where === "candidates") {
      result.replaceChildren(h("div.notice", {}, `This paper is already in the intake queue as ${hit.entry.key}, waiting to be curated. `, h("a", { href: `#/edit?new=${hit.entry.key}` }, "Start its record"), " or see the ", h("a", { href: "#/tasks" }, "to-do list"), "."));
      return;
    }
    const url = issueURL("suggest-paper.yml", { identifier: fd.identifier.trim(), data: fd.data, dataset: fd.dataset, author: fd.author, notes: fd.notes }, `Suggest: ${kind === "doi" ? "doi:" : "arXiv:"}${id}`);
    const cli = `python scripts/suggest.py ${id} --note "${(fd.data || "").replace(/"/g, "'")}"`;
    result.replaceChildren(h("div.notice.ok", {},
      h("p", {}, h("b", {}, `${kind === "doi" ? "DOI" : "arXiv"} ${id}`), " is not in Q-Vault or the intake queue yet."),
      h("p", {}, "The button opens a pre-filled suggestion on GitHub. Submitting it there lets the suggestion bot look the paper up and add it to the intake batch, the same as ", h("code", {}, "scripts/suggest.py"), "."),
      h("div.actions", {},
        h("a.button", { href: url, target: "_blank", rel: "noopener" }, "Submit on GitHub"),
        QV_CONFIG.googleFormURL ? h("a.button.secondary", { href: QV_CONFIG.googleFormURL, target: "_blank", rel: "noopener" }, "No GitHub account? Use the Google Form") : null),
      h("details", {}, h("summary", {}, "Command-line equivalent"), h("pre.code", {}, cli))));
  };
  main.append(h("h1", {}, "Suggest a paper"),
    h("p.muted", {}, "Point Q-Vault at a paper with superconducting qubit or resonator coherence or loss data. The check below runs on your computer against the current bibliography and intake queue."),
    form, result);
  if (params.get("id")) check();
});

// ------------------------------------------------------------------ Report a data problem

route("report", (main, _args, params) => {
  const src = params.get("source") || "";
  const form = h("form.stack", { onsubmit: e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(form));
    window.open(issueURL("report-data-problem.yml", fd, `Data: ${fd.source}`), "_blank", "noopener");
  } },
  h("label", {}, "Citekey, DOI or arXiv ID", h("input", { name: "source", required: true, value: src, list: "citekeys" })),
  h("datalist", { id: "citekeys" }, QV.sources.map(s => h("option", { value: s.citekey }))),
  h("label", {}, "Which value, and what is wrong?", h("textarea", { name: "value", rows: 3, required: true, placeholder: "Quantity, device and the stored value, and what the paper says instead" }, params.get("value") || "")),
  h("label", {}, "Where in the paper", h("input", { name: "location", required: true, placeholder: "Table I of the published version, or Fig. 2b of arXiv v2", value: params.get("location") || "" })),
  h("div.actions", {}, h("button", { type: "submit" }, "Open the report on GitHub")),
  h("p.small.muted", {}, "This opens a pre-filled issue on GitHub in a new tab. You need a GitHub account to submit it. Nothing is sent until you press Submit there."));
  main.append(h("h1", {}, "Report a wrong number"),
    h("p.muted", {}, "A curator checks the report against the paper. If the paper supports it, the old value is marked superseded and the corrected one is added, so the history stays visible. To fix it yourself, ",
      src ? h("a", { href: `#/edit/${src}` }, "edit the record") : "edit the record", " instead."),
    form);
});

// ------------------------------------------------------------------ To-do list and logs

// What each to-do task means, and whether someone new to Q-Vault can do it.
const TASK_HELP = {
  sync_bib: ["Check the bibliography entry against doi.org and arXiv.", "maintainers", "Run scripts/sync_bib.py."],
  confirm_pub: ["A preprint may have been published. Find its published version.", "anyone", "Search the title, then edit the bib entry."],
  confirm_arxiv: ["An arXiv entry under another title may be the same paper. Decide whether it is.", "anyone", "Compare the two, then edit the bib entry."],
  check_vor: ["Check the numbers against the published version. Possible only when that version is openly licensed.", "anyone", "Open the paper's openly licensed version and compare each value."],
  newer_arxiv: ["A newer arXiv version exists than the one the numbers were read from.", "anyone", "Compare the values in the newer version and supersede any that changed."],
  full_text: ["Only the abstract was read. Read the full text.", "anyone", "Follow the curate guide."],
  qualitative: ["The record has no numbers yet.", "anyone", "Add the paper's values in the editor."],
  fabrication: ["A device has no fabrication or qubit design record.", "anyone", "Add the blocks from the paper's methods (schema guide, Qubit design and fabrication)."],
  setup: ["The cryostat wiring of a measured device is not recorded.", "newcomers welcome", "Copy the wiring figure part by part into a setups entry (schema guide, Measurement setups)."],
  digitize: ["A figure holds data that is not in Q-Vault yet.", "anyone with a digitizer", "Digitize the figure into a series (scripts/digitize)."],
  human_verify: ["No person has checked this paper's numbers yet.", "a person, not an AI", "Compare every value with the paper, then set human_verified in a review."],
  new_source: ["An accepted paper waits for its record.", "anyone", "Start a record from the intake queue."],
};

route("tasks", (main, _args, params) => {
  const kinds = [...new Set(QV.tasks.map(t => t.task))];
  const tab = params.get("tab") || "queue";
  const kind = params.get("task") || "";
  const tabs = h("div.tabs", { role: "tablist" }, [["queue", `To-do (${QV.tasks.length})`], ["intake", `Intake queue (${QV.candidates.length})`],
    ["curation", "Curation log"], ["versions", "Version log"]].map(([k, label]) =>
    h("a", { href: `#/tasks?tab=${k}`, role: "tab", "aria-selected": k === tab ? "true" : "false" }, label)));
  main.append(h("h1", {}, "Curation to-do list"),
    h("p.muted", {}, "The same lists the command line writes to logs/. ", h("code", {}, "scripts/vor_queue.py"), " regenerates the to-do list on every change."), tabs);
  if (tab === "queue") {
    // A task that open sources cannot settle is shown, but greyed and sorted last.
    const blocked = t => t.task === "check_vor" && /cannot be checked/.test(t.detail || "");
    const rows = QV.tasks.filter(t => !kind || t.task === kind).map(t => ({ ...t, blocked: blocked(t) ? 1 : 0 }));
    main.append(
      h("details.legend-box", { open: !kind }, h("summary", {}, "What the tasks mean, and who can do them"),
        h("div.table-wrap", {}, h("table", {}, h("thead", {}, h("tr", {}, ["Task", "What it means", "Who", "How", "Open"].map(c => h("th", {}, c)))),
          h("tbody", {}, kinds.map(k => {
            const [what, who, how] = TASK_HELP[k] || ["", "", ""];
            return h("tr", {}, h("td", {}, h("a", { href: `#/tasks?task=${k}` }, h("code", {}, k))), h("td", {}, what), h("td", {}, who), h("td", {}, how),
              h("td", {}, String(QV.tasks.filter(t => t.task === k && !blocked(t)).length)));
          })))),
        h("p.small.muted", {}, "Good first tasks: setup and fabrication on a paper you know, or digitize if you have a digitizer. Read ",
          h("a", { href: "#/help?topic=rules" }, "the rules"), " first.")),
      h("label.inline", {}, "Task ", h("select", { onchange: e => go("tasks", { tab, task: e.target.value }) },
        h("option", { value: "" }, "all"), kinds.map(k => h("option", { value: k, selected: k === kind }, `${k} (${QV.tasks.filter(t => t.task === k).length})`)))),
      table(rows.sort((a, b) => a.blocked - b.blocked), [
        ["citekey", "Paper", r => (QV.sourceMap[r.citekey] ? paperLink(r.citekey) : r.citekey)],
        ["task", "Task", r => h("span.term", { title: (TASK_HELP[r.task] || [""])[0] }, r.task)],
        ["detail", "Detail", r => (r.blocked ? h("span.muted", {}, r.detail) : r.detail || (r.task === "human_verify" ? "Check every value against the paper" : ""))],
        ["", "", r => r.blocked ? h("span.muted", {}, "not possible from open sources")
          : QV.sourceMap[r.citekey] ? h("a", { href: `#/edit/${r.citekey}` }, "edit") : QV.candidates.some(c => c.key === r.citekey) ? h("a", { href: `#/edit?new=${r.citekey}` }, "start record") : ""]]));
  } else if (tab === "intake") {
    main.append(h("p", {}, "Papers accepted from suggestions and waiting for their numbers. ", h("a", { href: ghURL("pulls?q=is%3Apr+is%3Aopen+Intake+batch"), target: "_blank", rel: "noopener" }, "Suggestions not yet accepted"), " sit in the open Intake batch pull request."),
      table(QV.candidates.map(c => ({ key: c.key, title: plainBib(c.fields.title), year: c.fields.year || "", id: bibIds(c.fields).doi || bibIds(c.fields).aid, note: c.fields.qv_suggestion_note || "" })), [
        ["key", "Provisional key"], ["title", "Title"], ["year", "Year"], ["id", "DOI or arXiv"], ["note", "Suggested because"],
        ["", "", r => h("a", { href: `#/edit?new=${r.key}` }, "start record")]]));
  } else if (tab === "curation") {
    main.append(table(QV.curationLog.slice().reverse(), Object.keys(QV.curationLog[0] || {}).map(c => [c, c])));
  } else {
    main.append(table(QV.versionLog.slice().reverse(), Object.keys(QV.versionLog[0] || {}).map(c => [c, c])));
  }
});

// ------------------------------------------------------------------ Downloads

route("download", main => {
  const files = Object.keys(QV.files);
  const group = (title, paths, note) => h("section", {}, h("h2", {}, title), note ? h("p.muted", {}, note) : null,
    h("ul.files", {}, paths.map(p => h("li", {}, h("button.link", { onclick: () => download(p.split("/").pop(), QV.files[p], p.endsWith(".csv") ? "text/csv" : "text/plain") }, p),
      h("small.muted", {}, ` ${(QV.files[p].length / 1024).toFixed(0)} KB`)))));
  main.append(h("h1", {}, "Download"),
    h("p.muted", {}, `Built from commit ${QV.bundle.commit || "unknown"} of ${QV.repo} on ${QV.bundle.built}. Every file is the exact file in the repository.`),
    group("Tables", files.filter(p => p.startsWith("data/build/")), "One row per value or point, joined with device and paper. Open in any spreadsheet."),
    h("section", {}, h("h2", {}, "SQLite database"), h("p.muted", {}, "The same tables as the SQL page, in one file for Python, R or DB Browser for SQLite."),
      h("button", { onclick: async () => download("qvault.sqlite", (await getSQL()).export(), "application/x-sqlite3") }, "Download qvault.sqlite")),
    group("Bibliography", files.filter(p => p.startsWith("bib/"))),
    h("section", {}, h("h2", {}, "Every record"), h("p.muted", {}, "All YAML records in one file, separated by YAML document markers."),
      h("button", { onclick: () => download("qvault_records.yaml", QV.recordPaths.map(p => `# ${p}\n---\n${QV.files[p]}`).join("\n"), "text/yaml") }, "Download all records")),
    group("Logs and schema", files.filter(p => p.startsWith("logs/") || p.startsWith("schema/"))),
    h("section.notice", {}, h("h2", {}, "Use the data in code"),
      h("pre.code", {}, `import pandas as pd\nm = pd.read_csv("qvault_measurements.csv")\nm = m[m.status == "current"]\nm[(m.quantity == "T1") & (m.type == "transmon")].sort_values("value_si")`),
      h("p", {}, "The student labs in ", h("a", { href: ghURL("tree/main/labs"), target: "_blank", rel: "noopener" }, "labs/"), " walk through this, from loading the tables to fitting T1 and resonator Q.")));
});

// ------------------------------------------------------------------ Maintainer tools

route("tools", main => {
  const wf = (file, title, text) => h("div.card.static", {}, h("h3", {}, title), h("p", {}, text),
    h("a.button.secondary", { href: ghURL(`actions/workflows/${file}`), target: "_blank", rel: "noopener" }, "Open on GitHub, then Run workflow"));
  main.append(h("h1", {}, "Maintainer tools"),
    h("p.muted", {}, "These jobs need the internet or write access, so they run on GitHub, started with one click. Each one opens or updates a pull request, and nothing merges by itself."),
    h("section.cards", {},
      wf("watch-arxiv.yml", "Weekly arXiv watch", "Lists last week's arXiv papers that may hold coherence data, as an issue with one-click suggest links. Same as scripts/watch_arxiv.py."),
      wf("suggest-paper.yml", "Rebuild the intake batch", "Looks up every open suggestion and rebuilds the Intake batch pull request. Same as scripts/intake_batch.py sync."),
      wf("sync-bib.yml", "Check citations", "Checks every citation against doi.org and arXiv, and opens a pull request with the corrections. Same as scripts/sync_bib.py."),
      wf("submit-record.yml", "Record submissions", "Turns a record sent from the editor into a pull request with the tables rebuilt. Same as validate.py, build.py and vor_queue.py on a branch."),
      wf("validate.yml", "Checks", "Runs validate.py and confirms the tables are current, on every push and pull request.")),
    h("section.notice", {}, h("h2", {}, "Only on the command line"),
      h("p", {}, h("code", {}, "scripts/import_zotero.py"), " reads a Zotero export, which holds a whole private library with local file paths. Therefore it stays on a curator's computer. Its result, the intake queue, appears on the ", h("a", { href: "#/tasks?tab=intake" }, "to-do page"), ".")));
});

// ------------------------------------------------------------------ Help: the command line and the website side by side

// Column names of the downloads and SQL tables that need a word of explanation.
const COLUMN_HELP = [
  ["value, unit, qualifier", "The number as the paper prints it, its unit, and >, < or ~ when the paper gives a bound or an approximate value."],
  ["value_si", "The same number in SI units (seconds for times). Use this column to compare or sort values with different units."],
  ["uncertainty, uncertainty_si", "The uncertainty the paper states, empty when it states none. Nothing is computed."],
  ["statistic", "What kind of number it is: a mean over devices, a median, the best device, one trace, a fit parameter. See the glossary. Aggregate one statistic at a time."],
  ["status", "current, or superseded when a later reading of the paper corrected it. Superseded values are kept for the record."],
  ["data_location, source_version", "Where in the paper the number is, and in which exact version (arXiv vN, or VoR for the published version)."],
  ["tier", "How the number was obtained: A raw data refit, B full text, C read off a figure, D abstract only."],
  ["base_metal, substrate", "The device's metal and substrate as the paper describes them, free text. To group, use fab_base_film_material and fab_substrate_material, or the Base metal and Substrate filters in Explore."],
  ["fab_*", "The device's fabrication record: substrate, base film, patterning, junction, treatments after patterning and packaging, one column per field."],
  ["qubit_*", "The qubit design record: tunability, junction configuration, capacitor geometry, readout and so on."],
  ["temperature_mK, freq_GHz, photon_number, power_dBm, flux_Phi0, n_pulses, days_after_fab", "Measurement conditions the paper states for the value, empty when it does not."],
  ["citekey, device_id", "The paper's permanent key and the device entry inside it (D1, D2 ...). A device entry can be one chip or a group of similar devices."],
  ["first_author, year, journal, doi, arxiv, qv_status", "Bibliography. The year is the publication year, while the citekey keeps the year of the first public version."],
];

// The rules every number in Q-Vault follows, in plain words. CONTRIBUTING.md has the full version.
const RULES = [
  ["Open sources only", "Numbers come from the arXiv version of a paper, or from the published version when it is openly licensed (Creative Commons). Paywalled versions are never used."],
  ["Every number has a place", "Each value says where in the paper it is (table, figure or section) and in which exact version."],
  ["Only what the paper states", "No value is computed, inferred or estimated. An uncertainty is stored only when the paper gives one."],
  ["Nothing is overwritten", "A corrected value is added next to the old one, which is marked superseded, and the change is logged."],
  ["Own words", "Notes describe the paper's facts in our own words and never quote it."],
  ["People verify", "Values are extracted with the help of an AI assistant. Only a person can mark a paper as verified, and a curator reviews every change before it is merged."],
];

route("help", (main, _args, params) => {
  const rows = [
    ["Browse the tables", "open data/build/*.csv", "#/explore", "Explore"],
    ["Plot a paper's tables and curves", "matplotlib on data/build/qvault_series_points.csv", "#/figures", "Figures"],
    ["Compare qubit designs and fabrication", "open data/build/qvault_devices.csv", "#/fabrication", "Fabrication"],
    ["Compare cryostat wiring", "open data/build/qvault_setup_parts.csv", "#/setups", "Setups"],
    ["Make and fit synthetic T1, T2 or S21 data", "labs/qvlabs.py simulate_t1, simulate_ramsey, simulate_s21_notch", "#/simulate", "Simulate"],
    ["Run a saved or custom query", "scripts/serve.sh (Datasette) or sqlite3", "#/sql", "SQL"],
    ["See where a number came from", "open data/sources/<citekey>.yaml", "#/explore", "a paper's page"],
    ["Suggest a paper", "python scripts/suggest.py <doi|arXiv>", "#/suggest", "Suggest"],
    ["Report a wrong number", "GitHub issue form", "#/report", "Report"],
    ["Write or edit a record", "edit data/sources/<citekey>.yaml", "#/edit", "Editor"],
    ["Check a record", "python scripts/validate.py", "#/edit", "Editor, Check button (runs the same file)"],
    ["Rebuild the tables and to-do list", "python scripts/build.py && python scripts/vor_queue.py", "#/edit", "done by the bot on every submitted record"],
    ["Open a pull request", "git push and gh pr create", "#/edit", "Editor, Send for review"],
    ["See the to-do list and logs", "open logs/*.csv", "#/tasks", "To-do"],
    ["Download everything", "git clone", "#/download", "Download"],
    ["Check citations against doi.org and arXiv", "python scripts/sync_bib.py", "#/tools", "Tools"],
    ["Watch arXiv for new papers", "python scripts/watch_arxiv.py", "#/tools", "Tools"],
    ["Import a Zotero library", "python scripts/import_zotero.py", null, "command line only (private library)"],
  ];
  const stats = Object.entries(QV.vocab.statistics || {});
  const quantities = Object.entries(QV.vocab.quantities || {});
  main.append(h("h1", {}, "Help"),
    h("nav.toc", { "aria-label": "On this page" }, h("b", {}, "On this page: "),
      [["rules", "Rules"], ["glossary", "Glossary"], ["columns", "What the columns mean"], ["commands", "Website and command line"]]
        .flatMap(([id, l], i) => [i ? " · " : "", h("a", { href: `#/help?topic=${id}` }, l)])),
    h("h2", { id: "rules" }, "The rules behind every number"),
    h("dl.rules", {}, RULES.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])),
    h("p", {}, "To contribute, read ", h("a", { href: ghURL("blob/main/CONTRIBUTING.md"), target: "_blank", rel: "noopener" }, "the contributing guide"),
      ". It explains how to suggest a paper, report a wrong number and add data, and what a reviewer checks."),
    h("h2", { id: "glossary" }, "Glossary"),
    h("h3", {}, "Statistic: what kind of number a value is"),
    h("p.small.muted", {}, "\"best\" is the time-averaged or representative value of the best device. \"max_single\" is the largest single measurement (one trace). So max_single is usually larger than best."),
    h("dl.glossary", {}, stats.flatMap(([k, v]) => [h("dt", {}, h("code", {}, k)), h("dd", {}, v)])),
    h("h3", {}, "Quantities"),
    h("dl.glossary", {}, quantities.flatMap(([k, v]) => [h("dt", {}, h("code", {}, k)), h("dd", {}, `${v.meaning || ""}${v.units ? ` (units: ${v.units.join(", ")})` : ""}`)])),
    h("h3", {}, "Other terms"),
    h("dl.glossary", {},
      h("dt", {}, "Tier"), h("dd", {}, "A raw data refit, B full text, C digitized from a figure, D abstract only."),
      h("dt", {}, "VoR"), h("dd", {}, "Version of record: the published version of a paper, as opposed to an arXiv version (v1, v2 ...)."),
      h("dt", {}, "Superseded"), h("dd", {}, "A value replaced by a corrected reading. It stays in the record, hidden unless you ask for it."),
      h("dt", {}, "Verified"), h("dd", {}, "A person has checked the paper's values against the paper. Today none are, so treat values as leads.")),
    h("h2", { id: "columns" }, "What the columns mean"),
    h("p", {}, "The CSV downloads and the SQL tables share these columns."),
    h("dl.glossary", {}, COLUMN_HELP.flatMap(([k, v]) => [h("dt", {}, h("code", {}, k)), h("dd", {}, v)])),
    h("h2", { id: "commands" }, "Website and command line"),
    h("p", {}, "Everything the command line does has a place on this site. The website reads the same files and runs the same validator, so the two never disagree."),
    h("div.table-wrap", {}, h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Task"), h("th", {}, "Command line"), h("th", {}, "Website"))),
      h("tbody", {}, rows.map(([task, cli, href, label]) => h("tr", {}, h("td", {}, task), h("td", {}, h("code", {}, cli)), h("td", {}, href ? h("a", { href }, label) : label)))))),
    h("h2", {}, "Where this site runs"),
    h("p", {}, "The site is a folder of static files with no server behind it. Therefore the same folder works from a web host, from a downloaded zip, or straight from a clone after ", h("code", {}, "python scripts/build.py"), " by opening ", h("code", {}, "web/index.html"), ". Only the Check button needs the internet, to fetch Python once, and GitHub runs the same check on every pull request anyway."),
    h("p.muted", {}, `This copy was built from commit ${QV.bundle.commit || "unknown"} on ${QV.bundle.built}.`));
  const topic = params.get("topic");
  if (topic) document.getElementById(topic)?.scrollIntoView();
});

route("notfound", main => main.append(h("h1", {}, "Page not found"), h("p", {}, h("a", { href: "#/" }, "Go to the start page"))));
