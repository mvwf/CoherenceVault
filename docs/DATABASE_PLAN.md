# Q-Vault database build-out plan

Draft of 2026-10-28. This is the implementation outline that sits under `docs/QVAULT_DESIGN.md`. The
design document says what Q-Vault must do. This document says how the database is assembled, and adds
two things the design did not cover yet, which are device images (schematics, micrographs) and layout
files (GDS) with a way to view them.

## 1. Four layers

Q-Vault is built in four layers, and each layer is generated from the one below it. Therefore anything
above layer 1 can be deleted and rebuilt, and only layers 0 and 1 need backups and review.

```
L3  Views        web explorer, device cards, GDS viewer, plots, API        (generated, hosted)
L2  Build        SQLite + JSON + rendered images and tiles                  (generated, not in git)
L1  Asset store  binary files addressed by SHA-256: images, GDS, HDF5      (append-only, backed up)
L0  Records      YAML records, .bib, vocab, asset manifests                 (git, reviewed by PR)
```

L0 is what exists today. It stays the single source of truth for every number and every statement about
a file. L1 is new. It holds the files themselves, but never anything that describes them, because the
description lives in L0 where a pull request can review it. **Text in git describes every file, and the
asset store only holds bytes.**

## 2. Entities

The design names Source, Process, Chip, Junction, Device, Setup, Measurement and Characterization. This
plan adds one more, **Asset**, which is any file attached to a source, device or chip.

| Entity | Lives in | Status |
| --- | --- | --- |
| Source, Device, Measurement | `data/sources/<citekey>.yaml` | exists |
| Asset | `assets:` list in the same YAML, bytes in L1 | Phase 1 |
| Layout (an Asset of kind `gds`) plus its layer map | `assets:` list, layer maps in `schema/layer_maps/` | Phase 2 |
| Process, Chip, Setup | `data/chips/<chip_id>.yaml` and `data/setups/<setup_id>.yaml` | Phase 4, with Stream B |
| Characterization | linked to Chip | Phase 4 |

Assets attach to sources now and to chips later. As a result, literature figures and MARQUIS layouts use
the same record format.

### Asset record

```yaml
assets:
  - id: A1
    kind: schematic            # schematic | micrograph | figure | gds | oasis | layer_map | raw_data | simulation
    devices: [D1]              # which device entries it depicts or defines
    sha256: 3f9a...            # address in the asset store
    file_name: place2021_fig1a.png
    media_type: image/png
    # where it came from
    source_location: Fig. 1a   # same convention as data_location
    source_version: VoR        # which version of the paper the image was taken from
    extraction: {pdf_sha256: 77c1..., page: 2, bbox_pt: [72, 410, 300, 620], dpi: 300}
    # who may see it
    license: CC-BY-4.0         # from Crossref or arXiv, see section 3
    visibility: public         # public | marquis | group
    attribution: Place et al., Nat. Commun. 12, 1779 (2021), Fig. 1a, CC BY 4.0
    notes: false-colored optical micrograph, Ta in blue
```

The extraction block makes every crop reproducible. Anyone with the same PDF (checked by its hash) gets
the same pixels. Therefore a reviewer can check the crop the same way they check a number, by opening
the source at the stated location.

### Layout record (kind `gds`)

```yaml
  - id: L1
    kind: gds
    devices: [D1, D2]
    sha256: 9be0...
    file_name: chip_v3.gds
    layer_map: fitzlab_ta_v1              # schema/layer_maps/fitzlab_ta_v1.yaml
    top_cell: CHIP_V3
    device_cells: {D1: Q1, D2: Q2}        # GDS cell (or cell plus label) for each device
    units: {user_um: 1.0, db_nm: 1.0}
    design_tool: KLayout 0.29 / Qiskit Metal 0.1.5
    design_version: git commit or tag of the design repo, if any
    license: MARQUIS-internal
    visibility: group                     # layouts default to group, see section 4
```

A layer map translates GDS layer/datatype numbers into materials and process steps, for example
`{1/0: {material: Ta, step: base_metal_etch}, 2/0: {material: Al, step: junction_evap_1}}`. Without
it a GDS file is only geometry. With it the viewer can label layers and the build can compute areas per
material. **A layout is only useful in Q-Vault with its layer map and its cell-to-device mapping.**

## 3. Device images from papers

Images come from the local Zotero PDFs that `import_zotero.py pdf <citekey>` already finds. However,
the limit is copyright, not tooling. A schematic in a paper belongs to the publisher unless the paper
is openly licensed, so Q-Vault can use every figure internally but can only publish some of them.

| Paper license | Examples in the seed | Store the image | Publish it |
| --- | --- | --- | --- |
| CC BY | Nat. Commun., npj Quantum Inf., PRX Quantum, Phys. Rev. Research, many arXiv | yes | yes, with attribution |
| arXiv default (non-exclusive distribution) | most arXiv-only seed papers | yes | no, link to the figure |
| Publisher, all rights reserved | PRL, APL, Phys. Rev. Applied, Science (most) | yes | no, link to the figure |

The plan has four steps.

1. **Record the license per source.** Crossref returns a `license` list for each DOI, and the arXiv
   listing shows each preprint's license. Therefore `sync_bib.py` can fill a `qv_license` field at no
   extra cost.
2. **Record the schematic location for every device**, for example `schematic: Fig. 1a`, even where the
   image cannot be published. A reference with a link to the publisher's figure page is always allowed.
