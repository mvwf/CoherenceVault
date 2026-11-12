# Suggesting papers through a Google Form

The Google Form lets anyone suggest a paper without a GitHub account, while the repository stays private. Each submission becomes a GitHub issue in the same layout as the issue form. As a result, the existing `suggest-paper` workflow handles it with no second pipeline. It looks the paper up, adds it to the intake batch pull request and replies on the issue.

**A form submission takes the same path as a GitHub suggestion, so there is one intake pipeline to maintain.**

## Flow

```
Google Form ──submit──▶ Apps Script trigger (onSubmit)
                          │  writes the email only to the response sheet
                          ▼
                 GitHub REST API: create issue (labels paper-suggestion, via-form)
                          ▼
         .github/workflows/suggest-paper.yml (unchanged trigger)
                          ▼
   scripts/intake_batch.py ─▶ intake batch PR (branch intake/queue) adding the paper to bib/candidates.bib
```

The form pushes each submission as it arrives, so nothing has to poll. A scheduled job that read the response sheet would also work. However, it would need Google credentials stored in GitHub and a record of which rows were already handled. The push design instead needs one GitHub token, stored in Google.

## Form contents

The first five questions mirror `.github/ISSUE_TEMPLATE/suggest-paper.yml`, because `scripts/suggest.py` reads the issue body by these headings.

| Question | Type | Required | Goes to GitHub |
|---|---|---|---|
| DOI, arXiv ID or link | short text, checked against a DOI or arXiv pattern | yes | yes |
| What data does it report? | paragraph | no | yes, as the suggestion note |
| Raw data or dataset link | short text | no | yes |
| Are you an author? | No / Yes / Yes, and I can share the raw data | no | yes |
| Anything else? | paragraph | no | yes |
| *About you (optional), on a second page* | | | |
| Your name | short text | no | only if Credit is ticked |
| Affiliation | short text | no | only if Credit is ticked |
| Email | short text, must be an email | no | **never** |
| Credit | checkbox "List my name and affiliation as the person who suggested this paper" | no | controls the two rows above |

The issue gets two extra headings. "Suggested by" holds the name and affiliation, or "Google Form (anonymous)", and `suggest.py` stores it as `qv_suggested_by`. "Form response" holds the response ID, which links the issue back to the row in the sheet.

## Safeguards

Form text is untrusted, so `clean()` in `scripts/google_form/Code.gs` changes it before it reaches GitHub:

- It removes leading `#` characters, so a submitter cannot add a fake heading such as a second "Suggested by".
- It breaks every `@`, so nobody can notify GitHub users.
- It caps each answer at 2000 characters.

On the GitHub side the workflow already passes the issue body to Python only through an environment variable.

**Emails stay in the response sheet in the curator's Google Drive and are never written to GitHub.** That matters because the repository will become public later.

A brake of 25 issues per day limits spam. Submissions past that limit wait in the sheet with the result "held", and `retryHeld()` sends them on later. The same function also resends any submission that failed because of a GitHub error.

## Setup (about ten minutes, once)

1. **Token.** On GitHub go to Settings → Developer settings → Fine-grained tokens and generate a new token.
   - Repository access: only `mvwf/MARQUIS_Q_VAULT`.
   - Permissions: Issues "Read and write". Nothing else.
   - Expiry: at most one year. Put the renewal date in the lab calendar, because once the token expires the form stops opening issues. Submissions are not lost, since they stay in the sheet with an HTTP 401 result.
2. **Script.** At script.google.com create a new project named "Coherence Vault form intake" and paste in `scripts/google_form/Code.gs`.
3. **Secret.** In Project Settings → Script properties, add `GITHUB_TOKEN` with the token as its value.
4. **Build.** Run `setup()` and accept the permission prompts (Forms, Sheets, external requests). The log prints three links: the form to share, the form editor and the response sheet.
5. **Labels.** The `paper-suggestion` and `via-form` labels must exist. The first manual run of `watch-arxiv` creates `paper-suggestion`. Create `via-form` once with `gh label create via-form -R mvwf/MARQUIS_Q_VAULT`.
6. **Test.** Submit the form once with a known DOI. Check the issue, the intake batch pull request and the `issues` tab of the sheet.

The form is owned by whoever runs `setup()`. Therefore run it from an account that will outlive any one student, such as the PI's account or a lab account.

## What the submitter sees

The submitter sees a thank-you message, but cannot see the private issue or the pull request. If they left an email, the curator can write to them, for example to ask for raw data. Once the repository is public, the confirmation message can link to the issues list instead.

## Open choices

- **Duplicates.** A paper that is already in Coherence Vault still opens an issue, and the workflow replies "already present". These issues could be closed automatically. For now a curator closes them, which is also a cheap way to see what people are reading.
- **Google sign-in.** Requiring sign-in would stop anonymous spam but turns away people without a Google account. It is off, and the daily brake should be enough at first.
