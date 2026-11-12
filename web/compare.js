// Coherence Vault website, the compare tray and the Compare page.
// Any device of any paper can be pinned (the "+ Compare" buttons on paper, parameter and figure pages, or a click on a
// point in an overlay). The Compare page puts the pinned devices side by side: their per-device values overlaid on
// shared axes, their circuit parameters and headline values, how they were designed and made, and how they were
// measured. Every number is a stored value. The two things computed here, medians or cumulative fractions of plotted
// values and the Q <-> T1 conversion with the paper's own qubit frequency, are labelled as such and never stored.
"use strict";

const CMP_COLORS = [1, 2, 3, 4, 5, 6].map(i => `var(--series-${i})`);
const CMP_MAX = 6;
const TRAY_KEY = "qvault-compare";   // the pins of this viewer (old qvault- key kept across the rename), kept in this browser only

QV.tray = (() => {
  try { return QVCompare.parsePins((JSON.parse(localStorage.getItem(TRAY_KEY) || "[]") || []).join(",")).slice(0, CMP_MAX); }
  catch { return []; }
})();

const pinOf = (key, dev) => QVCompare.pinId(key, dev);
const isPinned = (key, dev) => QV.tray.includes(pinOf(key, dev));
const deviceRow = (key, dev) => QV.devices.find(d => d.citekey === key && d.device_id === dev);
const pinLabel = (key, dev) => `${sourceLabel(key)} · ${dev}`;
const pinColor = (key, dev) => { const i = QV.tray.indexOf(pinOf(key, dev)); return i < 0 ? null : CMP_COLORS[i % CMP_COLORS.length]; };

function saveTray() {
  try { localStorage.setItem(TRAY_KEY, JSON.stringify(QV.tray)); } catch { /* private window: the tray lasts for this visit */ }
  updateTrayUI();
}

function togglePin(key, dev) {
  const id = pinOf(key, dev);
  if (QV.tray.includes(id)) QV.tray = QV.tray.filter(p => p !== id);
  else if (QV.tray.length >= CMP_MAX) { toast(`The compare tray holds ${CMP_MAX} devices. Remove one first.`); return false; }
  else QV.tray = [...QV.tray, id];
  saveTray();
  return true;
}

// A "+ Compare" button for one device. Every button on the page follows the tray (updateTrayUI).
function pinButton(key, dev) {
  const b = h("button.pin", { type: "button", "data-pin": pinOf(key, dev), onclick: e => { e.stopPropagation(); e.preventDefault(); togglePin(key, dev); } });
  syncPinButton(b);
  return b;
}
function syncPinButton(b) {
  const on = QV.tray.includes(b.dataset.pin);
  b.textContent = on ? "✓ Comparing" : "+ Compare";
  b.setAttribute("aria-pressed", on ? "true" : "false");
  b.title = on ? "Remove this device from the compare tray" : "Add this device to the compare tray";
}

// The floating tray button and the count on the nav link.
function updateTrayUI() {
  document.querySelectorAll("button.pin").forEach(syncPinButton);
  const n = QV.tray.length;
  const nav = document.querySelector('nav a[data-route="compare"]');
  const navLabel = nav?.querySelector("b") || nav;
  if (navLabel) navLabel.textContent = n ? `Compare (${n})` : "Compare";
  let pill = document.getElementById("tray-pill");
  if (!pill) {
    pill = h("a.tray-pill", { id: "tray-pill", href: "#/compare" });
    document.body.append(pill);
  }
  pill.textContent = `Compare ${n} device${n === 1 ? "" : "s"} →`;
  pill.hidden = !n || parseHash().name === "compare";
}
window.addEventListener("hashchange", updateTrayUI);
window.addEventListener("load", updateTrayUI);

// ------------------------------------------------------------------ data for the overlays

// The frequency a paper states for one qubit, for the Q <-> T1 conversion: the parameter sheet's f01 for the same
// label, else the mode frequency of the sub-device, else the frequency the value was measured at. Never estimated.
function statedFreq(p) {
  const row = p.label ? QV.params.find(r => r.citekey === p.citekey && r.device_id === p.device_id && r.label === p.label) : null;
  if (row && row.f01_GHz !== "") return { f: Number(row.f01_GHz), from: `f01 = ${fmt(row.f01_GHz, 4)} GHz from ${row.sources}` };
  if (p.mode_freq_GHz) return { f: Number(p.mode_freq_GHz), from: `mode frequency ${fmt(p.mode_freq_GHz, 4)} GHz` };
  if (p.freq_GHz) return { f: Number(p.freq_GHz), from: `measured at ${fmt(p.freq_GHz, 4)} GHz` };
  return null;
}

