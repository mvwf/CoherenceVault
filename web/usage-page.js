// Coherence Vault website, #/privacy (what the anonymous usage counts contain) and #/usage (aggregate counts from the
// collector, tools/usage-collector/Code.gs). #/usage is not linked from the menus; it shows totals only.
"use strict";

function usageStatus() {
  const U = window.QVUsage;
  if (!U || !U.configured()) return ["off", "Usage counting is switched off for this site: nothing is sent."];
  if (location.protocol === "file:") return ["off", "This is a copy opened from disk: nothing is sent."];
  if (U.dnt()) return ["off", "Your browser sends Do Not Track or Global Privacy Control, so nothing is sent."];
  if (U.optedOut()) return ["off", "You opted out in this browser, so nothing is sent."];
  if (!U.enabled()) return ["off", "This is a test or local copy of the site, so nothing is sent."];
  return ["on", "Anonymous usage counting is on in this browser."];
}

route("privacy", main => {
  const [state, text] = usageStatus();
  const status = h(`div.notice${state === "on" ? "" : ".ok"}`, {}, h("p", {}, h("b", {}, text)));
  const U = window.QVUsage;
  if (U?.configured() && !U.dnt()) status.append(h("button.secondary", { type: "button", onclick: () => { U.optOut(!U.optedOut()); render(); } },
    U.optedOut() ? "Opt back in" : "Opt out in this browser"));
  main.append(
    h("h1", {}, "Privacy"),
    h("p.lede", {}, "How the Coherence Vault website counts its use, in plain language."),
    status,
    h("h2", {}, "The short version"),
    h("ul", {},
      h("li", {}, "We never collect your name, email, account, institution, location or anything else that identifies you."),
      h("li", {}, "There are no cookies, no tracking identifiers, no advertising and no third-party analytics."),
      h("li", {}, "Nothing you type is sent: not your searches, not your SQL, not the text filter, not records you write in the editor, not the values you enter on the Benchmark page."),
      h("li", {}, "The Benchmark page's Look up button sends a paper's public arXiv ID or DOI to DataCite or Crossref to fetch its title and abstract, and only when you press it. Your saved log stays in this browser."),
      h("li", {}, "When counting is on, the site sends anonymous counts such as “Explore opened, filtered to T1 of transmons” or “Physics question answered”, with the day but no time."),
      h("li", {}, "You can opt out on any page, and browsers that send Do Not Track or Global Privacy Control send nothing.")),
    h("h2", {}, "What is sent, when counting is on"),
    table([
      { k: "Page views", e: "“paper place2020new opened”, “analyze opened, tab groups”", c: "The page name and the database items it shows (a paper's citekey, a quantity, a field name), the day, and whether the device has a touch screen." },
      { k: "Use of controls", e: "“filtered to quantity T1”, “downloaded a CSV”, “ran the saved query best_t1”, “zoomed a chart”", c: "Only labels the database or the site defines, checked against a list. A saved query is named; your own SQL is counted as “custom” and never sent." },
      { k: "Predict-first questions", e: "“physics, loss: picked choice 2, right”", c: "Which choice, and whether it was right or skipped." },
      { k: "Was this page useful?", e: "“paper: useful yes”, “analyze: a script error”", c: "Yes or No for the page, and that a page hit an error (never the message). A comment goes to GitHub or email only if you choose to write one." },
      { k: "End of a visit", e: "“left after 6 minutes, 4 pages”", c: "Active minutes and the number of pages seen, nothing else." },
      { k: "Site mode", e: "“paper opened, in Learn mode”", c: "With every count above, one word, Learn or Research, for the mode the page was in. It tells us how students and researchers use the site, nothing about who you are." },
    ], [["k", "Kind"], ["e", "Example"], ["c", "What it contains"]]),
    h("p", {}, "Records from one visit are not linked to each other or to you: there is no identifier to link them with, and every date is kept to the day."),
    h("h2", {}, "Why"),
    h("p", {}, "To learn which data, papers and tools people use, where the site is hard to use, and which physics questions are hardest, so we can improve the database and the site; and to report overall use in reports and grant proposals. We publish only totals."),
    h("h2", {}, "Where it goes and who sees it"),
    h("p", {}, "Counts go to a Google Apps Script owned by the lab and are stored in a Google Sheet in a Dartmouth Google account, readable only by the lab. As with any web request, Google's servers see your browser's network address while delivering the data; the script neither receives nor stores it. ",
      h("a", { href: "#/usage" }, "The usage page"), " shows only totals."),
    h("h2", {}, "Your choices"),
    h("ul", {}, h("li", {}, "Opt out: the link at the bottom of every page, or the button above. It is remembered in this browser."),
      h("li", {}, "Do Not Track or Global Privacy Control: nothing is sent."), h("li", {}, "Copies of the site opened from disk never send anything.")),
    h("p.small.muted", {}, "The code that sends the counts is ", h("code", {}, "web/usage.js"), " and the collector is ", h("code", {}, "tools/usage-collector/Code.gs"), " in the repository."));
});

