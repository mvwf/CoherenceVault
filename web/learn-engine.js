/* learn-engine.js: the arithmetic behind the Timeline (#/timeline) and Test yourself (#/quiz) pages (learn.js).
 * Pure functions, tested by web/tests/learn.test.js. Everything here summarises or converts stored values in the
 * browser. Nothing it returns is stored.
 *
 * Timeline. One point per paper: the largest stored value of one quantity for one kind of device. The record so far
 * (the frontier) is every paper that beat all earlier papers; those are the milestones.
 *
 * Test yourself. Questions are built from stored rows with a seeded random generator, so a set can be shared as a
 * link and gives the same questions to everyone. Each question carries the answer and the stored rows it came from.
 */
(function (root) {
  "use strict";

  // A stated bound ("> 1 ms") is not a measured value, so it never sets a record or feeds a question.
  const isBound = r => r.qualifier === ">" || r.qualifier === "<" || r.statistic === "bound";

  // Best value per paper. rows: [{citekey, value (display units), year, ...}]. Returns [{x: year, y, r}] sorted by year.
  function bestPerPaper(rows) {
    const best = {};
    for (const r of rows) {
      const v = +r.value, y = +r.year;
      if (!(v > 0) || !Number.isFinite(y) || !y || isBound(r)) continue;
      if (!best[r.citekey] || v > best[r.citekey].y) best[r.citekey] = { x: y, y: v, r };
    }
    return Object.values(best).sort((a, b) => a.x - b.x || b.y - a.y || (a.r.citekey < b.r.citekey ? -1 : 1));
  }

  // The record so far: each paper that beat every earlier one (a later paper in the same year must beat it too).
  // Each milestone carries its gain over the record it broke.
  function milestones(points) {
    const out = [];
    let best = -Infinity;
    for (const p of points.slice().sort((a, b) => a.x - b.x || b.y - a.y)) {
      if (p.y > best) { out.push({ ...p, gain: Number.isFinite(best) ? p.y / best : null }); best = p.y; }
    }
    return out;
  }

  // The first year the record reached a threshold, or null.
  function firstPassing(ms, threshold) {
    const m = ms.find(p => p.y >= threshold);
    return m ? m.x : null;
  }

  // A round threshold (1, 2 or 5 times a power of ten) near the geometric middle of the record's range, so the year it
  // was first passed is neither the first nor the last milestone when the record moved at all.
  function niceThreshold(ms) {
    if (ms.length < 3) return null;
    const lo = ms[0].y, hi = ms[ms.length - 1].y;
    if (!(hi > lo * 2)) return null;
    const mid = Math.sqrt(lo * hi), e = Math.floor(Math.log10(mid));
    const cands = [1, 2, 5, 10].map(m => m * 10 ** e).filter(t => t > lo && t <= hi);
    if (!cands.length) return null;
    return cands.reduce((a, b) => (Math.abs(Math.log(b / mid)) < Math.abs(Math.log(a / mid)) ? b : a));
  }

  // Four year ranges covering [y0, y1] with whole-year edges, as choices; answer is the index holding `year`.
  function yearChoices(year, y0, y1) {
    const span = y1 - y0 + 1, edges = [y0];
    for (let i = 1; i < 4; i++) edges.push(y0 + Math.round(span * i / 4));
    edges.push(y1 + 1);
    const ranges = [];
    for (let i = 0; i < 4; i++) if (edges[i + 1] > edges[i]) ranges.push([edges[i], edges[i + 1] - 1]);
    const label = ([a, b]) => (a === b ? String(a) : `${a} to ${b}`);
    return { choices: ranges.map(label), ranges, answer: ranges.findIndex(([a, b]) => year >= a && year <= b) };
  }

  // ---------------------------------------------------------------- seeded randomness

  // mulberry32: a small seeded generator, so a question set is the same for everyone who opens the same link.
  function rng(seed) {
    let a = (seed >>> 0) || 1;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (list, R) => list[Math.floor(R() * list.length)];
  function shuffle(list, R) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  // Numeric choices: the right value and distractors, shuffled, keeping only distractors at least 25 % away from the
  // answer and from each other so no two choices read the same, up to four choices in all. Returns null when fewer than
  // three choices survive.
  function numericChoices(right, wrong, R) {
    const kept = [right];
    for (const w of wrong) if (kept.length < 4 && Number.isFinite(w) && w > 0 && kept.every(k => Math.abs(Math.log(w / k)) > Math.log(1.25))) kept.push(w);
    if (kept.length < 3) return null;
    const order = shuffle(kept.map((v, i) => ({ v, right: i === 0 })), R);
    return { values: order.map(o => o.v), answer: order.findIndex(o => o.right) };
  }

  // Significant figures for display.
  const sig = (v, n = 3) => {
    if (!Number.isFinite(v)) return "∞";
    const a = Math.abs(v);
    if (a >= 1e5 || (a > 0 && a < 1e-3)) { const e = Math.floor(Math.log10(a)), m = v / 10 ** e; return `${+m.toPrecision(n)}×10^${e}`; }
    return String(+v.toPrecision(n));
  };

  // ---------------------------------------------------------------- questions

  // Q from T1 and frequency: Q = 2π f T1. item: {T1_us, f_GHz}. Distractors are the usual slips: forgetting 2π,
  // and a factor of ten from the µs or GHz.
  function qFromT1Question(item, R) {
    const q = 2 * Math.PI * item.f_GHz * 1e9 * item.T1_us * 1e-6;
    const c = numericChoices(q, [q / (2 * Math.PI), q * 10, q / 10, q * 2 * Math.PI], R);
    return c && { kind: "q_t1", value: q, choices: c.values, answer: c.answer };
  }

  // Pure dephasing from T1 and T2: 1/Tφ = 1/T2 − 1/(2 T1). item: {T1_us, T2_us}, the values as shown to the reader
  // (rounded), so the answer follows from the numbers in the prompt. Distractors: the formula without the 2, T2 itself,
  // and 2 T1. Skipped when T2 is above 95 % of 2 T1, where Tφ swings with the last digit of T1 or T2.
  const TPHI_MAX_RATIO = 0.95;
  function tphiQuestion(item, R) {
    const { T1_us: t1, T2_us: t2 } = item;
    if (!(t1 > 0 && t2 > 0) || t2 > TPHI_MAX_RATIO * 2 * t1) return null;
    const tphi = 1 / (1 / t2 - 1 / (2 * t1));
    const slip = 1 / t2 - 1 / t1 > 0 ? 1 / (1 / t2 - 1 / t1) : null;
    const c = numericChoices(tphi, [slip, t2, 2 * t1, t2 / 2], R);
    return c && { kind: "tphi", value: tphi, ratio: t2 / (2 * t1), choices: c.values, answer: c.answer };
  }

  // Upper bound on the loss tangent from a resonator's internal Q: F·tanδ ≤ 1/Qi (all loss assigned to the dielectric).
  function lossQuestion(item, R) {
    if (!(item.Qi > 0)) return null;
    const t = 1 / item.Qi;
    const c = numericChoices(t, [t * 2 * Math.PI, t / (2 * Math.PI), t * 10, t / 10], R);
    return c && { kind: "loss", value: t, choices: c.values, answer: c.answer };
  }

  // Which of two groups has the higher median? groups: {a: {label, values}, b: {label, values}}. Asked only when each
  // group has at least `minN` values and the medians differ by at least `minRatio`, so the answer is not a coin toss.
  function median(xs) {
    const s = xs.filter(Number.isFinite).slice().sort((a, b) => a - b);
    if (!s.length) return NaN;
    const i = (s.length - 1) / 2;
    return (s[Math.floor(i)] + s[Math.ceil(i)]) / 2;
  }
  function groupQuestion(a, b, R, { minN = 4, minRatio = 1.5 } = {}) {
    if (a.values.length < minN || b.values.length < minN) return null;
    const ma = median(a.values), mb = median(b.values);
    if (!(ma > 0 && mb > 0) || Math.max(ma, mb) / Math.min(ma, mb) < minRatio) return null;
    const flip = R() < 0.5, [x, y] = flip ? [b, a] : [a, b], [mx, my] = flip ? [mb, ma] : [ma, mb];
    return { kind: "group", choices: [x.label, y.label], answer: mx > my ? 0 : 1, medians: [mx, my], n: [x.values.length, y.values.length], ratio: Math.max(mx, my) / Math.min(mx, my) };
  }

  // A set of questions: take up to `per[kind]` from each pool in a seeded order, then shuffle the set.
  function questionSet(pools, per, R) {
    const out = [];
    for (const [kind, make] of Object.entries(pools)) {
      let n = 0;
      for (const build of shuffle(make, R)) {
        if (n >= (per[kind] || 0)) break;
        const q = build(R);
        if (q) { out.push(q); n++; }
      }
    }
    return shuffle(out, R);
  }

  const api = { isBound, bestPerPaper, milestones, firstPassing, niceThreshold, yearChoices, rng, pick, shuffle, numericChoices, sig,
    qFromT1Question, tphiQuestion, lossQuestion, median, groupQuestion, questionSet };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.QVLearn = api;
})(typeof window !== "undefined" ? window : globalThis);
