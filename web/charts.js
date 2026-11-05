// Q-Vault website, charts. One SVG plotter for every chart on the site: the Explore scatter, the
// paper figures and the synthetic-data plots. Dots and error bars have hover tooltips, lines do not.
"use strict";

const SVGNS = "http://www.w3.org/2000/svg";
const SERIES_COLORS = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];

function svgEl(tag, attrs, text) {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
}

// Tick positions. Log axes get decades, plus 2 and 5 when the range is under two decades.
function axisTicks(lo, hi, log) {
  if (log) {
    const out = [];
    const span = hi - lo;
    const mult = span < 2 ? [1, 2, 5] : [1];
    for (let e = Math.floor(lo); e <= Math.ceil(hi); e++)
      for (const m of mult) { const v = Math.log10(m) + e; if (v >= lo && v <= hi) out.push(m * 10 ** e); }
    return out.length ? out : [10 ** ((lo + hi) / 2)];
  }
  const raw = (hi - lo) / 5 || 1, step = 10 ** Math.floor(Math.log10(raw));
  const k = [1, 2, 2.5, 5, 10].find(f => raw <= f * step) * step;
  const out = [];
  for (let v = Math.ceil(lo / k) * k; v <= hi + k * 1e-9; v += k) out.push(+v.toPrecision(12));
  return out;
}

function tickText(v) {
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e4 || a < 1e-3)) {
    const e = Math.floor(Math.log10(a)), m = +(v / 10 ** e).toPrecision(3);
    return m === 1 ? `10${superscript(e)}` : `${m}×10${superscript(e)}`;
  }
  return String(+v.toPrecision(6));
}
function superscript(n) { return String(n).replace(/[-0-9]/g, c => "⁻⁰¹²³⁴⁵⁶⁷⁸⁹"["-0123456789".indexOf(c)]); }

