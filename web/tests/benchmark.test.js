// Checks web/benchmark-engine.js.   node web/tests/benchmark.test.js
// The abstract texts below are invented for the test. They are not quoted from any paper.
const path = require("path");
const B = require(path.join(__dirname, "..", "benchmark-engine.js"));
let fails = 0;
const check = (name, ok, got) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}`}`); if (!ok) fails++; };
const near = (a, b, rel = 1e-9) => Math.abs(a - b) <= rel * Math.abs(b);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- what a visitor types
{
  const p = B.parseValues("85, 92;110\n74\t60");
  check("a pasted list splits on commas, semicolons, spaces, newlines and tabs", same(p.values, [85, 92, 110, 74, 60]) && !p.bad.length, p);
  check("a bare number takes the field's unit", same(B.parseValues("0.3", 1e3).values, [300]));
  check("a number with its own unit keeps it", same(B.parseValues("85us 300ns 1ms", 1e3).values, [85, 0.3, 1000]), B.parseValues("85us 300ns 1ms", 1e3).values);
  check("M and k suffixes", same(B.parseValues("2.5M 300k").values, [2.5e6, 3e5]));
  check("scientific notation", same(B.parseValues("1.2e6").values, [1.2e6]));
  check("junk, zero and negatives are reported, not used", same(B.parseValues("abc 0 -5 12").values, [12]) && B.parseValues("abc 0 -5 12").bad.length === 3, B.parseValues("abc 0 -5 12"));
  const many = B.parseValues(Array(B.MAX_VALUES + 50).fill("1").join(" "));
  check("a very long list is cut off and says so", many.values.length === B.MAX_VALUES && many.truncated);
  const s = B.summarize([10, 30, 20, 40]);
  check("summary of a list", s.n === 4 && s.best === 40 && s.worst === 10 && s.median === 25, s);
  check("summary of nothing", B.summarize([]) === null);
  check("best mode uses the largest, other modes the median", B.valueForMode(s, "best") === 40 && B.valueForMode(s, "typical") === 25 && B.valueForMode(s, "each") === 25);
}

// ---- the field
const row = (o) => ({ citekey: "a", device_id: "D1", quantity: "T1", value_si: "1e-4", status: "current", tier: "B", statistic: "best", qualifier: "", type: "transmon", base_metal: "Al", substrate: "Si", year: "2020", data_location: "Table I", source_version: "VoR", kind: "per_device", label: "", ...o });
{
  const c = (rows, opts) => B.collect(rows, [], "T1", opts);
  check("value in the display unit", near(c([row({})])[0].value, 100), c([row({})]));
  check("a superseded value is left out", c([row({ status: "superseded" })]).length === 0);
  check("tier C and D are left out", c([row({ tier: "C" })]).length === 0 && c([row({ tier: "D" })]).length === 0);
  ["min", "bound", "fit_parameter"].forEach(st => check(`statistic ${st} is left out`, c([row({ statistic: st })]).length === 0));
  check("a bound written with < or > is left out", c([row({ qualifier: ">" })]).length === 0 && c([row({ qualifier: "<" })]).length === 0);
  check("an approximate value stays", c([row({ qualifier: "~" })]).length === 1);
  check("other device types are left out", c([row({ type: "fluxonium" })], { types: ["transmon"] }).length === 0);
  check("the paper being benchmarked is left out", c([row({})], { exclude: "a" }).length === 0);
  check("a sweep is not a device", B.collect([], [row({ kind: "sweep" })], "T1").length === 0);
  check("a per-device table row is taken", B.collect([], [row({})], "T1")[0].origin === "table");
  check("other quantities are left out", c([row({ quantity: "T2E" })]).length === 0);
  check("a row without a year is left out", c([row({ year: "" })]).length === 0);
}

