// Q-Vault website, the transparency checklist: what each paper states about how its numbers were made, and the
// share of papers across the field that state each item. Worked out by scripts/transparency.py from the records
// (data/build/qvault_transparency.csv). It describes papers, never people or groups, and is never a score.
"use strict";

const TR_STATE = {
  stated: { label: "stated", mark: "✓" },
  partly: { label: "partly stated", mark: "◐" },
  not_found: { label: "not found in the version read", mark: "○" },
  not_checked: { label: "not checked yet", mark: "?" },
};
const TR_ORDER = ["stated", "partly", "not_found", "not_checked"];
const trItems = () => Object.entries(QV.vocab.transparency_items || {});

// What a reader needs from each item, for the authors' guide.
const TR_GUIDE = {
  fab_recipe: "Name the deposition method, substrate temperature, film thickness and base pressure, and how the film was patterned (lithography and etch chemistry). A short recipe table in the supplement is enough.",
  substrate_prep: "List the cleaning and etching steps before deposition (solvents, piranha, HF, anneal), with times and temperatures, and the substrate grade and vendor.",
  design_values: "Give the design numbers: pad sizes and gaps, junction area, resonator centre-strip width and gap, coupling capacitances. A labelled layout figure or the GDS file covers it.",
  wiring: "Draw every line from room temperature to the sample, with the plate each component sits on.",
  attenuation: "State the attenuation on each plate for every drive, readout, flux and pump line, and the filters on each.",
  amplifiers: "Name the amplifiers on the output in order (for example TWPA, HEMT, room-temperature amplifier), with the isolators and circulators between them.",
  shielding_filtering: "Describe the magnetic and infrared shields, the sample enclosure, and the low-pass and infrared filters near the sample.",
  conditions: "Give the temperature of every measurement, and for resonators the photon number or the power at the device, with how it was calibrated.",
  per_device: "Report every device you measured, not only the best one: a table or figure of the values per device, with the median and the spread.",
  raw_data: "Deposit the raw data in an open repository (Zenodo, figshare, Dryad or an institutional one) and cite its DOI in a data availability statement.",
  analysis_code: "Share the fitting and analysis code, with the versions used, in the same repository or on GitHub with an archived release.",
};

// A row of small marks for one paper, for Explore. No number, so papers are not ranked.
function trMini(key) {
  const by = QV.trBy[key] || {};
  const items = trItems();
  return h("span.tr-mini", { title: items.map(([k, v]) => `${v.label}: ${TR_STATE[by[k]?.state]?.label || "not checked yet"}`).join("\n") },
    items.map(([k]) => h(`span.tr-mark.tr-${by[k]?.state || "not_checked"}`, { "aria-hidden": "true" }, TR_STATE[by[k]?.state || "not_checked"].mark)),
    h("span.sr-only", {}, "Transparency checklist, hover for each item"));
}

// The checklist card on a paper page.
function transparencySection(key, rec) {
  const by = QV.trBy[key] || {};
  const version = rec.curation?.source_version || "the version read";
  return [h("div.section-head", { id: "transparency" }, h("h2", {}, "Transparency checklist"),
      h("p.muted", {}, `What ${version} states about how these numbers were made. Worked out from the record; the data and code items are filled in by hand from the paper's own statements. `,
        h("a", { href: "#/transparency" }, "Why this matters, and what to include"), ".")),
    h("ul.tr-list", {}, trItems().map(([k, v]) => {
      const r = by[k] || { state: "not_checked", basis: "Nobody has checked yet" };
      return h("li", {}, h(`span.tr-mark.tr-${r.state}`, { "aria-hidden": "true" }, TR_STATE[r.state].mark),
        h("span", {}, h("b", {}, v.label), " · ", h("span.tr-state", {}, TR_STATE[r.state].label),
          h("br"), h("small.muted", {}, r.basis), r.link ? [" ", h("a.small", { href: r.link, target: "_blank", rel: "noopener" }, "open")] : null));
    })),
    h("p.small.muted", {}, "\"Not found\" means the record found it nowhere in that version. It may be in another version, a cited paper or the authors' other publications. To correct an item, ",
      h("a", { href: `#/report?source=${encodeURIComponent(key)}` }, "report it"), ".")];
}

// #/transparency: the share of papers that state each item, and a guide for authors.
route("transparency", main => {
  const n = QV.sources.length;
  const rows = trItems().map(([k, v]) => {
    const c = Object.fromEntries(TR_ORDER.map(st => [st, 0]));
    QV.sources.forEach(s => { c[QV.trBy[s.citekey]?.[k]?.state || "not_checked"]++; });
    return { k, label: v.label, c };
  });
  main.append(
    h("h1", {}, "Transparency"),
    h("p.lede", {}, "A number is only as useful as what is known about how it was made. For every paper, Q-Vault notes whether the fabrication, the wiring, the measurement conditions and the data behind the headline values are in the paper. This page shows how often each is stated across the field, and what authors can include so that their results can be compared and built on."),
    h("p.small.muted", {}, `Across all ${n} papers in Q-Vault. Each paper's own checklist is on its page. These are counts of what papers state, not a rating of anyone's work: many details are left out for lack of space, or are given in an earlier paper.`),
    h("div.tr-bars", {}, rows.map(r => h("div.tr-bar-row", {},
      h("div.tr-bar-label", {}, h("a", { href: `#tr-${r.k}` }, r.label)),
      h("div.tr-bar", { role: "img", "aria-label": `${r.label}: ${TR_ORDER.map(st => `${r.c[st]} ${TR_STATE[st].label}`).join(", ")}` },
        TR_ORDER.filter(st => r.c[st]).map(st => h(`span.tr-seg.tr-${st}`, { style: `width:${(100 * r.c[st] / n).toFixed(2)}%`, title: `${r.c[st]} of ${n} papers: ${TR_STATE[st].label}` },
          r.c[st] / n > 0.07 ? `${Math.round(100 * r.c[st] / n)}%` : ""))),
      h("div.tr-bar-n.small.muted", {}, `${r.c.stated} stated, ${r.c.partly} partly`)))),
    h("p.tr-key.small", {}, TR_ORDER.map(st => h("span", {}, h(`span.tr-mark.tr-${st}`, {}, TR_STATE[st].mark), ` ${TR_STATE[st].label}`))),
    h("p.small.muted", {}, "\"Not checked yet\" is not a judgement: the raw data and code items are filled in only from what a curator has read in the paper, and resonator geometry has no field yet. ",
      h("a", { href: "#/download" }, "Download"), " the table as ", h("code", {}, "qvault_transparency.csv"), ", or query it in ", h("a", { href: "#/sql" }, "SQL"), "."),
    h("h2", { id: "guide" }, "What to include in your paper"),
    h("p", {}, "Each item below is something a reader needs to compare your numbers with others or to repeat your work. Most fit in a supplement. If a detail is in an earlier paper, cite it where the number is given."),
    h("dl.tr-guide", {}, trItems().flatMap(([k, v]) => [h("dt", { id: `tr-${k}` }, v.label), h("dd", {}, TR_GUIDE[k] || "")])),
    h("p.small.muted", {}, "Sharing more? ", h("a", { href: "#/suggest" }, "Suggest your paper"), " for Q-Vault, and its checklist will be filled in from what it states."));
});
