/* analyze-engine.js: the arithmetic behind the Analyze page (analyze.js). Pure functions, tested by
 * web/tests/analyze.test.js. Everything here summarises stored values. Nothing it returns is stored.
 *
 * Within-paper effects. A paper often measures many devices that differ in one or a few recorded ways (an etch, a
 * clean, an enclosure, a film thickness). For one stored table and one such variable, the devices are split by the
 * variable's level and each level's median is compared with the baseline level's median. Two things decide how much
 * a ratio means:
 *   - whether other recorded variables also change across the same devices (confounding), and
 *   - whether there are "matched" groups: devices that agree on every other recorded variable but differ in this one.
 * When matched groups exist, the effect is the median of the per-group ratios, so the comparison holds the other
 * variables fixed. Otherwise the pooled ratio is shown with the variables it is confounded with.
 */
(function (root) {
  "use strict";

  function quantile(sorted, p) {
    if (!sorted.length) return NaN;
    const i = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
  }
  // n, median, quartiles and range of a list of numbers.
  function summary(xs) {
    const s = xs.filter(Number.isFinite).slice().sort((a, b) => a - b);
    return { n: s.length, median: quantile(s, 0.5), q1: quantile(s, 0.25), q3: quantile(s, 0.75), min: s[0], max: s[s.length - 1] };
  }

  // Multi-valued fields are stored as "a; b; c". A blank field is "not stated".
  const tags = v => String(v ?? "").split(";").map(s => s.trim()).filter(Boolean);

  // Order of levels: "0" (not done) first, then numbers ascending, then text. The first is the baseline.
  function orderLevels(levels) {
    return levels.slice().sort((a, b) => {
      if (a === "0") return -1;
      if (b === "0") return 1;
      const na = Number(a), nb = Number(b);
      if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
      return String(a).localeCompare(String(b));
    });
  }

  // Effects of one variable in one table. rows: [{v, attrs: {name: value}}], `variable` one attr name, `others` the
  // other attr names that count as recorded differences. Rows where the variable is blank are left out.
  function effect(rows, variable, others) {
    const use = rows.filter(r => r.attrs[variable] !== "" && r.attrs[variable] != null && Number.isFinite(r.v));
    const levels = orderLevels([...new Set(use.map(r => String(r.attrs[variable])))]);
    if (levels.length < 2) return null;
    const byLevel = Object.fromEntries(levels.map(l => [l, summary(use.filter(r => String(r.attrs[variable]) === l).map(r => r.v))]));
    // Other variables that change across these rows.
    const alsoVaries = others.filter(o => new Set(use.map(r => String(r.attrs[o] ?? ""))).size > 1);
    // Matched groups: identical on every other varying variable.
    const key = r => alsoVaries.map(o => String(r.attrs[o] ?? "")).join("|");
    const strata = {};
    use.forEach(r => (strata[key(r)] ||= []).push(r));
    const base = levels[0];
    const comparisons = levels.slice(1).map(level => {
      const ratios = [];
      for (const rs of Object.values(strata)) {
        const a = rs.filter(r => String(r.attrs[variable]) === base).map(r => r.v);
        const b = rs.filter(r => String(r.attrs[variable]) === level).map(r => r.v);
        if (a.length && b.length) ratios.push(summary(b).median / summary(a).median);
      }
      const pooled = byLevel[level].median / byLevel[base].median;
      const control = !alsoVaries.length ? "only_change" : ratios.length ? "matched" : "confounded";
      return { level, ratio: control === "matched" ? summary(ratios).median : pooled, pooled, matchedGroups: ratios.length, groupRatios: ratios, control };
    });
    return { variable, baseline: base, levels, byLevel, alsoVaries, comparisons, n: use.length };
  }

  // Direction of a ratio for a quantity where higher is better (times, quality factors) or lower is better (loss).
  const LOWER_IS_BETTER = ["tan_delta", "P_excited", "T_eff", "readout_error", "x_qp", "n_qp"];
  function verdict(quantity, ratio, tol = 0.1) {
    if (!Number.isFinite(ratio)) return "none";
    if (Math.abs(Math.log(ratio)) < Math.log(1 + tol)) return "flat";
    const up = ratio > 1;
    return LOWER_IS_BETTER.includes(quantity) ? (up ? "worse" : "better") : (up ? "better" : "worse");
  }

  // Values grouped by a key that may give several groups per row (tags). rows: [{v, groups: [..], paper}].
  // With perPaper, each group holds one value per paper, the median of that paper's values in the group.
  function grouped(rows, { perPaper = false } = {}) {
    const g = {};
    rows.forEach(r => (r.groups.length ? r.groups : ["not stated"]).forEach(k => (g[k] ||= []).push(r)));
    return Object.entries(g).map(([group, rs]) => {
      const papers = [...new Set(rs.map(r => r.paper))];
      const values = perPaper ? papers.map(p => ({ paper: p, v: summary(rs.filter(r => r.paper === p).map(r => r.v)).median, n: rs.filter(r => r.paper === p).length }))
        : rs.map(r => ({ ...r }));
      return { group, papers, rows: rs, values, stats: summary(values.map(x => x.v)) };
    });
  }

  // Sum of attenuators per stage of one line, in stage order. parts: [{part, stage, dB, count, optional}].
  function attenuationByStage(parts, stageOrder) {
    const out = {};
    parts.filter(p => p.part === "attenuator" && !p.optional && p.dB != null).forEach(p => { out[p.stage] = (out[p.stage] || 0) + p.dB * (p.count || 1); });
    return stageOrder.filter(s => out[s] != null).map(s => ({ stage: s, dB: out[s] }));
  }

  const api = { quantile, summary, tags, orderLevels, effect, verdict, grouped, attenuationByStage, LOWER_IS_BETTER };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.QVAnalyze = api;
})(typeof window !== "undefined" ? window : globalThis);
