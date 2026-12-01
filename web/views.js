// Coherence Vault website, the pages. Each route(name, fn) draws one page into <main>.
"use strict";

const TIER_TEXT = { A: "raw data refit", B: "full text", C: "digitized figure", D: "abstract only" };
const tierBadge = t => h(`span.badge.tier-${esc(t || "x")}`, { title: TIER_TEXT[t] || "" }, `Tier ${t || "?"}`);
const paperLink = key => h("a", { href: `#/paper/${encodeURIComponent(key)}` }, key);

// A stored value as text: one notation for value and uncertainty (both scientific when either is small or large), and
// µs instead of "us".
function valueText(r) {
  const v = Number(r.value), u = r.uncertainty !== "" && r.uncertainty != null ? Number(r.uncertainty) : null;
  const sci = [v, u].some(x => x != null && x !== 0 && (Math.abs(x) < 1e-2 || Math.abs(x) >= 1e5));
  const f = x => (sci ? x.toExponential(2).replace("e+", "e") : fmt(x));
  const unit = r.unit === "1" ? "" : r.unit === "us" ? "µs" : r.unit;
  return `${r.qualifier || ""}${Number.isFinite(v) ? f(v) : r.value}${u != null && Number.isFinite(u) ? " ± " + f(u) : ""}${unit ? " " + unit : ""}`;
}

function sourceLabel(key) {
  const s = QV.sourceMap[key];
  if (!s) return key;
  // Two papers with the same first author and year get a and b (in citekey order), so "Wang 2022a" and "Wang 2022b"
  // are never confused.
  if (!QV._labelSuffix) {
    const by = {};
    QV.sources.forEach(x => (by[`${x.first_author.replace(/^and /, "")} ${x.year}`] ||= []).push(x.citekey));
    QV._labelSuffix = {};
    Object.values(by).filter(ks => ks.length > 1).forEach(ks => ks.sort().forEach((k, i) => { QV._labelSuffix[k] = "abcdefgh"[i]; }));
  }
  return `${s.first_author.replace(/^and /, "")} ${s.year}${QV._labelSuffix[key] || ""}${s.pi_lab ? ` (${s.pi_lab} lab)` : ""}`;
}
// The same label without the lab, for places where room is short (chart ticks, chips).
function sourceLabelShort(key) { return sourceLabel(key).replace(/ \([^)]*\)$/, ""); }

