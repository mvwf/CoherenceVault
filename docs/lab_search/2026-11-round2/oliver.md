# William D. Oliver (MIT EQuS / MIT Lincoln Laboratory): candidate papers

**Scope note.** I ran arXiv API queries `au:Oliver_W_D` (33 hits, so the index is incomplete for this form), `au:"William D. Oliver"` (157), `au:Oliver_William` (171), `au:"William Oliver"` (171), `au:Oliver_W` (73), and the broad sweeps `au:Oliver AND (cat:quant-ph OR cat:cond-mat.supr-con)` (799) and `au:Oliver AND cat:cond-mat.mes-hall` (448). I also swept these group members: Orlando, Schwartz, Sung, Kannan, Rower, Hazard, Kim_D_K, Karamlou, Almanakly, Ding_L, Braumuller, Vepsalainen, Rosenberg_D, Wang_J_I, Samach and Bylander. Sweeps of Gustavsson, Grover, Serniak, Yoder, Kerman, Hays, Melville and Niedzielski hit HTTP 429. Their papers with Oliver are covered by the broad `au:Oliver` sweeps. After merging and keeping only entries that list W. D. Oliver, 173 unique arXiv records remain. In 89 of them Oliver is last author, and that was confirmed from the API author list for every row below.

Already in `existing_all.tsv`, so omitted:
- 1204.6377 (Gustavsson 2012, DD in interacting TLS)
- 1412.2772 (Jin 2014, 3D transmon thermal population)
- 1508.06299 (Yan 2015, flux qubit revisited)
- 1612.08462 (Gustavsson 2016, QP pumping)
- 1606.09262 (Kamal 2016, substrate annealing)
- 1709.10015 (Calusine 2017, trenched CPW)
- 1808.10347 (Woods 2018, interface losses)
- 2109.00015 (Wang 2021, hBN)
- 2105.01107 (Vepsäläinen 2021, closed-loop feedback)
- 2304.06087 (Ding 2023, fluxonium gates)
- 2609.14230 (Park 2026, all-vdW qubit)
- 2507.08089 (Gingras 2025, fluorine surface treatment), which is already present with Serniak as last author.

Excluded as theory, review, perspective, non-superconducting or no device coherence:
- Theory: cond-mat/0311471, quant-ph/0507167, 0801.0761, 1803.09813, 2006.04130, 2110.01699, 2111.12717, 2204.08098, 2407.02722, 2409.08915, 2502.15459, 2505.00773, 2511.03164
- Reviews or perspectives: 1905.13641, 1904.06560, 1903.06559, 1906.05425, 1906.11146
- Algorithm: 2305.02179
- SFQ junctions, not superconducting qubits: 1408.5829
- Si/SiGe dots, not superconducting circuits: 2608.31093
- JTWPA squeezing with no coherence or loss table: 2201.11261

Known Oliver last-author papers with no arXiv version found (e.g. Jin et al. 2015 PR Applied, "Z-gate operation on a superconducting flux qubit via its readout SQUID") are not listed.

## Candidates

