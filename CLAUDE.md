# CLAUDE.md, instructions for Claude Code working in Q-Vault

Q-Vault is the open, curated database of superconducting-circuit coherence data for the NSF MARQUIS
institute (RC2c, led by Mattias Fitzpatrick, Dartmouth). It links how a device was made to how it
performed and how that performance was measured. Read `HANDOFF.md` first for the current state,
then `docs/QVAULT_DESIGN.md` for the full design. The schema is in `schema/schema.md` and
`schema/vocab.yaml`.

## Non-negotiable rules

1. **Never invent or estimate a number.** Every value must be read from a source you actually opened,
   and its `data_location` must say where (for example "Table I", "Fig. 2b", "Supplement Table S3",
   "Abstract"). If you computed a value (for example Q from f and T1), do not store it as a
   measurement. `scripts/build.py` derives what can be derived.
2. **Record the exact version you read.** `curation.source_version` (or a per-measurement
   `source_version`) is `VoR` for the published version of record, or `arXiv:XXXX.XXXXXvN`. Never write
   "arXiv" without the version if the version is known.
3. **Never overwrite a number.** If a newer version reports a different value, mark the old
   measurement `status: superseded`, add the new one with its own `source_version`, and append a row
   to `logs/version_log.csv`.
4. **Never rename a citekey.** Keys are permanent IDs (see "Citekeys" below).
5. **Tiers are honest.** A = raw data refit, B = full text, C = digitized figure, D = abstract only.
   If you only saw the abstract, the tier is D even if the numbers look complete.
6. **`human_verified: true` is set only by a person**, never by Claude.
7. **Open sources only.** Read the arXiv version, or the published version only when it is openly licensed
   (Creative Commons, for example Nature Communications, npj, PRX, PRX Quantum). Never use a paywalled
   published version, a copy of one found elsewhere, or anything behind institutional access. Set
   `qv_vor_checked = {yes}` only when an openly licensed published version was read and every number in the
   record was confirmed against it. Write notes and details in your own words, never quoting the paper.
