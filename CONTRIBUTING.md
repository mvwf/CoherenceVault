# Contributing to Q-Vault

Q-Vault grows when people point it at papers, correct its numbers, and add data. There are four ways to
help, from a one-minute suggestion to a full record. **Every number still passes a person's review in a
pull request before it is merged, whoever added it.**

## 1. Suggest a paper (one minute, no setup)

Open [Suggest a paper](https://github.com/mvwf/MARQUIS_Q_VAULT/issues/new?template=suggest-paper.yml)
and paste a DOI, an arXiv ID or a link. A bot looks the paper up on doi.org and arXiv, checks it is not
already in Q-Vault, and opens a pull request that adds it to the intake queue (`bib/candidates.bib`).
It replies on the issue with what it did. If the paper is already present, it says under which citekey.

Without access to the GitHub repository, use the Q-Vault Google Form instead. It opens the same kind of
issue for you, so the paper takes the same path. Setup notes are in `docs/GOOGLE_FORM_INTAKE.md`.

Every Monday a second bot posts an **arXiv watch** issue listing new quant-ph and cond-mat.supr-con
submissions about superconducting circuits. Each listed paper has a **suggest** link that opens the
same form with the arXiv ID filled in. Therefore triaging the week's papers is a matter of clicking.

From the command line the same step is

```bash
python scripts/suggest.py 10.1103/PhysRevX.13.041005 --by "Your Name" --note "per-device Qi table"
```

## 2. Report a wrong number

Open [Report a data problem](https://github.com/mvwf/MARQUIS_Q_VAULT/issues/new?template=report-data-problem.yml)
with the citekey, the value, and where in the paper the correct value is. A curator checks it and, if
the paper supports it, marks the old value `superseded` and adds the corrected one. Values are never
overwritten, so the history stays visible.

## 3. Add the numbers for a paper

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
