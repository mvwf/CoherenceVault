// Coherence Vault website, the selection bar of the linked views (the selection itself is QVSel in charts.js).
// Devices selected in any chart, by dragging a box, shift-clicking a point or clicking a group's name, light up in
// every chart and table of the site. While a selection exists, this bar says what it holds and what can be done
// with it: list it, compare it, see its parameters, query it in SQL or download it.
"use strict";

const selDevices = () => QVSel.keys().map(k => QVCompare.parsePin(k)).filter(Boolean)
  .map(pn => ({ ...pn, key: selKey(pn.citekey, pn.device), d: QV.devices.find(d => d.citekey === pn.citekey && d.device_id === pn.device) || {} }));

function selectionSQL() {
  const keys = QVSel.keys().map(k => `'${k.replace(/'/g, "''")}'`).join(", ");
  return `SELECT * FROM parameters\nWHERE citekey || '~' || device_id IN (${keys})\nORDER BY citekey, device_id, label`;
}

function selectionCSV() {
  const keys = new Set(QVSel.keys());
  const params = QV.params.filter(r => keys.has(selKey(r.citekey, r.device_id)));
  if (params.length) download("cvault_selection_parameters.csv", toCSV(params));
  else download("cvault_selection_devices.csv", toCSV(QV.devices.filter(d => keys.has(selKey(d.citekey, d.device_id)))));
}

let selListOpen = false;
function drawSelectionBar() {
  let bar = document.getElementById("selbar");
  if (!bar) {
    bar = h("div.selbar", { id: "selbar", role: "region", "aria-label": "Selected devices" });
    document.body.append(bar);
  }
  const devs = selDevices();
  bar.hidden = !devs.length;
  document.body.classList.toggle("has-selbar", !!devs.length);
  if (!devs.length) { bar.replaceChildren(); return; }
  const papers = new Set(devs.map(d => d.citekey)).size;
  const list = selListOpen ? h("div.selbar-list", {}, h("ul", {}, devs.map(d => h("li", {},
    h("a", { href: `#/paper/${encodeURIComponent(d.citekey)}` }, `${sourceLabel(d.citekey)} · ${d.device}`),
    h("small.muted", {}, ` ${[words(d.d.type || ""), d.d.base_metal, d.d.substrate && "on " + niceMaterial(d.d.substrate)].filter(Boolean).join(" · ")}`),
    h("button.selbar-x", { type: "button", "aria-label": `Remove ${d.key} from the selection`, onclick: () => QVSel.remove(d.key) }, "×"))))) : null;
  bar.replaceChildren(list || "",
    h("div.selbar-row", {},
      // A device entry can hold many qubits or resonators, so the bar counts both.
      h("span.selbar-count", {}, h("i.selbar-dot"), h("b", {}, devs.length), ` device entr${devs.length === 1 ? "y" : "ies"}`,
        (() => { const n = QV.params.filter(r => QVSel.has(selKey(r.citekey, r.device_id))).length; return n ? ` (${n} qubit${n === 1 ? "" : "s"} or resonator${n === 1 ? "" : "s"})` : ""; })(),
        ` from ${papers} paper${papers === 1 ? "" : "s"} selected`),
      h("button.link", { type: "button", "aria-expanded": selListOpen ? "true" : "false", onclick: () => { selListOpen = !selListOpen; drawSelectionBar(); } }, selListOpen ? "Hide list" : "List"),
      h("button.link", { type: "button", title: `Pin ${devs.length > CMP_MAX ? `the first ${CMP_MAX}` : "these devices"} and open Compare`, onclick: () => {
        if (devs.length > CMP_MAX) toast(`Compare holds ${CMP_MAX} devices, so the first ${CMP_MAX} were pinned.`);
        go("compare", { pins: devs.slice(0, CMP_MAX).map(d => d.key).join(",") });
      } }, "Compare"),
      h("a", { href: "#/parameters?sel=1" }, "Parameters"),
      h("a", { href: `#/sql?q=${encodeURIComponent(selectionSQL())}` }, "SQL"),
      h("button.link", { type: "button", onclick: selectionCSV }, "CSV"),
      h("button.selbar-clear", { type: "button", title: "Clear the selection (Esc)", onclick: () => QVSel.clear() }, "Clear ×")));
}

// A link to the current view: the address already holds each page's filters, and the selection is added as qvsel.
function viewLink() {
  const url = new URL(location.href);
  const [path, query] = (url.hash || "#/").split("?");
  const q = new URLSearchParams(query || "");
  q.delete("qvsel");
  if (QVSel.size()) q.set("qvsel", QVSel.keys().join(","));
  url.hash = `${path}${[...q].length ? "?" + q : ""}`;
  return url.toString();
}
document.querySelector(".share")?.addEventListener("click", async () => {
  const sel = QVSel.size();
  toast((await copyText(viewLink())) ? `Link copied${sel ? `, with the ${sel} selected device${sel === 1 ? "" : "s"}` : ""}. It opens this view for anyone.` : "Copy failed, copy the address bar instead");
});
// A link with qvsel restores that selection and then drops it from the address. This runs before the page draws.
function absorbSelectionLink() {
  const [path, query] = location.hash.split("?");
  const q = new URLSearchParams(query || "");
  if (!q.has("qvsel")) return;
  QVSel.replace(q.get("qvsel").split(",").filter(Boolean));
  q.delete("qvsel");
  history.replaceState(null, "", `${path}${[...q].length ? "?" + q : ""}`);
}
absorbSelectionLink();
window.addEventListener("hashchange", absorbSelectionLink);

QVSel.onChange(drawSelectionBar);
window.addEventListener("hashchange", () => setTimeout(() => { drawSelectionBar(); QVSel.paint(); }, 0));
window.addEventListener("load", drawSelectionBar);
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && QVSel.size() && !e.target.closest("input, textarea, select, [contenteditable]")) QVSel.clear();
});

// The selection list closes when the page changes, so it never covers the next page's controls.
window.addEventListener("hashchange", () => { if (selListOpen) { selListOpen = false; drawSelectionBar(); } });