// A sortable table. cols are [key, label, render?]. Rows beyond `limit` sit behind a "show all" button.
function table(rows, cols, { limit = 200, onRow, selKey } = {}) {
  let sortKey = null, dir = 1, shownN = limit;
  const wrap = h("div.table-wrap");
  const draw = () => {
    let rs = rows.slice();
    if (sortKey) {
      rs.sort((a, b) => {
        const x = a[sortKey], y = b[sortKey], nx = Number(x), ny = Number(y);
        const both = x !== "" && y !== "" && Number.isFinite(nx) && Number.isFinite(ny);
        return dir * (both ? nx - ny : String(x).localeCompare(String(y)));
      });
    }
    const shown = rs.slice(0, shownN);
    const thead = h("tr", {}, cols.map(([k, label]) =>
      h("th", { scope: "col" }, h("button.sort", {
        onclick: () => { dir = sortKey === k ? -dir : 1; sortKey = k; draw(); },
        "aria-sort": sortKey === k ? (dir > 0 ? "ascending" : "descending") : "none",
      }, label, sortKey === k ? (dir > 0 ? " ▲" : " ▼") : ""))));
    const body = shown.map(r => {
      const tr = h("tr", onRow ? { class: "clickable", onclick: e => { if (e.target.tagName !== "A") onRow(r); } } : {},
        cols.map(([k, , fn]) => {
          // Long plain text (notes, details) is clamped to a few lines on a phone; a tap shows all of it.
          const v = fn ? fn(r) : r[k];
          return typeof v === "string" && v.length > 140
            ? h("td", {}, h("span.cell-long", { onclick: e => { e.stopPropagation(); e.currentTarget.classList.toggle("open"); } }, v))
            : h("td", {}, v);
        }));
      if (selKey) linkPoint(tr, selKey(r));   // the row lights up with its device in every chart
      return tr;
    });
    wrap.replaceChildren(h("table", {}, h("thead", {}, thead), h("tbody", {}, body)));
    if (selKey) QVSel.paint(wrap);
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
        h("p.eyebrow", {}, "MARQUIS Quantum Leap Challenge Institute · NSF award 2553633"),
        h("h1", {}, "Coherence data for superconducting qubits, with the source of every number"),
        h("p.lede", {}, "Coherence Vault collects T1, T2, quality factors and loss tangents from the literature. Each value records how the device was made, how it was measured, and the exact table or figure it came from."),
        h("form.hero-search", { onsubmit: e => { e.preventDefault(); go("search", { q: e.target.q.value }); } },
          h("label.visually-hidden", { for: "home-q" }, "Search"),
          h("input", { id: "home-q", name: "q", type: "search", placeholder: "Search papers, devices, parts" }),
          h("button", { type: "submit" }, "Search")),
        h("div.stats", {},
          statTile(n, "papers"), statTile(nm, "headline values"), statTile(np, "table and curve points"), statTile(QV.tasks.length, "open curation tasks"))),
      h("div.hero-chart.panel", {}, h("div.panel-head", {}, h("h2", {}, "Best qubit T1 in each paper"), h("a", { href: "#/explore?quantity=T1" }, "Explore all T1")), bestT1Chart(),
        h("p.small.muted", {}, "Coloured by base metal."))),
    startHere(),
    ...((QV.citations || []).length && typeof citeMiniGraph === "function" ? [h("section.cite-home.panel", {},
      h("div", {},
        h("h2", {}, "How the papers connect"),
        h("p", {}, `Coherence Vault links its papers by who cites whom: ${QV.citations.length} citations among ${new Set(QV.citations.flatMap(r => [r.citing, r.cited])).size} papers, coloured by lab. See which results the field builds on, follow a line of work from paper to paper, and find the groups that read each other.`),
        h("p", {}, "Most cited here: ", ...CitationEngine.ranking(citeGraph(), 3).flatMap((r, n) => [n ? ", " : "", h("a", { href: `#/citations?focus=${encodeURIComponent(r.key)}` }, sourceLabel(r.key))]), "."),
        h("a.button", { href: "#/citations" }, "Open the citation graph")),
      citeMiniGraph())] : []),
    h("section.mission.panel", {},
      h("div", {}, h("h2", {}, "Open, transparent science"),
        h("p", {}, "Coherence Vault exists to encourage open-source, transparent research on superconducting devices. Every number names the paper version, table or figure it came from, every record and script is public, and the code (MIT) and data (CC BY 4.0) are free to reuse. If a number is wrong, or something is hard to use, please tell us.")),
      h("div.mission-actions", {}, h("a.button", { href: "#/feedback" }, "Send feedback"), h("a.button.secondary", { href: "#/report" }, "Report a wrong number"), h("a.button.secondary", { href: "#/about" }, "About Coherence Vault"))),
    tourCards(),
    h("section.cards", {},
      card("explore", "Citation graph", "Which papers in Coherence Vault cite each other, drawn as a network you can search, zoom and follow from paper to paper.", "#/citations"),
      card("explore", "Benchmark your device or paper", "Type what you just measured or paste an arXiv link, and see where it stands by material and by year. Your numbers stay in your browser.", "#/benchmark"),
      card("explore", "Explore the data", "Filter every value by quantity, device, material and tier, plot it, and download what you see.", "#/explore"),
      card("explore", "Compare devices side by side", "Pin devices from any paper and overlay their T1, Q or other values on one axis, then compare their parameters, fabrication and wiring field by field.", "#/compare"),
      card("explore", "Analyze fabrication, devices and setups", "What an etch, a clean or an enclosure did inside one paper, a quantity across papers grouped by how devices were made, and every fridge's wiring and components.", "#/analyze"),
      card("figure", "See the figures", "Every table and curve Coherence Vault holds, replotted, with a link to where it appears in the paper.", "#/figures"),
      card("chip", "Qubits and fabrication", "Which qubits people measure, what they are made of, and every recorded process step from substrate to package.", "#/fabrication"),
      card("chip", "Fab Lab: how chips and junctions are made", "Walk through a chip's fabrication step by step from a real paper, shadow-evaporate a junction, and turn its room-temperature resistance into EJ and a qubit frequency.", "#/fablab"),
      card("wave", "Qubit energy levels", "Explore transmon and fluxonium spectra from EJ, EC and EL with the scqubits Hamiltonians, and compare the model with stored devices.", "#/levels"),
      card("wave", "Physics of the data: what limits qubit lifetime", "Predict what the data show, then see it: loss tangents, dephasing, Purcell limits, TLS saturation, T1 fluctuations and how fast coherence improves. Hunt for your own patterns.", "#/physics"),
      card("wave", "Timeline of coherence records", "Guess when each record fell, then see the papers that moved it and what they changed: transmon and fluxonium T1, qubit T2, resonator Qi and 3D cavities.", "#/timeline"),
      card("bulb", "Test yourself", "Short question sets built from real devices and comparisons in Coherence Vault, each answer linked to the paper. Share a set with a class by its link.", "#/quiz"),
      card("fridge", "Measurement setups", "Every recorded cryostat wiring drawn the same way: attenuation, filters, isolators and amplifiers per line.", "#/setups"),
      card("wave", "Simulate an experiment", "Turn a stored T1, T2 or Q into a synthetic decay, Ramsey trace or resonator sweep, and fit it.", "#/simulate"),
      card("sql", "Ask in SQL", "Run the saved queries or your own SQL against the whole database, right in the browser.", "#/sql"),
      card("plus", "Add or correct numbers", "Write a record in the editor, check it with the same validator the command line uses, and send it for review.", "#/edit"),
      card("bulb", "Suggest a paper", "Paste a DOI or arXiv ID. The site checks whether Coherence Vault has it already and files the suggestion.", "#/suggest"),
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

// Learn mode (mode.js): three ways in for students, hidden in Research mode.
function startHere() {
  const tour = typeof TOURS !== "undefined" ? TOURS.find(t => t.id === "junction") : null;
  return h("section.start-here.cv-learn", { "aria-labelledby": "start-here-title" },
    h("h2.start-title", { id: "start-here-title" }, "Start here"),
    h("p", {}, "New to superconducting qubits? Pick one of these. Each uses the real devices and papers in Coherence Vault."),
    h("div.start-grid", {},
      card("chip", "Make a chip in the Fab Lab", "Follow a real paper's process step by step, build a Josephson junction, and see how its resistance sets the qubit frequency.", "#/fablab"),
      card("wave", "Watch coherence improve", "Guess when each record fell, then see the papers that moved it and what they changed.", "#/timeline"),
      card("bulb", tour ? `Guided tour. ${tour.title}` : "Take a guided tour", tour ? `${tour.blurb} ${tour.steps.length} short steps through real pages.` : "Short walks through real pages, each pointing at what to look at.",
        tour ? `#/tour/${tour.id}` : "#/tour/junction")));
}

function statTile(v, label) { return h("div", {}, h("b", {}, v), h("span", {}, label)); }

// The home page chart: for each paper, its largest current T1, coloured by base metal.
function bestT1Chart() {
  const best = {};
  QV.meas.filter(r => r.quantity === "T1" && r.year && !/resonator|cavity/.test(r.type || "")).forEach(r => {
    if (!best[r.citekey] || Number(r.value_si) > Number(best[r.citekey].value_si)) best[r.citekey] = r;
  });
  return scatter(Object.values(best).map(r => ({
    x: Number(r.year), y: Number(r.value_si) * 1e6, group: r.base_metal || "", hollow: r.tier === "D",
    sel: selKey(r.citekey, r.device_id),
    tip: `<b>${esc(sourceLabel(r.citekey))}</b><br>T1 = ${esc(r.qualifier)}${esc(fmt(r.value))} ${esc(r.unit)} (${esc(r.statistic)})<br>${esc(r.type)}, ${esc(r.base_metal)} on ${esc(r.substrate)}`,
    onclick: () => go(`paper/${r.citekey}`),
  })), { xlabel: "year", ylabel: "T1 (us)", height: 300 });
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

const FACETS = [["quantity", "Quantity"], ["type", "Device type"], ["metal_family", "Metal (grouped)"], ["base_metal", "Base metal as stated"], ["fab_substrate_material", "Substrate material"], ["substrate", "Substrate as stated"],
  ["statistic", "Statistic"], ["tier", "Tier"], ["shared_files", "Data or code shared"], ["read_free", "Published version"]];

route("explore", (main, _args, params) => {
  // Grouped labels next to the free text, so "Nb (Ta-capped)" and "c-plane sapphire, 500 um" filter with their family.
  QV.measAll.forEach(r => { if (r.metal_family == null) r.metal_family = metalGroup(r.base_metal) === "not stated" ? "" : metalGroup(r.base_metal); });
  // What a reader can get beyond the numbers: shared files (records' resources) and an openly licensed published version.
  if (!QV.paperAccess) {
    const open = new Set(QV.resources.filter(x => x.availability === "open").map(x => x.citekey));
    const asked = new Set(QV.resources.filter(x => x.availability === "on_request").map(x => x.citekey));
    QV.paperAccess = k => ({
      shared_files: open.has(k) ? "public files" : asked.has(k) ? "on request only" : "none listed",
      read_free: (QV.openAccess || {})[k]?.published_open === "yes" ? "open access (CC)" : (QV.openAccess || {})[k] ? "not openly licensed" : "preprint only",
    });
  }
  QV.measAll.forEach(r => { if (r.shared_files == null) Object.assign(r, QV.paperAccess(r.citekey)); });
  const state = Object.fromEntries(FACETS.map(([k]) => [k, params.get(k) || ""]));
  state.text = params.get("text") || "";
  state.all = params.get("all") === "1";
  state.color = params.get("color") || "base_metal";
  const panel = h("form.filters", { onsubmit: e => e.preventDefault() });
  const out = h("div");
  main.append(h("h1", {}, "Explore"), h("p.muted", {}, "One row is one number, with its device, its paper and where in the paper it appears. Filters are kept in the address, so you can share a view as a link."), panel,
    // What the statistic names mean (from schema/vocab.yaml), so "best" below "max_single" is not a puzzle.
    h("details.small.stat-legend", {}, h("summary", {}, "What the statistics mean (best, max_single, time_avg, ...)"),
      h("dl.fab-dl", {}, Object.entries(QV.vocab.statistic || {}).flatMap(([k, d]) => [h("dt", {}, k), h("dd", {}, d)]))), out);

  const rowsFor = skip => (state.all ? QV.measAll : QV.meas).filter(r =>
    FACETS.every(([k]) => k === skip || !state[k] || r[k] === state[k]) &&
    (!state.text || Object.values(r).join(" ").toLowerCase().includes(state.text.toLowerCase())));

  const draw = () => {
    setParams({ ...Object.fromEntries(FACETS.map(([k]) => [k, state[k]])), text: state.text, all: state.all ? "1" : "", color: state.color === "base_metal" ? "" : state.color });
    panel.replaceChildren(
      h("label", {}, "Search", h("input", { type: "search", value: state.text, placeholder: "any text", oninput: e => { state.text = e.target.value; drawResults(); } })),
      ...FACETS.map(([k, label]) => {
        const counts = {};
        rowsFor(k).forEach(r => { if (r[k]) counts[r[k]] = (counts[r[k]] || 0) + 1; });
        return h("label", {}, label, h("select", { onchange: e => { state[k] = e.target.value; draw(); } },
          h("option", { value: "" }, "any"),
          Object.keys(counts).sort((a, b) => counts[b] - counts[a]).map(v => h("option", { value: v, selected: v === state[k] }, `${v} (${counts[v]})`))));
      }),
      h("label.check", {}, h("input", { type: "checkbox", checked: state.all, onchange: e => { state.all = e.target.checked; draw(); } }), "include superseded values"),
      h("button.link", { type: "button", onclick: () => { FACETS.forEach(([k]) => { state[k] = ""; }); state.text = ""; draw(); } }, "Clear filters"));
    drawResults();
  };

  const drawResults = () => {
    setParams({ ...Object.fromEntries(FACETS.map(([k]) => [k, state[k]])), text: state.text, all: state.all ? "1" : "", color: state.color === "base_metal" ? "" : state.color });
    const rows = rowsFor(null);
    const units = new Set(rows.map(r => r.quantity));
    const plot = h("div");
    if (units.size === 1) {
      const q = [...units][0];
      const isTime = rows.some(r => ["ns", "us", "ms", "s"].includes(r.unit));
      plot.append(
        h("div.row", {}, h("h2", {}, `${q} by year`),
          h("label.inline", {}, "Colour by ", h("select", { onchange: e => { state.color = e.target.value; drawResults(); } },
            ["base_metal", "substrate", "type", "statistic", "tier"].map(c => h("option", { value: c, selected: c === state.color }, c))))),
        scatter(rows.map(r => ({
          x: Number(r.year), y: Number(r.value_si) * (isTime ? 1e6 : 1), group: r[state.color] || "not stated", hollow: r.tier === "D", sel: selKey(r.citekey, r.device_id),
          tip: `<b>${esc(sourceLabel(r.citekey))}</b> ${esc(r.device_id)}<br>${esc(r.quantity)} = ${esc(r.qualifier)}${esc(fmt(r.value))} ${esc(r.unit)} (${esc(r.statistic)})<br>${esc(r.base_metal)} on ${esc(r.substrate)}<br>Tier ${esc(r.tier)}, ${esc(r.data_location)}`,
          onclick: () => go(`paper/${r.citekey}`),
        })), { xlabel: "year", ylabel: isTime ? `${q} (us)` : q, logy: true }));
    } else {
      plot.append(h("p.muted", {}, "Choose one quantity to plot it against year."));
    }
    out.replaceChildren(
      h("div.row", {}, h("p", {}, h("b", {}, rows.length), " values from ", h("b", {}, new Set(rows.map(r => r.citekey)).size), " papers"),
        h("div.actions", {},
          h("button", { onclick: () => download("cvault_measurements_filtered.csv", toCSV(rows)) }, "Download these rows (CSV)"),
          h("button.secondary", { onclick: () => go("sql", { q: exploreSQL(state) }) }, "Open as SQL"))),
      plot,
      table(rows, [
        ["citekey", "Paper", r => h("span", {}, paperLink(r.citekey), h("br"), h("small.muted", {}, sourceLabel(r.citekey)))],
        ["device_id", "Device"],
        ["quantity", "Quantity"],
        ["value_si", "Value", r => `${r.qualifier || ""}${fmt(r.value)} ${r.unit === "1" ? "" : r.unit}`],
        ["statistic", "Statistic"],
        ["type", "Type"],
        ["base_metal", "Metal"],
        ["substrate", "Substrate"],
        ["tier", "Tier", r => tierBadge(r.tier)],
        ["data_location", "Where in the paper"],
        ["source_version", "Version"],
      ].concat(state.all ? [["status", "Status"]] : []), { limit: 50, onRow: r => go(`paper/${r.citekey}`), selKey: r => selKey(r.citekey, r.device_id) }));
  };
  draw();
});

function exploreSQL(state) {
  const where = [state.all ? null : "status = 'current'"];
  FACETS.forEach(([k]) => { if (state[k]) where.push(`${k} = '${state[k].replace(/'/g, "''")}'`); });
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
  // Where to read it free: the published version when it is openly licensed, otherwise the arXiv version.
  const oa = (QV.openAccess || {})[key];
  const readFree = oa?.published_open === "yes"
    ? h("span.oa-badge.open", { title: `OpenAlex lists the published version under ${oa.license.toUpperCase()} (checked ${oa.date})` },
        "Published version open access (", oa.license.toUpperCase(), ") · ", h("a", { href: oa.url, target: "_blank", rel: "noopener" }, "read it"))
    : oa ? h("span.oa-badge", { title: `OpenAlex finds no openly licensed published version (checked ${oa.date})` },
        "Published version not openly licensed", s.arxiv ? [" · ", h("a", { href: `https://arxiv.org/abs/${s.arxiv}`, target: "_blank", rel: "noopener" }, "read the arXiv version free")] : "")
    : null;
  const meas = QV.measAll.filter(r => r.citekey === key);
  const cur = rec.curation || {};
  main.append(
    h("p.crumbs", {}, h("a", { href: "#/explore" }, "Explore"), " / ", key),
    h("h1", {}, plainBib(f.title) || s.title),
    h("p", {}, shortAuthors(plainBib(f.author) || s.first_author, s.pi_lab), h("br"), h("i", {}, plainBib(f.journal || s.journal)), s.year ? ` (${s.year})` : ""),
    h("p.links", {}, links.flatMap((a, i) => (i ? [" · ", a] : [a]))),
    ...(readFree ? [h("p.oa-line", {}, readFree)] : []),
    paperSummary(key, rec, s),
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
      h("a.button.secondary", { href: `#/benchmark?paper=${encodeURIComponent(key)}` }, "See where it stands"),
      h("button.secondary", { onclick: async () => toast((await copyText(bib?.text || "")) ? "BibTeX copied" : "Copy failed, the entry is at the bottom of the page") }, "Copy BibTeX")),
    ...(typeof citeSection === "function" ? citeSection(key) : []),
    h("h2", {}, "Devices"),
    learnLead("Each row is one device the paper measured, with the kind of circuit, the metal film, the substrate it sits on, its junction and how many were made."),
    table((rec.devices || []).map(d => ({ ...d, freq: d.freq_GHz_min != null ? `${d.freq_GHz_min}${d.freq_GHz_max !== d.freq_GHz_min ? "–" + d.freq_GHz_max : ""}` : "" })), [
      ["id", "ID"], ["type", "Type"], ["base_metal", "Base metal"], ["substrate", "Substrate"], ["junction_stack", "Junction"],
      ["freq", "Frequency (GHz)"], ["n_devices", "Devices"], ["notes", "Notes", d => h("small", {}, d.notes || "")], ["", "", d => pinButton(key, d.id)]]),
    ...withLead(designSection(key, rec, s), "The schematic draws each device as a circuit. A cross is a Josephson junction, the part that makes a qubit, and two plates are a capacitor. Dashed parts are ones the paper does not state."),
    ...withLead(setupSection(key, rec, s), "The wiring diagram follows each line from room temperature down to the chip at the coldest plate of the fridge. Attenuators quiet the signal going in, and amplifiers boost the faint signal coming back."),
    ...withLead(paramSections(key), "Each qubit or resonator in one row, with its frequencies, couplings and lifetimes as the paper states them.", "Circuit parameters"),
    h("h2", {}, "Headline values"),
    // Q = ω · (energy stored) / (power lost) (Pozar, Microwave Engineering, 4th ed., Sec. 6.1), so the stored energy
    // decays as exp(-ω t / Q), its 1/e time is τ = Q/ω, and the number of cycles in it is f τ = Q/2π.
    learnLead("The coherence table. T1 is how long a qubit keeps its energy, T2 how long it keeps its phase, and Q sets how long a resonator rings: its energy fades to 1/e in about Q/2π oscillations. Larger is better."),
    meas.length ? table(meas, [
      ["device_id", "Device"], ["quantity", "Quantity"],
      ["value_si", "Value", r => valueText(r)],
      ["statistic", "Statistic"], ["data_location", "Where"], ["source_version", "Version"], ["status", "Status"],
      ["notes", "Notes", r => r.notes || ""],
      ["", "", r => { const l = simLink(r);
        const rep = h("a.chip", { href: `#/report?${new URLSearchParams({ source: key, value: `${r.device_id} ${r.quantity} = ${valueText(r)} (${r.statistic}): `, location: r.data_location || "" })}`, title: "Report a problem with this value" }, "Report");
        return h("span.row-actions", {}, l ? h("a.chip", { href: l, title: "Make a synthetic trace from this value and fit it" }, "Simulate") : null, rep); }]]) : h("p.muted", {}, "No numbers extracted yet."));

  const series = rec.series || [];
  if (series.length) {
    main.append(h("div.section-head", {}, h("h2", {}, "Figures and tables"),
      h("p.muted", {}, "Replotted from the numbers Coherence Vault holds, not copied from the paper. Each card says where the numbers are, so you can compare with the original.")),
      learnLead("Each card redraws one table or curve, so you see the spread across devices and conditions, not only the best value."));
    main.append(h("div.fig-grid", {}, series.map(sr => figureCard(key, sr))));
  }
  if ((rec.pending_figures || []).length)
    main.append(h("h2", {}, "Figures still to digitize"),
      h("ul.pending", {}, rec.pending_figures.map(p => h("li", {}, h("b", {}, p.figure), ` ${p.what} `, h("a", { href: paperURL(s, cur.source_version), target: "_blank", rel: "noopener" }, "see it in the paper")))));
  main.append(
    h("details", {}, h("summary", {}, "The record as stored (YAML)"), h("pre.code", {}, QV.recordText(key))),
    h("details", {}, h("summary", {}, "BibTeX"), h("pre.code", {}, bib?.text || "")));
});

