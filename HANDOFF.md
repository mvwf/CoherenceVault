# Handoff to Claude Code (lab server)

Prepared 2026-10-29 at the end of a claude.ai session with Mattias Fitzpatrick. This file says what
exists, what is trustworthy, what is not yet, and what to do first. Read it together with `CLAUDE.md`.

## Work in progress (updated 2026-11-07)

**Verification pass.** Done on 2026-11-07 (branch `data/verify-values`, procedure `docs/VERIFY_PASS.md`). All 51
records were re-read against their open copies and every stored number was compared with the page, table or figure
it cites (about 4,000 numbers). No stored number had a wrong value. One label was wrong in meaning:
urade2023microwave Qi_SP 0.69e6 was called a median, but the paper gives no statistic, so it is now `reported`. The
other fixes were locations, version suffixes and notes. Each finding, fixed or flagged, is in
`logs/verify_findings.csv`, and each record has a row in `logs/verify_pass.csv`. The `flagged` rows need a person:
chi vs two_chi in stehli2020coherent and bland2025transmons, the purkayastha2025transmon anharmonicity convention, the
stehli RA unit, which chip the urade 0.69e6 belongs to, the altoe input attenuators, wang2021transmon film thickness,
and table columns not yet stored (barends, paik, wang2021hexagonal, wang2021transmon EJ).

**Audit, circuit parameters and design files.** Added on 2026-11-05 (branch `data/integrity-params`).
`scripts/audit.py` runs with every build and writes `data/build/qvault_audit.csv`. It compares stored numbers with
each other and with the physics that links them (Q and 2 pi f T1, Qi against the TLS fit values and a refit of every
Qi versus photon number sweep, f01 against EJ and EC, chi against g, detuning and alpha, T1 against a stated Purcell
limit). A curator either fixes a record or explains the finding in `logs/audit_reviewed.csv`. The schema gained the
circuit parameter quantities (f01, anharmonicity, EJ, EC, EL, f_readout, kappa, kappa_ext, kappa_int, chi, two_chi,
g_qr, g_qq, zz, T1_purcell, T_eff, P_excited and more), a `resources` list for layout files, code and data links,
and the measurement keys `n` and `per_device_statistic`. `data/build/qvault_parameters.csv` shows every qubit's and
resonator's parameters and coherence side by side, and the website has a Parameters page.

The parameter pass (`docs/PARAMS_PASS.md`, log `logs/params_pass.csv`) read all 51 records. What is left:

* acharya2024quantum. The per-qubit parameters are heat maps (Supplementary Figs. S2, S3, S6, S7) or the Zenodo
  release linked as resource R1.
* wang2021transmon. Table 1 (EJ/h and frequencies per qubit) is rotated in the PDF and was not transcribed.
* stehli2020coherent. The audit's chi check is open. Table I chi01 is 5 to 14 times what its own g, detuning and
  alpha give, so someone should check the definition or the published version.
* Several papers state chi without saying whether it is half or the full g-e shift. Their notes say so, and
  the audit compares them when g, detuning and alpha are stored.

**Fabrication backfill.** Finished on 2026-11-04 (PR #32, branch `backfill/fabrication`). All 47 records
were read again for their methods: 44 are complete and 3 are partial because the paper describes no process
(carroll2021dynamics, gustavsson2016suppressing, ding2023high). These 3 stay on the `fabrication` task list.
The workers also added junction devices and values for hertzberg2020laser, kim2021enhanced, kreikebaum2019improving,
mamin2021merged, stehli2020coherent and verjauw2022path. Every row of `logs/fabrication_backfill.csv` with a
`flags` entry needs a person to look at it. The flags fall into four groups:

* Existing numbers that disagreed with the version the worker read. Resolved on 2026-11-04 (branch
  `fix/flagged-discrepancies`): each flag was checked against the paper, the old values were marked superseded
  and the replacements logged in `logs/version_log.csv` (read2022precision, altoe2020localization, nguyen2018high,
  nersisyan2019manufacturing, chang2013improved, bal2023systematic).
* Records still at Tier D although the full text has now been read, with more numbers to extract (barends2013coherent,
  klimov2018fluctuations, rigetti2012superconducting, gingras2025improving, wang2021hexagonal, olszewski2025low,
  tuokkola2024methods, lozano2022manufacturing, marcaud2025low, carroll2021dynamics).
* Metadata fixes. Missing institutions or ones marked "(verify)", `curation.source_version` without a vN, and
  device types to revisit (kim2021enhanced D1 is a flux qubit, kreikebaum2019improving D1 is single junctions).
* Proposed vocabulary. au_plated_cu, flip-chip packaging, hmds and uv_ozone steps, a generic optical lithography
  value, bulk-cavity terms (bulk material, BCP, electropolish, vacuum anneal, RRR), kOhm um2 for RA, and a field for
  cryogenic growth temperature.

To continue an unfinished backfill in future (for example after new records arrive), follow
`docs/FABRICATION_BACKFILL.md` with the records listed by `grep ',fabrication,' logs/vor_queue.csv`.

**Measurement setups and design sketches.** Added on 2026-11-04 (branch `feature/setup-and-design-diagrams`).
Records can now carry a `setups` list with the cryostat wiring part by part, and the website draws it (paper
pages and `#/setups`), together with a design sketch of every qubit and a junction-style sketch. Pilots:
joshi2026beta, place2020new and bal2023systematic. The remaining records are the `setup` task in
`logs/vor_queue.csv`. A backfill of them can follow `docs/FABRICATION_BACKFILL.md` with its own log.

**Paper library.** Added on 2026-11-04. Open copies of the papers curators read live in
`/mnt/jumbo/fitzlab/papers/qvault/<citekey>/`, outside git, with a committed manifest
(`logs/library_manifest.csv`) of each file's version, hash and license. Only open sources go in (CLAUDE.md rule
7): `scripts/library.py fetch-oa` stored the latest arXiv version of all 51 records and the 22 published versions
under a Creative Commons license. The other published versions are not openly licensed and are not used.