const e = (citekey, value, o = {}) => ({ citekey, device: "D1", year: 2020, type: "transmon", metal: "Al", substrate: "Si", statistic: "best", value, origin: "headline", how: "", ...o });
{
  const pb = B.paperBest([e("a", 10), e("a", 30), e("b", 20)]);
  check("one value per paper, the largest", pb.length === 2 && pb.find(x => x.citekey === "a").value === 30, pb);

  const stated = B.paperTypical([e("a", 50, { statistic: "median" }), e("a", 90, { origin: "table", statistic: "single" }), e("a", 95, { origin: "table", statistic: "single" }), e("a", 99, { origin: "table", statistic: "single" })]);
  check("a stated median wins over the table", stated[0].value === 50 && stated[0].how === "stated median", stated);
  const mean = B.paperTypical([e("a", 60, { statistic: "mean" })]);
  check("a stated mean is used when no median is stated", mean[0].value === 60, mean);
  const tab = B.paperTypical([10, 20, 60].map(v => e("a", v, { origin: "table", statistic: "single" })));
  check("no stated value: the median of the table, marked as computed", tab[0].value === 20 && tab[0].origin === "computed" && /computed/.test(tab[0].how), tab);
  check("a table of two is too small for a median", B.paperTypical([10, 20].map(v => e("a", v, { origin: "table" }))).length === 0);
  const twoDev = B.paperTypical([e("a", 10, { statistic: "median", device: "D1" }), e("a", 40, { statistic: "median", device: "D2" })]);
  check("a paper is represented by its best device group", twoDev.length === 1 && twoDev[0].value === 40, twoDev);

  const every = B.everyDevice([e("a", 100, { statistic: "max" }), e("a", 100, { origin: "table", statistic: "single" }), e("a", 80, { origin: "table", statistic: "single" }), e("b", 70, { statistic: "time_avg" }), e("c", 50, { statistic: "median" })]);
  check("every device: a headline copied from a table is not counted twice", every.filter(x => x.citekey === "a").length === 2, every);
  check("every device: a paper with no table keeps its single-device value", every.some(x => x.citekey === "b"));
  check("every device: a population median is not one device", !every.some(x => x.citekey === "c"));
}

// ---- where a value stands
{
  const list = [10, 20, 30, 40, 50].map(v => ({ value: v }));
  const s = B.standing(35, list);
  check("standing in the middle", s.n === 5 && s.below === 3 && s.above === 2 && s.rank === 3 && near(s.better, 0.6) && s.enough, s);
  const tie = B.standing(30, list);
  check("a tie counts as half", near(tie.better, 0.5) && tie.ties === 1 && tie.rank === 3, tie);
  check("above everything is 100 %", B.standing(99, list).better === 1 && B.standing(99, list).rank === 1);
  check("below everything is 0 %", B.standing(1, list).better === 0);
  check("a group of four is too small to rank", !B.standing(35, list.slice(0, 4)).enough);
  check("an empty group", B.standing(35, []).n === 0 && !B.standing(35, []).enough);
  check("only a value above all others reads 100", B.percentText(0.998, 1, 500) === 99 && B.percentText(1, 0, 5) === 100);
  check("only a value below all others reads 0", B.percentText(0.002, 500, 1) === 1 && B.percentText(0, 5, 0) === 0);

  const ents = [e("a", 100, { metal: "Al", device: "D1" }), e("a", 300, { metal: "Ta", device: "D2", substrate: "sapphire" }), e("b", 200, { metal: "Ta", year: 2025, substrate: "sapphire" })];
  const groups = B.cohorts(ents, "best", { noun: "transmon", metal: "Al", substrate: "Si", year: 2026 });
  const al = groups.find(g => g.id === "metal");
  check("a paper enters a material group with its device of that material", al.list.length === 1 && al.list[0].value === 100, al);
  check("groups named by what was chosen", same(groups.map(g => g.id), ["all", "metal", "substrate", "both", "recent"]), groups.map(g => g.id));
  const recent = groups.find(g => g.id === "recent");
  check("the recent group is the three years up to the year measured", recent.list.length === 1 && recent.list[0].citekey === "b", recent);
  check("no material chosen, no material group", B.cohorts(ents, "best", { noun: "x" }).length === 1);

  const yrs = B.byYear([e("a", 10, { year: 2010 }), e("b", 30, { year: 2012 }), e("c", 20, { year: 2014 })], 60);
  check("the record so far never falls", same(yrs.map(y => y.record), [10, 30, 30]), yrs);
  check("the value against the record of each year", same(yrs.map(y => y.ratio), [6, 2, 2]), yrs);

  const rl = [e("a", 10, { year: 2010 }), e("b", 30, { year: 2012 }), e("c", 90, { year: 2015 })];
  check("above the record", B.recordUntil(100, rl).kind === "above");
  check("equal to the record", B.recordUntil(90, rl).kind === "tie");
  const u = B.recordUntil(50, rl);
  check("would have led until a later paper passed it", u.kind === "until" && u.year === 2015 && u.by.citekey === "c", u);
  check("below the earliest record", B.recordUntil(5, rl).kind === "below");

  const nb = B.neighbours(25, [10, 20, 30, 40].map(v => ({ value: v })), 1);
  check("the nearest above and below", nb.above[0].value === 30 && nb.below[0].value === 20, nb);
  const tg = B.targets(25, [10, 20, 30, 40].map(v => ({ value: v })));
  check("targets end at the record", tg[3].label === "Record" && tg[3].target === 40 && !tg[3].reached && near(tg[3].ratio, 1.6), tg);
  check("a reached target says so", B.targets(99, [10, 20].map(v => ({ value: v })))[0].reached);
}

