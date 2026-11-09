// Checks web/analyze-engine.js.   node web/tests/analyze.test.js
const path = require("path");
const A = require(path.join(__dirname, "..", "analyze-engine.js"));
let fails = 0;
const check = (name, ok, got) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}`}`); if (!ok) fails++; };
const near = (a, b) => Math.abs(a - b) < 1e-12;

const s = A.summary([5, 1, 3, 2, 4]);
check("summary of 1..5", s.n === 5 && s.median === 3 && s.q1 === 2 && s.q3 === 4 && s.min === 1 && s.max === 5, s);
check("quantile interpolates", near(A.quantile([0, 10], 0.25), 2.5), A.quantile([0, 10], 0.25));
check("tags split on ;", JSON.stringify(A.tags("piranha; hf_dip; ")) === JSON.stringify(["piranha", "hf_dip"]), A.tags("piranha; hf_dip; "));
check("levels: 0 first, then numbers", JSON.stringify(A.orderLevels(["500", "1", "0", "150"])) === JSON.stringify(["0", "1", "150", "500"]), A.orderLevels(["500", "1", "0", "150"]));

// Only the clean changes: ratio of medians, "only_change".
const r1 = [{ v: 100, attrs: { clean: "0", lid: "0" } }, { v: 120, attrs: { clean: "0", lid: "0" } }, { v: 200, attrs: { clean: "1", lid: "0" } }];
const e1 = A.effect(r1, "clean", ["lid"]);
check("only change: ratio 200/110", near(e1.comparisons[0].ratio, 200 / 110) && e1.comparisons[0].control === "only_change", e1.comparisons[0]);

// The clean and the lid change together on every device: confounded, pooled ratio.
const r2 = [{ v: 100, attrs: { clean: "0", lid: "0" } }, { v: 300, attrs: { clean: "1", lid: "1" } }];
const e2 = A.effect(r2, "clean", ["lid"]);
check("confounded", e2.comparisons[0].control === "confounded" && near(e2.comparisons[0].ratio, 3) && e2.alsoVaries[0] === "lid", e2);

// Matched: within lid=0 the clean doubles T1, within lid=1 it triples it. Effect = median(2, 3) = 2.5, pooled differs.
const r3 = [{ v: 100, attrs: { clean: "0", lid: "0" } }, { v: 200, attrs: { clean: "1", lid: "0" } },
  { v: 50, attrs: { clean: "0", lid: "1" } }, { v: 150, attrs: { clean: "1", lid: "1" } }, { v: 160, attrs: { clean: "1", lid: "1" } }];
const e3 = A.effect(r3, "clean", ["lid"]);
check("matched groups", e3.comparisons[0].control === "matched" && e3.comparisons[0].matchedGroups === 2 && near(e3.comparisons[0].ratio, (2 + 155 / 50) / 2), e3.comparisons[0]);
check("blank level left out, one level gives null", A.effect([{ v: 1, attrs: { a: "" } }, { v: 2, attrs: { a: "x" } }], "a", []) === null, null);

check("verdict higher is better", A.verdict("T1", 1.5) === "better" && A.verdict("T1", 0.5) === "worse" && A.verdict("T1", 1.05) === "flat", null);
check("verdict lower is better for loss", A.verdict("tan_delta", 0.5) === "better", A.verdict("tan_delta", 0.5));

const g = A.grouped([{ v: 1, groups: ["Al"], paper: "a" }, { v: 3, groups: ["Al"], paper: "a" }, { v: 10, groups: ["Al", "Ta"], paper: "b" }, { v: 5, groups: [], paper: "c" }]);
const al = g.find(x => x.group === "Al");
check("grouped: tags put a row in two groups", al.stats.n === 3 && g.find(x => x.group === "Ta").stats.n === 1 && g.find(x => x.group === "not stated").stats.n === 1, g);
const gp = A.grouped([{ v: 1, groups: ["Al"], paper: "a" }, { v: 3, groups: ["Al"], paper: "a" }, { v: 10, groups: ["Al"], paper: "b" }], { perPaper: true });
check("grouped per paper: one median per paper", gp[0].stats.n === 2 && gp[0].values[0].v === 2 && gp[0].stats.median === 6, gp[0]);