const CONVERTIBLE = ["T1", "Q"];
// Per-device values of quantity q, in its display unit, from the points that pass keep(). With convert on, a qubit's
// Q becomes T1 (or the reverse) when the paper gives that qubit's frequency and does not state the target quantity
// for the same qubit itself.
function overlayValues(q, convert, keep) {
  // Bounds ("> 1 ms") are not values: they are left out of the overlays and their statistics.
  const pts = QV.points.filter(p => p.kind === "per_device" && p.status === "current" && keep(p) && p.qualifier !== ">" && p.qualifier !== "<");
  const out = pts.filter(p => p.quantity === q).map(p => ({ p, v: QVCompare.toDisplay(q, Number(p.value_si)), group: `${p.citekey}|${p.device_id}|${p.series_id}` }));
  let skipped = 0;
  if (convert && CONVERTIBLE.includes(q)) {
    const other = q === "T1" ? "Q" : "T1";
    const have = new Set(out.filter(o => o.p.label).map(o => `${o.p.citekey}|${o.p.device_id}|${o.p.label}`));
    for (const p of pts.filter(p => p.quantity === other && QUBIT_TYPES().includes(p.type))) {
      if (p.label && have.has(`${p.citekey}|${p.device_id}|${p.label}`)) continue;
      const f = statedFreq(p);
      if (!f || !(f.f > 0)) { skipped++; continue; }
      const v = q === "T1" ? QVCompare.t1FromQ(Number(p.value_si), f.f) : QVCompare.qFromT1(Number(p.value_si) * 1e6, f.f);
      out.push({ p, v, conv: { from: other, freq: f }, group: `${p.citekey}|${p.device_id}|${p.series_id}` });
    }
  }
  return { values: out.filter(o => Number.isFinite(o.v) && o.v > 0), skipped };
}

// Headline (single) values of the pinned devices for quantity q, such as a stated median T1.
function headlineValues(q, pins) {
  return QV.meas.filter(m => m.quantity === q && pins.some(p => p.citekey === m.citekey && p.device === m.device_id) && m.value_si !== "")
    .map(m => ({ m, v: QVCompare.toDisplay(q, Number(m.value_si)) })).filter(o => o.v > 0);
}

function pointTip(o, q, unit, action) {
  const p = o.p;
  const val = `${fmt(o.v, 4)}${unit ? " " + unit : ""}`;
  return `<b>${esc(pinLabel(p.citekey, p.device_id))}${p.label ? " · " + esc(p.label) : ""}</b>` +
    `<br>${esc(words(p.type || ""))}${p.base_metal ? " · " + esc(p.base_metal) : ""}${p.substrate ? " on " + esc(p.substrate) : ""}` +
    `<table class="tip-table"><tr class="tip-hl"><th>${esc(q)}</th><td>${esc(val)}</td></tr>` +
    (o.conv ? `<tr><th>stated ${esc(o.conv.from)}</th><td>${esc(fmt(QVCompare.toDisplay(o.conv.from, Number(p.value_si)), 4))}${o.conv.from === "T1" ? " µs" : ""}</td></tr>` : "") +
    (p.statistic ? `<tr><th>statistic</th><td>${esc(words(p.statistic))}</td></tr>` : "") +
    (p.err ? `<tr><th>error</th><td>± ${esc(fmt(p.err))} ${esc(unitText(p.unit).replace(/[()]/g, ""))}</td></tr>` : "") +
    (p.temperature_mK ? `<tr><th>temperature</th><td>${esc(fmt(p.temperature_mK))} mK</td></tr>` : "") +
    `</table>` +
    (o.conv ? `<span class="tip-model">Converted with Q = 2πf·T1, ${esc(o.conv.freq.from)}</span><br><span class="tip-muted">computed here, not stored</span><br>` : "") +
    `<span class="tip-muted">Series ${esc(p.series_id)} · ${esc(p.data_location || "location not recorded")} · ${esc(p.source_version || "")}</span><br>` +
    `<span class="tip-muted">${esc(action)}</span>`;
}

// ------------------------------------------------------------------ the overlay charts