// Learn mode (mode.js): a one-line plain-language lead under a section heading, hidden in Research mode.
function learnLead(text) { return h("p.learn-lead.cv-learn", {}, text); }
// Put a lead right after a section's heading block (the first element, or the h2 with the given text), so it folds
// with its section.
function withLead(parts, text, heading) {
  // Only above a section that has something to read: an empty card list or "not recorded yet" gets no lead.
  if (!text || !parts.length || (!heading && !parts[1]?.childElementCount)) return parts;
  const i = heading ? parts.findIndex(el => el?.tagName === "H2" && el.textContent === heading) : 0;
  if (i < 0) return parts;
  return [...parts.slice(0, i + 1), learnLead(text), ...parts.slice(i + 1)];
}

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
    const logx = Math.min(...xs) > 0 && Math.max(...xs) / Math.min(...xs) > 100;
    chart = plot({
      xlabel: `${xvar.replace(/_/g, " ") || "x"}${unitText(pts[0].x_unit)}`, ylabel: `${sr.quantity}${unitText(unit)}`, logx, logy, height: 300, aspect: 600,
      layers: [{ type: "dots", color: "var(--series-1)", r: 3.5, points: pts.map(p => ({ x: Number(p.x), y: Number(p.value), err: Number(p.err) || 0, sel: selKey(p.citekey, p.device_id),
        tip: `${esc(p.label || p.device_id)}<br>${esc(xvar)} = ${esc(fmt(p.x))}${esc(unitText(p.x_unit))}<br>${esc(sr.quantity)} = ${esc(fmt(p.value))}${p.err ? " ± " + esc(fmt(p.err)) : ""}${esc(unitText(p.unit))}` })) }],
    });
  } else {
    // A table of devices has no x axis, so the devices are sorted by value. The spread is what the figure shows.
    const sorted = pts.slice().sort((a, b) => Number(a.value) - Number(b.value));
    chart = plot({
      xlabel: "devices, sorted by value", ylabel: `${sr.quantity}${unitText(unit)}`, logy, height: 300, aspect: 600,
      xticks: sorted.length <= 12 ? sorted.map((p, i) => [i + 1, p.label || p.device_id]) : null,
      layers: [{ type: "dots", color: "var(--series-1)", r: 4, points: sorted.map((p, i) => ({ x: i + 1, y: Number(p.value), err: Number(p.err) || 0, sel: selKey(p.citekey, p.device_id),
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
      h("div.fig-title", {}, h("h3", {}, `${sr.quantity}${xvar ? " vs " + xvar.replace(/_/g, " ") : " per device"}`),
        [...new Set(pts.map(p => p.device_id).filter(Boolean))].slice(0, 2).map(d => pinButton(key, d))),
      h("p.fig-meta", {}, h("span.chip.where", { title: "Where these numbers are in the paper" }, sr.data_location || "location not recorded"),
        tierBadge(pts[0]?.tier), h("span.muted", {}, ` ${pts.length} point${pts.length === 1 ? "" : "s"}, ${sr.method}${version ? ", " + version : ""}`))),
    chart,
    h("footer", {},
      h("a", { href: paperURL(s || {}, version), target: "_blank", rel: "noopener" }, `Open ${sr.data_location || "the paper"} ↗`),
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
    h("p.lede", {}, "Every table and curve in Coherence Vault, replotted from the stored numbers. The original figures stay with their publishers, so each card links to the exact place in the paper the numbers came from."),
    h("div.chips", { role: "group", "aria-label": "Quantity" },
      h("a.chip", { href: "#/figures", "aria-current": q ? "false" : "true" }, `All (${all.length})`),
      Object.keys(counts).sort((a, b) => counts[b] - counts[a]).map(k => h("a.chip", { href: `#/figures?quantity=${encodeURIComponent(k)}`, "aria-current": k === q ? "true" : "false" }, `${k} (${counts[k]})`))),
    h("div.fig-grid", {}, shown.map(f => figureCard(f.key, f.sr, { showPaper: true }))));
});

// "At a glance" card at the top of a paper page: what was measured, on what, the best and typical coherence, what
// the record holds, and where to go next. Every number is stored except the medians, which are labelled.
function paperSummary(key, rec, s) {
  const devs = rec.devices || [];
  const pts = QV.points.filter(p => p.citekey === key && p.status === "current" && p.kind === "per_device");
  const meas = QV.meas.filter(r => r.citekey === key);
  const stat = q => {
    const lower = q === "tan_delta";
    const vs = [...pts.filter(p => p.quantity === q), ...meas.filter(m => m.quantity === q)].map(r => QVCompare.toDisplay(q, Number(r.value_si))).filter(v => v > 0);
    if (!vs.length) return null;
    const perQubit = pts.filter(p => p.quantity === q).map(p => QVCompare.toDisplay(q, Number(p.value_si))).filter(v => v > 0);
    const unit = QVCompare.displayUnit(q);
    const best = lower ? Math.min(...vs) : Math.max(...vs);
    // Plain words for the quantity, the statistic behind the "highest" value, and units on the median.
    const NAME = { T1: "T1 (energy relaxation)", T2E: "echo T2", T2R: "Ramsey T2", Q: "qubit Q", Qi_SP: "single-photon internal Q", tan_delta: "loss tangent" };
    // Of the rows at the best value, one with a qualifier first (a table point can repeat a value stated as a bound).
    const atBest = [...pts.filter(p => p.quantity === q), ...meas.filter(m => m.quantity === q)].filter(r => QVCompare.toDisplay(q, Number(r.value_si)) === best);
    const src = atBest.find(r => [">", "<"].includes(r.qualifier)) || atBest.find(r => r.qualifier === "~") || atBest[0];
    const how = src?.statistic && !["single", "reported"].includes(src.statistic) ? ` (${words(src.statistic)})` : src?.kind === "per_device" ? " (one qubit in a table)" : "";
    // Keep the stored qualifier, so a lower bound (">") or an upper bound ("<") does not read as a measured value.
    const qual = { ">": "> ", "<": "< ", "~": "~ " }[src?.qualifier] || "";
    return h("div.glance-stat", {}, h("b", {}, `${qual}${fmt(best, 1)}${unit ? " " + unit : ""}`),
      h("span", {}, `${lower ? "lowest" : "highest"} ${NAME[q] || q}${how}`),
      perQubit.length >= 3 ? h("small.muted", { title: "Median of the stored per-device values, computed here" }, `median ${fmt(QVCompare.median(perQubit), 1)}${unit ? " " + unit : ""} over ${perQubit.length} qubits or resonators`) : null);
  };
  const stats = ["T1", "T2E", "T2R", "Q", "Qi_SP", "tan_delta"].map(stat).filter(Boolean).slice(0, 4);
  const kinds = [...new Set(devs.map(d => words(d.type)))].join(", ");
  const mats = [...new Set(devs.map(d => [d.base_metal, d.substrate && "on " + niceMaterial(d.substrate)].filter(Boolean).join(" ")).filter(Boolean))];
  const junctions = [...new Set(devs.map(d => d.junction_stack || d.fabrication?.junction?.stack).filter(Boolean))];
  const hasFab = devs.some(d => d.fabrication), hasDesign = devs.some(d => d.qubit), setups = (rec.setups || []).length;
  const nParams = QV.params.filter(r => r.citekey === key).length, nSeries = (rec.series || []).length, nRes = QV.resources.filter(r => r.citekey === key).length;
  const prow = QV.params.find(r => r.citekey === key && levelsLink(r));
  const fabDev = devs.find(d => d.fabrication);
  const have = (ok, text, anchor) => h(`li${ok ? ".yes" : ".no"}`, {}, ok && anchor ? h("a", { href: `#${anchor}`, onclick: e => { e.preventDefault(); document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth" }); } }, text) : text);
  const sid = t => `s-${String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
  return h("section.glance.panel", { "aria-label": "At a glance" },
    h("div.glance-main", {},
      h("p.glance-what", {}, h("b", {}, `${devs.length} device${devs.length === 1 ? "" : "s"}`), kinds ? ` · ${kinds}` : "",
        mats.length ? h("span", {}, h("br"), mats.slice(0, 3).join("; "), mats.length > 3 ? ` and ${mats.length - 3} more` : "") : "",
        junctions.length ? h("span", {}, h("br"), `Junction ${junctions.join(", ")}`) : ""),
      stats.length ? h("div.glance-stats", {}, stats) : h("p.muted", {}, "No coherence values stored yet.")),
    h("div.glance-side", {},
      h("ul.glance-have", {},
        have(hasDesign || hasFab, hasFab ? "Fabrication recorded" : hasDesign ? "Design recorded" : "Fabrication not recorded", sid("Qubit design and fabrication")),
        have(setups, setups ? `${setups} setup${setups === 1 ? "" : "s"} recorded` : "Setup not recorded", sid("Measurement setup")),
        have(nParams, nParams ? `${nParams} circuit parameter row${nParams === 1 ? "" : "s"}` : "No circuit parameters", sid("Circuit parameters")),
        have(nSeries, nSeries ? `${nSeries} table${nSeries === 1 ? "" : "s"} and figure${nSeries === 1 ? "" : "s"}` : "No tables or figures", sid("Figures and tables")),
        nRes ? have(true, `${nRes} design file or data link${nRes === 1 ? "" : "s"}`, sid("Design files, code and data")) : null),
      h("div.glance-actions", {},
        devs.length ? h("a.button", { href: `#/compare?pins=${[...new Set([...QV.tray, ...devs.map(d => QVCompare.pinId(key, d.id))])].slice(-CMP_MAX).join(",")}`,
          title: "Pin this paper's devices next to the ones already in the tray" }, devs.length > 1 ? "Compare these devices" : "Compare this device") : null,
        fabDev ? h("a.button.secondary", { href: `#/fablab?${new URLSearchParams({ key, dev: fabDev.id })}` }, "Fab Lab") : null,
        prow ? h("a.button.secondary", { href: levelsLink(prow).getAttribute("href") }, "Energy levels") : null)));
}

// The author line of a paper page: the first authors, "et al." for long lists, and the lab the paper is from (the last
// author's, or the record's pi_lab), so the PI is clear at a glance.
function shortAuthors(a, lab) {
  const names = String(a).split(/\s+and\s+/);
  const list = names.length > 6 ? `${names.slice(0, 5).join("; ")} et al. (${names.length} authors)` : names.join("; ");
  return lab ? `${list} · ${lab} lab` : list;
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
      // Usage count: only which saved query ran (or "custom") and a coarse row count, never the SQL itself.
      window.QVUsage?.event("sql", "run", { saved: (saved.find(([, q]) => q.sql.trim() === ta.value.trim()) || ["custom"])[0], value: QVUsage.bucket(rows.length) });
      out.replaceChildren(
        h("div.row", {}, h("p", {}, h("b", {}, rows.length), " rows"),
          h("button", { onclick: () => download("cvault_query.csv", toCSV(rows, columns)) }, "Download (CSV)")),
        table(rows, columns.map(c => [c, c, r => (c === "citekey" && QV.sourceMap[r[c]] ? paperLink(r[c]) : typeof r[c] === "number" ? fmt(r[c], 4) : r[c])])));
    } catch (err) {
      out.replaceChildren(h("div.notice.error", {}, String(err.message || err)));
    }
  };
  ta.addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); } });
  main.append(
    h("h1", {}, "SQL"),
    h("p.muted", {}, "The whole database runs in your browser, so nothing is sent anywhere. The tables have the same names and columns as the command-line build and the Datasette site, so a query carries over (MEDIAN works here but not in stock sqlite3)."),
    h("div.notice", {}, h("b", {}, "Mind the statistic. "), h("code", {}, "measurements_flat"), " holds each paper's headline values, which mix best, mean, median, time-averaged and single values (the ", h("code", {}, "statistic"), " column says which). A median or maximum across them compares unlike numbers. Filter on ", h("code", {}, "statistic"), ", or use ", h("code", {}, "series_points_flat WHERE kind = 'per_device'"), " for one value per qubit. To compare groups across papers with each paper counted once, use ", h("a", { href: "#/analyze?tab=groups" }, "Analyze, by fabrication choice"), "."),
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
    if (hit?.where === "cvault") {
      result.replaceChildren(h("div.notice", {}, "Coherence Vault already has this paper: ", h("a", { href: `#/paper/${encodeURIComponent(hit.entry.key)}` }, h("b", {}, plainBib(hit.entry.fields?.title || "") || hit.entry.key)), ` (${sourceLabel(hit.entry.key)}). To correct or add numbers, `, h("a", { href: `#/edit/${hit.entry.key}` }, "edit its record"), " or ", h("a", { href: `#/report?source=${encodeURIComponent(hit.entry.key)}` }, "report a wrong number"), "."));
      return;
    }
    if (hit?.where === "candidates") {
      result.replaceChildren(h("div.notice", {}, `This paper is already in the intake queue as ${hit.entry.key}, waiting to be curated. `, h("a", { href: `#/edit?new=${hit.entry.key}` }, "Start its record"), " or see the ", h("a", { href: "#/tasks" }, "to-do list"), "."));
      return;
    }
    const url = issueURL("suggest-paper.yml", { identifier: fd.identifier.trim(), data: fd.data, dataset: fd.dataset, author: fd.author, notes: fd.notes }, `Suggest: ${kind === "doi" ? "doi:" : "arXiv:"}${id}`);
    const cli = `python scripts/suggest.py ${id} --note "${(fd.data || "").replace(/"/g, "'")}"`;
    result.replaceChildren(h("div.notice.ok", {},
      h("p", {}, h("b", {}, `${kind === "doi" ? "DOI" : "arXiv"} ${id}`), " is not in Coherence Vault or the intake queue yet."),
      h("p", {}, "Send it on GitHub or by email. A curator adds it to the reading queue, reads the paper from an open copy and replies; on GitHub you can follow progress on the issue."),
      h("p.small.muted", {}, "Coherence Vault reads only open versions: arXiv, or a published version under a Creative Commons license. If your paper is paywalled, an arXiv version lets us include it."),
      h("div.actions", {},
        h("a.button", { href: url, target: "_blank", rel: "noopener" }, "Submit on GitHub"),
        h("a.button.secondary", { href: mailtoURL(`Coherence Vault paper suggestion: ${id}`, { Paper: fd.identifier.trim(), "Data it reports": fd.data, "Raw data or dataset": fd.dataset, "Author?": fd.author, Notes: fd.notes }) }, "Email the suggestion instead"),
        QV_CONFIG.googleFormURL ? h("a.button.secondary", { href: QV_CONFIG.googleFormURL, target: "_blank", rel: "noopener" }, "Use the Google Form") : null,
        h("a.button.secondary", { href: `#/benchmark?id=${encodeURIComponent(fd.identifier.trim())}` }, "See where it stands")),
      githubNote(),
      h("details", {}, h("summary", {}, "For contributors with a local clone"), h("pre.code", {}, cli))));
  };
  main.append(h("h1", {}, "Suggest a paper"),
    h("p.muted", {}, "Point Coherence Vault at a paper with superconducting qubit or resonator coherence or loss data. The check below runs on your computer against the current bibliography and intake queue."),
    form, result);
  if (params.get("id")) check();
});