// ---- growth over time and the law
{
  check("the law's slope is a tenfold in three years", near(B.LAW_SLOPE * B.LAW_TENFOLD_YEARS, Math.log2(10)));
  check("the law carried forward from an anchor", near(B.lawAt({ x: 2011, y: 60 }, 2014), 600));
  const law = Array.from({ length: 16 }, (_, i) => ({ x: 2010 + i, y: 10 * 10 ** (i / 3) }));
  const f = B.fitGrowth(law, {});
  check("a series on the law gives tenfold in three years", near(f.tenfold, 3, 1e-6), f.tenfold);
  check("it is consistent with the law", B.lawVerdict(f) === "consistent", B.lawVerdict(f));
  const slow = Array.from({ length: 16 }, (_, i) => ({ x: 2010 + i, y: 10 * 10 ** (i / 12) }));
  const fs = B.fitGrowth(slow, {});
  check("a slower series is reported as slower", near(fs.tenfold, 12, 1e-6) && B.lawVerdict(fs) === "slower", [fs.tenfold, B.lawVerdict(fs)]);
  const noisy = Array.from({ length: 30 }, (_, i) => ({ x: 2000 + (i % 25), y: 2 ** (i / 5) * (1 + 0.3 * Math.sin(i * 7)) }));
  check("the interval repeats exactly with the same seed", same(B.fitGrowth(noisy, {}).slopeCI, B.fitGrowth(noisy, {}).slopeCI));
  const ci = B.fitGrowth(noisy, {}).slopeCI;
  check("the interval is ordered", ci[0] <= ci[1], ci);
  check("too few points gives no fit", B.fitGrowth(law.slice(0, 3), {}) === null);
  check("three papers in one year give no fit", B.fitGrowth([{ x: 2020, y: 1 }, { x: 2020, y: 2 }, { x: 2020, y: 3 }, { x: 2021, y: 4 }], {}) === null);
  const rec = B.fitGrowth([...law, { x: 2012, y: 1 }, { x: 2019, y: 2 }], { record: true });
  check("the record path ignores papers below the record", rec.n === 16 && near(rec.tenfold, 3, 1e-6), rec);
  const late = B.fitGrowth(law, { record: true, from: 2020 });
  check("a period starts from real records", late.from === 2020 && late.n === 6, [late.from, late.n]);
  check("no interval, no verdict", B.lawVerdict(null) === null);
  // Physics audit 2026-12-01: a bootstrap of the record path covered the true slope a third of the time, so the record
  // path is quoted without an interval and gives no verdict. The every-paper fit keeps its interval.
  check("the record path has no interval and no verdict", rec.slopeCI === null && rec.tenfoldCI === null && B.lawVerdict(rec) === null);
  check("the every-paper fit keeps its interval", Array.isArray(B.fitGrowth(noisy, {}).slopeCI));
}

// ---- sanity checks
{
  const levels = o => B.checks(o).map(c => c.level);
  check("T2 above 2 T1 is an error", same(levels({ T1: 50, T2E: 120 }), ["error"]));
  check("the 3 % rounding allowance of validate.py", same(levels({ T1: 50, T2E: 102.9 }), []));
  check("T2 Ramsey well above T2 echo", levels({ T1: 100, T2E: 50, T2R: 120 }).includes("warn"));
  check("a frequency in Hz or MHz is caught", levels({ f01: 4800 }).includes("warn"));
  check("far above the record is caught as a unit slip", levels({ T1: 90000, record: 1700 }).includes("warn"));
  check("nothing typed, nothing to say", levels({}).length === 0);
}

