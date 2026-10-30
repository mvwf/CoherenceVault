// Q-Vault website, the pages. Each route(name, fn) draws one page into <main>.
"use strict";

const TIER_TEXT = { A: "raw data refit", B: "full text", C: "digitized figure", D: "abstract only" };
const tierBadge = t => h(`span.badge.tier-${esc(t || "x")}`, { title: TIER_TEXT[t] || "" }, `Tier ${t || "?"}`);
const paperLink = key => h("a", { href: `#/paper/${encodeURIComponent(key)}` }, key);

function sourceLabel(key) {
  const s = QV.sourceMap[key];
  return s ? `${s.first_author.replace(/^and /, "")} ${s.year}` : key;
}

// A sortable table. cols are [key, label, render?]. Rows beyond `limit` sit behind a "show all" button.
function table(rows, cols, { limit = 200, onRow } = {}) {
  let sortKey = null, dir = 1, showAll = false;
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
    const shown = showAll ? rs : rs.slice(0, limit);
    const thead = h("tr", {}, cols.map(([k, label]) =>
      h("th", { scope: "col" }, h("button.sort", {
        onclick: () => { dir = sortKey === k ? -dir : 1; sortKey = k; draw(); },
        "aria-sort": sortKey === k ? (dir > 0 ? "ascending" : "descending") : "none",
      }, label, sortKey === k ? (dir > 0 ? " ▲" : " ▼") : ""))));
    const body = shown.map(r => h("tr", onRow ? { class: "clickable", onclick: e => { if (e.target.tagName !== "A") onRow(r); } } : {},
      cols.map(([k, , fn]) => h("td", {}, fn ? fn(r) : r[k]))));
    wrap.replaceChildren(h("table", {}, h("thead", {}, thead), h("tbody", {}, body)));
    if (rs.length > shown.length)
      wrap.append(h("button.link", { onclick: () => { showAll = true; draw(); } }, `Show all ${rs.length} rows`));
  };
  draw();
  return wrap;
}

// ------------------------------------------------------------------ scatter plot (SVG, log axes, hover)

const SERIES_COLORS = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];

