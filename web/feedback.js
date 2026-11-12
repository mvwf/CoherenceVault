// Coherence Vault website, feedback where it happens. Every page ends with a small "Was this page useful?" strip:
//   Yes / No  is counted as an anonymous usage event (helpful_yes, helpful_no) for that page, like any other count
//             (web/usage.js, #/privacy). Nothing typed is sent.
//   Tell us   opens the public Feedback issue form with the page's link (its filters and selection) and the site's
//             commit already filled in, so a report arrives with the context needed to act on it. Email is offered for
//             people without a GitHub account or for private feedback.
// A page that fails to draw, or a script error, is counted as js_error for that page (no message is sent), and the
// strip offers a prefilled bug report instead.
// scripts/feedback_digest.py reads these counts with the open issues each week and lists what to fix first.
"use strict";

const FB_SKIP = new Set(["feedback", "privacy", "usage", "notfound"]);
const fbAnswered = {};   // page -> "yes" | "no", for this visit, so the strip does not ask twice

function fbIssueURL(page, extra) {
  const ver = (QV.bundle?.commit || "").slice(0, 7);
  const what = [`Page: ${location.href}`, ver ? `Site version: ${ver}` : "", `Screen: ${innerWidth}×${innerHeight}`, "", extra || "", "What I tried, what happened, and what would have helped:", ""]
    .filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");
  const q = new URLSearchParams({ template: "feedback.yml", title: `Feedback (${page}): `, what });
  return qvRepoURL(`/issues/new?${q}`);
}

function fbStrip(page, failed) {
  const box = h("aside.page-feedback", { "aria-label": "Feedback on this page" });
  const mail = h("a", { href: `mailto:${QV_FEEDBACK_EMAIL}?subject=${encodeURIComponent(`Coherence Vault feedback: ${page}`)}&body=${encodeURIComponent(`Page: ${location.href}\n\n`)}` }, "email");
  const draw = () => {
    const a = fbAnswered[page];
    if (failed) {
      box.replaceChildren(h("p", {}, h("b", {}, "This page hit an error. "), "A report with the page link and the error helps us fix it: ",
        h("a", { href: fbIssueURL(page, `Error shown: ${failed}`), target: "_blank", rel: "noopener" }, "report it on GitHub"), " or by ", mail, "."));
      return;
    }
    if (!a) {
      box.replaceChildren(h("span.pf-q", {}, "Was this page useful?"),
        h("button.chip", { type: "button", onclick: () => vote("yes") }, "Yes"),
        h("button.chip", { type: "button", onclick: () => vote("no") }, "No"),
        h("span.small.muted", {}, " · ", h("a", { href: fbIssueURL(page), target: "_blank", rel: "noopener" }, "Suggest a change"), " (GitHub) or ", mail));
      return;
    }
    box.replaceChildren(h("p", { role: "status" }, h("b", {}, "Thank you. "),
      a === "no" ? h("span", {}, "What was missing or confusing? One line helps us fix it: ",
        h("a", { href: fbIssueURL(page), target: "_blank", rel: "noopener" }, "tell us on GitHub"), " (the page link is filled in) or by ", mail, ".")
        : h("span", {}, "Anything you would change? ", h("a", { href: fbIssueURL(page), target: "_blank", rel: "noopener" }, "Suggest it"), ".")));
  };
  const vote = v => { fbAnswered[page] = v; window.QVUsage?.event(page, `helpful_${v}`, {}); draw(); };
  draw();
  return box;
}

// Called by render() in core.js after each page draws. The strip lives in its own slot after <main>, so a page that
// folds its sections (nav.js) never folds it away.
function fbAfterRender(main, name) {
  const slot = document.getElementById("page-feedback");
  if (!slot) return;
  slot.replaceChildren();
  if (FB_SKIP.has(name) || !QV.routes[name]) return;
  const failed = main.querySelector(".notice.error")?.innerText?.slice(0, 300);
  if (failed) window.QVUsage?.event(name, "js_error", {});
  slot.append(fbStrip(name, failed));
}

// Uncaught script errors count once per page per visit; the message never leaves the browser.
const fbErrored = new Set();
window.addEventListener("error", () => {
  const page = (location.hash.replace(/^#\/?/, "").split(/[/?]/)[0]) || "home";
  if (fbErrored.has(page) || !QV.routes?.[page]) return;
  fbErrored.add(page);
  window.QVUsage?.event(page, "js_error", {});
});
