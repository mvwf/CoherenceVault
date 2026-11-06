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
process.exit(fails ? 1 : 0);
