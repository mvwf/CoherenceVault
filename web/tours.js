// Coherence Vault website, guided tours and "how to read this page" notes.
// A tour is a short sequence of real pages, each opened in a prepared state with one part of it outlined and a few
// sentences on how to read it. Tours start from the home page ("Start with a question") or from #/tour/<id>. A panel
// in the corner holds the text and the Back and Next buttons, and the reader can wander off and come back.
// The numbers quoted in the text come from the pages themselves and are checked by the smoke test, which walks every
// step and fails when a target is missing.
"use strict";

const TOURS = [
  { id: "materials", title: "Which materials give the best T1?", blurb: "Group every qubit by its base metal and substrate, then look inside one lab that made two metals.",
    steps: [
      { href: "#/analyze?tab=groups&q=T1&by=metal", target: ".hstrip", title: "Every qubit, grouped by base metal",
        text: "Each row is a base metal and each dot a qubit from a table in a paper. The box spans the middle half of a row and the tick is its median. Rows are sorted best first, and a faded row comes from a single paper, so it is one lab's result rather than a trend." },
      { href: "#/analyze?tab=groups&q=T1&by=metal&weight=paper", target: ".hstrip", title: "Count each paper once",
        text: "A paper with a hundred qubits can dominate a row. “One per paper” replaces each paper's qubits by their median, so every lab counts once. Compare the order of the rows with the previous step." },
      { href: "#/analyze?tab=groups&q=T1&by=substrate&weight=paper", target: ".hstrip", title: "Now group by substrate",
        text: "Material choices travel together: a metal comes with its own substrates, deposition and cleaning, and the stored tantalum qubits are split between sapphire and silicon. Switching the grouping shows whether a gap follows the metal, the substrate or both. Labs differ in many other ways too, so a gap between rows is a lead to follow, not a cause." },
      { href: "#/compare?pins=place2020new~D1,place2020new~D2&q=T1", target: ".compare-overlay", title: "One lab, two metals",
        text: "Place et al. made tantalum (D1) and niobium (D2) qubits in the same lab. Here they share one axis, and below are their parameters, fabrication and wiring field by field. A comparison inside one paper holds the lab, the design and the fridge fixed." },
    ] },
  { id: "cleaning", title: "Did that cleaning step help?", blurb: "Read within-paper effects: what one recorded change did, and when a ratio can be trusted.",
    steps: [
      { href: "#/analyze", target: ".effect-vars", title: "Changes made inside one paper",
        text: "Each card is a kind of change that a paper made on purpose across its own devices: an etch, a clean, a film thickness, an enclosure. ▲ counts comparisons where the quantity got better, ▼ where it got worse, = within 10 %. Confounded comparisons (?) are not counted." },
      { href: "#/analyze?v=piranha_clean&focus=wang2021transmon|S1|piranha_clean|1", target: ".effect-detail", title: "A clean comparison",
        text: "Wang et al. cleaned some of their qubits with piranha solution. Nothing else recorded differs between these devices (“only this changes”), and the median T1 of the cleaned ones is about 2.5 times higher. Hover over a dot for the qubit and where its number is in the paper." },
      { href: "#/analyze?v=piranha_clean&focus=place2020new|S1|piranha_clean|1", target: ".effect-detail", title: "A matched comparison",
        text: "Place et al. also varied the piranha clean, but together with other changes. The colours are groups of devices that agree on everything else recorded, and inside them the effect is close to none (×1.03). Two papers, two answers: the control label says which ratio to lean on." },
      { href: "#/analyze?cv=p_MS&cq=Q_TLS0", target: "#design-variable", title: "Loss at the surfaces",
        text: "Inside one paper, a quantity against a design number stated for each device. With p_MS, the share of electric field energy in the metal-substrate interface, Q_TLS falls as p_MS rises when that interface holds the loss, and in the two largest tables here (Crowley et al., and Joshi et al.'s CPW resonators) it does. Each colour is one paper's table." },
    ] },
  { id: "wiring", title: "How do labs wire a fridge?", blurb: "From one cryostat drawing to every setup at once: parts by stage, models, attenuation.",
    steps: [
      { href: "#/paper/place2020new", target: ".setup-card", title: "One fridge, drawn from the record",
        text: "Every line of the cryostat, from room temperature down to the chip, with attenuators, filters, isolators and amplifiers at their stages. Hover over or tap any part for its model or part number and what it does." },
      { href: "#/analyze?tab=setups", target: "table.heat", title: "Every setup at once",
        text: "How many recorded setups have each kind of part at each stage. Most put attenuators at 4 K and the mixing chamber, isolators at the mixing chamber and a HEMT at 4 K. Click a number to list those setups with their models." },
      { href: "#/analyze?tab=setups", target: ".budget", title: "Attenuation budgets",
        text: "The listed attenuators of every drive and readout input line, stacked by stage. A dashed mark shows the total when the paper states one. Too little attenuation lets thermal photons from warmer stages reach the qubit." },
      { href: "#/analyze?tab=setups&find=LNF", target: "#catalogue", title: "Part numbers",
        text: "Every model or part number the papers name, with who used it, filtered here to Low Noise Factory. Search from the top bar finds parts too: try “HEMT” or “XMA”." },
    ] },
  { id: "junction", title: "From a junction to a qubit", blurb: "How a chip and its Josephson junction are made, and how resistance sets EJ and the frequency.",
    steps: [
      { href: "#/fablab?key=place2020new&dev=D1", target: "#process", title: "Walk through a real chip",
        text: "A template process from substrate to package, filled in from one paper's methods (here Place et al.). Step through it: cleaning, the tantalum film, lithography, etch, and then the junction." },
      { href: "#/fablab?jj=dolan", target: "#junctions", title: "Shadow evaporation, Dolan bridge",
        text: "Two angled depositions through one resist mask overlap under a suspended bridge, and the overlap is the junction. Change the angle, the resist height and the bridge width to see the overlap grow or vanish." },
      { href: "#/fablab?jj=manhattan", target: "#junctions", title: "Manhattan junctions",
        text: "Two crossing trenches, each filled by an evaporation along its own direction. The resist shadows the other trench, and the junction is the crossing, so its area is set by the two line widths." },
      { href: "#/fablab", target: "#resistance", title: "Resistance sets EJ",
        text: "The normal-state resistance measured at room temperature predicts the critical current (Ambegaokar and Baratoff) and so EJ. The qubit frequency goes as the square root of EJ, so a 4 % spread in resistance becomes about a 2 % spread in frequency." },
      { href: "#/levels", target: ".lv-chart", title: "From EJ and EC to the levels",
        text: "With EJ and EC the transmon's levels follow. A large EJ/EC makes the qubit insensitive to stray charge, at the cost of anharmonicity, which approaches −EC. The dots are stored transmons. Load one to compare the model with the paper." },
    ] },
  { id: "compare", title: "Compare two papers side by side", blurb: "Pin devices, overlay their values against every paper, and select across views.",
    steps: [
      { href: "#/compare?pins=wang2021transmon~D1,place2020new~D1&q=T1", target: ".tray-cards", title: "Pin devices",
        text: "Two tantalum transmon papers, pinned. Pin any device with + Compare on its paper page, from the parameter sheet, or by clicking a point in any chart and choosing Add to Compare." },
      { href: "#/compare?pins=wang2021transmon~D1,place2020new~D1&q=T1", target: ".compare-overlay", title: "On one axis",
        text: "Each column is one table of a paper and each dot a qubit. The short lines are medians, and the hollow column holds the headline values the paper states. Hover over a dot for its source, click it for its options." },
      { href: "#/compare?pins=wang2021transmon~D1,place2020new~D1&q=T1&scope=all&style=ecdf", target: ".compare-overlay", title: "Against every paper",
        text: "The cumulative view puts every other table in grey: the further right a curve sits, the longer its qubits live. The pinned devices are in colour." },
      { href: "#/compare?pins=wang2021transmon~D1,place2020new~D1&q=T1&diff=1", target: "#design-fab", title: "What differs",
        text: "Their design and fabrication, field by field, keeping only the rows that differ: substrate preparation, film, etch, junction and packaging. The wiring of both fridges follows below." },
      { href: "#/parameters?x=f01_GHz&y=T1_us", target: ".chart", title: "Select across views",
        text: "Drag a box over points to select their devices. They light up in every chart and table of the site, and the bar at the bottom opens them in Compare, the parameter sheet, SQL or a CSV. The link button in the top bar shares the view with the selection." },
    ] },
];

