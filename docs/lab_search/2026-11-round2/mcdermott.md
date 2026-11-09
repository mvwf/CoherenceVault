# McDermott lab (Robert McDermott, UW–Madison): candidate papers

**Scope note.** arXiv API query `au:McDermott_R` (49 hits, all metadata read). The other API queries (`au:"Robert McDermott"`, `au:McDermott_Robert`, a category-restricted `au:McDermott`) returned HTTP 429 or nothing. To fill the gap I used the arXiv web author search: "McDermott, R" (70 hits), "McDermott, Robert" (19 hits) and plain "McDermott" (432 hits, keyword-filtered for superconducting topics). The plain search turned up no further UW papers, so the list should cover the lab's whole arXiv history. An `id_list` API call confirmed the last author of the three papers that only the web search found (1806.07930, 2203.06577, 2301.05696). All other rows come from API records. Papers by other R. McDermotts were dropped: plasma physics/ASDEX, voting, math, dark photons. **Omitted because already in `existing_all.tsv`:** 2506.00193 (Weeden, McDermott last), cond-mat/0405710, cond-mat/0507622, cond-mat/0602432, 0708.2125 (these four are joint with Martinis, who is last author), and 2503.11010 (Ke/C.-D. Chen). **Not listed because McDermott is not last author:** the joint Plourde (Syracuse)–McDermott papers 2203.06586 (Iaia, phonon downconversion), 2402.15471 (Yelton) and 2303.00625 (Dodge), plus 0812.3645 and 1008.1036. Also not listed: 2405.04642 (Bratrud, underground charge noise, last author Bowring), 2106.08406 (Tennant, last author Rosen), the Eriksson quantum-dot and Saffman atom papers, and the Vavilov/Wilhelm theory papers. **Excluded as theory or non-device:** 0802.1511, 1107.0073, 1408.0390, 1502.01564, 1710.04645 (perspective; Ohki last), and 2103.06803 (Rafferty, antenna modes, mainly calculation). Also excluded: SLUG amplifier and photon-counter papers with no qubit coherence (1011.4329, 1109.5209, 1705.01687).

## Candidates

| arXiv ID (version) | v1 year | First author | Last author(s) | Title | Device type(s) | Why it qualifies (which numbers) | Confidence |
|---|---|---|---|---|---|---|---|
| 1210.1545v1 | 2012 | U. Patel | R. McDermott | Coherent Josephson phase qubit with a single crystal silicon capacitor | Phase qubit with crystalline-Si (SOI membrane) shunt capacitor | T1 up to 1.6 us vs. amorphous-dielectric phase qubits; dielectric loss of c-Si capacitor | high |
| 1604.00877v1 | 2016 | P. Kumar | R. McDermott | Origin and Suppression of 1/f Magnetic Flux Noise | dc SQUIDs / thin films with surface treatments | 1/f flux-noise PSD and spin susceptibility before/after O2-removing surface treatment (>5x reduction); no qubit T1 | medium |
| 1605.01996v3 | 2016 | M. A. Beck | R. McDermott | Optimized Coplanar Waveguide Resonators for a Superconductor-Atom Interface | Superconducting CPW resonators (with Cu electrodes), 4.2 K | Measured resonator Q > 10^4 at 4.2 K vs. geometry | medium |
| 1610.09351v1 | 2016 | U. Patel | R. McDermott | Phonon-Mediated Quasiparticle Poisoning of Superconducting Microwave Resonators | Al CPW resonators with QP injector junctions and normal-metal traps | Qi degradation vs. injected QP power, poisoning timescales, >10x reduction with traps | high |
| 1806.07930v1 | 2018 | Edward Leonard | Robert McDermott | Digital coherent control of a superconducting qubit | Transmon driven by on-chip SFQ pulse generator | Qubit T1/T2 and SFQ-induced QP-poisoning degradation of T1 | high |
| 1905.13712v1 | 2019 | B. G. Christensen | R. McDermott | Anomalous Charge Noise in Superconducting Qubits | Weakly charge-sensitive transmons (several geometries) | Charge-noise PSD S_q(1 Hz) = 2.9e-4 e^2/Hz, alpha = 1.93, offset-charge jump rates; device parameters | medium |
| 2012.06029v2 | 2020 | C. D. Wilen | R. McDermott | Correlated Charge Noise and Relaxation Errors in Superconducting Qubits | Multi-qubit charge-sensitive transmon chip | Qubit T1, correlated charge jumps and transient T1 suppression (radiation impacts), QP rates | high |
| 2203.06577v1 | 2022 | Chuan-Hong Liu | Robert McDermott | Quasiparticle Poisoning of Superconducting Qubits from Resonant Absorption of Pair-breaking Photons | Charge-sensitive transmons with different antenna geometries | Charge-parity switching (QP poisoning) rates vs. geometry/blackbody temperature; qubit T1 | high |
| 2301.05696v1 | 2023 | Chuan-Hong Liu | Robert McDermott | Single Flux Quantum-Based Digital Control of Superconducting Qubits in a Multi-Chip Module | Transmon qubit chip flip-chip bonded to SFQ driver chip | Qubit T1/T2 with SFQ driver active/idle, QP poisoning from SFQ chip; gate fidelity | high |

## Borderline

| arXiv ID (version) | v1 year | First author | Last author | Title | Reason |
|---|---|---|---|---|---|
| 0802.1518v1 | 2008 | S. Sendelbach | R. McDermott | Magnetism in SQUIDs at Millikelvin Temperatures | Flux noise / surface-spin magnetism in dc SQUIDs; no coherence or loss numbers, only flux vs. T |
| 1312.7579v1 | 2013 | D. Hover | R. McDermott | High Fidelity Qubit Readout with the SLUG Microwave Amplifier | Readout paper; qubit T1 may only be quoted in passing (not checked) |
| 1803.01014v1 | 2018 | A. Opremcak | R. McDermott | Measurement of a Superconducting Qubit with a Microwave Photon Counter | Readout via JPM; qubit/device parameters (T1) likely only in supplement; whether the arXiv version includes the supplement was not checked |
| 2008.02346v1 | 2020 | A. Opremcak | R. McDermott | High-Fidelity Measurement of a Superconducting Qubit using an On-Chip Microwave Photon Counter | Readout via on-chip JPM; qubit T1 likely in a device table or supplement (not checked) |

## Machine-readable

```
IDS
1210.1545 McDermott
1604.00877 McDermott
1605.01996 McDermott
1610.09351 McDermott
1806.07930 McDermott
1905.13712 McDermott
2012.06029 McDermott
2203.06577 McDermott
2301.05696 McDermott
```
