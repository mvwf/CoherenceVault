# schema

This folder defines what a record may contain. `scripts/validate.py` checks every record against it, so a typo or an unknown word fails the check instead of entering the database.

| File | What it holds |
|---|---|
| [`schema.md`](schema.md) | The record format, field by field, with examples |
| [`vocab.yaml`](vocab.yaml) | The allowed words: device types, quantities (T1, T2E, Qi, tan_delta and others), statistics (best, median, mean and others), tiers, measurement conditions, series kinds and fabrication attributes |

**To use a word that is not in `vocab.yaml` yet, add it there in the same pull request and say why.** A shared vocabulary is what lets a query such as "all T1 medians of tantalum transmons" find every matching number.
