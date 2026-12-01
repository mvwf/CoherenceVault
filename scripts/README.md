# scripts

These are the programs that check, build and grow the database. Most people never need to run them, because GitHub runs the checks on every pull request and the bots run the intake.

**For everyday curation, three scripts matter: `validate.py`, `build.py` and `vor_queue.py`. Run them in that order before every pull request.**

## Check and build

| Script | What it does |
|---|---|
| [`validate.py`](validate.py) | Checks every record: required fields, allowed words, units, matching bibliography entries, and physics sanity such as T2 ≤ 2T1 |
| [`audit.py`](audit.py) | Consistency leads beyond the schema: Q against 2πfT1 per sub-device, low- against high-power Qi and the TLS fit values, a TLS-model refit of every Qi vs photon number sweep, stated medians against their tables, implausible values. `build.py` runs it and writes `data/build/cvault_audit.csv`. Reviewed findings go in `logs/audit_reviewed.csv` |
| [`scqubits_reference.py`](scqubits_reference.py) | Reference spectra from [scqubits](https://scqubits.readthedocs.io) for the website's qubit levels solver (`web/tests/levels_reference.json`). Needs `pip install scqubits`. Run it when `web/levels-engine.js` changes |
| [`build.py`](build.py) | Flattens all records into the tables in `data/build/` and the SQLite database |
| [`vor_queue.py`](vor_queue.py) | Writes the to-do list `logs/vor_queue.csv` |
| [`qvlib.py`](qvlib.py) | Shared code for the scripts above (reading records, unit conversion) |

## Grow the bibliography

| Script | What it does |
|---|---|
| [`suggest.py`](suggest.py) | Adds one paper to the intake queue from a DOI, arXiv ID or link, after checking that it is not already there |
| [`intake_batch.py`](intake_batch.py) | Collects every open suggestion issue into one "Intake batch" pull request, rebuilt from `main` on each run. The suggestion bot runs it |
| [`watch_arxiv.py`](watch_arxiv.py) | Lists last week's arXiv papers that may hold coherence data, split into likely in scope and probably not. The weekly bot posts the list as an issue. Tested by `test_watch_arxiv.py` on labelled digests in `fixtures/` |
| [`sync_bib.py`](sync_bib.py) | Checks citations against doi.org and arXiv, and flags preprints that were published or revised |
| [`import_zotero.py`](import_zotero.py) | Scores a Zotero export for relevance and imports the papers a person marked |
| [`google_form/`](google_form/) | The Google Apps Script behind the suggestion Google Form (setup in `docs/GOOGLE_FORM_INTAKE.md`) |

## Digitize figures and browse

| Script | What it does |
|---|---|
| [`digitize/`](digitize/) | One script per digitized figure, so that each set of points can be reproduced from the PDF |
| [`serve.sh`](serve.sh) | Starts the Datasette query site at http://127.0.0.1:8001 |
| [`export_web.py`](export_web.py) | Writes `web/data/bundle.js`, the data of the Coherence Vault website. `build.py` and `vor_queue.py` call it |
| [`submit_record.py`](submit_record.py) | Applies a record written on the website (or by hand) and moves its bibliography entry. The record bot runs it on every "Submit a record" issue |

Every script prints its options with `--help`.
