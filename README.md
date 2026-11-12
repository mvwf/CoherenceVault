<div align="center">

<img src="docs/images/logo.svg" alt="Coherence Vault logo: a C crossed by the stroke of a V" width="96">

# MARQUIS Coherence Vault

**Coherence data for superconducting qubits and resonators, with the source of every number.**

### [Open the Coherence Vault website →](https://mvwf.github.io/MARQUIS_Q_VAULT/)

No install and no login. The site is rebuilt from `main` after every merge.

[Explore](https://mvwf.github.io/MARQUIS_Q_VAULT/#/explore) ·
[Compare](https://mvwf.github.io/MARQUIS_Q_VAULT/#/compare) ·
[Analyze](https://mvwf.github.io/MARQUIS_Q_VAULT/#/analyze) ·
[Fab Lab](https://mvwf.github.io/MARQUIS_Q_VAULT/#/fablab) ·
[Levels](https://mvwf.github.io/MARQUIS_Q_VAULT/#/levels) ·
[Python](https://mvwf.github.io/MARQUIS_Q_VAULT/#/python) ·
[SQL](https://mvwf.github.io/MARQUIS_Q_VAULT/#/sql) ·
[Suggest a paper](https://mvwf.github.io/MARQUIS_Q_VAULT/#/suggest)

<a href="https://mvwf.github.io/MARQUIS_Q_VAULT/"><img src="docs/images/home.webp" alt="The Coherence Vault home page: the best qubit T1 of each paper plotted against year, coloured by base metal, with the citation graph below" width="900"></a>

</div>

---

Coherence Vault collects T1, T2, quality factors and loss tangents from the superconducting-qubit literature. Each number comes with how the device was made, how it was measured, and **the exact page, table or figure it came from**. That context is what lets results from different labs, materials and years be compared fairly, and lets anyone check a number against its source.

**Why it exists.** Coherence Vault's goal is to encourage open-source, transparent scientific research. Every number names the paper version, table or figure it came from; every record, script and page of the website is in this repository; and the code and data are free to reuse (see [License](#license)). Anyone can check a value, reuse it, or propose a correction.

Coherence Vault is part of the NSF **MARQUIS** Quantum Leap Challenge Institute (Manufacturable and Resilient Superconducting Quantum Information Systems, [NSF award 2553633](https://www.nsf.gov/awardsearch/show-award/?AWD_ID=2553633)), and is developed at Dartmouth. This is the Year-1 version, built from published papers. Data from MARQUIS testbeds and groups will enter the same way later.

### Feedback

Comments, ideas, problems: **[send feedback](https://mvwf.github.io/MARQUIS_Q_VAULT/#/feedback)** ([open a feedback issue](https://github.com/mvwf/MARQUIS_Q_VAULT/issues/new?template=feedback.yml), or email [mattias.w.fitzpatrick@dartmouth.edu](mailto:mattias.w.fitzpatrick@dartmouth.edu?subject=Coherence Vault%20feedback) for private feedback). A wrong number: [report it](https://mvwf.github.io/MARQUIS_Q_VAULT/#/report). A missing paper: [suggest it](https://mvwf.github.io/MARQUIS_Q_VAULT/#/suggest).

## What is in it

| | |
|---:|:---|
| **51** papers | from 2011 to 2026 |
| **117** device entries | 64 transmon entries, plus fluxonium, flux qubits, a gatemon, CPW, stripline and lumped resonators, 3D cavities and junction test structures |
| **697** chips, qubits and cooldowns | the individual devices behind those entries, each with what the paper varied (etch, surface treatment, film thickness, packaging and more) |
| **644** headline values | 51 quantities: best, median or mean T1, T2, Q, loss tangent and others |
| **3,053** data points | 213 stored tables and curves, for example T1 of each of 42 qubits, or Qi against photon number |
| **435** circuit parameters | EJ, EC, χ, κ, g and more, per qubit |
| **109** fabrication records | substrate, film, lithography, etch, junction, post-treatment and packaging, step by step |
| **690** wiring parts | attenuators, filters, isolators and amplifiers of each paper's cryostat, stage by stage |

Every value is the number the paper printed. Anything the site computes, such as a median, a ratio or a fit, is labelled as analysis and never stored. Claude read the papers and no person has checked the values yet, so each one carries its source location for a curator to verify (see [Can I trust a number?](#can-i-trust-a-number)).

## What you can do on the website

<table>
<tr>
<td width="50%" valign="top">

### Compare devices across papers
Pin devices from any paper and see their values on one axis, against every other paper's tables. Their circuit parameters, fabrication and measurement setups sit side by side.

<a href="https://mvwf.github.io/MARQUIS_Q_VAULT/#/compare?pins=bal2023systematic~D1,place2020new~D1,deng2022titanium~D1&q=T1&scope=all"><img src="docs/images/compare.webp" alt="Compare page: T1 of three pinned devices next to every paper's per-device tables"></a>

</td>
<td width="50%" valign="top">

### Ask what a change did
**Analyze** finds the devices inside one paper that differ in one recorded way, such as an etch, a clean, the base-film thickness or an enclosure. It then compares them, with a 95 % bootstrap interval, a Mann–Whitney test, and a flag when another variable changed at the same time.

<a href="https://mvwf.github.io/MARQUIS_Q_VAULT/#/analyze?v=film_thickness_nm"><img src="docs/images/analyze-forest.webp" alt="Forest plot of every within-paper comparison of base-film thickness, with 95 % intervals"></a>

</td>
</tr>
<tr>
<td width="50%" valign="top">

### See how the chip was made
The **Fab Lab** turns a paper's fabrication record into a 3D model you can rotate: the chip in its sample box, the qubit, and the Josephson junction. A cross-section and a step-by-step view follow each layer from bare substrate to packaged chip.

<a href="https://mvwf.github.io/MARQUIS_Q_VAULT/#/fablab?key=place2020new&dev=D1"><img src="docs/images/fablab-3d.webp" alt="3D model of a chip wirebonded in its sample box, with the list of parts and the fabrication step of each"></a>

</td>
<td width="50%" valign="top">

### Look inside the layers
Zoom from the package to the qubit, cut through it, or build it step by step. The page says which thicknesses the paper states and which are typical values.

<a href="https://mvwf.github.io/MARQUIS_Q_VAULT/#/fablab?key=place2020new&dev=D1"><img src="docs/images/fablab-qubit.webp" alt="3D model of a double-pad transmon with its readout resonator, and the list of layers with their thicknesses"></a>

</td>
</tr>
<tr>
<td colspan="2" valign="top">

### Learn the physics with real numbers
**Levels** solves transmon and fluxonium spectra in the browser (checked against [scqubits](https://scqubits.readthedocs.io)) from the EJ, EC and EL that papers report. **Simulate** makes realistic T1, Ramsey and resonator traces seeded with stored values and fits them back.

<a href="https://mvwf.github.io/MARQUIS_Q_VAULT/#/levels?kind=fluxonium&EJ=3&EC=0.84&EL=1&flux=0.5&src=nguyen2018high|D1|A"><img src="docs/images/levels.webp" alt="Fluxonium transition energies against external flux, and the wavefunction levels in its potential"></a>

</td>
</tr>
</table>

The site also has:
- **Benchmark**: type what you just measured or paste an arXiv link, and see where it stands by material and by year. Your numbers stay in your browser.
- **Explore**: filter every stored value.
- **Figures**: every table and curve, replotted.
- **Parameters**: circuit parameters, plotted against each other.
- **Setups**: every cryostat's wiring.
- **SQL**: queries on the full database in the browser.
- **Guided tours** on the home page.
- **Editor**: write a record, check it with the same validator CI runs, and send it for review.

Points selected in one chart light up in every other chart. Any view can be shared as a link.

## Use the data in Python

Every table is published as a plain CSV file, so pandas can read it straight from the web without a clone or an account:

```python
import pandas as pd

BASE = "https://mvwf.github.io/MARQUIS_Q_VAULT/data/csv/"
m = pd.read_csv(BASE + "cvault_measurements.csv", dtype=str, keep_default_na=False)
m = m[m.status == "current"]
m[(m.quantity == "T1") & (m.type == "transmon")][["citekey", "base_metal", "value", "unit", "statistic", "data_location"]]
```

The **[Python page](https://mvwf.github.io/MARQUIS_Q_VAULT/#/python)** lists every table and has ready-made notebooks. Each comparison, curve and grouping on Analyze also has a **Python** button that downloads a Jupyter notebook or script redoing exactly that analysis. Those notebooks reproduce the website's numbers exactly, and CI checks that on every change.

The [student labs](labs/) go further: loading and filtering the data, fitting T1 and resonator Q, and building qubit spectra in scqubits.

## Can I trust a number?

Each number carries four labels that answer this.

- **Tier** says how it was read: A means raw data from the authors, B the full text, C a value digitized from a figure, D the abstract only.
- **Source version** says which version of the paper it came from: the published journal version (`VoR`) or a specific arXiv version such as `arXiv:2003.00024v2`. Numbers sometimes change between versions, and Coherence Vault keeps both.
- **Data location** says where in that version it appears, for example "Table I" or "Fig. 3(b)".
- **Human verified** says whether a person has checked it against the source. Today this is false everywhere.

Numbers are never overwritten. When a later version of a paper changes a value, the old one is marked superseded and the change is logged in [`logs/version_log.csv`](logs/version_log.csv). Coherence Vault stores numbers and where they are, never the text of a paper.

> **Use unverified and tier D values as leads, not as inputs to quantitative fits.**

## How a paper becomes data

```mermaid
flowchart LR
    A["Someone suggests a paper<br/>(website, GitHub form,<br/>Google Form or the<br/>weekly arXiv digest)"] --> B["A bot looks it up and<br/>adds it to the intake queue"]
    B --> C["A curator reads the paper<br/>and records every number<br/>with its location"]
    C --> D["Automatic checks<br/>(units, vocabulary,<br/>T2 ≤ 2T1 and others)"]
    D --> E["A person reviews<br/>and merges the change"]
    E --> F["Tables, website and<br/>CSV files are rebuilt"]
```

Each step leaves a trace:
- The intake queue ([`bib/candidates.bib`](bib/)) lists papers waiting to be read.
- [`logs/vor_queue.csv`](logs/vor_queue.csv) lists what still needs doing for each paper.
- [`logs/curation_log.csv`](logs/curation_log.csv) records who did what and when.

Nothing reaches the database without a pull request that a person approves.

## How to help

[`CONTRIBUTING.md`](CONTRIBUTING.md) describes four ways to help, taking from one minute to an afternoon. The quickest is to **[suggest a paper](https://mvwf.github.io/MARQUIS_Q_VAULT/#/suggest)**. Every Monday a bot also posts a digest of new arXiv papers that may hold coherence data, and each can be suggested with one click. To fix or add a number, open the paper on the website, edit its record, and press **Send for review**.

## Where things are

| Folder | What it holds |
|---|---|
| [`data/`](data/) | The database: one YAML record per paper in `sources/`, and the generated tables in `build/` |
| [`web/`](web/) | The website, a folder of static files that also works offline (see [`web/README.md`](web/README.md)) |
| [`labs/`](labs/) | Student notebooks: pulling data, fitting T1 and resonator Q, qubit energy levels |
| [`schema/`](schema/) | What a record may contain, and the allowed words (base metals, statistics, quantities) |
| [`scripts/`](scripts/) | The programs that check, build and grow the database |
| [`bib/`](bib/) | The bibliography of curated papers and the queue of suggested ones |
| [`logs/`](logs/) | The to-do list, the curation history and the record of changed values |
| [`docs/`](docs/) | The design, the schema extensions and setup guides |
| [`ui/`](ui/) | Settings and saved questions for the Datasette query site |
| [`.github/`](.github/) | Suggestion forms and the bots and checks that run on GitHub |
| [`CLAUDE.md`](CLAUDE.md) | The curation rules, followed by people and by Claude Code alike |

## License

- **Code** (scripts, website, notebooks): [MIT](LICENSE).
- **Data and documentation** (the records in `data/`, the generated tables, `bib/`, `logs/`, `schema/`, `docs/`): [CC BY 4.0](LICENSE-DATA.md). Reuse them freely with attribution to Coherence Vault, and cite the original paper of each value you use.
- How to cite Coherence Vault: [`CITATION.cff`](CITATION.cff) (GitHub's "Cite this repository" button reads it).

Coherence Vault stores facts read from papers (numbers, process steps and where they appear), never the papers themselves or text copied from them.

## Acknowledgement

<img src="web/images/nsf-logo.png" alt="U.S. National Science Foundation" width="72" align="left">

This material is based upon work supported by the U.S. National Science Foundation under Award No. [2553633](https://www.nsf.gov/awardsearch/show-award/?AWD_ID=2553633) (QLCI: Manufacturable and Resilient Superconducting Quantum Information Systems, MARQUIS). Any opinions, findings, and conclusions or recommendations expressed in this material are those of the author(s) and do not necessarily reflect the views of the National Science Foundation.

<br clear="left">

## For developers

### Check and rebuild

```bash
pip install -r requirements.txt
python scripts/validate.py     # schema, vocabulary, bibliography and physics checks
python scripts/build.py        # data/build/*.csv, the SQLite database and the website's data
python scripts/vor_queue.py    # logs/vor_queue.csv, the to-do list
python scripts/sync_bib.py     # needs internet: checks citations against doi.org and arXiv
python scripts/citations.py    # needs internet: which Coherence Vault papers cite each other (OpenAlex, Semantic Scholar), then build.py
```

Work on a branch, run the three offline checks, commit the regenerated `data/build/*.csv` and open a pull request. The rules are in [`CLAUDE.md`](CLAUDE.md).

### Run the website locally

After `python scripts/build.py`, open [`web/index.html`](web/) in a browser. No server is needed. Each pull request runs the full check:
- unit tests for the solver, the fabrication physics, the 3D model, and the Compare, Analyze and search arithmetic;
- a headless-browser smoke test of every page;
- the exported Python notebooks, run against the tables.

### Run the query site

```bash
pip install -r requirements-ui.txt
python scripts/build.py
scripts/serve.sh               # then open http://127.0.0.1:8001
```

The saved questions are defined in [`ui/metadata.yml`](ui/metadata.yml). The same database answers plain SQL, here or on the website's SQL page:

```sql
SELECT citekey, base_metal, substrate, value, unit, statistic
FROM measurements_flat
WHERE quantity = 'T1' AND type = 'transmon' AND status = 'current'
ORDER BY value_si DESC;
```

### Add papers from a Zotero library

```bash
export CVAULT_ZOTERO_BIB=/path/to/zotero_export.bib
python scripts/import_zotero.py triage      # then mark include = y / n in logs/zotero_candidates.csv
python scripts/import_zotero.py import
python scripts/sync_bib.py --bib bib/candidates.bib
```

More detail is in [`CLAUDE.md`](CLAUDE.md) under "Intake from Zotero".
