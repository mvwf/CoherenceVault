# MARQUIS Q-Vault

> ### [Open the Q-Vault website →](https://mvwf.github.io/MARQUIS_Q_VAULT/)
>
> **https://mvwf.github.io/MARQUIS_Q_VAULT/**
>
> [Explore and plot](https://mvwf.github.io/MARQUIS_Q_VAULT/#/explore) · [Figures](https://mvwf.github.io/MARQUIS_Q_VAULT/#/figures) · [Simulate](https://mvwf.github.io/MARQUIS_Q_VAULT/#/simulate) · [SQL](https://mvwf.github.io/MARQUIS_Q_VAULT/#/sql) · [Suggest a paper](https://mvwf.github.io/MARQUIS_Q_VAULT/#/suggest) · [Add data](https://mvwf.github.io/MARQUIS_Q_VAULT/#/edit) · [To-do](https://mvwf.github.io/MARQUIS_Q_VAULT/#/tasks) · [Download](https://mvwf.github.io/MARQUIS_Q_VAULT/#/download) · [Help](https://mvwf.github.io/MARQUIS_Q_VAULT/#/help)
>
> No install and no login. The website shows the data on `main`, rebuilt after every merge.

Q-Vault is an open, curated collection of coherence data for superconducting qubits and resonators. It gathers T1, T2, quality factors and loss tangents from the literature, and records for each number how the device was made and how the number was measured. That context is what lets results from different labs, materials and years be compared fairly.

**Every number in Q-Vault points back to the exact page, table or figure it came from, so anyone can check it.**

Q-Vault is part of the NSF MARQUIS Quantum Leap Challenge Institute (RC2c, hosted at Dartmouth). This repository is the Year-1 version, built from published papers. Data from MARQUIS testbeds and groups will enter the same way later.

## What is in it today

| | |
|---|---|
| Papers | 49, from 2011 to 2026 |
| Devices | 56 device families (transmons, fluxonium, flux qubits, gatemons, CPW and stripline resonators, 3D cavities), split into 141 individual chips or cooldowns where the paper reports them separately |
| Numbers | 166 headline values (best, median or mean T1, T2, Q, loss tangent and others) |
| Data points | 335 per-device or per-condition points, for example Qi vs photon number or T1 over 48 repeated measurements |

None of these numbers has been checked by a person yet. Claude read them, and each one carries its source location, so a curator can verify them one by one (see [Can I trust a number?](#can-i-trust-a-number)).

## Look at the data without writing code

- **[The Q-Vault website](https://mvwf.github.io/MARQUIS_Q_VAULT/).** Everything the command line does, in a browser. Explore and plot the data, browse every table and curve replotted, make and fit synthetic T1, T2 and S21 traces from stored values, run SQL, suggest a paper, write or correct a record and send it for review, and see the to-do list. It is rebuilt from `main` after every merge. It wears the retro look of the [QuBlitz Arena](https://github.com/mvwf/qublitz) by default, and the ◐ switch in the top bar cycles through Arena, Synthwave, Phosphor and the classic light and dark themes. The same site also opens offline from a clone, as [`web/index.html`](web/) after `python scripts/build.py`. See [`web/README.md`](web/README.md).
- **Spreadsheets.** The folder [`data/build/`](data/build/) holds the whole database as CSV files, which GitHub shows as searchable tables. [`qvault_measurements.csv`](data/build/qvault_measurements.csv) has one row per number, together with its device and paper.
- **One paper at a time.** Each paper has a readable text record in [`data/sources/`](data/sources/). For example, [`place2020new.yaml`](data/sources/place2020new.yaml) holds the tantalum transmons of Place et al. (2021), listing every device, every number and where each one appears in the paper.
- **Point-and-click queries.** Lab members can run the database as a small website with ready-made questions, such as "best T1 by base metal" or "loss tangent by surface treatment". See [Run the query website](#run-the-query-website).

## How a paper becomes data

```mermaid
flowchart LR
    A["Someone suggests a paper<br/>(GitHub form, Google Form<br/>or the weekly arXiv digest)"] --> B["A bot looks it up and<br/>adds it to the intake queue"]
    B --> C["A curator reads the paper<br/>and records every number<br/>with its location"]
    C --> D["Automatic checks<br/>(units, vocabulary,<br/>T2 ≤ 2T1 and others)"]
    D --> E["A person reviews<br/>and merges the change"]
    E --> F["The database tables<br/>are rebuilt"]
```

Each step leaves a trace. The intake queue ([`bib/candidates.bib`](bib/)) lists papers waiting to be read. [`logs/vor_queue.csv`](logs/vor_queue.csv) lists what still needs doing for each paper, and [`logs/curation_log.csv`](logs/curation_log.csv) records who did what and when. Nothing reaches the database without a pull request that a person approves.

## Can I trust a number?

Each number carries four labels that answer this.

- **Tier** says how it was read. A means raw data from the authors, B the full text of the paper, C a value digitized from a figure, and D the abstract only.
- **Source version** says which version of the paper it came from. That is either the published journal version (`VoR`) or a specific arXiv version such as `arXiv:2003.00024v2`. Numbers sometimes change between versions, and Q-Vault keeps both.
- **Data location** says where in that version it appears, for example "Table I" or "Fig. 3(b)".
- **Human verified** says whether a person has checked it against the source. Today this is false everywhere.

Numbers are never overwritten. When a later version of a paper changes a value, the old value is marked superseded and the change is logged in [`logs/version_log.csv`](logs/version_log.csv).

**Use Tier D and unverified values as leads, not as inputs to quantitative fits.**

## How to help

[`CONTRIBUTING.md`](CONTRIBUTING.md) describes four ways to contribute, from one minute to an afternoon. The quickest is to [suggest a paper](https://github.com/mvwf/MARQUIS_Q_VAULT/issues/new?template=suggest-paper.yml). Every Monday a bot also posts a digest of new arXiv papers that might contain coherence data, and each one can be suggested with one click.

## Where things are

| Folder | What it holds |
|---|---|
| [`data/`](data/) | The database. One record per paper, plus the generated tables. |
| [`bib/`](bib/) | The bibliography of curated papers and the queue of suggested ones. |
| [`logs/`](logs/) | The to-do list, the curation history and the record of changed values. |
| [`schema/`](schema/) | The rules for what a record may contain, and the allowed words (for example base metals and statistic types). |
| [`scripts/`](scripts/) | The programs that check, build and grow the database. |
| [`docs/`](docs/) | The design, the schema extensions and setup guides. |
| [`web/`](web/) | The Q-Vault website, which does everything the scripts do in a browser. |
| [`labs/`](labs/) | Student notebooks that pull data from Q-Vault and teach fitting of T1 and resonator Q. |
| [`ui/`](ui/) | Settings and saved questions for the query website. |
| [`.github/`](.github/) | The suggestion forms and the bots that run on GitHub. |
| [`CLAUDE.md`](CLAUDE.md) | The curation rules, followed by people and by Claude Code alike. |

## For developers

### Run the checks and rebuild

```bash
pip install -r requirements.txt
python scripts/validate.py     # schema, vocabulary, bibliography and physics checks
python scripts/build.py        # writes data/build/*.csv and the SQLite database
python scripts/vor_queue.py    # writes logs/vor_queue.csv, the to-do list
python scripts/sync_bib.py     # needs internet: checks citations against doi.org and arXiv
```

Work on a branch, run the three offline checks, commit the regenerated `data/build/*.csv` and open a pull request. The rules are in [`CLAUDE.md`](CLAUDE.md).

### Run the query website

```bash
pip install -r requirements-ui.txt
python scripts/build.py
scripts/serve.sh               # then open http://127.0.0.1:8001
```

The saved questions are defined in [`ui/metadata.yml`](ui/metadata.yml). The same database answers plain SQL, for example:

```sql
SELECT citekey, base_metal, substrate, value, unit, statistic
FROM measurements_flat
WHERE quantity = 'T1' AND type = 'transmon' AND status = 'current'
ORDER BY value_si DESC;
```

### Add papers from a Zotero library

```bash
export QVAULT_ZOTERO_BIB=/path/to/zotero_export.bib
python scripts/import_zotero.py triage      # then mark include = y / n in logs/zotero_candidates.csv
python scripts/import_zotero.py import
python scripts/sync_bib.py --bib bib/candidates.bib
```

More detail is in [`CLAUDE.md`](CLAUDE.md) under "Intake from Zotero".
