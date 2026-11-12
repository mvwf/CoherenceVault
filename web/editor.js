// Coherence Vault website, the record editor. It does on the website what a curator does with a text editor,
// validate.py and a pull request: write data/sources/<citekey>.yaml, check it, and send it for review.
"use strict";

const DRAFT_PREFIX = "qvault-draft:";   // old qvault- prefix kept so unsent drafts survive the rename
const draftGet = k => { try { return localStorage.getItem(DRAFT_PREFIX + k); } catch { return null; } };
const draftSet = (k, v) => { try { localStorage.setItem(DRAFT_PREFIX + k, v); } catch { /* storage blocked, drafts are a convenience */ } };
const draftDrop = k => { try { localStorage.removeItem(DRAFT_PREFIX + k); } catch { /* ignore */ } };

function skeleton(key, entry) {
  const f = entry?.fields || {};
  const today = new Date().toISOString().slice(0, 10);
  return `# Coherence Vault source record. Format: schema/schema.md. Allowed words: schema/vocab.yaml.
citekey: ${key || "''           # lowercase family name + year of the first version + first title word, e.g. place2020new"}
institution: ''
key_variable: ''
curation:
  source_read: ''            # for example: published PDF, arXiv HTML, abstract only
  source_version: ${f.doi ? "VoR" : f.eprint ? `arXiv:${f.eprint}v1` : "VoR"}       # VoR, or arXiv:XXXX.XXXXXvN
  tier: B                    # A raw data, B full text, C digitized figure, D abstract only
  curated_by: ''             # your name or GitHub handle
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

route("edit", (main, [key], params) => {
  const candKey = params.get("new");
  const existing = key && QV.recordText(key);
  const cand = candKey ? QV.candidates.find(c => c.key === candKey) : null;
  const draftKey = key || candKey || "new";
  const original = existing || skeleton(cand?.key || "", cand);
  let text = draftGet(draftKey) || original;

  const ta = h("textarea.code.editor", { spellcheck: "false", "aria-label": "Record in YAML", rows: 28 }, text);
  const preview = h("div.preview");
  const bibBox = h("div");
  const checkOut = h("div.check-out", { "aria-live": "polite" });
  const bibTa = h("textarea.code", { rows: 8, spellcheck: "false", "aria-label": "BibTeX entry", placeholder: "@article{familyYEARword,\n  author = {...},\n  title = {...},\n  journal = {...},\n  year = {...},\n  doi = {...}\n}" });
  let parsed = null, lastQuick = [], lastCheck = null;   // the preview's own findings, and the last validate.py result

  const currentKey = () => (parsed && typeof parsed.citekey === "string" ? parsed.citekey : "");
  const bibStatus = k => QV.bib.some(e => e.key === k) ? "cvault" : QV.candidates.some(e => e.key === k) ? "candidates" : "none";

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
    if (!k) quick.push("citekey is empty: the first author's family name in lowercase, the year of the first version and the first title word, for example place2020new");
    else if (!/^[a-z]+\d{4}[a-z]+[a-z]?$/.test(k)) quick.push(`citekey must be lowercase family name, 4-digit year and first title word, for example place2020new (you have '${k}')`);
    if (key && k !== key) quick.push(`citekey changed from ${key}. Citekeys are permanent, so keep ${key}`);
    if (!key && QV.sourceMap[k]) quick.push(`${k} already has a record. Open it from its paper page to edit it`);
    meas.forEach((m, i) => { if (!m?.data_location) quick.push(`measurement ${i + 1} has no data_location`); });
    lastQuick = quick;
    preview.replaceChildren(
      h("p", {}, h("b", {}, k || "no citekey"), ` · ${devs.length} devices · ${meas.length} headline values · ${ser.length} series · tier ${parsed?.curation?.tier ?? "?"}`),
      quick.length ? h("ul.quick", {}, quick.map(q => h("li", {}, q))) : h("p.muted", {}, "No obvious problems. Use Check for the full validator."),
      meas.length ? table(meas.map(m => ({ ...m, v: `${m.qualifier || ""}${m.value} ${m.unit ?? ""}` })), [["device", "Device"], ["quantity", "Quantity"], ["v", "Value"], ["statistic", "Statistic"], ["data_location", "Where"]], { limit: 12 }) : "");
    const st = bibStatus(k);
    bibBox.replaceChildren(
      st === "cvault" ? h("p.muted", {}, `Bibliography: ${k} is in bib/cvault.bib. Its qv_tier and qv_extracted_from will follow the record.`)
        : st === "candidates" ? h("p.muted", {}, `Bibliography: ${k} is in the intake queue and moves into bib/cvault.bib with this record.`)
          : h("div", {}, h("p", {}, h("b", {}, "This paper is not in the bibliography yet. "), "Paste its BibTeX entry with the key ", h("code", {}, k || "familyYEARword"), ", or ", h("a", { href: "#/suggest" }, "suggest it"), " first so the bot fetches the entry from doi.org."), bibTa));
  };

  const check = async () => {
    checkOut.replaceChildren(h("p.muted", {}, "Starting..."));
    const status = msg => checkOut.replaceChildren(h("p.muted", {}, msg));
    try {
      const res = await runCheck(ta.value, bibStatus(currentKey()) === "none" ? bibTa.value : "", status);
      const lines = res.out.trim().split("\n");
      const k = currentKey();
      const mine = lines.filter(l => l.includes(`[${k}]`) || (!l.startsWith("WARN") && !l.startsWith("ERROR")) || !k);
      const errs = lines.filter(l => l.startsWith("ERROR")), warns = lines.filter(l => l.startsWith("WARN") && l.includes(`[${k}]`));
      const changed = res.summary?.changes?.length > 0;
      lastCheck = { errors: errs.length || (res.code ? 1 : 0), changed };
      // The preview's checks (a missing data_location, for example) are listed with the validator's, so both agree.
      const extra = lastQuick.filter(q => !lines.some(l => l.includes(q.slice(0, 30))));
      checkOut.replaceChildren(
        h(`div.notice.${res.code ? "error" : changed || extra.length ? "" : "ok"}`, {},
          h("p", {}, h("b", {}, res.code ? `${errs.length} error${errs.length === 1 ? "" : "s"}. ` : changed ? "validate.py passed, but a stored number changed. " : "validate.py passed. "),
            res.code ? "Fix these before sending. GitHub runs the same check." : changed ? "See below before sending." : `${warns.length + extra.length} warning${warns.length + extra.length === 1 ? "" : "s"} for this record. You can send it for review.`),
          extra.length ? h("ul.small", {}, extra.map(q => h("li", {}, `Also: ${q}`))) : null,
          changed ? h("div", {}, h("p", {}, h("b", {}, "Values removed or changed. "), "Coherence Vault never overwrites a number. Keep the old entry with ", h("code", {}, "status: superseded"), " and add the new one below it, with the version you read:"),
            h("pre.code", {}, "- device: D1\n  quantity: T1\n  value: 958          # the old value, unchanged\n  unit: us\n  status: superseded\n  ...\n- device: D1\n  quantity: T1\n  value: 985          # the corrected value\n  unit: us\n  source_version: arXiv:XXXX.XXXXXvN\n  data_location: Fig. 1e\n  ..."), h("ul", {}, res.summary.changes.map(c => h("li", {}, c)))) : null,
          h("pre.code", {}, (errs.length ? errs : mine).concat(warns.filter(w => !mine.includes(w))).join("\n") || res.out)));
    } catch (err) {
      checkOut.replaceChildren(h("div.notice.error", {}, `The check could not run in this browser (${err.message || err}). Send the record anyway: GitHub runs the same check and replies on the submission.`));
    }
  };

  const send = async () => {
    const k = currentKey();
    if (!parsed || !k) { toast("Fix the YAML first"); return; }
    if (lastCheck?.errors && !confirm("The last Check found errors. Send the record anyway? The reviewer and GitHub's check will see the same errors.")) return;
    const fields = {
      record: "```yaml\n" + ta.value.trimEnd() + "\n```",
      bibtex: bibStatus(k) === "none" && bibTa.value.trim() ? "```bibtex\n" + bibTa.value.trim() + "\n```" : "",
      changes: existing ? "" : "New record",
    };
    let url = issueURL("submit-record.yml", fields, `Record: ${k}`);
    if (url.length > MAX_URL) {
      const ok = await copyText(ta.value);
      url = issueURL("submit-record.yml", { ...fields, record: "" }, `Record: ${k}`);
      toast(ok ? "The record is long, so it is on your clipboard. Paste it into the Record field." : "The record is long. Use Download, then paste the file into the Record field.");
    }
    window.open(url, "_blank", "noopener");
    // What happens next stays on the page (a new tab can be blocked, and a toast disappears).
    checkOut.prepend(h("div.notice", {}, h("p", {}, h("b", {}, "A GitHub issue opened in a new tab. "),
      "Sign in, check that the Record field is filled (if it is empty, paste: the record is on your clipboard, or use Download YAML), then press Submit. A bot checks the record and opens a pull request, and a curator replies on the issue."),
      h("p.small", {}, "No GitHub account? ", h("a", { href: mailtoURL(`Coherence Vault record: ${k}`, { Record: ta.value, BibTeX: bibTa.value }) }, "Email the record instead"), " (long records may need the downloaded file attached).")));
  };

  ta.addEventListener("input", () => { clearTimeout(ta._t); ta._t = setTimeout(update, 250); });
  ta.addEventListener("keydown", e => {
    if (e.key === "Tab" && !e.shiftKey) { e.preventDefault(); ta.setRangeText("  ", ta.selectionStart, ta.selectionEnd, "end"); }
  });

  main.append(
    h("h1", {}, existing ? `Edit ${key}` : cand ? `New record for ${cand.key}` : "New record"),
    h("p.muted", {}, "Write the record as YAML, check it with the repository's own validator, and send it for review. A bot turns it into a pull request with the tables rebuilt, and a curator checks each number against the paper before merging. ",
      h("a", { href: ghURL("blob/main/schema/schema.md"), target: "_blank", rel: "noopener" }, "Record format"), " · ",
      h("a", { href: ghURL("blob/main/CLAUDE.md"), target: "_blank", rel: "noopener" }, "Curation rules")),
    !existing && !cand ? h("label.inline", {}, "Start from a paper in the intake queue ", h("select", { onchange: e => e.target.value && go("edit", { new: e.target.value }) },
      h("option", { value: "" }, "choose"), QV.candidates.map(c => h("option", { value: c.key }, `${c.key}: ${plainBib(c.fields.title).slice(0, 60)}`)))) : "",
    h("div.rules", {}, h("b", {}, "Rules that the reviewer will hold you to. "), "Every number is read from a source you opened, with its data_location. Never overwrite a number, mark it superseded instead. The tier is honest. Only a person sets human_verified to true."),
    h("div.editor-layout", {},
      h("div", {}, ta,
        h("div.actions", {},
          h("button", { onclick: check }, "Check (runs validate.py)"),
          h("button", { onclick: send }, "Send for review"),
          h("button.secondary", { onclick: () => download(`${currentKey() || "record"}.yaml`, ta.value, "text/yaml") }, "Download YAML"),
          h("button.link", { onclick: () => { if (confirm("Discard your changes and go back to the stored version?")) { draftDrop(draftKey); ta.value = original; update(); checkOut.replaceChildren(); } } }, "Discard changes"))),
      h("div", {}, h("h2", {}, "Preview"), preview, bibBox, checkOut,
        h("details", {}, h("summary", {}, "Command-line equivalent"),
          h("pre.code", {}, `python scripts/submit_record.py apply ${currentKey() || "<citekey>"}.yaml\npython scripts/validate.py && python scripts/build.py && python scripts/vor_queue.py\ngit switch -c curate/${currentKey() || "<citekey>"} && git add -A && git commit && gh pr create`)))));
  if (draftGet(draftKey) && draftGet(draftKey) !== original) toast("Restored your unsent draft");
  update();
});