// ---- identifiers and duplicates
{
  const now = new Date(2026, 10, 9);
  check("a real arXiv ID", B.arxivPlausible("2003.00024", now));
  check("month 13 does not exist", !B.arxivPlausible("2013.00024", now));
  check("a future month is not possible", !B.arxivPlausible("2612.00001", now) && !B.arxivPlausible("2701.00001", now));
  check("this month is possible", B.arxivPlausible("2611.00001", now));
  check("an old-style ID", B.arxivPlausible("cond-mat/0703002", now));
  check("title folding matches the Python rule", B.normTitle("Biznárová: A {T}ransmon's $T_1$") === "biznarovaatransmonst1", B.normTitle("Biznárová: A {T}ransmon's $T_1$"));
  check("first author, Family, Given", B.firstFamily("Place, Alex P. M. and Rodgers, Lila") === "place");
  check("first author, Given Family", B.firstFamily("Alex Place and Lila Rodgers") === "place");
  check("first author, PubMed initials", B.firstFamily("Bland MP, Bahrami F") === "bland");
  check("identical titles are similarity 1", B.titleSimilarity("Long lived transmon qubits", "Long-lived transmon qubits") === 1);
  check("unrelated titles are near 0", B.titleSimilarity("Long lived transmon qubits", "Kinetic inductance of NbN films") < 0.1);

  const known = [{ key: "place2020new", where: "cvault", arxiv: "2003.00024", doi: "10.1038/s41467-021-22030-5", title: "New material platform for superconducting transmon qubits", firstAuthor: "Place, Alex and Rodgers, Lila", year: 2021 },
    { key: "smith2025queued", where: "candidates", arxiv: "2501.00001", doi: "", title: "A queued study of resonators", firstAuthor: "Smith, Jo", year: 2025 }];
  const dc = w => B.duplicateCheck(w, known);
  check("the same arXiv ID", dc({ arxiv: "2003.00024" }).status === "exact");
  check("the same DOI, whatever its case", dc({ doi: "10.1038/S41467-021-22030-5" }).status === "exact");
  check("an arXiv preprint whose DOI is the published version", dc({ arxiv: "9999.99999", doi: "10.1038/s41467-021-22030-5" }).matches[0].key === "place2020new");
  check("the same title under another identifier", dc({ arxiv: "1111.11111", title: "New Material Platform for Superconducting Transmon Qubits." }).status === "exact");
  check("the intake queue counts as known", dc({ arxiv: "2501.00001" }).matches[0].where === "candidates");
  check("same author with a reworded title is likely the same", dc({ arxiv: "1111.11111", title: "A new material platform for transmon qubits", firstAuthor: "Place, A.", year: 2020 }).status === "likely", dc({ arxiv: "1111.11111", title: "A new material platform for transmon qubits", firstAuthor: "Place, A.", year: 2020 }));
  check("same author within a year, different title, is flagged to check", dc({ arxiv: "1111.11111", title: "Fluxonium readout", firstAuthor: "Place, A.", year: 2021 }).status === "possible");
  check("same author years apart is new", dc({ arxiv: "1111.11111", title: "Fluxonium readout", firstAuthor: "Place, A.", year: 2010 }).status === "new");
  check("a different author is new", dc({ arxiv: "1111.11111", title: "Fluxonium readout", firstAuthor: "Jones, B.", year: 2021 }).status === "new");
  check("nothing known about it is new", dc({ arxiv: "1111.11111" }).status === "new");
}

// ---- the weekly arXiv watch
{
  check("coherence numbers in a transmon abstract are listed first", B.watchVerdict({ title: "Coherence of a transmon", abstract: "We measure a T1 of 100 us in a transmon." }).listed === "top");
  check("a circuit without coherence words is listed by title", B.watchVerdict({ title: "Josephson mixers", abstract: "We build a parametric amplifier." }).listed === "collapsed");
  check("no circuit at all is dropped", B.watchVerdict({ title: "Spin qubits", abstract: "A long coherence time in silicon." }).listed === "no");
  check("the score counts strong words and numbers as in Python", B.relevance({ title: "Coherence time of a transmon", abstract: "A coherence time of 100 us." }) === 6, B.relevance({ title: "Coherence time of a transmon", abstract: "A coherence time of 100 us." }));
}