function overlaySection(pins, state, redraw) {
  const pinned = p => pins.some(x => x.citekey === p.citekey && x.device === p.device_id);
  const keep = state.scope === "all" ? () => true : pinned;
  const box = h("section.compare-overlay");

  // Quantities with per-device values or sweeps in scope, most common first.
  const counts = {};
  QV.points.filter(p => p.status === "current" && keep(p)).forEach(p => { counts[p.quantity] = (counts[p.quantity] || 0) + 1; });
  QV.meas.filter(m => pins.some(x => x.citekey === m.citekey && x.device === m.device_id)).forEach(m => { counts[m.quantity] = counts[m.quantity] || 0; });
  const qs = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b));
  if (!qs.length) return h("p.muted", {}, "None of the pinned devices has per-device values or curves stored yet. Their headline values are in the table below.");
  const q = qs.includes(state.q) ? state.q : (qs.includes("T1") ? "T1" : qs[0]);
  const unit = QVCompare.displayUnit(q);
  const ytext = `${q}${unit ? ` (${unit})` : ""}`;

  const chips = (name, opts, cur) => h("div.chips", { role: "group", "aria-label": name }, opts.map(([v, label, title]) =>
    h("button.chip", { type: "button", "aria-pressed": v === cur ? "true" : "false", title: title || null, onclick: () => { state[name] = v; redraw(); } }, label)));

  const controls = h("div.compare-controls", {},
    h("label", {}, "Quantity ", h("select", { onchange: e => { state.q = e.target.value; redraw(); } },
      qs.map(k => h("option", { value: k, selected: k === q }, `${k}${counts[k] ? ` (${counts[k]} values)` : " (headline only)"}`)))),
    chips("scope", [["pinned", "Pinned devices"], ["all", "Every paper", "Every paper's values in grey, the pinned devices in colour. Click a point to add its device to Compare."]], state.scope),
    chips("style", [["strip", "Strip", "One column per table or figure, every device a dot"], ["ecdf", "Cumulative", "Fraction of devices at or below each value"]], state.style),
    null);

  // The conversion is offered only when it adds values: a qubit whose paper states both Q and T1 is shown as stated.
  const converted = CONVERTIBLE.includes(q) ? overlayValues(q, true, keep) : null;
  const nAdded = converted ? converted.values.filter(o => o.conv).length : 0;
  if (nAdded) controls.append(chips("convert", [["", "As stated"], ["1", `Add ${q === "T1" ? "Q" : "T1"} converted to ${q} (+${nAdded})`,
    "Uses Q = 2πf·T1 with the frequency the same paper states for the same qubit. A qubit without a stated frequency, or whose paper already states this quantity for it, is left out."]], state.convert));
  const { values, skipped } = state.convert === "1" && nAdded ? converted : overlayValues(q, false, keep);
  const heads = state.scope === "all" || pins.length ? headlineValues(q, pins) : [];

  // Groups: one per stored table or figure (series) of a device, pinned devices first in tray order.
  const groups = {};
  values.forEach(o => { (groups[o.group] ||= { key: o.p.citekey, dev: o.p.device_id, sid: o.p.series_id, conv: !!o.conv, items: [] }).items.push(o); });
  const order = Object.values(groups).sort((a, b) => {
    const ia = QV.tray.indexOf(pinOf(a.key, a.dev)), ib = QV.tray.indexOf(pinOf(b.key, b.dev));
    if ((ia < 0) !== (ib < 0)) return ia < 0 ? 1 : -1;
    if (ia !== ib) return ia - ib;
    return QVCompare.median(a.items.map(o => o.v)) - QVCompare.median(b.items.map(o => o.v));
  });
  const all = [...values.map(o => o.v), ...heads.map(o => o.v)];
  const logy = all.length > 1 && Math.min(...all) > 0 && Math.max(...all) / Math.min(...all) > 30;
  const act = () => "Click for its paper, Compare and Select";
  const click = o => () => (state.scope === "all" && !isPinned(o.p.citekey, o.p.device_id) ? (togglePin(o.p.citekey, o.p.device_id), redraw()) : go(`paper/${o.p.citekey}`));

  let chart;
  if (!values.length && !heads.length) chart = h("p.muted", {}, `No ${q} values to plot in this scope.`);
  else if (state.style === "ecdf") {
    const layers = [];
    order.slice().reverse().forEach(g => {
      const color = pinColor(g.key, g.dev) || "var(--series-other)";
      const vs = g.items.map(o => o.v);
      const label = pinColor(g.key, g.dev) ? `${pinLabel(g.key, g.dev)} ${g.sid}` : null;
      const mine = !!pinColor(g.key, g.dev);
      layers.push({ type: "line", points: QVCompare.ecdfSteps(vs), color, dash: g.conv ? "4 3" : null, width: mine ? 2.4 : 1.2, opacity: mine ? 1 : 0.45 });
      const sorted = g.items.slice().sort((a, b) => a.v - b.v);
      layers.push({ type: "dots", color, label, r: mine ? 3.6 : 2.2, hollow: g.conv, opacity: mine ? 1 : 0.6,
        points: sorted.map((o, i) => ({ x: o.v, y: (i + 1) / sorted.length, tip: pointTip(o, q, unit, act(o)), onclick: click(o), sel: selKey(o.p.citekey, o.p.device_id) })) });
    });
    chart = plot({ layers, xlabel: ytext, ylabel: "fraction of devices at or below", logx: logy, height: 360, aspect: 900, legend: false });
  } else {
    const layers = [], ticks = [];
    let x = 0;
    order.forEach(g => {
      x += 1;
      const color = pinColor(g.key, g.dev) || "var(--series-other)";
      ticks.push([x, `${sourceLabel(g.key).replace(/\s+\d{4}\w?$/, "")} ${g.sid}`]);   // "Joshi S3", so the paper is named, not only the colour
      layers.push({ type: "dots", color, r: pinColor(g.key, g.dev) ? 4 : 2.6, hollow: g.conv, opacity: pinColor(g.key, g.dev) ? 1 : 0.6,
        points: g.items.map((o, i) => ({ x: x + QVCompare.jitter(i), y: o.v, err: Number(o.p.err_si) ? QVCompare.toDisplay(q, Number(o.p.err_si)) : 0,
          tip: pointTip(o, q, unit, act(o)), onclick: click(o), sel: selKey(o.p.citekey, o.p.device_id) })) });
      const med = QVCompare.median(g.items.map(o => o.v));
      if (g.items.length > 2) layers.push({ type: "line", color, points: [{ x: x - 0.38, y: med }, { x: x + 0.38, y: med }] });
    });
    // Headline values of each pinned device in a column of their own, hollow.
    pins.forEach(pn => {
      const hs = heads.filter(o => o.m.citekey === pn.citekey && o.m.device_id === pn.device);
      if (!hs.length) return;
      x += 1;
      ticks.push([x, `${pn.device} stated`]);
      layers.push({ type: "dots", color: pinColor(pn.citekey, pn.device), r: 5, hollow: true,
        points: hs.map((o, i) => ({ x: x + QVCompare.jitter(i, 0.2), y: o.v,
          tip: `<b>${esc(pinLabel(o.m.citekey, o.m.device_id))}</b><br>${esc(q)} = ${esc(fmt(o.v, 4))}${unit ? " " + esc(unit) : ""}` +
            `<br>${esc(words(o.m.statistic || "value"))}${o.m.qualifier ? ", " + esc(words(o.m.qualifier)) : ""}${o.m.n ? `, n = ${esc(o.m.n)}` : ""}` +
            `<br><span class="tip-muted">Headline value from ${esc(o.m.data_location)} · ${esc(o.m.source_version)}</span><br><span class="tip-muted">Click for options</span>`,
          onclick: () => go(`paper/${o.m.citekey}`), sel: selKey(o.m.citekey, o.m.device_id) })) });
    });
    chart = plot({ layers, xlabel: x <= 14 ? "device and table (S) or figure of the paper, colour as in the legend" : "tables and figures, pinned first, then sorted by median",
      ylabel: ytext, logy, height: 380, aspect: 900, legend: false, xticks: x <= 14 ? ticks : [] });
  }

  const legend = h("div.legend", {}, pins.map(pn => h("span", {}, h("i", { style: `background:${pinColor(pn.citekey, pn.device)}` }), pinLabel(pn.citekey, pn.device))),
    state.scope === "all" ? h("span", {}, h("i", { style: "background:var(--series-other)" }), "Other papers") : null,
    state.convert === "1" && nAdded ? h("span", {}, h("i.hollow"), `Converted from ${q === "T1" ? "Q" : "T1"}`) : null);
  const nPapers = new Set(values.map(o => o.p.citekey)).size;
  box.append(controls, chart, legend,
    h("p.small.muted", {}, `${values.length} per-device values from ${nPapers} paper${nPapers === 1 ? "" : "s"}${heads.length ? `, ${heads.length} headline values (hollow, own column)` : ""}. `,
      state.style === "strip" ? "Each column is one table or figure of a paper. Short lines mark the median of a column of three or more (computed here, not stored). " : "Steps are the cumulative fraction of the plotted values (computed here, not stored). ",
      skipped ? `${skipped} values were left out of the conversion because the paper does not state that qubit's frequency. ` : "",
      "Hover over a point for its source."));

  // Sweeps: curves of q against a swept variable, one chart per variable.
  const sweeps = QV.points.filter(p => p.kind === "sweep" && p.status === "current" && p.quantity === q && keep(p) && p.x !== "");
  const byVar = {};
  sweeps.forEach(p => (byVar[p.x_variable] ||= []).push(p));
  for (const [xv, ps] of Object.entries(byVar)) {
    const series = {};
    ps.forEach(p => (series[`${p.citekey}|${p.series_id}`] ||= []).push(p));
    const xs = ps.map(p => Number(p.x)), ys = ps.map(p => QVCompare.toDisplay(q, Number(p.value_si)));
    const lx = Math.min(...xs) > 0 && Math.max(...xs) / Math.min(...xs) > 100, ly = Math.min(...ys) > 0 && Math.max(...ys) / Math.min(...ys) > 30;
    const layers = Object.values(series).flatMap((sp, i) => {
      const color = pinColor(sp[0].citekey, sp[0].device_id) || (state.scope === "all" ? "var(--series-other)" : CMP_COLORS[i % CMP_COLORS.length]);
      const s = sp.slice().sort((a, b) => Number(a.x) - Number(b.x));
      const pts = s.map(p => ({ x: Number(p.x), y: QVCompare.toDisplay(q, Number(p.value_si)), err: Number(p.err_si) ? QVCompare.toDisplay(q, Number(p.err_si)) : 0,
        tip: `<b>${esc(pinLabel(p.citekey, p.device_id))}${p.label ? " · " + esc(p.label) : ""}</b><br>${esc(words(xv))} = ${esc(fmt(p.x))}${esc(unitText(p.x_unit))}<br>${esc(q)} = ${esc(fmt(QVCompare.toDisplay(q, Number(p.value_si)), 4))} ${esc(unit)}<br><span class="tip-muted">${esc(p.data_location)}</span>`,
        onclick: () => go(`paper/${p.citekey}`), sel: selKey(p.citekey, p.device_id) }));
      return [{ type: "line", points: pts, color }, { type: "dots", points: pts, color, r: 2.6, label: `${pinLabel(sp[0].citekey, sp[0].device_id)} ${sp[0].series_id}` }];
    });
    box.append(h("h3", {}, `${q} against ${words(xv)}`),
      plot({ layers, xlabel: `${words(xv)}${unitText(ps[0].x_unit)}`, ylabel: ytext, logx: lx, logy: ly, height: 320, aspect: 900 }),
      h("p.small.muted", {}, `${Object.keys(series).length} curve${Object.keys(series).length === 1 ? "" : "s"}, ${ps.length} points, replotted from the stored values.`));
  }
  return box;
}

