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

// ------------------------------------------------------------------ linked selection
// One selection of devices ("citekey~device", the same id as a compare pin) shared by every chart and table of the
// site. Any element with data-sel takes part: it lights up when its device is selected, fades when other devices are,
// and is outlined while the same device is hovered anywhere on the page. Kept in this browser tab only.
const QVSel = (() => {
  const KEY = "qvault-selection";
  let set = new Set(), hover = null;
  try { set = new Set(JSON.parse(sessionStorage.getItem(KEY) || "[]")); } catch { /* storage blocked: the selection lasts for this page */ }
  const listeners = [];
  function paint(root = document) {
    const any = set.size > 0;
    root.querySelectorAll("[data-sel]").forEach(el => {
      const on = set.has(el.dataset.sel);
      el.classList.toggle("sel-on", any && on);
      el.classList.toggle("sel-off", any && !on);
    });
  }
  function changed() {
    try { sessionStorage.setItem(KEY, JSON.stringify([...set])); } catch { /* see above */ }
    paint();
    listeners.forEach(f => f());
  }
  function setHover(k) {
    if (hover === k) return;
    document.querySelectorAll(".hov").forEach(e => e.classList.remove("hov"));
    hover = k;
    if (k) document.querySelectorAll(`[data-sel="${CSS.escape(k)}"]`).forEach(e => e.classList.add("hov"));
  }
  return {
    has: k => set.has(k), keys: () => [...set], size: () => set.size,
    replace(keys) { set = new Set(keys); changed(); },
    add(keys) { keys.forEach(k => set.add(k)); changed(); },
    // Toggle a group of keys: remove them when all are selected, else add them.
    toggle(keys) { if (keys.every(k => set.has(k))) keys.forEach(k => set.delete(k)); else keys.forEach(k => set.add(k)); changed(); },
    remove(k) { set.delete(k); changed(); },
    clear() { set.clear(); changed(); },
    paint, setHover, onChange: f => listeners.push(f),
  };
})();
const selKey = (citekey, device) => `${citekey}~${device}`;

// Drag a box on an SVG chart to select the devices of the points inside it (shift adds to the selection). A drag over
// empty space clears it. items: [{x, y, key}] in viewBox units, area: {x0, x1, y0, y1} the plotting area. Mouse and
// pen only, so a finger still scrolls the page.
function enableBrush(svg, items, area) {
  svg.classList.add("brushable");
  const toSvg = e => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  svg.addEventListener("pointerdown", e => {
    if (e.pointerType === "touch" || e.button !== 0 || e.target.closest(".dot, .hstrip-dot, a, .hstrip-label")) return;
    const a = toSvg(e);
    if (a.x < area.x0 || a.x > area.x1 || a.y < area.y0 || a.y > area.y1) return;
    e.preventDefault();
    const rect = svgEl("rect", { class: "brush", x: a.x, y: a.y, width: 0, height: 0 });
    svg.append(rect);
    svg.setPointerCapture(e.pointerId);
    let b = a;
    const move = ev => {
      b = toSvg(ev);
      rect.setAttribute("x", Math.min(a.x, b.x)); rect.setAttribute("y", Math.min(a.y, b.y));
      rect.setAttribute("width", Math.abs(b.x - a.x)); rect.setAttribute("height", Math.abs(b.y - a.y));
    };
    const up = ev => {
      svg.removeEventListener("pointermove", move);
      svg.removeEventListener("pointerup", up);
      rect.remove();
      if (Math.abs(b.x - a.x) < 4 && Math.abs(b.y - a.y) < 4) return;
      const [x0, x1, y0, y1] = [Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.y, b.y), Math.max(a.y, b.y)];
      const keys = [...new Set(items.filter(it => it.x >= x0 && it.x <= x1 && it.y >= y0 && it.y <= y1).map(it => it.key))];
      if (ev.shiftKey) QVSel.add(keys); else QVSel.replace(keys);
    };
    svg.addEventListener("pointermove", move);
    svg.addEventListener("pointerup", up);
  });
}
// Hover and modifier-click on one selectable point.
function linkPoint(el, key) {
  el.dataset.sel = key;
  el.addEventListener("mouseenter", () => QVSel.setHover(key));
  el.addEventListener("mouseleave", () => QVSel.setHover(null));
  el.addEventListener("focus", () => QVSel.setHover(key));
  el.addEventListener("blur", () => QVSel.setHover(null));
}
const SELECT_HINT = "Click a point for its paper, Compare and Select. Drag a box to select many (shift adds).";

