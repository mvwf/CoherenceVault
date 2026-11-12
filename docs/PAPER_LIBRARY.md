# The paper library

Coherence Vault reads the real papers, preferably the published version, and stores only facts from them: numbers,
process steps and where in the paper each one is. The PDFs themselves are kept in a lab folder outside git.
This page says how the library works and which rules keep it on the right side of copyright.

## Where things are

* **The PDFs** are in `/mnt/jumbo/fitzlab/papers/qvault/<citekey>/` (change it with `$CVAULT_LIBRARY`). Only the
  lab group can read the folder. The files are named by kind: `vor.pdf` (published version of record),
  `vor_supplement.pdf`, `aam.pdf` (accepted manuscript), `arxiv_v2.pdf`, `arxiv_v2_supplement.pdf`.
* **The manifest** is `logs/library_manifest.csv`, and it is committed. It lists every file with its kind,
  version, SHA-256 hash, page count, the DOI or arXiv stamp found inside it, its license and where it came
  from. It holds no text from the papers.
* **The tool** is `scripts/library.py` (`fetch-oa`, `add`, `check`, `status`, `path`).

## Adding papers

Only open sources go in: arXiv versions, and published versions under a Creative Commons license
(`CLAUDE.md` rule 7). A paywalled published version is never added, read or used, even when someone has
access to it.

1. `python scripts/library.py fetch-oa [citekeys]` downloads the latest arXiv version, and the published
   version only when OpenAlex lists a copy under a Creative Commons license. It sends no email address or
   login anywhere.
2. One open file by hand, for example an openly licensed supplement:
   `python scripts/library.py add <citekey> <pdf> --kind vor_supplement --version VoR --license cc-by`.
   A published or accepted version without `--license cc-...` is refused.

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

These rules keep Coherence Vault to open material. They are not legal advice. For anything outside them, ask the
Dartmouth Library's copyright and scholarly communication staff.

1. **Open sources only.** Content comes from arXiv versions and Creative Commons published versions. A
   published version without an open license is not read, so its facts never enter Coherence Vault. Such a record
   keeps `qv_vor_checked = {no}`, and the to-do list says it cannot be checked from open sources.
2. **Never commit a PDF, figure image or page render to the repository.** The website is public.
   `.gitignore` excludes PDFs, and CI fails if one is ever committed.
3. **Never put paper content on the website.** It shows numbers, process facts, locations and links to the
   DOI and arXiv. Its figures and diagrams are drawn from the stored numbers, never copied.
4. **Facts in your own words.** A coherence time, a film thickness, a process step, a table or figure
   number. Notes and details are written in your own words and never quote the paper.
5. **Licenses are recorded.** `fetch-oa` records the license of each published copy (for example `cc-by`).
   Scripts never download through institutional access.