// ------------------------------------------------------------------ side-by-side tables

// A table with one row per field and one column per pinned device. rows: [{label, values, group?, detail?}].
function sideTable(pins, rows, { onlyDiff = false, cols = null } = {}) {
  const heads = cols || pins.map(pn => ({ label: pinLabel(pn.citekey, pn.device), color: pinColor(pn.citekey, pn.device) }));
  const body = [];
  let group = null;
  rows.forEach(r => {
    const agree = QVCompare.agreement(r.values.map(v => (v && v.text != null ? v.text : v)));
    if (onlyDiff && agree === "same") return;
    if (r.group && r.group !== group) { group = r.group; body.push(h("tr.side-group", {}, h("th", { colspan: heads.length + 1, scope: "colgroup" }, group))); }
    body.push(h(`tr.side-${agree}`, {}, h("th", { scope: "row", title: r.title || null }, r.label),
      r.values.map(v => h(`td${r.detail ? ".side-detail" : ""}`, {}, v && v.node ? v.node : v === "" || v == null ? h("span.muted", {}, "·") : String(v)))));
  });
  if (!body.length) return h("p.muted", {}, onlyDiff ? "No differences among the stated values." : "Nothing stored.");
  return h("div.table-wrap.side-wrap", {}, h("table.side", {},
    h("thead", {}, h("tr", {}, h("th", {}, ""), heads.map(c => h("th", { scope: "col" }, c.color ? h("i.swatch", { style: `background:${c.color}` }) : null, c.label)))),
    h("tbody", {}, body)));
}

