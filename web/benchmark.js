// Coherence Vault website, the Benchmark page (#/benchmark): where a measured device or a paper stands against the stored values,
// by group and by year. The arithmetic is in benchmark-engine.js.
//
// What a visitor types stays in this browser: it is kept in the part of the address after #, which browsers do not send
// to a server, and web/usage.js has no benchmark parameter on its allow-list. The only outgoing request is a lookup of a
// paper's public identifier at DataCite or Crossref, and only after the visitor presses Look up. Nothing here writes to
// the database. A paper reaches Coherence Vault through the same reviewed suggestion issue as the Suggest page.
"use strict";

const BM_RESONATOR_TYPES = ["resonator_cpw", "resonator_lumped", "resonator_stripline", "cavity_3d"];
const BM_QUBIT_METRICS = ["T1", "T2E", "T2R", "Q"];
const BM_DEVICES = {
  transmon: { label: "Transmon", noun: "transmon", types: () => ["transmon"], metrics: BM_QUBIT_METRICS },
  fluxonium: { label: "Fluxonium", noun: "fluxonium", types: () => ["fluxonium"], metrics: BM_QUBIT_METRICS },
  qubit: { label: "Any qubit", noun: "qubit", types: () => QUBIT_TYPES(), metrics: BM_QUBIT_METRICS },
  resonator: { label: "Resonator", noun: "resonator", types: () => BM_RESONATOR_TYPES, metrics: ["Qi_SP"] },
};
const BM_MODES = {
  best: { label: "Best one", field: "each paper's best", short: "best" },
  typical: { label: "Median of a chip", field: "each paper's median", short: "median" },
  each: { label: "Every device", field: "every stored device", short: "every device" },
};
const BM_ERAS = [["Every year", -Infinity, Infinity], ["Up to 2018", -Infinity, 2018], ["2019 on", 2019, Infinity]];
const BM_LOG_KEY = "qvault-benchmark-log", BM_LIMIT_KEY = "qvault-benchmark-limits", BM_LOG_MAX = 200;   // keys keep the old qvault- name so saved logs survive the rename
const BM_LAW_URL = "https://en.wikipedia.org/wiki/Quantum_computing_scaling_laws";

const bmStore = {
  memory: {},
  get(key, fallback) { try { const v = JSON.parse(localStorage.getItem(key)); return v ?? this.memory[key] ?? fallback; } catch { return this.memory[key] ?? fallback; } },
  set(key, value) { this.memory[key] = value; try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* blocked: kept for this visit */ } },
};

// The saved log, keeping only entries this version of the page can read (the browser's storage is not to be trusted).
const bmLog = () => { const log = bmStore.get(BM_LOG_KEY, []); return Array.isArray(log) ? log.filter(x => x && x.at && BM_DEVICES[x.dev] && BM_MODES[x.mode]) : []; };

const bmCache = {};
function bmEntries(metric, dev, exclude) {
  const k = `${metric}|${dev}|${exclude || ""}`;
  return (bmCache[k] ||= QVBenchmark.collect(QV.meas, QV.points, metric, { types: BM_DEVICES[dev].types(), exclude: exclude || null,
    metalOf: r => metalGroup(r.base_metal), substrateOf: r => substrateGroup(r.substrate), yearOf: r => Number(QV.sourceMap[r.citekey]?.year || 0) }));
}
function bmFits(metric, dev, mode, exclude) {
  const k = `fit|${metric}|${dev}|${mode}|${exclude || ""}`;
  if (bmCache[k]) return bmCache[k];
  const points = QVBenchmark.fieldFor(bmEntries(metric, dev, exclude), mode).map(e => ({ x: e.year, y: e.value, e }));
  const rows = BM_ERAS.flatMap(([era, from, to]) => [["Record path", true], ["Every paper", false]].map(([kind, record]) => ({ era, kind, record, fit: QVBenchmark.fitGrowth(points, { record, from, to }) })));
  return (bmCache[k] = { points, rows });
}
const bmValueText = (v, M) => `${M.unit ? phN(v, 3) : phSci(v)}${M.unit ? " " + M.unit : ""}`;
const bmDecimalYear = iso => { const d = new Date(iso), y = d.getFullYear(); return y + (d - new Date(y, 0, 1)) / (new Date(y + 1, 0, 1) - new Date(y, 0, 1)); };
const bmRetry = ms => (ms < 90e3 ? `${Math.ceil(ms / 1000)} seconds` : ms < 5400e3 ? `${Math.ceil(ms / 60e3)} minutes` : `${Math.ceil(ms / 3600e3)} hours`);

// Every known work, in Coherence Vault or the intake queue, for the duplicate check.
function bmKnown() {
  return [["cvault", QV.bib], ["candidates", QV.candidates]].flatMap(([where, list]) => list.map(e => {
    const ids = bibIds(e.fields);
    return { key: e.key, where, arxiv: ids.aid, doi: ids.doi, title: plainBib(e.fields.title), firstAuthor: e.fields.author || "", year: Number(e.fields.year) || null };
  }));
}

// Where a value falls among the field: one dot per value on a log axis, the median and the record marked.
function bmStrip(value, list, M) {
  const narrow = typeof innerWidth === "number" && innerWidth < 640, W = narrow ? 400 : 760, H = 92, L = 16, R = 16, Y = 58;
  const vals = list.map(e => e.value), lo = Math.log10(Math.min(...vals, value)) - 0.06, hi = Math.log10(Math.max(...vals, value)) + 0.06;
  const X = v => L + (Math.log10(v) - lo) / (hi - lo) * (W - L - R);
  const med = QVPhysics.median(vals), top = Math.max(...vals);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "bm-strip", role: "img", "aria-label": `${bmValueText(value, M)} shown among ${vals.length} stored values. Median ${bmValueText(med, M)}, largest ${bmValueText(top, M)}.` });
  svg.append(svgEl("line", { x1: L, x2: W - R, y1: Y, y2: Y, class: "axis" }));
  vals.forEach((v, i) => svg.append(svgEl("circle", { cx: X(v), cy: Y + QVCompare.jitter(i, 8), r: narrow ? 3 : 3.4, class: "bm-strip-dot" })));
  const tick = (v, text, anchor) => {
    svg.append(svgEl("line", { x1: X(v), x2: X(v), y1: Y + 11, y2: Y + 17, class: "axis" }));
    svg.append(svgEl("text", { x: X(v), y: Y + 30, class: "tick", "text-anchor": anchor }, text));
  };
  tick(top, `record ${bmValueText(top, M)}`, X(top) > W * 0.8 ? "end" : "middle");
  if (Math.abs(X(med) - X(top)) > 120) tick(med, `median ${bmValueText(med, M)}`, X(med) < W * 0.2 ? "start" : "middle");
  svg.append(svgEl("line", { x1: X(value), x2: X(value), y1: 22, y2: Y + 10, class: "bm-strip-you" }));
  svg.append(svgEl("circle", { cx: X(value), cy: Y, r: 6.5, class: "bm-strip-you-dot" }));
  svg.append(svgEl("text", { x: X(value), y: 15, class: "bm-strip-label", "text-anchor": X(value) > W * 0.82 ? "end" : X(value) < W * 0.18 ? "start" : "middle" }, `You ${bmValueText(value, M)}`));
  return svg;
}

