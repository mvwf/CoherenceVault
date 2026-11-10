# Intake, the lean path

This is the token-efficient way to turn a paper into a record. It replaces reading the full text and rendering pages.
Code does the mechanical work first, so the worker reads about 5 to 25 kB per paper instead of 50 to 150 kB of text plus
page images. The rules in `CLAUDE.md` still hold in full: never invent or compute a number, record the exact version,
open sources only, honest tiers, never set `human_verified`, notes in your own words.

## 0. The coordinator prepares the batch (code only, no model tokens)

```bash
python3 -I scripts/intake_prep.py <batch file or --keys k1,k2 --worker "name"> --out <prep dir>
```

For each paper this fetches the newest arXiv PDF (cached, 4 s between requests) and writes `<prep>/<key>/`:
`paper.pdf`, `digest.md`, `figures.txt`, `skeleton.yaml` (curation block filled with version, SHA-256, tier, worker,
date, and one commented `pending_figures` line per figure) and `log.sh` (the log command, prefilled). It prints a
triage line per paper. `LOW-DATA` marks a paper with no table and fewer than three sentences carrying coherence
numbers, which is usually a skip.

## 1. Worker, per paper

1. **Read `digest.md` only.** It holds the opening (title, authors, affiliations), every caption, every table with its
   columns, and every sentence that carries a coherence, circuit, fabrication or wiring number, each tagged `[pN]`.
   A `LOW-DATA` paper whose digest shows no measured T1, T2, Q or loss of its own is logged `skipped` now.
2. **Open more only where needed**, and only that much:
   - `python3 -I scripts/paperkit.py grep paper.pdf "regex"` for a missed quantity (sentences with page tags).
   - `pdftotext -layout -f N -l N paper.pdf -` for one page when a table or passage needs its context.
   - `python3 -I scripts/paperkit.py crop paper.pdf --fig 3 --dpi 90` to look at one figure (wiring, device layout,
     a table printed as an image). Never render whole pages at 150 dpi.
3. **Write the record.** Copy `skeleton.yaml` to `data/sources/<key>.yaml` and fill in `institution`, `key_variable`,
   `devices`, `measurements`, `series`, `setups`, `pending_figures`. Field names and allowed values are in
   `docs/VOCAB_QUICK.md` (6 kB). For the shape, look at `data/sources/huang2020microwave.yaml` (5 kB) and the snippet
   below. Open `schema/schema.md` only for the section a validator error names.
4. **Digitize vector figures with code**, and only the kinds `/curate` 4c allows (Qi against photon number, T1 or T2
   distributions). `figures.txt` says which figures are vector. Narrow the box to one panel, then:
   ```bash
   python3 -I scripts/digitize/vecplot.py paper.pdf PAGE --bbox x0,y0,x1,y1 --out <prep>/<key>/fig3b
   # check the printed calibration (residual 0.0000 is exact) and series; when right, emit the series files:
   python3 -I scripts/digitize/vecplot.py paper.pdf PAGE --bbox ... --emit "S1=Qi:1" --key <key> --fig "Fig. 3b" \
     --xvar photon_number:1
   ```
   It writes `data/series/<key>/S<n>.csv` and prints the YAML to paste. Digitized series are tier C, never
   measurements. Mention the overlay (`<out>.svg`) in `--flags` so the reviewer checks it.
5. **Validate once**, then again only after fixes: `python3 scripts/validate.py 2>&1 | grep -E "<key>|errors"`. The two
   bib-move errors are cleared by the coordinator.
6. **Log** by editing the placeholders in `log.sh` (status, `--checked`, `--added`, `--flags`) and running it.

## Record shape

```yaml
devices:
- id: D1
  type: transmon                     # docs/VOCAB_QUICK.md device_types
  architecture: 2D
  base_metal: Ta
  substrate: sapphire
  n_devices: 4
  labels: [Q1, Q2, Q3, Q4]           # rows of per-device tables
  qubit: {tunability: fixed_frequency, junction_config: single_junction, readout: planar_resonator,
          data_location: Sec. II}
  fabrication:
    data_location: Methods
    substrate: {material: sapphire, orientation: c-plane}
    base_film: {material: Ta, deposition: sputter, thickness_nm: 200}
    junction: {stack: Al/AlOx/Al, method: manhattan, deposition: ebeam_evaporation}
measurements:
- {device: D1, quantity: T1, value: 120, unit: us, statistic: median, data_location: Table I}
- {device: D1, quantity: Qi_SP, value: 1.2e+6, unit: '1', statistic: mean, qualifier: '>', data_location: Fig. 2 caption,
   conditions: {temperature_mK: 10}}
series:
- {id: S1, device: D1, kind: per_device, quantity: T1, unit: us, columns: [label, value], method: table,
   data_location: Table I, points: [[Q1, 125], [Q2, 115]]}
pending_figures:
- {figure: Fig. 4, what: T1 against flux for Q2}
```

Exponents need a decimal point and a sign (`1.2e+6`). No colon inside a plain YAML value, and no comma inside a value in a `{...}` entry (YAML ends the value at the comma): quote such values in double quotes. validate.py reports the leftover text as unknown keys.

## Habits that save tokens

- Never print a whole `pdftotext` output or a whole record back. Use `grep`, `sed -n`, and the digest.
- One image per question, cropped and at 90 dpi or less.
- Write the record in one pass from the digest, then fix only what `validate.py` names.
- Keep the final report to flags a reviewer needs. Everything else is in the log row.
