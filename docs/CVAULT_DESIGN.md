# Coherence Vault overview and data plan

Mirror of the design document drafted on 2026-10-29 (live version: [Coherence Vault Overview and Data Plan](https://claude.ai/artifact/PjJHtWyAqyCs2HhTULeHpc)).
Source proposal: *QLCI MARQUIS Project Description and References* (2025-09-17), kept in the lab
Google Drive at `FitzLab/Coherence Vault/proposal/`.

## 1. The proposal in brief

The MARQUIS proposal (Manufacturable and Resilient superconducting QUantum Information Systems,
Princeton lead, Director Nathalie de Leon) argues that the Al/AlOx Josephson junction is now the main
bottleneck for scalable superconducting processors. Recent materials work, most notably tantalum base
layers and hydrocarbon removal, has pushed transmon T1 and T2 toward and past 1 ms. As a result, the
junction is the dominant remaining source of loss, drift, and device-to-device variation. Because the
institute proposes to replace that junction, it needs a way to compare devices fairly across labs,
materials, and time. **Coherence Vault is the piece of MARQUIS that makes those comparisons possible.**

| Section | What it argues | Key numbers or targets |
| --- | --- | --- |
| B. Overview | Al/AlOx junctions limit coherence and parameter spread. Semiconductor know-how (epitaxy, CMP, ALD, ALE) can fix this, as it once fixed the SiO2/Si interface. | Al/AlOx stack essentially unchanged for over 25 years |
| C. Intellectual merit | Roughly half of Google's logical error budget is coherence. Halving physical error improves a d = 27 code by about 10^4. Spread matters as much as the best device. | Ic spread 10% (academic) and 3% (industry). T1 varies more than 3x between the 10th and 90th percentile on industrial chips. A 1% dropout rate can break QEC. |
| RC1. Junction materials | Replace Al/AlOx with crystalline, chemically resilient, low barrier height stacks. Candidate barriers are sapphire, Ta2O5, ZrO2, and Si fins. Electrodes are Ta and Al. Fabrication uses inorganic masks, trilayers, and Damascene CMP. | Nb/Zr/ZrOx/Nb barrier of 2.3 nm width and about 0.3 eV height from Simmons fits |
| RC2a. Benchmarking | Track frequency and coherence in time and space. Use BCTDS as a fast TLS proxy, offset-charge-sensitive transmons for quasiparticles, and harmonic tests of the current-phase relation. Correlate materials data with device data using ML. | TLS density, loss tangent, drift, noise spectral density |
| RC2b. Testbeds | Matched dilution refrigerator testbeds at Princeton and Cornell, 10 million Q qubits as canaries, opened to outside users. | Purcell limit above 10 ms. Residual readout photons below 0.1%. Resonator Q above 10^8. |
| RC2c. Coherence Vault | Open database and API linking fabrication metadata to device performance, hosted at Dartmouth and led by Fitzpatrick. | Scaffold in Year 1 from published data. Public in Year 3. |
| RC3. Scale-up | Move the Princeton Ta process and then a new junction to MIT 200 mm and NY CREATES 300 mm. 16 to 25 qubit processors and cryogenic wafer probing. | Testing throughput 10x higher. Cryo-CMOS below 1 mW per qubit. |
| E to G. Broader impacts | QCURE, QURIP, VR cleanroom modules, and hackathons all draw on Coherence Vault. | QCURE models reach 400 or more students per semester |
| H and J. Plan and milestones | 10x lower TLS spectral density and 10x lower static and temporal variability of coherence. | T1 and T2 above 1 ms at 99.5% cross-wafer yield. Temporal variation below 10%. Gates at 99.99% or better. Frequency targeting within 0.2%. |

Taken together, the proposal frames every research challenge around distributions rather than hero
devices. Consequently, Coherence Vault must store means, spreads, and time series of T1, T2, and junction
parameters, each tied to how the device was made and how it was measured. **Coherence Vault has to record the
full context of a measurement, not just the best number in an abstract.**

## 2. What Coherence Vault is

Coherence Vault is an open, curated database and API that links how a superconducting device was made to how
it performed and how that performance was measured. Today these three pieces of information live in
different places, so two reported values of "T1 = 300 us" can mean very different things.
**Coherence Vault turns scattered coherence claims into comparable, queryable records.**

For a transmon the relaxation rate is a sum of loss channels weighted by participation,

```
1/T1 = omega * sum_i p_i tan(delta_i) + Gamma_qp + Gamma_rad + Gamma_Purcell + ...
```

so a coherence number is only interpretable alongside the geometry (which sets p_i), the materials and
processing (which set tan(delta_i)), and the measurement environment (which sets the extrinsic terms).
Coherence Vault stores all three, and stores Q = 2 pi f T1 alongside T1 so devices at different frequencies can
be compared. **Every record carries the context needed to invert a coherence number back toward its
physical causes.**

## 3. Goals

| Goal (from RC2c) | What Coherence Vault must support | Success test |
| --- | --- | --- |
| Benchmark materials and devices across platforms | Normalized T1, T2, Q with uncertainty and spread, filterable by material, substrate, junction, lab | Plot median Q versus base metal for all transmons since 2020 with one API call |
| Optimize recipes from empirical trends | Fabrication steps as ordered, structured process records | Compare devices that differ by one process step |
| Correlate material properties with coherence | Materials characterization linked to the same sample | Return T1 alongside oxide thickness or TLS density for one wafer |
| Validate new strategies | Time series and ensemble data | Compute temporal variation of T1 against the under-10% target |

**Success means the MARQUIS headline targets can be checked directly from Coherence Vault queries.**

## 4. Data organization

A coherence number is the leaf of a tree. A paper reports measurements on devices, devices sit on chips,
chips come from a process, and every measurement is taken in a setup. **Store the tree, publish the flat
view.** Core entities are Source, Process, Chip, Junction, Device, Setup, Measurement, and
Characterization. The seed repository implements Source, Device, and Measurement now (see
`schema/schema.md`), with Process, Chip, Setup, and Characterization to be added as MARQUIS data arrives.

Every value carries a statistic type (best, median, mean, time series) and a provenance tier (A raw
data, B full text, C digitized figure, D abstract). **Provenance tiers let Coherence Vault grow quickly from
abstracts while flagging which numbers are safe for quantitative fits.**

## 5. Two data streams

* **Stream A, published literature.** Discover (arXiv and journal feeds, citation crawl), triage (rules
  plus LLM classifier), extract (LLM fills the schema, figures digitized), and curator verification
  through a pull request. Literature records are Tier B to D, and upgrade to A when authors share raw data.
* **Stream B, MARQUIS groups and testbeds.** A Coherence Vault chip ID (QR code) at dicing links the fab traveler
  to every cooldown. Testbeds export HDF5 with a standard metadata header, so data arrives at Tier A.
  Visibility goes from group to MARQUIS to public, with a default 12-month embargo proposed to the EC.

Both pass the same validation gate (units, T2 <= 2 T1, Q = 2 pi f T1, statistic and tier present).
**Records that fail a physics check are held for a human rather than silently corrected.**

## 6. Contribution and incentives

Upload paths from lowest to highest effort are: claim a scraped paper by DOI, fill a spreadsheet
template, call the Python client, use a measurement-framework plugin, and automatic testbed export.
The required core fits on one line (device type, base metal, substrate, junction, frequency, one
coherence value, statistic). Incentives are an instant "compare my device" percentile, dataset DOIs,
NSF data-sharing compliance, visibility on benchmark plots, embargo control, testbed reciprocity, and
credit in hackathon and QCURE outputs. **Make the first upload cheap and the first reward instant.**

## 7. Querying

Three levels share one filter language and one versioned snapshot. A web explorer for browsing, a
plain-language box that shows the generated filter before it runs, and a REST API plus Python client
(pandas) and read-only SQL for computation. Until the API exists, `data/build/cvault.sqlite` and the
CSVs in `data/build/` serve the same role.

## 8. Bibliography and version tracking

The `.bib` file is a first-class part of Coherence Vault. Each work has one entry whose standard fields describe
the published version and whose `eprint` holds the arXiv ID. `qv_*` fields log which exact version each
number came from, whether it was checked against the published version, and how trustworthy the
bibliographic metadata is. Because preprint numbers sometimes change in review, Coherence Vault never overwrites
a value. It supersedes it and logs the change. **Every number traces to a specific version of a specific
source, and to the place in that source where it appears.**

## 9. Repository, redundancy and handoff

The canonical copy is the git repository `github.com/mvwf/MARQUIS_Q_VAULT`. Git gives redundancy because
every clone is a full copy with history. The plan is three copies with different jobs: the GitHub remote
(canonical), the lab-server clone where Claude Code works, and DOI-archived releases (Zenodo GitHub
integration or Dartmouth eCommons) for long-term preservation. A nightly `git bundle` can also be
copied to Google Drive. The live repository should not sit inside a Google Drive sync folder, because
sync can corrupt `.git`. Large raw data (HDF5) stays out of git, in git-lfs or DVC pointing at Dartmouth
research storage.

## 10. Roadmap

| When | Milestone |
| --- | --- |
| Now | Seed of 49 literature sources committed. Run `sync_bib.py` on the lab server to verify all citations. |
| Next month | Clear the `vor_queue.csv` tasks. Re-extract Tier D records from full text. Human-verify the seed. |
| Year 1 | Literature scaffold of several hundred sources via the Stream A pipeline. Add Process, Chip and Setup entities. First QCURE pilot on the flat view. |
| Years 2 to 3 | Stream B from the Princeton and Cornell testbeds. Web explorer and API. Public release with DOI (proposal milestone, Year 3). |
| Years 3 to 6 | Contribution tools, hackathons, ML surrogate models on the combined dataset. |