// ------------------------------------------------------------------ Report a data problem

// A mailto link carrying a form's text, for people without a GitHub account (or without access to the repository).
function mailtoURL(subject, fields) {
  const body = Object.entries(fields).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n\n");
  return `mailto:${QV_FEEDBACK_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
const githubNote = () => h("p.small.muted.gh-note", {}, "The GitHub button needs a free GitHub account. No account, or rather not post publicly? Use the email button: it opens your email with the same text, addressed to the Coherence Vault lead.");

route("report", (main, _args, params) => {
  const src = params.get("source") || "";
  const form = h("form.stack", { onsubmit: e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(form));
    window.open(issueURL("report-data-problem.yml", fd, `Data: ${fd.source}`), "_blank", "noopener");
  } },
  h("label", {}, "Paper (required): its Coherence Vault key, DOI or arXiv ID", h("input", { name: "source", required: true, value: src, list: "citekeys", placeholder: "for example place2020new, as shown on the paper's page" })),
  h("datalist", { id: "citekeys" }, QV.sources.map(s => h("option", { value: s.citekey }))),
  h("label", {}, "Which value, and what is wrong? (required)", h("textarea", { name: "value", rows: 3, required: true, placeholder: "Quantity, device and the stored value, and what the paper says instead" }, params.get("value") || "")),
  h("label", {}, "Where in the paper (required)", h("input", { name: "location", required: true, value: params.get("location") || "", placeholder: "Table I of the published version, or Fig. 2b of arXiv v2" })),
  h("div.actions", {}, h("button", { type: "submit" }, "Open the report on GitHub"),
    h("button.secondary", { type: "button", onclick: () => { if (!form.reportValidity()) return; const fd = Object.fromEntries(new FormData(form));
      location.href = mailtoURL(`Coherence Vault data report: ${fd.source}`, { Paper: fd.source, "Value and problem": fd.value, "Where in the paper": fd.location }); } }, "Email the report instead")),
  githubNote());
  main.append(h("h1", {}, "Report a wrong number"),
    h("p.muted", {}, "A curator checks the report against the paper. If the paper supports it, the old value is marked superseded and the corrected one is added, so the history stays visible. To fix it yourself, ",
      src ? h("a", { href: `#/edit/${src}` }, "edit the record") : "edit the record", " instead."),
    form);
});