// Circuit parameters: one column per qubit or resonator when a device has at most four, else one summary column.
function paramCompare(pins) {
  const cols = [], data = [];
  pins.forEach(pn => {
    const rows = QV.params.filter(r => r.citekey === pn.citekey && r.device_id === pn.device);
    const color = pinColor(pn.citekey, pn.device);
    if (!rows.length) return;
    // Labels say what a column is: one qubit (with its label as the paper prints it) or the median of many.
    if (rows.length <= 4) rows.forEach(r => { cols.push({ label: `${pinLabel(pn.citekey, pn.device)} · ${r.label ? `qubit ${r.label}` : "device"} (one row)`, color }); data.push({ rows: [r], kind: "one" }); });
    else { cols.push({ label: `${pinLabel(pn.citekey, pn.device)} · median of ${rows.length} rows (range)`, color }); data.push({ rows, kind: "median" }); }
  });
  if (!cols.length) return h("p.muted", {}, "None of the pinned devices has circuit parameters stored yet.");
  const better = { T1_us: 1, T2R_us: 1, T2E_us: 1, Q_x: 1, Qi_SP_x: 1 };
  const rows = paramCols().filter(c => data.some(d => d.rows.some(r => r[c] !== ""))).map(c => {
    const nums = data.map(d => d.rows.map(r => r[c]).filter(v => v !== "").map(Number));
    const shown = nums.map(v => (!v.length ? null : v.length === 1 ? v[0] : QVCompare.median(v)));
    // Bold only compares like with like: medians with medians, or single rows with single rows. A median beside a single
    // qubit is not a fair "highest".
    const kinds = new Set(data.filter((d, i) => shown[i] != null).map(d => d.kind));
    const best = better[c] && kinds.size === 1 && shown.filter(v => v != null).length > 1 ? Math.max(...shown.filter(v => v != null)) : null;
    return { label: paramHead(c), title: PARAM_LABELS[c][2], values: nums.map((v, i) => {
      if (!v.length) return "";
      const text = v.length === 1 ? fmt(v[0], 4) : `${fmt(shown[i], 4)} (${fmt(Math.min(...v), 3)}–${fmt(Math.max(...v), 3)}, n = ${v.length})`;
      return { text, node: shown[i] === best ? h("b", { title: "Highest of the pinned devices" }, text) : text };
    }) };
  });
  return h("div", {}, sideTable(pins, rows, { cols }),
    h("p.small.muted", {}, "Stored values from the parameter sheet. For a device with more than four qubits or resonators the median and range of its rows are shown (computed here). Bold marks the highest coherence among the columns, only when the columns are the same kind of number (all single rows, or all medians)."));
}

// Headline values: every stored single value of each pinned device, by quantity.
function headlineCompare(pins) {
  const ms = QV.meas.filter(m => pins.some(p => p.citekey === m.citekey && p.device === m.device_id));
  if (!ms.length) return h("p.muted", {}, "No headline values stored for the pinned devices.");
  const qn = {};
  ms.forEach(m => { qn[m.quantity] = (qn[m.quantity] || 0) + 1; });
  const rows = Object.keys(qn).sort((a, b) => qn[b] - qn[a] || a.localeCompare(b)).map(q => ({
    label: q, title: QV.vocab.quantities?.[q]?.meaning || "",
    values: pins.map(pn => {
      const own = ms.filter(m => m.quantity === q && m.citekey === pn.citekey && m.device_id === pn.device);
      if (!own.length) return "";
      const unit = QVCompare.displayUnit(q);
      const text = own.map(m => `${fmt(QVCompare.toDisplay(q, Number(m.value_si)), 4)}${unit ? " " + unit : ""}`).join("; ");
      return { text, node: h("div", {}, own.map(m => h("div.side-val", { title: `${m.data_location} · ${m.source_version}` },
        h("b", {}, `${m.qualifier === ">" ? "> " : m.qualifier === "<" ? "< " : m.qualifier === "~" ? "~ " : ""}${fmt(QVCompare.toDisplay(q, Number(m.value_si)), 4)}${unit ? " " + unit : ""}`),
        h("small.muted", {}, ` ${words(m.statistic || "")}${m.n ? `, n = ${m.n}` : ""}${m.temperature_mK ? `, ${fmt(m.temperature_mK)} mK` : ""}${m.photon_number ? `, n̄ = ${fmt(m.photon_number)}` : ""}`)))) };
    }) }));
  return h("div", {}, sideTable(pins, rows), h("p.small.muted", {}, "Hover over a value for where it is in the paper. Times in µs, frequencies in GHz, rates in MHz."));
}

