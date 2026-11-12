# Nakamura lab (Yasunobu Nakamura; RIKEN RQC / Univ. Tokyo; earlier NEC) - candidate search

Scope: arXiv API queries `au:Nakamura_Yasunobu` (112 hits) and `au:Nakamura_Y` (268 hits, mostly unrelated
Y. Nakamuras in hep/astro/plasma; the "Y. Nakamura" spelling catches the 2017-era RIKEN papers the full-name query
misses), plus an attempted group-member sweep (Tabuchi, Tamate, Kono, Sunada, Spring, Lachance-Quirion, Miyamura,
Matsuura, Inomata) that added nothing new. The last author was confirmed from the API record for every listed row.
Combined with knowledge of the lab. Nakamura is last author on about 60 records, and most are theory, hybrid
magnonics/optomechanics, photonics or algorithms. Only papers that report the lab's own qubit coherence numbers are
listed as candidates. NEC era (1999-2010): Nakamura was usually first or middle author and J. S. Tsai was last, so those
NEC charge/flux-qubit coherence papers are listed under Borderline with reason "last author Tsai". The 2011 NEC/MIT
flux-noise paper 1104.5212 is the one NEC-era coherence paper with Nakamura last. Papers with Nakamura as a middle
author and W. D. Oliver last (1101.4707, 1201.5665, 1201.6341, 1211.2175, 1508.06436) belong to the Oliver lab and are
not listed. Already in existing_all.tsv, omitted: 1204.6377 and 1612.08462 (both Oliver-last; no Nakamura-last paper
was already present). Excluded as out of scope (not exhaustive): theory (0909.4762, 1306.6695, 1509.05858,
1610.02104, 1707.00986, 1808.03003, 1909.06544, 1605.01124, 2004.01924, 0708.2652, quant-ph/0112026), reviews
(1508.05290, 1902.03024), algorithms and many-body physics (1904.08566, 2102.12617, 2410.03345, 2506.21061,
2604.19115), the mostly numerical CR-gate collision analysis 2605.07868, JJ-array transport (1803.04113, 2001.07877,
2211.12435), magnon/optics/acoustics work without SC-qubit coherence (1405.1913, 1510.01837, 1601.03908, 1705.04593,
2003.06556, 2104.11508), and the JPA 2604.13881.

## Candidates

| arXiv ID (version) | v1 year | First author | Last author(s) | Title | Device type(s) | Why it qualifies (which numbers) | Confidence |
|---|---|---|---|---|---|---|---|
| 1104.5212v2 | 2011 | Simon Gustavsson | Yasunobu Nakamura | Noise correlations in a flux qubit with tunable tunnel coupling | Al flux qubit with two loops (tunable gap), NEC fab | Dephasing rates (T2*, echo) vs. bias, 1/f flux-noise amplitudes and correlations in the two loops; flux-noise study. Oliver is second-to-last author; NEC/MIT collaboration | high |
| 2002.01635v2 | 2020 | Shingo Kono | Yasunobu Nakamura | Breaking the trade-off between fast control and long lifetime of a superconducting qubit | Transmon plus Josephson quantum filter transmon on a waveguide | Qubit T1 with and without the JQF (radiative-decay suppression), T1 vs. frequency, qubit parameters | high |
| 2005.02630v2 | 2020 | Atsushi Noguchi | Yasunobu Nakamura | Fast parametric two-qubit gates with suppressed residual interaction using a parity-violated superconducting qubit | Capacitively shunted asymmetric-loop (parity-violated) qubit plus fixed transmon | Device parameter table with T1/T2 of both qubits (gate paper, but it characterises a new qubit type) | medium |
| 2202.06202v2 | 2022 | Yoshiki Sunada | Yasunobu Nakamura | Fast readout and reset of a superconducting qubit coupled to a resonator with an intrinsic Purcell filter | Transmon plus distributed-element readout resonator (intrinsic Purcell filter) | Qubit T1 vs. frequency showing Purcell suppression; T1/T2 in the device table | medium |
| 2309.04315v2 | 2023 | Yoshiki Sunada | Yasunobu Nakamura | Photon-noise-tolerant dispersive readout of a superconducting qubit using a nonlinear Purcell filter | Transmon plus readout resonator with nonlinear (JJ) Purcell filter | Qubit dephasing vs. injected noise photons (residual-photon dephasing), T1/T2 | high |
| 2409.04967v2 | 2024 | Peter A. Spring | Yasunobu Nakamura | Fast multiplexed superconducting qubit readout with intrinsic Purcell filtering | Four fixed-frequency transmons, readout plus notch-filter resonators | Per-qubit T1/T2 table and Purcell-limited T1 estimates | medium |
| 2504.15901v1 | 2025 | Shu Watanabe | Yasunobu Nakamura | Non-demolition fluorescence readout and high-fidelity unconditional reset of a fluxonium qubit via dissipation engineering | Fluxonium with planar filter (no readout resonator) | Fluxonium T1 protected by the filter, T2, and engineered relaxation rates | medium |
| 2505.02416v1 | 2025 | Kotaro Hida | Yasunobu Nakamura | Flux-Trapping Fluxonium Qubit | Flux-trapping fluxonium (new qubit type) | New qubit type; expected to report T1/T2 at the trapped-fluxoid sweet spot. Abstract stresses phase biasing, so check | medium |
| 2607.17204v1 | 2026 | Takeaki Miyamura | Yasunobu Nakamura | Heralded Leakage Detection with Preserved Computational-State Coherence in a Fixed-Frequency Transmon | Fixed-frequency transmon plus readout resonator | Qubit T1/T2 and post-detection coherence | medium |
| 2608.25484v1 | 2026 | Peter A. Spring | Yasunobu Nakamura | Low-leakage superconducting-qubit measurement with sub-100-ns total duration | Transmon with large-kappa readout and Purcell filter | Readout paper; expected to have a device table with T1/T2 | medium |

