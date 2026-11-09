// Checks web/levels-engine.js against scqubits (web/tests/levels_reference.json, from scripts/scqubits_reference.py).
//   node web/tests/levels.test.js
// Transition energies E_i - E_0 must agree with scqubits to 1e-6 relative or 1e-7 GHz, whichever is larger.
const path = require("path");
const L = require(path.join(__dirname, "..", "levels-engine.js"));
const ref = require(path.join(__dirname, "levels_reference.json"));

let fails = 0, worst = 0;
for (const c of ref.cases) {
  const E = c.kind === "transmon" ? L.transmonLevels(c.EJ, c.EC, c.ng, 6, 30) : L.fluxoniumLevels(c.EJ, c.EC, c.EL, c.flux, 6);
  for (let i = 1; i < 6; i++) {
    const want = c.evals[i] - c.evals[0], got = E[i] - E[0];
    const err = Math.abs(got - want), tol = Math.max(1e-7, 1e-6 * Math.abs(want));
    worst = Math.max(worst, err / Math.max(Math.abs(want), 1e-9));
    if (err > tol) {
      fails++;
      console.log(`FAIL ${c.kind} ${c.name || ""} EJ=${c.EJ} EC=${c.EC}${c.EL != null ? " EL=" + c.EL : ""} ${c.ng != null ? "ng=" + c.ng : "flux=" + c.flux} level ${i}: ${got} vs scqubits ${want}`);
    }
  }
}
console.log(`${ref.cases.length} cases against scqubits ${ref.scqubits}, worst relative error ${worst.toExponential(2)}, ${fails} failures`);

// ---------------------------------------------------------------- wavefunctions (eigenvectors by inverse iteration)
// The states behind the charge-basis and potential panels of #/levels: normalisation, residual, parity and localisation.
let wfFails = 0;
const check = (ok, msg) => { if (!ok) { wfFails++; console.log(`FAIL ${msg}`); } };
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const mirrorErr = (v, sign) => Math.max(...Array.from(v, (x, i) => Math.abs(x - sign * v[v.length - 1 - i])));

// Transmon: sum |psi|^2 = 1, (H - E) psi = 0, orthogonal states, and parity in n at ng = 0 (psi_0 even, psi_1 odd).
// ng = 1/2 is a sweet spot of the spectrum but not a parity point in the charge basis: there the symmetry is
// n -> 1 - n, so |psi|^2 is mirrored about n = 1/2.
for (const [EJ, EC, ng] of [[15, 0.25, 0], [15, 0.25, 0.5], [1, 1, 0], [1, 1, 0.5], [80, 0.02, 0.3]]) {
  const S = L.transmonStates(EJ, EC, ng, 2, 30), { d, e } = L.transmonMatrix(EJ, EC, ng, 30);
  const tag = `transmon EJ=${EJ} EC=${EC} ng=${ng}`;
  S.psi.forEach((v, i) => {
    check(Math.abs(dot(v, v) - 1) < 1e-12, `${tag} psi_${i} norm ${dot(v, v)}`);
    const res = Math.sqrt(v.reduce((s, x, j) => s + ((d[j] - S.E[i]) * x + (j ? e[j - 1] * v[j - 1] : 0) + (j < d.length - 1 ? e[j] * v[j + 1] : 0)) ** 2, 0));
    check(res < 1e-9 * Math.max(1, Math.abs(S.E[i])), `${tag} psi_${i} residual ${res}`);
  });
  check(Math.abs(dot(S.psi[0], S.psi[1])) < 1e-10, `${tag} <psi0|psi1> = ${dot(S.psi[0], S.psi[1])}`);
  check(Math.abs(S.E[1] - S.E[0] - (L.transmonLevels(EJ, EC, ng, 2, 30)[1] - L.transmonLevels(EJ, EC, ng, 2, 30)[0])) < 1e-12, `${tag} states and levels disagree`);
  if (ng === 0) {
    check(mirrorErr(S.psi[0], 1) < 1e-8, `${tag} psi_0 not even in n`);
    check(mirrorErr(S.psi[1], -1) < 1e-8, `${tag} psi_1 not odd in n`);
    check(Math.abs(S.psi[1][30]) < 1e-8, `${tag} psi_1(n=0) should vanish`);
  }
  if (ng === 0.5) {
    // |psi(n)|^2 = |psi(1 - n)|^2: compare n = j - 30 with 1 - n, index 61 - j, for j = 1..60.
    const p = S.psi[0].map(x => x * x);
    check(Math.max(...p.slice(1).map((x, k) => Math.abs(x - p[61 - (k + 1)]))) < 1e-8, `${tag} |psi_0|^2 not mirrored about n = 1/2`);
    check(mirrorErr(S.psi[0], 1) > 1e-3 || EJ / EC > 200, `${tag} psi_0 unexpectedly even about n = 0 at ng = 1/2`);
  }
}
// Charge spread: <(n - ng)^2> of psi_0 grows with EJ/EC and tends to the harmonic value sqrt(EJ / 32 EC).
const spread = (EJ, EC) => { const S = L.transmonStates(EJ, EC, 0, 1, 30); return S.psi[0].reduce((s, x, j) => s + x * x * S.n[j] ** 2, 0); };
check(spread(1, 1) < spread(15, 0.25) && spread(15, 0.25) < spread(80, 0.02), "charge spread does not grow with EJ/EC");
check(Math.abs(spread(80, 0.02) / Math.sqrt(80 / (32 * 0.02)) - 1) < 0.02, `charge spread at EJ/EC = 4000 is ${spread(80, 0.02)}, harmonic ${Math.sqrt(80 / 0.64)}`);
// Cooper-pair box at ng = 1/2: psi_0 is (|0> + |1>)/sqrt2 up to corrections of order EJ/EC.
{ const S = L.transmonStates(0.1, 2, 0.5, 2, 30); const p = S.psi[0].map(x => x * x);
  check(Math.abs(p[30] - 0.5) < 2e-3 && Math.abs(p[31] - 0.5) < 2e-3, `CPB psi_0 at ng = 1/2 is not (|0> + |1>)/sqrt2: ${p[30]} ${p[31]}`); }