// Design and fabrication, field by field, from the devices sheet.
const DESIGN_GROUPS = [
  ["Device", ["type", "architecture", "base_metal", "base_metal_phase", "substrate", "junction_stack", "junction_method", "n_devices", "device_notes"]],
  ["Qubit design", "qubit_"], ["Substrate", "fab_substrate_"], ["Base film", "fab_base_film_"], ["Patterning", "fab_patterning_"],
  ["Junction", "fab_junction_"], ["After patterning", "fab_post_treatment_"], ["Packaging", "fab_packaging_"], ["Facility", ["fab_facility", "fab_notes"]]];
const isDetailField = c => /(_details|_notes|^device_notes|_data_location|_source_version)$/.test(c);
function designCompare(pins, { onlyDiff, details }) {
  const devs = pins.map(pn => deviceRow(pn.citekey, pn.device) || {});
  const colsAll = Object.keys(devs.find(d => Object.keys(d).length) || QV.devices[0] || {});
  const rows = [];
  DESIGN_GROUPS.forEach(([group, spec]) => {
    const fields = Array.isArray(spec) ? spec : colsAll.filter(c => c.startsWith(spec));
    fields.filter(c => details || !isDetailField(c)).forEach(c => {
      const values = devs.map(d => {
        const v = d[c] ?? "";
        return v === "1" && !/_um$|_nm$|_C$|n_devices/.test(c) ? "yes" : v === "0" && !/_um$|_nm$|_C$/.test(c) ? "no" : words(v);
      });
      if (values.every(v => v === "")) return;
      const short = Array.isArray(spec) ? c.replace(/^fab_/, "") : c.slice(spec.length);
      rows.push({ group, label: fieldLabel(short), values, detail: isDetailField(c) });
    });
  });
  return sideTable(pins, rows, { onlyDiff });
}

// How each pinned device was measured: fridge, shielding and each line of its wiring, from the record.
function setupCompare(pins, { onlyDiff }) {
  const setups = pins.map(pn => ((QV.record(pn.citekey) || {}).setups || []).filter(w => !(w.devices || []).length || w.devices.includes(pn.device)));
  if (!setups.some(s => s.length)) return h("p.muted", {}, "No wiring is recorded for the pinned devices yet.");
  const join = (ws, fn) => ws.map(fn).filter(Boolean).join("; ");
  const rows = [
    { label: "Fridge", values: setups.map(ws => join(ws, w => w.fridge || "")) },
    { label: "Base temperature", values: setups.map(ws => join(ws, w => (w.base_temperature_mK != null ? `${fmt(w.base_temperature_mK)} mK` : ""))) },
    { label: "Shielding", values: setups.map(ws => join(ws, w => (w.shielding || []).map(words).join(", "))) },
  ];
  const roles = [...new Set(setups.flat().flatMap(w => (w.lines || []).map(l => l.role)))];
  const stageShort = s => (STAGE_LABEL[s] || s).replace("Mixing chamber", "MXC").replace("Room temp.", "RT").replace("Stage not stated", "?");
  roles.forEach(role => {
    rows.push({ group: `${ROLE_LABEL[role] || role} line`, label: "Parts, warm to cold", values: setups.map(ws => {
      const lines = ws.flatMap(w => (w.lines || []).filter(l => l.role === role));
      if (!lines.length) return "";
      const text = lines.map(l => (l.parts || []).map(p => `${stageShort(p.stage)} ${partText(p)}`).join(" → ")).join(" | ");
      return { text, node: h("div", {}, lines.map(l => h("div.side-chain", {}, (l.parts || []).map(p =>
        h(`span.side-part${p.optional ? ".optional" : ""}`, { title: `${partTitle(p)} at ${STAGE_LABEL[p.stage] || p.stage}` }, h("small", {}, stageShort(p.stage)), " ", partText(p)))))) };
    }) });
    rows.push({ group: `${ROLE_LABEL[role] || role} line`, label: "Σ attenuators (dB)", title: "Sum of the listed attenuators, computed here", values: setups.map(ws => {
      const lines = ws.flatMap(w => (w.lines || []).filter(l => l.role === role));
      return lines.length ? lines.map(l => fmt(lineAttenuation(l))).join(", ") : "";
    }) });
    rows.push({ group: `${ROLE_LABEL[role] || role} line`, label: "Stated total (dB)", values: setups.map(ws =>
      ws.flatMap(w => (w.lines || []).filter(l => l.role === role && l.stated_attenuation_dB != null)).map(l => fmt(l.stated_attenuation_dB)).join(", ")) });
    if (!OUTPUT_ROLES.includes(role)) rows.push({ group: `${ROLE_LABEL[role] || role} line`, label: "Thermal noise in Qublitz", title: "Open this line in the Qublitz Fridge Noise Explorer, which computes the thermal photons it lets through", values: setups.map(ws => {
      const links = ws.flatMap(w => (w.lines || []).filter(l => l.role === role).map(l => ({ l, q: QVCompare.qublitzFridge(l, w.base_temperature_mK) })));
      if (!links.length) return "";
      return { text: links.map(x => (x.q.exact ? "open this line" : "compare")).join(", "),
        node: h("div", {}, links.map(x => h("div", {}, h("a", { href: x.q.url, target: "_blank", rel: "noopener" }, x.q.exact ? "Open this line ↗" : "Compare with other labs ↗")))) };
    }) });
    if (OUTPUT_ROLES.includes(role)) rows.push({ group: `${ROLE_LABEL[role] || role} line`, label: "Amplifiers", values: setups.map(ws =>
      ws.flatMap(w => (w.lines || []).filter(l => l.role === role)).flatMap(l => (l.parts || []).filter(p => AMPS.includes(p.part)))
        .map(p => `${PART_SHORT[p.part] || p.part}${p.model ? " " + p.model : ""} (${stageShort(p.stage)})`).join(", ")) });
  });
  const drawings = h("details.side-drawings", {}, h("summary", {}, "Wiring drawings side by side"),
    h("div.side-draw-grid", {}, pins.map((pn, i) => h("figure", {},
      h("figcaption.small", {}, h("i.swatch", { style: `background:${pinColor(pn.citekey, pn.device)}` }), pinLabel(pn.citekey, pn.device)),
      setups[i].length ? setups[i].map(w => cryostatDiagram(w, { scale: 1, devices: Object.fromEntries(((QV.record(pn.citekey) || {}).devices || []).map(d => [d.id, d])) }))
        : h("p.muted", {}, "Not recorded.")))));
  return h("div", {}, sideTable(pins, rows, { onlyDiff }), drawings,
    h("p.small.muted", {}, "Parts listed warm to cold for input lines and from the sample up for output lines, as the record stores them. Hover over a part for its model and values. Faded parts are used in only some measurements."));
}