const att = A.attenuationByStage([{ part: "attenuator", stage: "4K", dB: 20 }, { part: "attenuator", stage: "mxc", dB: 10, count: 2 },
  { part: "attenuator", stage: "mxc", dB: 3, optional: true }, { part: "lowpass_filter", stage: "mxc" }], ["4K", "still", "mxc"]);
check("attenuation by stage", JSON.stringify(att) === JSON.stringify([{ stage: "4K", dB: 20 }, { stage: "mxc", dB: 20 }]), att);

// How sure a comparison is. Reference values from scipy 1.18 (stats.mannwhitneyu, spearmanr, theilslopes).
const rel = (a, b, tol) => Math.abs(a - b) <= tol * Math.abs(b);
const mw1 = A.mannWhitney([200, 180, 150, 240, 210], [100, 120, 90, 110]);
check("Mann-Whitney exact, no ties (scipy p = 0.015873)", mw1.method === "exact" && mw1.U1 === 20 && rel(mw1.p, 0.015873015873015872, 1e-12), mw1);
const mw2 = A.mannWhitney([3, 4, 4, 5, 5, 6], [1, 2, 2, 3, 3, 3, 4]);
check("Mann-Whitney with ties, normal approximation (scipy p = 0.0130)", mw2.method === "asymptotic" && mw2.U1 === 38.5 && rel(mw2.p, 0.012999854364387305, 1e-6), mw2);
const sp = A.spearman([1, 2, 3, 4, 5, 6], [2, 1, 4, 3, 6, 5]);
check("Spearman rho and p (scipy 0.82857, 0.041563)", rel(sp.rho, 0.8285714285714287, 1e-12) && rel(sp.p, 0.04156268221574335, 1e-9), sp);
const ts = A.theilSen([0, 1, 2, 3, 4], [1, 2, 3, 4, 30]);
check("Theil-Sen ignores the outlier (scipy slope 1, intercept 1)", ts.slope === 1 && ts.intercept === 1, ts);
const bs1 = A.bootstrapRatio([{ a: [100, 110, 90, 105], b: [300, 310, 290, 320] }]), bs2 = A.bootstrapRatio([{ a: [100, 110, 90, 105], b: [300, 310, 290, 320] }]);
check("bootstrap is repeatable and brackets the ratio", bs1.lo === bs2.lo && bs1.hi === bs2.hi && bs1.lo < 300 / 102.5 && bs1.hi > 300 / 102.5 && bs1.lo > 2, bs1);
// A clear change, an unclear one and one with too few devices.
const rowsOf = (base, chg) => [...base.map(v => ({ v, attrs: { x: "0" } })), ...chg.map(v => ({ v, attrs: { x: "1" } }))];
const st = (base, chg) => { const rs = rowsOf(base, chg), e = A.effect(rs, "x", []); return A.strength(rs, e, e.comparisons[0], { variable: "x" }); };
check("evidence clear", st([100, 110, 90, 105, 95], [300, 310, 290, 320, 280]).evidence === "clear", st([100, 110, 90, 105, 95], [300, 310, 290, 320, 280]));
check("evidence unresolved", st([100, 300, 90, 250, 120], [130, 280, 100, 240, 150]).evidence === "unresolved", st([100, 300, 90, 250, 120], [130, 280, 100, 240, 150]));
check("evidence few", st([100, 110], [300, 310, 290]).evidence === "few", null);
const st3 = A.strength(r3, e3, e3.comparisons[0], { variable: "clean" });
check("matched groups: no pooled test, groups agree 2 of 2", st3.test === null && st3.agree === 2, st3);
const cl = A.bootstrapRatio([{ a: [1], b: [2] }, { a: [1], b: [3] }, { a: [1], b: [4] }]);
check("cluster bootstrap: groups of one device each still give an interval", cl.hi > cl.lo && cl.lo >= 2 && cl.hi <= 4, cl);
const one = A.bootstrapRatio([{ a: [1], b: [2] }]);
check("one pair: an interval of no width", one.lo === 2 && one.hi === 2, one);
// The whole bootstrap, not only its ends: with 3 values a side the median of a resample can only be one of the 3
// values, so the ratio takes at most 9 distinct values (the staircase a reader sees for n = 3).
const bs3 = A.bootstrapRatio([{ a: [100, 110, 90], b: [300, 310, 290] }]);
check("bootstrap returns its sorted resamples", bs3.samples.length === bs3.reps && bs3.samples.every((v, i) => !i || v >= bs3.samples[i - 1]) && bs3.samples[0] <= bs3.lo && bs3.samples[bs3.samples.length - 1] >= bs3.hi, bs3.reps);
check("n = 3 a side: at most 9 distinct ratios", new Set(bs3.samples).size === 9, new Set(bs3.samples).size);
check("reps can be set", A.bootstrapRatio([{ a: [1, 2, 3], b: [4, 5, 6] }], { reps: 200 }).reps === 200, null);
check("strength passes reps and seed through", A.strength(rowsOf([1, 2, 3], [4, 5, 6]), A.effect(rowsOf([1, 2, 3], [4, 5, 6]), "x", []), A.effect(rowsOf([1, 2, 3], [4, 5, 6]), "x", []).comparisons[0], { variable: "x", reps: 500, seed: 7 }).ci.reps === 500, null);
// Smallest p an exact Mann-Whitney test can give: 2 / C(n1 + n2, n1), the p of the most lopsided split itself.
check("choose", A.choose(6, 3) === 20 && A.choose(10, 4) === 210 && A.choose(5, 0) === 1 && A.choose(3, 5) === 0, null);
check("smallest Mann-Whitney p at 3 vs 3 is 0.10", near(A.minMannWhitneyP(3, 3), 0.1) && near(A.mannWhitney([1, 2, 3], [4, 5, 6]).p, 0.1), A.minMannWhitneyP(3, 3));
check("smallest Mann-Whitney p at 4 vs 3 is 2/35", near(A.minMannWhitneyP(4, 3), 2 / 35) && near(A.mannWhitney([1, 2, 3, 4], [5, 6, 7]).p, 2 / 35), A.minMannWhitneyP(4, 3));
check("smallest Mann-Whitney p at 5 vs 4 equals the engine's extreme case", near(A.minMannWhitneyP(5, 4), A.mannWhitney([1, 2, 3, 4, 5], [6, 7, 8, 9]).p), A.minMannWhitneyP(5, 4));
check("no test, no smallest p", A.minMannWhitneyP(0, 3) === null, null);
check("strength reports minP for a tested comparison, null for matched groups", near(st([1, 2, 3], [4, 5, 6]).minP, 0.1) && st3.minP === null, st([1, 2, 3], [4, 5, 6]).minP);
// Multiplicity. Reference values from R: p.adjust(c(0.01, 0.04, 0.03, 0.005), "holm") and "BH".
const same = (xs, ys) => xs.length === ys.length && xs.every((x, i) => (x == null && ys[i] == null) || (Number.isNaN(x) && Number.isNaN(ys[i])) || near(x, ys[i]));
check("Holm (R: 0.03 0.06 0.06 0.02)", same(A.holm([0.01, 0.04, 0.03, 0.005]), [0.03, 0.06, 0.06, 0.02]), A.holm([0.01, 0.04, 0.03, 0.005]));
check("Benjamini-Hochberg (R: 0.02 0.04 0.04 0.02)", same(A.benjaminiHochberg([0.01, 0.04, 0.03, 0.005]), [0.02, 0.04, 0.04, 0.02]), A.benjaminiHochberg([0.01, 0.04, 0.03, 0.005]));
check("Holm caps at 1 and never falls (R: 0.3 1 1)", same(A.holm([0.1, 0.5, 0.9]), [0.3, 1, 1]), A.holm([0.1, 0.5, 0.9]));
check("BH on one p is that p, on equal ps is those ps", same(A.benjaminiHochberg([0.03]), [0.03]) && same(A.benjaminiHochberg([0.02, 0.02, 0.02]), [0.02, 0.02, 0.02]), A.benjaminiHochberg([0.02, 0.02, 0.02]));
check("adjustments skip null and NaN and do not count them", same(A.holm([0.01, null, 0.04, NaN, 0.03, 0.005]), [0.03, null, 0.06, NaN, 0.06, 0.02]), A.holm([0.01, null, 0.04, NaN, 0.03, 0.005]));
check("unknown adjustment throws", (() => { try { A.adjustP([0.1], "bonf"); return false; } catch { return true; } })(), null);
process.exit(fails ? 1 : 0);
