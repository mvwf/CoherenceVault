// Q-Vault website, the record editor. It does on the website what a curator does with a text editor,
// validate.py and a pull request: write data/sources/<citekey>.yaml, check it, and send it for review.
"use strict";

const DRAFT_PREFIX = "qvault-draft:";
const draftGet = k => { try { return localStorage.getItem(DRAFT_PREFIX + k); } catch { return null; } };
const draftSet = (k, v) => { try { localStorage.setItem(DRAFT_PREFIX + k, v); } catch { /* storage blocked, drafts are a convenience */ } };
const draftDrop = k => { try { localStorage.removeItem(DRAFT_PREFIX + k); } catch { /* ignore */ } };

function skeleton(key, entry) {
  const f = entry?.fields || {};
  const today = new Date().toISOString().slice(0, 10);
  return `# Q-Vault source record. Format: schema/schema.md. Allowed words: schema/vocab.yaml.
citekey: ${key || "familyYEARword"}
institution: ''
key_variable: ''
curation:
  source_read: ''            # for example: published PDF, arXiv HTML, abstract only
  source_version: ${f.doi ? "VoR" : f.eprint ? `arXiv:${f.eprint}v1` : "VoR"}       # VoR, or arXiv:XXXX.XXXXXvN
  tier: B                    # A raw data, B full text, C digitized figure, D abstract only
  curated_by: ''
  curated_date: '${today}'
  human_verified: false
devices:
- id: D1
  type: transmon             # see device_types in schema/vocab.yaml
  base_metal: ''
  substrate: ''
  n_devices: 1
measurements:
- device: D1
  quantity: T1
  value: 0.0
  unit: us
  statistic: best
  data_location: ''          # for example: Table I, Fig. 2(b), Supplement Table S3
`;
}

// A commented block to start from, inserted when the editor is opened from a setup or fabrication task.
const TEMPLATES = {
  setup: `
# --- New setup from the to-do list. Fill it from the wiring figure, then remove the # in front. Parts in signal order.
# setups:
# - id: W1
#   devices: [D1]
#   fridge: ''                      # make and model, if stated
#   shielding: [magnetic_shield]    # see setup_fields in schema/vocab.yaml
#   data_location: ''               # for example Supplementary Fig. S2
#   lines:
#   - role: input
#     label: IN
#     parts:
#     - {stage: 4K, part: attenuator, dB: 20}
#     - {stage: mxc, part: attenuator, dB: 20}
#     - {stage: mxc, part: lowpass_filter, cutoff_GHz: 12}
#   - role: output
#     parts:
#     - {stage: mxc, part: isolator, count: 2}
#     - {stage: 4K, part: hemt}
`,
  fabrication: `
# --- New fabrication block from the to-do list. Put it under the device it describes (indented two spaces).
#   fabrication:
#     data_location: ''             # for example Methods, Supplementary Note 1
#     substrate: {material: si, preparation: [piranha], details: ''}
#     base_film: {material: Ta, deposition: dc_sputter, thickness_nm: 200}
#     patterning: {lithography: contact_optical, etch: dry_chlorine}
#     junction: {method: manhattan, stack: Al/AlOx/Al}
`,
};