// ------------------------------------------------------------------ the page

function deviceOptions() {
  return QV.devices.map(d => ({ pin: pinOf(d.citekey, d.device_id),
    text: `${sourceLabel(d.citekey)} · ${d.device_id} · ${words(d.type)}${d.base_metal ? " · " + d.base_metal : ""}${d.substrate ? " on " + niceMaterial(d.substrate) : ""} (${d.citekey})` }));
}

// Ready-made comparisons, chosen from the data: the largest per-device T1 table of each of the three most common
// base metals, and two devices of one paper that each have a T1 table.
function suggestions() {
  const t1 = QV.points.filter(p => p.kind === "per_device" && p.quantity === "T1" && p.status === "current");
  const size = {};
  t1.forEach(p => { const k = pinOf(p.citekey, p.device_id); size[k] = (size[k] || 0) + 1; });
  const byMetal = {};
  Object.keys(size).forEach(k => { const pn = QVCompare.parsePin(k), d = deviceRow(pn.citekey, pn.device); const g = metalGroup(d?.base_metal);
    if (g !== "not stated" && (!byMetal[g] || size[k] > size[byMetal[g]])) byMetal[g] = k; });
  const metals = Object.keys(byMetal).sort((a, b) => size[byMetal[b]] - size[byMetal[a]]).slice(0, 3);
  const out = [];
  if (metals.length >= 2) out.push([`T1 by base metal: ${metals.join(", ")}`, metals.map(m => byMetal[m]), "T1"]);
  const perPaper = {};
  Object.keys(size).forEach(k => { const pn = QVCompare.parsePin(k); (perPaper[pn.citekey] ||= []).push(k); });
  const pair = Object.entries(perPaper).filter(([, ks]) => ks.length >= 2).sort((a, b) => b[1].length - a[1].length)[0];
  if (pair) out.push([`Two devices from one paper: ${sourceLabel(pair[0])}`, pair[1].slice(0, 3), "T1"]);
  const qBig = {};
  QV.points.filter(p => p.kind === "per_device" && p.quantity === "Q" && p.status === "current").forEach(p => { const k = pinOf(p.citekey, p.device_id); qBig[k] = (qBig[k] || 0) + 1; });
  const qTop = Object.keys(qBig).sort((a, b) => qBig[b] - qBig[a]).slice(0, 2);
  const t1Top = Object.keys(size).filter(k => !qTop.includes(k)).sort((a, b) => size[b] - size[a]).slice(0, 1);
  if (qTop.length && t1Top.length) out.push(["Qubit quality factors, with T1-only papers converted to Q", [...qTop, ...t1Top], "Q&convert=1"]);
  return out;
}

