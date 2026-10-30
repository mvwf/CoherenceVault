# logs

This folder records what has been done and what is left to do. Each file is a CSV that GitHub shows as a table.

**To see what needs doing next, open [`vor_queue.csv`](vor_queue.csv).**

| File | What it holds | Written by |
|---|---|---|
| [`vor_queue.csv`](vor_queue.csv) | The to-do list, one task per row (see below) | `scripts/vor_queue.py`, regenerated on every change |
| [`curation_log.csv`](curation_log.csv) | Who curated which paper, when, from which version and at which tier | curators, one row per curation step |
| [`version_log.csv`](version_log.csv) | Every value that changed, with its old and new value and the reason, for example a number that differs between the arXiv and journal versions | curators and `scripts/sync_bib.py` |
| [`zotero_candidates.csv`](zotero_candidates.csv) | Papers found in the lab's Zotero library, scored for relevance, with an include mark set by a person | `scripts/import_zotero.py` |

## Tasks in the to-do list

| Task | Meaning |
|---|---|
| `new_source` | A suggested paper waits to be read |
| `human_verify` | A person should check the record's numbers against the paper |
| `check_vor` | The numbers came from a preprint, so they should be compared with the published version |
| `newer_arxiv` | arXiv has a newer version than the one the numbers came from |
| `full_text` | Only the abstract was read (Tier D), so the full text should be read |
| `digitize` | A figure holds data worth digitizing |
| `qualitative` | The paper has no numbers yet, only qualitative statements |
