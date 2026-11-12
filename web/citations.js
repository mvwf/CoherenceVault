// Citations page (#/citations): which Coherence Vault papers cite which, drawn as a graph, plus the most-cited list.
// Links come from data/build/cvault_citations.csv (scripts/citations.py, from OpenAlex and Semantic Scholar).
"use strict";

const CITE_PALETTE = ["#0072B2", "#E69F00", "#009E73", "#CC79A7", "#56B4E9", "#D55E00", "#8C6BB1", "#B8A000"];
const CITE_OTHER = "var(--series-other, #999)";
// Colour groups. Houck, de Leon and their joint papers share one colour that is always shown first: de Leon is PI of
// the MARQUIS grant, and the two Princeton labs hold some of the longest transmon T1s recorded.
const CITE_PINNED = ["Houck and de Leon"];
const CITE_PINNED_COLOR = { "Houck and de Leon": "#FF3B6B" };   // a colour no other lab uses
const citeGroup = s => { const lab = s.pi_lab || s.last_author || ""; return /\bde Leon\b|^Houck\b/.test(lab) ? "Houck and de Leon" : lab; };
const citeGroupName = gname => gname === "Houck and de Leon" ? "Houck and de Leon labs" : `${gname} lab`;
function citeLabColors(g) {
  const labs = CitationEngine.topGroups(g.nodes, CITE_PALETTE.length, CITE_PINNED);
  const free = [...CITE_PALETTE];
  return { labs, color: Object.fromEntries(labs.map(l => [l, CITE_PINNED_COLOR[l] || free.shift()])) };
}

QV.citeGraph = null;
function citeGraph() {
  if (QV.citeGraph) return QV.citeGraph;
  const nodes = QV.sources.map(s => ({ key: s.citekey, group: citeGroup(s), year: +s.year || null }));
  const g = CitationEngine.build(nodes, QV.citations || []);
  g.index = new Map(g.nodes.map((v, i) => [v.key, i]));
  g.pos = CitationEngine.layout(g, { width: 1000, height: 760 });
  QV.citeGraph = g;
  return g;
}

// Total citations in the literature: the larger of the OpenAlex and Semantic Scholar counts, with both on hover.
function citeTotal(key) {
  const r = (QV.citeCounts || {})[key];
  if (!r) return null;
  const a = r.openalex === "" ? null : +r.openalex, b = r.semanticscholar === "" ? null : +r.semanticscholar;
  const n = Math.max(a ?? -1, b ?? -1);
  return n < 0 ? null : { n, a, b, date: r.date };
}
function citeTotalCell(key) {
  const t = citeTotal(key);
  if (!t) return h("span.muted", {}, "–");
  return h("span", { title: `OpenAlex ${t.a ?? "n/a"}, Semantic Scholar ${t.b ?? "n/a"} (read ${t.date})` }, t.n.toLocaleString("en-US"));
}

// How many works the paper cites in total (the longest reference list in OpenAlex or Semantic Scholar).
function citeRefs(key) {
  const r = (QV.citeCounts || {})[key];
  return r && r.reference_count !== "" && r.reference_count != null ? +r.reference_count : null;
}
const citeRefsCell = key => citeRefs(key) == null ? h("span.muted", {}, "–") : h("span", {}, citeRefs(key).toLocaleString("en-US"));

const citeLink = key => h("a", { href: `#/paper/${encodeURIComponent(key)}` }, sourceLabel(key));

