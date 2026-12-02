/* benchmark-engine.js: the logic behind the Benchmark page (benchmark.js). Pure functions, tested by
 * web/tests/benchmark.test.js.
 *
 * The page ranks a value a visitor types, or reads from an abstract, against the stored values of Coherence Vault. Nothing here
 * writes to the database. A rank, a median, a fit or a value read from an abstract is analysis, and is never stored.
 *
 * What counts as a fair comparison, in one place:
 *   - A value enters the field only if its tier is A or B (raw data or full text), and its statistic is a measured
 *     level. Rows that state a minimum, a bound or a fit parameter, and values given as "<" or ">", are left out.
 *   - "best" compares with each paper's largest value, one per paper.
 *   - "typical" compares with each paper's best stated median or mean. A paper that states neither gets the median of
 *     its per-device table when the table has at least three values, and that median is labelled as computed.
 *   - "each" compares with every individual device, using tables where a paper has them, so that a headline value
 *     copied from a table does not count twice.
 *   - A paper is never compared with itself.
 */
(function (root) {
  "use strict";

  const P = typeof module !== "undefined" && module.exports ? require("./physics-engine.js") : root.QVPhysics;

  const METRICS = {
    T1: { label: "T1", long: "T1, energy relaxation", unit: "µs", factor: 1e6 },
    T2E: { label: "T2 echo", long: "T2 echo", unit: "µs", factor: 1e6 },
    T2R: { label: "T2 Ramsey", long: "T2 Ramsey", unit: "µs", factor: 1e6 },
    Q: { label: "Q", long: "Qubit quality factor", unit: "", factor: 1 },
    Qi_SP: { label: "Qi", long: "Internal Q at single photon", unit: "", factor: 1 },
  };
  const MIN_N = 5;                 // a smaller group is shown but not given a percentile
  const MIN_FIT = 4;               // fewest points a doubling time is quoted from
  const MAX_VALUES = 500;          // the most values one pasted list may hold
  const LAW_TENFOLD_YEARS = 3;     // Schoelkopf's law: decoherence times improve tenfold about every three years
  const LAW_SLOPE = Math.log2(10) / LAW_TENFOLD_YEARS;   // in doublings per year

  const EXCLUDED_STATS = new Set(["min", "bound", "fit_parameter"]);
  const EXCLUDED_QUALIFIERS = new Set(["<", ">"]);
  const TRUSTED_TIERS = new Set(["A", "B"]);
  const ONE_DEVICE_STATS = new Set(["single", "time_avg", "max_single", "best", "max", "reported"]);

  // ---------------------------------------------------------------- what a visitor types

  // Numbers from free text: one value, or a list pasted from a spreadsheet or a fit script. A value may carry its own
  // unit ("85us", "0.3 ms" is two tokens and is read as 0.3 with the field's unit). `unitFactor` converts a bare number
  // to the display unit. Returns { values, bad, truncated }.
  const TOKEN_UNITS = { ns: 1e-3, us: 1, "µs": 1, "μs": 1, ms: 1e3, s: 1e6, k: 1e3, K: 1e3, M: 1e6, G: 1e9 };
  function parseValues(text, unitFactor = 1) {
    const tokens = String(text ?? "").split(/[\s,;]+/).filter(Boolean);
    const values = [], bad = [];
    tokens.slice(0, MAX_VALUES).forEach(t => {
      const m = t.match(/^([0-9]*\.?[0-9]+(?:[eE][+-]?\d+)?)(ns|us|µs|μs|ms|s|k|K|M|G)?$/);
      const v = m ? Number(m[1]) * (m[2] ? TOKEN_UNITS[m[2]] : unitFactor) : NaN;
      if (Number.isFinite(v) && v > 0) values.push(v); else bad.push(t);
    });
    return { values, bad, truncated: tokens.length > MAX_VALUES };
  }

  function summarize(values) {
    const v = (values || []).filter(x => Number.isFinite(x) && x > 0);
    if (!v.length) return null;
    return { n: v.length, best: Math.max(...v), worst: Math.min(...v), median: P.median(v) };
  }

  // The number a list stands for in each comparison mode.
  const valueForMode = (s, mode) => (!s ? null : mode === "best" ? s.best : s.median);

  // ---------------------------------------------------------------- the field

  const usable = r => !EXCLUDED_STATS.has(r.statistic) && !EXCLUDED_QUALIFIERS.has(r.qualifier) && TRUSTED_TIERS.has(r.tier);

  // Every usable value of one quantity, from the headline rows and the per-device tables, in the display unit.
  function collect(meas, points, quantity, opts = {}) {
    const { types = null, exclude = null, metalOf = r => r.base_metal || "", substrateOf = r => r.substrate || "", yearOf = r => Number(r.year) } = opts;
    const factor = (METRICS[quantity] || { factor: 1 }).factor;
    const take = (r, origin) => {
      const si = Number(r.value_si), year = yearOf(r);
      if (r.quantity !== quantity || r.status !== "current" || !(si > 0) || !Number.isFinite(si) || !(year > 0)) return null;
      if ((types && !types.includes(r.type)) || (exclude && r.citekey === exclude) || !usable(r)) return null;
      return { citekey: r.citekey, device: r.device_id, year, type: r.type, metal: metalOf(r), substrate: substrateOf(r), statistic: r.statistic,
        qualifier: r.qualifier, value: si * factor, tier: r.tier, location: r.data_location, version: r.source_version, label: r.label || "", origin, how: "" };
    };
    return [...(meas || []).map(r => take(r, "headline")), ...(points || []).filter(r => r.kind === "per_device").map(r => take(r, "table"))].filter(Boolean);
  }

  function paperBest(entries) {
    const best = {};
    entries.forEach(e => { if (!best[e.citekey] || e.value > best[e.citekey].value) best[e.citekey] = e; });
    return Object.values(best);
  }

  function paperTypical(entries) {
    const byDev = {};
    entries.forEach(e => (byDev[`${e.citekey}~${e.device}`] ||= []).push(e));
    const typical = Object.values(byDev).map(list => {
      const stated = list.find(e => e.origin === "headline" && e.statistic === "median") || list.find(e => e.origin === "headline" && e.statistic === "mean");
      if (stated) return { ...stated, how: `stated ${stated.statistic}` };
      const tab = list.filter(e => e.origin === "table");
      if (tab.length < 3) return null;
      return { ...tab[0], value: P.median(tab.map(e => e.value)), label: "", statistic: "median", origin: "computed", how: `median of ${tab.length} table values, computed here` };
    }).filter(Boolean);
    return paperBest(typical);
  }

  function everyDevice(entries) {
    const hasTable = new Set(entries.filter(e => e.origin === "table").map(e => `${e.citekey}~${e.device}`));
    return entries.filter(e => e.origin === "table" || (!hasTable.has(`${e.citekey}~${e.device}`) && ONE_DEVICE_STATS.has(e.statistic)));
  }

  const fieldFor = (entries, mode) => (mode === "typical" ? paperTypical(entries) : mode === "each" ? everyDevice(entries) : paperBest(entries));

  // ---------------------------------------------------------------- where a value stands

  const valuesOf = list => list.map(x => (typeof x === "number" ? x : x.value)).filter(Number.isFinite);

  // Mid-rank: a tie counts as half better, half worse, so "better than" does not depend on how ties are ordered.
  function standing(value, list) {
    const v = valuesOf(list).sort((a, b) => a - b), n = v.length;
    if (!n || !(value > 0)) return { n, enough: false };
    const below = v.filter(x => x < value).length, ties = v.filter(x => x === value).length, above = n - below - ties;
    return { n, below, ties, above, rank: above + 1, better: (below + ties / 2) / n, median: P.median(v), best: v[n - 1], worst: v[0], enough: n >= MIN_N };
  }

  // A percentage for a sentence. Only a value above every other one may read 100, and only one below every other 0.
  function percentText(better, above, below) {
    const p = Math.round(better * 100);
    if (above > 0 && p >= 100) return 99;
    if (below > 0 && p <= 0) return 1;
    return p;
  }

  // The groups a value is compared against. A group is defined on entries, before one value per paper is taken, so a
  // paper with an Al and a Ta device enters the Ta group with its Ta device.
  function cohorts(entries, mode, { noun = "device", metal = "", substrate = "", year = 0, windowYears = 3 } = {}) {
    const unit = mode === "each" ? `${noun}s` : `${noun} papers`;
    const specs = [{ id: "all", label: `Every ${noun}`, sub: unit, test: () => true }];
    if (metal) specs.push({ id: "metal", label: `${metal} base metal`, sub: unit, test: e => e.metal === metal });
    if (substrate) specs.push({ id: "substrate", label: `On ${substrate}`, sub: unit, test: e => e.substrate === substrate });
    if (metal && substrate) specs.push({ id: "both", label: `${metal} on ${substrate}`, sub: unit, test: e => e.metal === metal && e.substrate === substrate });
    if (year) {
      const y0 = year - windowYears + 1;
      specs.push({ id: "recent", label: `Published ${y0} to ${year}`, sub: unit, test: e => e.year >= y0 && e.year <= year });
    }
    return specs.map(s => {
      const inGroup = entries.filter(s.test), list = fieldFor(inGroup, mode);
      return { ...s, list, papers: new Set(list.map(e => e.citekey)).size };
    });
  }

  function byYear(list, value) {
    const years = [...new Set(list.map(e => e.year))].sort((a, b) => a - b);
    let record = -Infinity;
    return years.map(y => {
      const vals = valuesOf(list.filter(e => e.year === y)), best = Math.max(...vals);
      record = Math.max(record, best);
      return { year: y, n: vals.length, median: P.median(vals), best, record, ratio: value > 0 ? value / record : null };
    });
  }

  // How long this value would have led the field. kind: "above" (past every stored value), "tie" (equal to the record),
  // "until" (the record until a later paper passed it) or "below" (below the earliest record).
  function recordUntil(value, list) {
    const fr = P.frontier(list.map(e => ({ x: e.year, y: e.value, e })));
    if (!fr.length || !(value > 0)) return null;
    const top = fr[fr.length - 1];
    if (value > top.y) return { kind: "above", top: top.e };
    if (value === top.y) return { kind: "tie", top: top.e };
    if (value <= fr[0].y) return { kind: "below", top: top.e };
    const over = fr.find(p => p.y > value);
    return { kind: "until", year: over.x, by: over.e, top: top.e };
  }

  const neighbours = (value, list, k = 3) => {
    const s = list.slice().sort((a, b) => a.value - b.value);
    return { above: s.filter(e => e.value >= value).slice(0, k), below: s.filter(e => e.value < value).slice(-k).reverse() };
  };

  function targets(value, list) {
    const v = valuesOf(list);
    if (!v.length) return [];
    return [["Field median", P.median(v)], ["Top quarter", P.quantile(v, 0.75)], ["Top 10 %", P.quantile(v, 0.9)], ["Record", Math.max(...v)]]
      .map(([label, target]) => ({ label, target, reached: value >= target, ratio: value > 0 ? target / value : null }));
  }

  // ---------------------------------------------------------------- growth over time, and Schoelkopf's law

  function rng(seed) {     // mulberry32, so every visitor sees the same interval
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Exponential growth, a Theil-Sen fit of log2(y) on the year. `points` is [{x: year, y}].
  // Every paper (record = false): with a 95 % interval from B bootstrap resamples of the papers. On synthetic fields that
  // follow an exact exponential trend with lognormal scatter it covers the true slope 95 to 97 % of the time.
  // Record path (record = true): the fit uses the record path, taken over all years and then cut to the period, so that
  // a period starts from real records and not from whatever came first inside it. It gets no interval. Resampling
  // papers does not give one, because almost every resample has the same few record papers on its path, so the slopes
  // barely vary: that interval covered the true slope only 33 to 42 % of the time on synthetic fields (Physics audit
  // 2026-12-01). A residual bootstrap that rebuilds the record path from the every-paper trend covers the trend's slope
  // well on such fields, but on the real data, whose best values spread out over time, it centres on the bulk trend and
  // excludes the record path's own slope. Therefore the law verdict uses the every-paper fit.
  function fitGrowth(points, { record = false, from = -Infinity, to = Infinity, B = 200, seed = 20130308 } = {}) {
    const select = pts => (record ? P.frontier(pts) : pts).filter(p => p.x >= from && p.x <= to);
    const base = select(points);
    if (base.length < MIN_FIT || new Set(base.map(p => p.x)).size < 3) return null;
    const fit = P.doubling(base);
    if (!fit) return null;
    let ci = null;
    if (!record) {
      const rand = rng(seed), slopes = [];
      for (let b = 0; b < B; b++) {
        const s = select(points.map(() => points[Math.floor(rand() * points.length)]));
        if (s.length >= 3) { const d = P.doubling(s); if (d) slopes.push(d.slope); }
      }
      if (slopes.length >= B / 2) ci = [P.quantile(slopes, 0.025), P.quantile(slopes, 0.975)];
    }
    return { ...fit, n: base.length, from: Math.min(...base.map(p => p.x)), to: Math.max(...base.map(p => p.x)), tenfold: fit.slope > 0 ? Math.log2(10) / fit.slope : Infinity, slopeCI: ci,
      tenfoldCI: ci ? [ci[1] > 0 ? Math.log2(10) / ci[1] : Infinity, ci[0] > 0 ? Math.log2(10) / ci[0] : Infinity] : null };
  }

  // The law, carried forward from an anchor point.
  const lawAt = (anchor, year) => anchor.y * 10 ** ((year - anchor.x) / LAW_TENFOLD_YEARS);

  // "slower", "faster", or "consistent" when the 95 % interval contains the law's rate. Null without an interval, so
  // null for a record-path fit.
  function lawVerdict(fit) {
    if (!fit || !fit.slopeCI) return null;
    return fit.slopeCI[1] < LAW_SLOPE ? "slower" : fit.slopeCI[0] > LAW_SLOPE ? "faster" : "consistent";
  }

  // ---------------------------------------------------------------- sanity checks on what was typed

  function checks({ T1, T2E, T2R, f01, record } = {}) {
    const out = [];
    const t2 = (v, name) => {
      if (T1 > 0 && v > 2 * T1 * 1.03) out.push({ level: "error", text: `${name} is above 2 T1, which physics does not allow for the same qubit at the same time. Check the units, or whether the two come from different cooldowns.` });
    };
    t2(T2E, "T2 echo");
    t2(T2R, "T2 Ramsey");
    if (T2E > 0 && T2R > 0 && T2R > T2E * 1.5) out.push({ level: "warn", text: "T2 Ramsey is well above T2 echo. An echo normally lengthens T2, so check which is which." });
    if (f01 != null && !(f01 >= 0.01 && f01 <= 30)) out.push({ level: "warn", text: "The qubit frequency is outside 0.01 to 30 GHz. It is expected in GHz." });
    if (record > 0 && T1 > 5 * record) out.push({ level: "warn", text: "This is more than five times the longest stored T1. Check the unit." });
    if (T1 > 0 && T1 < 0.1) out.push({ level: "warn", text: "This T1 is below 0.1 µs. Check the unit." });
    return out;
  }

  // ---------------------------------------------------------------- identifiers and duplicates

  // A new-style arXiv ID encodes its month. Rejects months that do not exist and months that have not happened yet.
  function arxivPlausible(id, now = new Date()) {
    const m = String(id).match(/^(\d{2})(\d{2})\.\d{4,5}$/);
    if (!m) return /^[a-z-]+(\.[A-Z]{2})?\/\d{7}$/.test(String(id));
    const yy = +m[1], mm = +m[2];
    if (mm < 1 || mm > 12) return false;
    return 2000 + yy < now.getFullYear() || (2000 + yy === now.getFullYear() && mm <= now.getMonth() + 1);
  }

  // The same folding as ascii_fold, norm_title and first_family in scripts/import_zotero.py.
  const asciiFold = s => String(s || "").replace(/\\[a-zA-Z]+\s*|\\./g, "").normalize("NFKD").replace(/[̀-ͯ]/g, "");
  const normTitle = t => asciiFold(t).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 60);
  function firstFamily(author) {
    let first = String(author || "").trim().split(/\s+and\s+/)[0].trim().replace(/^[{]+|[}]+$/g, "");
    let fam;
    if (first.includes(",")) {
      fam = first.split(",")[0];
      const w = fam.split(/\s+/);
      if (w.length > 1 && /^[A-Z]{1,3}$/.test(w[w.length - 1])) fam = w.slice(0, -1).join(" ");
    } else {
      const w = first.split(/\s+/);
      fam = w[w.length - 1] || "";
    }
    return asciiFold(fam).toLowerCase().replace(/[^a-z]/g, "");
  }
  const STOP = new Set(["a", "an", "the", "on", "of", "in", "for", "to", "and", "with", "by", "at", "from", "as", "is"]);
  const titleWords = t => new Set(asciiFold(t).toLowerCase().replace(/[{}$]/g, "").split(/[^a-z0-9]+/).filter(w => w && !STOP.has(w)));
  function titleSimilarity(a, b) {
    const x = titleWords(a), y = titleWords(b);
    if (!x.size || !y.size) return 0;
    let shared = 0;
    x.forEach(w => { if (y.has(w)) shared++; });
    return shared / (x.size + y.size - shared);
  }

  // Is this work already known? `known` is [{key, where, arxiv, doi, title, firstAuthor, year}].
  //   exact     the same arXiv ID or DOI, the arXiv ID of the DOI's preprint, or the same title
  //   likely    same first author, years within two, and titles that share most of their words
  //   possible  same first author within a year (the rule of scripts/import_zotero.py), often a retitled preprint
  //   new       none of those
  function duplicateCheck(work, known) {
    const arxiv = String(work.arxiv || "").toLowerCase(), doi = String(work.doi || "").toLowerCase();
    const nt = normTitle(work.title), fam = work.firstAuthor ? firstFamily(work.firstAuthor) : "";
    const exact = known.filter(k => (arxiv && String(k.arxiv || "").toLowerCase() === arxiv) || (doi && String(k.doi || "").toLowerCase() === doi) || (nt.length > 20 && normTitle(k.title) === nt));
    if (exact.length) return { status: "exact", matches: exact };
    if (!fam) return { status: "new", matches: [] };
    const same = known.filter(k => k.firstAuthor && firstFamily(k.firstAuthor) === fam).map(k => ({ ...k, similarity: titleSimilarity(work.title, k.title) }));
    const near = (k, dy) => work.year && k.year ? Math.abs(work.year - k.year) <= dy : true;
    const likely = same.filter(k => k.similarity >= 0.6 && near(k, 2)).sort((a, b) => b.similarity - a.similarity);
    if (likely.length) return { status: "likely", matches: likely };
    const possible = same.filter(k => near(k, 1)).sort((a, b) => b.similarity - a.similarity);
    return possible.length ? { status: "possible", matches: possible } : { status: "new", matches: [] };
  }

  // ---------------------------------------------------------------- would the weekly arXiv watch list it?

  // The same rules as PLATFORM, COHERENCE, STRONG, NUMBERS and score() in scripts/import_zotero.py, and digest() in
  // scripts/watch_arxiv.py.
  const PLATFORM = /transmon|fluxonium|xmon|gatemon|flux qubit|superconducting (qubit|circuit|quantum|resonator|cavit)|josephson|circuit qed|circuit quantum electrodynamics|cqed|kinetic inductance|niobium|tantalum/i;
  const COHERENCE = /\bT_?\{?[12]\}?\b|T\$?_\{?[12]|coheren|relaxation time|dephasing|energy relaxation|lifetime|quality factor|\bQ_?i\b|internal quality|loss tangent|two-level system|\bTLS\b|dielectric loss|quasiparticle|microsecond|millisecond|\bμs\b|\\mu ?s/i;
  const STRONG_SRC = String.raw`coherence time|relaxation time|\bT_?\{?1\}?\b|T\$?_\{?1|lifetime|internal quality factor|loss tangent|materials? (loss|platform)|surface (loss|treatment|oxide)|millisecond`;
  const NUMBERS = /\d+(\.\d+)?\s*(\\?\$?\\?(mu|μ)\$?\s?s|us\b|ms\b|microsecond|millisecond)|10\^?\{?[5-9]|\d\s*(×|\\times)\s*10/i;
  function relevance({ title = "", abstract = "" } = {}) {
    const blob = `${title} ${abstract} `;
    if (!(PLATFORM.test(blob) && COHERENCE.test(blob))) return 0;
    const strongCount = (blob.match(new RegExp(STRONG_SRC, "gi")) || []).length;
    return 2 * Number(new RegExp(STRONG_SRC, "i").test(title)) + strongCount + 2 * Number(NUMBERS.test(abstract));
  }
  // "top": listed with a suggest link. "collapsed": listed by title only. "no": the digest drops it.
  function watchVerdict(paper) {
    const score = relevance(paper);
    return { score, listed: score >= 1 ? "top" : PLATFORM.test(`${paper.title || ""} ${paper.abstract || ""}`) ? "collapsed" : "no" };
  }

  // ---------------------------------------------------------------- reading an abstract

  // Plain text from an abstract that may hold LaTeX math. Greek mu forms become one character.
  function normalizeTex(s) {
    return String(s || "")
      .replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&").replace(/\+\s*\/\s*-|\+-/g, "±")
      .replace(/\\(?:overline|bar|hat|tilde|langle|rangle|left|right)\b\s*/g, "")
      .replace(/\\(?:mathrm|text|rm|mathit|textrm)\s*\{([^{}]*)\}/g, "$1").replace(/\\rm\b\s*/g, "")
      .replace(/\\(?:textmu|upmu|mu)\b\s*/g, "µ").replace(/μ/g, "µ")
      .replace(/\\(?:sim|approx|simeq)\b\s*/g, "~").replace(/\\(?:gtrsim|gg|geq|ge)\b\s*/g, ">").replace(/\\(?:lesssim|ll|leq|le)\b\s*/g, "<")
      .replace(/\\times\b/g, "×").replace(/\\pm\b/g, "±").replace(/\\[,;:! ]/g, " ")
      .replace(/(\d)~(?=[µa-zA-Z])/g, "$1 ").replace(/[$]/g, "").replace(/[{}]/g, "")
      .replace(/₁/g, "1").replace(/₂/g, "2").replace(/\s+/g, " ").trim();
  }

  const TIME_RE = /(?:(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*)?\(?(\d+(?:\.\d+)?)(?:\s*±\s*\d+(?:\.\d+)?)?\)?[\s-]*(µs|us|ms|ns|microseconds?|milliseconds?|nanoseconds?|seconds?)(?![A-Za-z])/g;
  const TIME_FACTOR = { "µs": 1, us: 1, microsecond: 1, ms: 1e3, millisecond: 1e3, ns: 1e-3, nanosecond: 1e-3, second: 1e6 };
  const QKINDS = [
    ["T2E", /\bT_?2\s*[,^]?\s*(?:echo|hahn)\b|\bT_?2E\b|\bhahn[- ]echo\b|\becho (?:coherence |dephasing |decay )?times?\b/gi],
    ["T2R", /\bT_?2\s*\^?\s*\*|\bT_?2R\b|\bT_?2\s*[,^]?\s*ramsey\b|\bramsey\b/gi],
    ["T2CPMG", /\bdynamical decoupling\b|\bcpmg\b/gi],
    ["T2", /\bT_?2\b(?!\s*\^?\s*\*)|\bcoherence times?\b|\bdephasing times?\b/gi],
    ["T1", /\bT_?1\b|\b(?:energy[- ])?relaxation times?\b|\blifetimes?\b/gi],
  ];
  const NOT_COHERENCE = /\b(gate|pulse|readout|duration|integration|reset|ramp|anneal\w*|sputter\w*|etch\w*|bak\w*|oxidation|deposition|wait|delay|latency|shot|measurement time)\b/i;
  const NOT_COHERENCE_AFTER = /^[\s-]*(gates?|pulses?|readout|ramps?|duration|limit\w*)\b/i;
  // A value credited to earlier work is not what this paper measured.
  const OTHERS_WORK = /\b(previous(?:ly)?|prior|recent(?:ly)?|state[- ]of[- ]the[- ]art|compared (?:to|with))\b/i;

  // The nearest coherence word before a position, and every other one when the phrase says "both".
  function quantitiesBefore(before) {
    const hits = [];
    QKINDS.forEach(([kind, re]) => {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(before))) hits.push({ kind, end: m.index + m[0].length });
    });
    if (!hits.length) return [];
    hits.sort((a, b) => b.end - a.end);
    const out = [hits[0]];
    if (/\bboth\b/i.test(before)) hits.slice(1).forEach(h => { if (!out.some(x => x.kind === h.kind)) out.push(h); });
    return out;
  }
  const statisticNear = t => (/\bmedian\b/i.test(t) ? "median" : /\baverag|\bmean\b/i.test(t) ? "mean" : /\b(best|highest|maximum|longest|record|peak|up to|as high as|as long as|reaching|exceed\w*)\b/i.test(t) ? "best" : "");
  const qualifierNear = t => (/(exceed\w*|greater than|more than|above|over|>)\s*$/i.test(t) ? ">" : /(less than|below|under|<)\s*$/i.test(t) ? "<" : /(~|approximately|about|around|nearly|roughly)\s*$/i.test(t) ? "~" : "");

  // Values an abstract states, as leads for a person to check: [{quantity, value, unit, statistic, qualifier, snippet}].
  // T1 to T2CPMG are in µs, Qi and Qi_SP are dimensionless. Nothing here is ever stored.
  function extractFromAbstract(raw) {
    const text = normalizeTex(raw), out = [];
    const add = c => { if (!out.some(o => o.quantity === c.quantity && Math.abs(o.value - c.value) <= 1e-9 * c.value)) out.push(c); };
    const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z(])/);
    sentences.forEach(s => {
      TIME_RE.lastIndex = 0;
      let m;
      while ((m = TIME_RE.exec(s))) {
        const value = Number(m[2]) * (TIME_FACTOR[m[3]] ?? TIME_FACTOR[m[3].replace(/s$/, "")]);
        if (!(value >= 0.01 && value <= 1e7)) continue;
        const before = s.slice(Math.max(0, m.index - 110), m.index), after = s.slice(m.index + m[0].length, m.index + m[0].length + 24);
        let kinds = quantitiesBefore(before).filter(h => before.length - h.end <= 90).map(h => h.kind);
        if (!kinds.length) {
          const a = after.match(/^[\s-]*(T_?1\b|T_?2\b|lifetimes?\b|relaxation\b|coherence\b)/i);
          if (a) kinds = [/1|lifetime|relaxation/i.test(a[1]) ? "T1" : "T2"];
        }
        if (!kinds.length || NOT_COHERENCE.test(before.slice(-28)) || NOT_COHERENCE_AFTER.test(after) || /\bsub-?\s*$/i.test(before) || OTHERS_WORK.test(before.slice(-100))) continue;
        const stat = statisticNear(before.slice(-70) + after.slice(0, 12)), qual = qualifierNear(before);
        const snippet = s.slice(Math.max(0, m.index - 70), m.index + m[0].length + 14).trim();
        kinds.forEach(q => add({ quantity: q, value, unit: "µs", statistic: stat, qualifier: qual, snippet }));
      }
      const Q_RE = /\(?(\d+(?:\.\d+)?)(?:\s*±\s*\d+(?:\.\d+)?)?\)?\s*[×x]\s*10\s*\^?\s*(\d+)|(\d+(?:\.\d+)?)\s*(million|billion)\b/gi;
      while ((m = Q_RE.exec(s))) {
        const value = m[1] ? Number(m[1]) * 10 ** Number(m[2]) : Number(m[3]) * (/billion/i.test(m[4]) ? 1e9 : 1e6);
        const before = s.slice(Math.max(0, m.index - 110), m.index);
        if (!(value >= 1e3 && value <= 1e12) || !/quality factors?|\bQ_?i(?:nt)?\b|\bQ\b|Q-factor/i.test(before) || OTHERS_WORK.test(before.slice(-100))) continue;
        const single = /single[- ]photon|low[- ]power/i.test(s);
        add({ quantity: single ? "Qi_SP" : "Qi", value, unit: "", statistic: statisticNear(before.slice(-70)), qualifier: qualifierNear(before), snippet: s.slice(Math.max(0, m.index - 70), m.index + m[0].length + 14).trim() });
      }
    });
    return out;
  }

  // Which device, film and substrate a title and abstract name. Empty when it is unclear.
  function detectContext(raw) {
    const t = normalizeTex(raw);
    const count = re => (t.match(re) || []).length;
    const fl = count(/fluxonium/gi), tr = count(/transmon|xmon/gi), res = count(/resonator|\bcavit(?:y|ies)\b/gi);
    const dev = fl > tr ? "fluxonium" : tr > 0 ? "transmon" : res > 0 ? "resonator" : /flux qubit|gatemon/i.test(t) ? "qubit" : "";
    const metal = /tantalum/i.test(t) ? "Ta" : /rhenium/i.test(t) ? "Re" : /titanium nitride|\bTiN\b/.test(t) ? "TiN" : /\bNbTiN\b/.test(t) ? "NbTiN" : /\bNbN\b|niobium nitride/i.test(t) ? "NbN" : /niobium/i.test(t) ? "Nb" : /alumin(?:i)?um/i.test(t) ? "Al" : "";
    const sa = /sapphire/i.test(t), si = /\bsilicon\b/i.test(t) && !/silicon (?:nitride|oxide|dioxide)/i.test(t);
    return { dev, metal, substrate: sa && !si ? "sapphire" : si && !sa ? "silicon" : "" };
  }

  // ---------------------------------------------------------------- paper metadata

  // arXiv's API has no CORS headers, so a browser reads arXiv records through their DataCite DOI, 10.48550/arXiv.<id>.
  function parseDataCite(json, arxiv) {
    const a = json?.data?.attributes;
    if (!a) return null;
    const related = (a.relatedIdentifiers || []).find(r => r.relatedIdentifierType === "DOI" && /IsVersionOf|IsPreprintOf/i.test(r.relationType || "") && !/^10\.48550\//i.test(r.relatedIdentifier || ""));
    const creators = a.creators || [];
    return {
      title: a.titles?.[0]?.title || "", authors: creators.map(c => c.name || "").filter(Boolean), firstAuthor: creators[0]?.name || "",
      year: Number(a.publicationYear) || null, abstract: (a.descriptions || []).find(d => d.descriptionType === "Abstract")?.description || "",
      arxiv: arxiv || "", doi: related ? related.relatedIdentifier.toLowerCase() : "",
    };
  }

  function parseCrossref(json, doi) {
    const m = json?.message;
    if (!m) return null;
    const authors = (m.author || []).map(a => [a.family, a.given].filter(Boolean).join(", ")).filter(Boolean);
    const pre = [...(m.relation?.["has-preprint"] || []), ...(m.relation?.["is-preprint-of"] || [])].map(r => String(r.id || ""));
    const ax = pre.map(id => id.match(/(?:arxiv[.:/]|^)(\d{4}\.\d{4,5})/i)).find(Boolean);
    return {
      title: m.title?.[0] || "", authors, firstAuthor: authors[0] || "", year: m.issued?.["date-parts"]?.[0]?.[0] || m.published?.["date-parts"]?.[0]?.[0] || null,
      abstract: String(m.abstract || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), arxiv: ax ? ax[1] : "", doi: doi || "",
    };
  }

  // ---------------------------------------------------------------- courtesy limits in this browser

  // These protect the third-party lookup services and spare a visitor from double submissions. A browser cannot enforce
  // anything against someone determined, so the limit that matters is in scripts/intake_batch.py.
  const DAY_MS = 86400e3, HOUR_MS = 3600e3;
  const LIMITS = { lookup: { minGapMs: 3000, perHour: 30 }, suggest: { minGapMs: 0, perDay: 5 } };
  function allow(kind, history, now) {
    const rule = LIMITS[kind], hist = (history || []).filter(t => now - t < DAY_MS).sort((a, b) => a - b);
    const last = hist[hist.length - 1];
    if (rule.minGapMs && last != null && now - last < rule.minGapMs) return { ok: false, retryMs: rule.minGapMs - (now - last), history: hist };
    const hour = hist.filter(t => now - t < HOUR_MS);
    if (rule.perHour && hour.length >= rule.perHour) return { ok: false, retryMs: HOUR_MS - (now - hour[0]), history: hist };
    if (rule.perDay && hist.length >= rule.perDay) return { ok: false, retryMs: DAY_MS - (now - hist[0]), history: hist };
    return { ok: true, retryMs: 0, history: [...hist, now] };
  }

  // ---------------------------------------------------------------- the page state in a link

  const DEVS = ["transmon", "fluxonium", "qubit", "resonator"], MODES = ["best", "typical", "each"];
  const STATE_KEYS = ["id", "T1", "T2E", "T2R", "f", "Qi", "metal", "sub"];
  function decodeState(params, currentYear) {
    const clean = v => String(v ?? "").slice(0, 2000);
    const year = Number(params.get("year"));
    const s = { dev: DEVS.includes(params.get("dev")) ? params.get("dev") : "transmon", mode: MODES.includes(params.get("mode")) ? params.get("mode") : "best",
      metric: METRICS[params.get("metric")] ? params.get("metric") : "", unit: params.get("unit") === "ms" ? "ms" : "us",
      year: year >= 2000 && year <= 2100 ? year : currentYear, paper: clean(params.get("paper")) };
    STATE_KEYS.forEach(k => { s[k] = clean(params.get(k)); });
    return s;
  }
  function encodeState(s, currentYear) {
    const out = {};
    STATE_KEYS.forEach(k => { if (s[k]) out[k] = s[k]; });
    if (s.dev && s.dev !== "transmon") out.dev = s.dev;
    if (s.mode && s.mode !== "best") out.mode = s.mode;
    if (s.metric) out.metric = s.metric;
    if (s.unit === "ms") out.unit = "ms";
    if (s.year && s.year !== currentYear) out.year = s.year;
    if (s.paper) out.paper = s.paper;
    return out;
  }

  const api = { METRICS, MIN_N, MIN_FIT, MAX_VALUES, LAW_TENFOLD_YEARS, LAW_SLOPE, LIMITS, parseValues, summarize, valueForMode, usable, collect, paperBest, paperTypical, everyDevice, fieldFor,
    standing, percentText, cohorts, byYear, recordUntil, neighbours, targets, fitGrowth, lawAt, lawVerdict, checks, arxivPlausible, normTitle, firstFamily, titleSimilarity, duplicateCheck,
    relevance, watchVerdict, normalizeTex, extractFromAbstract, detectContext, parseDataCite, parseCrossref, allow, decodeState, encodeState };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.QVBenchmark = api;
})(typeof window !== "undefined" ? window : globalThis);
