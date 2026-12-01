// Coherence Vault website, getting around: the grouped menus of the top bar, the phone menu, and on long pages a sticky
// "on this page" bar with collapsible sections.
"use strict";

// ------------------------------------------------------------------ menus

(function menus() {
  const nav = document.getElementById("main-nav");
  const toggle = document.querySelector(".menu-toggle");
  if (!nav) return;
  const groups = [...nav.querySelectorAll(".nav-group")];
  const closeAll = except => groups.forEach(g => { if (g !== except) g.querySelector(".nav-btn").setAttribute("aria-expanded", "false"); });
  groups.forEach(g => {
    const btn = g.querySelector(".nav-btn"), links = [...g.querySelectorAll(".nav-menu a")];
    btn.addEventListener("click", () => {
      const open = btn.getAttribute("aria-expanded") !== "true";
      closeAll(g);
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
    btn.addEventListener("keydown", e => {
      if (e.key === "ArrowDown") { e.preventDefault(); closeAll(g); btn.setAttribute("aria-expanded", "true"); links[0]?.focus(); }
    });
    links.forEach((a, i) => a.addEventListener("keydown", e => {
      if (e.key === "ArrowDown") { e.preventDefault(); links[(i + 1) % links.length].focus(); }
      if (e.key === "ArrowUp") { e.preventDefault(); links[(i - 1 + links.length) % links.length].focus(); }
    }));
  });
  const closeMobile = () => { nav.classList.remove("open"); toggle?.setAttribute("aria-expanded", "false"); };
  toggle?.addEventListener("click", () => {
    const open = !nav.classList.contains("open");
    nav.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
  });
  nav.addEventListener("click", e => { if (e.target.closest("a")) { closeAll(); closeMobile(); } });
  document.addEventListener("click", e => { if (!e.target.closest("#main-nav, .menu-toggle")) { closeAll(); closeMobile(); } });
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    const openBtn = nav.querySelector('.nav-btn[aria-expanded="true"]');
    if (openBtn) { closeAll(); openBtn.focus(); }
    if (nav.classList.contains("open")) { closeMobile(); toggle?.focus(); }
  });
  window.addEventListener("hashchange", () => { closeAll(); closeMobile(); });
})();

// ------------------------------------------------------------------ on this page

