// Coherence Vault website, charts. One SVG plotter for every chart on the site: the Explore scatter, the
// paper figures and the synthetic-data plots. Dots and error bars have hover tooltips, lines do not.
"use strict";

const SVGNS = "http://www.w3.org/2000/svg";
const SERIES_COLORS = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];
// Common groups keep one colour on every chart of the site, whichever groups happen to be the largest on a page, so a
// reader moving between pages never sees Ta and Nb swap colours. Other groups take the colours left over, by size.
const FIXED_GROUP_COLORS = { Al: 0, Ta: 1, Nb: 2, Si: 0, sapphire: 1, transmon: 0, fluxonium: 1, "flux qubit": 2 };
function groupColors(top) {
  const used = new Set(), out = {};
  top.forEach(g => { const i = FIXED_GROUP_COLORS[g]; if (i != null && !used.has(i)) { out[g] = SERIES_COLORS[i]; used.add(i); } });
  const free = SERIES_COLORS.map((_, i) => i).filter(i => !used.has(i));
  top.forEach(g => { if (!out[g]) out[g] = SERIES_COLORS[free.shift() ?? 0]; });
  return out;
}
// Touch screens have no hover and no shift key: hints and readouts say "tap" there.
const QV_TOUCH = typeof matchMedia === "function" && matchMedia("(hover: none)").matches;

function svgEl(tag, attrs, text) {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
}