**Full curation pass.** Done on 2026-11-05 (branch `pass/full`, procedure `docs/FULL_PASS.md`, log
`logs/full_pass.csv`). All 51 records were read once more from open sources only: 22 from their openly licensed
published version, 26 from arXiv because the published version is not open, and 3 that have no published
version. Current values went from 207 to 475, tables from 32 to 160, setups from 5 to 48, and no record is
abstract-only any more. Every supersession is in `logs/version_log.csv`. Each record's `curation.source_version`
now names the version every current value was checked in, and older entries carry their own `source_version`.
What is left: 202 figures to digitize (`digitize` tasks), 17 records whose papers describe no wiring, the
reviewer flags in the `flags` column of `logs/full_pass.csv`, and human verification.

**Next after the backfill.** Run a literature search for Josephson junction papers (oxidation, aging,
variability, critical-current noise, junction TLS) into `bib/candidates.bib`, and curate them as
`josephson_junction` devices.

## What exists

* **49 literature sources** in `data/sources/*.yaml`, with 60 device entries and 147 measurements,
  covering transmons, fluxonium, flux qubits, a gatemon, CPW and stripline resonators, and 3D cavities
  from 2011 to 2025. 28 of them are references in the MARQUIS project description (`qv_proposal_ref`).
* **`bib/qvault.bib`** with one entry per source and the `qv_*` provenance fields described in `CLAUDE.md`.
* **Scripts** for validation, building flat CSV and SQLite views, syncing citations against doi.org and
  arXiv, and generating the curation to-do list.
* **`docs/QVAULT_DESIGN.md`**, the design (goals, entities, two data streams, incentives, querying,
  versioning, redundancy, roadmap).
* **`.claude/skills/curate/SKILL.md`**, the `/curate <doi|arXiv|citekey>` procedure.
* **CI** in `.github/workflows/validate.yml`.

`python scripts/validate.py` currently passes with 0 errors and 5 expected warnings (4 qualitative
sources and one entry without a DOI).

## How trustworthy the seed is

Every number was read by Claude from a fetched page (publisher full text, PMC, arXiv HTML or PDF, or
only the abstract) during the claude.ai session, and transcribed with its location. **No number has been
checked by a person yet** (`human_verified: false` everywhere).

| Tier | Sources | Meaning |
| --- | --- | --- |
| B | 29 | Read from full text |
| D | 20 | Abstract only, so re-extract from full text |

The bibliography was **not** checked against Crossref, because the cloud session could not reach
doi.org, Crossref, OpenAlex or the arXiv API. Entries that are also references in the proposal carry
that reference's full author list and journal data. The others carry only the fields seen on fetched
pages, plus a `qv_publication_hint` where a journal was suspected but not confirmed. **Running
`sync_bib.py` is the first job.**

### Specific items that need a person or a closer read