// ------------------------------------------------------------------ point actions
// Every chart point that belongs to a device answers a click the same way: a small menu to open the paper, add the
// device to Compare, or select it (linked views). Shift-click selects directly and a drag selects a box.
let pointMenuEl = null;
function closePointMenu() { pointMenuEl?.remove(); pointMenuEl = null; }
function pointMenu(ev, key, anchor) {
  closePointMenu();
  const pn = QVCompare.parsePin(key);
  if (!pn) return;
  const d = QV.devices.find(x => x.citekey === pn.citekey && x.device_id === pn.device) || {};
  const item = (label, fn, attrs = {}) => h("button.pt-item", { type: "button", role: "menuitem", ...attrs, onclick: e => { e.stopPropagation(); fn(); closePointMenu(); } }, label);
  const pinned = QV.tray.includes(key), selected = QVSel.has(key);
  const menu = h("div.pt-menu", { role: "menu", "aria-label": `Actions for ${pn.citekey} ${pn.device}` },
    h("div.pt-head", {}, h("b", {}, `${sourceLabel(pn.citekey)} · ${pn.device}`),
      h("small", {}, [words(d.type || ""), d.base_metal, d.substrate && "on " + niceMaterial(d.substrate)].filter(Boolean).join(" · "))),
    item("Open the paper", () => go(`paper/${pn.citekey}`)),
    item(pinned ? "Remove from Compare" : "Add to Compare", () => { togglePin(pn.citekey, pn.device); toast(pinned ? "Removed from Compare" : "Added to Compare"); }),
    item(selected ? "Unselect" : "Select in every chart", () => QVSel.toggle([key])),
    QV.params.some(r => r.citekey === pn.citekey && r.device_id === pn.device) ? item("Its circuit parameters", () => { QVSel.add([key]); go("parameters", { sel: 1 }); }) : null);
  document.body.append(menu);
  const r = anchor?.getBoundingClientRect?.();
  const x = ev?.clientX || (r ? r.right : 100), y = ev?.clientY || (r ? r.bottom : 100);
  const w = menu.offsetWidth, hgt = menu.offsetHeight;
  menu.style.left = `${Math.max(8, Math.min(x + 6, innerWidth - w - 8))}px`;
  menu.style.top = `${y + hgt + 12 > innerHeight ? Math.max(8, y - hgt - 6) : y + 6}px`;
  pointMenuEl = menu;
  menu.querySelector(".pt-item")?.focus({ preventScroll: true });
  menu.addEventListener("keydown", e => {
    const items = [...menu.querySelectorAll(".pt-item")], i = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); closePointMenu(); anchor?.focus?.(); }
  });
}
document.addEventListener("pointerdown", e => { if (pointMenuEl && !pointMenuEl.contains(e.target)) closePointMenu(); });
window.addEventListener("scroll", closePointMenu, { passive: true });
window.addEventListener("hashchange", closePointMenu);
// Click handling of one chart point with a device: modifier-click selects, a plain click opens the menu.
function pointClick(el, key) {
  el.addEventListener("click", e => {
    e.stopPropagation();
    if (e.shiftKey || e.metaKey || e.ctrlKey) { QVSel.toggle([key]); return; }
    pointMenu(e.clientX || e.clientY ? e : null, key, el);
  });
  el.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pointMenu(null, key, el); } });
}

