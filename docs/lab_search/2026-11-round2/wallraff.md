# Wallraff (ETH Zurich Quantum Device Lab) -- candidate search

**Scope.** arXiv API queries: `au:Wallraff_A` (91 hits) and `au:Wallraff` (333 hits, all pages fetched). The broad
query also returned other people named Wallraff (IceCube/astro, LLM, battery chemistry), which were dropped. That left
about 150 records with A. Wallraff as an author. Of these, 84 have A. Wallraff as last author. Group members appear as
last author with Wallraff still a co-author: C. Eichler (7), S. Filipp (7), J.-C. Besse (3), C. Hellings (2),
S. Gasparinetti (2), S. Krinner (1), A. Kulikov (1). Last authors were confirmed from the API record. Yale-era papers
with Schoelkopf last, Erlangen papers with Ustinov last, and Ensslin/Ihn semiconductor papers (Ensslin or Ihn last) were
excluded because they are not Wallraff's lab as PI. I added my own knowledge of the lab's history. Extra name and
member queries (`au:Storz_S`, `au:Krinner_S`) were rate-limited (empty replies) and were not completed. Because
`au:Wallraff` returns every arXiv record that carries the name, every paper with Wallraff as an author should already
be covered. Storz et al., "Loophole-free Bell inequality violation with superconducting circuits" (Nature 2023), did
not appear under `au:Wallraff`, so it seems to have no arXiv version. It would fail the open-source rule anyway.
Checked against existing_all.tsv: one ETH paper is already present and was omitted, 2602.05806 (Kerschbaum,
"Assessing the Sensitivity of Nb- and Ta-Based Superconducting Qubits to Infrared Radiation", Besse last). No other ETH
QuDev paper is in the existing set. Most Wallraff-lab output is quantum-information or quantum-optics experiments whose
coherence numbers sit in device tables in appendices or supplements. These are listed as borderline. The arXiv versions
of ETH papers usually include those appendices, but I did not check each PDF.

**pi_lab notes.** For rows with Besse, Eichler, Krinner or Hellings as last author, Wallraff is the lab head and a
co-author. I suggest `pi_lab = Wallraff` (or "Wallraff; Besse" if co-senior authorship should be recorded).

## Candidates

| arXiv ID (version) | v1 year | First author | Last author(s) | Title | Device type(s) | Why it qualifies (which numbers) | Confidence |
|---|---|---|---|---|---|---|---|
| 0807.4094v1 | 2008 | M. Göppl | A. Wallraff | Coplanar Waveguide Resonators for Circuit Quantum Electrodynamics | Nb CPW resonators on Si/SiO2 | Measured loaded and internal Q versus coupling capacitance and resonator geometry; fabrication described (J. Appl. Phys.) | high |
| 1612.07977v1 | 2016 | P. Kurpiers | A. Wallraff | Characterizing the attenuation of coaxial and rectangular microwave-frequency waveguides at cryogenic temperatures | Superconducting (NbTi, Al) and normal coax; Al rectangular waveguides | Attenuation down to 0.005 dB/m at mK temperatures and the single-photon level; internal Q of waveguide resonators; dielectric loss tangents (EPJ QT, CC-BY) | medium (waveguides rather than on-chip circuits) |
| 1712.08631v1 | 2017 | M. Stammeier | A. Wallraff | Applying Electric and Magnetic Field Bias in a 3D Superconducting Waveguide Cavity with High Quality Factor | Nb rectangular 3D cavity (TE301) with dc electrodes and flux holes | Q_int about 1.7e6 at the few-photon level, versus electrode and flux-hole configuration (measured at 3 K, not mK) | medium |
| 2307.00046v1 | 2023 | G. J. Norris | A. Wallraff | Improved Parameter Targeting in 3D-Integrated Superconducting Circuits through a Polymer Spacer Process | Flip-chip CPW resonators with polymer spacers | Single-photon Qi about 5e5; frequency targeting and inter-chip spacing; fabrication in appendices (EPJ QT, CC-BY) | high |
| 2407.18746v1 | 2024 | D. Colao Zanuz | J.-C. Besse (Wallraff PI, co-author) | Mitigating Losses of Superconducting Qubits Strongly Coupled to Defect Modes | Transmon qubits; TLS / defect modes | Qubit T1 and coherence limited by strongly coupled defect modes; loss mitigation (PRApplied 2025). Suggested pi_lab: Wallraff (Besse senior) | high |
| 2503.12603v1 | 2025 | G. J. Norris | A. Wallraff | Performance Characterization of a Multi-Module Quantum Processor with Static Inter-Chip Couplers | Flip-chip multi-chip module, transmons, galvanic inter-chip couplers | Device-centred paper; qubit coherence times reported and used to explain the RB error of 6e-4 | medium |
| 1701.06933v2 | 2017 | T. Walter | A. Wallraff | Realizing Rapid, High-Fidelity, Single-Shot Dispersive Readout of Superconducting Qubits | Transmon with Purcell filter and readout resonator | Qubit T1 = 7.6 us and T2 in a main-text parameter table; readout limited by T1; resonator and Purcell linewidths (PRApplied) | medium |

## Borderline