// ------------------------------------------------------------------ To-do list and logs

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
    const rows = QV.tasks.filter(t => !kind || t.task === kind);
    main.append(
      h("label.inline", {}, "Task ", h("select", { onchange: e => go("tasks", { tab, task: e.target.value }) },
        h("option", { value: "" }, "all"), kinds.map(k => h("option", { value: k, selected: k === kind }, `${k} (${QV.tasks.filter(t => t.task === k).length})`)))),
      table(rows, Object.keys(QV.tasks[0] || {}).map(c => [c, c, c === "citekey" ? r => (QV.sourceMap[r.citekey] ? paperLink(r.citekey) : r.citekey) : null]).concat([["", "", r =>
        QV.sourceMap[r.citekey] ? h("a", { href: `#/edit/${r.citekey}` }, "edit") : QV.candidates.some(c => c.key === r.citekey) ? h("a", { href: `#/edit?new=${r.citekey}` }, "start record") : ""]])));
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
      h("button", { onclick: async () => download("cvault.sqlite", (await getSQL()).export(), "application/x-sqlite3") }, "Download cvault.sqlite")),
    group("Bibliography", files.filter(p => p.startsWith("bib/"))),
    h("section", {}, h("h2", {}, "Every record"), h("p.muted", {}, "All YAML records in one file, separated by YAML document markers."),
      h("button", { onclick: () => download("cvault_records.yaml", QV.recordPaths.map(p => `# ${p}\n---\n${QV.files[p]}`).join("\n"), "text/yaml") }, "Download all records")),
    group("Logs and schema", files.filter(p => p.startsWith("logs/") || p.startsWith("schema/"))),
    h("section.notice", {}, h("h2", {}, "Use the data in code"),
      h("pre.code", {}, `import pandas as pd\nm = pd.read_csv("cvault_measurements.csv")\nm = m[m.status == "current"]\nm[(m.quantity == "T1") & (m.type == "transmon")].sort_values("value_si")`),
      h("p", {}, "The ", h("a", { href: "#/python" }, "Python page"), " has ready-made scripts and notebooks that read these tables straight from this site, and every comparison on the ",
        h("a", { href: "#/analyze" }, "Analyze page"), " exports as a notebook. The student labs in ", h("a", { href: ghURL("tree/main/labs"), target: "_blank", rel: "noopener" }, "labs/"), " walk through fitting T1 and resonator Q.")));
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

