---
name: curate
description: Add or update one paper in Q-Vault from a DOI, arXiv ID or citekey. Extracts coherence data with provenance, writes the YAML record and BibTeX entry, validates, and prepares a pull request.
---

# /curate <doi | arXiv ID | citekey>

Follow `CLAUDE.md` rules throughout. The goal is one reviewable pull request per paper (or per small
batch), in which every number can be traced to a location in a specific version of the source.

## 1. Identify the work

* If given a citekey, open `data/sources/<citekey>.yaml` and its `.bib` entry, and work from
  `logs/vor_queue.csv` tasks for that key.
* If the citekey is in `bib/candidates.bib` (task `new_source`), this is a new record. Resolve any
  `qv_arxiv_candidate` first, confirm the earliest public version, and rename the provisional key if
  its year is wrong. Then move the entry into `bib/qvault.bib`, adding `qv_extracted_from`,
  `qv_extracted_read`, `qv_tier`, `qv_vor_checked` and `qv_curated`, and keeping the other `qv_*` fields.
* Otherwise, resolve the DOI or arXiv ID. Search `bib/qvault.bib` and `bib/candidates.bib` for the DOI
  and the `eprint` first so that you never create a duplicate. A preprint and its published version are
  one entry.
* Choose the citekey with the rule in `CLAUDE.md` (earliest public version year).

## 2. Get the bibliography right

* Run `python scripts/sync_bib.py --only <citekey>` after adding a skeleton entry with `doi` and/or
  `eprint`, so author, title, journal, volume, pages and year come from doi.org and the arXiv API.
* Keep or add all `qv_*` fields. Set `qv_status`.

## 3. Read the best available version

Use open sources only (`CLAUDE.md` rule 7). Prefer, in order: the published version when it is openly
licensed (Creative Commons), then the latest arXiv full text, then the abstract. Never read a paywalled
published version or a copy of one. Check which version a PDF is (journal layout and DOI, or the arXiv
stamp with its vN) before recording `source_version`. Record exactly which one in `curation.source_read` and
Prefer, in order: the published version (publisher HTML, PMC, or accepted manuscript), then the latest
arXiv full text, then the abstract. Look in the lab paper library first with
`python scripts/library.py path <citekey>`, which lists the files with their checked version (see
`docs/PAPER_LIBRARY.md`). Otherwise try `python scripts/library.py fetch-oa <citekey>` for open copies, or
`python scripts/import_zotero.py pdf <citekey>`, which lists every Zotero PDF of the work, including
supplements and both preprint and published copies. Check which version a PDF is (journal layout and
DOI, or the arXiv stamp with its vN) before recording `source_version`. Record exactly which one in `curation.source_read` and
`curation.source_version`, and set the tier (B full text, C digitized figure, D abstract only).

## 4. Extract

For each distinct device population (for example "treated" vs "untreated", or "Ta" vs "Nb control"),
make a device entry with type, base metal and phase, substrate, junction stack and method, frequency
range and count. Then, for each reported number, add a measurement with:

* the quantity from `schema/vocab.yaml` (T1, T2R, T2E, T2CPMG, T2DD, T2, Q, Qi_SP, Qi_LP, Qi_HP, tan_delta, ...)
* the value, unit, statistic (best, median, mean, time_avg, p90, single, ...) and any qualifier (`>`, `<`, `~`)
* the uncertainty if stated, in the same unit
* `data_location` (Table, Fig., section, supplement), which is mandatory
* notes for conditions that matter (frequency, temperature, photon number, which qubit)

Prefer medians and spreads over hero values when both are given, and store both. Store values only as
written in the source. Do not compute Q from T1 yourself.

Record the conditions the source states (temperature, photon number, frequency, power, pulse count,
flux) in a `conditions` mapping rather than in `notes`. The keys are in `schema/vocab.yaml`.

## 4a. Qubit design and fabrication

Read the methods, the supplement and the device description, and fill a `qubit` block for every qubit
device and a `fabrication` block for every device (see `schema/schema.md`). Record substrate and its
preparation, base film deposition (method, temperature, thickness, tool or vendor), patterning, the
junction process (method, lithography, deposition, ion clean, oxidation), treatments after patterning and
packaging. Use the vocabulary values for what a query should filter on and `details` for recipes in the
paper's words. Give the `data_location` of each block. Leave out what the paper does not say, and when it
says the process follows an earlier paper, write that in `details` rather than copying the earlier recipe.
If the paper reports junctions measured on their own (test structures, arrays), add a `josephson_junction`
or `junction_array` device for them with their `Rn`, `RA`, `Jc`, spreads and aging.

## 4b. Measurement setup

If the paper draws or describes its cryostat wiring (usually a supplementary figure), add a `setups` entry
(see "Measurement setups" in `schema/schema.md`). List every part of each line in signal order with its
stage, attenuation or cutoff and model as printed. When only a total is given, use
`stated_attenuation_dB` and stage `not_stated` for parts whose stage is not given. Never spread a total
over stages yourself.

## 4c. Tables and figures as series

After the headline values, go through every table and figure in the paper and the supplement.

* **Every table of per-device values** (T1, T2, Qi per qubit or resonator) becomes a `per_device`
  series, with `method: table`. List the paper's sub-devices under the device's `sub_devices`, with
  `physical` when rows are thermal cycles of one chip, and every process, packaging or geometry
  difference the table or text gives as `attributes` from `schema/vocab.yaml`. If a difference has no
  attribute yet, add one to the vocabulary in the same pull request and say why.
* **Every sweep printed as numbers** becomes a `sweep` series with `method: table` or `text`.
* **Figures with data that is not in a table.** Digitize Qi against photon number and T1 or T2
  distributions now, as `sweep` or `per_device` series with `method: digitized` and a `digitization`
  block (figure, tool, page). Propose the points from the figure, and say in the pull request that they
  are digitized so the reviewer checks them against the figure. List every other data-bearing figure
  under `pending_figures` with its location and what it shows.
* Store rates (Gamma1, Gamma_phi) as rates when the paper reports rates. Do not convert them to times.
* More than 200 points go in `data/series/<citekey>/<series id>.csv` with `points_file`.

Never store a value derived from a series (for example a median you computed) as a measurement.
`build.py` writes those to `qvault_series_summary.csv`.

## 5. If the record already exists

Compare against what is stored. A number that changed between versions is never overwritten. Mark the
old one `status: superseded`, add the new one with its `source_version`, and log it in
`logs/version_log.csv`. When every number has been checked against the published version, set
`qv_vor_checked = {yes}` and update `qv_extracted_from`.

## 6. Check and hand off

```bash
python scripts/validate.py && python scripts/build.py && python scripts/vor_queue.py
git switch -c curate/<citekey>
git add -A && git commit -m "curate(<citekey>): <summary>"
git push -u origin curate/<citekey>
gh pr create --fill
```

In the pull request description, list each number with its data location so the reviewer can check it
against the paper quickly. For each series, give its location, its point count, and whether it was
digitized. Leave `human_verified: false`. The reviewer sets it.