const TOUR_KEY = "qvault-tour";   // old qvault- name kept so finished tours stay finished
const tourState = () => { try { return JSON.parse(sessionStorage.getItem(TOUR_KEY) || "null"); } catch { return null; } };
const saveTour = st => { try { st ? sessionStorage.setItem(TOUR_KEY, JSON.stringify(st)) : sessionStorage.removeItem(TOUR_KEY); } catch { /* the tour lasts for this page */ } };

// The home page section.
function tourCards() {
  return h("section.tour-cards", {}, h("h2", {}, "Start with a question"),
    h("p.muted", {}, "Short guided tours through real data. Each opens the pages in the right state and points at what to look at."),
    h("div.tour-grid", {}, TOURS.map(t => h("a.tour-card", { href: `#/tour/${t.id}` }, h("b", {}, t.title), h("span", {}, t.blurb), h("small", {}, `${t.steps.length} steps →`)))));
}

// Whether the address shows a step: same page, and every parameter of the step with the same value.
function onStep(step) {
  const [p1, q1] = location.hash.split("?"), [p2, q2] = step.href.split("?");
  if (p1 !== p2) return false;
  const have = new URLSearchParams(q1 || "");
  return [...new URLSearchParams(q2 || "")].every(([k, v]) => have.get(k) === v);
}