| Citekey | Issue |
| --- | --- |
| `burnett2019decoherence` | Mean T1 = 49 us and T2* = 95 us come from the abstract, which does not say which of the two qubits. They are attached to D1 provisionally. |
| `mamin2021merged` | T2E ~50 us is for device K7. Whether K7 is annealed was not confirmed, so it is attached to D2 provisionally. |
| `lozano2022manufacturing` | The proposal cites the 2024 *Mater. Quantum Technol.* paper. arXiv:2211.16437 has a different title. Confirm they are the same work, or split into two records. |
| `altoe2020localization` | The title changed between arXiv and PRX Quantum. Confirm the DOI and keep the old title in `qv_title_previous`. |
| `carroll2021dynamics` | The first author was not confirmed on the fetched page. The record has no numbers yet. |
| `wang2021transmon`, `milul2023superconducting`, `gingras2025improving`, `marcaud2025low` | Institution not confirmed. |
| `gingras2025improving`, `mahuli2025improving`, `olszewski2025low` | A possible published DOI was seen in a search listing (in `qv_publication_hint`). Verify before trusting it. |
| `wang2021hexagonal` | The abstract says "coherence time" of 25 us. Stored as T1 with `~`, because the proposal text states T1. Confirm from the full text. |
| `klimov2018fluctuations`, `carroll2021dynamics`, `lozano2022manufacturing`, `marcaud2025low` | Qualitative so far, with no numbers. Extract the T1 fluctuation statistics and Qi values from the full text. |

## First session on the lab server

```bash
# 1. Get the repo (the GitHub repo already exists and may contain an initial README)
git clone https://github.com/mvwf/MARQUIS_Q_VAULT.git ~/MARQUIS_Q_VAULT
cd ~/MARQUIS_Q_VAULT
git switch -c seed/initial-49
# copy every file from this handoff folder into the clone (keep hidden folders .github and .claude)
rsync -a --exclude '.DS_Store' "/path/to/handoff/MARQUIS_Q_VAULT/" ./

# 2. Environment
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# 3. Check, then commit the seed as received
python scripts/validate.py && python scripts/build.py && python scripts/vor_queue.py
git add -A && git commit -m "seed: 49 literature sources, schema, scripts, CLAUDE.md"
git push -u origin seed/initial-49   # then open a pull request and merge it

# 4. Verify citations (needs internet)
export QVAULT_MAILTO=mattias.w.fitzpatrick@dartmouth.edu
git switch -c curate/sync-bib-1
python scripts/sync_bib.py --dry-run     # review the proposed changes
python scripts/sync_bib.py
python scripts/validate.py && python scripts/build.py && python scripts/vor_queue.py
git add -A && git commit -m "curate(bib): sync with doi.org and arXiv API" && git push -u origin HEAD
```

Then work down `logs/vor_queue.csv` in priority order with `/curate <citekey>`: `confirm_pub`,
`check_vor`, `full_text`, `qualitative`. Keep each pull request small enough to review against the papers.

## Next papers to add (identified but not yet extracted)

These came up during the session or are cited in the proposal. Each should go through `/curate`.

* Proposal refs with coherence or loss data: Bilmes 2021 bandaged junctions (ref 27), Wu 2017 overlap
  junctions (ref 37), Lisenfeld 2019 (ref 30), Bilmes 2021 TLS sensors (ref 32), McRae 2021 reproducible
  coherence (ref 51), Verjauw 2021 Nb oxide regrowth (ref 50), Van Damme 2023 Ar milling (ref 85),
  Bahrami 2025 vortex loss (ref 70), Choi 2025 ZrOx junctions (ref 78), Connolly 2024 quasiparticles
  (ref 106), Serniak 2018 (ref 111), Kurilovich 2025 (ref 108), Wang 2025 BCTDS (ref 101), Zhao 2020 and
  Goswami 2022 merged-element and FinMET (refs 80, 97).
* Landmarks not in the proposal: Martinis 2005 dielectric loss, Pop 2014 fluxonium, Kim 2023 IBM utility
  (Eagle device statistics), Sun 2023 fluxonium loss, the McRae 2020 resonator review, and recent Ta-on-Si
  and Ta fluxonium work.
* A systematic sweep. Use arXiv listings (quant-ph, cond-mat.supr-con) with keywords T1, T2, coherence,
  internal quality factor, two-level system, and loss tangent, plus forward citations of the seed papers.

## Open decisions for Mattias and the MARQUIS EC

1. Licenses. A suggestion is CC-BY 4.0 for data and MIT for code. No `LICENSE` file has been added yet.
2. Repository visibility before the Year 3 public release (private now).
3. The embargo default for MARQUIS-internal data (12 months was proposed).
4. Where large raw data lives (git-lfs, DVC, or Dartmouth research storage).
5. Release archiving: Zenodo GitHub integration, Dartmouth eCommons, or both.

## Redundancy

Every clone is a full backup. Keep the GitHub remote as canonical, the lab-server clone as the working
copy, and tagged releases archived with a DOI. If a copy in Google Drive is wanted, copy a `git bundle`
there (`git bundle create qvault.bundle --all`) rather than keeping a live repository inside a Drive
sync folder, which can corrupt `.git`.
