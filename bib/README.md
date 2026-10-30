# bib

This folder holds the bibliography, in BibTeX, so that it can be imported straight into Zotero or a LaTeX document.

| File | What it holds |
|---|---|
| [`qvault.bib`](qvault.bib) | One entry for each curated paper. The citekey links the entry to its record `data/sources/<citekey>.yaml` |
| `candidates.bib` | The intake queue: papers that were suggested but not yet read. Their citekeys are provisional. The file appears with the first suggestion |

Besides the usual fields, each entry has `qv_*` fields that track its provenance. They record the paper's status (published or preprint), which version the numbers were read from, the latest arXiv version, whether the citation was checked against Crossref, and who suggested the paper.

**A citekey is never renamed once a paper is curated, because every record, table and log refers to it.**

`scripts/sync_bib.py` checks each entry against doi.org and arXiv, and notes when a preprint has been published or has a newer version.
