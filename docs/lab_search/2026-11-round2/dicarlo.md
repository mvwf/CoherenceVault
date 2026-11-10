# DiCarlo lab (QuTech / TU Delft): candidate search

Scope: arXiv API queries `au:DiCarlo_L` (67 hits), `au:DiCarlo` (109), `au:"Leonardo DiCarlo"` (69), `au:Di_Carlo_L` (45),
`au:Marques_J_F` (7), plus one OR-sweep over long-time group members (Vallés-Sanclemente, Muthusubramanian, Bultink,
Ristè, Sagastizabal, Varbanov, Stavenga, Beekman, Veen, Finkel, Haider, Dickel, Marques, Deurloo, Bruno) restricted to
quant-ph / supr-con / mes-hall (59 hits). The member sweep found no extra DiCarlo-senior papers. After removing namesakes
(James J. DiCarlo, Antonio DiCarlo, ...), DiCarlo's Harvard/Stanford mesoscopic papers and his Yale postdoc papers
(Schoelkopf last), 34 superconducting papers with L. DiCarlo as last author remain. The last author of every row
below comes from the API record. Omitted because they are already in `existing_all.tsv`: 1502.04082 (bruno2015reducing)
and 1212.5459 (riste2012millisecond; the TSV has the DOI but no arXiv ID). Yale-era papers with DiCarlo as first
author (0903.2030, 1004.4324) are also already present, under Schoelkopf. Excluded as out of scope: 1508.01385
(review), 1612.08208 (architecture proposal), 1703.04136 and 2002.07119 (simulation/theory), 1907.04818 (pulse
distortion, no coherence focus), and 2304.09111 (JJ room-temperature conductance uniformity only, per the abstract).
Most of this lab's output is processor/QEC work in which device T1/T2 values appear only in a supplementary table.
Those papers are listed as borderline. Two papers have DiCarlo second-to-last with a Riverlane/theory last author.

## Candidates

| arXiv ID (version) | v1 year | First author | Last author(s) | Title | Device type(s) | Why it qualifies (which numbers) | Confidence |
|---|---|---|---|---|---|---|---|
| 1503.08483v1 | 2015 | G. de Lange | L. DiCarlo | Realization of microwave quantum circuits using hybrid superconducting-semiconducting nanowire Josephson elements | InAs-nanowire transmon (gatemon) in CPW cQED | New qubit type; T1, T2*, T2echo of nanowire transmons in main text | high |
| 1711.07961v1 | 2017 | F. Luthi | L. DiCarlo | Evolution of Nanowire Transmons and Their Quantum Coherence in Magnetic Field | InAs/Al nanowire transmons, NbTiN circuit | T1 and T2 vs in-plane magnetic field, device fabrication described | high |
| 2602.18388v2 | 2026 | G. R. Di Carlo | L. DiCarlo | Qubit error bursts in superconducting quantum processors of Quantum Inspire: quasiparticle pumping and anomalous time dependence | 5- and 7-transmon processors (Dolan vs Manhattan JJ) | Burst rates and durations, quasiparticle recovery times, T1-type error statistics per device and refrigerator | high |
| 1207.2944v1 | 2012 | D. Ristè | L. DiCarlo | Feedback control of a solid-state qubit using high-fidelity projective measurement | 3D transmon in Al cavity | T1, T2* and residual excited-state population (16%) of the 3D transmon in main text | medium |
| 1204.2479v1 | 2012 | D. Ristè | L. DiCarlo | Initialization by measurement of a two-qubit superconducting circuit | Two transmons in 3D cavity | Per-qubit residual excitation (4.7%) and coherence parameters of the 3D two-transmon device | medium |

## Borderline

