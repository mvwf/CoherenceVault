/* usage.js: anonymous usage counts for the Coherence Vault website, modelled on Qublitz's web/shared/outreach.js.
 *
 * WHAT IS SENT, AND WHEN. Nothing at all unless QV_USAGE.endpoint is set (usage-config.js), the page is served over
 * http(s) (not a downloaded copy opened from disk), the host is not a test host (localhost, an automated browser),
 * the visitor has not opted out, and the browser does not send Do Not Track or Global Privacy Control. Then only
 * events of the form
 *     { page, ev, day, dev, value?, dur_s?, x? }
 *   page   the route name of the site (explore, paper, physics...), from a fixed list
 *   ev     the event name, lower_snake (view, filter, download, predict, leave...)
 *   day    the date only, never the time
 *   dev    "touch" or "desktop"
 *   mode   inside x, the site mode the page was seen in, "learn" or "research" (mode.js), one word on every event
 *   x      up to 10 extra labels. Keys are lower_snake and never identifier-like (no id, user, name, email, ip,
 *          session...). Values are numbers, true/false, or a single word of at most 40 characters that is on an
 *          allow-list for that key: a citekey, quantity, field or file the database itself holds, a page or tab
 *          name, a saved-query name. Anything else is dropped.
 * NEVER sent: cookies (none are set), identifiers of any kind, the IP address (the collector never sees it), anything a
 * visitor types (search text, SQL, filters typed as text, records written in the editor), the URL or its query, the
 * referrer, the screen or the browser. The collector (tools/usage-collector/Code.gs) checks everything again.
 *
 * API (window.QVUsage): event(page, ev, data), enabled(), optOut(on), and the pure cleaners for the tests.
 */
