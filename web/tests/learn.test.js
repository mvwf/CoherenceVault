// Checks web/learn-engine.js against values worked out by hand.   node web/tests/learn.test.js
const path = require("path");
const L = require(path.join(__dirname, "..", "learn-engine.js"));
let fails = 0;
const yes = (name, cond) => { console.log(`${cond ? "ok  " : "FAIL"} ${name}`); if (!cond) fails++; };
const near = (name, got, want, rel = 1e-9) => yes(`${name}: ${got} (expected ${want})`, Math.abs(got - want) <= rel * Math.abs(want));

// Best per paper: the larger value wins, bounds and rows without a year are ignored.
const rows = [
  { citekey: "a", value: 10, year: "2010" }, { citekey: "a", value: 30, year: "2010" }, { citekey: "a", value: 900, year: "2010", qualifier: ">" },
  { citekey: "b", value: 20, year: "2012" }, { citekey: "c", value: 100, year: "2015" }, { citekey: "d", value: 50, year: "2016" },
  { citekey: "e", value: 400, year: "2020", statistic: "bound" }, { citekey: "f", value: 300, year: "" }, { citekey: "g", value: 250, year: "2021" }];
const best = L.bestPerPaper(rows);
yes("one point per paper with a year and a measured value", best.map(p => p.r.citekey).join() === "a,b,c,d,g");
yes("best of paper a is 30, not the bound 900", best[0].y === 30);
// Milestones: 30 (2010), 100 (2015), 250 (2021); 20 and 50 do not beat the record.
const ms = L.milestones(best);
yes("milestones are the papers that beat every earlier one", ms.map(p => p.r.citekey).join() === "a,c,g");
yes("first milestone has no gain", ms[0].gain === null);
near("gain of the second milestone", ms[1].gain, 100 / 30);
yes("a later paper in the same year must beat the record too", L.milestones([{ x: 2010, y: 5, r: {} }, { x: 2010, y: 5, r: {} }]).length === 1);
yes("first year passing 100", L.firstPassing(ms, 100) === 2015);
yes("no year passes 1000", L.firstPassing(ms, 1000) === null);
// Threshold: geometric middle of 30 and 250 is 86.6, nearest of 10, 20, 50, 100 within (30, 250] is 100.
yes("nice threshold near the geometric middle", L.niceThreshold(ms) === 100);
yes("no threshold with fewer than three milestones", L.niceThreshold(ms.slice(0, 2)) === null);
// Year choices: 2005..2024 in four ranges of five years.
const yc = L.yearChoices(2015, 2005, 2024);
yes("four year ranges", yc.choices.join("|") === "2005 to 2009|2010 to 2014|2015 to 2019|2020 to 2024");
yes("answer is the range holding the year", yc.answer === 2);
yes("every year in range is covered", [2005, 2009, 2010, 2024].every(y => L.yearChoices(y, 2005, 2024).answer >= 0));
yes("short spans still give valid ranges", L.yearChoices(2003, 2002, 2004).choices.length >= 2 && L.yearChoices(2003, 2002, 2004).answer >= 0);

// Seeded generator: same seed, same sequence; different seed, different sequence.
const s1 = L.rng(42), s2 = L.rng(42), s3 = L.rng(43);
const a1 = [s1(), s1(), s1()], a2 = [s2(), s2(), s2()], a3 = [s3(), s3(), s3()];
yes("same seed gives the same numbers", a1.join() === a2.join());
yes("another seed gives other numbers", a1.join() !== a3.join());
yes("numbers lie in [0, 1)", a1.every(x => x >= 0 && x < 1));
yes("shuffle keeps every item", L.shuffle([1, 2, 3, 4, 5], L.rng(1)).sort().join() === "1,2,3,4,5");

// Q from T1: 5 GHz and 100 us give Q = 2 pi * 5e9 * 1e-4 = 3.1416e6.
const q = L.qFromT1Question({ T1_us: 100, f_GHz: 5 }, L.rng(3));
near("Q = 2 pi f T1", q.value, 2 * Math.PI * 5e9 * 100e-6);
near("the marked choice is the right Q", q.choices[q.answer], q.value);
yes("Q question has four choices", q.choices.length === 4);
// Tphi: T1 = 100, T2 = 100 us gives 1/Tphi = 1/100 - 1/200 = 1/200.
const t = L.tphiQuestion({ T1_us: 100, T2_us: 100 }, L.rng(5));
near("Tphi from T1 and T2", t.value, 200);
near("the marked choice is the right Tphi", t.choices[t.answer], 200);
near("T2 as a fraction of 2T1", t.ratio, 0.5);
yes("no Tphi question at the 2T1 limit", L.tphiQuestion({ T1_us: 100, T2_us: 200 }, L.rng(5)) === null);
// Physics audit 2026-12-01: wang2021transmon Ta-2-Q3 (T1 102.7 us shown as 103, T2E 205 us) sits at 99.5 % of 2T1,
// where Tphi swings from 1.05e5 to 4.22e4 us with the last digit, so it gives no question. 95 % of 2T1 still does.
yes("no Tphi question above 95 % of 2T1", L.tphiQuestion({ T1_us: 103, T2_us: 205 }, L.rng(5)) === null && L.tphiQuestion({ T1_us: 100, T2_us: 190 }, L.rng(5)) !== null);
// Loss bound: Qi = 1e6 gives F tan delta <= 1e-6.
const lq = L.lossQuestion({ Qi: 1e6 }, L.rng(9));
near("loss tangent bound is 1/Qi", lq.choices[lq.answer], 1e-6);
// Distractors too close to the answer are dropped, so no two choices read the same.
const nc = L.numericChoices(100, [101, 110, 300, 30], L.rng(1));
yes("near-duplicate distractors are dropped", nc.values.length === 3 && nc.values.includes(100) && !nc.values.includes(101) && !nc.values.includes(110));
yes("too few distinct choices gives no question", L.numericChoices(100, [101, 102], L.rng(1)) === null);

// Group question: medians 100 and 40, four values each.
const g = L.groupQuestion({ label: "Ta", values: [90, 100, 110, 120] }, { label: "Nb", values: [30, 40, 40, 50] }, L.rng(2));
yes("group question points at the higher median", g.choices[g.answer] === "Ta");
near("group medians", Math.max(...g.medians), 105);
yes("no group question with too few values", L.groupQuestion({ label: "a", values: [1, 2] }, { label: "b", values: [5, 6, 7, 8] }, L.rng(2)) === null);
yes("no group question when the medians are close", L.groupQuestion({ label: "a", values: [10, 10, 10, 10] }, { label: "b", values: [12, 12, 12, 12] }, L.rng(2)) === null);
near("median of an even list", L.median([4, 1, 3, 2]), 2.5);

// Question sets: per-kind limits are kept, failed builders are skipped, and a seed reproduces the set.
const pools = { x: [() => ({ id: 1 }), () => null, () => ({ id: 2 }), () => ({ id: 3 })], y: [() => ({ id: 9 })] };
const set1 = L.questionSet(pools, { x: 2, y: 1 }, L.rng(11)), set2 = L.questionSet(pools, { x: 2, y: 1 }, L.rng(11));
yes("set holds two of x and one of y", set1.length === 3 && set1.filter(q => q.id === 9).length === 1);
yes("a seed reproduces the set", JSON.stringify(set1) === JSON.stringify(set2));

console.log(fails ? `${fails} FAILED` : "all learn-engine checks pass");
process.exit(fails ? 1 : 0);