// ---- reading an abstract
{
  const x = t => B.extractFromAbstract(t);
  const one = (t, q) => x(t).find(c => c.quantity === q);
  check("plain T1 in microseconds", one("We reach T1 = 120 us in this chip.", "T1").value === 120);
  check("LaTeX T_1 with a mu", near(one("A qubit with $T_1 = 300\\,\\mu$s is shown.", "T1").value, 300));
  check("T$_{1}$ with braces", one("The T$_{1}$ of 85 $\\mu$s is stable.", "T1").value === 85);
  check("a Greek mu and a micro sign are the same", one("T1 of 20 μs here.", "T1").value === 20 && one("T1 of 20 µs here.", "T1").value === 20);
  check("an overline does not hide the quantity", one("We find the mean $\\overline{T_{1}}$ = 49 $\\mu$s over days.", "T1").statistic === "mean");
  check("milliseconds convert", near(one("Lifetimes exceeding 1.2 milliseconds are seen.", "T1").value, 1200));
  check("the word exceeding is a lower bound", one("Lifetimes exceeding 1.2 ms are seen.", "T1").qualifier === ">");
  check("an escaped > is a lower bound", one("We see T1 &gt; 100 microseconds in one chip.", "T1").qualifier === ">");
  check("about marks an approximate value", one("A T1 of about 50 us is typical.", "T1").qualifier === "~");
  check("a median is recognized", one("The median T1 is 75 us.", "T1").statistic === "median");
  check("a maximum is recognized", one("We report a maximum T1 of 700 us.", "T1").statistic === "best");
  check("an uncertainty is not the value", one("A maximum T1 of (666 +/- 33) us is found.", "T1").value === 666, x("A maximum T1 of (666 +/- 33) us is found."));
  check("an uncertainty with a plus-minus sign", one("We see T1 of 400 ± 20 us.", "T1").value === 400);
  check("T2 echo", one("We measure T2E of 90 us.", "T2E").value === 90);
  check("an echo time", one("An echo time of 40 us is seen.", "T2E").value === 40);
  check("T2 star is Ramsey", one("We find T_2^* = 30 us.", "T2R").value === 30);
  check("Hahn echo", one("The Hahn echo reaches 55 us.", "T2E").value === 55);
  check("a plain coherence time stays unspecified", one("Coherence times of 80 us are reached.", "T2").value === 80);
  const both = x("Both lifetimes and coherence times exceed 0.3 ms.");
  check("both ... and ... gives each quantity", both.some(c => c.quantity === "T1") && both.some(c => c.quantity === "T2"), both);
  check("a gate time is not a coherence time", x("With a T1 of 100 us we run 20 ns gates.").every(c => c.value !== 0.02), x("With a T1 of 100 us we run 20 ns gates."));
  check("sub-10-ns is not a coherence time", x("A relaxation time of seconds enabling sub-10-ns gates.").length === 0, x("A relaxation time of seconds enabling sub-10-ns gates."));
  check("a limit is not a measurement", x("The noise produces a 0.8 ms limit on dephasing times.").length === 0, x("The noise produces a 0.8 ms limit on dephasing times."));
  check("credited to earlier work is skipped", x("Previously reported qubits had T1 of 5 us. We do better.").length === 0, x("Previously reported qubits had T1 of 5 us. We do better."));
  check("a number with no coherence word is skipped", x("The chip was cooled for 30 ms by a pump.").length === 0, x("The chip was cooled for 30 ms by a pump."));
  check("a Q as a power of ten", one("Internal quality factors of 2.5 x 10^6 are shown.", "Qi").value === 2.5e6);
  check("a Q in words", one("Quality factors reach 3 million.", "Qi").value === 3e6);
  check("single photon is labelled", one("A quality factor of 1.9 million at low power.", "Qi_SP").value === 1.9e6);
  check("an uncertainty on a Q is not the value", x("A Q of 3.69 ± 0.42 × 10^6 is shown.").every(c => c.value === 3.69e6), x("A Q of 3.69 ± 0.42 × 10^6 is shown."));
  check("an upper bound on a Q is marked", one("Losses keep the quality factor to less than 20 million.", "Qi").qualifier === "<");
  check("the same value twice is listed once", x("T1 is 50 us. We confirm T1 of 50 us.").length === 1, x("T1 is 50 us. We confirm T1 of 50 us."));
  check("nothing in an empty abstract", x("").length === 0 && x(null).length === 0);

  const d = t => B.detectContext(t);
  check("a tantalum transmon on sapphire", same(d("Tantalum transmon qubits on sapphire"), { dev: "transmon", metal: "Ta", substrate: "sapphire" }), d("Tantalum transmon qubits on sapphire"));
  check("fluxonium outnumbers a transmon comparison", d("A fluxonium, a fluxonium, compared with a transmon").dev === "fluxonium");
  check("a resonator paper", d("Niobium resonators on silicon").dev === "resonator" && d("Niobium resonators on silicon").substrate === "silicon");
  check("silicon nitride is not a silicon substrate", d("Transmons with silicon nitride").substrate === "");
  check("both substrates named: unclear", d("Transmons on silicon and sapphire").substrate === "");
}