let tourFocus = null;
function highlight(step, scroll) {
  tourFocus?.classList.remove("tour-target");
  tourFocus = null;
  if (!onStep(step)) return;
  let tries = 0;
  const find = () => {
    const el = document.querySelector(`main ${step.target}`) || document.querySelector(step.target);
    if (!el) { if (++tries < 25) setTimeout(find, 160); return; }
    window.buildToc?.reveal?.(el);
    el.classList.add("tour-target");
    tourFocus = el;
    if (scroll) el.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  setTimeout(find, 120);
}

function drawTour(scroll = false) {
  let panel = document.getElementById("tour-panel");
  const st = tourState(), tour = st && TOURS.find(t => t.id === st.id);
  document.body.classList.toggle("has-tour", !!tour);
  if (!tour) { panel?.remove(); tourFocus?.classList.remove("tour-target"); return; }
  const i = Math.max(0, Math.min(st.i, tour.steps.length - 1)), step = tour.steps[i], last = i === tour.steps.length - 1;
  if (!panel) { panel = h("aside.tour-panel", { id: "tour-panel", "aria-live": "polite", "aria-label": "Guided tour" }); document.body.append(panel); }
  const goStep = j => {
    saveTour({ id: tour.id, i: j });
    const target = tour.steps[j].href;
    if (location.hash === target) drawTour(true); else location.hash = target;
  };
  const end = () => { saveTour(null); drawTour(); };
  panel.replaceChildren(
    h("div.tour-meta", {}, h("span", {}, `${tour.title} · step ${i + 1} of ${tour.steps.length}`),
      h("button.tour-x", { type: "button", "aria-label": "End the tour", title: "End the tour", onclick: end }, "×")),
    h("div.tour-progress", {}, h("span", { style: `width:${(100 * (i + 1) / tour.steps.length).toFixed(0)}%` })),
    h("h3", {}, step.title), h("p", {}, step.text),
    h("div.tour-nav", {},
      i ? h("button.secondary", { type: "button", onclick: () => goStep(i - 1) }, "Back") : null,
      onStep(step) ? null : h("button.link", { type: "button", onclick: () => goStep(i) }, "Return to this step"),
      h("span.spacer"),
      last ? h("button", { type: "button", onclick: () => { end(); toast("Tour finished. Every tour is on the home page."); } }, "Finish")
        : h("button", { type: "button", onclick: () => goStep(i + 1) }, "Next")));
  highlight(step, scroll);
}

route("tour", (main, [id]) => {
  const tour = TOURS.find(t => t.id === id);
  if (!tour) { main.append(h("h1", {}, "Tour not found"), h("p", {}, h("a", { href: "#/" }, "See the tours on the home page"))); return; }
  saveTour({ id, i: 0 });
  location.replace(location.pathname + location.search + tour.steps[0].href);
});
window.addEventListener("hashchange", () => setTimeout(() => drawTour(true), 0));
window.addEventListener("load", () => drawTour(true));

// ------------------------------------------------------------------ how to read a page

function howto(summary, items) {
  return h("details.howto", {}, h("summary", {}, summary), h("ul", {}, items.map(t => h("li", {}, t))));
}
const HOWTO = {
  compare: () => howto("How to read this page", [
    "Pin up to six devices with + Compare (paper and parameter pages, figure cards) or by clicking a point in any chart. The cards at the top are the tray, and × removes a device.",
    "Overlay: each column of the strip view is one table or figure of a paper, every dot a qubit, the short line its median. Hollow dots in a column of their own are headline values the paper states (a median, a best value).",
    "Cumulative shows, for each table, the fraction of qubits at or below a value: a curve further right means longer-lived qubits. “Every paper” puts all other tables in grey behind the pinned ones.",
    "The tables below compare the devices field by field. A highlighted row differs, a faded row is stated for only one device. Medians and sums are computed here, every other number is stored with its source.",
    "Copy link shares exactly this comparison.",
  ]),
  effects: () => howto("How to read within-paper effects", [
    "Each row compares devices of one paper that differ in one recorded way. The ratio is the median of the changed devices over the median of the baseline devices.",
    "only this changes: nothing else recorded differs between them, the cleanest case. matched: compared only within groups of devices that agree on every other recorded variable. confounded: another recorded change always comes with this one, so the ratio mixes them (hidden unless you tick Show confounded).",
    "Green is better and red worse for that quantity (for a loss tangent lower is better). n under each median is the number of devices: one or two devices per level is weak evidence.",
    "Click a row to see its devices. Unrecorded differences can still matter, so read the paper before quoting a ratio.",
  ]),
  groups: () => howto("How to read the groups", [
    "Each row is a group of devices sharing a choice (a metal, a substrate, a process step), each dot a value. The box spans the middle half and the tick is the median.",
    "One per paper counts each lab once. A faded row comes from a single paper. Labs differ in many ways one field does not capture, so treat a gap as a question to follow up.",
    "Click a group's name to select its devices in every chart, or a dot for its paper, Compare and Select.",
  ]),
  setups: () => howto("How to read the setups", [
    "Parts by stage counts setups, not parts. Click a number for the setups and their models.",
    "The catalogue lists every named model with the papers that used it. The filter accepts vendors, part types and stages.",
    "Attenuation budgets add up the listed attenuators of each input line by stage (computed here). A dashed mark is the total the paper states, which can include cable loss.",
    "The wiring-against-outcome chart puts each qubit at its setup's attenuation or filter count. It shows what labs did, and many other differences come with it.",
  ]),
};
