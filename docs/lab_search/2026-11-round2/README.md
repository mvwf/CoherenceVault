# Lab search, round 2 (2026-11-09)

The second round of lab searches after PR #76. Each file lists one lab's experimental papers with the PI as last
author that report measured coherence or loss of a described device, checked against what Coherence Vault already holds.
A search agent wrote each table from the arXiv API record (last author confirmed) and the abstract. No full text was
read at this stage, so "medium" rows and every borderline call are checked at intake.

| lab | file | candidates | borderline |
|---|---|---|---|
| Oliver (MIT / Lincoln Lab) | oliver.md | 31 | 35 |
| Pop (KIT) | pop.md | 20 | 10 |
| Plourde (Syracuse) | plourde.md | 11 | 5 |
| Nakamura (RIKEN / Tokyo) | nakamura.md | 10 | 26 |
| Manucharyan (Maryland / EPFL) | manucharyan.md | 9 | 8 |
| McDermott (Wisconsin) | mcdermott.md | 9 | 4 |
| Wallraff (ETH) | wallraff.md | 7 | 21 |
| DiCarlo (QuTech) | dicarlo.md | 5 | 27 |
| **total** | | **102** | **136** |

The `IDS` block at the end of each file holds the candidate arXiv IDs. They are queued into `bib/candidates.bib` with
`scripts/suggest.py` (note "Lab round 2: <lab>"), then read by intake workers following `docs/INTAKE_PASS.md`.
Borderline papers (coherence tables only in a supplement, joint senior authorship, NEC-era papers with Tsai last) are
not queued until someone decides on them.

The arXiv API rate-limited the parallel searches, so some group-member queries did not finish; the
broad surname queries cover papers with the PI as an author. A few known papers have no arXiv version and cannot be
added under the open-sources rule (for example Sendelbach 2009, Storz 2023).