// Synthetic summary for #/usage?demo=1, so the page can be seen before any real data exists.
function usageDemo(days = 90) {
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const pages = { home: 900, explore: 620, paper: 540, physics: 380, analyze: 300, compare: 260, parameters: 240, fablab: 210, figures: 180, levels: 150, sql: 90, python: 60, setups: 80, download: 70 };
  const by_day = {};
  for (let i = days - 1; i >= 0; i--) { const d = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10); const v = Math.round(30 + 25 * r() + (i < 20 ? 15 : 0)); by_day[d] = { views: v, visits: Math.round(v / 4) }; }
  // Made-up paper names, so a screenshot of the demo can never pass for real interest in real papers.
  const papers = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`example-paper-${"abcdefghij"[i]}`, Math.round(80 / (i + 1) + 5 * r())]));
  const k = days / 90, scale = o => Object.fromEntries(Object.entries(o).map(([a, b]) => [a, typeof b === "number" ? Math.max(1, Math.round(b * k)) : scale(b)]));
  return { demo: true, generated: new Date().toISOString(), days, scale, events: 9200, visits: 1100, views: Object.values(pages).reduce((a, b) => a + b, 0),
    by_day, pages, devices: { desktop: 7600, touch: 1600 }, visit: { median_minutes: 4.2, median_pages: 3 },
    actions: { "explore filter": 410, "analyze filter": 220, "compare pin": 190, "explore download": 120, "sql run": 85, "search open": 300, "physics predict": 520, "parameters chart": 140, "physics chart": 260 },
    labels: { "paper view paper": papers, "explore filter quantity": { T1: 180, Q: 70, T2E: 50, tan_delta: 40, Qi_SP: 25 }, "explore filter type": { transmon: 160, resonator_cpw: 60, fluxonium: 20 },
      "parameters filter x": { f01_GHz: 70, T1_us: 30 }, "parameters filter y": { T1_us: 60, T2E_us: 35 }, "physics filter hx": { f01_GHz: 40, detuning: 15 }, "physics filter hy": { T1_us: 40, T2E_over_2T1: 20 },
      "analyze filter tab": { groups: 120, setups: 60 }, "analyze filter by": { fab_substrate_material: 50, fab_base_film_material: 70, fab_junction_method: 30 },
      "explore download file": { csv: 100, other: 5 }, "sql run saved": { custom: 40, best_t1: 25, tier_counts: 12 }, "search open result": { paper: 160, device: 60, page: 50, part: 30 },
      "physics chart action": { pick: 140, zoom: 80, legend: 40 } },
    predict: { loss: { n: 120, right: 42, skipped: 20 }, dephasing: { n: 100, right: 30, skipped: 18 }, purcell: { n: 80, right: 51, skipped: 12 }, tls: { n: 70, right: 55, skipped: 9 }, fluct: { n: 60, right: 22, skipped: 10 }, progress: { n: 55, right: 25, skipped: 8 } } };
}

