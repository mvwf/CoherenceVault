/* search-engine.js: matching and ranking for the site search (search.js). Pure functions, tested by
 * web/tests/search.test.js.
 *
 * An entry is {kind, title, sub, href, fields: [{text, w}], boost}. Text is folded (lower case, no accents, LaTeX
 * accent commands such as {\'a} reduced to the letter) so "Biznarova" finds "Bizn{\'a}rov{\'a}". Every word of the
 * query must match some field. A match at the start of a word counts more than one inside a word, and a whole-word
 * match counts more again. Field weights say where a match matters most (a title over a note).
 */
(function (root) {
  "use strict";

  function fold(s) {
    return String(s ?? "")
      .replace(/\\[`'"^~=.uvHcdbrk]\s*\{?\s*([A-Za-z])\s*\}?/g, "$1")   // LaTeX accents
      .replace(/\\(ss|ae|oe|aa|o|l)\b/gi, "$1")
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/µ/g, "u").toLowerCase()
      .replace(/[{}]/g, "").replace(/[^a-z0-9.+/-]+/g, " ").trim();
  }
  const terms = q => fold(q).split(/\s+/).filter(Boolean);

  // Points for one term in one folded text: 3 for a whole word, 2 for the start of a word, 1 inside a word.
  function termScore(text, t) {
    const i = text.indexOf(t);
    if (i < 0) return 0;
    const padded = ` ${text} `;
    if (padded.includes(` ${t} `)) return 3;
    if (padded.includes(` ${t}`) || padded.includes(`-${t}`) || padded.includes(`/${t}`)) return 2;
    return 1;
  }

  // Score of an entry for a list of terms. Zero when a term matches nowhere.
  function score(entry, ts) {
    let total = 0;
    for (const t of ts) {
      let best = 0;
      for (const f of entry.fields) best = Math.max(best, termScore(f.folded ?? (f.folded = fold(f.text)), t) * f.w);
      if (!best) return 0;
      total += best;
    }
    return total + (entry.boost || 0);
  }

  // Ranked entries for a query. Ties go to the shorter title, which is usually the more specific entry.
  function search(index, q, { limit = Infinity } = {}) {
    const ts = terms(q);
    if (!ts.length) return [];
    return index.map(e => ({ e, s: score(e, ts) })).filter(x => x.s > 0)
      .sort((a, b) => b.s - a.s || a.e.title.length - b.e.title.length).slice(0, limit).map(x => x.e);
  }

  const api = { fold, terms, termScore, score, search };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.QVSearch = api;
})(typeof window !== "undefined" ? window : globalThis);