// ---- paper metadata
{
  const dc = B.parseDataCite({ data: { attributes: { titles: [{ title: "A title" }], creators: [{ name: "Place, Alex" }, { name: "Rodgers, Lila" }], publicationYear: 2020, descriptions: [{ descriptionType: "Abstract", description: "Text" }],
    relatedIdentifiers: [{ relationType: "IsVersionOf", relatedIdentifierType: "DOI", relatedIdentifier: "10.1038/ABC" }] } } }, "2003.00024");
  check("DataCite fields", dc.title === "A title" && dc.firstAuthor === "Place, Alex" && dc.year === 2020 && dc.abstract === "Text" && dc.arxiv === "2003.00024", dc);
  check("DataCite gives the published DOI, in lower case", dc.doi === "10.1038/abc", dc);
  check("a missing record is null", B.parseDataCite({}, "x") === null && B.parseCrossref({}, "x") === null);
  const cr = B.parseCrossref({ message: { title: ["T"], author: [{ family: "Smith", given: "Jo" }], issued: { "date-parts": [[2024, 3]] }, abstract: "<jats:p>Some text</jats:p>", relation: { "has-preprint": [{ id: "10.48550/arXiv.2301.07848" }] } } }, "10.1/x");
  check("Crossref fields, tags removed", cr.firstAuthor === "Smith, Jo" && cr.year === 2024 && cr.abstract === "Some text" && cr.doi === "10.1/x", cr);
  check("Crossref gives the arXiv ID of the preprint", cr.arxiv === "2301.07848", cr);
}

// ---- courtesy limits
{
  const t0 = 1e12;
  const first = B.allow("lookup", [], t0);
  check("the first lookup is allowed and recorded", first.ok && first.history.length === 1);
  const soon = B.allow("lookup", first.history, t0 + 1000);
  check("a lookup within 3 s waits", !soon.ok && soon.retryMs === 2000, soon);
  check("a lookup after 3 s is allowed", B.allow("lookup", first.history, t0 + 3001).ok);
  const hour = Array.from({ length: 30 }, (_, i) => t0 + i * 10000);
  check("the 31st lookup in an hour waits", !B.allow("lookup", hour, t0 + 301000).ok);
  check("lookups older than an hour stop counting", B.allow("lookup", hour, t0 + 3700000 + 290000).ok);
  const five = Array.from({ length: 5 }, (_, i) => t0 + i);
  check("the 6th suggestion in a day waits", !B.allow("suggest", five, t0 + 1000).ok);
  check("suggestions older than a day stop counting", B.allow("suggest", five, t0 + 86400e3 + 10).ok);
  check("a missing history is fine", B.allow("suggest", null, t0).ok);
}

// ---- the page state in a link
{
  const p = q => new URLSearchParams(q);
  const d = B.decodeState(p("T1=85,92&metal=Ta&sub=sapphire&mode=typical&dev=fluxonium&unit=ms&year=2024"), 2026);
  check("a link restores the page", d.T1 === "85,92" && d.metal === "Ta" && d.mode === "typical" && d.dev === "fluxonium" && d.unit === "ms" && d.year === 2024, d);
  const j = B.decodeState(p("dev=evil&mode=nope&metric=zzz&year=99999&unit=km"), 2026);
  check("junk in a link falls back to defaults", j.dev === "transmon" && j.mode === "best" && j.metric === "" && j.year === 2026 && j.unit === "us", j);
  check("a very long parameter is cut", B.decodeState(p(`T1=${"9".repeat(5000)}`), 2026).T1.length === 2000);
  const e2 = B.encodeState({ dev: "transmon", mode: "best", year: 2026, unit: "us", T1: "85", metal: "", metric: "" }, 2026);
  check("defaults stay out of the link", same(e2, { T1: "85" }), e2);
  const round = B.decodeState(p(new URLSearchParams(B.encodeState({ ...d, year: 2024 }, 2026)).toString()), 2026);
  check("encode then decode gives the same state", round.T1 === d.T1 && round.dev === d.dev && round.year === 2024 && round.mode === d.mode && round.unit === d.unit, round);
}
process.exit(fails ? 1 : 0);