route("usage", (main, _args, params) => {
  const endpoint = window.QVUsage?.endpoint() || "";
  const demo = params.get("demo") === "1";
  const days = [7, 30, 90, 365].includes(+params.get("days")) ? +params.get("days") : 90;
  const out = h("div");
  main.append(h("h1", {}, "Usage"),
    h("p.lede", {}, "How people use Coherence Vault: anonymous totals from the usage collector. No visitor can be identified from anything here; see ", h("a", { href: "#/privacy" }, "Privacy"), "."),
    h("div.chips", {}, [7, 30, 90, 365].map(d => h("a.chip", { href: `#/usage?days=${d}${demo ? "&demo=1" : ""}`, "aria-current": String(d === days) }, `${d} days`)),
      h("a.chip", { href: demo ? "#/usage" : "#/usage?demo=1", "aria-current": String(demo) }, demo ? "Demo data: on" : "Show demo data")),
    out);
  if (!demo && !endpoint) {
    out.append(h("div.notice", {}, h("p", {}, h("b", {}, "Counting is switched off. "), "Nothing has been collected. To switch it on, deploy ", h("code", {}, "tools/usage-collector/Code.gs"),
      " (see its README) and paste the web-app URL into ", h("code", {}, "web/usage-config.js"), ". ", h("a", { href: "#/usage?demo=1" }, "See the page with demo data"), ".")));
    return;
  }
  const draw = S => {
    const n = v => (v == null ? "n/a" : fmt(v, 3));
    const top = (obj, k = 12) => Object.entries(obj || {}).sort((a, b) => b[1] - a[1]).slice(0, k);
    // Readable names for stored column and quantity keys ("T1_us" -> "T1 (µs)").
    const nice = k => (typeof PARAM_LABELS !== "undefined" && PARAM_LABELS[k] ? paramHead(k) : window.QVPhysics?.DERIVED?.[k]?.label || words(k));
    const bars = (obj, label, k = 12, linkOf = null) => {
      const e = top(obj, k), max = Math.max(1, ...e.map(x => x[1]));
      return h("div.usage-card.panel", {}, h("h3", {}, label, S.demo ? h("span.demo-tag", {}, " (demo)") : null), e.length ? h("div.usage-bars", {}, e.map(([key, v]) => h("div.usage-bar", {},
        h("span", {}, linkOf && !S.demo ? linkOf(key) : nice(key)), h("i", { style: `width:${v / max * 100}%` }), h("b", {}, v)))) : h("p.muted.small", {}, "Nothing yet."));
    };
    const L = key => S.labels?.[key] || {};
    const merge = (...keys) => { const o = {}; keys.forEach(k => Object.entries(L(k)).forEach(([v, c]) => { o[v] = (o[v] || 0) + c; })); return o; };
    const daysSorted = Object.keys(S.by_day || {}).sort();
    const pred = Object.entries(S.predict || {});
    out.replaceChildren(
      S.demo ? h("div.notice", {}, h("b", {}, "DEMO DATA. "), "Synthetic numbers generated in your browser, not real usage.") : "",
      !S.demo && S.views > 0 && S.visits < S.views / 20 ? h("p.small.muted", {}, "A visit is counted when the visitor leaves the site, so recent visits appear later than their page views.") : null,
      h("div.ph-stats", { class: S.demo ? "ph-stats is-demo" : "ph-stats" }, [[S.visits, "visits"], [S.views, "page views"], [n(S.visit?.median_minutes), "median active minutes per visit"], [n(S.visit?.median_pages), "median pages per visit"],
        [`${Math.round((S.devices?.touch || 0) / Math.max(1, (S.devices?.touch || 0) + (S.devices?.desktop || 0)) * 100)} %`, "of events from touch screens"]].map(([v, t]) => h("div", {}, h("b", {}, v), h("span", {}, t)))),
      daysSorted.length > 1 ? plot({ layers: [
        { type: "line", label: "page views", color: "var(--series-1)", width: 2, points: daysSorted.map(d => ({ x: (Date.parse(d) - Date.parse(daysSorted[0])) / 864e5, y: S.by_day[d].views })) },
        { type: "line", label: "visits", color: "var(--series-2)", width: 2, points: daysSorted.map(d => ({ x: (Date.parse(d) - Date.parse(daysSorted[0])) / 864e5, y: S.by_day[d].visits })) }],
      xlabel: `days since ${daysSorted[0]}`, ylabel: "per day", height: 220, selectHint: false }) : "",
      h("div.usage-grid", {},
        bars(S.pages, "Pages opened", 16, k => h("a", { href: `#/${k === "home" ? "" : k}` }, words(k))),
        bars(L("paper view paper"), "Papers opened", 12, k => paperLink(k)),
        bars(merge("explore view quantity", "explore filter quantity", "figures filter quantity", "figures view quantity", "analyze filter q", "compare filter q"), "Quantities people look at"),
        bars(merge("parameters filter x", "parameters filter y", "physics filter hx", "physics filter hy"), "Quantities plotted against each other"),
        bars(merge("explore filter type", "explore view type", "explore filter base_metal", "explore filter substrate"), "Device types and materials filtered"),
        bars(merge("analyze filter by", "analyze filter v", "analyze filter cv", "analyze view by", "analyze view v"), "Variables compared in Analyze"),
        bars(Object.fromEntries(Object.entries(S.actions || {}).filter(([k]) => !/ view$| leave$/.test(k))), "What people do (page, action)", 14),
        bars(merge(...Object.keys(S.labels || {}).filter(k => / download file$/.test(k))), "Downloads by file type"),
        bars(L("sql run saved"), "SQL queries run (saved name, or custom)"),
        bars(L("search open result"), "Search results opened, by kind"),
        bars(merge(...Object.keys(S.labels || {}).filter(k => / chart action$/.test(k))), "Chart interactions")),
      pred.length ? h("div.usage-card.panel", {}, h("h3", {}, "Physics predict-first questions"),
        table(pred.map(([sec, p]) => ({ sec, n: p.n, right: p.n - p.skipped ? Math.round(p.right / (p.n - p.skipped) * 100) + " %" : "n/a", skipped: Math.round(p.skipped / Math.max(1, p.n) * 100) + " %" })),
          [["sec", "Section"], ["n", "Answers"], ["right", "Right (of those who answered)"], ["skipped", "Skipped"]]),
        h("p.small.muted", {}, "A low share right marks a question where intuition and the data disagree, worth a clearer explanation.")) : "",
      h("p.small.muted", {}, `Generated ${String(S.generated || "").slice(0, 10)} for the last ${S.days} days. Totals only; the collector never returns rows.`));
  };
  if (demo) {   // the demo follows the chosen period too, scaled from a 90-day sample
    const D = usageDemo(days);
    ["events", "visits", "views"].forEach(f => { D[f] = Math.round(D[f] * days / 90); });
    ["pages", "actions", "labels", "devices"].forEach(f => { D[f] = D.scale(D[f]); });
    draw(D); return;
  }
  out.append(h("p.muted", {}, "Loading the totals..."));
  fetch(`${endpoint}?summary=1&days=${days}`).then(r => r.json()).then(draw)
    .catch(() => out.replaceChildren(h("div.notice.error", {}, "Could not load the totals from the collector.")));
});
