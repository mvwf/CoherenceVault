# web

This folder is the Coherence Vault website, live at **https://mvwf.github.io/CoherenceVault/**. It lets people do everything the command line does, from browsing and querying the data to suggesting papers, writing records and sending them for review, without installing anything.

**The website reads the same files and runs the same validator as the command line, so the two never disagree.**

## What it does

| Page | What people do there | Command-line equivalent |
|---|---|---|
| Explore | Filter every value by quantity, device, material and tier, plot it, download the rows, share the view as a link | open `data/build/*.csv` |
| Paper pages | See every device, value, table and curve of one paper, with tier, version and location | open `data/sources/<citekey>.yaml` |
| Figures | Every table and curve replotted from the stored numbers, each linked to the exact table or figure (and paper version) it came from | plot `data/build/cvault_series_points.csv` |
| Simulate | Turn a stored T1, T2 or Q into a SYNTHETIC T1 decay, Ramsey or echo trace, or resonator S21, fit it, and download the trace | `labs/cvlabs.py` simulators |
| SQL | Run the saved Datasette queries or any SQL, download the result | `scripts/serve.sh` or `sqlite3` |
| Benchmark | Type what you measured or paste a paper, and see where it stands by material and by year, with the T1 trend against Schoelkopf's law. Duplicates are caught before anything is suggested | no equivalent |
| Suggest | Paste a DOI or arXiv ID, see at once whether Coherence Vault has it, file the suggestion | `scripts/suggest.py` |
| Report | Report a wrong number, pre-filled from the paper page | the issue form |
| Add data | Write or edit a record, check it with `validate.py`, send it for review | edit the YAML, `validate.py`, `build.py`, `vor_queue.py`, pull request |
| To-do | The curation to-do list, the intake queue, the curation and version logs | `logs/*.csv` |
| Download | Every table, the SQLite database, the bibliography, all records | `git clone` |
| Tools | One click starts the arXiv watch, the intake batch and the citation check on GitHub | `watch_arxiv.py`, `intake_batch.py`, `sync_bib.py` |

Only `scripts/import_zotero.py` stays on the command line, because it reads a private Zotero library.

## Figures and synthetic data

The Figures page and each paper's page redraw Coherence Vault's own numbers. They never show the publishers' images, which are copyrighted and could not be republished on a public site. Each card names the table or figure the numbers came from and links to the exact version of the paper that was read, either the arXiv version or the published one through its DOI.

The Simulate page makes traces from a stored value with the models of the student labs. Every trace is marked SYNTHETIC on the page and in the first line of its CSV, and nothing it makes is stored in Coherence Vault. The smoke test checks that each fit recovers its starting value. Over 200 seeds the fit errors are honest, with a pull spread between 0.9 and 1.15 for all four experiments.

**A figure on this site is a replot of stored numbers, and a simulated trace is never data.**

## How it stays in step with the command line

`scripts/build.py` and `scripts/vor_queue.py` write `web/data/bundle.js`, which holds the text of the files the scripts read: the built tables, the records, both bibliographies, the vocabulary, the logs and the saved queries. The pages parse those files directly. Therefore a number on the website is the number in the repository, at the commit printed in the footer.

The editor's **Check** button loads Python in the browser ([Pyodide](https://pyodide.org)) and runs `scripts/submit_record.py` and then `scripts/validate.py` on a copy of the repository with the edited record in place. These are the same two files the record bot runs on GitHub. **Send for review** opens a pre-filled "Submit a record" issue. The bot in [`.github/workflows/submit-record.yml`](../.github/workflows/submit-record.yml) applies it on branch `record/<citekey>`, runs `validate.py`, `build.py` and `vor_queue.py`, and opens a pull request. It never merges. If `validate.py` fails, it replies with the errors on the issue instead.

Nothing on the website needs a password or a token. Every write goes through GitHub in the person's own account, as an issue that a bot turns into a pull request for review.

## Redundancy

The site is a folder of static files with no server and no database behind it. As a result, the same folder works in four places, and losing any one of them loses nothing.