| arXiv ID (version) | v1 year | First author | Last author(s) | Title | Device type(s) | Why it qualifies (which numbers) | Confidence |
|---|---|---|---|---|---|---|---|
| 1101.4707v1 | 2011 | Jonas Bylander | William D. Oliver | Dynamical decoupling and noise spectroscopy with a superconducting flux qubit | Al persistent-current flux qubit | T1, T2 echo/CPMG vs flux, 1/f flux-noise amplitude | high |
| 1201.5665v2 | 2012 | Fei Yan | William D. Oliver | Spectroscopy of low-frequency noise and its temperature dependence in a superconducting qubit | flux qubit | T1, T2 vs temperature, flux-noise spectra | high |
| 1201.6341v1 | 2012 | Simon Gustavsson | William D. Oliver | Driven dynamics and rotary echo of a qubit tunably coupled to a harmonic oscillator | flux qubit + SQUID oscillator | T1, T2, rotary-echo decay | medium |
| 1508.06436v1 | 2015 | F. Yan | W. D. Oliver | Rotating-frame relaxation as a noise spectrum analyzer of a superconducting qubit undergoing driven evolution | flux qubit | T1, T1rho, noise spectra (Nat. Commun. 2013) | high |
| 1706.04116v2 | 2017 | D. Rosenberg | W. D. Oliver | 3D integrated superconducting qubits | flip-chip (bump-bonded) transmon/flux qubits, MIT LL | T1, T2 of bonded vs unbonded qubits | high |
| 1801.00467v1 | 2018 | Fei Yan | William D. Oliver | Distinguishing coherent and thermal photon noise in a circuit QED system | capacitively shunted flux qubit + resonator | residual-photon dephasing, T1, T2 | high |
| 1809.05215v2 | 2018 | Joel I-Jan Wang | William D. Oliver | Quantum coherent control of a hybrid superconducting circuit made with graphene-based van der Waals heterostructures | graphene-JJ transmon | T1, T2* | high |
| 1903.01043v2 | 2019 | Youngkyu Sung | William D. Oliver | Non-Gaussian noise spectroscopy with a superconducting qubit sensor | flux qubit | T1, T2, flux-noise spectra | high |
| 1907.12882v1 | 2019 | Bethany M. Niedzielski | William D. Oliver | Silicon Hard-Stop Spacers for 3D Integration of Superconducting Qubits | bump-bonded transmons, MIT LL | qubit T1/T2 retained after bonding | medium |
| 1912.04982v1 | 2019 | Uwe von Lüpke | William D. Oliver | Two-qubit spectroscopy of spatiotemporally correlated quantum noise in superconducting qubits | two flux/transmon qubits | T1, T2, cross-correlated noise spectra | high |
| 1912.10942v3 | 2019 | Donna-Ruth W. Yost | William D. Oliver | Solid-state qubits integrated with superconducting through-silicon vias | transmons on TSV chips, MIT LL | T1, T2 with/without TSVs | high |
| 2001.09190v2 | 2020 | Antti Vepsäläinen | William D. Oliver | Impact of ionizing radiation on superconducting qubit coherence | Al transmons, Cu-64 source | T1, QP density, radiation-limited T1 | high |
| 2002.09372v1 | 2020 | Jochen Braumüller | William D. Oliver | Characterizing and optimizing qubit coherence based on SQUID geometry | tunable transmons with varied SQUID geometry | T2, flux-noise amplitude vs SQUID loop | high |
| 2003.02782v2 | 2020 | Youngkyu Sung | William D. Oliver | Multi-level Quantum Noise Spectroscopy | transmon | T1, T2 of higher levels, noise spectra | high |
| 2003.13154v3 | 2020 | Daniel L. Campbell | William D. Oliver | Universal non-adiabatic control of small-gap superconducting qubits | small-gap (heavy) fluxonium-type qubit | T1, T2 | high |
| 2007.07338v1 | 2020 | Alexander Melville | William D. Oliver | Comparison of Dielectric Loss in Titanium Nitride and Aluminum Superconducting Resonators | TiN and Al CPW resonators, MIT LL | Qi vs power, TLS loss, participation-ratio loss tangents | high |
| 2011.01261v3 | 2020 | Youngkyu Sung | William D. Oliver | Realization of high-fidelity CZ and ZZ-free iSWAP gates with a tunable coupler | transmons + tunable coupler | device table with T1, T2 | high |
| 2012.01438v3 | 2020 | Sihao Huang | William D. Oliver | Microwave Package Design for Superconducting Quantum Processors | 24-port package with transmon qubits | measured qubit T1/T2 in the package | medium |
| 2103.08536v1 | 2021 | Justin L. Mallek | William D. Oliver | Fabrication of superconducting through-silicon vias | TSV interposers, MIT LL | TSV characterization, probably resonator Qi | medium |
| 2105.02338v5 | 2021 | Gabriel O. Samach | William D. Oliver | Lindblad Tomography of a Superconducting Quantum Processor | transmon processor | extracted T1, T2, non-Markovian noise | medium |
| 2301.07804v1 | 2023 | David A. Rower | William D. Oliver | Evolution of 1/f Flux Noise in Superconducting Qubits with Weak Magnetic Fields | flux-tunable transmons/flux qubits | flux-noise amplitude, T2 vs in-plane field | high |
| 2406.08295v1 | 2024 | David A. Rower | William D. Oliver | Suppressing Counter-Rotating Errors for Fast Single-Qubit Gates with Fluxonium | low-frequency fluxonium | fluxonium T1, T2 | medium |
| 2409.12303v1 | 2024 | David A. Rower | William D. Oliver | Qubit-State Purity Oscillations from Anisotropic Transverse Noise | fluxonium | T1, T2, noise anisotropy | medium |
| 2507.01175v1 | 2025 | Lamia Ateshian | William D. Oliver | Temperature and Magnetic-Field Dependence of Energy Relaxation in a Fluxonium Qubit | fluxonium | T1 vs T and B, QP and dielectric loss | high |
| 2511.02115v1 | 2025 | Junyoung An | William D. Oliver | ZZ-Free Two-Transmon CZ Gate Mediated by a Fluxonium Coupler | transmons + fluxonium coupler | device coherence table (T1, T2) | medium |
| 2511.08466v3 | 2025 | Sameia Zaman | William D. Oliver | Kinetic Inductance of Few-Layer NbSe2 in the Two-Dimensional Limit | NbSe2 CPW resonators | kinetic inductance, probably resonator Qi/loss | medium |
| 2603.13460v2 | 2026 | H. Douglas Pinckney | William D. Oliver | Characterization of Radiation-Induced Errors in Superconducting Qubits Protected with Various Gap-Engineering Strategies | gap-engineered transmons | QP-induced error rates, T1 | high |
| 2603.16494v2 | 2026 | Hannah P. Binney | William D. Oliver | Distinguishing types of correlated errors in superconducting qubits | transmon array | QP tunneling and correlated-error rates, T1 | medium |
| 2607.27123v1 | 2026 | Junyoung An | William D. Oliver | Hardware-efficient erasure-error detection with an integer fluxonium | integer fluxonium | f-e and f-g lifetimes, T1 | medium |
| 2608.02086v1 | 2026 | Fabrizio Berritta | William D. Oliver | Adaptive Spectroscopy of Fast Two-Level-System Dynamics in Superconducting Qubits | transmon | T1 fluctuations, TLS spectra | high |
| 2609.26880v2 | 2026 | Shantanu R. Jha | William D. Oliver | Bosonic Error Correction with Fluxonium | heavy fluxonium + planar spiral resonator | bit-flip T1 451 µs, resonator lifetime | high |