3. **Extract crops** with a small `scripts/figures.py` that renders a page region at 300 dpi from the
   local PDF (pypdfium2, Apache-licensed, rather than PyMuPDF, which is AGPL). Claude proposes the page
   and box after reading the paper. A person confirms the crop in the pull request.
4. **Gate visibility in `validate.py`.** An asset with `visibility: public` must carry an open license
   and an attribution line. As a result, a non-open figure cannot reach a public release by accident.

An optional later step is a standard Q-Vault device diagram drawn from the structured fields (pad
geometry, junction type, materials). Such diagrams are Q-Vault's own work, so they can always be
published, and they look the same across papers. **Store every schematic, publish only the openly
licensed ones, and always link to the original.**

## 4. GDS layouts

Layouts will come mostly from MARQUIS groups (Stream B), plus the few papers that share designs on
Zenodo or GitHub. Q-Vault never creates or edits a layout for a literature device. It stores the
original file unchanged and derives everything else from it.

### Ingestion (`scripts/gds.py add <file> --citekey|--chip ...`)

* Hash the file, copy it into the asset store, and write the asset entry with its layer map.
* Read it with gdstk (Boost license, fast, pure Python install) and record a summary in the build, not
  in L0. The summary has cells, bounding box, polygon count, and area per layer and per material.
* Optionally, compute design-level geometry such as pad gap and junction overlap area from labeled
  cells. These are stored as design values with `statistic: design`, never as measurements.

### Rendering, from small to large

| Layout size | Render | Viewer |
| --- | --- | --- |
| One device cell, under about 50k polygons | per-layer SVG or polygon JSON from gdstk | interactive canvas with pan, zoom and layer toggles |
| Full chip | PNG tile pyramid rendered by KLayout in batch mode | deep-zoom viewer (OpenSeadragon, BSD), like a map |
| Wafer or reticle | the same tiles plus a cell index | the same, with search by cell name |

The viewer is a static page, built in the same style as the ENGS 23 demos (one self-contained HTML file
per view, Dartmouth green, no server). Clicking a device cell opens its device card with the coherence
numbers that belong to it. Conversely, a device card shows the layout cell next to the paper's
schematic.

### Visibility

Layouts are design IP for the groups that make them. Therefore the default is `visibility: group`, and a
layout moves to `marquis` or `public` only when its owner says so. The 12-month embargo proposed for
MARQUIS data would apply to layouts as well.

## 5. Asset storage

The asset store is a folder of files named by their SHA-256 (`sha256/ab/abcdef....gds`), so a file can
never be overwritten and duplicates are free. Where that folder lives is open decision 4 in
`HANDOFF.md`. The options compare as follows.

| Option | For | Against |
| --- | --- | --- |
| Dartmouth research storage (the `jumbo` share) plus a mirror | already exists, large, backed up, no per-GB cost | not reachable from GitHub CI or the public |
| DVC with the share as remote | standard tool, `dvc pull` restores everything | one more tool for contributors |
| git-lfs on GitHub | simplest for contributors | storage and bandwidth quotas, poor fit for large GDS |
| Zenodo per release | DOI, permanent, public | public assets only, release snapshots only |

The recommended start is a plain content-addressed folder on the research share, managed by a small
`scripts/assets.py` (add, verify, fetch), with Zenodo archiving public assets at each release. DVC can
be added later without changing any record, because records refer to hashes, not paths. **Choose
hash-addressed records now and the storage backend can change later at no cost.**

## 6. Build and views

`build.py` grows from CSVs to a full build directory.

* `qvault.sqlite` gains `assets`, `layouts` and `layout_layers` tables.
* `renders/` holds thumbnails, crops, SVGs and tile pyramids, regenerated from the asset store.
* `site/` holds the static explorer. It has a filterable table, device cards (schematic, layout cell,
  numbers with provenance), a T1 or Q versus year and material plot, and the GDS viewer.

For browsing and a JSON API before a custom API exists, Datasette can serve `qvault.sqlite` directly
with faceted search and a read-only SQL box, with no code. Each build produces one public site
(public assets only) and one MARQUIS site (marquis and public), behind Dartmouth login.

## 7. Phases

| Phase | Deliverable | Depends on |
| --- | --- | --- |
| 0, now | Seed, Zotero intake, citation sync | done or running |
| 1 | Asset schema and validator rules, `assets.py`, `qv_license` in `sync_bib.py`, `figures.py`, schematic crops for the 49 seed sources | storage decision (a folder on the share is enough to start) |
| 2 | Layer-map schema, `gds.py` (ingest, summary, SVG render), single-cell viewer prototype using a FitzLab layout as test data | one real GDS and its layer map |
| 3 | Build to SQLite with assets, static explorer with device cards, Datasette instance, tile viewer for full chips | phases 1 and 2 |
| 4 | Process, Chip and Setup entities, Stream B HDF5 import, chip-level layouts linked to cooldowns | MARQUIS testbed export format |

## 8. Decisions needed

1. **Asset storage location.** A content-addressed folder on the research share is proposed for now.
2. **Figure policy.** Store all schematics internally and publish only CC BY ones, as proposed above, or
   store only open ones.
3. **Default layout visibility.** `group` is proposed.
4. **Test layout.** One FitzLab GDS file and its layer map, to build and test the viewer against.
5. **Standard diagrams.** Whether Q-Vault should draw its own uniform device diagrams later.