// Fluxonium: continuum normalisation, residual, parity at half flux (psi_0 even, psi_1 odd in phi) and at zero flux,
// and localisation into separate wells at flux = 0.45.
for (const flux of [0.5, 0]) {
  const S = L.fluxoniumStates(6, 1.2, 0.8, flux, 3), g = L.fluxoniumGrid(6, 1.2, 0.8, flux, 1201), tag = `fluxonium flux=${flux}`;
  check(Math.max(...Array.from(S.phi, (p, i) => Math.abs(p + S.phi[S.phi.length - 1 - i]))) < 1e-12, `${tag} grid not symmetric about 0`);
  S.psi.forEach((v, i) => {
    check(Math.abs(dot(v, v) * S.h - 1) < 1e-12, `${tag} psi_${i} sum psi^2 h = ${dot(v, v) * S.h}`);
    const res = Math.sqrt(v.reduce((s, x, j) => s + ((g.d[j] - S.E[i]) * x + (j ? g.e[j - 1] * v[j - 1] : 0) + (j < g.d.length - 1 ? g.e[j] * v[j + 1] : 0)) ** 2, 0) * S.h);
    check(res < 1e-8 * Math.max(1, Math.abs(S.E[i])), `${tag} psi_${i} residual ${res}`);
  });
  check(mirrorErr(S.psi[0], 1) < 1e-8, `${tag} psi_0 not even in phi`);
  check(mirrorErr(S.psi[1], -1) < 1e-8, `${tag} psi_1 not odd in phi`);
  check(mirrorErr(S.psi[2], 1) < 1e-8, `${tag} psi_2 not even in phi`);
  const Egrid = S.E, Eext = L.fluxoniumLevels(6, 1.2, 0.8, flux, 3);
  // The single grid (h = 0.043 rad) sits about 1 MHz below the Richardson-extrapolated levels, the expected O(h^2) error.
  check(Math.max(...Egrid.map((x, i) => Math.abs(x - Eext[i]))) < 5e-3, `${tag} grid eigenvalues far from the extrapolated levels: ${Egrid.map((x, i) => x - Eext[i])}`);
}
{ const S = L.fluxoniumStates(6, 1.2, 0.8, 0.45, 2), mean = v => v.reduce((s, x, j) => s + x * x * S.phi[j], 0) * S.h;
  const m0 = mean(S.psi[0]), m1 = mean(S.psi[1]);
  // The well at phi = +0.9 pi has the lower parabola energy, so psi_0 localises there and psi_1 in the well at -1.1 pi.
  check(m0 > 1 && m1 < -1, `fluxonium flux=0.45 <phi> = ${m0}, ${m1}: the pair should localise in separate wells`);
  const S5 = L.fluxoniumStates(6, 1.2, 0.8, 0.5, 2);
  check(Math.abs(mean(S5.psi[0])) < 1e-8 && Math.abs(mean(S5.psi[1])) < 1e-8, "fluxonium flux=0.5 <phi> should vanish"); }
console.log(`wavefunction checks: ${wfFails} failures`);
process.exit(fails || wfFails ? 1 : 0);