## Borderline

In most rows below the coherence data sits in the supplement or appendix. For arXiv papers from this group the supplement is normally appended to the arXiv PDF, but I did not check each one.

| arXiv ID (version) | v1 year | First author | Last author(s) | Title | Reason |
|---|---|---|---|---|---|
| 0812.4670v1 | 2008 | Jonas Bylander | William D. Oliver | Pulse calibration and non-adiabatic control of solid-state artificial atoms | Flux-qubit control paper. Coherence is at most incidental. |
| 1203.6007v1 | 2012 | Paul B. Welander | William D. Oliver | Shadow evaporation of epitaxial Al/Al2O3/Al tunnel junctions on sapphire utilizing an inorganic bilayer mask | MIT LL junction fabrication. The abstract mentions no qubit coherence. |
| 1204.6428v1 | 2012 | Simon Gustavsson | William D. Oliver | Time-Reversal Symmetry and Universal Conductance Fluctuations in a Driven Two-Level System | Landau-Zener-Stückelberg interferometry. Device coherence only incidental. |
| 1211.2175v1 | 2012 | Simon Gustavsson | William D. Oliver | Improving quantum gate fidelities by using a qubit to measure microwave pulse distortions | Gate/calibration paper. T1/T2 probably only in the text. |
| 1912.12233v3 | 2019 | Bharath Kannan | William D. Oliver | Waveguide Quantum Electrodynamics with Giant Superconducting Artificial Atoms | Waveguide QED. Decay is mostly engineered radiative decay. Parameter table in the supplement. |
| 1912.12488v3 | 2019 | Ana Laura Gramajo | William D. Oliver | Quantum emulation of coherent backscattering in a system of superconducting qubits | LZ emulation on a "highly coherent" qubit. Coherence numbers probably only in an appendix. |
| 2001.08838v3 | 2020 | Morten Kjaergaard | William D. Oliver | Programming a quantum computer with quantum instructions | Algorithm/gates. Device T1/T2 table in the supplement. |
| 2003.07300v2 | 2020 | Bharath Kannan | William D. Oliver | Generating Spatially Entangled Itinerant Photons with Waveguide Quantum Electrodynamics | Waveguide QED. Qubit parameters in the supplement. |
| 2102.05767v1 | 2021 | A. Greene | W. D. Oliver | Error mitigation via stabilizer measurement emulation | Algorithm. Device coherence table in the supplement. |
| 2102.11751v2 | 2021 | Jochen Braumüller | William D. Oliver | Probing quantum information propagation with out-of-time-ordered correlators | 3x3 lattice simulation. Coherence table in the supplement. |
| 2102.12481v2 | 2021 | Benjamin Lienhard | William D. Oliver | Deep Neural Network Discrimination of Multiplexed Superconducting Qubit States | Readout ML. Qubit T1 in the supplement. |
| 2107.05035v1 | 2021 | Amir H. Karamlou | William D. Oliver | Quantum transport and localization in 1d and 2d tight-binding lattices | Analog simulation. Coherence table in the supplement. |
| 2203.01430v2 | 2022 | Bharath Kannan | William D. Oliver | On-Demand Directional Microwave Photon Emission Using Waveguide Quantum Electrodynamics | Waveguide QED. Parameters in the supplement. |
| 2205.04542v1 | 2022 | Tim Menke | William D. Oliver | Demonstration of tunable three-body interactions between superconducting qubits | Coupler physics (with MIT LL). Device table in the supplement. |
| 2303.03347v3 | 2023 | Cora N. Barrett | William D. Oliver | Learning-based Calibration of Flux Crosstalk in Transmon Qubit Arrays | Calibration. Device table in the supplement at most. |
| 2306.02571v4 | 2023 | Amir H. Karamlou | William D. Oliver | Probing entanglement across the energy spectrum of a hard-core Bose-Hubbard lattice | 4x4 lattice. Coherence table in the supplement. |
| 2405.00873v5 | 2024 | Ilan T. Rosen | William D. Oliver | Implementing a synthetic magnetic vector potential in a 2D superconducting qubit array | Analog simulation. Device table in the supplement. |
| 2406.13740v2 | 2024 | Miuko Tanaka | William D. Oliver | Superfluid Stiffness and Flat-Band Superconductivity in Magic-Angle Graphene Probed by cQED | Kinetic inductance/superfluid stiffness. Resonator Q may be reported but is not the point. |
| 2408.05164v2 | 2024 | Aziza Almanakly | William D. Oliver | Deterministic remote entanglement using a chiral quantum interconnect | Interconnect. Qubit coherence in the supplement. |
| 2410.07878v2 | 2024 | Ilan T. Rosen | William D. Oliver | Flat-band (de)localization emulated with a superconducting qubit array | Analog simulation. Device table in the supplement. |
| 2507.08171v1 | 2025 | Junghyun Kim | William D. Oliver | Emergent Harmonics in Josephson Tunnel Junctions Due to Series Inductance | Junction harmonics. Spectroscopy, not coherence. |
| 2510.21554v2 | 2025 | Aziza Almanakly | William D. Oliver | Probing Sensitivity near a Quantum Exceptional Point using Waveguide Quantum Electrodynamics | Waveguide QED. Coherence in the supplement. |
| 2606.13375v1 | 2026 | Aziza Almanakly | William D. Oliver | Driven-dissipative entanglement of distant giant atoms | Waveguide QED. Coherence in the supplement. |
| 2606.16060v1 | 2026 | Réouven Assouly | William D. Oliver | Enhanced Sensitivity near a Quantum Exceptional Point in the Absence of Engineered Dissipation | Sensing. Coherence in the supplement. |
| 2611.03908v1 | 2026 | Gyunghun Kim | William D. Oliver | Analog quantum simulation of paraparticle statistics | Analog simulation. Device table in the supplement. |
| 1010.6063v2 | 2010 | Jeremy M. Sage | Paul B. Welander (Oliver 2nd-to-last) | Study of loss in superconducting coplanar waveguide resonators | MIT LL resonator loss study (Qi, TLS). Fully qualifies on content, but Oliver is not last author. Possible co-senior. |
| 1104.5212v2 | 2011 | Simon Gustavsson | Yasunobu Nakamura (Oliver 3rd-to-last) | Noise correlations in a flux qubit with tunable tunnel coupling | Coherence/noise data qualify. Joint MIT-NEC paper with Nakamura last. |
| 1409.6031v2 | 2014 | Michael J. Peterer | Simon Gustavsson (Oliver 2nd-to-last) | Coherence and Decay of Higher Energy Levels of a Superconducting Transmon Qubit | Oliver-group paper (Gustavsson was a research scientist in the group). T1/T2 of higher levels. Co-senior: pi_lab could be Oliver. |
| 1701.06544v2 | 2017 | Steven J. Weber | Andrew J. Kerman (Oliver 2nd-to-last) | Coherent coupled qubits for quantum annealing | MIT LL capacitively shunted flux qubits with T1/T2. Kerman last, Oliver co-senior. |
| 2308.00834v1 | 2023 | Thomas M. Hazard | Mollie E. Schwartz (Oliver 2nd-to-last) | Characterization of superconducting through-silicon vias as capacitive elements in quantum circuits | MIT LL TSV capacitors with qubit/resonator coherence. Schwartz last. |
| 2402.03208v1 | 2024 | Patrick M. Harrington | Joseph A. Formaggio (Oliver 2nd-to-last) | Synchronous Detection of Cosmic Rays and Correlated Errors in Superconducting Qubit Arrays | Correlated errors/QP data. Formaggio last, joint MIT. |
| 2404.02989v2 | 2024 | Mallika T. Randeria | Kyle Serniak (Oliver 2nd-to-last) | Dephasing in Fluxonium Qubits from Coherent Quantum Phase Slips | MIT LL fluxonium T2 data (qualifies on content). Serniak last. |
| 2503.11812v2 | 2025 | Jennifer Wang | Kevin P. O'Brien (Oliver 2nd-to-last) | High-Efficiency, Low-Loss Floquet-mode Traveling Wave Parametric Amplifier | TWPA loss/efficiency, not qubit coherence. O'Brien last. |
| 2603.23636v2 | 2026 | Kate Azar | Kyle Serniak (Oliver 2nd-to-last) | Characterization and Comparison of Energy Relaxation in Fluxonium Qubits | MIT LL fluxonium T1 study (qualifies on content). Serniak last. Same pattern as Gingras 2507.08089, already present with pi = Serniak. |
| 2609.19321v1 | 2026 | Xudong Zheng | Jing Kong (Oliver 3rd-to-last, J. I-J. Wang 2nd-to-last) | Encapsulation epitaxy of air-stable monolayer superconducting films for quantum circuits and qubits | Materials + qubit coherence likely. Kong last, Oliver and Wang co-senior. |

IDS
```
1101.4707 Oliver
1201.5665 Oliver
1201.6341 Oliver
1508.06436 Oliver
1706.04116 Oliver
1801.00467 Oliver
1809.05215 Oliver
1903.01043 Oliver
1907.12882 Oliver
1912.04982 Oliver
1912.10942 Oliver
2001.09190 Oliver
2002.09372 Oliver
2003.02782 Oliver
2003.13154 Oliver
2007.07338 Oliver
2011.01261 Oliver
2012.01438 Oliver
2103.08536 Oliver
2105.02338 Oliver
2301.07804 Oliver
2406.08295 Oliver
2409.12303 Oliver
2507.01175 Oliver
2511.02115 Oliver
2511.08466 Oliver
2603.13460 Oliver
2603.16494 Oliver
2607.27123 Oliver
2608.02086 Oliver
2609.26880 Oliver
```