## Borderline

| arXiv ID (version) | v1 year | First author | Last author(s) | Title | Reason |
|---|---|---|---|---|---|
| cond-mat/9904003v1 | 1999 | Y. Nakamura | J. S. Tsai | Coherent control of macroscopic quantum states in a single-Cooper-pair box | NEC charge qubit. Last author Tsai (Nakamura first). Only a rough decoherence-time estimate (~2 ns) |
| cond-mat/0111402v1 | 2001 | Y. Nakamura | J. S. Tsai | Charge echo in a Cooper-pair box | NEC charge qubit with echo T2 and charge-noise dephasing. Last author Tsai (Nakamura first). If accepted, pi_lab would be Tsai |
| cond-mat/0411216v1 | 2004 | O. Astafiev | J. S. Tsai | Quantum noise in the Josephson charge qubit | NEC charge qubit, T1 vs. frequency (high-frequency charge-noise spectrum). Last author Tsai, Nakamura middle |
| cond-mat/0604116v1 | 2006 | O. Astafiev | J. S. Tsai | Temperature square dependence of the low frequency 1/f charge noise in the Josephson junction qubits | NEC charge qubits, 1/f charge noise from dephasing. Last author Tsai, Nakamura middle |
| cond-mat/0606481v2 | 2006 | F. Yoshihara | J. S. Tsai | Decoherence of flux qubits due to 1/f flux noise | NEC flux qubits: T1, T2*, echo, 1/f flux noise. Last author Tsai, Nakamura middle. Strong Coherence Vault content |
| 1007.1028v1 | 2010 | Fumiki Yoshihara | Jaw-Shen Tsai | Correlated flux noise and decoherence in two inductively coupled flux qubits | NEC flux-qubit dephasing and flux-noise correlations. Last author Tsai, Nakamura middle |
| 1402.1247v1 | 2014 | Fumiki Yoshihara | Jaw-Shen Tsai | Flux qubit noise spectroscopy using Rabi oscillations under strong driving conditions | NEC/RIKEN flux-qubit noise spectroscopy. Last author Tsai, Nakamura middle |
| 1410.3781v1 | 2014 | Yutaka Tabuchi | Yasunobu Nakamura | Coherent coupling between ferromagnetic magnon and superconducting qubit | Hybrid magnonics. Transmon T1/T2 in a 3D Cu cavity with a YIG sphere appear in the main text or methods but are not the focus |
| 1610.00839v1 | 2016 | Dany Lachance-Quirion | Yasunobu Nakamura | Resolving magnon number states in quantum magnonics | Hybrid magnonics. Qubit coherence (T1, T2*) given as system parameters only |
| 1910.09096v1 | 2019 | Dany Lachance-Quirion | Yasunobu Nakamura | Entanglement-based single-shot detection of a single magnon with a superconducting qubit | Hybrid magnonics. Qubit T1/T2 in the supplement (on arXiv) |
| 2005.09250v1 | 2020 | Samuel Piotr Wolski | Yasunobu Nakamura | Dissipation-based Quantum Sensing of Magnons with a Superconducting Qubit | Measures qubit Ramsey dephasing induced by the magnon population. Coherence is the sensing signal, not a device-quality number |
| 1601.05513v1 | 2016 | Kunihiro Inomata | Yasunobu Nakamura | Single microwave-photon detector using an artificial Λ-type three-level system | Flux qubit in a resonator. Qubit decay rates given as detector parameters, mostly in the supplement (on arXiv) |
| 1306.6700v1 | 2013 | K. Koshino | Y. Nakamura | Observation of three-state dressed states in circuit quantum electrodynamics | Waveguide-coupled transmon. Radiative and nonradiative decay rates fitted. Mainly a dressed-state physics paper |
| 1711.05479v1 | 2017 | S. Kono | Y. Nakamura | Quantum non-demolition detection of an itinerant microwave photon | Transmon in a 3D cavity. Qubit T1/T2 as parameters in the methods/supplement (on arXiv) |
| 1702.06004v2 | 2017 | S. Kono | Y. Nakamura | Nonclassical photon number distribution in a superconducting cavity under a squeezed drive | Transmon plus 3D cavity. Qubit and cavity parameters only |
| 1709.00548v1 | 2017 | Y. Masuyama | Y. Nakamura | Information-to-work conversion by Maxwell's demon in a superconducting circuit-QED system | Transmon in a 3D cavity. T1/T2 given as parameters only. Thermodynamics experiment |
| 1912.03006v1 | 2019 | Jesper Ilves | Yasunobu Nakamura | On-demand generation and characterization of a microwave time-bin qubit | Photon-emitter transmon. Coherence in the supplement only (on arXiv) |
| 2503.05536v2 | 2025 | Takeaki Miyamura | Yasunobu Nakamura | Generation of Frequency-Tunable Shaped Single Microwave Photons Using a Fixed-Frequency Superconducting Qubit | Photon generation. Qubit T1/T2 likely only in a parameter table or appendix (on arXiv) |
| 2512.08328v2 | 2025 | Takeaki Miyamura | Yasunobu Nakamura | Deterministic Quantum Communication Between Fixed-Frequency Superconducting Qubits via Broadband Resonators | Two-chip state transfer. Qubit coherence table likely in an appendix (on arXiv) |
| 2309.13927v2 | 2023 | Shu Watanabe | Yasunobu Nakamura | ZZ-Interaction-Free Single-Qubit-Gate Optimization in Superconducting Qubits | Gate paper. Device T1/T2 likely only in an appendix |
| 2307.03232v2 | 2023 | Akhil Pratap Singh | Yasunobu Nakamura | Experimental demonstration of a high-fidelity virtual two-qubit gate | Gate/algorithm paper. Device coherence in an appendix at most |
| 1710.00467v1 | 2017 | Atsushi Noguchi | Yasunobu Nakamura | Qubit-assisted transduction for a detection of surface acoustic waves near the quantum limit | SAW resonator plus MW resonator plus qubit. SAW and MW resonator Q and qubit parameters, hybrid focus |
| 1808.03372v2 | 2018 | Atsushi Noguchi | Yasunobu Nakamura | Single-photon quantum regime of artificial radiation pressure on a surface acoustic wave resonator | SAW resonator plus SC circuit. Mechanical Q reported, not SC-circuit loss |
| 1602.01554v1 | 2016 | Atsushi Noguchi | Yasunobu Nakamura | Strong coupling in multimode quantum electromechanics | 3D loop-gap SC cavity plus membrane. Cavity linewidth given as a parameter |
| 2503.07559v3 | 2025 | C. W. Sandbo Chang | Yasunobu Nakamura | Josephson traveling-wave parametric amplifier based on low-intrinsic-loss coplanar lumped-element waveguide | JTWPA insertion loss (<1 dB to 12 GHz). Line loss rather than resonator or qubit Q |
| 2504.17145v2 | 2025 | Chih-Chiao Hung | Yasunobu Nakamura | Broadband Kinetic-Inductance Parametric Amplifiers with Impedance Engineering | KI amplifier. No coherence; may give film or resonator loss |

```
IDS
1104.5212 Nakamura
2002.01635 Nakamura
2005.02630 Nakamura
2202.06202 Nakamura
2309.04315 Nakamura
2409.04967 Nakamura
2504.15901 Nakamura
2505.02416 Nakamura
2607.17204 Nakamura
2608.25484 Nakamura
```
