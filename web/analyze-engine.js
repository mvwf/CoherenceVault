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

  // Order of levels: "0" (not done) first, then numbers ascending, then text in code-point order. The first is the
  // baseline. The same rule, with the same number pattern, is order_levels() in the Python export (pyexport.js).
  const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  function orderLevels(levels) {
    const key = l => (l === "0" ? [0, 0, ""] : NUMBER.test(l) ? [1, Number(l), ""] : [2, 0, l]);
    return levels.map(String).map(l => [key(l), l]).sort(([a], [b]) => a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0)).map(([, l]) => l);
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

  // ---------------------------------------------------------------- how sure a comparison is
  // The functions below match scipy.stats (mannwhitneyu, spearmanr, theilslopes), and the bootstrap's seeded generator
  // is repeated in Python, so a notebook made by the Python export (pyexport.js) gives the same numbers.

  // Small seeded random generator (mulberry32), so a page shows the same interval on every visit.
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const median = xs => summary(xs).median;

  // Ranks starting at 1, ties given the mean of the ranks they span.
  function ranks(xs) {
    const idx = xs.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
    const r = new Array(xs.length);
    for (let i = 0; i < idx.length;) {
      let j = i;
      while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
      for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1;
      i = j + 1;
    }
    return r;
  }

  // Complementary error function, |relative error| < 1.2e-7 (Numerical Recipes erfcc).
  function erfc(x) {
    const z = Math.abs(x), t = 1 / (1 + z / 2);
    const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 +
      t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return x >= 0 ? r : 2 - r;
  }
  const normSf = z => erfc(z / Math.SQRT2) / 2;

  function lgamma(x) {
    const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let y = x, tmp = x + 5.5; tmp -= (x + 0.5) * Math.log(tmp);
    let ser = 1.000000000190015;
    for (const k of c) ser += k / ++y;
    return -tmp + Math.log(2.5066282746310005 * ser / x);
  }
  // Regularized incomplete beta I_x(a, b), by its continued fraction.
  function betai(a, b, x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    const cf = (a, b, x) => {
      let c = 1, d = 1 - (a + b) * x / (a + 1); d = 1 / (Math.abs(d) < 1e-300 ? 1e-300 : d); let h = d;
      for (let m = 1; m <= 300; m++) {
        const m2 = 2 * m;
        let aa = m * (b - m) * x / ((a + m2 - 1) * (a + m2));
        d = 1 + aa * d; d = 1 / (Math.abs(d) < 1e-300 ? 1e-300 : d); c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; h *= d * c;
        aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + m2 + 1));
        d = 1 + aa * d; d = 1 / (Math.abs(d) < 1e-300 ? 1e-300 : d); c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300;
        const del = d * c; h *= del;
        if (Math.abs(del - 1) < 1e-14) break;
      }
      return h;
    };
    return x < (a + 1) / (a + b + 2) ? bt * cf(a, b, x) / a : 1 - bt * cf(b, a, 1 - x) / b;
  }
  // Two-sided p of Student's t with df degrees of freedom.
  const tTwoSided = (t, df) => betai(df / 2, 0.5, df / (df + t * t));

  // Mann-Whitney U test, two-sided, of samples a and b: do the values of one tend to be larger? Exact when there are no
  // ties and at most 50 values, otherwise the normal approximation with the tie and continuity corrections. The
  // method is returned so the Python export can ask scipy for the same one.
  function mannWhitney(a, b) {
    const n1 = a.length, n2 = b.length, n = n1 + n2;
    if (!n1 || !n2) return null;
    const all = [...a, ...b], r = ranks(all);
    const R1 = r.slice(0, n1).reduce((s, v) => s + v, 0);
    const U1 = R1 - n1 * (n1 + 1) / 2, U2 = n1 * n2 - U1, U = Math.max(U1, U2);
    const counts = {}; all.forEach(v => { counts[v] = (counts[v] || 0) + 1; });
    const ties = Object.values(counts).filter(c => c > 1);
    let p, method;
    if (!ties.length && n <= 50) {
      method = "exact";
      // Number of orderings with each value of U, by the recursion f(i, j, u) = f(i-1, j, u-j) + f(i, j-1, u).
      let f = Array.from({ length: n2 + 1 }, () => [1]);           // i = 0: one ordering, u = 0
      for (let i = 1; i <= n1; i++) {
        const g = [];
        for (let j = 0; j <= n2; j++) {
          const len = i * j + 1, row = new Array(len).fill(0);
          for (let u = 0; u < len; u++) row[u] = (u - j >= 0 && f[j][u - j] !== undefined ? f[j][u - j] : 0) + (j > 0 && g[j - 1][u] !== undefined ? g[j - 1][u] : 0);
          g.push(row);
        }
        f = g;
      }
      const dist = f[n2], total = dist.reduce((s, v) => s + v, 0);
      let tail = 0; for (let u = Math.ceil(U - 1e-9); u < dist.length; u++) tail += dist[u];
      p = Math.min(1, 2 * tail / total);
    } else {
      method = "asymptotic";
      const tie = ties.reduce((s, t) => s + t ** 3 - t, 0);
      const sd = Math.sqrt(n1 * n2 / 12 * ((n + 1) - tie / (n * (n - 1))));
      p = sd > 0 ? Math.min(1, 2 * normSf((U - n1 * n2 / 2 - 0.5) / sd)) : 1;
    }
    return { U1, p, method, n1, n2 };
  }

  // Bootstrap interval of a ratio of medians. strata: [{a, b}], baseline values a and changed values b. Each draw
  // first resamples the strata with replacement (a cluster bootstrap, so matched groups of one device each still vary),
  // then each drawn stratum's b and then its a, and takes the median over strata of median(b) / median(a). For one
  // stratum that is the plain ratio of medians, for matched groups the matched effect of effect(). The Python export
  // runs the same generator in the same order, so its interval is identical.
  function bootstrapRatio(strata, { reps = 2000, seed = 1, level = 0.95 } = {}) {
    const use = strata.filter(s => s.a.length && s.b.length);
    if (!use.length) return null;
    const rand = rng(seed), pick = xs => xs[Math.floor(rand() * xs.length)];
    const out = [];
    for (let k = 0; k < reps; k++) {
      const drawn = use.map(() => pick(use));
      const rs = drawn.map(s => median(s.b.map(() => pick(s.b))) / median(s.a.map(() => pick(s.a))));
      const r = median(rs);
      if (Number.isFinite(r)) out.push(r);
    }
    out.sort((x, y) => x - y);
    // samples: every resampled ratio, sorted, so a page can draw the whole bootstrap and not only its two ends.
    return { lo: quantile(out, (1 - level) / 2), hi: quantile(out, 1 - (1 - level) / 2), reps: out.length, level, samples: out };
  }

  // Number of ways to choose k of n, as a float (exact for the sizes a table can have).
  function choose(n, k) {
    if (k < 0 || k > n) return 0;
    k = Math.min(k, n - k);
    let r = 1;
    for (let i = 1; i <= k; i++) r = r * (n - k + i) / i;
    return Math.round(r);
  }
  // The smallest two-sided p an exact Mann-Whitney test of n1 against n2 values can give: the two most lopsided of
  // the C(n1 + n2, n1) equally likely splits of the ranks, so 2 / C(n1 + n2, n1). With 3 against 3 that is 0.10, so
  // such a comparison can never reach p < 0.05 whatever the values are.
  function minMannWhitneyP(n1, n2) {
    if (!n1 || !n2) return null;
    return Math.min(1, 2 / choose(n1 + n2, n1));
  }

  // ---------------------------------------------------------------- many comparisons at once
  // With m tests at the 0.05 level, about m / 20 come out "significant" when nothing is going on. The two
  // adjustments below return adjusted p values the size of ps (null or NaN entries stay as they are and do not
  // count towards m), and a comparison survives when its adjusted p is below the level. Both match R's p.adjust
  // (methods "holm" and "BH") and statsmodels' multipletests.
  //   Holm: step-down Bonferroni. Sorted ascending, p_(i) * (m - i + 1), then running maximum, capped at 1.
  //   Benjamini-Hochberg: controls the expected share of false "clear" calls among the calls made. Sorted
  //   ascending, p_(i) * m / i, then running minimum from the largest down, capped at 1.
  function adjustP(ps, method) {
    const idx = ps.map((p, i) => [p, i]).filter(([p]) => p != null && Number.isFinite(p)).sort((a, b) => a[0] - b[0]);
    const m = idx.length, out = ps.slice();
    if (method === "holm") {
      let run = 0;
      idx.forEach(([p, i], k) => { run = Math.max(run, Math.min(1, p * (m - k))); out[i] = run; });
    } else if (method === "bh") {
      let run = 1;
      for (let k = m - 1; k >= 0; k--) { const [p, i] = idx[k]; run = Math.min(run, Math.min(1, p * m / (k + 1))); out[i] = run; }
    } else throw new Error(`unknown adjustment ${method}`);
    return out;
  }
  const holm = ps => adjustP(ps, "holm");
  const benjaminiHochberg = ps => adjustP(ps, "bh");

  // Everything that says how firm one comparison of effect() is. Adds to comparison c of effect e:
  //   ci        bootstrap 95 % interval of the ratio (matched groups resampled within each group)
  //   test      Mann-Whitney on the two levels, for a comparison of one group (null for matched groups)
  //   agree     for matched groups, how many group ratios point the same way as the effect
  //   evidence  "few" (a level has fewer than 3 values, or the interval has no width), "confounded", "clear" (the
  //             interval lies on one side of 1),
  //             or "unresolved" (the interval includes 1)
  function strength(rows, e, c, { variable, seed = 1, reps = 2000 } = {}) {
    const lv = r => String(r.attrs[variable]);
    const use = rows.filter(r => r.attrs[variable] !== "" && r.attrs[variable] != null && Number.isFinite(r.v));
    const key = r => e.alsoVaries.map(o => String(r.attrs[o] ?? "")).join("|");
    // A Map keeps the groups in order of first appearance (a plain object would put number-like keys first), the
    // order the Python export draws them in.
    const groups = new Map();
    use.forEach(r => { const k = c.control === "matched" ? key(r) : "all"; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); });
    const strata = [...groups.values()].map(rs => ({ a: rs.filter(r => lv(r) === e.baseline).map(r => r.v), b: rs.filter(r => lv(r) === c.level).map(r => r.v) }));
    const ci = bootstrapRatio(strata, { seed, reps });
    const a = use.filter(r => lv(r) === e.baseline).map(r => r.v), b = use.filter(r => lv(r) === c.level).map(r => r.v);
    const test = c.control === "matched" ? null : mannWhitney(b, a);
    const agree = c.control === "matched" ? c.groupRatios.filter(r => (r > 1) === (c.ratio > 1) && r !== 1).length : null;
    // Too few: a level with fewer than 3 values, or an interval of zero width (nothing left to resample).
    const evidence = Math.min(a.length, b.length) < 3 || !ci || !(ci.hi > ci.lo) ? "few" : c.control === "confounded" ? "confounded"
      // "clear" needs the interval to exclude 1 and, when a rank test is possible, p < 0.05 too: with 3 or 4 values a
      // side a percentile bootstrap of a ratio of medians excludes 1 whenever the groups do not overlap, which happens
      // about 10 % of the time under the null, while the exact Mann-Whitney p cannot go below 0.10 at 3 vs 3.
      : (ci.lo > 1 || ci.hi < 1) && (!test || test.p < 0.05) ? "clear" : "unresolved";
    // minP: the smallest p the rank test could give for these two sizes (null when there is no test).
    return { ci, test, agree, evidence, nBase: a.length, nChanged: b.length, minP: test ? minMannWhitneyP(b.length, a.length) : null };
  }

  // Spearman rank correlation with scipy's two-sided p (Student's t with n - 2 degrees of freedom).
  function spearman(x, y) {
    const n = x.length;
    if (n < 3) return null;
    const rx = ranks(x), ry = ranks(y);
    const mx = rx.reduce((s, v) => s + v, 0) / n, my = ry.reduce((s, v) => s + v, 0) / n;
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { sxy += (rx[i] - mx) * (ry[i] - my); sxx += (rx[i] - mx) ** 2; syy += (ry[i] - my) ** 2; }
    if (!sxx || !syy) return { rho: NaN, p: NaN, n };
    const rho = sxy / Math.sqrt(sxx * syy);
    const p = Math.abs(rho) >= 1 ? 0 : n > 2 ? tTwoSided(rho * Math.sqrt((n - 2) / (1 - rho * rho)), n - 2) : NaN;
    return { rho, p, n };
  }

  // Theil-Sen line: the median of the slopes between every pair of points with different x (scipy.stats.theilslopes),
  // and the intercept median(y) - slope * median(x). A few outliers cannot tip it.
  function theilSen(x, y) {
    const slopes = [];
    for (let i = 0; i < x.length; i++) for (let j = i + 1; j < x.length; j++) if (x[j] !== x[i]) slopes.push((y[j] - y[i]) / (x[j] - x[i]));
    if (!slopes.length) return null;
    const slope = median(slopes);
    return { slope, intercept: median(y) - slope * median(x) };
  }

  const api = { quantile, summary, tags, orderLevels, effect, verdict, grouped, attenuationByStage, LOWER_IS_BETTER,
    rng, ranks, erfc, betai, tTwoSided, mannWhitney, bootstrapRatio, strength, spearman, theilSen,
    choose, minMannWhitneyP, adjustP, holm, benjaminiHochberg };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.QVAnalyze = api;
})(typeof window !== "undefined" ? window : globalThis);