// plot({layers, xlabel, ylabel, logx, logy, height, legend, xticks})
//   layer: {type: "dots" | "line", points: [{x, y, err?, tip?, onclick?}], color, label, dash, hollow, r}
//   xticks: optional [[x, text], ...] for a categorical axis.
function plot({ layers, xlabel = "", ylabel = "", logx = false, logy = false, height = 300, legend = true, xticks = null, aspect = 720, selectHint = true }) {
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
  const selItems = [];
  for (const l of layers) {
    const color = l.color || "var(--series-1)";
    if (l.type === "line") {
      const d = l.points.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join("");
      svg.append(svgEl("path", { d, class: "line", stroke: color, "stroke-dasharray": l.dash || null, style: l.width || l.opacity ? `stroke-width:${l.width || 2};opacity:${l.opacity ?? 1}` : null }));
      continue;
    }
    for (const p of l.points) {
      if (p.err) {
        const lo = logy ? Math.max(p.y - p.err, 10 ** y0) : p.y - p.err;
        svg.append(svgEl("line", { x1: X(p.x), x2: X(p.x), y1: Y(lo), y2: Y(p.y + p.err), class: "errbar", stroke: color }));
      }
      const c = svgEl("circle", { cx: X(p.x), cy: Y(p.y), r: l.r || 4.5, fill: l.hollow || p.hollow ? "var(--surface)" : color, stroke: color,
        class: `dot${l.hollow || p.hollow ? " hollow" : ""}${p.onclick ? " link" : ""}`, tabindex: p.tip ? 0 : null,
        // The stylesheet outlines filled dots in the surface colour, so a hollow dot sets its own outline colour.
        style: [l.hollow || p.hollow ? `stroke:${color}` : "", l.opacity != null ? `opacity:${l.opacity}` : ""].filter(Boolean).join(";") || null });
      if (p.tip) {
        const show = () => {
          tip.hidden = false;
          tip.innerHTML = p.tip;
          const r = box.getBoundingClientRect(), cr = c.getBoundingClientRect();
          tip.style.left = `${Math.max(0, Math.min(cr.left - r.left + 12, r.width - Math.min(380, tip.offsetWidth || 270)))}px`;
          tip.style.top = `${cr.top - r.top - 8}px`;
        };
        c.addEventListener("mouseenter", show);
        c.addEventListener("focus", show);
        c.addEventListener("mouseleave", () => { tip.hidden = true; });
        c.addEventListener("blur", () => { tip.hidden = true; });
      }
      if (p.sel) { linkPoint(c, p.sel); selItems.push({ x: X(p.x), y: Y(p.y), key: p.sel }); }
      if (p.sel) { pointClick(c, p.sel); c.classList.add("link"); c.setAttribute("tabindex", "0"); }
      else if (p.onclick) { c.addEventListener("click", p.onclick); c.addEventListener("keydown", e => { if (e.key === "Enter") p.onclick(); }); }
      svg.append(c);
    }
  }
  box.append(svg, tip);
  if (selItems.length) {
    enableBrush(svg, selItems, { x0: m.l, x1: W - m.r, y0: m.t, y1: H - m.b });
    QVSel.paint(box);
    if (aspect >= 700 && selectHint !== false) box.append(h("p.small.muted.select-hint", {}, SELECT_HINT));
  }
  const named = layers.filter(l => l.label);
  if (legend && named.length > 1)
    box.append(h("div.legend", {}, named.map(l => h("span", {},
      l.type === "line" ? h(`i.swatch-line${l.dash ? ".dashed" : ""}`, { style: `border-color:${l.color}` }) : h(`i${l.hollow ? ".hollow" : ""}`, { style: l.hollow ? `border-color:${l.color}` : `background:${l.color}` }),
      l.label))));
  return box;
}

// A scatter of grouped points. The three largest groups get colours, everything else is grey "Other",
// so the colours stay distinguishable. Colour follows the group name, never its rank in a filtered view.
function scatter(points, { xlabel, ylabel, logx = false, logy = true, height = 320, hollowLabel = "Tier D (abstract only)" } = {}) {
  const counts = {};
  points.forEach(p => { counts[p.group] = (counts[p.group] || 0) + 1; });
  const top = Object.keys(counts).filter(g => g && g !== "undefined" && g !== "not stated").sort((a, b) => counts[b] - counts[a] || a.localeCompare(b)).slice(0, 3);
  const layers = [];
  const others = points.filter(p => !top.includes(p.group));
  if (others.length) layers.push({ type: "dots", points: others, color: "var(--series-other)", label: top.length ? "Other" : (others[0].group || "") });
  top.forEach((g, i) => layers.push({ type: "dots", points: points.filter(p => p.group === g), color: SERIES_COLORS[i], label: g }));
  const fig = plot({ layers, xlabel, ylabel, logx, logy, height, legend: false });
  if (layers.length > 1 || points.some(p => p.hollow))
    fig.append(h("div.legend", {}, layers.slice().reverse().map(l => h("span", {}, h("i", { style: `background:${l.color}` }), l.label)),
      points.some(p => p.hollow) ? h("span", {}, h("i.hollow"), hollowLabel) : null));
  return fig;
}
