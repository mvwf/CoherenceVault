/**
 * Coherence Vault "Suggest a paper" Google Form, for people without access to the GitHub repository.
 *
 * Each submission becomes a GitHub issue in the same "### Label" layout as
 * .github/ISSUE_TEMPLATE/suggest-paper.yml, so the existing suggest-paper workflow handles it unchanged:
 * scripts/suggest.py looks the paper up, opens an intake pull request and replies on the issue.
 *
 * Setup, once (see docs/GOOGLE_FORM_INTAKE.md):
 *   1. New Apps Script project at script.google.com, paste this file.
 *   2. Project Settings > Script properties: GITHUB_TOKEN = a fine-grained token with Issues read/write on
 *      mvwf/MARQUIS_Q_VAULT only.
 *   3. Run setup(). It creates the form, its response sheet and the submit trigger, and logs the form link.
 *
 * The submitter's email stays in the response sheet. It is never written to GitHub, because the
 * repository will become public.
 */

const REPO = 'mvwf/MARQUIS_Q_VAULT';
const MAX_ISSUES_PER_DAY = 25;           // spam brake, later submissions wait in the sheet

// The first five titles must match the labels in .github/ISSUE_TEMPLATE/suggest-paper.yml, because
// scripts/suggest.py reads the issue body by these headings.
const Q = {
  id: 'DOI, arXiv ID or link',
  data: 'What data does it report?',
  dataset: 'Raw data or dataset link',
  author: 'Are you an author?',
  notes: 'Anything else?',
  name: 'Your name',
  affiliation: 'Affiliation',
  email: 'Email',
  credit: 'Credit',
};
const CREDIT_YES = 'List my name and affiliation as the person who suggested this paper';
// No inline flags, because the form's regex flavour may not accept them.
const ID_PATTERN = '[\\s\\S]*(10\\.\\d{4,9}/\\S+|\\d{4}\\.\\d{4,5}|[aA][rR][xX][iI][vV]\\.org/\\S+|[a-zA-Z-]+/\\d{7})[\\s\\S]*';

function setup() {
  const form = FormApp.create('Suggest a paper to MARQUIS Coherence Vault');
  form.setDescription(
    'MARQUIS Coherence Vault is an open, curated database of superconducting qubit and resonator coherence data. ' +
    'Point us at a paper or dataset that reports T1, T2, quality factors or loss tangents. A bot checks ' +
    'whether we already have it, and a curator then extracts its numbers.');
  form.setConfirmationMessage(
    'Thank you. The paper is now in the Coherence Vault intake queue. If you left an email, a curator may contact ' +
    'you about raw data.');
  form.setCollectEmail(false);
  form.setAllowResponseEdits(false);

  form.addTextItem().setTitle(Q.id).setRequired(true)
    .setHelpText('For example 10.1103/PhysRevX.13.041005, 2301.07848 or https://arxiv.org/abs/2301.07848')
    .setValidation(FormApp.createTextValidation()
      .setHelpText('Please enter a DOI, an arXiv ID or a link that contains one.')
      .requireTextMatchesPattern(ID_PATTERN).build());
  form.addParagraphTextItem().setTitle(Q.data)
    .setHelpText('For example T1 of 20 transmons in a table, Qi vs photon number, loss tangents, T1 vs time.');
  form.addTextItem().setTitle(Q.dataset)
    .setHelpText('Zenodo, figshare, Dryad or a repository, if the authors shared data.');
  form.addMultipleChoiceItem().setTitle(Q.author)
    .setChoiceValues(['No', 'Yes', 'Yes, and I can share the raw data']);
  form.addParagraphTextItem().setTitle(Q.notes);

  form.addPageBreakItem().setTitle('About you (optional)')
    .setHelpText('Your email is only used to follow up and is never published.');
  form.addTextItem().setTitle(Q.name);
  form.addTextItem().setTitle(Q.affiliation);
  form.addTextItem().setTitle(Q.email)
    .setValidation(FormApp.createTextValidation().requireTextIsEmail().build());
  form.addCheckboxItem().setTitle(Q.credit).setChoiceValues([CREDIT_YES]);

  const ss = SpreadsheetApp.create('Coherence Vault paper suggestions (responses)');
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  ss.insertSheet('issues').appendRow(['timestamp', 'response_id', 'identifier', 'issue_url', 'result']);

  ScriptApp.newTrigger('onSubmit').forForm(form).onFormSubmit().create();
  PropertiesService.getScriptProperties().setProperties({FORM_ID: form.getId(), SHEET_ID: ss.getId()});
  Logger.log('Form link to share: ' + form.getPublishedUrl());
  Logger.log('Edit form: ' + form.getEditUrl());
  Logger.log('Responses: ' + ss.getUrl());
}