// plot({layers, xlabel, ylabel, logx, logy, height, legend, xticks})
//   layer: {type: "dots" | "line", points: [{x, y, err?, tip?, onclick?}], color, label, dash, hollow, r}
//   xticks: optional [[x, text], ...] for a categorical axis.
function plot({ layers, xlabel = "", ylabel = "", logx = false, logy = false, height = 300, legend = true, xticks = null, aspect = 720 }) {
  const box = h("figure.chart");
  layers = layers.map(l => ({ ...l, points: l.points.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y) && (!logx || p.x > 0) && (!logy || p.y > 0)) }));
  const all = layers.flatMap(l => l.points);
  if (!all.length) { box.append(h("p.muted", {}, "No points to plot.")); return box; }
  const W = aspect, H = height, m = { l: 62, r: 14, t: 10, b: 44 };
  const tx = logx ? Math.log10 : v => v, ty = logy ? Math.log10 : v => v;
  const xs = all.map(p => tx(p.x));
  const ys = all.flatMap(p => (p.err && !logy ? [p.y - p.err, p.y + p.err] : p.err && p.y - p.err > 0 ? [p.y - p.err, p.y + p.err] : [p.y])).map(ty);
  let [x0, x1] = [Math.min(...xs), Math.max(...xs)], [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  if (x1 === x0) { x0 -= logx ? 0.5 : Math.abs(x0) * 0.1 || 1; x1 += logx ? 0.5 : Math.abs(x1) * 0.1 || 1; }
  if (y1 === y0) { y0 -= logy ? 0.5 : Math.abs(y0) * 0.1 || 1; y1 += logy ? 0.5 : Math.abs(y1) * 0.1 || 1; }
  const padx = (x1 - x0) * 0.04, pady = (y1 - y0) * 0.08;
  x0 -= padx; x1 += padx; y0 -= pady; y1 += pady;
  const X = v => m.l + (tx(v) - x0) / (x1 - x0) * (W - m.l - m.r);
  const Y = v => H - m.b - (ty(v) - y0) / (y1 - y0) * (H - m.t - m.b);

  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${ylabel} against ${xlabel}` });
  for (const v of axisTicks(y0, y1, logy)) {
    svg.append(svgEl("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: "grid" }));
    svg.append(svgEl("text", { x: m.l - 8, y: Y(v) + 4, class: "tick", "text-anchor": "end" }, tickText(v)));
  }
  const xt = xticks || axisTicks(x0, x1, logx).map(v => [v, tickText(v)]);
  const minGap = 46;
  let last = -Infinity;
  for (const [v, text] of xt) {
    const px = X(v);
    if (px < m.l - 1 || px > W - m.r + 1 || px - last < minGap) continue;
    last = px;
    svg.append(svgEl("line", { x1: px, x2: px, y1: H - m.b, y2: H - m.b + 4, class: "axis" }));
    svg.append(svgEl("text", { x: px, y: H - m.b + 17, class: "tick", "text-anchor": "middle" }, text));
  }
  svg.append(svgEl("line", { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, class: "axis" }));
  svg.append(svgEl("text", { x: (W + m.l) / 2, y: H - 6, class: "label", "text-anchor": "middle" }, xlabel));
  svg.append(svgEl("text", { x: 14, y: (H - m.b + m.t) / 2, class: "label", "text-anchor": "middle", transform: `rotate(-90 14 ${(H - m.b + m.t) / 2})` }, ylabel));

  const tip = h("div.tooltip", { hidden: true });
  for (const l of layers) {
    const color = l.color || "var(--series-1)";
    if (l.type === "line") {
      const d = l.points.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join("");
      svg.append(svgEl("path", { d, class: "line", stroke: color, "stroke-dasharray": l.dash || null }));
      continue;
    }
    for (const p of l.points) {
      if (p.err) {
        const lo = logy ? Math.max(p.y - p.err, 10 ** y0) : p.y - p.err;
        svg.append(svgEl("line", { x1: X(p.x), x2: X(p.x), y1: Y(lo), y2: Y(p.y + p.err), class: "errbar", stroke: color }));
      }
      const c = svgEl("circle", { cx: X(p.x), cy: Y(p.y), r: l.r || 4.5, fill: l.hollow || p.hollow ? "var(--surface)" : color, stroke: color,
        class: `dot${l.hollow || p.hollow ? " hollow" : ""}${p.onclick ? " link" : ""}`, tabindex: p.tip ? 0 : null });
      if (p.tip) {
        const show = () => {
          tip.hidden = false;
          tip.innerHTML = p.tip;
          const r = box.getBoundingClientRect(), cr = c.getBoundingClientRect();
          tip.style.left = `${Math.max(0, Math.min(cr.left - r.left + 12, r.width - 270))}px`;
          tip.style.top = `${cr.top - r.top - 8}px`;
        };
        c.addEventListener("mouseenter", show);
        c.addEventListener("focus", show);
        c.addEventListener("mouseleave", () => { tip.hidden = true; });
        c.addEventListener("blur", () => { tip.hidden = true; });
      }
      if (p.onclick) { c.addEventListener("click", p.onclick); c.addEventListener("keydown", e => { if (e.key === "Enter") p.onclick(); }); }
      svg.append(c);
    }
  }
  box.append(svg, tip);
  const named = layers.filter(l => l.label);
  if (legend && named.length > 1)
    box.append(h("div.legend", {}, named.map(l => h("span", {},
      l.type === "line" ? h(`i.swatch-line${l.dash ? ".dashed" : ""}`, { style: `border-color:${l.color}` }) : h(`i${l.hollow ? ".hollow" : ""}`, { style: l.hollow ? `border-color:${l.color}` : `background:${l.color}` }),
      l.label))));
  return box;
}

// A scatter of grouped points. The three largest groups get colours, everything else is grey "Other",
// so the colours stay distinguishable. With `colors` (group -> colour), those groups keep their colour on every
// chart and the rest are "Other". `xticks` ([[x, label], ...]) turns x into categories.
function scatter(points, { xlabel, ylabel, logx = false, logy = true, height = 320, hollowLabel = "Tier D (abstract only)", colors = null, xticks = null } = {}) {
  const counts = {};
  points.forEach(p => { counts[p.group] = (counts[p.group] || 0) + 1; });
  const named = Object.keys(counts).filter(g => g && g !== "undefined" && g !== "not stated");
  const top = colors ? named.filter(g => colors[g]).sort((a, b) => Object.keys(colors).indexOf(a) - Object.keys(colors).indexOf(b))
    : named.sort((a, b) => counts[b] - counts[a] || a.localeCompare(b)).slice(0, 3);
  const colorOf = (g, i) => (colors ? colors[g] : SERIES_COLORS[i]);
  const layers = [];
  const others = points.filter(p => !top.includes(p.group));
  if (others.length) layers.push({ type: "dots", points: others, color: "var(--series-other)", label: top.length ? "Other" : (others[0].group || "") });
  top.forEach((g, i) => layers.push({ type: "dots", points: points.filter(p => p.group === g), color: colorOf(g, i), label: g }));
  const fig = plot({ layers, xlabel, ylabel, logx, logy, height, legend: false, xticks });
  if (layers.length > 1 || points.some(p => p.hollow))
    fig.append(h("div.legend", {}, layers.slice().reverse().map(l => h("span", {}, h("i", { style: `background:${l.color}` }), l.label)),
      points.some(p => p.hollow) ? h("span", {}, h("i.hollow"), hollowLabel) : null));
  return fig;
}

// Save the first chart inside `node` as a standalone SVG file: styles written into each element (so it looks the same
// outside the site), a title above, the legend and a source line below.
function downloadSVG(node, name, { title = "", footer = "" } = {}) {
  const svg = node.querySelector("svg");
  if (!svg) return;
  const copy = svg.cloneNode(true);
  const PROPS = ["fill", "stroke", "stroke-width", "stroke-dasharray", "opacity", "font-size", "font-family", "font-weight", "text-anchor"];
  const src = [svg, ...svg.querySelectorAll("*")], dst = [copy, ...copy.querySelectorAll("*")];
  src.forEach((el, i) => {
    const cs = getComputedStyle(el);
    dst[i].setAttribute("style", PROPS.map(pr => `${pr}:${cs.getPropertyValue(pr)}`).join(";"));
    dst[i].removeAttribute("class");
  });
  const vb = (svg.getAttribute("viewBox") || `0 0 ${svg.clientWidth} ${svg.clientHeight}`).split(/\s+/).map(Number);
  const [w, hgt] = [vb[2], vb[3]];
  const legend = [...node.querySelectorAll(".legend span")].map(s => ({ label: s.textContent, color: getComputedStyle(s.querySelector("i") || s).backgroundColor }));
  const out = document.createElementNS(SVGNS, "svg");
  out.setAttribute("xmlns", SVGNS);
  out.setAttribute("viewBox", `0 0 ${w} ${hgt + 86}`);
  out.setAttribute("width", w);
  out.setAttribute("height", hgt + 86);
  const ink = getComputedStyle(document.body).color, bg = getComputedStyle(document.body).backgroundColor;
  out.append(svgEl("rect", { x: 0, y: 0, width: w, height: hgt + 86, fill: bg }));
  out.append(svgEl("text", { x: 8, y: 20, "font-size": 15, "font-weight": 700, fill: ink, "font-family": "sans-serif" }, title));
  const g = svgEl("g", { transform: "translate(0,28)" });
  g.append(...copy.childNodes);
  out.append(g);
  let x = 8;
  legend.forEach(l => {
    out.append(svgEl("circle", { cx: x + 5, cy: hgt + 42, r: 5, fill: l.color }));
    out.append(svgEl("text", { x: x + 14, y: hgt + 46, "font-size": 12, fill: ink, "font-family": "sans-serif" }, l.label));
    x += 24 + l.label.length * 7;
  });
  // The source line wraps onto a second line, so a long link is not cut off at the edge.
  const per = Math.floor((w - 16) / 5.4);
  [footer.slice(0, per), footer.slice(per, 2 * per)].filter(Boolean).forEach((line, i) =>
    out.append(svgEl("text", { x: 8, y: hgt + 64 + i * 13, "font-size": 10, fill: ink, opacity: 0.7, "font-family": "sans-serif" }, line)));
  download(name, new XMLSerializer().serializeToString(out), "image/svg+xml");
}
