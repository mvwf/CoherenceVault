# Ioan M. Pop lab (KIT) candidate search

Scope: I ran arXiv API queries `au:Pop_I_M` (25 hits), `au:Pop_Ioan` (62), `au:"Ioan M. Pop"` (50) and a broad
`au:Pop AND (cat:cond-mat.supr-con OR quant-ph OR cond-mat.mes-hall OR physics.app-ph OR physics.ins-det)` (195 hits,
many of them Eric Pop or other unrelated Pops). After merging the queries I found no further Pop-last papers. Sweeps by
group-member names were blocked by arXiv 429 rate limiting, so the broad surname-plus-category query was used in
their place. Every row's last author comes from the API record. Pop-first-author papers from his Grenoble PhD and
Yale postdoc (Guichard, Devoret and Hekking as last author) are excluded. So are theory papers (1712.08630,
1712.07605) and amplifier-only papers with no coherence or loss data (1909.08037, 2403.10669, 2601.00078). Papers
omitted because they are already in `existing_all.tsv`: 1911.02333 (winkel2019implementation),
2204.00499 (spiecker2022two), 2510.19769 (nambisan2025quantum), and 2502.17247 (dhundhwal2025high, Reisinger last,
Pop second-to-last). Device and number claims come from the arXiv abstracts plus knowledge of the lab. Rows marked
medium need a check of the full text.

## Candidates

| arXiv ID (version) | v1 year | First author | Last author(s) | Title | Device type(s) | Why it qualifies (which numbers) | Confidence |
|---|---|---|---|---|---|---|---|
| 1706.06424v1 | 2017 | Lukas Grünhaupt | Ioan M. Pop | An argon ion beam milling process for native AlOx layers enabling coherent superconducting contacts | grAl / Al lumped resonators with milled contacts | Qi of resonators with and without milled contacts (contact loss) | high |
| 1802.01858v2 | 2018 | Lukas Grünhaupt | Ioan M. Pop | Quasiparticle dynamics in granular aluminum close to the superconductor to insulator transition | grAl microwave resonators | Qi vs power, quasiparticle relaxation times, QP bursts | high |
| 1802.01859v2 | 2018 | N. Maleeva | I. M. Pop | Circuit Quantum Electrodynamics of Granular Aluminum Resonators | grAl resonators (3D waveguide) | Single-photon Qi, Kerr nonlinearity, loss vs resistivity | high |
| 1809.10646v1 | 2018 | Lukas Grünhaupt | Ioan M. Pop | Granular aluminum: A superconducting material for high impedance quantum circuits | fluxonium with grAl superinductor | Qubit T1, T2 (Ramsey/echo) | high |
| 1810.12341v2 | 2018 | Francesco Valenti | Ioan M. Pop | Interplay between kinetic inductance, non-linearity and quasiparticle dynamics in granular aluminum MKIDs | grAl MKID resonators | Qi, quasiparticle recombination/relaxation times | medium |
| 1908.04257v3 | 2019 | Fabio Henriques | Ioan M. Pop | Phonon traps reduce the quasiparticle density in superconducting circuits | grAl resonators with/without Cu phonon traps | Qi, QP density, QP burst rates | high |
| 2005.02286v1 | 2020 | Laura Cardani | Ioan M. Pop | Reducing the impact of radioactivity on quantum circuits in a deep-underground facility | grAl resonators (Gran Sasso vs surface) | QP burst rates, Qi / frequency-shift loss above vs below ground | high |
| 2009.14785v2 | 2020 | Daria Gusenkova | Ioan M. Pop | Quantum non-demolition dispersive readout of a superconducting artificial atom using large photon numbers | grAl fluxonium | Qubit transition rates (T1) vs readout photon number, coherence | high |
| 2201.09779v1 | 2022 | Daria Gusenkova | Ioan M. Pop | Operating in a deep underground facility improves the locking of gradiometric fluxonium qubits at the sweet spots | gradiometric grAl fluxonium | Fluxon-parity lifetimes; qubit coherence at locked sweet spots (check table) | medium |
| 2202.01776v2 | 2022 | D. Rieger | I. M. Pop | Gralmonium: Granular Aluminum Nano-Junction Fluxonium Qubit | gralmonium (grAl nanojunction fluxonium) | Qubit T1, T2, junction-induced fluctuations | high |
| 2306.04112v2 | 2023 | Francesco Valenti | Ioan M. Pop | Hydrogen crystals reduce dissipation in superconducting resonators | grAl / Al resonators coated with solid H2 | Qi before/after H2 deposition, TLS loss | high |
| 2307.06900v3 | 2023 | Martin Spiecker | Ioan M. Pop | Solomon equations for qubit and two-level systems: Insights into non-Poissonian quantum jumps | fluxonium coupled to TLS bath | Measured power-law relaxation of a fluxonium, TLS lifetimes (theory plus a measurement) | medium |
| 2407.16342v2 | 2024 | Simon Geisert | Ioan M. Pop | Pure kinetic inductance coupling for cQED with flux qubits | generalized flux qubits with grAl kinetic coupling | Readout fidelity; qubit T1/T2 for several flux-qubit regimes (check table) | medium |
| 2410.01053v1 | 2024 | Patrick Paluch | Ioan M. Pop | Thermalization of a flexible microwave stripline measured by a superconducting qubit | fluxonium | Decoherence rate leading to residual photon number < 3.5e-3, thermalization time | high |
| 2501.03661v2 | 2025 | S. Günzler | I. M. Pop | Spin Environment of a Superconducting Qubit in High Magnetic Fields | gralmonium in fields > 1 T | Qubit T1/T2 vs magnetic field, spin-ensemble-limited loss | high |
| 2502.19927v2 | 2025 | Soeren Ihssen | Ioan M. Pop | Low crosstalk modular flip-chip architecture for coupled superconducting qubits | three coupled generalized flux qubits (flip-chip) | Qubit coherence per chip (check table), crosstalk | medium |
| 2505.04902v1 | 2025 | Francesco Valenti | Ioan M. Pop | The spatial correlation of radiation-induced errors in superconducting devices decays over a millimeter | six multiplexed grAl resonators | Radiation-induced QP burst responses, decay length (loss events; check for Qi) | medium |
| 2505.08769v2 | 2025 | Denis Bénâtre | Ioan M. Pop | Simultaneous sweet-spot locking of gradiometric fluxonium qubits | gradiometric fluxonium array | Qubit coherence at locked sweet spots (check table) | medium |
| 2603.11889v1 | 2026 | Nicolas Gosling | Ioan M. Pop | Probing the memory of a superconducting qubit environment | superconducting qubit + long-lived TLSs | Quantum-jump statistics, qubit T1, TLS lifetimes | high |
| 2610.21853v1 | 2026 | Mathieu Féchant | Ioan M. Pop | Superconducting circuits host two-level systems with lifetimes exceeding one second | flux-tunable transmons | TLS lifetimes (> 1 s), qubit T1 | high |

