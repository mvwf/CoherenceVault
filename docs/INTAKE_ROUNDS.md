# Intake rounds: adding many papers with code doing the routine work

An intake round adds a batch of new papers. `scripts/intake_round.py` does everything except reading the papers, so the
people or agents who read spend their effort only on the numbers. Its working files live in `.intake/<round>/`, which
git ignores.

## The steps

```bash
python scripts/intake_round.py rank r6          # works Coherence Vault papers cite most that Coherence Vault lacks, with a fit score
python scripts/intake_round.py pick r6 -n 60    # writes .intake/r6/wave.txt from the ranking
#   edit wave.txt: delete theory, reviews, other platforms and papers with no coherence or loss data of their own
python scripts/intake_round.py queue r6         # adds the wave to bib/candidates.bib, records the deleted lines as declined
python scripts/intake_round.py prep r6          # batch files and prepared paper folders (scripts/intake_prep.py)
python scripts/intake_round.py brief r6 1       # the prompt for the reader of batch 1, one reader per batch
python scripts/intake_round.py status r6        # done, skipped and waiting per batch
python scripts/intake_round.py skip r6 KEY "No open version (rule 7)"   # a paper nobody can read
python scripts/intake_round.py rename OLD NEW   # a provisional key whose year is later than its arXiv version
python scripts/intake_round.py move r6          # finished entries into bib/cvault.bib, with qv_* fields and log rows
python scripts/intake_round.py finish           # repair, validate, citations, build, VoR queue, website data, unit tests
```

Readers follow `docs/INTAKE_QUICK.md`. Each writes `data/sources/<key>.yaml` and one log row per paper, and never
touches `bib/`, `schema/` or git. Their reviewer flags go into the pull request.

## Why it is fast

* **Ranking from data already on disk.** `rank` counts references in the OpenAlex cache that `scripts/citations.py`
  keeps, so finding the next papers costs one batched metadata request per 40 works.
* **Decisions are kept.** Lines deleted from a picked wave go to `logs/intake_declined.csv`, so a paper judged out of
  scope is never offered again.
* **No throttled lookups.** `suggest.py` asks OpenAlex for the arXiv copy of a published paper before it falls back to
  the arXiv search API, which rate-limits heavily. Queueing 22 papers took 9 seconds instead of about 30 minutes.
* **Code prepares every paper.** `intake_prep.py` downloads the open PDF, writes a digest of captions, tables and
  sentences with coherence numbers, a skeleton record and the log command. A reader opens single pages only when the
  digest is not enough. Readers used about 12 to 16 thousand tokens per paper in rounds 3 to 5.

**A round is now one human decision (which titles to keep) plus the reading itself.**
