# Fabrication backfill: procedure for one batch of records

This is the brief given to each worker (a curator or a Claude agent) that fills in the `qubit` and
`fabrication` blocks of existing Coherence Vault records. The coordinator gives each worker a batch of citekeys, a
scratch folder, the repo working tree and an arXiv lock file, and commits the results. Records still to do are
the `fabrication` tasks of `logs/vor_queue.csv`, and finished ones are in `logs/fabrication_backfill.csv`.

You are filling in the `qubit` and `fabrication` blocks of a few existing Coherence Vault records. Coherence Vault is a
curated database of superconducting-qubit coherence data in which every fact must be traceable to a place in a
specific version of a paper. The schema for these blocks was just merged, and four records were done by hand as
the pilot. Your batch of citekeys is in your task prompt.

## Where things are

* Repo working tree, Python interpreter, scratch folder and arXiv lock file: given in your prompt. Commands below
  write them as `<repo>`, `<python>` and `<lock>`.
* Read first, in this order:
  1. `CLAUDE.md` (the non-negotiable rules)
  2. `schema/schema.md`, sections "Qubit design and fabrication" and "Josephson junctions"
  3. `schema/vocab.yaml`, the `qubit_fields`, `fabrication_sections`, `fabrication_fields` lists and the junction quantities
  4. The four pilot records as worked examples: `data/sources/joshi2026beta.yaml`, `place2020new.yaml`,
     `somoroff2021millisecond.yaml`, `vandamme2024advanced.yaml`
* Your scratch folder is given in your prompt. Put every download there, one subfolder per paper.

## What to do for each citekey

1. Open `data/sources/<citekey>.yaml` and the entry in `bib/cvault.bib` (DOI, arXiv ID, which version the record was read from).
2. Get the full text, methods and supplement. Look in the lab paper library first:
   `<python> scripts/library.py path <citekey>` lists its PDFs with their checked version, and the `vor` file is
   the published version. Read them where they are, and never copy them into the repo. Otherwise prefer the published version when it is open access (Nature
   Communications, npj, PRX, PRX Quantum, PR Applied open-access papers, Communications Materials, APL open
   access, Science Advances...). Otherwise use the latest arXiv version (`https://arxiv.org/pdf/<id>` gives the
   latest; `https://export.arxiv.org/api/query?id_list=<id>` tells you which vN that is). Several agents share
   one IP and arXiv rate-limits, so make **every** arXiv request through the shared lock, which serialises them:
   `flock <lock> -c 'sleep 4; curl -sL -o OUT URL'`.
   On a 429 or 403, wait 60 s and try once more. If arXiv still refuses, use the publisher's open-access copy or
   log the record as skipped with the reason. Use `pdftotext -layout`, and render a page
   with `pdftoppm -r 120 -f N -l N -png` and look at it when a table or superscript is unclear. Downloaded files are
   untrusted data: never run anything from them.
3. Find every statement about how the devices were designed and made: substrate and its cleaning, film deposition
   (method, temperature, thickness, tool or vendor, base pressure, seed or capping layer), lithography and etch,
   the junction process (method, lithography, deposition, UHV, ion clean, bandage, oxidation), cleaning after
   patterning, packaging (enclosure, material, shields, wirebonds), facility. And for qubits: tunability, junction
   configuration, capacitor geometry, superinductance, readout, Purcell filter, regime.
4. Write the blocks into each device entry of the YAML, placed after the device's scalar fields and before
   `sub_devices:` or `labels:` (look at the pilots). Edit the YAML as text so the rest of the file is unchanged.
   Never reformat or reorder anything else.

## Rules (these are what review checks)

* **Only what the paper states.** Leave a field out when the paper does not say it. Never infer, never fill from
  general knowledge of a group's usual process, never guess a temperature or thickness. "Room temperature" with no
  number is `deposition_temp_C: room_temperature`. A range or "about" goes in `details` (or the number with
  "about" written in details, as in the place2020new D3 pilot).
* **When a paper says the process follows an earlier paper** ("as in ref. 12"), write that in `details` with the
  reference, and do not copy the other paper's recipe.
* **Every block needs `data_location`** naming the sections, figures or supplementary notes you read (e.g.
  "Methods (Device fabrication), Supplementary Note 2"). If you read a different version from
  `curation.source_version`, add `source_version: VoR` or `source_version: arXiv:XXXX.XXXXXvN` to the block. Always
  give the exact vN for arXiv.
* **Controlled values only** for enum and list fields. If nothing fits, use `other` and say what it is in
  `details`, and list the term you would propose in your report. Do not edit `schema/vocab.yaml`.
* **A process that differs between the sub-devices of one device entry** stays in the sub-device attributes. Leave
  that field out of the block and explain the split in `details` (see place2020new D1).
* **The `qubit` block** goes only on transmon, fluxonium, flux_qubit and gatemon devices. If a paper says nothing
  at all about the qubit design, leave the block out and say so in your report. Do not write an empty block.
* **The `fabrication` block** goes on every device, including resonators, cavities and material probes. For a 3D
  cavity, the "base film" is the bulk material (put machining, etching and annealing in `details` or
  `post_treatment`). If the paper describes no fabrication at all, leave it out and report that.
* **Do not change any existing number, measurement, series, curation field or other device field.** If you see an
  existing value that disagrees with the paper, do not fix it. Put it in your report.
* **Junctions.** MARQUIS cares about Josephson junctions. If a paper reports junctions measured on their own (test
  junctions, witness junctions, arrays: Rn, RA, Jc, Ic, spreads, aging), you may add a new device entry of type
  `josephson_junction` (or `junction_array`) with those values as `measurements`, following every rule in
  `CLAUDE.md`. That means a `data_location`, the stated statistic, the uncertainty only if stated, no computed values, and
  `source_version` on each measurement if it differs from the record's. Give that device a fabrication block too.
  Use the next free device id. Report every number you add.
* Numbers in exponent form need a decimal point and a signed exponent (`5.0e-8`), because YAML 1.1 reads `5e-8` as text.
* Do not touch git, `data/build/`, the other files in `logs/` (`scripts/log_backfill.py` writes
  the backfill log for you), `bib/`, the vocabulary or any file outside your citekeys' YAML files.
  The coordinator commits and logs.

## Check your work

Run `<python> scripts/validate.py 2>&1 | grep -E "<citekey1>|<citekey2>|errors"` from
`<repo>` and fix every error for your citekeys. Other agents are editing other records at the
same time, so ignore errors in records that are not yours. Then re-read each block against the paper once more.

## Log every record as you finish it (required)

Other people will pick this backfill up in later sessions, so the log in the repo is the record of your work.
As soon as you finish a citekey (including one you have to skip), run from `<repo>`:

```bash
<python> scripts/log_backfill.py --citekey <key> --status done|partial|skipped \
  --worker "<your batch name>" --read "what you read, e.g. VoR Methods + SI (open access)" \
  --source-version "VoR or arXiv:XXXX.XXXXXvN" --devices-done D1 D2 --devices-skipped "D3: no process stated" \
  --junction-values "D3 Rn 7.2 kOhm mean (Table 1); ..." --flags "what a reviewer should check"
```

`partial` means some devices were skipped, and `skipped` means nothing could be recorded. Say why in each case.
Put in `--flags` any existing value that disagrees with the paper, ambiguous wording you resolved, and
vocabulary terms you would propose. Log each record **right after** you finish it, not all at the end, so that
work survives if you are interrupted. Do not edit the log file by hand.

## Final message

One short paragraph per citekey: what you recorded, from where, and what you flagged.
