# Q-Vault record schema

A Q-Vault record is one YAML file per source in `data/sources/<citekey>.yaml`. The bibliographic
facts about the source live only in `bib/qvault.bib` under the same citekey. Keeping them apart
means the citation can be corrected (for example when a preprint is published) without touching
any extracted numbers, and the numbers can be corrected without touching the citation.

## Source file

```yaml
citekey: place2020new            # must equal the file name and a key in bib/qvault.bib
institution: Princeton University
key_variable: Base metal Ta vs Nb # what the paper varied, in a few words
curation:
  source_read: Published full text (PMC)   # what was actually read
  source_version: VoR                      # VoR, or arXiv:XXXX.XXXXXvN
  tier: B                                  # A, B, C or D, see schema/vocab.yaml
  curated_by: Claude (seed batch, claude.ai session)
  curated_date: '2026-10-29'
  human_verified: false                    # set true only after a person checks every number
devices:
  - id: D1                                 # unique within this file
    type: transmon                         # schema/vocab.yaml device_types
    architecture: 2D
    base_metal: Ta
    base_metal_phase: alpha
    substrate: c-plane sapphire
    junction_stack: Al/AlOx/Al
    junction_method: Manhattan
    freq_GHz_min: 3.1
    freq_GHz_max: 5.5
    n_devices: 17
    notes: free text
measurements:
  - device: D1
    quantity: T1                           # schema/vocab.yaml quantities
    value: 0.36
    unit: ms
    statistic: best                        # schema/vocab.yaml statistics
    qualifier: '>'                         # optional, one of > < ~
    uncertainty: 0.01                      # optional, same unit as value
    data_location: Main text, Device 18    # where in the source the number is
    source_version: VoR                    # optional, defaults to curation.source_version
    status: current                        # optional, current (default) or superseded
    notes: free text
```

## Rules the validator enforces

* Required source keys are `citekey`, `curation`, `devices` and `measurements`.
* Required device keys are `id` and `type`.
* Required measurement keys are `device`, `quantity`, `value`, `unit`, `statistic` and `data_location`.
* Every quantity, unit, statistic, qualifier and tier must come from `schema/vocab.yaml`.
* A `bound` statistic must carry a qualifier.
* Physics check. For each device, the largest T2-type value (`T2R`, `T2E`, `T2CPMG`, `T2DD`, `T2`) with statistic `best`, `max_single` or `single` must not exceed twice the largest T1 with the same statistics, when both exist. A violation is an error.
* Consistency check. When a device has a single frequency and both T1 and Q with the same statistic, Q must match 2 pi f T1 within 25%. A mismatch is a warning.
* The tier in the YAML must match `qv_tier` in the `.bib` entry.

## Never overwrite a number

If a later version of a paper reports a different value, keep the old measurement and set its
`status: superseded`. Then add a new measurement with the new `source_version`, and log the change
in `logs/version_log.csv`. The history of a number is part of its provenance.