// The block on each paper page: what this paper cites inside Coherence Vault, and which Coherence Vault papers cite it.
function citeSection(key) {
  if (!(QV.citations || []).length) return [];
  const g = citeGraph();
  const i = g.index.get(key);
  if (i == null) return [];
  const v = g.nodes[i];
  const join = keys => keys.flatMap((k, n) => (n ? [", ", citeLink(k)] : [citeLink(k)]));
  const list = ids => {
    if (!ids.length) return h("span.muted", {}, "none in Coherence Vault");
    const keys = ids.map(j => g.nodes[j].key).sort((a, b) => (QV.sourceMap[b]?.year || 0) - (QV.sourceMap[a]?.year || 0));
    if (keys.length <= 12) return h("span", {}, ...join(keys));
    return h("span", {}, ...join(keys.slice(0, 12)), " ",
      h("details", { style: "display:inline" }, h("summary", {}, `and ${keys.length - 12} more`), ...join(keys.slice(12))));
  };
  const ego = citeEgoGraph(key);
  return [
    h("h2", {}, "Citations within Coherence Vault"),
    ...(ego && (v.cites.length + v.citedBy.length) ? [h("div.cite-ego-wrap", {}, ego)] : []),
    h("dl.facts", {},
      fact("Cited by", h("span", {}, h("strong", {}, citeTotal(key) ? citeTotalCell(key) : "–"), " papers in total, ",
        h("strong", {}, String(v.citedBy.length)), " of them in Coherence Vault",
        ...(citeTotal(key) ? [h("small.muted", {}, ` (larger of the OpenAlex and Semantic Scholar counts, read ${citeTotal(key).date})`)] : []))),
      fact("Cites", h("span", {}, h("strong", {}, citeRefsCell(key)), " papers in total, ",
        h("strong", {}, String(v.cites.length)), " of them in Coherence Vault",
        ...(citeRefs(key) != null ? [h("small.muted", {}, " (length of its reference list in OpenAlex or Semantic Scholar)")] : []))),
      fact(`Cited by in Coherence Vault`, list(v.citedBy)),
      fact(`Cites in Coherence Vault`, list(v.cites))),
    h("p", {}, h("a", { href: `#/citations?focus=${encodeURIComponent(key)}` }, "Show it in the citation graph"),
      h("small.muted", {}, " · links from OpenAlex and Semantic Scholar, only between papers in Coherence Vault")),
  ];
}

