/* retro.js: the QuBlitz Arena's retro look for the Coherence Vault website, adapted from web/shared/retro.js of mvwf/qublitz
 * (same theme names and palettes, same fonts from vendor/retro-fonts.js, copied unchanged from Qublitz).
 *
 * Load it in <head> right after vendor/retro-fonts.js, so the theme is set before the first paint. Coherence Vault's
 * stylesheet is built on colour tokens, so a theme is one token set in style.css (:root[data-theme="arena"] and so
 * on) rather than the CSS rewriting that the Qublitz pages need.
 *
 * Themes: arena (default, as in Qublitz), synthwave, phosphor, and the classic light and dark looks. Choose with
 * ?theme=<name> in the link (index.html?theme=phosphor#/explore), or with the ◐ switch in the top bar, which cycles
 * through them. The choice is remembered in this browser only. Qublitz and Coherence Vault share the mvwf.github.io origin,
 * so a theme picked in Qublitz is used here until a Coherence Vault theme is picked.
 */
(function (root) {
  "use strict";
  const doc = root.document, html = doc.documentElement;
  const THEMES = ["arena", "synthwave", "phosphor", "light", "dark"];
  const RETRO = ["arena", "synthwave", "phosphor"];
  const LABEL = { arena: "Arena", synthwave: "Synthwave", phosphor: "Phosphor", light: "Classic light", dark: "Classic dark" };
  const BG = { arena: "#070a16", synthwave: "#12051f", phosphor: "#030a05", light: "#f6f6f3", dark: "#121211" };
  const KEY = "qvault-theme", QUBLITZ_KEY = "qublitz_theme";   // qvault-theme is shared with Qublitz, keep the name
  const read = k => { try { return root.localStorage.getItem(k); } catch (e) { return null; } };

  let theme = "arena";
  const fromQublitz = read(QUBLITZ_KEY);
  if (RETRO.includes(fromQublitz)) theme = fromQublitz;
  else if (fromQublitz === "classic") theme = root.matchMedia && root.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  const saved = read(KEY);
  if (THEMES.includes(saved)) theme = saved;
  try { const q = new URLSearchParams(root.location.search).get("theme"); if (THEMES.includes(q)) theme = q; else if (q === "classic") theme = "light"; } catch (e) { /* no URL */ }

  // The Arena fonts, as @font-face rules from the data URIs of retro-fonts.js.
  const fonts = (root.RETRO_FONTS || []).map(f =>
    `@font-face{font-family:'${f.family}';font-style:normal;font-weight:${f.weight};font-display:swap;` +
    `src:url(data:font/woff2;base64,${f.woff2}) format('woff2')}`).join("\n");
  if (fonts) { const st = doc.createElement("style"); st.id = "retro-fonts"; st.textContent = fonts; (doc.head || html).appendChild(st); }
  const meta = doc.createElement("meta"); meta.name = "theme-color"; (doc.head || html).appendChild(meta);

  function apply(t) {
    theme = t;
    html.dataset.theme = t;
    html.classList.toggle("retro", RETRO.includes(t));
    RETRO.forEach(r => html.classList.toggle("retro-" + r, r === t));
    meta.content = BG[t];
    const b = doc.querySelector(".theme");
    if (b) {
      const next = THEMES[(THEMES.indexOf(t) + 1) % THEMES.length];
      b.querySelector(".theme-name") && (b.querySelector(".theme-name").textContent = LABEL[t]);
      b.setAttribute("aria-label", `Theme: ${LABEL[t]}. Switch to ${LABEL[next]}`);
      b.title = `Theme: ${LABEL[t]}. Click for ${LABEL[next]}`;
    }
  }
  apply(theme);

  root.QVTheme = {
    get: () => theme,
    label: t => LABEL[t || theme],
    isRetro: () => RETRO.includes(theme),
    // Cycle Arena -> Synthwave -> Phosphor -> Classic light -> Classic dark, and remember the choice.
    cycle() {
      const t = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
      apply(t);
      try { root.localStorage.setItem(KEY, t); } catch (e) { /* storage blocked */ }
      return t;
    },
    refresh: () => apply(theme),
  };
})(window);
