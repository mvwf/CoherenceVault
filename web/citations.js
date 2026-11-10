// Citations page (#/citations): which Q-Vault papers cite which, drawn as a graph, plus the most-cited list.
// Links come from data/build/qvault_citations.csv (scripts/citations.py, from OpenAlex and Semantic Scholar).
"use strict";

const CITE_PALETTE = ["#0072B2", "#E69F00", "#009E73", "#CC79A7", "#56B4E9", "#D55E00", "#8C6BB1", "#B8A000"];
const CITE_OTHER = "var(--series-other, #999)";

QV.citeGraph = null;
function citeGraph() {
  if (QV.citeGraph) return QV.citeGraph;
  const nodes = QV.sources.map(s => ({ key: s.citekey, group: s.pi_lab || s.last_author || "", year: +s.year || null }));
  const g = CitationEngine.build(nodes, QV.citations || []);
  g.index = new Map(g.nodes.map((v, i) => [v.key, i]));
  g.pos = CitationEngine.layout(g, { width: 1000, height: 760 });
  QV.citeGraph = g;
  return g;
}

const citeLink = key => h("a", { href: `#/paper/${encodeURIComponent(key)}` }, sourceLabel(key));

// The block on each paper page: what this paper cites inside Q-Vault, and which Q-Vault papers cite it.
function citeSection(key) {
  if (!(QV.citations || []).length) return [];
  const g = citeGraph();
  const i = g.index.get(key);
  if (i == null) return [];
  const v = g.nodes[i];
  const join = keys => keys.flatMap((k, n) => (n ? [", ", citeLink(k)] : [citeLink(k)]));
  const list = ids => {
    if (!ids.length) return h("span.muted", {}, "none in Q-Vault");
    const keys = ids.map(j => g.nodes[j].key).sort((a, b) => (QV.sourceMap[b]?.year || 0) - (QV.sourceMap[a]?.year || 0));
    if (keys.length <= 12) return h("span", {}, ...join(keys));
    return h("span", {}, ...join(keys.slice(0, 12)), " ",
      h("details", { style: "display:inline" }, h("summary", {}, `and ${keys.length - 12} more`), ...join(keys.slice(12))));
  };
  return [
    h("h2", {}, "Citations within Q-Vault"),
    h("dl.facts", {},
      fact(`Cited by ${v.citedBy.length}`, list(v.citedBy)),
      fact(`Cites ${v.cites.length}`, list(v.cites))),
    h("p", {}, h("a", { href: `#/citations?focus=${encodeURIComponent(key)}` }, "Show it in the citation graph"),
      h("small.muted", {}, " · links from OpenAlex and Semantic Scholar, only between papers in Q-Vault")),
  ];
}

route("citations", (main, _args, params) => {
  const g = citeGraph();
  const color = params.get("color") || "lab";
  const onlyLinked = params.get("all") !== "1";
  let focus = params.get("focus") || "";
  const labs = CitationEngine.topGroups(g.nodes, CITE_PALETTE.length);
  const labColor = Object.fromEntries(labs.map((l, i) => [l, CITE_PALETTE[i]]));
  const years = g.nodes.map(v => v.year).filter(Boolean);
  const [y0, y1] = [Math.min(...years), Math.max(...years)];
  const nodeColor = v => color === "year"
    ? (v.year ? `hsl(${220 - 200 * (v.year - y0) / Math.max(1, y1 - y0)}, 70%, 50%)` : CITE_OTHER)
    : (labColor[v.group] || CITE_OTHER);
  const linkedCount = g.nodes.filter(v => v.cites.length + v.citedBy.length).length;

  main.append(
    h("h1", {}, "Citations"),
    h("p.lede", {}, `Which papers in Q-Vault cite each other: ${g.edges.length} links among ${linkedCount} of ${g.nodes.length} papers. `,
      "An arrow runs from the citing paper to the cited one. Bigger dots are cited more often by other Q-Vault papers. ",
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
    : h("p.legend", {}, ...labs.flatMap(l => [h("span", { style: `color:${labColor[l]}` }, "●"), ` ${l} lab  `]),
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
    const t = svgEl("title", {}, `${sourceLabel(v.key)}\ncited by ${v.citedBy.length} Q-Vault papers, cites ${v.cites.length}`);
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
  main.append(h("h2", {}, "Most cited within Q-Vault"),
    table(rank.map(r => ({ ...r, label: r.key })), [
      ["label", "Paper", r => h("a", { href: `#/citations?focus=${encodeURIComponent(r.key)}` }, sourceLabel(r.key))],
      ["citedBy", "Cited by"], ["cites", "Cites"],
      ["", "", r => h("a", { href: `#/paper/${encodeURIComponent(r.key)}` }, "Open the paper")]]),
    h("p", {}, h("small.muted", {}, "Reference lists from ",
      h("a", { href: "https://openalex.org", target: "_blank", rel: "noopener" }, "OpenAlex"), " and ",
      h("a", { href: "https://www.semanticscholar.org", target: "_blank", rel: "noopener" }, "Semantic Scholar"),
      ". A link counts only when both papers are in Q-Vault. The table data/build/qvault_citations.csv says which index reported each link.")));
  if (focus && g.index.has(focus)) select(focus, true);
});