route("citations", (main, _args, params) => {
  const g = citeGraph();
  const color = params.get("color") || "lab";
  const onlyLinked = params.get("all") !== "1";
  let focus = params.get("focus") || "";
  const { labs, color: labColor } = citeLabColors(g);
  const years = g.nodes.map(v => v.year).filter(Boolean);
  const [y0, y1] = [Math.min(...years), Math.max(...years)];
  const nodeColor = v => color === "year"
    ? (v.year ? `hsl(${220 - 200 * (v.year - y0) / Math.max(1, y1 - y0)}, 70%, 50%)` : CITE_OTHER)
    : (labColor[v.group] || CITE_OTHER);
  const linkedCount = g.nodes.filter(v => v.cites.length + v.citedBy.length).length;

  main.append(
    h("h1", {}, "Citations"),
    h("p.lede", {}, `Which papers in Coherence Vault cite each other: ${g.edges.length} links among ${linkedCount} of ${g.nodes.length} papers. `,
      "An arrow runs from the citing paper to the cited one. Bigger dots are cited more often by other Coherence Vault papers. ",
      "Hover a dot to light up its links, click it to see them listed."),
  );
  if (!g.edges.length) {
    main.append(h("div.notice", {}, "No citation data in this build. Run scripts/citations.py, then build.py."));
    return;
  }

  // controls
  const search = h("input", { type: "search", placeholder: "Find a paper (author, year or citekey)", "aria-label": "Find a paper", list: "cite-keys", value: focus ? sourceLabel(focus) : "" });
  const dl = h("datalist", { id: "cite-keys" }, ...g.nodes.map(v => h("option", { value: sourceLabel(v.key) })));
  const byLabel = new Map(g.nodes.map(v => [sourceLabel(v.key).toLowerCase(), v.key]));
  search.addEventListener("change", () => {
    const q = search.value.trim().toLowerCase();
    const k = byLabel.get(q) || g.nodes.find(v => v.key === q || sourceLabel(v.key).toLowerCase().includes(q))?.key;
    if (k) select(k, true);
  });
  const colorSel = h("select", { "aria-label": "Colour dots by" },
    h("option", { value: "lab", selected: color === "lab" }, "Colour by lab"),
    h("option", { value: "year", selected: color === "year" }, "Colour by year"));
  colorSel.addEventListener("change", () => go("citations", { color: colorSel.value, ...(focus ? { focus } : {}), ...(onlyLinked ? {} : { all: "1" }) }));
  const allBox = h("input", { type: "checkbox", checked: !onlyLinked });
  allBox.addEventListener("change", () => go("citations", { color, ...(focus ? { focus } : {}), ...(allBox.checked ? { all: "1" } : {}) }));
  main.append(h("div.controls", {}, search, dl, colorSel, h("label.chip.check", {}, allBox, " Show papers with no links")));

  // legend
  const legend = color === "year"
    ? h("p.legend", {}, h("span", { style: `color:hsl(220,70%,50%)` }, "●"), ` ${y0} `, "→ ",
        h("span", { style: `color:hsl(20,70%,50%)` }, "●"), ` ${y1}`)
    : h("p.legend", {}, ...labs.flatMap(l => [h("span", { style: `color:${labColor[l]}` }, "●"), ` ${citeGroupName(l)}  `]),
        h("span", { style: `color:${CITE_OTHER}` }, "●"), " other labs");
  main.append(legend);

  // the graph
  const W = 1000, H = 760;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "cite-graph", role: "img",
    "aria-label": `Citation graph of ${linkedCount} papers. The list below the graph names the most cited ones.` });
  const view = svgEl("g", {});
  const defs = svgEl("defs", {});
  defs.innerHTML = `<marker id="cite-arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="currentColor"/></marker>`;
  svg.append(defs, view);
  const radius = v => 2.2 + 1.1 * Math.sqrt(v.citedBy.length);
  const edgeEls = g.edges.map(e => {
    const a = g.pos[e.a], b = g.pos[e.b], rb = radius(g.nodes[e.b]) + 1;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    const l = svgEl("line", { x1: a.x, y1: a.y, x2: b.x - dx / d * rb, y2: b.y - dy / d * rb, class: "cite-edge" });
    view.append(l);
    return l;
  });
  const nodeEls = g.nodes.map((v, i) => {
    if (onlyLinked && !(v.cites.length + v.citedBy.length)) return null;
    const p = g.pos[i];
    const c = svgEl("circle", { cx: p.x, cy: p.y, r: radius(v), fill: nodeColor(v), class: "cite-node", tabindex: 0,
      "aria-label": `${sourceLabel(v.key)}, cited by ${v.citedBy.length}, cites ${v.cites.length}` });
    const tot = citeTotal(v.key);
    const t = svgEl("title", {}, `${sourceLabel(v.key)}\ncited by ${v.citedBy.length} Coherence Vault papers${tot ? ` (${tot.n.toLocaleString("en-US")} citations in total)` : ""}, cites ${v.cites.length}${citeRefs(v.key) != null ? ` (${citeRefs(v.key)} references in total)` : ""}`);
    c.append(t);
    c.addEventListener("mouseenter", () => light(i));
    c.addEventListener("mouseleave", () => light(focus ? g.index.get(focus) : null));
    c.addEventListener("click", () => select(v.key, false));
    c.addEventListener("keydown", ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); select(v.key, false); } });
    view.append(c);
    return c;
  });

  function light(i) {
    svg.classList.toggle("has-focus", i != null);
    const near = new Set(i == null ? [] : [i, ...g.nodes[i].cites, ...g.nodes[i].citedBy]);
    nodeEls.forEach((c, j) => c && c.classList.toggle("near", near.has(j)));
    g.edges.forEach((e, n) => {
      const on = i != null && (e.a === i || e.b === i);
      edgeEls[n].classList.toggle("on", on);
      edgeEls[n].classList.toggle("out", on && e.a === i);
      edgeEls[n].setAttribute("marker-end", on ? "url(#cite-arrow)" : "");
    });
  }

  // pan and zoom (wheel, drag, pinch through the browser's own zoom), and buttons for keyboard users
  let tf = { k: 1, x: 0, y: 0 };
  const apply = () => view.setAttribute("transform", `translate(${tf.x},${tf.y}) scale(${tf.k})`);
  const toSvg = ev => { const r = svg.getBoundingClientRect(); return { x: (ev.clientX - r.left) * W / r.width, y: (ev.clientY - r.top) * H / r.height }; };
  svg.addEventListener("wheel", ev => {
    ev.preventDefault();
    const p = toSvg(ev), k2 = Math.max(0.5, Math.min(8, tf.k * (ev.deltaY < 0 ? 1.15 : 1 / 1.15)));
    tf = { k: k2, x: p.x - (p.x - tf.x) * k2 / tf.k, y: p.y - (p.y - tf.y) * k2 / tf.k }; apply();
  }, { passive: false });
  let drag = null;
  svg.addEventListener("pointerdown", ev => { if (ev.target.tagName !== "circle") { drag = { ...toSvg(ev), x0: tf.x, y0: tf.y }; svg.setPointerCapture(ev.pointerId); } });
  svg.addEventListener("pointermove", ev => { if (drag) { const p = toSvg(ev); tf.x = drag.x0 + p.x - drag.x; tf.y = drag.y0 + p.y - drag.y; apply(); } });
  svg.addEventListener("pointerup", () => { drag = null; });
  const zoomBy = f => { const k2 = Math.max(0.5, Math.min(8, tf.k * f)); tf = { k: k2, x: W / 2 - (W / 2 - tf.x) * k2 / tf.k, y: H / 2 - (H / 2 - tf.y) * k2 / tf.k }; apply(); };
  const zoomBar = h("div.cite-zoom", {},
    h("button.secondary", { onclick: () => zoomBy(1.4), "aria-label": "Zoom in" }, "+"),
    h("button.secondary", { onclick: () => zoomBy(1 / 1.4), "aria-label": "Zoom out" }, "−"),
    h("button.secondary", { onclick: () => { tf = { k: 1, x: 0, y: 0 }; apply(); } }, "Reset view"));

  const panel = h("div.cite-panel", {});
  function select(key, center) {
    focus = key;
    setParams({ color: color === "lab" ? "" : color, focus: key, all: onlyLinked ? "" : "1" });
    const i = g.index.get(key);
    light(i);
    if (center) {
      const p = g.pos[i];
      tf = { k: 2.5, x: W / 2 - p.x * 2.5, y: H / 2 - p.y * 2.5 }; apply();
    }
    search.value = sourceLabel(key);
    panel.replaceChildren(h("h3", {}, citeLink(key)),
      h("p", {}, plainBib(QV.bib.find(e => e.key === key)?.fields.title || QV.sourceMap[key]?.title || "")),
      ...citeSection(key).slice(1, 2));
  }

  main.append(h("div.cite-wrap", {}, svg, zoomBar), panel);

  // the most-cited list, also the text alternative to the picture
  const rank = CitationEngine.ranking(g, 15);
  main.append(h("h2", {}, "Most cited within Coherence Vault"),
    table(rank.map(r => ({ ...r, label: r.key })), [
      ["label", "Paper", r => h("a", { href: `#/citations?focus=${encodeURIComponent(r.key)}` }, sourceLabel(r.key))],
      ["citedBy", "Cited by in Coherence Vault"], ["total", "Total citations", r => citeTotalCell(r.key)], ["cites", "Cites in Coherence Vault"], ["refs", "Total references", r => citeRefsCell(r.key)],
      ["", "", r => h("a", { href: `#/paper/${encodeURIComponent(r.key)}` }, "Open the paper")]]),
    h("p", {}, h("small.muted", {}, "Reference lists from ",
      h("a", { href: "https://openalex.org", target: "_blank", rel: "noopener" }, "OpenAlex"), " and ",
      h("a", { href: "https://www.semanticscholar.org", target: "_blank", rel: "noopener" }, "Semantic Scholar"),
      ". A link counts only when both papers are in Coherence Vault. The table data/build/cvault_citations.csv says which index reported each link. ",
      "Total citations is the larger of the two indexes' counts on the date shown on hover, and total references is the length of the paper's longest reference list in either index (data/build/cvault_citation_counts.csv).")));
  if (focus && g.index.has(focus)) select(focus, true);
});