// Sections are the h2 headings of <main>. A page with four or more gets a sticky bar of links that follows the
// reading position, and each section can be folded by its heading. On a phone, pages with four or more sections
// start folded so the page reads as a list of sections. Folding is remembered per page for this visit.
const TOC_MIN = 4, FOLD_MIN_PHONE = 4;
const folded = {};   // page path -> {sectionId: true|false}
const slug = s => String(s).toLowerCase().replace(/\(\d+\)/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "section";
const pagePath = () => location.hash.split("?")[0] || "#/";
const isPhone = () => window.matchMedia("(max-width: 760px)").matches;

// The deepest element that holds every heading, and for each heading the child of that element that holds it.
function sectionBlocks(main, heads) {
  const chain = el => { const c = []; for (let x = el.parentElement; x && x !== main.parentElement; x = x.parentElement) c.push(x); return c; };
  let common = chain(heads[0]);
  heads.slice(1).forEach(hd => { const c = new Set(chain(hd)); common = common.filter(x => c.has(x)); });
  const container = common[0] || main;
  const blocks = heads.map(hd => { let b = hd; while (b.parentElement && b.parentElement !== container) b = b.parentElement; return b; });
  return new Set(blocks).size === blocks.length ? { container, blocks } : null;
}

function buildToc() {
  const main = document.getElementById("main");
  if (!main) return;
  main.querySelector(":scope > nav.toc")?.remove();
  // Headings of the other site mode (mode.js) are hidden, so they are left out of the bar too.
  const offMode = window.CV?.mode?.() === "learn" ? ".cv-research" : ".cv-learn";
  const heads = [...main.querySelectorAll("h2")].filter(hd => !hd.closest(`.tooltip, .selbar, details:not([open]), [hidden], .sr-section, ${offMode}`));
  if (heads.length < TOC_MIN) return;
  const used = new Set();
  heads.forEach(hd => {
    if (!hd.id) { let id = `s-${slug(hd.textContent)}`, n = 2; while (used.has(id) || document.getElementById(id)) id = `s-${slug(hd.textContent)}-${n++}`; hd.id = id; }
    used.add(hd.id);
  });
  const sec = sectionBlocks(main, heads);
  const state = (folded[pagePath()] ||= {});
  const startFolded = isPhone() && heads.length >= FOLD_MIN_PHONE;
  // The elements of section i: its block's later siblings up to the next block.
  const members = i => { const out = []; for (let x = sec.blocks[i].nextElementSibling; x && x !== sec.blocks[i + 1]; x = x.nextElementSibling) out.push(x); return out; };
  const setFold = (i, fold) => {
    const hd = heads[i];
    state[hd.id] = fold;
    hd.classList.toggle("folded", fold);
    hd.querySelector(".fold-btn")?.setAttribute("aria-expanded", fold ? "false" : "true");
    members(i).forEach(el => { if (fold) { el.dataset.foldHidden = "1"; el.hidden = true; } else if (el.dataset.foldHidden) { delete el.dataset.foldHidden; el.hidden = false; } });
  };
  if (sec) heads.forEach((hd, i) => {
    if (!hd.querySelector(".fold-btn")) {
      const b = h("button.fold-btn", { type: "button", "aria-expanded": "true", "aria-label": `Fold or unfold ${hd.textContent}`, title: "Fold or unfold this section",
        onclick: e => { e.stopPropagation(); setFold(i, !hd.classList.contains("folded")); } });
      hd.append(b);
      // The whole heading folds and unfolds, not only its small button: on a phone the heading is what people tap.
      hd.classList.add("foldable");
      hd.addEventListener("click", e => { if (!e.target.closest("a, button, input, select")) setFold(i, !hd.classList.contains("folded")); });
    }
    // On a phone the first section and a paper's headline values stay open: they answer "what is this page about".
    const want = state[hd.id] ?? (startFolded && i > 0 && !/^headline values/i.test(hd.textContent.trim()));
    if (want !== hd.classList.contains("folded")) setFold(i, want);
  });

  // Unfold whatever section holds an element (used by the guided tours).
  buildToc.reveal = el => { if (sec) heads.forEach((hd, i) => { if (hd.contains(el) || members(i).some(m => m.contains(el))) setFold(i, false); }); };
  const links = heads.map((hd, i) => h("a", { href: `#${hd.id}`, "data-target": hd.id, onclick: e => {
    e.preventDefault();
    if (sec && hd.classList.contains("folded")) setFold(i, false);
    hd.scrollIntoView({ behavior: "smooth", block: "start" });
  } }, hd.firstChild?.textContent || hd.textContent));
  const toc = h("nav.toc", { "aria-label": "On this page" }, h("span.toc-label", {}, "On this page"), h("div.toc-links", {}, links),
    sec ? h("button.link.toc-fold", { type: "button", onclick: () => { const anyOpen = heads.some(hd => !hd.classList.contains("folded")); heads.forEach((_, i) => setFold(i, anyOpen)); } }, "Fold all / unfold all") : null);
  const h1 = main.querySelector(":scope > h1");
  // After the title and its lead paragraph, so the page opens with what it is about.
  let anchor = h1;
  if (h1?.nextElementSibling?.matches("p.lede, p.muted, p")) anchor = h1.nextElementSibling;
  if (anchor) anchor.after(toc); else main.prepend(toc);

  // Highlight the section being read: the last heading above a line a third of the way down the window.
  const spy = () => {
    const line = window.innerHeight * 0.33;
    const visible = heads.filter(hd => hd.offsetParent);
    const cur = visible.filter(hd => hd.getBoundingClientRect().top < line).pop() || visible[0];
    links.forEach(a => {
      const on = a.dataset.target === cur?.id;
      if (on && !a.classList.contains("on")) a.scrollIntoView({ block: "nearest", inline: "nearest" });
      a.classList.toggle("on", on);
    });
  };
  let raf = 0;
  const onScroll = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; spy(); }); };
  if (buildToc.onScroll) window.removeEventListener("scroll", buildToc.onScroll);
  buildToc.onScroll = onScroll;
  window.addEventListener("scroll", onScroll, { passive: true });
  spy();
}

window.buildToc = buildToc;

// Rebuilt after every page draw and whenever a page redraws part of itself (filters, tabs).
(function watch() {
  const main = document.getElementById("main");
  if (!main) return;
  let t, busy = false;
  const run = () => { busy = true; try { buildToc(); } finally { busy = false; } };
  new MutationObserver(muts => {
    // Ignore the bar itself, fold buttons and tooltips, so hovering a chart or folding never rebuilds the bar.
    if (busy || muts.every(m => m.target.closest?.("nav.toc, .tooltip") || [...m.addedNodes, ...m.removedNodes].every(n => n.nodeType !== 1 || n.matches?.("nav.toc, .tooltip, .fold-btn, .brush")))) return;
    clearTimeout(t);
    t = setTimeout(run, 120);
  }).observe(main, { childList: true, subtree: true });
  const setTop = () => document.documentElement.style.setProperty("--top-h", `${document.querySelector(".top")?.offsetHeight || 56}px`);
  setTop();
  window.addEventListener("resize", setTop);
  // Switching between Learn and Research shows or hides headings, so the bar is rebuilt.
  window.CV?.onMode?.(() => run());
})();
