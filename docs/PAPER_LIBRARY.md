# The paper library

Q-Vault reads the real papers, preferably the published version, and stores only facts from them: numbers,
process steps and where in the paper each one is. The PDFs themselves are kept in a lab folder outside git.
This page says how the library works and which rules keep it on the right side of copyright.

## Where things are

* **The PDFs** are in `/mnt/jumbo/fitzlab/papers/qvault/<citekey>/` (change it with `$QVAULT_LIBRARY`). Only the
  lab group can read the folder. The files are named by kind: `vor.pdf` (published version of record),
  `vor_supplement.pdf`, `aam.pdf` (accepted manuscript), `arxiv_v2.pdf`, `arxiv_v2_supplement.pdf`.
* **The manifest** is `logs/library_manifest.csv`, and it is committed. It lists every file with its kind,
  version, SHA-256 hash, page count, the DOI or arXiv stamp found inside it, its license and where it came
  from. It holds no text from the papers.
* **The tool** is `scripts/library.py` (`ingest`, `add`, `fetch-oa`, `check`, `status`, `path`).

## Adding papers

1. **Open-access copies**, which anyone may download, are fetched by
   `python scripts/library.py fetch-oa [citekeys]`. It downloads the latest arXiv version, and the published
   version only when OpenAlex lists a copy under a Creative Commons license. It sends no email address or
   login anywhere.
2. **Paywalled published versions** are added by a person who has access, through Zotero. In Zotero, with
   Dartmouth access, let Zotero fetch the PDFs of the Q-Vault collection. Then right-click the collection, choose
   Export Collection, select BibTeX and tick **Export Files**. Copy the exported folder to the lab share
   and run `python scripts/library.py ingest <folder>/<name>.bib --dry-run`, then again without `--dry-run`.
   Each PDF is matched to a record by DOI, arXiv ID or title, and classified by what it contains.
3. **One file by hand:** `python scripts/library.py add <citekey> <pdf> [--kind vor_supplement --version VoR]`.

## How the version is checked

Every file is classified from its own first pages, not from its file name. arXiv stamps its PDFs with
`arXiv:ID vN`, so a preprint's exact version is read from the stamp. A file counts as the published version
only when the DOI printed inside it is the record's DOI. A file whose DOI belongs to another work is refused.
A supplement without a printed DOI, or a file with neither a DOI nor a stamp, is added with a `check` note
for a person to confirm. `python scripts/library.py check` re-hashes every file and repeats the DOI check,
so a replaced or corrupted file is caught. `scripts/vor_queue.py` says, for every `check_vor` task, whether
the published version is in the library yet.

So a number read from `vor.pdf` can carry `source_version: VoR` with confidence, and anyone with the
same file can confirm it is the same one by its hash.

## Copyright rules

These rules keep the library to what the university's licenses and copyright law allow. They are not legal
advice. For anything outside them, ask the Dartmouth Library's copyright and scholarly communication staff.

1. **Never commit a PDF, figure image or page render to the repository.** The repository and the website
   are public. `.gitignore` excludes PDFs, and CI fails if one is ever committed.
2. **Never put paper content on the website.** The website shows numbers, process facts, locations and
   links to the DOI and arXiv. Its figures and diagrams are drawn from the stored numbers, never copied.
3. **Paywalled PDFs come only through a person's own access, at a person's pace** (Zotero, a browser).
   Scripts never download through the university proxy or a subscription. Systematic bulk downloading
   is what publisher licenses most often forbid, and it can get the university's access suspended.
4. **The library is for the lab.** Members of the licensed institution may read it. Do not share its paywalled
   files with collaborators at other institutions. Send them the DOI instead, since they have their own access.
5. **Facts and short locations are fine to store.** A coherence time, a film thickness, a process step, a
   table or figure number. Do not store long verbatim passages, keep notes to a sentence of the paper's
   words at most.
6. **Open licenses are recorded.** `fetch-oa` records the license of a published copy (for example `cc-by`).
   Only a CC-BY figure could ever be shown with attribution, and nothing does so today.