| arXiv ID (version) | v1 year | First author | Last author(s) | Title | Device type(s) | Reason | Supplement on arXiv? |
|---|---|---|---|---|---|---|---|
| 1208.5473v1 | 2012 | V. Ranjan | L. DiCarlo | Probing dynamics of an electron-spin ensemble via a superconducting resonator | NbTiN CPW resonator + NV/P1 diamond ensemble | Main measured quantities are spin T1 and linewidth. Resonator Q is only an auxiliary parameter | yes (single arXiv file) |
| 1302.5147v1 | 2013 | J. P. Groen | L. DiCarlo | Partial-measurement back-action and non-classical weak values in a superconducting circuit | 2-transmon 2D cQED | Measurement physics. Qubit T1/T2 only as device parameters (supplement) | yes |
| 1306.4002v1 | 2013 | D. Ristè | L. DiCarlo | Deterministic entanglement of superconducting qubits by parity measurement and feedback | 2 transmons in 3D cavity | Device T1/T2 table only in supplement | yes |
| 1311.5472v1 | 2013 | G. de Lange | L. DiCarlo | Reversing quantum trajectories with analog feedback | 3D transmon | Device coherence only in supplement | yes |
| 1311.5530v1 | 2013 | O.-P. Saira | L. DiCarlo | Entanglement genesis by ancilla-based parity measurement in 2D circuit QED | 3-transmon 2D cQED | Device parameter table (T1, T2) in supplement | yes |
| 1405.0450v2 | 2014 | V. Vesterinen | L. DiCarlo | Mitigating information leakage in a crowded spectrum of weakly anharmonic qubits | multi-transmon, single feedline | Gate paper. "Decoherence-limited idling" relies on T1/T2 given as device parameters | yes |
| 1411.5542v1 | 2014 | D. Ristè | L. DiCarlo | Detecting bit-flip errors in a logical qubit using stabilizer measurements | 5-transmon 2D cQED | QEC. T1/T2 table in supplement | yes |
| 1508.06676v1 | 2015 | S. Asaad | L. DiCarlo | Independent, extensible control of same-frequency superconducting qubits by selective broadcasting | same-frequency transmons | Control paper. Device coherence table likely supplement/methods | yes |
| 1604.00916v2 | 2016 | C. C. Bultink | L. DiCarlo | Active resonator reset in the nonlinear dispersive regime of circuit QED | transmon + readout resonator | Readout paper. Qubit T1/T2 and resonator kappa as device parameters (supplement) | yes |
| 1610.10065v1 | 2016 | N. K. Langford | L. DiCarlo | Experimentally simulating the dynamics of quantum light and matter at ultrastrong coupling | transmon + CPW resonator | Quantum simulation. Device coherence in supplement | yes |
| 1611.04815v1 | 2016 | M. A. Rol | L. DiCarlo | Restless Tuneup of High-Fidelity Qubit Gates | single transmon | Gate tuneup. T1/T2 only as device parameters (supplement) | yes |
| 1711.05336v2 | 2017 | C. C. Bultink | L. DiCarlo | General method for extracting the quantum efficiency of dispersive qubit readout in circuit QED | transmon + JTWPA readout | Readout paper. Uses measurement-induced dephasing. Device coherence in appendix | yes |
| 1712.06141v1 | 2017 | C. Dickel | L. DiCarlo | Chip-to-chip entanglement of transmon qubits using engineered measurement fields | two transmon chips | Device parameter table in supplement | yes |
| 1902.11258v1 | 2019 | R. Sagastizabal | L. DiCarlo | Error Mitigation by Symmetry Verification on a Variational Quantum Eigensolver | 2-transmon processor | Algorithm. Device table in supplement | yes |
| 1903.02492v1 | 2019 | M. A. Rol | L. DiCarlo | A fast, low-leakage, high-fidelity two-qubit gate for a programmable superconducting quantum computer | flux-tunable transmons | Gate paper. T1/T2 (incl. flux-noise discussion) in supplement | yes |
| 1905.12731v2 | 2019 | C. C. Bultink | L. DiCarlo | Protecting quantum entanglement from leakage and qubit errors via repetitive parity measurements | 3-transmon processor | QEC. Device coherence table in supplement (Sci. Adv., CC-BY) | yes |
| 2008.07411v1 | 2020 | V. Negîrneac | L. DiCarlo | High-fidelity controlled-Z gate with maximal intermediate leakage operating at the speed limit in a superconducting quantum processor | multi-transmon processor | Gate paper. Device table in supplement | yes |
| 2012.03895v1 | 2020 | R. Sagastizabal | L. DiCarlo | Variational preparation of finite-temperature states on a quantum computer | transmon processor | Algorithm. Device table in supplement | yes |
| 2102.13071v1 | 2021 | J. F. Marques | L. DiCarlo | Logical-qubit operations in an error-detecting surface code | 7/17-transmon processor | QEC. Per-qubit T1/T2 table in supplement | yes |
| 2212.10742v1 | 2022 | M. S. Moreira | L. DiCarlo | Realization of a quantum neural network using repeat-until-success circuits in a superconducting quantum processor | transmon processor | Algorithm. Device table in supplement | yes |
| 2301.04065v1 | 2023 | T. Stavenga | L. DiCarlo | Lower-temperature fabrication of airbridges by grayscale lithography to increase yield of nanowire transmons in circuit QED quantum processors | nanowire transmons, airbridges | Fabrication paper. Abstract reports yield only. Unclear whether coherence is reported | yes |
| 2302.09876v2 | 2023 | J. F. Marques | L. DiCarlo | All-microwave leakage reduction units for quantum error correction with superconducting transmon qubits | 17-transmon processor | LRU paper. Device parameter table in supplement/appendix | yes |
| 2302.10705v1 | 2023 | S. Vallés-Sanclemente | L. DiCarlo | Post-fabrication frequency trimming of coplanar-waveguide resonators in circuit QED quantum processors | CPW readout/Purcell resonators, 17-transmon processors | Fabrication paper. Mainly resonator frequencies and linewidths. Internal Q possibly reported | yes |
| 2503.13225v1 | 2025 | S. Vallés-Sanclemente | L. DiCarlo | Optimizing the frequency positioning of tunable couplers in a circuit QED processor to mitigate spectator effects on quantum operations | transmon processor with tunable couplers | Coupler paper. Device coherence table likely in appendix | yes |
| 2511.17460v1 | 2025 | Yuejie Xin | Leonardo DiCarlo | Improved error correction with leakage reduction units built into qubit measurement in a superconducting quantum processor | transmon processor | LRU/QEC. Device table in appendix | yes |
| 2403.00706v2 | 2024 | Hany Ali | Earl T. Campbell (DiCarlo second-to-last) | Reducing the error rate of a superconducting logical qubit using analog readout information | 17-transmon processor | Decoding paper. Joint senior (DiCarlo/Campbell). Device table in supplement only | yes |
| 2606.07377v1 | 2026 | S. L. M. van der Meer | B. M. Terhal (DiCarlo second-to-last) | Coherent versus stochastic error injection on a repetition-code logical qubit in superconducting hardware | transmon processor | QEC/noise study. Joint senior (Terhal/DiCarlo). Device parameters likely only in appendix | yes |

```
IDS
1503.08483 DiCarlo
1711.07961 DiCarlo
2602.18388 DiCarlo
1207.2944 DiCarlo
1204.2479 DiCarlo
```