route("help", main => {
  const rows = [
    ["Browse the tables", "open data/build/*.csv", "#/explore", "Explore"],
    ["Plot a paper's tables and curves", "matplotlib on data/build/cvault_series_points.csv", "#/figures", "Figures"],
    ["Compare qubit designs and fabrication", "open data/build/cvault_devices.csv", "#/fabrication", "Fabrication"],
    ["Compare cryostat wiring", "open data/build/cvault_setup_parts.csv", "#/setups", "Setups"],
    ["Make and fit synthetic T1, T2 or S21 data", "labs/cvlabs.py simulate_t1, simulate_ramsey, simulate_s21_notch", "#/simulate", "Simulate"],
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
  main.append(h("h1", {}, "Help"),
    h("p", {}, "Everything the command line does has a place on this site. The website reads the same files and runs the same validator, so the two never disagree."),
    h("div.table-wrap", {}, h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Task"), h("th", {}, "Command line"), h("th", {}, "Website"))),
      h("tbody", {}, rows.map(([task, cli, href, label]) => h("tr", {}, h("td", {}, task), h("td", {}, h("code", {}, cli)), h("td", {}, href ? h("a", { href }, label) : label)))))),
    h("h2", {}, "Where this site runs"),
    h("p", {}, "The site is a folder of static files with no server behind it. Therefore the same folder works from a web host, from a downloaded zip, or straight from a clone after ", h("code", {}, "python scripts/build.py"), " by opening ", h("code", {}, "web/index.html"), ". Only the Check button needs the internet, to fetch Python once, and GitHub runs the same check on every pull request anyway."),
    h("p.muted", {}, `This copy was built from commit ${QV.bundle.commit || "unknown"} on ${QV.bundle.built}.`));
});

route("notfound", main => main.append(h("h1", {}, "Page not found"), h("p", {}, h("a", { href: "#/" }, "Go to the start page"))));