function scatter(points, { xlabel, ylabel, logx = false, logy = true, height = 320 } = {}) {
  points = points.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y) && (!logx || p.x > 0) && (!logy || p.y > 0));
  const box = h("figure.chart");
  if (!points.length) { box.append(h("p.muted", {}, "No points to plot for this selection.")); return box; }
  // Colour the three largest groups, everything else is "Other" in grey, so colours stay distinguishable.
  const counts = {};
  points.forEach(p => { counts[p.group] = (counts[p.group] || 0) + 1; });
  const top = Object.keys(counts).filter(g => g && g !== "undefined").sort((a, b) => counts[b] - counts[a]).slice(0, 3);
  const colorOf = g => (top.includes(g) ? SERIES_COLORS[top.indexOf(g)] : "var(--series-other)");
  const W = 720, H = height, m = { l: 64, r: 16, t: 12, b: 44 };
  const tx = logx ? Math.log10 : v => v, ty = logy ? Math.log10 : v => v;
  const xs = points.map(p => tx(p.x)), ys = points.map(p => ty(p.y));
  let [x0, x1] = [Math.min(...xs), Math.max(...xs)], [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const padx = (x1 - x0 || 1) * 0.05, pady = (y1 - y0 || 1) * 0.08;
  x0 -= padx; x1 += padx; y0 -= pady; y1 += pady;
  const X = v => m.l + (tx(v) - x0) / (x1 - x0) * (W - m.l - m.r);
  const Y = v => H - m.b - (ty(v) - y0) / (y1 - y0) * (H - m.t - m.b);
  const ticks = (lo, hi, log) => {
    if (log) { const out = []; for (let e = Math.ceil(lo); e <= Math.floor(hi); e++) out.push(10 ** e); return out.length ? out : [10 ** ((lo + hi) / 2)]; }
    const step = 10 ** Math.floor(Math.log10((hi - lo) / 4 || 1)), k = [1, 2, 5].find(f => (hi - lo) / (f * step) <= 6) || 10;
    const out = []; for (let v = Math.ceil(lo / (k * step)) * k * step; v <= hi; v += k * step) out.push(+v.toPrecision(10)); return out;
  };
  const NS = "http://www.w3.org/2000/svg";
  const s = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text != null) e.textContent = text; return e; };
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${ylabel} against ${xlabel}` });
  for (const v of ticks(y0, y1, logy)) {
    svg.append(s("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: "grid" }));
    svg.append(s("text", { x: m.l - 6, y: Y(v) + 4, class: "tick", "text-anchor": "end" }, fmt(v, 2)));
  }
  for (const v of ticks(x0, x1, logx))
    svg.append(s("text", { x: X(v), y: H - m.b + 16, class: "tick", "text-anchor": "middle" }, fmt(v, 2)));
  svg.append(s("line", { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, class: "axis" }));
  svg.append(s("text", { x: (W + m.l) / 2, y: H - 6, class: "label", "text-anchor": "middle" }, xlabel));
  svg.append(s("text", { x: 14, y: (H - m.b) / 2, class: "label", "text-anchor": "middle", transform: `rotate(-90 14 ${(H - m.b) / 2})` }, ylabel));
  const tip = h("div.tooltip", { hidden: true });
  // Draw "Other" first so the coloured groups sit on top.
  const ordered = points.slice().sort((a, b) => (top.includes(a.group) ? 1 : 0) - (top.includes(b.group) ? 1 : 0));
  for (const p of ordered) {
    const c = s("circle", { cx: X(p.x), cy: Y(p.y), r: 5, fill: colorOf(p.group), class: p.hollow ? "dot hollow" : "dot", stroke: colorOf(p.group), tabindex: 0 });
    const show = () => {
      tip.hidden = false;
      tip.innerHTML = p.tip;
      const r = box.getBoundingClientRect(), cr = c.getBoundingClientRect();
      tip.style.left = `${Math.min(cr.left - r.left + 12, r.width - 260)}px`;
      tip.style.top = `${cr.top - r.top - 8}px`;
    };
    c.addEventListener("mouseenter", show);
    c.addEventListener("focus", show);
    c.addEventListener("mouseleave", () => { tip.hidden = true; });
    c.addEventListener("blur", () => { tip.hidden = true; });
    if (p.onclick) { c.addEventListener("click", p.onclick); c.addEventListener("keydown", e => { if (e.key === "Enter") p.onclick(); }); }
    svg.append(c);
  }
  const legend = h("div.legend", {}, top.map(g => h("span", {}, h("i", { style: `background:${colorOf(g)}` }), g)),
    Object.keys(counts).length > top.length ? h("span", {}, h("i", { style: "background:var(--series-other)" }), "Other") : null,
    points.some(p => p.hollow) ? h("span", {}, h("i.hollow"), "Tier D (abstract only)") : null);
  box.append(svg, tip, legend);
  return box;
}

// ------------------------------------------------------------------ Home

route("home", main => {
  const n = QV.sources.length, nm = QV.meas.length, np = QV.points.filter(p => p.status === "current").length;
  const verified = QV.sources.filter(s => s.human_verified === "True").length;
  main.append(
    h("section.hero", {},
      h("h1", {}, "MARQUIS Q-Vault"),
      h("p.lede", {}, "An open, curated collection of coherence data for superconducting qubits and resonators. Every number points back to the exact page, table or figure it came from."),
      h("div.stats", {},
        h("div", {}, h("b", {}, n), h("span", {}, "papers")),
        h("div", {}, h("b", {}, nm), h("span", {}, "headline values")),
        h("div", {}, h("b", {}, np), h("span", {}, "table and curve points")),
        h("div", {}, h("b", {}, QV.tasks.length), h("span", {}, "open curation tasks"))),
      h("form.search", { onsubmit: e => { e.preventDefault(); go("explore", { text: e.target.q.value }); } },
        h("label.visually-hidden", { for: "home-q" }, "Search"),
        h("input", { id: "home-q", name: "q", type: "search", placeholder: "Search papers, metals, substrates, for example tantalum or sapphire" }),
        h("button", { type: "submit" }, "Search"))),
    h("section.cards", {},
      card("Explore the data", "Filter every value by quantity, device, material and tier, plot it, and download what you see.", "#/explore"),
      card("Ask in SQL", "Run the saved queries or your own SQL against the whole database, right in the browser.", "#/sql"),
      card("Suggest a paper", "Paste a DOI or arXiv ID. The site checks whether Q-Vault has it already and files the suggestion.", "#/suggest"),
      card("Add or correct numbers", "Write a record in the editor, check it with the same validator the command line uses, and send it for review.", "#/edit"),
      card("Curation to-do list", "Papers waiting to be read, numbers to confirm against the published version, figures to digitize.", "#/tasks"),
      card("Download", "Tables as CSV, the SQLite database, the bibliography and every record.", "#/download")),
    h("section.notice", {},
      h("h2", {}, "Can I trust a number?"),
      h("p", {}, "Each value carries its ", h("b", {}, "tier"), " (A raw data, B full text, C digitized figure, D abstract only), the ",
        h("b", {}, "version"), " of the paper it was read from, its ", h("b", {}, "location"), " in that version, and whether a ",
        h("b", {}, "person has verified"), ` it. Today ${verified} of ${n} papers are verified by a person.`),
      h("p", {}, h("strong", {}, "Use tier D and unverified values as leads, not as inputs to quantitative fits."))));
});

function card(title, text, href) {
  return h("a.card", { href }, h("h3", {}, title), h("p", {}, text));
}

// ------------------------------------------------------------------ Explore

const FACETS = [["quantity", "Quantity"], ["type", "Device type"], ["base_metal", "Base metal"], ["substrate", "Substrate"],
  ["statistic", "Statistic"], ["tier", "Tier"]];

route("explore", (main, _args, params) => {
  const state = Object.fromEntries(FACETS.map(([k]) => [k, params.get(k) || ""]));
  state.text = params.get("text") || "";
  state.all = params.get("all") === "1";
  state.color = params.get("color") || "base_metal";
  const panel = h("form.filters", { onsubmit: e => e.preventDefault() });
  const out = h("div");
  main.append(h("h1", {}, "Explore"), h("p.muted", {}, "One row is one number, with its device, its paper and where in the paper it appears. Filters are kept in the address, so you can share a view as a link."), panel, out);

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
          x: Number(r.year), y: Number(r.value_si) * (isTime ? 1e6 : 1), group: r[state.color] || "not stated", hollow: r.tier === "D",
          tip: `<b>${esc(sourceLabel(r.citekey))}</b> ${esc(r.device_id)}<br>${esc(r.quantity)} = ${esc(r.qualifier)}${esc(fmt(r.value))} ${esc(r.unit)} (${esc(r.statistic)})<br>${esc(r.base_metal)} on ${esc(r.substrate)}<br>Tier ${esc(r.tier)}, ${esc(r.data_location)}`,
          onclick: () => go(`paper/${r.citekey}`),
        })), { xlabel: "year", ylabel: isTime ? `${q} (us)` : q, logy: true }));
    } else {
      plot.append(h("p.muted", {}, "Choose one quantity to plot it against year."));
    }
    out.replaceChildren(
      h("div.row", {}, h("p", {}, h("b", {}, rows.length), " values from ", h("b", {}, new Set(rows.map(r => r.citekey)).size), " papers"),
        h("div.actions", {},
          h("button", { onclick: () => download("qvault_measurements_filtered.csv", toCSV(rows)) }, "Download these rows (CSV)"),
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
      ].concat(state.all ? [["status", "Status"]] : []), { onRow: r => go(`paper/${r.citekey}`) }));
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
    h("h2", {}, "Devices"),
    table((rec.devices || []).map(d => ({ ...d, freq: d.freq_GHz_min != null ? `${d.freq_GHz_min}${d.freq_GHz_max !== d.freq_GHz_min ? "–" + d.freq_GHz_max : ""}` : "" })), [
      ["id", "ID"], ["type", "Type"], ["base_metal", "Base metal"], ["substrate", "Substrate"], ["junction_stack", "Junction"],
      ["freq", "Frequency (GHz)"], ["n_devices", "Devices"], ["notes", "Notes", d => h("small", {}, d.notes || "")]]),
    h("h2", {}, "Headline values"),
    meas.length ? table(meas, [
      ["device_id", "Device"], ["quantity", "Quantity"],
      ["value_si", "Value", r => `${r.qualifier || ""}${fmt(r.value)}${r.uncertainty ? " ± " + fmt(r.uncertainty) : ""} ${r.unit === "1" ? "" : r.unit}`],
      ["statistic", "Statistic"], ["data_location", "Where"], ["source_version", "Version"], ["status", "Status"],
      ["notes", "Notes", r => h("small", {}, r.notes)]]) : h("p.muted", {}, "No numbers extracted yet."));

  const series = rec.series || [];
  if (series.length) {
    main.append(h("h2", {}, "Tables and curves"));
    for (const sr of series) {
      const pts = QV.points.filter(p => p.citekey === key && p.series_id === sr.id);
      const xnum = pts.length && pts.every(p => p.x !== "" && Number.isFinite(Number(p.x)));
      const block = h("details.series", { open: series.length <= 3 },
        h("summary", {}, `${sr.id}: ${sr.quantity}${sr.x_variable ? " vs " + sr.x_variable : ""} `, h("small.muted", {}, `${sr.kind}, ${pts.length} points, ${sr.method}, ${sr.data_location}`)));
      if (xnum) {
        const xs = pts.map(p => Number(p.x));
        const logx = Math.min(...xs) > 0 && Math.max(...xs) / Math.min(...xs) > 100;
        block.append(scatter(pts.map(p => ({ x: Number(p.x), y: Number(p.value), group: sr.quantity, hollow: false,
          tip: `${esc(sr.x_variable)} = ${esc(fmt(p.x))} ${esc(p.x_unit === "1" ? "" : p.x_unit)}<br>${esc(sr.quantity)} = ${esc(fmt(p.value))} ${esc(p.unit === "1" ? "" : p.unit)}` })),
          { xlabel: `${sr.x_variable}${pts[0].x_unit && pts[0].x_unit !== "1" ? " (" + pts[0].x_unit + ")" : ""}`, ylabel: `${sr.quantity}${pts[0].unit !== "1" ? " (" + pts[0].unit + ")" : ""}`, logx, logy: Math.max(...pts.map(p => +p.value)) / Math.min(...pts.map(p => +p.value)) > 30, height: 260 }));
      }
      block.append(table(pts, [["label", "Label"], ["x", sr.x_variable || "x"], ["value", `${sr.quantity} (${sr.unit})`], ["err", "Error"],
        ["surface_treatment", "Surface"], ["p_MS", "p_MS"]].filter(([k]) => pts.some(p => p[k] !== "")), { limit: 30 }));
      block.append(h("button.link", { onclick: () => download(`${key}_${sr.id}.csv`, toCSV(pts)) }, "Download this series (CSV)"));
      main.append(block);
    }
  }
  if ((rec.pending_figures || []).length)
    main.append(h("h2", {}, "Figures still to digitize"), h("ul", {}, rec.pending_figures.map(p => h("li", {}, `${p.figure}: ${p.what}`))));
  main.append(
    h("details", {}, h("summary", {}, "The record as stored (YAML)"), h("pre.code", {}, QV.recordText(key))),
    h("details", {}, h("summary", {}, "BibTeX"), h("pre.code", {}, bib?.text || "")));
});

function shortAuthors(a) {
  const names = String(a).split(/\s+and\s+/);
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
  h("label", {}, "Which value, and what is wrong?", h("textarea", { name: "value", rows: 3, required: true, placeholder: "Quantity, device and the stored value, and what the paper says instead" })),
  h("label", {}, "Where in the paper", h("input", { name: "location", required: true, placeholder: "Table I of the published version, or Fig. 2b of arXiv v2" })),
  h("div.actions", {}, h("button", { type: "submit" }, "Open the report on GitHub")));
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

route("help", main => {
  const rows = [
    ["Browse the tables", "open data/build/*.csv", "#/explore", "Explore"],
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