// One SVG chart as a PNG, with the page's styles written onto its elements so it reads the same outside the page.
function bmSavePNG(svg, name, caption) {
  const copy = svg.cloneNode(true);
  const src = [svg, ...svg.querySelectorAll("*")], dst = [copy, ...copy.querySelectorAll("*")];
  const PROPS = ["fill", "stroke", "stroke-width", "stroke-dasharray", "opacity", "font-family", "font-size", "font-weight"];
  src.forEach((el, i) => { const cs = getComputedStyle(el); dst[i].setAttribute("style", PROPS.map(p => `${p}:${cs.getPropertyValue(p)}`).join(";")); });
  copy.querySelectorAll(".crosshair, .link-layer, .brush").forEach(n => n.remove());
  const rootStyle = getComputedStyle(document.documentElement), vb = svg.viewBox.baseVal, scale = 3, foot = caption ? 30 : 0, W = vb.width, H = vb.height + foot;
  copy.insertBefore(svgEl("rect", { x: 0, y: 0, width: W, height: H, fill: rootStyle.getPropertyValue("--surface").trim() || "#ffffff" }), copy.firstChild);
  if (caption) copy.append(svgEl("text", { x: 14, y: vb.height + 20, fill: rootStyle.getPropertyValue("--muted").trim() || "#555555", "font-size": 12, "font-family": getComputedStyle(document.body).fontFamily }, caption));
  copy.setAttribute("xmlns", SVGNS); copy.setAttribute("viewBox", `0 0 ${W} ${H}`); copy.setAttribute("width", W); copy.setAttribute("height", H);
  const img = new Image();
  img.onload = () => {
    const cv = document.createElement("canvas");
    cv.width = W * scale; cv.height = H * scale;
    const ctx = cv.getContext("2d");
    ctx.scale(scale, scale); ctx.drawImage(img, 0, 0);
    cv.toBlob(blob => {
      const url = URL.createObjectURL(blob);
      h("a", { href: url, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
  };
  img.onerror = () => toast("Could not make the image in this browser");
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
}

route("benchmark", (main, _args, params) => {
  const B = QVBenchmark, thisYear = new Date().getFullYear();
  const st = B.decodeState(params, thisYear);
  let paper = null, lookupSeq = 0, timer = null, showLaw = true;
  const ui = {};

  // -------------------------------------------------------------- the form
  const options = labelOf => {
    const counts = {};
    QV.meas.forEach(r => { const v = labelOf(r); if (v && v !== "not stated" && v !== "other") counts[v] = (counts[v] || 0) + 1; });
    return Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b));
  };
  const metals = options(r => metalGroup(r.base_metal)).slice(0, 12);
  const substrates = options(r => substrateGroup(r.substrate));
  if (!metals.includes(st.metal)) st.metal = "";     // a shared link may name something this data does not have
  if (!substrates.includes(st.sub)) st.sub = "";

  const schedule = () => { clearTimeout(timer); timer = setTimeout(update, 140); };
  const text = (key, label, attrs = {}) => {
    ui[key] = h("input", { type: "text", value: st[key] || "", autocomplete: "off", spellcheck: "false", ...attrs, oninput: e => { st[key] = e.target.value; schedule(); } });
    return h("label.bm-field", { "data-field": key }, h("span", {}, label), ui[key]);
  };
  const select = (key, label, list, empty) => {
    ui[key] = h("select", { onchange: e => { st[key] = e.target.value; update(); } }, h("option", { value: "" }, empty), list.map(v => h("option", { value: v }, v)));
    ui[key].value = st[key] || "";
    return h("label.bm-field", {}, h("span", {}, label), ui[key]);
  };
  const unitBox = h("select", { "aria-label": "Unit of the times", onchange: e => { st.unit = e.target.value; update(); } }, h("option", { value: "us" }, "µs"), h("option", { value: "ms" }, "ms"));
  unitBox.value = st.unit;
  ui.year = h("input", { type: "number", min: 2000, max: 2100, step: 1, value: st.year, oninput: e => { const y = Math.round(+e.target.value); if (y >= 2000 && y <= 2100) { st.year = y; schedule(); } } });
  ui.label = h("input", { type: "text", maxlength: 80, placeholder: "Chip A, cooldown 3", autocomplete: "off" });

  const devBox = h("div"), modeBox = h("div");
  const drawSegs = () => {
    devBox.replaceChildren(phSeg(Object.entries(BM_DEVICES).map(([v, d]) => [v, d.label]), st.dev, v => { st.dev = v; st.metric = ""; update(); drawSegs(); }, "Device"));
    modeBox.replaceChildren(phSeg(Object.entries(BM_MODES).map(([v, m]) => [v, m.label]), st.mode, v => { st.mode = v; update(); drawSegs(); }, "What the number is"));
    form.querySelectorAll("[data-for]").forEach(el => { el.hidden = (el.dataset.for === "resonator") !== (st.dev === "resonator"); });
  };
  const paperBox = h("div", { "aria-live": "polite" });
  ui.id = h("input", { type: "text", value: st.id, maxlength: 300, placeholder: "arXiv ID or link, or a DOI", autocomplete: "off", spellcheck: "false", "aria-label": "arXiv ID, link or DOI" });
  const lookupBtn = h("button", { type: "submit" }, "Look up");
  const form = h("form.panel.bm-form", { onsubmit: e => { e.preventDefault(); lookup(); } },
    h("p.small.muted.bm-private", {}, h("b", {}, "Your numbers stay in this browser. "), "Only a paper's public ID is sent, to DataCite or Crossref, when you press Look up. ", h("a", { href: "#/privacy" }, "Privacy")),
    h("div.bm-lookup", {}, h("label.bm-field", {}, h("span", {}, "From a paper (optional)"), ui.id), lookupBtn),
    paperBox,
    h("div.bm-row", {}, h("div.bm-field", {}, h("span", {}, "Device"), devBox), h("div.bm-field", {}, h("span", {}, "This number is"), modeBox)),
    h("div.bm-grid", {},
      h("div", { "data-for": "qubit" }, text("T1", "T1", { placeholder: "85, or a list: 85 92 110", inputmode: "text" })),
      h("div", { "data-for": "qubit" }, text("T2E", "T2 echo", { placeholder: "optional" })),
      h("div", { "data-for": "qubit" }, text("T2R", "T2 Ramsey", { placeholder: "optional" })),
      h("div", { "data-for": "qubit" }, h("label.bm-field", {}, h("span", {}, "Time unit"), unitBox)),
      h("div", { "data-for": "qubit" }, text("f", "f01 in GHz, for Q", { placeholder: "optional" })),
      h("div", { "data-for": "resonator" }, text("Qi", "Qi at single photon", { placeholder: "2.5e6, 2.5M or a list" })),
      select("metal", "Base metal", metals, "Not specified"),
      select("sub", "Substrate", substrates, "Not specified"),
      h("label.bm-field", {}, h("span", {}, "Year measured"), ui.year),
      h("label.bm-field", {}, h("span", {}, "Label for your log"), ui.label)),
    h("div.chips.bm-examples", { role: "group", "aria-label": "Examples" }, h("span.small.muted", {}, "Try an example:"),
      [["A 300 µs Ta transmon", () => fill({ dev: "transmon", mode: "best", T1: "300", metal: "Ta", sub: "sapphire" })],
        ["A chip of eight transmons", () => fill({ dev: "transmon", mode: "typical", T1: "72 85 91 64 110 96 78 88", f: "4.8" })],
        ["A published paper", () => { ui.id.value = "2003.00024"; lookup(); }],
        ["A resonator", () => fill({ dev: "resonator", mode: "best", Qi: "5M" })]].map(([t, fn]) => h("button.chip", { type: "button", onclick: fn }, t)),
      h("button.link.bm-clear", { type: "button", onclick: () => clearAll() }, "Clear")));

  const res = h("div.bm-results");
  const announce = h("p.visually-hidden", { role: "status" });     // for screen readers, because the results are redrawn on every change
  main.append(
    h("h1", {}, "Benchmark"),
    h("p.lede", {}, "Paste a paper or type what you just measured, and see where it stands against every device in Coherence Vault, by material and by year."),
    form, announce, res);

  function fill(values) {
    Object.assign(st, { T1: "", T2E: "", T2R: "", f: "", Qi: "", metal: "", sub: "", id: "", paper: "", metric: "", unit: "us", year: thisYear }, values);
    paper = null; ui.id.value = st.id; paperBox.replaceChildren();
    pushToForm();
    update();
  }
  function clearAll() { fill({ dev: "transmon", mode: "best" }); ui.label.value = ""; }
  function pushToForm() {
    ["T1", "T2E", "T2R", "f", "Qi"].forEach(k => { ui[k].value = st[k] || ""; });
    ui.metal.value = metals.includes(st.metal) ? st.metal : ""; st.metal = ui.metal.value;
    ui.sub.value = substrates.includes(st.sub) ? st.sub : ""; st.sub = ui.sub.value;
    unitBox.value = st.unit; ui.year.value = st.year;
    drawSegs();
  }

  // -------------------------------------------------------------- a paper already in Coherence Vault, loaded from its stored values
  function loadPaper(key) {
    const src = QV.sourceMap[key];
    if (!src) return false;
    const of = (metric, dev) => bmEntries(metric, dev, "").filter(e => e.citekey === key).sort((a, b) => b.value - a.value)[0];
    const t1 = of("T1", "qubit"), qi = of("Qi_SP", "resonator");
    const out = { T1: "", T2E: "", T2R: "", f: "", Qi: "", metric: "", unit: "us", mode: "best", paper: key, year: Number(src.year) || thisYear };
    if (t1) {
      const t2e = of("T2E", "qubit"), t2r = of("T2R", "qubit"), f = QV.meas.find(r => r.citekey === key && r.device_id === t1.device && r.quantity === "f01");
      Object.assign(out, { dev: t1.type === "transmon" ? "transmon" : t1.type === "fluxonium" ? "fluxonium" : "qubit", T1: String(+t1.value.toPrecision(5)), T2E: t2e ? String(+t2e.value.toPrecision(5)) : "", T2R: t2r ? String(+t2r.value.toPrecision(5)) : "",
        f: f ? String(+(Number(f.value_si) / 1e9).toPrecision(4)) : "", metal: t1.metal === "not stated" ? "" : t1.metal, sub: ["not stated", "other"].includes(t1.substrate) ? "" : t1.substrate });
    } else if (qi) Object.assign(out, { dev: "resonator", Qi: String(+qi.value.toPrecision(5)), metal: qi.metal === "not stated" ? "" : qi.metal, sub: ["not stated", "other"].includes(qi.substrate) ? "" : qi.substrate });
    else return false;
    Object.assign(st, out);
    pushToForm();
    return true;
  }

  // -------------------------------------------------------------- looking a paper up
  const limitOf = kind => bmStore.get(BM_LIMIT_KEY, {})[kind] || [];
  const saveLimit = (kind, history) => bmStore.set(BM_LIMIT_KEY, { ...bmStore.get(BM_LIMIT_KEY, {}), [kind]: history });
  async function getJSON(url) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(url, { signal: ctl.signal, headers: { Accept: "application/json" } });
      return r.ok ? await r.json() : null;
    } finally { clearTimeout(t); }
  }
  async function fetchMeta(kind, id) {
    if (kind === "arxiv") return B.parseDataCite(await getJSON(`https://api.datacite.org/dois/10.48550/arxiv.${encodeURIComponent(id.toLowerCase())}`), id);
    const cross = B.parseCrossref(await getJSON(`https://api.crossref.org/works/${encodeURIComponent(id)}`), id);
    return cross || B.parseDataCite(await getJSON(`https://api.datacite.org/dois/${encodeURIComponent(id)}`), "");
  }
  const notice = (cls, ...kids) => h(`div.notice${cls}.bm-paper`, {}, ...kids);

  async function lookup() {
    const seq = ++lookupSeq, raw = ui.id.value.trim();
    if (!raw) { paper = null; st.id = ""; paperBox.replaceChildren(); update(); return; }
    const [kind, id] = parseIdentifier(raw);
    if (!kind) { paperBox.replaceChildren(notice(".error", "That does not look like an arXiv ID, a DOI or a link containing one. For example 2003.00024 or 10.1103/PhysRevX.13.041005.")); return; }
    if (kind === "arxiv" && !B.arxivPlausible(id)) { paperBox.replaceChildren(notice(".error", `arXiv:${id} cannot exist, because arXiv IDs start with the year and month of a past submission.`)); return; }
    st.id = raw;
    const hit = findWork(kind, id);
    if (hit?.where === "cvault") { showKnown(hit.entry.key); update(); return; }
    const gate = B.allow("lookup", limitOf("lookup"), Date.now());
    if (!gate.ok && gate.retryMs <= B.LIMITS.lookup.minGapMs) {   // a short pause between lookups needs no action from the visitor
      paperBox.replaceChildren(notice("", "One moment, pausing between lookups to be polite to the lookup services..."));
      setTimeout(() => { if (seq === lookupSeq) lookup(); }, gate.retryMs + 50);
      return;
    }
    if (!gate.ok) { paperBox.replaceChildren(notice("", `This browser has made many lookups in the last hour. Please try again in ${bmRetry(gate.retryMs)}, or type the values by hand.`)); return; }
    saveLimit("lookup", gate.history);
    lookupBtn.disabled = true;
    paperBox.replaceChildren(notice("", "Looking the paper up..."));
    let meta = null, failed = false;
    try { meta = await fetchMeta(kind, id); } catch { failed = true; }
    if (seq !== lookupSeq) return;
    lookupBtn.disabled = false;
    if (hit?.where === "candidates") { paper = { kind, id, meta, status: "queue", key: hit.entry.key }; }
    else {
      const dup = B.duplicateCheck({ arxiv: kind === "arxiv" ? id : meta?.arxiv, doi: kind === "doi" ? id : meta?.doi, title: meta?.title, firstAuthor: meta?.firstAuthor, year: meta?.year }, bmKnown());
      const first = dup.matches[0];
      if (dup.status === "exact" && first.where === "cvault") { showKnown(first.key); update(); return; }
      paper = { kind, id, meta, failed, status: dup.status === "exact" ? "queue" : dup.status, key: first?.key, matches: dup.matches };
    }
    if (meta) applyMeta(meta);
    drawPaper();
    update();
  }

  // Fill empty fields from the title and abstract. Whatever a visitor already typed is left alone.
  function applyMeta(meta) {
    const cands = B.extractFromAbstract(meta.abstract);
    paper.cands = cands;
    const ctx = B.detectContext(`${meta.title} ${meta.abstract}`);
    const typed = ["T1", "T2E", "T2R", "Qi"].some(k => st[k]);
    if (!typed) {
      if (ctx.dev) st.dev = ctx.dev;
      const best = q => cands.filter(c => c.quantity === q && c.qualifier !== "<").sort((a, b) => b.value - a.value)[0];
      const put = (key, c, f = 1) => { if (c) { st[key] = String(+(c.value / f).toPrecision(5)); paper.filled = [...(paper.filled || []), c]; } };
      st.unit = "us";
      if (st.dev === "resonator") put("Qi", best("Qi_SP") || best("Qi"));
      else { put("T1", best("T1")); put("T2E", best("T2E")); put("T2R", best("T2R")); }
      const t1 = best("T1");
      if (t1 && (t1.statistic === "median" || t1.statistic === "mean")) st.mode = "typical";
    }
    if (ctx.metal && !st.metal) st.metal = ctx.metal;
    if (ctx.substrate && !st.sub) st.sub = ctx.substrate;
    if (meta.year) st.year = meta.year;
    pushToForm();
  }

  function showKnown(key) {
    paper = { status: "in", key };
    const loaded = loadPaper(key);
    paperBox.replaceChildren(notice(".ok",
      h("p", {}, h("b", {}, "Already in Coherence Vault: "), h("a", { href: `#/paper/${encodeURIComponent(key)}` }, plainBib(QV.bib.find(e => e.key === key)?.fields.title) || key), ` (${sourceLabel(key)}).`),
      h("p.small", {}, loaded ? "Its stored values are loaded below, and the paper is left out of the field so that it is not compared with itself. A number looks wrong? " : "It has no usable value to rank yet. A number is missing? ",
        h("a", { href: `#/report?source=${encodeURIComponent(key)}` }, "Report it"), ".")));
  }

  function drawPaper() {
    if (!paper) return;
    const { meta, kind, id, status } = paper, boxes = [];
    if (meta?.title) boxes.push(h("p", {}, h("b", {}, meta.title), meta.authors?.length ? h("span.small.muted", {}, ` ${meta.authors[0].replace(/,.*/, "")}${meta.authors.length > 1 ? " et al." : ""}${meta.year ? `, ${meta.year}` : ""}`) : null));
    if (paper.failed || !meta) boxes.push(h("p.small", {}, paper.failed ? "The lookup service could not be reached, so only Coherence Vault's own lists were checked. " : "The lookup service does not know this identifier yet. Check it, or type the values below. "));
    if (status === "queue") boxes.push(h("p", {}, "Already in the intake queue as ", h("code", {}, paper.key), ". It is waiting for a curator, so there is no need to suggest it again. ", h("a", { href: "#/tasks?tab=intake" }, "See the queue"), "."));
    if (status === "likely" || status === "possible") {
      const m = paper.matches[0];
      boxes.push(h("p", {}, h("b", {}, status === "likely" ? "This is probably already in Coherence Vault: " : "Please check it is not this one: "),
        m.where === "cvault" ? h("a", { href: `#/paper/${encodeURIComponent(m.key)}` }, m.title || m.key) : `${m.title || m.key} (in the intake queue)`, status === "possible" ? " (same first author within a year)." : "."));
    }
    if (paper.cands?.length) {
      const filled = new Set(paper.filled || []);
      // Only a value the current device has a field for can be applied. A quality factor in a qubit abstract is the qubit's Q.
      const useKey = st.dev === "resonator" ? { Qi: "Qi", Qi_SP: "Qi" } : { T1: "T1", T2E: "T2E", T2R: "T2R" };
      const nameOf = c => (c.quantity === "Qi" && st.dev !== "resonator" ? "Q" : B.METRICS[c.quantity]?.label || c.quantity);
      boxes.push(h("div.bm-cands", {}, h("span.small.muted", {}, "Read from the abstract, please check:"),
        paper.cands.map(c => h(useKey[c.quantity] ? "button.chip" : "span.chip", { type: useKey[c.quantity] ? "button" : null, title: c.snippet, "aria-pressed": filled.has(c) ? "true" : "false",
          onclick: useKey[c.quantity] ? () => { st[useKey[c.quantity]] = String(+c.value.toPrecision(5)); st.unit = "us"; paper.filled = [...(paper.filled || []).filter(x => x.quantity !== c.quantity), c]; pushToForm(); drawPaper(); update(); } : null },
        `${nameOf(c)} ${c.qualifier}${c.unit ? phN(c.value, 3) + " " + c.unit : phSci(c.value)}${c.statistic ? ` (${c.statistic})` : ""}`))));
    } else if (meta?.abstract) boxes.push(h("p.small.muted", {}, "The abstract states no coherence value that could be read automatically. Type them from the paper."));
    // The watch reads arXiv titles and abstracts, so its verdict means nothing for a DOI or an empty abstract.
    const watch = meta && kind === "arxiv" && meta.abstract ? B.watchVerdict(meta) : null;
    if (watch) boxes.push(h("p.small.muted", {}, h("b", {}, "Weekly arXiv watch: "), watch.listed === "top" ? "this paper's title and abstract match its keywords, so it would be listed with a suggest link." : watch.listed === "collapsed" ? "it would be listed by title only, in a folded section, because its title and abstract have none of the words and numbers the watch ranks by." : "it would be dropped, because the title and abstract name no superconducting circuit."));
    if (status === "new" || status === "possible" || status === "likely") {
      const fieldData = (paper.filled || []).map(c => `${B.METRICS[c.quantity]?.label || c.quantity} ${c.qualifier}${c.unit ? phN(c.value, 3) + " " + c.unit : phSci(c.value)}`).join(", ");
      const url = issueURL("suggest-paper.yml", { identifier: ui.id.value.trim(), data: fieldData ? `The abstract states ${fieldData}.` : "", notes: "Sent from the Benchmark page." }, `Suggest: ${kind === "doi" ? "doi:" : "arXiv:"}${id}`);
      const go = h("a.button", { href: url, target: "_blank", rel: "noopener", onclick: e => {
        const gate = B.allow("suggest", limitOf("suggest"), Date.now());
        if (!gate.ok) { e.preventDefault(); toast(`This browser has sent ${B.LIMITS.suggest.perDay} suggestions today. Please try again in ${bmRetry(gate.retryMs)}.`); return; }
        saveLimit("suggest", gate.history);
      } }, "Suggest this paper");
      // A probable duplicate or an off-topic paper takes one extra, deliberate step before it can be suggested.
      const offTopic = watch?.listed === "no", mustConfirm = status !== "new" || offTopic;
      const confirmBox = mustConfirm ? h("label.small.bm-confirm", {}, h("input", { type: "checkbox", onchange: e => { actions.hidden = !e.target.checked; } }), status !== "new" ? " I checked, and this is a different paper" : " This paper does report superconducting circuit data") : null;
      const actions = h("div.actions", { hidden: mustConfirm }, go, h("a.button.secondary", { href: mailtoURL(`Coherence Vault paper suggestion: ${id}`, { Paper: ui.id.value.trim(), "Data it reports": fieldData }) }, "Email it instead"));
      boxes.push(status === "new" ? h("p.small", {}, h("b", {}, "Not in Coherence Vault yet. "), "Suggesting it opens a pre-filled GitHub issue for you to review. A curator reads the paper before any number enters the database.") : null, confirmBox, actions);
    }
    paperBox.replaceChildren(notice(status === "new" ? ".ok" : "", ...boxes.filter(Boolean)));
  }

  // -------------------------------------------------------------- the results
  function inputs() {
    const unit = st.unit === "ms" ? 1e3 : 1;
    const read = (k, f) => { const p = B.parseValues(st[k], f); return { ...p, sum: B.summarize(p.values) }; };
    const out = { T1: read("T1", unit), T2E: read("T2E", unit), T2R: read("T2R", unit), Qi_SP: read("Qi", 1), f: read("f", 1) };
    const f01 = out.f.values[0];
    const qs = f01 ? out.T1.values.map(t => QVCompare.qFromT1(t, f01)) : [];
    out.Q = { values: qs, bad: [], sum: B.summarize(qs), computed: true };
    out.f01 = f01;
    return out;
  }

  function update() {
    setParams(B.encodeState(st, thisYear));
    draw();
  }

  function draw() {
    const I = inputs(), D = BM_DEVICES[st.dev];
    const available = D.metrics.filter(m => I[m].sum);
    const metric = available.includes(st.metric) ? st.metric : available[0] || null;
    const M = B.METRICS[metric || D.metrics[0]], shownMetric = metric || D.metrics[0];
    const entries = bmEntries(shownMetric, st.dev, st.paper);
    const trendMode = st.mode === "typical" ? "typical" : "best";
    const value = metric ? B.valueForMode(I[metric].sum, st.mode) : null;
    const groups = B.cohorts(entries, st.mode, { noun: D.noun, metal: st.metal, substrate: st.sub, year: st.year });
    const main0 = groups[0], s0 = value ? B.standing(value, main0.list) : null;
    const sections = [];
    if (metric) sections.push(verdict(I, metric, M, value, groups, s0, D));
    else { announce.textContent = ""; sections.push(h("div.notice.bm-empty", {}, h("p", {}, h("b", {}, "Type a value above, or try an example. "), "Everything below updates as you type."), h("p.small.muted", {}, "Until then, this is the state of the field."))); }
    if (metric) sections.push(...compareSection(value, M, groups, I[metric]), ...closestSection(value, M, main0.list), ...takeSection(value, M, main0.list));
    sections.push(...yearSection(value, M, shownMetric, trendMode, D, entries));
    if (shownMetric !== "Q" && shownMetric !== "Qi_SP") sections.push(...lawSection(shownMetric, D, trendMode));
    sections.push(...logSection());
    sections.push(howSection(M, entries));
    res.replaceChildren(...sections.filter(Boolean));
    QVSel.paint(res);
  }

  const modeNote = () => `Compared with ${BM_MODES[st.mode].field}.`;
  function verdict(I, metric, M, value, groups, s0, D) {
    const sum = I[metric].sum;
    const line = () => {
      if (!s0.enough) return `Coherence Vault holds only ${s0.n} ${D.noun} ${s0.n === 1 ? "paper" : "papers"} with this quantity, too few to rank against.`;
      return `Better than ${B.percentText(s0.better, s0.above, s0.below)} % of ${s0.n} ${st.mode === "each" ? `stored ${D.noun}s` : `${D.noun} papers`}`;
    };
    const rec = B.recordUntil(value, groups[0].list);
    const recText = !rec ? "" : rec.kind === "above" ? `Above every value stored for this group. The largest is ${bmValueText(rec.top.value, M)} (${sourceLabel(rec.top.citekey)}). Coherence Vault holds ${QV.sources.length} papers, not the whole literature, so check before calling it a record.`
      : rec.kind === "tie" ? `Equal to the largest stored value (${sourceLabel(rec.top.citekey)}).`
        : rec.kind === "until" ? `It would have led this group until ${rec.year}, when ${sourceLabel(rec.by.citekey)} reached ${bmValueText(rec.by.value, M)}.`
          : "Even the earliest stored value in this group is higher.";
    const trendFit = bmFits(metric, st.dev, st.mode === "typical" ? "typical" : "best", st.paper).rows.find(r => r.era === "Every year" && r.kind === "Every paper")?.fit;
    const trendText = trendFit ? `The trend of ${BM_MODES[st.mode === "typical" ? "typical" : "best"].field} gives ${bmValueText(trendFit.at(st.year), M)} for ${st.year}, so this is ${phN(value / trendFit.at(st.year), 2)} times the trend.` : "";

    const T1 = I.T1.sum && B.valueForMode(I.T1.sum, st.mode), T2E = I.T2E.sum && B.valueForMode(I.T2E.sum, st.mode), T2R = I.T2R.sum && B.valueForMode(I.T2R.sum, st.mode);
    const t1Field = BM_DEVICES[st.dev].metrics.includes("T1") ? Math.max(...bmEntries("T1", st.dev, st.paper).map(e => e.value), 0) : 0;
    const problems = B.checks({ T1, T2E, T2R, f01: I.f01, record: t1Field });
    ["T1", "T2E", "T2R", "f", "Qi_SP"].forEach(k => { if (I[k].bad?.length) problems.unshift({ level: "warn", text: `Could not read: ${I[k].bad.slice(0, 4).join(", ")}${I[k].bad.length > 4 ? " and more" : ""}.` }); if (I[k].truncated) problems.unshift({ level: "warn", text: `Only the first ${B.MAX_VALUES} values are used.` }); });
    const tiles = BM_DEVICES[st.dev].metrics.filter(m => I[m].sum).map(m => {
      const Mm = B.METRICS[m], val = B.valueForMode(I[m].sum, st.mode), s = B.standing(val, B.fieldFor(bmEntries(m, st.dev, st.paper), st.mode));
      return h("button.bm-tile", { type: "button", "aria-pressed": m === metric ? "true" : "false", title: `Benchmark ${Mm.long}`, onclick: () => { st.metric = m; update(); } },
        h("span", {}, Mm.label, I[m].computed ? " (computed)" : ""), h("b", {}, bmValueText(val, Mm)),
        h("small", {}, s.enough ? `better than ${B.percentText(s.better, s.above, s.below)} %` : `only ${s.n} stored`));
    });
    const extras = [];
    if (T1 && T2E) extras.push(`T2 echo / 2 T1 = ${phN(T2E / (2 * T1), 2)}. Tφ from echo = ${(t => (Number.isFinite(t) ? `${phN(t, 3)} µs` : "no measurable pure dephasing"))(QVPhysics.tphi(T1, T2E))}.`);
    if (sum.n > 1) extras.push(`${sum.n} values: best ${bmValueText(sum.best, M)}, median ${bmValueText(sum.median, M)}.`);
    if (metric === "Q") extras.push(`Q = 2π f01 T1 at ${phN(I.f01, 4)} GHz, computed from the numbers above.`);
    const summary = () => {
      const lines = [`${M.long}: ${bmValueText(value, M)} (${BM_MODES[st.mode].short}, ${D.noun}${st.metal ? ", " + st.metal : ""}${st.sub ? " on " + st.sub : ""}, ${st.year})`];
      groups.forEach(g => { const s = B.standing(value, g.list); if (s.enough) lines.push(`${g.label}: better than ${B.percentText(s.better, s.above, s.below)} % of ${s.n} (rank ${s.rank} of ${s.n + 1}), median ${bmValueText(s.median, M)}`); });
      if (recText) lines.push(recText);
      lines.push(`Coherence Vault benchmark, data commit ${QV.bundle.commit || "unknown"}, built ${QV.bundle.built}. ${modeNote()} Stored values are curated from papers and not yet all verified by a person.`, viewLink());
      return lines.join("\n");
    };
    const verified = QV.sources.filter(s => s.human_verified === "True").length;
    announce.textContent = `${M.long} ${bmValueText(value, M)}. ${line()}.`;
    return h("section.panel.bm-verdict", {},
      h("p.eyebrow", {}, `${M.long} · ${BM_MODES[st.mode].short} · ${D.noun}`),
      h("div.bm-headline", {}, h("strong", {}, bmValueText(value, M)), h("span", {}, line())),
      groups[0].list.length ? bmStrip(value, groups[0].list, M) : null,
      h("p.bm-facts", {}, s0.enough ? `Rank ${s0.rank} of ${s0.n + 1}, counting you. ` : "", recText, trendText ? ` ${trendText}` : ""),
      extras.length ? h("p.small.muted", {}, extras.join(" ")) : null,
      problems.map(p => h(`div.notice${p.level === "error" ? ".bm-bad" : ""}.bm-check`, { role: p.level === "error" ? "alert" : null }, p.text)),
      tiles.length > 1 ? h("div.bm-tiles", {}, tiles) : null,
      h("div.actions", {},
        h("button", { type: "button", onclick: async () => toast((await copyText(summary())) ? "Summary copied" : "Copy failed in this browser") }, "Copy summary"),
        h("button.secondary", { type: "button", onclick: async () => toast((await copyText(viewLink())) ? "Link copied. It carries your numbers." : "Copy failed in this browser") }, "Copy link"),
        h("button.secondary", { type: "button", onclick: () => saveLog(I, D) }, "Save to my log")),
      h("p.small.muted", {}, `${modeNote()} ${st.paper ? `${sourceLabel(st.paper)} is left out of the field. ` : ""}${verified} of ${QV.sources.length} papers have been checked by a person, so `, h("a", { href: "#/help" }, "read stored values as leads"), "."));
  }

  function compareSection(value, M, groups, input) {
    const rows = groups.map(g => {
      const s = B.standing(value, g.list);
      return h("tr", {},
        h("th", { scope: "row" }, g.label, h("small", {}, ` ${s.n} ${st.mode === "each" ? `from ${g.papers} papers` : s.n === 1 ? "paper" : "papers"}`)),
        h("td.bm-barcell", {}, s.enough ? h("div.bm-bar", { role: "img", "aria-label": `better than ${Math.round(s.better * 100)} percent` }, h("i", { style: `width:${(s.better * 100).toFixed(1)}%` }), h("b", {}, `${B.percentText(s.better, s.above, s.below)} %`)) : h("span.muted", {}, "too few to rank")),
        h("td", {}, s.enough ? `${s.rank} of ${s.n + 1}` : ""), h("td", {}, s.n ? bmValueText(s.median, M) : ""), h("td", {}, s.n ? bmValueText(s.best, M) : ""));
    });
    const field = groups[0].list.map(e => e.value);
    const steps = QVCompare.ecdfSteps(field);
    const layers = [{ type: "line", label: `${groups[0].label}`, color: "var(--series-other)", width: 2, points: steps }];
    if (input.sum.n > 1) layers.push({ type: "line", label: `Your ${input.sum.n} values`, color: "var(--accent)", width: 2.5, points: QVCompare.ecdfSteps(input.values) });
    layers.push({ type: "line", label: "You", color: "var(--accent)", dash: "5 4", width: 2, points: [{ x: value, y: 0 }, { x: value, y: 1 }] });
    return [h("h2", {}, "Against each group"),
      h("div.table-wrap", {}, h("table.bm-groups", {}, h("thead", {}, h("tr", {}, ["Group", "Better than", "Rank", "Median", "Best"].map(c => h("th", { scope: "col" }, c)))), h("tbody", {}, rows))),
      field.length > 1 ? plot({ layers, xlabel: `${M.label}${M.unit ? ` (${M.unit})` : ""}`, ylabel: "Fraction of the group at or below", logx: true, height: 280, aspect: 1080, zoom: false, legend: true, selectHint: false }) : null];
  }

  function closestSection(value, M, list) {
    const { above, below } = B.neighbours(value, list, 3);
    const rows = [...above.slice().reverse().map(e => ({ e, dir: "above" })), ...below.map(e => ({ e, dir: "below" }))];
    if (!rows.length) return [];
    return [h("h2", {}, "Closest published results"),
      table(rows.map(({ e, dir }) => ({ ...e, dir, text: bmValueText(e.value, M), ratio: e.value / value })), [
        ["citekey", "Paper", r => h("a", { href: `#/paper/${encodeURIComponent(r.citekey)}` }, sourceLabel(r.citekey))], ["text", "Value"], ["ratio", "Against you", r => `${phN(r.ratio, 2)}×`],
        ["statistic", "Statistic", r => r.how || words(r.statistic)], ["metal", "Metal"], ["substrate", "Substrate"], ["year", "Year"], ["location", "Where in the paper", r => r.location || ""], ["", "", r => pinButton(r.citekey, r.device)]], { selKey: r => selKey(r.citekey, r.device) })];
  }

  function takeSection(value, M, list) {
    const t = B.targets(value, list);
    if (!t.length) return [];
    return [h("h2", {}, "What it would take"), phStats(t.map(x => [bmValueText(x.target, M), x.reached ? `${x.label}: reached` : `${x.label}: ${phN(x.ratio, 2)}× your value`]))];
  }

  function yearSection(value, M, metric, trendMode, D, entries) {
    const list = B.fieldFor(entries, trendMode);
    if (!list.length) return [];
    const points = list.map(e => ({ x: e.year, y: e.value, e }));
    const fr = QVPhysics.frontier(points), years = list.map(e => e.year);
    const yMin = Math.min(...years, value ? st.year : Infinity), yMax = Math.max(...years, value ? st.year : -Infinity);
    const step = fr.flatMap((p, i) => [...(i ? [{ x: p.x, y: fr[i - 1].y }] : []), { x: p.x, y: p.y }]).concat([{ x: yMax, y: fr[fr.length - 1].y }]);
    const fits = bmFits(metric, st.dev, trendMode, st.paper);
    const allFit = fits.rows.find(r => r.era === "Every year" && r.kind === "Every paper")?.fit;
    const vals = list.map(e => e.value).concat(value ? [value] : []);
    const log = bmLog().filter(x => x.dev === st.dev).map(x => ({ x: bmDecimalYear(x.at), y: bmLogValue(x, metric), label: x.label })).filter(p => p.y > 0);
    const logVals = log.map(p => p.y);
    const ydomain = [Math.min(...vals, ...logVals) / 1.6, Math.max(...vals, ...logVals) * 3];
    const pts = list.map(e => ({ x: e.year, y: e.value, group: e.metal, sel: selKey(e.citekey, e.device),
      tip: `<b>${esc(sourceLabel(e.citekey))}</b><br>${esc(M.label)} ${esc(bmValueText(e.value, M))} (${esc(e.how || words(e.statistic))})<br>${esc(words(e.type))}, ${esc(e.metal)}${e.substrate !== "not stated" ? " on " + esc(e.substrate) : ""}` }));
    const anchor = fr.find(p => p.x === Math.min(...fr.map(q => q.x)));
    const canLaw = showLaw && metric !== "Q" && metric !== "Qi_SP" && anchor;
    const layers = [...phDotLayers(pts),
      { type: "line", label: "record so far", color: "var(--text)", width: 1.5, points: step },
      ...(allFit ? [{ type: "line", label: `trend: doubles every ${phN(allFit.years, 2)} years`, color: "var(--accent)", width: 2.5, dash: "6 4", points: [{ x: allFit.from, y: allFit.at(allFit.from) }, { x: yMax, y: allFit.at(yMax) }] }] : []),
      ...(canLaw ? [{ type: "line", label: "Schoelkopf's law, ×10 every 3 years", color: "var(--muted)", width: 1.5, dash: "2 3", points: Array.from({ length: 40 }, (_, i) => { const x = anchor.x + (yMax - anchor.x) * i / 39; return { x, y: B.lawAt(anchor, x) }; }).filter(p => p.y <= ydomain[1] * 4) }] : []),
      ...(log.length ? [{ type: "dots", label: "my log", color: "var(--accent)", hollow: true, r: 5, points: log.map(p => ({ x: p.x, y: p.y, tip: `<b>${esc(p.label || "Saved measurement")}</b><br>${esc(bmValueText(p.y, M))}` })) }] : []),
      ...(value ? [{ type: "dots", label: "you", color: "var(--accent)", r: 9, points: [{ x: st.year, y: value, tip: `<b>You</b><br>${esc(bmValueText(value, M))}, ${st.year}` }] }] : [])];
    const fig = plot({ layers, xlabel: "publication year", ylabel: `${trendMode === "typical" ? "median" : "best"} ${M.label} in the paper${M.unit ? ` (${M.unit})` : ""}`, logy: true, height: 430, aspect: 1080, xdomain: [yMin - 0.5, yMax + 0.5], ydomain, selectHint: false });
    const rows = B.byYear(list, value).reverse();
    return [h("h2", {}, "By year"),
      h("p", {}, `One dot per paper, using ${BM_MODES[trendMode].field} ${M.label}. A ${D.noun} measured today competes with the recent papers, so read a rank against the year it was made.`),
      fig,
      h("div.actions", {},
        metric !== "Q" && metric !== "Qi_SP" ? h("button.secondary", { type: "button", "aria-pressed": showLaw ? "true" : "false", onclick: () => { showLaw = !showLaw; draw(); } }, showLaw ? "Hide Schoelkopf's law" : "Show Schoelkopf's law") : null,
        h("button.secondary", { type: "button", onclick: e => {
          const svg = e.target.closest(".actions").previousElementSibling.querySelector("svg"), commit = QV.bundle.commit || "unknown";
          bmSavePNG(svg, `cvault-benchmark-${metric}.png`, svg.viewBox.baseVal.width < 700 ? `Coherence Vault benchmark, data commit ${commit}`
            : `Coherence Vault benchmark. Dots: ${BM_MODES[trendMode].field}. Solid: record so far. Dashed: trend.${canLaw ? " Dotted: Schoelkopf's law." : ""}${value ? " Large dot: this device." : ""} Data commit ${commit}.`);
        } }, "Save chart as image"),
        h("button.secondary", { type: "button", onclick: () => download(`cvault-benchmark-${metric}-by-year.csv`, toCSV(rows.map(r => ({ year: r.year, papers: r.n, median: r.median, best: r.best, record_so_far: r.record, you_over_record: r.ratio ?? "" })))) }, "Download table")),
      h("div.table-wrap.bm-years", {}, h("table", {}, h("thead", {}, h("tr", {}, ["Year", "Papers", "Median", "Best", "Record so far", ...(value ? ["You against the record"] : [])].map(c => h("th", { scope: "col" }, c)))),
        h("tbody", {}, rows.map(r => h("tr", {}, h("th", { scope: "row" }, r.year), h("td", {}, r.n), h("td", {}, bmValueText(r.median, M)), h("td", {}, bmValueText(r.best, M)), h("td", {}, bmValueText(r.record, M)), value ? h("td", {}, `${phN(r.ratio, 2)}×`) : null)))))];
  }

  function lawSection(metric, D, trendMode) {
    const M = B.METRICS[metric], rows = bmFits(metric, st.dev, trendMode, st.paper).rows;
    // The record path's slope is quoted alone. The interval and the verdict come from the every-paper fit, whose
    // bootstrap interval has its nominal coverage (a bootstrap of the record path does not, see fitGrowth).
    const all = rows.find(r => r.era === "Every year" && r.record)?.fit, every = rows.find(r => r.era === "Every year" && !r.record)?.fit;
    if (!all) return [];
    const v = B.lawVerdict(every);
    const yrs = x => (Number.isFinite(x) ? phN(x, 2) : "no growth");
    const lead = `In Coherence Vault the ${D.noun} ${M.label} record has grown tenfold every ${yrs(all.tenfold)} years from ${all.from} to ${all.to}.`;
    const fieldName = trendMode === "typical" ? "every paper's median" : "every paper's best value";
    const tail = every && v ? ` The trend of ${fieldName} is tenfold every ${yrs(every.tenfold)} years, with a 95 % interval of ${yrs(every.tenfoldCI[0])} to ${yrs(every.tenfoldCI[1])} years, which ${v === "consistent" ? "includes" : "excludes"} the law's three${v === "faster" ? " (faster than the law)" : ""}.` : "";
    const word = { slower: "slower than the law", consistent: "consistent with the law", faster: "faster than the law" };
    return [h("h2", {}, "Is Schoelkopf's law holding?"),
      h("p", {}, h("a", { href: BM_LAW_URL, target: "_blank", rel: "noopener" }, "Schoelkopf's law"), ` is the rule of thumb that decoherence times improve tenfold about every three years, which is a doubling every ${phN(Math.log10(2) * B.LAW_TENFOLD_YEARS, 2)} years. `, h("b", {}, lead + tail)),
      h("div.table-wrap", {}, h("table.bm-law", {}, h("thead", {}, h("tr", {}, ["Period", "Fitted to", "Points", "Doubles every (years)", "Tenfold every (years)", "95 % interval", "Against the law"].map(c => h("th", { scope: "col" }, c)))),
        h("tbody", {}, rows.filter(r => r.fit).map(r => h("tr", {}, h("th", { scope: "row" }, r.era), h("td", {}, r.kind === "Record path" ? "The record path" : `Every paper's ${trendMode === "typical" ? "median" : "best"}`), h("td", {}, r.fit.n), h("td", {}, yrs(r.fit.years)), h("td", {}, yrs(r.fit.tenfold)), h("td", {}, r.fit.tenfoldCI ? `${yrs(r.fit.tenfoldCI[0])} to ${yrs(r.fit.tenfoldCI[1])}` : r.record ? "not quoted" : ""), h("td", {}, word[B.lawVerdict(r.fit)] || (r.record ? "see the every-paper row" : ""))))))),
      phNote("Slopes are Theil-Sen fits of log(value) against publication year, and the intervals come from 200 bootstrap resamples of the papers, with a fixed seed. The record path gets no interval: almost every resample has the same few record papers on its path, so such an interval comes out far too narrow (on simulated fields it held the true rate only about a third of the time, against 95 % for the every-paper interval). Coherence Vault starts in 2011, after the earliest and fastest gains, and it is a curated set of papers. Therefore read this as the trend in this collection and not as a measurement of the whole field. The fits are computed on this page and never stored.")];
  }

  // -------------------------------------------------------------- my log (this browser only)
  const logValuesOf = (x, key, f) => QVBenchmark.parseValues(x[key], f).values;
  function bmLogValue(x, metric) {
    const f = x.unit === "ms" ? 1e3 : 1;
    let vals;
    if (metric === "Q") { const f01 = logValuesOf(x, "f", 1)[0]; vals = f01 ? logValuesOf(x, "T1", f).map(t => QVCompare.qFromT1(t, f01)) : []; }
    else if (metric === "Qi_SP") vals = logValuesOf(x, "Qi", 1);
    else vals = logValuesOf(x, metric, f);
    return B.valueForMode(B.summarize(vals), x.mode) || 0;
  }
  function saveLog(I, D) {
    const log = bmLog();
    log.unshift({ at: new Date().toISOString(), label: ui.label.value.trim().slice(0, 80), dev: st.dev, mode: st.mode, metal: st.metal, sub: st.sub, unit: st.unit, T1: st.T1, T2E: st.T2E, T2R: st.T2R, f: st.f, Qi: st.Qi, year: st.year });
    bmStore.set(BM_LOG_KEY, log.slice(0, BM_LOG_MAX));
    toast(`Saved to your log in this browser. ${D.label} entries appear on the chart.`);
    draw();
  }
  function logSection() {
    const log = bmLog();
    const remove = at => { bmStore.set(BM_LOG_KEY, bmLog().filter(x => x.at !== at)); draw(); };
    if (!log.length) return [h("h2", {}, "My log"), h("p.small.muted", {}, "Save a measurement and it stays here, in this browser only, and appears on the chart at the date you saved it. Useful for following a chip from cooldown to cooldown.")];
    const load = x => { Object.assign(st, { T1: x.T1, T2E: x.T2E, T2R: x.T2R, f: x.f, Qi: x.Qi, dev: x.dev, mode: x.mode, metal: x.metal, sub: x.sub, unit: x.unit, year: x.year, paper: "", id: "", metric: "" }); ui.id.value = ""; paper = null; paperBox.replaceChildren(); ui.label.value = x.label || ""; pushToForm(); update(); window.scrollTo({ top: 0, behavior: "smooth" }); };
    const rowsFor = log.map(x => {
      const metric = BM_DEVICES[x.dev].metrics[0], M = B.METRICS[metric], v = bmLogValue(x, metric);
      const s = v > 0 ? B.standing(v, B.fieldFor(bmEntries(metric, x.dev, ""), x.mode)) : { enough: false };
      return { ...x, when: x.at.slice(0, 10), device: BM_DEVICES[x.dev].label, what: v > 0 ? `${M.label} ${bmValueText(v, M)}` : "", standing: s.enough ? `better than ${B.percentText(s.better, s.above, s.below)} %` : "" };
    });
    return [h("h2", {}, "My log"),
      h("p.small.muted", {}, "Kept in this browser only. Clearing the browser's data removes it, so download anything worth keeping."),
      table(rowsFor, [["when", "Saved"], ["label", "Label"], ["device", "Device"], ["what", "Value"], ["standing", "Standing today"],
        ["", "", r => h("span.bm-rowbtns", {}, h("button.link", { type: "button", onclick: () => load(r) }, "Load"), h("button.link", { type: "button", "aria-label": `Delete ${r.label || r.when}`, onclick: () => remove(r.at) }, "Delete"))]], { limit: 20 }),
      h("div.actions", {},
        h("button.secondary", { type: "button", onclick: () => download("cvault-benchmark-log.csv", toCSV(rowsFor.map(({ at, label, device, mode, metal, sub, unit, T1, T2E, T2R, f, Qi, year }) => ({ saved: at, label, device, compared_as: mode, metal, substrate: sub, time_unit: unit, T1, T2_echo: T2E, T2_Ramsey: T2R, f01_GHz: f, Qi, year })))) }, "Download my log"),
        h("button.link", { type: "button", onclick: () => { if (confirm("Delete every saved measurement in this browser?")) { bmStore.set(BM_LOG_KEY, []); draw(); } } }, "Delete all"))];
  }

  function howSection(M, entries) {
    return h("details.bm-how", {}, h("summary", {}, "How this is computed"),
      h("p", {}, "The field holds current values at tier A or B only. Values given as a minimum, a bound, a fit parameter, or with \"<\" or \">\" are left out, because they do not state a measured level."),
      h("ul", {},
        h("li", {}, h("b", {}, "Best one"), " compares with the largest value of each paper, one per paper."),
        h("li", {}, h("b", {}, "Median of a chip"), " compares with each paper's best stated median or mean. A paper that states neither gets the median of its table when the table has at least three values, labelled as computed."),
        h("li", {}, h("b", {}, "Every device"), " compares with every individual device, using tables where they exist so nothing counts twice. Large processors therefore weigh more."),
        h("li", {}, "Better than counts a tie as half, and a group below ", B.MIN_N, " is shown without a percentile."),
        h("li", {}, "A pasted list is summarized by its largest value for Best one and by its median otherwise.")),
      h("p.small.muted", {}, `This comparison uses ${entries.length} values of ${M.label} from ${new Set(entries.map(e => e.citekey)).size} papers, from commit ${QV.bundle.commit || "unknown"}. A rank is analysis computed in your browser and is never stored.`));
  }

  // -------------------------------------------------------------- start
  drawSegs();
  const seededPaper = st.paper && QV.sourceMap[st.paper];
  if (seededPaper) showKnown(st.paper);
  else if (st.paper) st.paper = "";
  if (!seededPaper && st.id) {
    const [kind, id] = parseIdentifier(st.id);
    const hit = kind ? findWork(kind, id) : null;
    if (hit?.where === "cvault") showKnown(hit.entry.key);
    else if (hit?.where === "candidates") paperBox.replaceChildren(notice("", "Already in the intake queue as ", h("code", {}, hit.entry.key), ". ", h("a", { href: "#/tasks?tab=intake" }, "See the queue"), "."));
    else if (kind) paperBox.replaceChildren(notice("", `Not in Coherence Vault's lists. Press Look up to fetch ${kind === "arxiv" ? "arXiv:" : "doi:"}${id} and read its abstract.`));
  }
  draw();
});
