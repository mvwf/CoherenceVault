// Coherence Vault website, #/about (what Coherence Vault is for, who supports it, how to reuse and cite it) and #/feedback (where to
// send comments, corrections and ideas).
"use strict";

const QV_FEEDBACK_EMAIL = "mattias.w.fitzpatrick@dartmouth.edu";
const QV_AWARD_URL = "https://www.nsf.gov/awardsearch/show-award/?AWD_ID=2553633";
const qvRepoURL = path => `https://github.com/${QV.repo || "mvwf/MARQUIS_Q_VAULT"}${path || ""}`;

route("feedback", main => {
  const issue = (template, title) => qvRepoURL(`/issues/new?template=${template}${title ? "&title=" + encodeURIComponent(title) : ""}`);
  main.append(
    h("h1", {}, "Feedback"),
    h("p.lede", {}, "Coherence Vault gets better when people who use it say what is wrong, missing or hard to use. Every message is read by the curators: the members of the Fitzpatrick Lab at Dartmouth who maintain Coherence Vault."),
    h("div.feedback-grid", {},
      h("section.panel", {}, h("h2", {}, "Comments, ideas and problems with the site"),
        h("p", {}, "Open a feedback issue on GitHub. It is public, so others can see and add to it, and you can follow what happens."),
        h("a.button", { href: issue("feedback.yml", "Feedback: "), target: "_blank", rel: "noopener" }, "Give feedback on GitHub")),
      h("section.panel", {}, h("h2", {}, "A number looks wrong"),
        h("p", {}, "Report it against the paper and the value, so a curator can check it against the source."),
        h("a.button.secondary", { href: "#/report" }, "Report a wrong number")),
      h("section.panel", {}, h("h2", {}, "A paper is missing"),
        h("p", {}, "Paste its DOI or arXiv ID. The site checks whether Coherence Vault already has it and files the suggestion."),
        h("a.button.secondary", { href: "#/suggest" }, "Suggest a paper")),
      h("section.panel", {}, h("h2", {}, "No GitHub account, or private feedback"),
        h("p", {}, "Email the Coherence Vault lead, Mattias Fitzpatrick (Dartmouth):"),
        h("p", {}, h("a", { href: `mailto:${QV_FEEDBACK_EMAIL}?subject=${encodeURIComponent("Coherence Vault feedback")}` }, h("b", {}, QV_FEEDBACK_EMAIL))))),
    h("p.small.muted", {}, "Feedback issues and emails are used only to improve Coherence Vault. The site itself collects nothing that identifies you; see ", h("a", { href: "#/privacy" }, "Privacy"), "."));
});

route("about", main => {
  main.append(
    h("h1", {}, "About Coherence Vault"),
    h("p.lede", {}, "An open, curated database of coherence data for superconducting qubits and resonators, linking how each device was made to how it performed and how that was measured."),
    h("h2", {}, "Why it exists"),
    h("p", {}, "Coherence Vault's goal is to encourage open-source, transparent scientific research. Results in this field are spread across hundreds of papers, reported with different statistics and conditions, and rarely with their raw data. Coherence Vault gathers them in one place and keeps the trail: every number names the exact paper version, table or figure it came from, how it was read (tier), and whether a person has checked it. Everything behind the site, the records, the scripts that build the tables and this website, is public, so anyone can check, reuse, correct or extend it."),
    h("ul", {},
      h("li", {}, "Read from open sources only: arXiv versions and openly licensed published versions."),
      h("li", {}, "Never an invented or estimated number; values computed from others are labelled as computed and never stored."),
      h("li", {}, "Every change is a reviewed pull request, and every record keeps its history.")),
    h("h2", {}, "Reuse and citation"),
    h("p", {}, "The code (scripts and website) is under the ", h("a", { href: qvRepoURL("/blob/main/LICENSE") }, "MIT license"), ". The curated records, tables and documentation are under ",
      h("a", { href: "https://creativecommons.org/licenses/by/4.0/" }, "CC BY 4.0"), ": reuse them freely, with attribution to Coherence Vault and to the original papers. ",
      "Please cite Coherence Vault as below, and cite the original paper of each value you use (its BibTeX is on the paper's page)."),
    (() => {
      const yr = String(QV.bundle?.built || "").slice(0, 4) || "2026";
      const text = `M. Fitzpatrick and the Coherence Vault contributors, "MARQUIS Coherence Vault: a curated database of superconducting qubit and resonator coherence data" (${yr}), https://mvwf.github.io/MARQUIS_Q_VAULT/`;
      const bib = `@misc{cvault${yr},\n  author = {Fitzpatrick, Mattias and {Coherence Vault contributors}},\n  title = {{MARQUIS Coherence Vault}: a curated database of superconducting qubit and resonator coherence data},\n  year = {${yr}},\n  howpublished = {\\url{https://mvwf.github.io/MARQUIS_Q_VAULT/}},\n  note = {Supported by NSF award 2553633}\n}`;
      const copy = (t, what) => navigator.clipboard?.writeText(t).then(() => toast(`${what} copied`), () => toast("Copy failed: select the text instead"));
      return h("div.panel.cite-box", {}, h("p", {}, text),
        h("div.actions", {}, h("button.secondary", { type: "button", onclick: () => copy(text, "Citation") }, "Copy citation"),
          h("button.secondary", { type: "button", onclick: () => copy(bib, "BibTeX") }, "Copy BibTeX")),
        h("p.small.muted", {}, "Machine-readable: ", h("a", { href: qvRepoURL("/blob/main/CITATION.cff") }, "CITATION.cff"), "."));
    })(),
    h("h2", {}, "Support"),
    h("div.about-nsf", {},
      h("a", { href: QV_AWARD_URL, target: "_blank", rel: "noopener" }, h("img", { src: "images/nsf-logo.png", alt: "U.S. National Science Foundation", width: 72, height: 72 })),
      h("p", {}, "Coherence Vault is part of the MARQUIS Quantum Leap Challenge Institute (Manufacturable and Resilient Superconducting Quantum Information Systems), supported by the U.S. National Science Foundation under award No. ",
        h("a", { href: QV_AWARD_URL, target: "_blank", rel: "noopener" }, "2553633"), ". Coherence Vault is developed at Dartmouth by the Fitzpatrick Lab.")),
    h("p.small.muted", {}, "This material is based upon work supported by the National Science Foundation under Award No. 2553633. Any opinions, findings, and conclusions or recommendations expressed in this material are those of the author(s) and do not necessarily reflect the views of the National Science Foundation."),
    h("h2", {}, "Get involved"),
    h("p", {}, h("a", { href: "#/feedback" }, "Send feedback"), ", ", h("a", { href: "#/suggest" }, "suggest a paper"), ", ", h("a", { href: "#/report" }, "report a wrong number"), " or ",
      h("a", { href: "#/edit" }, "add a record"), ". What the site counts about visits, and how to opt out: ", h("a", { href: "#/privacy" }, "Privacy"), ". Source and records: ", h("a", { href: qvRepoURL() }, qvRepoURL().replace("https://", "")), "."));
});