// Tick positions. Log axes get decades, plus 2 and 5 when the range is under two decades.
function axisTicks(lo, hi, log) {
  if (log && hi - lo < 0.5) {   // a zoomed log axis spanning less than half a decade: plain ticks inside the range
    return axisTicks(10 ** lo, 10 ** hi, false).filter(v => v > 0).map(v => Math.log10(v)).filter(v => v >= lo && v <= hi).map(v => 10 ** v);
  }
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
  const KEY = "qvault-selection";   // old qvault- name kept so saved selections survive the rename
  let set = new Set(), hover = null;
  try { set = new Set(JSON.parse(sessionStorage.getItem(KEY) || "[]")); } catch { /* storage blocked: the selection lasts for this page */ }
  const listeners = [];
  function paint(root = document) {
    const any = set.size > 0;
    root.querySelectorAll("[data-sel], [data-sel-many]").forEach(el => {
      // data-sel-many: an element standing for several devices (a paper's dot), lit when any of them is selected.
      const on = el.dataset.sel != null ? set.has(el.dataset.sel) : el.dataset.selMany.split(" ").some(k => set.has(k));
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
function enableBrush(svg, items, area, { onBox = null, onClick = null, zoomMode = () => false } = {}) {
  svg.classList.add("brushable");
  const toSvg = e => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  svg.addEventListener("pointerdown", e => {
    if (e.pointerType === "touch" || e.button !== 0 || e.target.closest(".dot, .hstrip-dot, a, .hstrip-label")) return;
    const a = toSvg(e);
    if (a.x < area.x0 || a.x > area.x1 || a.y < area.y0 || a.y > area.y1) return;
    e.preventDefault();
    const zoom = zoomMode();
    const rect = svgEl("rect", { class: `brush${zoom ? " zoom" : ""}`, x: a.x, y: a.y, width: 0, height: 0 });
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
      if (Math.abs(b.x - a.x) < 4 && Math.abs(b.y - a.y) < 4) { if (onClick) onClick(a, ev); return; }
      const [x0, x1, y0, y1] = [Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.y, b.y), Math.max(a.y, b.y)];
      if (zoom && onBox) { onBox({ x0, x1, y0, y1 }); return; }
      if (!items.length) return;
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
const SELECT_HINT = QV_TOUCH ? "Tap a point for its paper, Compare and Select."
  : "Click a point for its paper, Compare and Select. Drag a box on empty space to select many (shift adds). Click a legend entry to hide it.";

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

// plot({layers, xlabel, ylabel, logx, logy, height, legend, xticks, ...})
//   layer: {type: "dots" | "line" | "band", points: [{x, y, err?, tip?, onclick?, sel?, link?}], color, label, dash, hollow, r}
//     A band is a shaded rectangle spanning the x and y extent of its points (for example a stated range), opacity
//     `opacity` (default 0.2), drawn at least 2 px tall so a single value still shows.
//     An area is a shaded region between y and y2 of each point, along x (for example a model spread).
//   xticks: optional [[x, text], ...] for a categorical axis.
//   Interaction, all optional:
//     zoom      (default true when a layer has dots) drag a box in zoom mode to zoom in, double-click or Reset to zoom out
//     readout   (x, y) => extra text for the cursor readout; false turns the readout off
//     onPick    (x, y) => called on a click on the empty plot area, in data units
//     connect   (default true) hovering a point joins it to the other points of the same paper (p.link, or the
//               citekey of p.sel) with a thin line, so each paper's own trend shows inside a pooled cloud
//     xdomain, ydomain  fixed axis ranges [lo, hi] in data units, so a chart keeps its axes while its points change
//   The legend is interactive: hover an entry to highlight its layer, click a dot entry to hide or show it.
function plot(opts) {
  const { xlabel = "", ylabel = "", logx = false, logy = false, height = 300, legend = true, xticks = null, aspect = 720, selectHint = true,
    readout = null, onPick = null, connect = true, xdomain = null, ydomain = null } = opts;
  const box = h("figure.chart");
  const layers = opts.layers.map(l => ({ ...l, points: l.points.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y) && (!logx || p.x > 0) && (!logy || p.y > 0)) }));
  const all = layers.flatMap(l => l.points);
  if (!all.length) { box.append(h("p.muted", {}, "No points to plot.")); return box; }
  const shaded = l => l.type === "band" || l.type === "area";
  const hasDots = layers.some(l => l.type !== "line" && !shaded(l) && l.points.length);
  const zoomable = opts.zoom ?? (hasDots && !xticks);
  // On a phone the chart is drawn in a narrower coordinate box, so its text is not shrunk to a few pixels.
  const narrow = typeof innerWidth === "number" && innerWidth < 640;
  const W = narrow ? Math.min(aspect, 400) : aspect, H = height, m = { l: 62, r: 14, t: 10, b: 44 };
  const tx = logx ? Math.log10 : v => v, ty = logy ? Math.log10 : v => v;
  const ux = logx ? v => 10 ** v : v => v, uy = logy ? v => 10 ** v : v => v;
  // The full extent of the data, padded, in transformed units.
  const xs = all.map(p => tx(p.x));
  const ys = all.flatMap(p => (p.y2 != null && Number.isFinite(p.y2) ? [p.y2] : [])).map(ty).concat(all.flatMap(p => (p.err && !logy ? [p.y - p.err, p.y + p.err] : p.err && p.y - p.err > 0 ? [p.y - p.err, p.y + p.err] : [p.y])).map(ty));
  let [fx0, fx1] = [Math.min(...xs), Math.max(...xs)], [fy0, fy1] = [Math.min(...ys), Math.max(...ys)];
  if (fx1 === fx0) { fx0 -= logx ? 0.5 : Math.abs(fx0) * 0.1 || 1; fx1 += logx ? 0.5 : Math.abs(fx1) * 0.1 || 1; }
  if (fy1 === fy0) { fy0 -= logy ? 0.5 : Math.abs(fy0) * 0.1 || 1; fy1 += logy ? 0.5 : Math.abs(fy1) * 0.1 || 1; }
  const padx = (fx1 - fx0) * 0.04, pady = (fy1 - fy0) * 0.08;
  const full = { x0: fx0 - padx, x1: fx1 + padx, y0: fy0 - pady, y1: fy1 + pady };
  if (xdomain) { full.x0 = tx(xdomain[0]); full.x1 = tx(xdomain[1]); }
  if (ydomain) { full.y0 = ty(ydomain[0]); full.y1 = ty(ydomain[1]); }
  const st = { dom: null, hidden: new Set(), zoomMode: false };
  const tip = h("div.tooltip", { hidden: true });
  const read = h("div.chart-readout", { hidden: true, "aria-hidden": "true" });
  const tools = h("div.chart-tools");

  function draw() {
    const { x0, x1, y0, y1 } = st.dom || full;
    const X = v => m.l + (tx(v) - x0) / (x1 - x0) * (W - m.l - m.r);
    const Y = v => H - m.b - (ty(v) - y0) / (y1 - y0) * (H - m.t - m.b);
    const inside = p => tx(p.x) >= x0 && tx(p.x) <= x1 && ty(p.y) >= y0 && ty(p.y) <= y1;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${ylabel} against ${xlabel}` });
    const clipId = `clip${Math.random().toString(36).slice(2, 9)}`;
    const defs = svgEl("defs", {}), cp = svgEl("clipPath", { id: clipId });
    cp.append(svgEl("rect", { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b }));
    defs.append(cp); svg.append(defs);
    for (const v of axisTicks(y0, y1, logy)) {
      svg.append(svgEl("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: "grid" }));
      svg.append(svgEl("text", { x: m.l - 8, y: Y(v) + 4, class: "tick", "text-anchor": "end" }, tickText(v)));
    }
    const xt = xticks || axisTicks(x0, x1, logx).map(v => [v, tickText(v)]);
    let last = -Infinity;
    for (const [v, text] of xt) {
      const px = X(v);
      if (px < m.l - 1 || px > W - m.r + 1 || px - last < 46) continue;
      last = px;
      svg.append(svgEl("line", { x1: px, x2: px, y1: H - m.b, y2: H - m.b + 4, class: "axis" }));
      svg.append(svgEl("text", { x: px, y: H - m.b + 17, class: "tick", "text-anchor": "middle" }, text));
    }
    svg.append(svgEl("line", { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, class: "axis" }));
    svg.append(svgEl("text", { x: (W + m.l) / 2, y: H - 6, class: "label", "text-anchor": "middle" }, xlabel));
    svg.append(svgEl("text", { x: 14, y: (H - m.b + m.t) / 2, class: "label", "text-anchor": "middle", transform: `rotate(-90 14 ${(H - m.b + m.t) / 2})` }, ylabel));

    const plotArea = svgEl("g", { "clip-path": `url(#${clipId})` });
    const linkLayer = svgEl("g", { class: "link-layer" });
    svg.append(plotArea);
    // Points of each paper, for the hover link.
    const linkOf = p => p.link ?? (p.sel ? p.sel.split("~")[0] : null);
    const byLink = {};
    if (connect) layers.forEach((l, li) => { if (l.type !== "line" && !st.hidden.has(li)) l.points.forEach(p => { const k = linkOf(p); if (k) (byLink[k] ||= []).push(p); }); });
    const showLink = (p, color) => {
      linkLayer.replaceChildren();
      const k = linkOf(p), group = k && byLink[k];
      if (!group || group.length < 2 || group.length > 80) return;
      const s = group.slice().sort((a, b) => a.x - b.x || a.y - b.y);
      linkLayer.append(svgEl("path", { class: "link-path", stroke: color, d: s.map((q, i) => `${i ? "L" : "M"}${X(q.x).toFixed(1)},${Y(q.y).toFixed(1)}`).join("") }));
      s.forEach(q => linkLayer.append(svgEl("circle", { class: "link-ring", cx: X(q.x), cy: Y(q.y), r: 7, stroke: color })));
    };
    const selItems = [];
    layers.forEach((l, li) => {
      const g = svgEl("g", { class: `layer${st.hidden.has(li) ? " layer-hidden" : ""}`, "data-layer": li });
      plotArea.append(g);
      if (st.hidden.has(li)) return;
      const color = l.color || "var(--series-1)";
      if (l.type === "band") {
        if (!l.points.length) return;
        const bx = l.points.map(p => X(p.x)), by = l.points.map(p => Y(p.y)), y0b = Math.min(...by), hb = Math.max(...by) - y0b;
        g.append(svgEl("rect", { x: Math.min(...bx), y: hb < 2 ? y0b - 1 : y0b, width: Math.max(...bx) - Math.min(...bx), height: Math.max(hb, 2), fill: color, class: "band", style: `opacity:${l.opacity ?? 0.2}` }));
        return;
      }
      if (l.type === "area") {
        if (!l.points.length) return;
        const top = l.points.map(p => `${X(p.x).toFixed(1)},${Y(Math.max(p.y, p.y2)).toFixed(1)}`), bot = l.points.slice().reverse().map(p => `${X(p.x).toFixed(1)},${Y(Math.min(p.y, p.y2)).toFixed(1)}`);
        g.append(svgEl("polygon", { points: top.concat(bot).join(" "), fill: color, stroke: color, "stroke-width": 0.8, class: "area", style: `opacity:${l.opacity ?? 0.3}` }));
        return;
      }
      if (l.type === "line") {
        const d = l.points.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join("");
        g.append(svgEl("path", { d, class: "line", stroke: color, "stroke-dasharray": l.dash || null, style: l.width || l.opacity ? `stroke-width:${l.width || 2};opacity:${l.opacity ?? 1}` : null }));
        return;
      }
      for (const p of l.points) {
        if (!inside(p)) continue;
        if (p.err) {
          const lo = logy ? Math.max(p.y - p.err, 10 ** y0) : p.y - p.err;
          g.append(svgEl("line", { x1: X(p.x), x2: X(p.x), y1: Y(lo), y2: Y(p.y + p.err), class: "errbar", stroke: color }));
        }
        const c = svgEl("circle", { cx: X(p.x), cy: Y(p.y), r: l.r || 4.5, fill: l.hollow || p.hollow ? "var(--surface)" : color, stroke: color,
          class: `dot${l.hollow || p.hollow ? " hollow" : ""}${p.onclick ? " link" : ""}`, tabindex: p.tip ? 0 : null,
          // The stylesheet outlines filled dots in the surface colour, so a hollow dot sets its own outline colour.
          style: [l.hollow || p.hollow ? `stroke:${color}` : "", l.opacity != null ? `opacity:${l.opacity}` : ""].filter(Boolean).join(";") || null });
        const show = () => {
          if (connect) showLink(p, color);
          if (!p.tip) return;
          tip.hidden = false;
          tip.innerHTML = p.tip;
          const r = box.getBoundingClientRect(), cr = c.getBoundingClientRect();
          tip.style.left = `${Math.max(0, Math.min(cr.left - r.left + 12, r.width - Math.min(380, tip.offsetWidth || 270)))}px`;
          tip.style.top = `${cr.top - r.top - 8}px`;
        };
        const hide = () => { tip.hidden = true; linkLayer.replaceChildren(); };
        c.addEventListener("mouseenter", show);
        c.addEventListener("focus", show);
        c.addEventListener("mouseleave", hide);
        c.addEventListener("blur", hide);
        if (p.sel) { linkPoint(c, p.sel); selItems.push({ x: X(p.x), y: Y(p.y), key: p.sel }); pointClick(c, p.sel); c.classList.add("link"); c.setAttribute("tabindex", "0"); }
        else if (p.onclick) { c.addEventListener("click", p.onclick); c.addEventListener("keydown", e => { if (e.key === "Enter") p.onclick(); }); }
        g.append(c);
      }
    });
    plotArea.append(linkLayer);

    // Pixel -> data units.
    const area = { x0: m.l, x1: W - m.r, y0: m.t, y1: H - m.b };
    const dataAt = pt => ({ x: ux(x0 + (pt.x - m.l) / (W - m.l - m.r) * (x1 - x0)), y: uy(y0 + (H - m.b - pt.y) / (H - m.t - m.b) * (y1 - y0)) });
    if (selItems.length || zoomable || onPick)
      enableBrush(svg, selItems, area, {
        zoomMode: () => st.zoomMode,
        onBox: b => { st.dom = { x0: x0 + (b.x0 - m.l) / (W - m.l - m.r) * (x1 - x0), x1: x0 + (b.x1 - m.l) / (W - m.l - m.r) * (x1 - x0),
          y0: y0 + (H - m.b - b.y1) / (H - m.t - m.b) * (y1 - y0), y1: y0 + (H - m.b - b.y0) / (H - m.t - m.b) * (y1 - y0) }; draw(); window.QVUsage?.event(QVUsage.page(), "chart", { action: "zoom" }); },
        onClick: pt => { if (onPick && !st.zoomMode) { const d = dataAt(pt); onPick(d.x, d.y); window.QVUsage?.event(QVUsage.page(), "chart", { action: "pick" }); } },
      });
    if (zoomable) svg.addEventListener("dblclick", e => { if (!e.target.closest(".dot") && st.dom) { st.dom = null; draw(); } });
    // Cursor readout: a crosshair and the data values under the pointer.
    if (readout !== false) {
      const cross = svgEl("g", { class: "crosshair", style: "display:none" });
      const vx = svgEl("line", { y1: m.t, y2: H - m.b }), vy = svgEl("line", { x1: m.l, x2: W - m.r });
      cross.append(vx, vy); svg.append(cross);
      const toSvg = e => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      svg.addEventListener("pointermove", e => {
        if (e.pointerType === "touch") return;
        const pt = toSvg(e);
        if (pt.x < area.x0 || pt.x > area.x1 || pt.y < area.y0 || pt.y > area.y1) { cross.style.display = "none"; read.hidden = true; return; }
        cross.style.display = "";
        vx.setAttribute("x1", pt.x); vx.setAttribute("x2", pt.x); vy.setAttribute("y1", pt.y); vy.setAttribute("y2", pt.y);
        const d = dataAt(pt), extra = readout ? readout(d.x, d.y) : "";
        read.hidden = false;
        const unit = l => { const u = (l.match(/\(([^()]*)\)\s*$/) || [])[1]; return u && !/computed|stated/.test(u) ? ` ${u}` : ""; };
        const name = l => l.replace(/ \(.*$/, "");
        read.textContent = `${xticks ? "" : `${name(xlabel) || "x"} ${tickText(+d.x.toPrecision(3))}${unit(xlabel)} · `}${name(ylabel) || "y"} ${tickText(+d.y.toPrecision(3))}${unit(ylabel)}${extra ? " · " + extra : ""}`;
      });
      svg.addEventListener("pointerleave", () => { cross.style.display = "none"; read.hidden = true; });
    }
    if (onPick) svg.classList.add("pickable");
    svg.addEventListener("pointerdown", e => { if (!e.target.closest(".dot")) tip.hidden = true; });
    const old = box.querySelector("svg");
    if (old) old.replaceWith(svg); else box.prepend(svg);
    QVSel.paint(box);
    // Toolbar: zoom mode and reset.
    tools.replaceChildren(...[
      zoomable ? h("button.chart-tool", { type: "button", "aria-pressed": String(st.zoomMode), title: "Drag a box on the chart to zoom in. Double-click to zoom out.",
        onclick: () => { st.zoomMode = !st.zoomMode; svg.classList.toggle("zooming", st.zoomMode); draw(); } }, st.zoomMode ? "Zoom: on" : "Zoom") : null,
      st.dom ? h("button.chart-tool", { type: "button", onclick: () => { st.dom = null; draw(); } }, "Reset zoom") : null].filter(Boolean));
    svg.classList.toggle("zooming", st.zoomMode);
    return selItems.length;
  }

  const nSel = draw();
  box.append(tools, read, tip);
  if (nSel && aspect >= 700 && selectHint !== false) box.append(h("p.small.muted.select-hint", {}, SELECT_HINT));
  const named = layers.map((l, i) => ({ l, i })).filter(({ l }) => l.label);
  if (legend && named.length > 1)
    box.append(h("div.legend", {}, named.map(({ l, i }) => {
      const toggles = l.type !== "line" && !shaded(l);
      const el = h(toggles ? "button.legend-item" : "span.legend-item", toggles ? { type: "button", title: "Click to hide or show. Hover to highlight.", "aria-pressed": "true" } : {},
        l.type === "line" ? h(`i.swatch-line${l.dash ? ".dashed" : ""}`, { style: `border-color:${l.color}` }) :
          shaded(l) ? h("i.swatch-band", { style: `background:${l.color};opacity:${Math.min(1, 2 * (l.opacity ?? 0.2))}` }) : h(`i${l.hollow ? ".hollow" : ""}`, { style: l.hollow ? `border-color:${l.color}` : `background:${l.color}` }),
        l.label);
      el.addEventListener("mouseenter", () => { box.classList.add("dim-layers"); box.querySelector(`g.layer[data-layer="${i}"]`)?.classList.add("layer-hl"); });
      el.addEventListener("mouseleave", () => { box.classList.remove("dim-layers"); box.querySelectorAll("g.layer-hl").forEach(g => g.classList.remove("layer-hl")); });
      if (toggles) el.addEventListener("click", () => {
        if (st.hidden.has(i)) st.hidden.delete(i); else st.hidden.add(i);
        window.QVUsage?.event(QVUsage.page(), "chart", { action: "legend" });
        el.setAttribute("aria-pressed", String(!st.hidden.has(i)));
        draw();
        box.querySelector(`g.layer[data-layer="${i}"]`)?.classList.add("layer-hl");
      });
      return el;
    })));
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
  const colors = groupColors(top);
  top.forEach(g => layers.push({ type: "dots", points: points.filter(p => p.group === g), color: colors[g], label: g }));
  const fig = plot({ layers, xlabel, ylabel, logx, logy, height, legend: true });
  if (layers.length < 2 && !points.some(p => p.hollow)) return fig;
  if (layers.length < 2) fig.append(h("div.legend", {}, h("span", {}, h("i", { style: `background:${layers[0].color}` }), layers[0].label)));
  if (points.some(p => p.hollow)) fig.append(h("div.legend", {}, h("span", {}, h("i.hollow"), hollowLabel)));
  return fig;
}
