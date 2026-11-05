// Q-Vault website, #/people: who measured the numbers and where. Authors and institutions are what OpenAlex states
// (data/people/*.csv, written by scripts/fetch_affiliations.py), joined to the values each paper contributes.
"use strict";

const PEOPLE_REGIONS = {
  world: { label: "World", vb: [0, 6, 360, 142] },
  na: { label: "North America", vb: [45, 28, 80, 45] },
  eu: { label: "Europe", vb: [166, 26, 50, 32] },
  asia: { label: "East Asia", vb: [270, 36, 60, 38] },
};

// One line on what a paper contributed: how many current values, and its best T1 and single-photon Qi when it has them.
function paperHeadline(key) {
  const m = QV.meas.filter(r => r.citekey === key);
  const best = q => m.filter(r => r.quantity === q && r.value_si !== "").sort((a, b) => b.value_si - a.value_si)[0];
  const t1 = best("T1"), qi = best("Qi_SP") || best("Qi_LP");
  return { n: m.length, text: [t1 ? `T1 up to ${fmtTime(t1.value_si)}` : "", qi ? `${qi.quantity.replace("_", " ")} up to ${fmt(qi.value)}` : ""].filter(Boolean).join(", ") };
}

route("people", (main, _args, params) => {
  const auth = QV.csv("data/people/authorships.csv"), insts = QV.csv("data/people/institutions.csv");
  if (!auth.length) { main.append(h("h1", {}, "People and places"), h("p.muted", {}, "No author data in this build. Run scripts/fetch_affiliations.py.")); return; }
  const instById = Object.fromEntries(insts.map(i => [i.openalex_institution, i]));
  const head = Object.fromEntries(QV.sources.map(s => [s.citekey, paperHeadline(s.citekey)]));
  let scope = params.get("scope") === "all" ? "all" : "lead", region = PEOPLE_REGIONS[params.get("region")] ? params.get("region") : "world";
  const inScope = a => scope === "all" || a.position === "first" || a.position === "last";

  // institution → papers (by the authors in scope), and author → papers by position
  function institutions() {
    const m = {};
    auth.filter(inScope).forEach(a => a.institution_ids.split(" | ").filter(Boolean).forEach(id => {
      const r = (m[id] ||= { id, inst: instById[id] || { name: id }, papers: new Set(), first: new Set(), last: new Set() });
      r.papers.add(a.citekey);
      if (a.position === "first") r.first.add(a.citekey);
      if (a.position === "last") r.last.add(a.citekey);
    }));
    return Object.values(m).map(r => ({ ...r, values: [...r.papers].reduce((s, k) => s + (head[k]?.n || 0), 0) }));
  }
  const byAuthor = pos => {
    const m = {};
    auth.filter(a => a.position === pos).forEach(a => {
      const id = a.openalex_author || a.author;
      const r = (m[id] ||= { author: a.author, orcid: a.orcid, insts: new Set(), papers: new Set() });
      r.papers.add(a.citekey);
      a.institutions.split(" | ").filter(Boolean).forEach(x => r.insts.add(x));
    });
    return Object.values(m).map(r => ({ author: r.author, orcid: r.orcid, institutions: [...r.insts].join("; "), papers: [...r.papers],
      n: r.papers.size, values: [...r.papers].reduce((s, k) => s + (head[k]?.n || 0), 0) }));
  };

  const mapBox = h("div.people-map");
  const detail = h("div.people-detail.panel", { "aria-live": "polite" }, h("p.muted", {}, "Click a circle to see that institution's papers and what they added."));
  const showInst = r => {
    detail.replaceChildren(
      h("h3", {}, r.inst.name), h("p.small.muted", {}, [r.inst.city, r.inst.country_code, r.inst.ror ? h("a", { href: r.inst.ror, target: "_blank", rel: "noopener" }, "ROR") : null]
        .filter(Boolean).flatMap((x, i) => (i ? [" · ", x] : [x]))),
      h("p.small", {}, `${r.papers.size} paper${r.papers.size > 1 ? "s" : ""}${scope === "lead" ? " with a first or last author here" : " with an author here"}, ${r.values} current values.`),
      h("ul.people-papers", {}, [...r.papers].sort().map(k => h("li", {}, paperLink(k), ` · ${sourceLabel(k)}`,
        r.first.has(k) ? [" ", h("span.badge", {}, "first author")] : null, r.last.has(k) ? [" ", h("span.badge", {}, "last author")] : null,
        h("br"), h("small.muted", {}, `${head[k]?.n || 0} values, ${QV.sourceMap[k]?.n_series || 0} figures or tables${head[k]?.text ? ": " + head[k].text : ""}`)))));
  };

  function drawMap() {
    const rows = institutions().filter(r => r.inst.latitude !== "" && r.inst.latitude != null);
    const [vx, vy, vw, vh] = PEOPLE_REGIONS[region].vb, k = vw / 360;
    const svg = svgEl("svg", { viewBox: `${vx} ${vy} ${vw} ${vh}`, class: "world", role: "img",
      "aria-label": `Map of ${rows.length} institutions; circle size shows the values their papers contributed` });
    (window.QV_WORLD || []).forEach(c => svg.append(svgEl("path", { d: c.d, class: "country" })));
    const maxV = Math.max(1, ...rows.map(r => r.values));
    rows.sort((a, b) => b.values - a.values).forEach(r => {
      const x = Number(r.inst.longitude) + 180, y = 90 - Number(r.inst.latitude);
      const rad = (1.6 + 7 * Math.sqrt(r.values / maxV)) * Math.max(k, 0.18);
      const g = svgEl("g", { class: "inst", tabindex: "0", role: "button", "aria-label": `${r.inst.name}: ${r.papers.size} papers, ${r.values} values` });
      g.append(svgEl("circle", { cx: x, cy: y, r: rad }));
      g.append(svgEl("title", {}, `${r.inst.name} (${r.inst.country_code}): ${r.papers.size} papers, ${r.values} values`));
      g.addEventListener("click", () => showInst(r));
      g.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); showInst(r); } });
      svg.append(g);
    });
    mapBox.replaceChildren(svg);
  }

  const controls = h("div.people-controls", {},
    h("div.seg", { role: "group", "aria-label": "Region" }, Object.entries(PEOPLE_REGIONS).map(([id, r]) =>
      h("button.secondary", { "aria-pressed": String(id === region), onclick: e => { region = id; e.target.parentNode.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b === e.target)); drawMap(); } }, r.label))),
    h("label.small", {}, h("input", { type: "checkbox", checked: scope === "all" ? true : null,
      onchange: e => { scope = e.target.checked ? "all" : "lead"; drawMap(); drawInstTable(); detail.replaceChildren(h("p.muted", {}, "Click a circle to see that institution's papers and what they added.")); } }),
      " Count every author's institution, not only the first and last author's"));

  const instTable = h("div");
  function drawInstTable() {
    instTable.replaceChildren(table(institutions().map(r => ({ name: r.inst.name, country: r.inst.country_code, city: r.inst.city || "",
      n: r.papers.size, nf: r.first.size, nl: r.last.size, values: r.values, papers: [...r.papers].sort(), r })), [
      ["name", "Institution", r => h("a", { href: "#", onclick: e => { e.preventDefault(); showInst(r.r); detail.scrollIntoView({ behavior: "smooth", block: "nearest" }); } }, r.name)],
      ["country", "Country"], ["city", "City"], ["n", "Papers"], ["nf", "As first author"], ["nl", "As last author"], ["values", "Values"],
      ["papers", "Which", r => h("small", {}, r.papers.flatMap((k, i) => [i ? ", " : "", paperLink(k)]))]]));
  }
  const authorTable = pos => table(byAuthor(pos), [
    ["author", pos === "first" ? "First author" : "Last author", r => h("span", {}, r.author, r.orcid ? [" ", h("a.small", { href: r.orcid, target: "_blank", rel: "noopener", title: "ORCID" }, "ORCID")] : null)],
    ["institutions", "Institution (OpenAlex)", r => h("small", {}, r.institutions || "not stated")], ["n", "Papers"], ["values", "Values"],
    ["papers", "Which", r => h("small", {}, r.papers.flatMap((k, i) => [i ? ", " : "", paperLink(k), head[k]?.text ? ` (${head[k].text})` : ""]))]]);

  drawMap(); drawInstTable();
  const nInst = new Set(auth.flatMap(a => a.institution_ids.split(" | ").filter(Boolean))).size;
  main.append(
    h("h1", {}, "People and places"),
    h("p.lede", {}, "Who measured the numbers in Q-Vault, and where. Circles are institutions, sized by the current values their papers contributed. Click one to see its papers and their best results."),
    h("p.small.muted", {}, `Authors and institutions of all ${new Set(auth.map(a => a.citekey)).size} papers come from `, h("a", { href: "https://openalex.org", target: "_blank", rel: "noopener" }, "OpenAlex"),
      `, an open catalogue, exactly as it states them (${nInst} institutions). A paper with authors at several institutions counts for each. Last author is OpenAlex's last listed author, usually the senior author. Map: Natural Earth.`),
    controls, h("div.people-layout", {}, mapBox, detail),
    h("h2", {}, "By institution"), instTable,
    h("h2", {}, "By first author"), authorTable("first"),
    h("h2", {}, "By last author"), authorTable("last"));
});