route("edit", (main, [key], params) => {
  const candKey = params.get("new");
  const existing = key && QV.recordText(key);
  const cand = candKey ? QV.candidates.find(c => c.key === candKey) : null;
  const draftKey = key || candKey || "new";
  const original = existing || skeleton(cand?.key || "", cand);
  const tpl = TEMPLATES[params.get("add")] || "";
  let text = draftGet(draftKey) || (tpl ? original.trimEnd() + "\n" + tpl : original);

  const ta = h("textarea.code.editor", { spellcheck: "false", "aria-label": "Record in YAML", rows: 28 }, text);
  const preview = h("div.preview");
  const bibBox = h("div");
  const checkOut = h("div.check-out", { "aria-live": "polite" });
  const whatChanged = h("input", { type: "text", placeholder: "for example: added D1 T1 from Table S5", "aria-label": "What did you change?" });
  const bibTa = h("textarea.code", { rows: 8, spellcheck: "false", "aria-label": "BibTeX entry", placeholder: "@article{familyYEARword,\n  author = {...},\n  title = {...},\n  journal = {...},\n  year = {...},\n  doi = {...}\n}" });
  let parsed = null;

  const currentKey = () => (parsed && typeof parsed.citekey === "string" ? parsed.citekey : "");
  const bibStatus = k => QV.bib.some(e => e.key === k) ? "qvault" : QV.candidates.some(e => e.key === k) ? "candidates" : "none";

  const update = () => {
    text = ta.value;
    if (text !== original) draftSet(draftKey, text); else draftDrop(draftKey);
    try { parsed = jsyaml.load(text); }
    catch (err) {
      parsed = null;
      preview.replaceChildren(h("div.notice.error", {}, h("b", {}, "Not valid YAML yet. "), err.message.split("\n")[0]));
      return;
    }
    const k = currentKey();
    const devs = parsed?.devices || [], meas = parsed?.measurements || [], ser = parsed?.series || [];
    const quick = [];
    if (!/^[a-z]+\d{4}[a-z]+[a-z]?$/.test(k)) quick.push("citekey should look like familyYEARword, for example place2020new");
    if (key && k !== key) quick.push(`citekey changed from ${key}. Citekeys are permanent, so keep ${key}`);
    if (!key && QV.sourceMap[k]) quick.push(`${k} already has a record. Open it from its paper page to edit it`);
    meas.forEach((m, i) => {
      if (!m?.data_location) quick.push(`measurement ${i + 1} has no data_location`);
      if (m?.quantity && !(QV.vocab.quantities || {})[m.quantity]) quick.push(`measurement ${i + 1}: quantity ${m.quantity} is not in the vocabulary (see the glossary in Help)`);
      if (m?.statistic && !(QV.vocab.statistics || {})[m.statistic]) quick.push(`measurement ${i + 1}: statistic ${m.statistic} is not one of ${Object.keys(QV.vocab.statistics || {}).join(", ")}`);
    });
    preview.replaceChildren(
      h("p", {}, h("b", {}, k || "no citekey"), ` · ${devs.length} devices · ${meas.length} headline values · ${ser.length} series · tier ${parsed?.curation?.tier ?? "?"}`),
      quick.length ? h("ul.quick", {}, quick.map(q => h("li", {}, q))) : h("p.muted", {}, "No obvious problems. Use Check for the full validator."),
      meas.length ? table(meas.map(m => ({ ...m, v: `${m.qualifier || ""}${m.value} ${m.unit === "1" || m.unit === 1 ? "" : m.unit ?? ""}` })), [["device", "Device"], ["quantity", "Quantity"], ["v", "Value"], ["statistic", "Statistic"], ["data_location", "Where"], ["status", "Status", m => m.status || "current"]], { limit: 12 }) : "");
    const st = bibStatus(k);
    bibBox.replaceChildren(
      st === "qvault" ? h("p.muted", {}, `Bibliography: ${k} is in bib/qvault.bib. Its qv_tier and qv_extracted_from will follow the record.`)
        : st === "candidates" ? h("p.muted", {}, `Bibliography: ${k} is in the intake queue and moves into bib/qvault.bib with this record.`)
          : h("div", {}, h("p", {}, h("b", {}, "This paper is not in the bibliography yet. "), "Paste its BibTeX entry with the key ", h("code", {}, k || "familyYEARword"), ", or ", h("a", { href: "#/suggest" }, "suggest it"), " first so the bot fetches the entry from doi.org."), bibTa));
  };

  let lastChecked = null;   // the text that last passed Check
  let lastChanges = [];     // stored values that text changes or removes
  const check = async () => {
    checkOut.replaceChildren(h("p.muted", {}, "Starting..."));
    const status = msg => checkOut.replaceChildren(h("p.muted", {}, msg));
    try {
      const res = await runCheck(ta.value, bibStatus(currentKey()) === "none" ? bibTa.value : "", status);
      const lines = res.out.trim().split("\n");
      const k = currentKey();
      const mine = lines.filter(l => l.includes(`[${k}]`) || (!l.startsWith("WARN") && !l.startsWith("ERROR")) || !k);
      const errs = lines.filter(l => l.startsWith("ERROR")), warns = lines.filter(l => l.startsWith("WARN") && l.includes(`[${k}]`));
      // A changed stored value passes the validator but breaks the never-overwrite rule, so it is amber, not green.
      const changed = !res.code && res.summary?.changes?.length;
      checkOut.replaceChildren(
        h(`div.notice.${res.code ? "error" : changed ? "warn" : "ok"}`, {},
          h("p", {}, h("b", {}, res.code ? `${errs.length} error${errs.length === 1 ? "" : "s"}. ` : changed ? "validate.py passed, but stored values changed. " : "validate.py passed. "),
            res.code ? "Fix these before sending. GitHub runs the same check."
              : changed ? "Q-Vault never overwrites a number. Keep the old value with status: superseded and add the new one after it, or explain the change in What did you change? above."
                : `${warns.length} warning${warns.length === 1 ? "" : "s"} for this record. You can send it for review.`),
          changed ? h("ul", {}, res.summary.changes.map(c => h("li", {}, c))) : "",
          h("pre.code", {}, (errs.length ? errs : mine).concat(warns.filter(w => !mine.includes(w))).join("\n") || res.out)));
      checkOut.scrollIntoView({ block: "nearest", behavior: "smooth" });
      if (!res.code) lastChecked = ta.value;
      lastChanges = res.code ? [] : (res.summary?.changes || []);
      return !res.code;
    } catch (err) {
      checkOut.replaceChildren(h("div.notice.error", {}, `The check could not run in this browser (${err.message || err}). Send the record anyway: GitHub runs the same check and replies on the submission.`));
      return null;
    }
  };

  const send = async () => {
    const k = currentKey();
    if (!parsed || !k) { toast("Fix the YAML first"); return; }
    // Send runs Check first when the text changed since the last pass, and stops on errors.
    if (lastChecked !== ta.value) {
      const ok = await check();
      if (ok === false) { toast("Check found errors. Fix them before sending."); return; }
    }
    // Changing a stored number needs a reason, which goes to the reviewer with the list of changes.
    if (lastChanges.length && !whatChanged.value.trim()) {
      checkOut.prepend(h("div.notice.error", {}, h("b", {}, "Not sent. "), "This record changes stored values. Either keep the old values with status: superseded, or say why in What did you change? and send again."));
      whatChanged.focus();
      return;
    }
    const fields = {
      record: "```yaml\n" + ta.value.trimEnd() + "\n```",
      bibtex: bibStatus(k) === "none" && bibTa.value.trim() ? "```bibtex\n" + bibTa.value.trim() + "\n```" : "",
      changes: [whatChanged.value.trim() || (existing ? "" : "New record"), ...lastChanges.map(c => `- ${c}`)].filter(Boolean).join("\n"),
    };
    let url = issueURL("submit-record.yml", fields, `Record: ${k}`);
    if (url.length > MAX_URL) {
      // Too long for a link: say what to do first, then let the person open GitHub when ready.
      url = issueURL("submit-record.yml", { ...fields, record: "" }, `Record: ${k}`);
      checkOut.replaceChildren(h("div.notice.warn", {}, h("p", {}, h("b", {}, "The record is too long to send in a link. "),
        "Copy it, open the GitHub form, and paste it into the Record field before pressing Submit there."),
        h("div.actions", {},
          h("button", { onclick: async () => toast((await copyText(ta.value)) ? "Record copied" : "Copy failed, use Download YAML") }, "1. Copy the record"),
          h("button.secondary", { onclick: () => window.open(url, "_blank", "noopener") }, "2. Open the GitHub form"))));
      checkOut.scrollIntoView({ block: "nearest", behavior: "smooth" });
      return;
    }
    window.open(url, "_blank", "noopener");
  };

  ta.addEventListener("input", () => { clearTimeout(ta._t); ta._t = setTimeout(update, 250); });
  ta.addEventListener("keydown", e => {
    if (e.key === "Tab" && !e.shiftKey) { e.preventDefault(); ta.setRangeText("  ", ta.selectionStart, ta.selectionEnd, "end"); }
  });

  main.append(
    h("h1", {}, existing ? `Edit ${key}` : cand ? `New record for ${cand.key}` : "New record"),
    h("p.muted", {}, "Write the record as YAML, check it with the repository's own validator, and send it for review. A bot turns it into a pull request with the tables rebuilt, and a curator checks each number against the paper before merging. ",
      h("a", { href: ghURL("blob/main/schema/schema.md"), target: "_blank", rel: "noopener" }, "Record format"), " · ",
      h("a", { href: "#/help?topic=rules" }, "The rules"), " · ",
      h("a", { href: ghURL("blob/main/CONTRIBUTING.md"), target: "_blank", rel: "noopener" }, "Contributing guide")),
    !existing && !cand ? h("div.start-from", {},
      h("label.inline", {}, "Add to a paper already in Q-Vault ", h("select", { onchange: e => e.target.value && go(`edit/${encodeURIComponent(e.target.value)}`) },
        h("option", { value: "" }, "choose a paper"), QV.sources.slice().sort((a, b) => a.citekey.localeCompare(b.citekey)).map(s => h("option", { value: s.citekey }, `${s.citekey}: ${plainBib(s.title || "").slice(0, 60)}`)))),
      h("label.inline", {}, "or start a paper from the intake queue ", h("select", { onchange: e => e.target.value && go("edit", { new: e.target.value }) },
        h("option", { value: "" }, "choose"), QV.candidates.map(c => h("option", { value: c.key }, `${c.key}: ${plainBib(c.fields.title).slice(0, 60)}`))))) : "",
    h("div.rules", {}, h("b", {}, "Rules that the reviewer will hold you to. "), "Use open sources only: the arXiv version, or a published version under a Creative Commons license. Every number is read from a source you opened, with its data_location and version. Never overwrite a number, mark it superseded instead. Write notes in your own words. The tier is honest. Only a person sets human_verified to true."),
    h("div.editor-layout", {},
      h("div", {}, ta,
        h("label.what-changed", {}, "What did you change?", whatChanged),
        h("div.actions", {},
          h("button", { onclick: check }, "Check (runs validate.py)"),
          h("button", { onclick: send }, "Send for review"),
          h("button.secondary", { onclick: () => download(`${currentKey() || "record"}.yaml`, ta.value, "text/yaml") }, "Download YAML"),
          h("button.link", { onclick: () => { if (confirm("Discard your changes and go back to the stored version?")) { draftDrop(draftKey); ta.value = original; update(); checkOut.replaceChildren(); } } }, "Discard changes")),
        checkOut),
      h("div", {}, h("h2", {}, "Preview"), preview, bibBox,
        h("details", {}, h("summary", {}, "Command-line equivalent"),
          h("pre.code", {}, `python scripts/submit_record.py apply ${currentKey() || "<citekey>"}.yaml\npython scripts/validate.py && python scripts/build.py && python scripts/vor_queue.py\ngit switch -c curate/${currentKey() || "<citekey>"} && git add -A && git commit && gh pr create`)))));
  if (draftGet(draftKey) && draftGet(draftKey) !== original) toast("Restored your unsent draft");
  else if (tpl) {
    checkOut.replaceChildren(h("div.notice.warn", {}, h("b", {}, "A commented template was added at the end of the record. "), "Fill it in from the paper, then remove the # signs."));
    requestAnimationFrame(() => { ta.scrollTop = ta.scrollHeight; ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); });
  }
  update();
});