function onSubmit(e) {
  const answers = {};
  e.response.getItemResponses().forEach(function (r) {
    const v = r.getResponse();
    answers[r.getItem().getTitle()] = Array.isArray(v) ? v.join(', ') : String(v || '');
  });
  const ident = clean(answers[Q.id]);
  const log = SpreadsheetApp.openById(prop('SHEET_ID')).getSheetByName('issues');

  if (!underDailyLimit()) {
    log.appendRow([new Date(), e.response.getId(), ident, '', 'held: daily limit reached']);
    return;
  }
  const credit = (answers[Q.credit] || '').indexOf(CREDIT_YES) >= 0 && answers[Q.name];
  const by = credit
    ? clean(answers[Q.name]) + (answers[Q.affiliation] ? ' (' + clean(answers[Q.affiliation]) + ')' : '')
    : 'Google Form (anonymous)';

  const fields = [
    [Q.id, ident],
    [Q.data, clean(answers[Q.data])],
    [Q.dataset, clean(answers[Q.dataset])],
    [Q.author, clean(answers[Q.author]) || 'No'],
    [Q.notes, clean(answers[Q.notes])],
    ['Suggested by', by],
    ['Form response', e.response.getId()],
  ];
  const body = fields.map(function (f) {
    return '### ' + f[0] + '\n\n' + (f[1] || '_No response_');
  }).join('\n\n') + '\n';

  const res = UrlFetchApp.fetch('https://api.github.com/repos/' + REPO + '/issues', {
    method: 'post',
    contentType: 'application/json',
    headers: {Authorization: 'Bearer ' + prop('GITHUB_TOKEN'), Accept: 'application/vnd.github+json'},
    payload: JSON.stringify({title: ('Suggest (form): ' + ident).slice(0, 120), body: body,
                             labels: ['paper-suggestion', 'via-form']}),
    muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  const url = code === 201 ? JSON.parse(res.getContentText()).html_url : '';
  log.appendRow([new Date(), e.response.getId(), ident, url, code === 201 ? 'issue opened' : 'HTTP ' + code]);
}

/** Retry rows of the response sheet whose issue was not opened (daily limit or GitHub error). */
function retryHeld() {
  const form = FormApp.openById(prop('FORM_ID'));
  const log = SpreadsheetApp.openById(prop('SHEET_ID')).getSheetByName('issues');
  const done = {};
  log.getDataRange().getValues().forEach(function (row) { if (row[3]) done[row[1]] = true; });
  form.getResponses().forEach(function (r) {
    if (!done[r.getId()]) onSubmit({response: r});
  });
}

// Form text is untrusted. Remove characters that would add a heading (and so a fake field) or notify
// a GitHub user, and cap the length.
function clean(s) {
  return String(s || '')
    .replace(/^\s*#+/gm, '')
    .replace(/@/g, '@​')
    .slice(0, 2000)
    .trim();
}

function underDailyLimit() {
  const props = PropertiesService.getScriptProperties();
  const key = 'COUNT_' + Utilities.formatDate(new Date(), 'UTC', 'yyyy-MM-dd');
  const n = Number(props.getProperty(key) || 0);
  if (n >= MAX_ISSUES_PER_DAY) return false;
  props.setProperty(key, String(n + 1));
  return true;
}

function prop(name) {
  const v = PropertiesService.getScriptProperties().getProperty(name);
  if (!v) throw new Error('Script property ' + name + ' is not set, see docs/GOOGLE_FORM_INTAKE.md');
  return v;
}
