# MARQUIS Q-Vault

Q-Vault is the open, curated database of superconducting-circuit coherence data for the NSF MARQUIS
Quantum Leap Challenge Institute (RC2c, hosted at Dartmouth). It links how a device was made to how it
performed and how that performance was measured, so that T1, T2 and loss numbers from different labs,
materials and years can be compared fairly.

This repository is the Year-1 scaffold built from the published literature. MARQUIS testbed and group
data will enter through the same schema later. See `docs/QVAULT_DESIGN.md` for the full design and
`HANDOFF.md` for the current state.

## Layout

```
bib/qvault.bib            one BibTeX entry per source, with qv_* provenance fields
bib/candidates.bib        intake queue: accepted papers not yet curated (provisional keys)
data/sources/<key>.yaml   one record per source: devices and measurements, each with a data location
data/series/<key>/        large series as CSV, referenced from the record by points_file
data/build/               generated flat views (CSV committed, SQLite gitignored), never hand-edited
schema/                   schema.md (record format) and vocab.yaml (controlled vocabulary)
scripts/                  validate.py, build.py, sync_bib.py, vor_queue.py, import_zotero.py
logs/                     curation_log.csv, version_log.csv, vor_queue.csv (to-do list),
                          zotero_candidates.csv (Zotero triage with include marks)
docs/                     design document
.claude/skills/curate/    /curate procedure for Claude Code
CLAUDE.md                 rules for Claude Code and human curators
```

## Quick start

```bash
pip install -r requirements.txt
python scripts/validate.py     # schema, vocabulary, bibliography and physics checks
python scripts/build.py        # writes data/build/*.csv (measurements, sources, series) and qvault.sqlite
python scripts/vor_queue.py    # writes logs/vor_queue.csv, the curation to-do list
python scripts/sync_bib.py     # needs internet: verify citations against doi.org and the arXiv API
```

Adding papers from a Zotero library (see `CLAUDE.md`, "Intake from Zotero"):

```bash
export QVAULT_ZOTERO_BIB=/path/to/zotero_export.bib
python scripts/import_zotero.py triage      # then mark include = y / n in logs/zotero_candidates.csv
python scripts/import_zotero.py import
python scripts/sync_bib.py --bib bib/candidates.bib
```

Example query on the SQLite view:

```sql
SELECT m.citekey, d.base_metal, d.substrate, m.value, m.unit, m.statistic
FROM measurements m JOIN devices d ON m.citekey = d.citekey AND m.device_id = d.device_id
WHERE m.quantity = 'T1' AND d.type = 'transmon' AND m.status = 'current'
ORDER BY m.value_si DESC;
```

## Browse, suggest, contribute

`scripts/serve.sh` serves the database with Datasette at http://127.0.0.1:8001 (install
`requirements-ui.txt` first). To suggest a paper, open the
[suggestion form](https://github.com/mvwf/MARQUIS_Q_VAULT/issues/new?template=suggest-paper.yml). A
weekly arXiv watch posts new candidates as an issue. See `CONTRIBUTING.md`.

## Provenance in one paragraph

Each number records the exact version it was read from (`VoR` or `arXiv:XXXX.XXXXXvN`), where in that
source it appears, a statistic type (best, median, mean, time average and others), and a tier (A raw
data, B full text, C digitized figure, D abstract only). Numbers are never overwritten. When a later
version differs, the old value is marked superseded and the change is logged. **Treat Tier D and
`human_verified: false` values as leads, not as data for quantitative fits.**

## Contributing

Work on a branch, run the three checks above, and open a pull request. A person reviews each pull
request against the source before it is merged. See `CLAUDE.md`.
