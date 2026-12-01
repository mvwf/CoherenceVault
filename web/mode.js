/* mode.js: the site-wide Learn / Research switch of the Coherence Vault website.
 *
 * Research mode (the default) is the compact site experts use. Learn mode adds plain-language leads, "Why it matters"
 * notes, predictions before reveals and guided steps for students. Pages mark content with two classes:
 *     .cv-learn      shown only in Learn mode
 *     .cv-research   shown only in Research mode
 * Untagged content shows in both. The mode is <html data-cv-mode="research|learn">, and style.css hides the other
 * mode's content, so a page never has to redraw to switch.
 *
 * Load it in <head> right after retro.js, so the attribute is set before the first paint and nothing flashes.
 *
 * WHICH MODE A PAGE OPENS IN (resolve(), pure and tested in tests/mode.test.js), first match wins:
 *   1. ?mode=learn or ?mode=research in the link, before or after the # (index.html?mode=learn#/fablab or
 *      #/fablab?mode=learn). This is how Qublitz and course pages open Coherence Vault in Learn mode. It applies to this
 *      visit and is not remembered, so a link never overrides a choice the visitor made with the switch.
 *   2. The visitor's own choice with the switch, remembered in this browser (localStorage "cv-mode").
 *   3. For a visitor who has never chosen, the route they land on: the teaching pages in LEARN_ROUTES open in Learn.
 *   4. Research.
 * The mode is resolved once per visit. Moving between pages keeps it, it changes only with the switch.
 *
 * Links: the share button never adds the mode. A link carries a mode only when its address already has ?mode=, and
 * the switch keeps that parameter in step with the visible mode, so a copied address never contradicts the page.
 *
 * API (window.CV): mode(), setMode(m), onMode(fn) (fn(mode) after each change; returns a function that removes it),
 * and the pure helpers for the tests.
 */
(function (root) {
  "use strict";
  const MODES = ["research", "learn"];
  // Teaching routes that open in Learn mode for a visitor who has never chosen. One list, so the PI can change it.
  // "tour" covers every #/tour/<id>.
  const LEARN_ROUTES = ["fablab", "timeline", "quiz", "tour", "levels", "physics", "simulate"];
  const KEY = "cv-mode", HINT_KEY = "cv-mode-hint";

  const valid = m => (MODES.includes(m) ? m : null);
  // The route name of a hash such as "#/tour/materials?step=2" -> "tour". The home page is "home".
  const routeOf = hash => String(hash || "").replace(/^#\/?/, "").split("?")[0].split("/").filter(Boolean)[0] || "home";
  // ?mode= from the query before the # or the query inside the hash. The hash wins, it is the more specific link.
  function modeFromURL(search, hash) {
    const get = q => { try { return valid(new URLSearchParams(q || "").get("mode")); } catch (e) { return null; } };
    const h = String(hash || ""), i = h.indexOf("?");
    return (i >= 0 ? get(h.slice(i + 1)) : null) || get(String(search || "").replace(/^\?/, ""));
  }
  const routeDefault = (route, list = LEARN_ROUTES) => (list.includes(route) ? "learn" : "research");
  // URL > stored choice > route default > research.
  function resolve({ url, stored, route } = {}) {
    return valid(url) || valid(stored) || routeDefault(route);
  }

  const api = { MODES, LEARN_ROUTES, resolve, routeOf, modeFromURL, routeDefault };
  if (typeof root.document === "undefined") { if (typeof module !== "undefined") module.exports = api; return; }

  // ---------------------------------------------------------------- browser
  const doc = root.document, html = doc.documentElement;
  const read = k => { try { return root.localStorage.getItem(k); } catch (e) { return null; } };
  const write = (k, v) => { try { root.localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } };

  let mode = resolve({ url: modeFromURL(root.location.search, root.location.hash), stored: read(KEY), route: routeOf(root.location.hash) });
  html.dataset.cvMode = mode;
  const listeners = new Set();

  // Keep an existing ?mode= in the address in step with the switch (never add one).
  function syncURL(m) {
    try {
      const u = new URL(root.location.href);
      let changed = false;
      if (u.searchParams.has("mode")) { u.searchParams.set("mode", m); changed = true; }
      const [path, q] = u.hash.split("?");
      if (q != null) {
        const p = new URLSearchParams(q);
        if (p.has("mode")) { p.set("mode", m); u.hash = `${path}?${p}`; changed = true; }
      }
      if (changed) root.history.replaceState(root.history.state, "", u.toString());
    } catch (e) { /* no URL API */ }
  }

  function paint() {
    doc.querySelectorAll(".mode-switch button[data-mode]").forEach(b => b.setAttribute("aria-pressed", b.dataset.mode === mode ? "true" : "false"));
  }
  function setMode(m, { remember = true } = {}) {
    m = valid(m);
    if (!m) return mode;
    if (remember) write(KEY, m);
    if (m === mode) return mode;
    mode = m;
    html.dataset.cvMode = m;
    syncURL(m);
    paint();
    listeners.forEach(fn => { try { fn(m); } catch (e) { console.error(e); } });
    return mode;
  }
  function onMode(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  // The switch in the top bar (index.html holds its markup, so the bar does not shift when it is wired).
  function hideHint() { doc.querySelector(".mode-hint")?.remove(); }
  function showHint(sw) {
    if (read(HINT_KEY)) return;
    write(HINT_KEY, "1");   // once, whether or not it is dismissed
    const tip = doc.createElement("div");
    tip.className = "mode-hint";
    tip.setAttribute("role", "status");
    tip.innerHTML = '<p><b>New:</b> <b>Learn</b> adds plain-language guides for students. <b>Research</b> keeps the compact view.</p>' +
      '<button type="button" class="mode-hint-close" aria-label="Close this hint">×</button>';
    tip.querySelector("button").addEventListener("click", hideHint);
    sw.append(tip);
    setTimeout(hideHint, 12000);
  }
  function wire() {
    const sw = doc.querySelector(".mode-switch");
    if (!sw) return;
    sw.querySelectorAll("button[data-mode]").forEach(b => b.addEventListener("click", () => { hideHint(); setMode(b.dataset.mode); }));
    // Arrow keys move between the two buttons, as in a segmented control.
    sw.addEventListener("keydown", e => {
      if (!["ArrowLeft", "ArrowRight"].includes(e.key) || !e.target.matches("button[data-mode]")) return;
      const bs = [...sw.querySelectorAll("button[data-mode]")], i = bs.indexOf(e.target);
      const next = bs[(i + (e.key === "ArrowRight" ? 1 : bs.length - 1)) % bs.length];
      e.preventDefault(); next.focus(); hideHint(); setMode(next.dataset.mode);
    });
    paint();
    showHint(sw);
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", wire); else wire();

  root.CV = Object.assign(root.CV || {}, { ...api, mode: () => mode, setMode, onMode });
})(typeof window !== "undefined" ? window : globalThis);