7. **Prefer the published version.** When a DOI exists, read the published version (publisher page,
   PMC, or the authors' accepted manuscript) and set `qv_vor_checked = {yes}` in the `.bib` entry once
   every number in the record has been confirmed against it. The lab paper library holds the PDFs
   (`python scripts/library.py path <citekey>`). **Never commit a PDF, never publish one on the website,
   and never download through institutional access from a script.** See `docs/PAPER_LIBRARY.md`.

## Citekeys

Lowercase family name of the first author, then the year of the **earliest public version** (arXiv or
journal), then the first significant word of the title, for example `place2020new` or
`bland2025transmons`. The year comes from the earliest version so that the key does not change when a
preprint is published. Add a suffix letter (`a`, `b`) only if a key collides.

## The bibliography (`bib/qvault.bib`)

* One entry per source record, same key as `data/sources/<citekey>.yaml`.
* Standard fields describe the published version when one exists. `eprint` + `archivePrefix` always
  carry the arXiv ID when there is one.
* `qv_*` fields are provenance and must be kept on every edit.

| Field | Meaning |
| --- | --- |
| `qv_status` | `published`, `preprint`, or `preprint_with_publication_hint` |
| `qv_bib_status` | `crossref_verified_<date>` once `scripts/sync_bib.py` has confirmed it. Seed values are `from_proposal_reference_list`, `partial_needs_crossref`, `preprint_metadata_only` |
| `qv_extracted_from` | Exact version the numbers came from |
| `qv_extracted_read` | What was read (full text, HTML, abstract) |
| `qv_vor_checked` | `yes` once the numbers were confirmed against the published version |
| `qv_tier` | Must equal `curation.tier` in the YAML |
| `qv_arxiv_latest`, `qv_journal_ref` | Filled by `sync_bib.py` from the arXiv API |
| `qv_publication_hint` | Unverified lead on where a preprint was published. Remove once confirmed |
| `qv_proposal_ref` | Reference number in the MARQUIS project description, if cited there |

* Datasets (Zenodo, figshare, Dryad) that hold a paper's raw data get their **own** `@dataset` entry
  and record, and the paper's record notes the dataset citekey.
* Bibliographic metadata comes from doi.org/Crossref via `scripts/sync_bib.py`, not from memory.

## Intake from Zotero (`bib/candidates.bib`)

New papers enter through a queue, not straight into `bib/qvault.bib`. Zotero supplies identifiers and
local PDFs. It is never the source of bibliographic fields.

```bash
export QVAULT_ZOTERO_BIB=/path/to/zotero_export.bib
python scripts/import_zotero.py triage     # writes logs/zotero_candidates.csv, keeps earlier marks
# a person marks include = y / n (or `new` for a possible_match that is a distinct work)
python scripts/import_zotero.py import     # adds skeleton entries to bib/candidates.bib
python scripts/sync_bib.py --bib bib/candidates.bib
python scripts/import_zotero.py pdf <citekey>   # local PDFs (main text and supplements) for /curate
```

* Candidate keys are **provisional**. They become permanent only when `/curate` moves the entry into
  `bib/qvault.bib`. Before that, confirm the earliest public version and rename the key if
  `validate.py` warns that its year is later than the arXiv version.
* `qv_arxiv_candidate` is a likely retitled arXiv version found by title search. Confirm it is the same
  work, then move it to `eprint` (and `archivePrefix = {arXiv}`) and delete the candidate field.
* `possible_match` in the triage file usually means the preprint of a work already in Q-Vault under
  another title. In that case add the DOI to the existing entry rather than importing a second one.
* The Zotero export itself is never committed. It holds the whole library with abstracts and local paths.

## Workflow for every change

1. Work on a branch, never directly on `main`: `git switch -c curate/<citekey>` (or `curate/batch-<date>`).
2. Add or edit `data/sources/<citekey>.yaml` and the matching `.bib` entry (moving it out of
   `bib/candidates.bib` if it came from there). The `/curate` skill in
   `.claude/skills/curate/SKILL.md` walks through one paper.
3. Append one row per source to `logs/curation_log.csv`, and to `logs/version_log.csv` for any changed value.
4. Run, in order:
   ```bash
   python scripts/validate.py      # must exit 0
   python scripts/build.py         # regenerates data/build/*.csv
   python scripts/vor_queue.py     # refreshes the to-do list
   ```
5. Commit with `curate(<citekey>): <what changed>` and open a pull request. A person reviews the pull
   request against the source before merging. That review is the "curator verifies" step of the
   design. CI (`.github/workflows/validate.yml`) runs the same checks.

## Tables, figures and conditions

How each device was designed and made goes in its `qubit` and `fabrication` blocks, each with a `data_location`. Junctions measured on their own are `josephson_junction` devices. Headline values go in `measurements`. Every per-device table and every curve goes in `series`, inline
or as CSV in `data/series/<citekey>/`, and data-bearing figures that are not digitized yet go in
`pending_figures`, which `vor_queue.py` turns into `digitize` tasks. Stated conditions go in typed
`conditions`, not in `notes`. What tells the sub-devices of a table apart (process flags, geometry,
thermal cycle, surface treatment) goes in `sub_devices` attributes, not in free text. The format is in `schema/schema.md` and the procedure in the `/curate`
skill. **A digitized point is never a measurement, and a value computed from a series is never stored.**

## Physics sanity checks

`validate.py` enforces T2 <= 2 T1 for peak values on the same device, and warns when Q differs from
2 pi f T1 by more than 25%. It applies the same T2 check label by label to per_device series, and warns
when a stated median or mean differs from its per_device series by more than 5%. If a source genuinely violates a check (for example T1 and T2 measured on
different cooldowns), do not delete the value. Explain it in `notes` and raise it in the pull request.

## Units and vocabulary

Store values in the unit the source used (`ns`, `us`, `ms`, `s`, `1/us`, `1`, `percent`). `build.py`
converts times to seconds and rates to 1/s. A rate the source reports stays a rate. Use only terms in `schema/vocab.yaml`. If a new term is needed, add it in the same
pull request and say why. Use `T2` only when the source does not state the protocol.

## Writing style for prose (docs, READMEs, pull request descriptions)

Mattias's house style: no em dashes, no semicolons, few colons. Open each paragraph with its point,
link sentences with explicit connectives (Therefore, However, Because, As a result), and close key
paragraphs with a bolded one-sentence takeaway. Cite real sources with links.

## Network notes

`sync_bib.py` needs outbound HTTPS to `export.arxiv.org` and `doi.org` (which redirects to
`api.crossref.org` or `data.datacite.org`). Set `QVAULT_MAILTO` to a Dartmouth address. Respect
arXiv's rate limit (the script sleeps 3 s between calls).