(function (root) {
  "use strict";
  const V = 1, MAX_EVENTS = 400;
  const PAGE = /^[a-z][a-z0-9-]{0,23}$/, EV = /^[a-z][a-z_]{0,31}$/;
  const XKEY = /^[a-z][a-z0-9_]{0,31}$/, XTOK = /^[A-Za-z0-9_.:|+-]{1,40}$/;
  const XBADKEY = /(^|_)(ids?|uid|uuid|guid|ip|user|username|name|email|mail|phone|session|token|device|fingerprint|address|school|student|query_text|text|search)(_|$)/;
  const XBADVAL = /^\d{1,3}(\.\d{1,3}){3}$|\d{6,}|@/;

  // Extra labels: numbers, booleans and single-word labels that pass allow(key, value). Never free text.
  function cleanExtra(d, allow) {
    const x = {}; let n = 0;
    for (const k of Object.keys(d || {})) {
      if (n >= 10 || !XKEY.test(k) || XBADKEY.test(k) || k === "value" || k === "dur_s") continue;
      const v = d[k];
      if (typeof v === "boolean") x[k] = v;
      else if (typeof v === "number" && isFinite(v) && Math.abs(v) <= 1e9) x[k] = Math.round(v * 1e4) / 1e4;
      else if (typeof v === "string" && XTOK.test(v) && !XBADVAL.test(v) && (!allow || allow(k, v))) x[k] = v;
      else continue;
      n++;
    }
    return n ? x : null;
  }
  function cleanEvent(page, ev, data, ctx, allow) {
    if (!PAGE.test(page || "") || !EV.test(ev || "")) return null;
    const d = data || {}, c = ctx || {};
    const out = { page, ev, day: c.day, dev: c.dev === "touch" ? "touch" : "desktop" };
    if (typeof d.value === "number" && isFinite(d.value) && Math.abs(d.value) <= 1e6) out.value = Math.round(d.value * 1000) / 1000;
    if (typeof d.dur_s === "number" && isFinite(d.dur_s) && d.dur_s >= 0 && d.dur_s <= 86400) out.dur_s = Math.round(d.dur_s);
    const x = cleanExtra(d, allow); if (x) out.x = x;
    return out;
  }
  function isTestHost(hostname, webdriver) {
    const hn = String(hostname || "").toLowerCase();
    return !!webdriver || hn === "" || hn === "localhost" || hn === "::1" || hn === "[::1]" || /^127\./.test(hn) || hn === "0.0.0.0" || /\.local$/.test(hn);
  }
  // Round a count into a coarse bucket, for values that should not be exact (number of results, pins...).
  const bucket = n => (n <= 0 ? 0 : n === 1 ? 1 : n <= 5 ? 5 : n <= 20 ? 20 : n <= 100 ? 100 : 1000);

  const api = { cleanEvent, cleanExtra, isTestHost, bucket };
  if (typeof root.document === "undefined") { if (typeof module !== "undefined") module.exports = api; return; }

  // ---------------------------------------------------------------- browser
  const CFG = root.QV_USAGE || {};
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* blocked */ } } };
  const offline = location.protocol === "file:";
  const dnt = () => navigator.doNotTrack === "1" || root.doNotTrack === "1" || navigator.globalPrivacyControl === true;
  const optedOut = () => store.get("qv_usage_optout") === "1";
  const testHost = isTestHost(location.hostname, navigator.webdriver);
  const enabled = () => !!CFG.endpoint && !offline && !testHost && !optedOut() && !dnt();
  const day = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const dev = () => (root.matchMedia && root.matchMedia("(pointer: coarse)").matches ? "touch" : "desktop");

  // Allow-list: a label is sent only if the database or the site itself defines it, so nothing a visitor types, even
  // into the address bar, can be sent. Each key has its own list.
  const ENUMS = {
    tab: ["effects", "groups", "setups", "intake", "curation", "versions"], style: ["strip", "ecdf"], scope: ["pinned", "all"],
    track: ["t1_transmon", "t1_fluxonium", "t2", "qi", "cavity"],
    kind: ["all", "qubits", "resonators", "transmon", "fluxonium", "t1", "ramsey", "echo", "s21"], weight: ["paper", "all"],
    src: ["best", "all", "median"], jj: ["dolan", "manhattan", "overlap"], flag: ["1"], action: ["zoom", "unzoom", "legend", "pick"],
    section: ["loss", "dephasing", "purcell", "tls", "fluct", "progress", "hunt", "tl_t1_transmon", "tl_t1_fluxonium", "tl_t2", "tl_qi", "tl_cavity", "tl_t1_transmon_peaks", "tl_t1_fluxonium_peaks", "tl_t2_peaks", "tl_qi_peaks", "tl_cavity_peaks"],
    qkind: ["q_t1", "tphi", "loss", "effect", "group", "record"],
    // "<section or question kind>:<right|wrong|skip>", one label per answer, so the summary's label counts give a
    // right-answer rate per question without any change to the collector.
    outcome: [...["loss", "dephasing", "purcell", "tls", "fluct", "progress", "hunt", "tl_t1_transmon", "tl_t1_fluxonium", "tl_t2", "tl_qi", "tl_cavity",
      "tl_t1_transmon_peaks", "tl_t1_fluxonium_peaks", "tl_t2_peaks", "tl_qi_peaks", "tl_cavity_peaks"].flatMap(s => ["right", "wrong", "skip"].map(o => `${s}:${o}`)),
      ...["q_t1", "tphi", "loss", "effect", "group", "record"].flatMap(k => [`${k}:right`, `${k}:wrong`])], file: ["csv", "json", "bib", "sqlite", "yaml", "ipynb", "py", "zip", "txt", "other"],
    result: ["paper", "device", "page", "part", "material", "person", "place", "other"], saved: [], lab: ["resonator", "qubit-simulator", "fridge-noise"],
    mode: ["learn", "research"],
  };
  // QV (core.js) and PARAM_LABELS (params.js) are top-level consts: shared by name between scripts, not on window.
  const gQV = () => (typeof QV !== "undefined" ? QV : {});
  const gLabels = () => (typeof PARAM_LABELS !== "undefined" ? PARAM_LABELS : {});
  let sets = null;
  function allow(k, v) {
    if (!sets) {
      const Q = gQV(), cols = rows => (rows && rows[0] ? Object.keys(rows[0]) : []);
      const col = (rows, c) => new Set((rows || []).map(r => r[c]).filter(Boolean));
      sets = {
        paper: new Set((Q.sources || []).map(r => r.citekey)),
        quantity: new Set([...(Q.meas || []).map(r => r.quantity), ...(Q.points || []).map(r => r.quantity),
          ...Object.keys(gLabels()), ...Object.keys(root.QVPhysics?.DERIVED || {})]),
        variable: new Set([...cols(Q.devices), ...cols(Q.points), ...cols(Q.meas), ...cols(Q.params), "metal", "substrate", "junction", "deposition", "type", "era", "paper", "year"]),
        route: new Set(Object.keys(Q.routes || {})),
        saved: new Set([...Object.keys(Q.queries || {}), "custom"]),
        facet: Object.fromEntries(["quantity", "type", "base_metal", "substrate", "tier", "statistic", "status"].map(c => [c, col(Q.meas, c)])),
      };
    }
    switch (k) {
      case "paper": case "key": return sets.paper.has(v);
      case "quantity": case "q": case "cq": case "x": case "y": case "hx": case "hy": return sets.quantity.has(v);
      case "v": case "cv": case "by": case "color": return sets.variable.has(v);
      case "to": return sets.route.has(v);
      case "saved": return sets.saved.has(v);
      case "type": case "base_metal": case "substrate": case "tier": case "statistic": case "status": return sets.facet[k]?.has(v);
      case "peaks": case "conf": case "convert": case "diff": case "sel": case "all": case "details": case "show_ns": return v === "1";
      default: return (ENUMS[k] || []).includes(v);
    }
  }
  // URL parameters each page sets from its own controls, and are worth counting. Text fields (search boxes, "find",
  // the explore text filter) are never on these lists.
  const PARAMS = {
    explore: ["quantity", "type", "base_metal", "substrate", "tier", "statistic", "status", "all", "color"], figures: ["quantity"],
    analyze: ["tab", "q", "v", "by", "cq", "cv", "src", "weight", "conf"], compare: ["q", "scope", "style", "convert", "diff", "details"],
    parameters: ["x", "y", "kind", "sel"], physics: ["hx", "hy", "by"], timeline: ["track", "by", "peaks"], fablab: ["key", "jj"], levels: ["kind"], simulate: ["kind"], tasks: ["tab"],
  };
  const NUMERIC = { fablab: ["step"] };
  function paramLabels(page, params) {
    const out = {};
    (PARAMS[page] || []).forEach(k => { const v = params.get(k); if (v) out[k === "showNS" ? "show_ns" : k] = v; });
    (NUMERIC[page] || []).forEach(k => { const v = params.get(k); if (v && /^\d{1,3}$/.test(v)) out[k] = +v; });
    if (page === "compare" && params.get("pins")) out.pins = bucket(params.get("pins").split(",").filter(Boolean).length);
    return out;
  }

  let queue = [], sent = 0;
  function send(payload, beacon) {
    if (!enabled()) return false;
    const body = JSON.stringify(payload);
    try {
      if (beacon && navigator.sendBeacon) return navigator.sendBeacon(CFG.endpoint, new Blob([body], { type: "text/plain" }));
      fetch(CFG.endpoint, { method: "POST", mode: "no-cors", keepalive: true, headers: { "Content-Type": "text/plain" }, body }).catch(() => {});
      return true;
    } catch { return false; }
  }
  function flush(beacon) {
    while (queue.length) send({ v: V, events: queue.splice(0, 50) }, beacon);
  }
  let pagesSeen = 0, lastPage = "home";
  function event(page, ev, data) {
    if (ev === "view") { pagesSeen++; lastPage = page; }
    if (!enabled() || sent >= MAX_EVENTS) return;
    // The site mode (mode.js) as one word, added last so a page's own labels are never pushed out by it.
    const m = root.CV?.mode?.();
    const e = cleanEvent(page, ev, m ? { ...(data || {}), mode: m } : data, { day: day(), dev: dev() }, allow);
    if (!e) return;
    queue.push(e); sent++;
    if (queue.length >= 20) flush(false);
  }
  setInterval(() => flush(false), 15000);
  // Active time on the site (paused while the tab is hidden), reported once when the visitor leaves.
  let activeMs = 0, since = document.visibilityState === "hidden" ? null : performance.now(), left = false;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { if (since != null) { activeMs += performance.now() - since; since = null; } flush(true); }
    else since = performance.now();
  });
  root.addEventListener("pagehide", () => {
    if (since != null) { activeMs += performance.now() - since; since = null; }
    if (!left) { left = true; event(lastPage, "leave", { dur_s: activeMs / 1000, value: pagesSeen }); }
    flush(true);
  });
  function optOut(on) { store.set("qv_usage_optout", on ? "1" : null); if (on) queue = []; }

  // A small notice in the footer while counting is on, with an opt-out.
  function footer() {
    const foot = document.querySelector("footer.foot");
    if (!foot || !CFG.endpoint || offline || testHost) return;
    let el = foot.querySelector(".usage-note");
    if (!el) { el = document.createElement("span"); el.className = "usage-note"; foot.append(el); }
    const off = optedOut() || dnt();
    el.innerHTML = "";
    el.append(off ? "Anonymous usage counts are off in this browser. " : "Anonymous usage counts help us improve Coherence Vault. ");
    const a = document.createElement("a"); a.href = "#/privacy"; a.textContent = "Privacy"; el.append(a);
    if (!dnt()) {
      el.append(" · ");
      const b = document.createElement("button"); b.type = "button"; b.className = "linklike";
      b.textContent = optedOut() ? "Opt back in" : "Opt out";
      b.addEventListener("click", () => { optOut(!optedOut()); footer(); });
      el.append(b);
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", footer); else footer();

  // ---------------------------------------------------------------- hooks into the site
  const hash = () => { const raw = location.hash.replace(/^#\/?/, ""), [path, q] = raw.split("?"), parts = path.split("/").filter(Boolean);
    return { name: parts[0] || "home", args: parts.slice(1).map(x => { try { return decodeURIComponent(x); } catch { return ""; } }), params: new URLSearchParams(q || "") }; };
  const page = () => { const n = hash().name; return gQV().routes?.[n] ? n : "notfound"; };
  function view() {
    const { name, args, params } = hash(), p = page();
    const data = paramLabels(p, params);
    if (p === "paper" && args[0]) data.paper = args[0];
    if (p === "tour" && args[0] && /^[a-z0-9-]{1,30}$/.test(args[0])) data.tour = args[0];
    void name;
    event(p, "view", data);
  }
  // Filters: pages keep their controls in the address with setParams (replaceState, no hashchange). Count a change
  // once the address has been still for two seconds, with the same allow-listed labels as a view.
  let filterTimer = null, lastFilter = "";
  function filterChanged() {
    clearTimeout(filterTimer);
    filterTimer = setTimeout(() => {
      const p = page(), data = paramLabels(p, hash().params), sig = p + JSON.stringify(data);
      if (sig !== lastFilter && Object.keys(data).length) { lastFilter = sig; event(p, "filter", data); }
    }, 2000);
  }
  function install() {
    if (root.setParams && !root.setParams.qvUsage) {
      const orig = root.setParams;
      root.setParams = function (...a) { const r = orig.apply(this, a); filterChanged(); return r; };
      root.setParams.qvUsage = true;
    }
    if (root.download && !root.download.qvUsage) {
      const orig = root.download;
      root.download = function (name, ...a) {
        const ext = String(name || "").split(".").pop().toLowerCase();
        event(page(), "download", { file: ENUMS.file.includes(ext) ? ext : "other", generated: true });
        return orig.call(this, name, ...a);
      };
      root.download.qvUsage = true;
    }
    if (root.togglePin && !root.togglePin.qvUsage) {
      const orig = root.togglePin;
      root.togglePin = function (...a) { const r = orig.apply(this, a); event(page(), "pin", { value: (gQV().tray || []).length }); return r; };
      root.togglePin.qvUsage = true;
    }
    window.addEventListener("hashchange", () => { lastFilter = ""; view(); });
    view();
    // Delegated clicks: file links, search results, the share and theme buttons. Only the kind of thing clicked.
    document.addEventListener("click", e => {
      const a = e.target.closest("a[href]");
      if (a && (a.hasAttribute("download") || /\.(csv|json|bib|sqlite|yaml|ipynb|py|zip)$/i.test(a.getAttribute("href")))) {
        const ext = a.getAttribute("href").split(/[?#]/)[0].split(".").pop().toLowerCase();
        event(page(), "download", { file: ENUMS.file.includes(ext) ? ext : "other" });
      }
      const sr = e.target.closest(".sr-item, .sr-all");
      if (sr) {
        const href = sr.getAttribute("href") || "", to = href.replace(/^#\/?/, "").split(/[/?]/)[0] || "home";
        const kind = (sr.closest(".sr-group")?.querySelector(".sr-kind")?.textContent || "").toLowerCase().replace(/s$/, "");
        event("search", "open", { to, result: ENUMS.result.includes(kind) ? kind : sr.classList.contains("sr-all") ? "other" : "other", all: sr.classList.contains("sr-all") ? "1" : undefined });
      }
      if (e.target.closest("header .share")) event(page(), "share");
      if (e.target.closest("header .theme")) event(page(), "theme");
    }, true);
  }
  // The data bundle and the routes load with the other scripts; install after them.
  if (document.readyState === "complete") setTimeout(install, 0); else root.addEventListener("load", () => setTimeout(install, 0));

  root.QVUsage = { ...api, event, page, enabled, optOut, optedOut, dnt: () => dnt(), configured: () => !!CFG.endpoint, endpoint: () => CFG.endpoint || "" };
})(typeof window !== "undefined" ? window : globalThis);