// A small, non-interactive picture of the whole graph (home page). Clicking it opens #/citations.
function citeMiniGraph({ width = 520, height = 300 } = {}) {
  const g = citeGraph();
  const { labs, color: labColor } = citeLabColors(g);
  const sx = width / 1000, sy = height / 760;
  const svg = svgEl("svg", { viewBox: `0 0 ${width} ${height}`, class: "cite-mini", role: "img",
    "aria-label": `Citation graph: ${g.edges.length} links among the papers in Coherence Vault. Opens the Citations page.` });
  for (const e of g.edges) {
    const a = g.pos[e.a], b = g.pos[e.b];
    svg.append(svgEl("line", { x1: a.x * sx, y1: a.y * sy, x2: b.x * sx, y2: b.y * sy, class: "cite-edge" }));
  }
  g.nodes.forEach((v, i) => {
    if (!(v.cites.length + v.citedBy.length)) return;
    const p = g.pos[i];
    svg.append(svgEl("circle", { cx: p.x * sx, cy: p.y * sy, r: 1.2 + 0.6 * Math.sqrt(v.citedBy.length), fill: labColor[v.group] || CITE_OTHER, class: "cite-node" }));
  });
  return h("a.cite-mini-link", { href: "#/citations", "aria-label": "Open the citation graph" }, svg);
}