## Borderline

| arXiv ID (version) | v1 year | First author | Last author(s) | Title | Reason |
|---|---|---|---|---|---|
| 2209.03036v2 | 2022 | D. Rieger | I. M. Pop | Fano Interference in Microwave Resonator Measurements | A methods paper on systematic error in Qi. The resonator Qi numbers are illustrative; arXiv version |
| 2302.09192v3 | 2023 | Dennis Willsch | Ioan M. Pop | Observation of Josephson Harmonics in Tunnel Junctions | Transmon spectroscopy. Any coherence data is supplement only; the supplement is in the arXiv version |
| 2505.00674v2 | 2025 | Mathieu Féchant | Ioan M. Pop | Offset Charge Dependence of Measurement-Induced Transitions in Transmons | A readout/ionization paper. Device T1/T2 is likely only in the supplement; the supplement is on arXiv |
| 2609.15604v2 | 2026 | Simon Geisert | Ioan M. Pop | Parametric two-qubit gates via Landau-Zener interference | A gate paper. The device coherence table, if any, is likely in the supplement, which is on arXiv |
| 2006.05171v2 | 2020 | K. Borisov | W. Wernsdorfer (Pop second-to-last) | Superconducting granular aluminum resonators resilient to magnetic fields up to 1 Tesla | Single-photon Qi > 1e5 up to 1 T; likely joint Pop/Wernsdorfer senior authorship |
| 2506.07761v1 | 2025 | Mahya Khorramshahi | Thomas Reisinger (Pop second-to-last) | High Impedance Granular Aluminum Ring Resonators | Qi around 1e5 single-photon; possibly joint senior (Reisinger/Pop) |
| 2507.17005v2 | 2025 | Roudy Hanna | Peter Schüffelgen (Pop second-to-last) | On-chip stencil lithography for superconducting qubits | Qubit coherence of stencil-mask junctions; possibly joint senior |
| 2409.07612v3 | 2024 | Desislava G. Atanasova | Gerhard Kirchmair (Pop second-to-last) | In-situ tunable interaction with an invertible sign between a fluxonium and a post cavity | Fluxonium/cavity coherence probably reported; Kirchmair lab lead |
| 2502.07605v1 | 2025 | S. Günzler | W. Wernsdorfer (Pop second-to-last) | Kinetic inductance coupling for circuit QED with spins | grAl resonator with a molecular spin ensemble; resonator Qi possibly reported; spin-focused |
| 1706.04172v2 | 2017 | P. R. Muppalla | G. Kirchmair (Pop second-to-last) | Bistability in a Mesoscopic Josephson Junction Array Resonator | JJ-array resonator nonlinearity; Kirchmair lab lead |

```
IDS
1706.06424 Pop
1802.01858 Pop
1802.01859 Pop
1809.10646 Pop
1810.12341 Pop
1908.04257 Pop
2005.02286 Pop
2009.14785 Pop
2201.09779 Pop
2202.01776 Pop
2306.04112 Pop
2307.06900 Pop
2407.16342 Pop
2410.01053 Pop
2501.03661 Pop
2502.19927 Pop
2505.04902 Pop
2505.08769 Pop
2603.11889 Pop
2610.21853 Pop
```