1. **From a clone.** Run `python scripts/build.py`, then open `web/index.html` in a browser. It works from disk, with no server, because the data and the SQLite engine are loaded as plain scripts.
2. **From a zip.** Every push to `main` builds the site with its data and keeps it for 90 days as the artifact `cvault-website` of the [site workflow](../.github/workflows/site.yml). Each tagged release gets the zip attached permanently.
3. **From any web host.** Copy the folder to GitHub Pages, Dartmouth web space or a lab server. The site workflow publishes it to GitHub Pages at https://mvwf.github.io/CoherenceVault/ on every push to `main`, while the repository variable `CVAULT_PAGES` is `true`. Setting it to anything else stops publishing.
4. **The Datasette site** (`scripts/serve.sh`) still runs beside it, with the same saved queries.

Only the Check button needs the internet, to fetch Python once per visit. If it cannot, the record is still checked by the bot on GitHub.

## Changing the site

The site is plain HTML, CSS and JavaScript with no build step.

| File | What it holds |
|---|---|
| `index.html` | The page shell and navigation |
| `core.js` | Loading the bundle, CSV and BibTeX parsing, SQL in the browser, Python in the browser, routing |
| `charts.js` | The SVG plotter behind every chart |
| `views.js` | Every page except the editor and Simulate |
| `simulate.js` | The Simulate page: seeded synthetic traces, the same models as `labs/cvlabs.py`, and least-squares fits |
| `editor.js` | The record editor |
| `fab.js` | Qubit design and fabrication cards and the Fabrication page |
| `diagrams.js` | The cryostat wiring diagrams and the chip and junction sketches, drawn from the records. Every part, plate and line explains itself on hover, tap or keyboard focus, with the model or part number the paper gives. Sketches are drawn like optical micrographs, with colours from the recorded film and substrate and an SEM-style zoom on the junction. The panels follow the active retro palette, and keep the Arena palette in the classic themes |
| `levels-engine.js`, `levels.js` | The Levels page: transmon and fluxonium energy levels from EJ, EC and EL, with the Hamiltonians of scqubits, solved in the browser and checked against scqubits by `tests/levels.test.js` (reference spectra from `scripts/scqubits_reference.py`). A device from the parameter sheet can be loaded to compare the model with the paper |
| `spectrum-engine.js`, `spectrum.js` | The spectrum on each qubit card of a paper page: model f01 (and f12) against external flux over one period, from the stored EJ, EC (and EL, or a stated EJ range for a SQUID), with the sweet spots, the operating point and the stated f01 as a band. The engine builds on `levels-engine.js` and is tested by `tests/spectrum.test.js`. Learn mode adds a predict-first question |
| `physics-engine.js`, `physics.js` | The Physics of the data page: loss tangent and frequency, T1/T2 and pure dephasing, the Purcell limit with a readout designer, TLS saturation with a model fit, T1 fluctuations and headline against typical values, the doubling time of the record T1, and a pattern hunt over stored and derived quantities (pooled and within-paper Spearman). Each section asks a predict-first question whose answer is computed from the data. Models tested by `tests/physics.test.js`; nothing computed is stored |
| `fab-engine.js`, `fablab.js` | The Fab Lab page: a template chip process drawn as a cross-section and filled in from one paper's fabrication record, shadow-evaporated (Dolan, Manhattan) and overlap junctions with live evaporation geometry, and the chain from room-temperature junction resistance to EJ (Ambegaokar-Baratoff), EC and f01, with the junction values, spreads and aging Coherence Vault holds. `tests/fab.test.js` checks the physics against CODATA values |
| `fab3d-engine.js`, `fab3d.js` | The Fab Lab's 3D chip and cross-section: the region around one qubit (ground plane, feedline, readout resonator, pads, junction) built as conformal layer boxes from the chosen device's record, drawn with three.js (`vendor/three-0.159.0.min.js`, loaded only on this page). A "Chip in its package" view (the default) at true scale: the whole die (size from the record's text when stated) with the feedline out to bond pads, inside a sample box with a PCB, wirebonds and connectors, a rectangular 3D cavity in two halves, or a coaxial λ/4 cavity, chosen from the packaging and readout fields, with a table of what the record states. Views of the whole region, the qubit and the junction, a height slider, pulled-apart layers, cuts with solid cut faces, layers that can be hidden, and "Build it step by step", which follows the process steps with resists and lift-off. Stated thicknesses are used, others are labelled illustrative. `tests/fab3d.test.js` checks the model |
| `compare-engine.js`, `compare.js` | The compare tray and the Compare page. "+ Compare" buttons on paper, parameter and figure pages pin up to six devices (kept in this browser, shared through the page link). The page overlays their per-device values as strips or cumulative curves, alone or over every paper in grey, with an optional Q ↔ T1 conversion that uses each qubit's stated frequency. It also puts their circuit parameters, headline values, design, fabrication and wiring side by side, with the rows that differ highlighted. `tests/compare.test.js` checks the arithmetic |
| `analyze-engine.js`, `analyze.js` | The Analyze page. **Within-paper effects**: every recorded change inside one paper (etch, clean, film thickness, enclosure, geometry, cooldown) compared by the median of a stored table, flagged as the only change, matched (devices that agree on every other recorded variable) or confounded, with a 95 % bootstrap interval (cluster bootstrap for matched groups), a Mann-Whitney test, an evidence label (clear, unresolved, too few, confounded), a forest plot and a plain definition of every variable, plus quantities against p_MS, EJ/EC, base-film thickness or junction area with Spearman's ρ and a Theil-Sen line. **By fabrication choice**: one quantity across papers grouped by any device, fabrication or packaging field, per value or one per paper. **Setups and components**: parts by stage, a catalogue of every named model, attenuation budgets of every input line, wiring against T_eff, P(e) and coherence, and first amplifiers. `tests/analyze.test.js` checks the arithmetic |
| `learn-engine.js`, `learn.js` | Two Learn pages. **Timeline** (`#/timeline`): for transmon T1, fluxonium T1, qubit T2, single-photon resonator Qi and 3D cavity T1, one dot per paper (its best stored value), the record so far, and every paper that set a new record listed as a milestone with what that paper varies, taken from its record. Single best shots (`max_single`) are left out unless the reader includes them, because they sit above what a device typically does. A predict-first question asks when the record first reached a round value. **Test yourself** (`#/quiz`): nine questions built from stored values with a seeded generator, so `?seed=` gives everyone the same set (Q from f01 and T1, pure dephasing from T1 and T2, the loss tangent bound from a single-photon Qi, within-paper effects that Analyze rates as clear, base metals across papers, and when a record fell). Each answer shows the working and links to the paper and table it came from. `tests/learn.test.js` checks the arithmetic |
| `feedback.js`, `improvements.json` | Feedback where it happens. Every page ends with "Was this page useful?": Yes or No is an anonymous count for that page, and "Suggest a change" opens the Feedback issue form with the page's link, the site's commit and the screen size filled in (email for people without GitHub). A page that fails to draw offers a prefilled bug report, and script errors count per page without their message. `improvements.json` logs each change made because of feedback. `scripts/feedback_digest.py` ranks all of it each week ([docs/FEEDBACK_LOOP.md](../docs/FEEDBACK_LOOP.md)) |
| `benchmark-engine.js`, `benchmark.js` | The Benchmark page (`#/benchmark`). A typed value, a pasted list of values, or a paper is ranked against the stored values, like for like: a best against each paper's best, a median against each paper's median, one device against every device, and never a paper against itself. It gives the rank in each group, the years it would have held the record, the closest published results, the T1 trend by year with bootstrap intervals against Schoelkopf's law, and a log kept in the browser. A paper is checked for duplicates against the bibliography and the intake queue (identifier, preprint link, title, first author). Its title and abstract come from DataCite or Crossref, because arXiv's own API cannot be read from a browser, and numbers read from an abstract are marked to be checked. Nothing typed leaves the browser, and nothing here writes to the database. `tests/benchmark.test.js` checks the arithmetic |
| `pyexport.js` | Python scripts and Jupyter notebooks made by the site, and the **Python** page (`#/python`). The built tables are published as plain CSV files in `data/csv/` (written by `scripts/export_web.py`), so a script reads them by URL with pandas. Every Analyze comparison, curve and grouping exports a notebook that redoes it; its helper functions repeat the arithmetic of `analyze-engine.js`, the bootstrap's seeded generator included. `tests/pyexport_check.py` (run in CI after `smoke.js`) runs the exported scripts and checks that they reproduce every comparison of the page |
| `linked.js` (with `QVSel` in `charts.js`) | Linked views. Every chart and parameter or Explore table shares one selection of devices: drag a box over points (shift adds), shift-click a point, or click a group's name on an Analyze strip. Selected devices light up everywhere and the rest fade, and hovering a point outlines the same device in every chart on the page. A bar lists the selection and opens it in Compare, the parameter sheet (`#/parameters?sel=1`), SQL or a CSV. Esc clears. The selection lives in this browser tab only |
| `search-engine.js`, `search.js` | Site search. The box in the top bar (press / or Ctrl+K) finds pages, papers (title, every author, citekey, DOI, arXiv ID, journal), devices (type, metals, substrate, junction, process choices, qubit labels), named setup components and quantities. Arrow keys and Enter pick a result, and `#/search?q=` lists them all. Accents and LaTeX accents are folded, so `biznarova` finds Biznárová. `tests/search.test.js` checks matching and ranking |
| `nav.js` | Getting around. The grouped menus of the top bar (Data, Compare, Fabrication, Learn, Contribute, Help) and the phone menu. On pages with four or more sections, a sticky "on this page" bar follows the reading position, and each section folds by its heading. On a phone, those pages open folded |
| `tours.js` | Guided tours ("Start with a question" on the home page, `#/tour/<id>`): five short walks through real pages, each step opening a page in a prepared state, outlining one part and explaining how to read it. Also the "How to read this page" notes on Compare and each Analyze tab. The smoke test walks every step and fails when a target is missing |
| `params.js` | The Parameters page: the circuit parameter sheet, design-file links and the consistency audit |
| `style.css` | Layout and the colour tokens of every theme |
| `mode.js` | The Learn / Research switch in the top bar. Research (the default) is the compact site. Learn shows content marked `cv-learn` (plain-language leads, the home page's "Start here"), and Research shows content marked `cv-research`. The mode is `<html data-cv-mode>`, set in `<head>` before the first paint, and pages read it with `CV.mode()`, `CV.setMode(m)` and `CV.onMode(fn)`. A link picks it with `?mode=learn`, a visitor's choice is remembered in the browser, and a visitor who never chose lands in Learn on the teaching pages listed in `LEARN_ROUTES`. `tests/mode.test.js` checks the order |
| `retro.js` | The theme switch. Adapted from `web/shared/retro.js` of [Qublitz](https://github.com/mvwf/qublitz): the QuBlitz Arena look (Arena, the default, Synthwave and Phosphor) plus the classic light and dark themes. The ◐ button in the top bar cycles them, `index.html?theme=phosphor#/explore` picks one in a link, and the choice is remembered in the browser. A theme picked in Qublitz carries over, because both sites live on mvwf.github.io |
| `config.js` | Site settings, for now the link of the suggestion Google Form |
| `vendor/` | [sql.js](https://github.com/sql-js/sql.js) 1.10.3 and [js-yaml](https://github.com/nodeca/js-yaml) 4.1.0, both MIT, and `retro-fonts.js` from Qublitz (Press Start 2P, Space Grotesk and Rajdhani, all under the SIL Open Font License), kept here so the site works offline. Licenses are in `vendor/LICENSES.txt` |
| `tests/smoke.js` | Opens every page in headless Chromium and runs the Check button once. CI runs it |

To try a change, run `python scripts/build.py` and reload `web/index.html`. To run the test,

```bash
cd web/tests && npm install --no-save playwright@1.48.2 && npx playwright install chromium && node smoke.js
```