// The paper's own neighbourhood: papers citing it on the left, papers it cites on the right, newest at the top.
function citeEgoGraph(key, { width = 760, rowH = 13, max = 10 } = {}) {
  const g = citeGraph();
  const i = g.index.get(key);
  if (i == null) return null;
  const v = g.nodes[i];
  const byYear = ids => ids.map(j => g.nodes[j]).sort((a, b) => (b.year || 0) - (a.year || 0));
  const left = byYear(v.citedBy), right = byYear(v.cites);
  const L = left.slice(0, max), R = right.slice(0, max);
  const rows = Math.max(L.length, R.length, 1);
  const height = Math.max(70, rows * rowH + 30 + ((left.length > max || right.length > max) ? 14 : 0));
  const cx = width / 2, cy = height / 2;
  const svg = svgEl("svg", { viewBox: `0 0 ${width} ${height}`, class: "cite-ego", role: "img",
    "aria-label": `${sourceLabel(key)} is cited by ${left.length} and cites ${right.length} papers in Coherence Vault` });
  const col = (list, x, anchor, dir) => list.forEach((u, n) => {
    const y = 15 + (n + 0.5) * (height - 30 - ((left.length > max || right.length > max) ? 14 : 0)) / list.length;
    svg.append(svgEl("path", { d: `M${dir < 0 ? x + 6 : cx + 8},${dir < 0 ? y : cy} C${cx + dir * 60},${dir < 0 ? y : cy} ${cx + dir * 60},${dir < 0 ? cy : y} ${dir < 0 ? cx - 8 : x - 6},${dir < 0 ? cy : y}`,
      class: "cite-ego-edge", "marker-end": "url(#cite-ego-arrow)" }));
    const a = svgEl("a", { href: `#/paper/${encodeURIComponent(u.key)}` });
    a.append(svgEl("circle", { cx: x, cy: y, r: 3.5, class: "cite-ego-dot", fill: citeLabColors(g).color[u.group] || CITE_OTHER }),
      svgEl("text", { x: x + (anchor === "end" ? -8 : 8), y: y + 3.5, "text-anchor": anchor, class: "cite-ego-label" }, sourceLabel(u.key)));
    svg.append(a);
  });
  const defs = svgEl("defs", {});
  defs.innerHTML = `<marker id="cite-ego-arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="currentColor"/></marker>`;
  svg.append(defs);
  col(L, 250, "end", -1);
  col(R, width - 250, "start", 1);
  svg.append(svgEl("circle", { cx, cy, r: 7, class: "cite-ego-me" }));
  svg.append(svgEl("text", { x: cx, y: cy - 12, "text-anchor": "middle", class: "cite-ego-me-label" }, sourceLabel(key)));
  svg.append(svgEl("text", { x: 250, y: 11, "text-anchor": "end", class: "cite-ego-head" }, `cited by ${left.length} in Coherence Vault${citeTotal(key) ? `, ${citeTotal(key).n.toLocaleString("en-US")} in total` : ""}`),
    svgEl("text", { x: width - 250, y: 11, "text-anchor": "start", class: "cite-ego-head" }, `cites ${right.length} in Coherence Vault${citeRefs(key) != null ? `, ${citeRefs(key).toLocaleString("en-US")} in total` : ""}`));
  if (left.length > max || right.length > max)
    svg.append(svgEl("text", { x: cx, y: height - 4, "text-anchor": "middle", class: "cite-ego-head" }, `newest ${max} on each side, all are listed below`));
  return svg;
}