| arXiv ID (version) | v1 year | First author | Last author | Title | Reason |
|---|---|---|---|---|---|
| 0911.4951v2 | 2009 | P. J. Leek | A. Wallraff | Cavity QED with separate photon storage and qubit readout modes | Engineered photon lifetimes (Q) of two CPW harmonic modes plus qubit coherence in the main text, but a short PRL with sparse fabrication detail |
| 0907.2549v2 | 2009 | R. Bianchetti | A. Wallraff | Dynamics of dispersive single qubit read-out in circuit QED | Transmon T1 and T2 used in the readout model; the coherence numbers are side information |
| 1004.5504v1 | 2010 | R. Bianchetti | A. Wallraff | Control and Tomography of a Three Level Superconducting Artificial Atom | Relaxation and dephasing of the e and f levels of a transmon in the main text; QI focus |
| 1801.07689v1 | 2018 | P. Magnard | A. Wallraff | Fast and Unconditional All-Microwave Reset of a Superconducting Qubit | Transmon T1 and T2 and residual excitation in a parameter table; supplement on arXiv (v1 includes it, to verify) |
| 1801.07904v1| 2018 | J. Heinsoo | A. Wallraff | Rapid high-fidelity multiplexed readout of superconducting qubits | Five-qubit device parameter table (T1, T2) in the appendix of the 13-page arXiv version; measurement-induced dephasing |
| 2307.07765v1 | 2023 | F. Swiadek | A. Wallraff | Enhancing Dispersive Readout ... Dynamic Control of the Dispersive Shift | Device parameters incl. T1 likely in an appendix (PRX Quantum, CC-BY); readout focus |
| 1806.07862v1 | 2018 | S. Krinner | A. Wallraff | Engineering cryogenic setups for 100-qubit scale superconducting circuit systems | Mainly heat-load and attenuation measurements (EPJ QT, CC-BY); qubit coherence and thermal-photon data are minor at most |
| 2008.01642v1 | 2020 | P. Magnard | A. Wallraff | Microwave Quantum Link between Superconducting Circuits Housed in Spatially Separated Cryogenic Systems | Waveguide link loss and transmon coherence only in the supplement (likely on arXiv) |
| 2604.15971v1 | 2026 | J. D. Schär | A. Wallraff | A Modular Cryogenic Link for Microwave Quantum Communication Over Distances of Tens of Meters | Mostly thermal engineering; waveguide loss figures possibly given; 24 pp on arXiv |
| 1912.09410v1 | 2019 | C. K. Andersen | A. Wallraff | Repeated Quantum Error Detection in a Surface Code | 7-qubit device T1 and T2 table in the supplement (12-page arXiv version includes it) |
| 2112.03708v1 | 2021 | S. Krinner | A. Wallraff | Realizing Repeated Quantum Error Correction in a Distance-Three Surface Code | 17-qubit device; T1 and T2 distributions and table in the supplement (28-page arXiv version includes it) |
| 2501.04612v1 | 2025 | I. Besedin | A. Wallraff | Realizing Lattice Surgery on Two Distance-Three Repetition Codes with Superconducting Qubits | 17-qubit device coherence table in the supplement (19-page arXiv version) |
| 2309.07060v1 | 2023 | N. Lacroix | S. Krinner (Wallraff PI, co-author) | Fast Flux-Activated Leakage Reduction for Superconducting Quantum Circuits | Device parameters incl. T1 in the supplement; pi_lab Wallraff |
| 2005.05914v1 | 2020 | S. Krinner | A. Wallraff | Benchmarking Coherent Errors in Controlled-Phase Gates due to Spectator Qubits | Device parameter table (T1, T2) in an appendix; gate focus |
| 2006.10639v1 | 2020 | S. Krinner | A. Wallraff | Demonstration of an All-Microwave Controlled-Phase Gate between Far Detuned Qubits | Device parameter table in an appendix; gate focus |
| 2409.06623v1 | 2024 | J. O'Sullivan | A. Wallraff | Deterministic generation of a 20-qubit two-dimensional photonic cluster state | Emitter-qubit coherence in the supplement (21-page arXiv version, Nat Commun CC-BY) |
| 2005.07060v1 | 2020 | J.-C. Besse | C. Eichler (Wallraff PI, co-author) | Realizing a Deterministic Source of Multipartite-Entangled Photonic Qubits | Transmon coherence in the supplement (Nat Commun CC-BY); pi_lab Wallraff |
| 1902.06946v2 | 2019 | C. K. Andersen | C. Eichler (Wallraff PI, co-author) | Entanglement Stabilization using Parity Detection and Real-Time Feedback | Device coherence table in an appendix (npj QI CC-BY); pi_lab Wallraff |
| 1701.03433v1 | 2017 | A. Stockklauser | A. Wallraff | Strong Coupling Cavity QED with Gate-Defined Double Quantum Dots Enabled by a High Impedance Resonator | SQUID-array high-impedance resonator linewidth and Qi given, but this is a hybrid semiconductor-qubit paper |
| 2104.03045v1 | 2021 | P. Scarlino | A. Wallraff | In-situ Tuning of the Electric Dipole Strength of a Double Dot Charge Qubit | SQUID-array and JJ-array resonator characterization (Qi) in the appendices; hybrid DQD paper |
| 1806.10039v1 | 2018 | P. Scarlino | A. Wallraff | Coherent microwave photon mediated coupling between a semiconductor and a superconductor qubit | Transmon linewidth (about 0.8 MHz) and SQUID-array resonator data; hybrid paper |

Other Wallraff-lab papers (photon-state tomography, teleportation, Toffoli, Rydberg-atom experiments, QAOA, feedback
electronics, flux-pulse calibration, TWPA intermodulation, crosstalk 2606.02440, Bell / self-testing / randomness,
the cQED review 2005.12667) were judged out: they are QI or optics results, or have no device coherence or loss
numbers of their own beyond routine parameter lists.

```
IDS
0807.4094 Wallraff
1612.07977 Wallraff
1712.08631 Wallraff
2307.00046 Wallraff
2407.18746 Wallraff
2503.12603 Wallraff
1701.06933 Wallraff
```