route("compare", (main, _args, params) => {
  if (params.has("pins")) { QV.tray = QVCompare.parsePins(params.get("pins")).slice(0, CMP_MAX); saveTray(); }
  const state = { q: params.get("q") || "", scope: params.get("scope") || "", style: params.get("style") || "strip", convert: params.get("convert") || "",
    diff: params.get("diff") === "1", details: params.get("details") === "1" };
  const body = h("div");
  const options = deviceOptions();
  const list = h("datalist", { id: "compare-devices" }, options.map(o => h("option", { value: o.text })));
  const adder = h("input.compare-add", { type: "search", list: "compare-devices", placeholder: "Add a device: type an author, a metal or a citekey", "aria-label": "Add a device to compare",
    onchange: e => { const o = options.find(x => x.text === e.target.value); if (o) { const pn = QVCompare.parsePin(o.pin); togglePin(pn.citekey, pn.device); e.target.value = ""; draw(); } } });

  const draw = () => {
    const pins = QV.tray.map(QVCompare.parsePin).filter(pn => pn && deviceRow(pn.citekey, pn.device));
    const scope = state.scope || (pins.length ? "pinned" : "all");
    const st = { ...state, scope };
    setParams({ pins: QV.tray.join(","), q: state.q, scope: state.scope, style: state.style === "strip" ? "" : state.style, convert: state.convert,
      diff: state.diff ? "1" : "", details: state.details ? "1" : "" });
    const redraw = () => { Object.assign(state, { q: st.q, scope: st.scope, style: st.style, convert: st.convert }); draw(); };
    const cards = h("div.tray-cards", {}, pins.map(pn => {
      const d = deviceRow(pn.citekey, pn.device), s = QV.sourceMap[pn.citekey] || {};
      const prow = QV.params.find(r => r.citekey === pn.citekey && r.device_id === pn.device);
      return h("article.tray-card", { style: `--pin:${pinColor(pn.citekey, pn.device)}` },
        h("button.tray-x", { type: "button", "aria-label": `Remove ${pinLabel(pn.citekey, pn.device)}`, title: "Remove from the tray", onclick: () => { togglePin(pn.citekey, pn.device); draw(); } }, "×"),
        h("h3", {}, h("a", { href: `#/paper/${encodeURIComponent(pn.citekey)}` }, sourceLabel(pn.citekey)), ` · ${pn.device}`),
        h("p.small.muted", {}, (s.title || "").slice(0, 90), (s.title || "").length > 90 ? "…" : ""),
        h("p.small", {}, [words(d.type), d.architecture, d.base_metal, d.substrate && "on " + niceMaterial(d.substrate), d.junction_stack].filter(Boolean).join(" · ")),
        h("p.small.tray-links", {},
          d.fab_substrate_material || d.fab_base_film_material || d.fab_junction_method ? h("a.chip", { href: `#/fablab?${new URLSearchParams({ key: pn.citekey, dev: pn.device })}` }, "Fab Lab") : null,
          prow ? levelsLink(prow) : null));
    }));
    const top = h("div.compare-top", {}, cards, h("div.compare-add-row", {}, adder, list,
      pins.length ? h("button.secondary", { type: "button", onclick: async () => toast((await copyText(location.href)) ? "Link copied. It opens this comparison for anyone." : "Copy failed, copy the address bar instead") }, "Copy link") : null,
      pins.length ? h("button.link", { type: "button", onclick: () => { QV.tray = []; saveTray(); draw(); } }, "Clear the tray") : null));

    const sugg = suggestions();
    const parts = [top];
    if (!pins.length) parts.push(h("div.panel.compare-empty", {},
      h("p", {}, "Pin devices with the ", h("b", {}, "+ Compare"), " buttons on paper, parameter and figure pages, add them with the box above, or click a grey point in the chart below. Up to six devices. Your pins stay in this browser, and ", h("b", {}, "Copy link"), " shares a comparison."),
      sugg.length ? h("p", {}, "Or start from one of these:") : null,
      h("ul", {}, sugg.map(([text, pins, q]) => h("li", {}, h("a", { href: `#/compare?pins=${pins.join(",")}&q=${q}` }, text))))));
    parts.push(h("h2", { id: "overlay" }, "Overlay"), overlaySection(pins, st, redraw));
    if (pins.length) {
      const toggles = h("div.chips", {},
        h("label.chip.check", {}, h("input", { type: "checkbox", checked: state.diff, onchange: e => { state.diff = e.target.checked; draw(); } }), " Only rows that differ"),
        h("label.chip.check", {}, h("input", { type: "checkbox", checked: state.details, onchange: e => { state.details = e.target.checked; draw(); } }), " Include the free-text details"));
      parts.push(
        h("h2", {}, "Circuit parameters"), paramCompare(pins),
        h("h2", {}, "Headline values"), headlineCompare(pins),
        h("div.section-head", {}, h("h2", { id: "design-fab" }, "Design and fabrication"), toggles),
        h("p.small.muted", {}, "Field by field, as each record states it. A highlighted row differs between the devices, a plain row agrees, and a faded row is stated for only one of them."),
        designCompare(pins, { onlyDiff: state.diff, details: state.details }),
        h("h2", {}, "Measurement setup"), setupCompare(pins, { onlyDiff: state.diff }));
    }
    body.replaceChildren(...parts);
  };

  main.append(h("h1", {}, "Compare"),
    h("p.lede", {}, "Put devices from different papers side by side: their values on one axis, their circuit parameters, how they were made and how they were measured. Every number is a stored value with its source."),
    HOWTO.compare(), body);
  draw();
});
