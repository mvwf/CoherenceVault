// Coherence Vault website, links into Qublitz (https://mvwf.github.io/qublitz/), the lab's teaching site. A stored qubit,
// resonator or cryostat setup can be opened in the matching Qublitz lab with its own numbers loaded: the Resonator Lab
// (f, Qi, Qc), the Virtual Qubit Lab (f01, T1, T2), the Readout Lab (chi, kappa, T1) and the Fridge Noise Explorer (the
// attenuators of a drive line).
// The links carry only stored values from the parameter sheet or the record; Qublitz reads the rest from the CSV files
// this site publishes, and links back to the paper.
"use strict";

const QUBLITZ_BASE = "https://mvwf.github.io/qublitz/qublitz/";
const QB_RESONATOR_TYPES = ["resonator_cpw", "resonator_lumped", "resonator_stripline", "cavity_3d"];
const qbNum = v => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const qbId = (...parts) => parts.filter(x => x != null && x !== "").join("~");

// The Qublitz page and query for one row of the parameter sheet, or null when the row has too little to load.
function qublitzTarget(r) {
  if (QB_RESONATOR_TYPES.includes(r.type)) {
    // qi is internal Q only (Qi_SP, near one photon). A resonator's Q_x is whatever Q the paper reports (often loaded
    // Q), so it is never sent as qi; Qublitz reads the same column and warns if a link disagrees with it.
    const f = qbNum(r.f_res_GHz), qi = qbNum(r.Qi_SP_x), qc = qbNum(r.Qc_x);
    if (!f || !(qi || qc)) return null;
    const q = new URLSearchParams({ f: String(f), qv: qbId(r.citekey, r.device_id, r.label) });
    if (qi) q.set("qi", String(qi));
    if (qc) q.set("qc", String(qc));
    return { page: "resonator.html", query: q, title: "Open this resonator in the Qublitz Resonator Lab, with its f, Qi and Qc loaded" };
  }
  const f01 = qbNum(r.f01_GHz), t1 = qbNum(r.T1_us);
  if (!f01 || !t1 || !(QUBIT_TYPES() || []).includes(r.type)) return null;
  const q = new URLSearchParams({ f01: String(f01), t1: String(t1), qv: qbId(r.citekey, r.device_id, r.label) });
  const t2e = qbNum(r.T2E_us), t2r = qbNum(r.T2R_us);
  // A T2 above 2T1 cannot come from one measurement (see the audit's t2_over_2t1), so it is not sent; Qublitz then uses
  // its own default and says T2 was not loaded.
  const ok = v => v && v <= 2 * t1 * 1.02;
  if (ok(t2r)) { q.set("t2", String(t2r)); q.set("t2kind", "r"); } else if (ok(t2e)) { q.set("t2", String(t2e)); q.set("t2kind", "e"); }
  return { page: "qubit-simulator.html", query: q, title: "Open this qubit in the Qublitz Virtual Qubit Lab, with its f01, T1 and T2 loaded" };
}

function qublitzLink(r) {
  const t = qublitzTarget(r);
  if (!t) return "";
  return h("a.chip.qb-link", { href: `${QUBLITZ_BASE}${t.page}?${t.query}`, target: "_blank", rel: "noopener", title: t.title,
    onclick: e => { e.stopPropagation(); window.QVUsage?.event(QVUsage.page(), "qublitz", { lab: t.page.replace(".html", "").replace(/[^a-z-]/g, "") }); } }, "Qublitz");
}

// A qubit with a stored readout linewidth and dispersive shift (chi, or two_chi) can go to the Readout Lab, which reads
// chi, kappa and T1 from the CSV by id; the link carries only the id.
function qublitzReadoutLink(r) {
  if (QB_RESONATOR_TYPES.includes(r.type) || !(qbNum(r.kappa_MHz) > 0) || !(Math.abs(qbNum(r.chi_MHz) ?? qbNum(r.two_chi_MHz) ?? 0) > 0)) return "";
  const q = new URLSearchParams({ qv: qbId(r.citekey, r.device_id, r.label) });
  return h("a.chip.qb-link", { href: `${QUBLITZ_BASE}readout.html?${q}`, target: "_blank", rel: "noopener",
    title: "Open this qubit in the Qublitz Readout Lab, with its chi, kappa and T1 loaded, and see how well it can be read out",
    onclick: e => { e.stopPropagation(); window.QVUsage?.event(QVUsage.page(), "qublitz", { lab: "readout" }); } }, "Readout");
}

// A setup can go to the Fridge Noise Explorer when one of its drive lines lists at least one attenuator.
function qublitzSetupLink(citekey, w) {
  const lines = w.lines || [], ok = l => (l.parts || []).some(p => p.part === "attenuator" && Number(p.dB) > 0);   // a modelled line needs a stated dB
  const idx = ["input", "readout_input", "drive", "flux"].map(role => lines.findIndex(l => l.role === role && ok(l))).find(i => i >= 0);
  if (idx == null) return null;
  // line is the 1-based line number, the `line` column of cvault_setup_parts.csv
  const q = new URLSearchParams({ qv: qbId(citekey, w.id), line: String(idx + 1) });
  return h("a.chip.qb-link", { href: `${QUBLITZ_BASE}fridge-noise.html?${q}`, target: "_blank", rel: "noopener",
    title: "Open this wiring in the Qublitz Fridge Noise Explorer and see the thermal photons it lets through",
    onclick: () => window.QVUsage?.event("setups", "qublitz", { lab: "fridge-noise" }) }, "Noise budget in Qublitz");
}
