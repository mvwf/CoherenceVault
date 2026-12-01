# Contributing to Coherence Vault

Coherence Vault grows when people point it at papers, correct its numbers, and add data. There are four ways to
help, from a one-minute suggestion to a full record. **Every number still passes a person's review in a
pull request before it is merged, whoever added it.**

## 1. Suggest a paper (one minute, no setup)

Open [Suggest a paper](https://github.com/mvwf/CoherenceVault/issues/new?template=suggest-paper.yml)
and paste a DOI, an arXiv ID or a link. A bot looks the paper up on doi.org and arXiv, checks it is not
already in Coherence Vault, and adds it to the **intake batch**, one pull request that collects every pending
suggestion. It replies on the issue with what it did. If the paper is already present, it says under which
citekey.

Without access to the GitHub repository, use the Coherence Vault Google Form instead. It opens the same kind of
issue for you, so the paper takes the same path. Setup notes are in `docs/GOOGLE_FORM_INTAKE.md`.

Every Monday a second bot posts an **arXiv watch** issue listing new quant-ph and cond-mat.supr-con
submissions about superconducting circuits. Each listed paper has a **suggest** link that opens the
same form with the arXiv ID filled in. Papers whose abstract names a superconducting-circuit device and
measured coherence, loss or materials work come first under **Likely in scope**, each with the evidence found.
Every other superconducting-circuit paper is in a folded **Probably not** list with its reason, so nothing is
dropped. Therefore triaging the week's papers is a matter of clicking.

### Accepting suggestions (curators)

All pending suggestions wait in one open pull request titled "Intake batch". Its description is a table
with each paper's title, year, relevance score, who suggested it and its issue, plus a flag when the paper
may duplicate one already in Coherence Vault or looks out of scope.

- **To accept the batch,** merge the pull request. The papers join `bib/candidates.bib`, their issues
  close, and each paper appears in `logs/vor_queue.csv` as a `new_source` task waiting for `/curate`.
- **To drop one paper,** add the label `reject` to its issue. The bot removes the paper from the batch and
  closes the issue. Closing the issue without the label also drops the paper, without a reply.
- **To change a suggestion,** edit the identifier in the issue. The bot looks the paper up again.

The bot rebuilds the batch from `main` on every suggestion and once a day, so it never conflicts with
`main` and never needs fixing by hand. It never merges. The next suggestion after a merge starts a new
batch.

The bot limits how much it looks up, so that a flood of links cannot stall the queue. One run looks up at most
25 suggestions, and one person's suggestions at most 5 times in 24 hours. A suggestion over the daily allowance
gets the label `rate-limited` and a reply, and it is looked up automatically once the allowance frees up. Therefore
nothing is lost. **Curators adding many papers at once use `scripts/suggest.py` or the Zotero import, which have no
such limit.**

From the command line, a single suggestion is added with

```bash
python scripts/suggest.py 10.1103/PhysRevX.13.041005 --by "Your Name" --note "per-device Qi table"
```

## 2. Report a wrong number

Open [Report a data problem](https://github.com/mvwf/CoherenceVault/issues/new?template=report-data-problem.yml)
with the citekey, the value, and where in the paper the correct value is. A curator checks it and, if
the paper supports it, marks the old value `superseded` and adds the corrected one. Values are never
overwritten, so the history stays visible.

## 3. Add the numbers for a paper

**On the [website](https://mvwf.github.io/CoherenceVault/)** (no setup). Open [**Add data**](https://mvwf.github.io/CoherenceVault/#/edit), start from a paper in the intake queue or from an
existing record, and press **Check**, which runs the repository's own `validate.py` in your browser.
Then press **Send for review**. A bot applies the record on a branch, rebuilds the tables, and opens a
pull request, or replies with what to fix. Editing the submission issue updates the pull request.

**On the command line**, as follows.

Work on a branch and follow `CLAUDE.md`. With Claude Code, `/curate <citekey|doi|arXiv>` walks through
one paper. By hand, copy an existing record in `data/sources/` and keep to `schema/schema.md`. Every
value needs a `data_location` (table, figure, section) and the exact version it was read from. Tables
of per-device values go in `series` with the devices listed under `sub_devices`, and anything read off
a figure is marked `method: digitized` with the script or tool that read it. Then run

```bash
python scripts/validate.py && python scripts/build.py && python scripts/vor_queue.py
```

and open a pull request that lists each number with its location, so the reviewer can check it
against the paper quickly.

## 4. Query the data

The [website](https://mvwf.github.io/CoherenceVault/)'s [**Explore**](https://mvwf.github.io/CoherenceVault/#/explore) and [**SQL**](https://mvwf.github.io/CoherenceVault/#/sql) pages need no setup and run the same saved queries as Datasette.
The flat files in `data/build/` (CSV) open in any spreadsheet. For a browsable view with filters,
saved queries, SQL and a JSON API, run Datasette locally.

```bash
pip install -r requirements-ui.txt
scripts/serve.sh            # then open http://127.0.0.1:8001
```

The saved queries include the longest T1 per base metal, headline T1 by year, Qi against photon
number, per-device T1 split by a process flag, and QTLS,0 by surface treatment. Every row carries its
tier and `human_verified` flag. **Treat Tier C and D values, and anything not yet human-verified, as
leads rather than data for fits.**
