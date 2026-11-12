/* levels-engine.js: energy levels of superconducting qubits for the Coherence Vault website, from the same Hamiltonians and
 * conventions as scqubits (https://scqubits.readthedocs.io), so the numbers can be checked against it.
 *
 *   Transmon / Cooper-pair box:  H = 4 EC (n - ng)^2 - EJ cos(phi), in the charge basis n = -ncut..ncut
 *                                (scqubits.Transmon). cos(phi) couples n to n +- 1 with EJ/2.
 *   Fluxonium:                   H = 4 EC n^2 + EL/2 phi^2 - EJ cos(phi - 2 pi flux), flux in units of Phi_0
 *                                (scqubits.Fluxonium), on a uniform phase grid with the 3-point second derivative,
 *                                Richardson-extrapolated from two grid spacings (error of order h^4).
 *
 * Both are real symmetric tridiagonal matrices, so the lowest eigenvalues come from Sturm-sequence bisection, which is
 * robust and needs no library. Energies are in the units of EJ, EC and EL (GHz for E/h in Coherence Vault).
 * web/tests/levels.test.js compares this file with scqubits reference spectra (scripts/scqubits_reference.py).
 *
 * Everything here is computed from parameters, so it is shown as a model value on the website and never stored.
 */
(function (root) {
  "use strict";

  // Number of eigenvalues of the tridiagonal matrix (diag d, off-diagonal e) below x.
  function sturmCount(d, e, x) {
    let count = 0, q = d[0] - x;
    if (q < 0) count++;
    for (let i = 1; i < d.length; i++) {
      q = d[i] - x - (e[i - 1] * e[i - 1]) / (q === 0 ? 1e-300 : q);
      if (q < 0) count++;
    }
    return count;
  }

  // The k lowest eigenvalues, ascending, by bisection to a relative tolerance.
  function lowestEigenvalues(d, e, k, tol = 1e-13) {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < d.length; i++) {
      const r = (i > 0 ? Math.abs(e[i - 1]) : 0) + (i < e.length ? Math.abs(e[i]) : 0);
      lo = Math.min(lo, d[i] - r); hi = Math.max(hi, d[i] + r);
    }
    const out = [];
    let start = lo;
    for (let j = 0; j < Math.min(k, d.length); j++) {
      let a = start, b = hi;
      const scale = Math.max(1, Math.abs(lo), Math.abs(hi));
      while (b - a > tol * scale) {
        const m = 0.5 * (a + b);
        if (sturmCount(d, e, m) > j) b = m; else a = m;
      }
      out.push(0.5 * (a + b));
      start = a;
    }
    return out;
  }

  // One eigenvector of a tridiagonal matrix for a known eigenvalue, by inverse iteration (Thomas algorithm), normalised
  // to sum v^2 = 1. Vectors in `ortho` (eigenvectors already found) are projected out after each sweep, so a nearly
  // degenerate pair still comes out orthogonal; for a well separated spectrum this changes nothing.
  function eigenvector(d, e, lambda, iters = 3, ortho = []) {
    const n = d.length, shift = lambda + 1e-10 * Math.max(1, Math.abs(lambda));
    let v = new Float64Array(n).fill(1 / Math.sqrt(n));
    for (let it = 0; it < iters; it++) {
      const c = new Float64Array(n), y = new Float64Array(n);
      let bet = d[0] - shift;
      y[0] = v[0] / bet;
      for (let i = 1; i < n; i++) {
        c[i] = e[i - 1] / bet;
        bet = d[i] - shift - e[i - 1] * c[i];
        if (bet === 0) bet = 1e-300;
        y[i] = (v[i] - e[i - 1] * y[i - 1]) / bet;
      }
      for (let i = n - 2; i >= 0; i--) y[i] -= c[i + 1] * y[i + 1];
      for (const u of ortho) { let dot = 0; for (let i = 0; i < n; i++) dot += u[i] * y[i]; for (let i = 0; i < n; i++) y[i] -= dot * u[i]; }
      let norm = 0;
      for (let i = 0; i < n; i++) norm += y[i] * y[i];
      norm = Math.sqrt(norm);
      v = y.map(x => x / norm);
    }
    return v;
  }
  // The k lowest eigenpairs of a tridiagonal matrix: {E, psi}, psi[i] normalised to sum psi^2 = 1 (sign arbitrary).
  function lowestEigenpairs(d, e, k) {
    const E = lowestEigenvalues(d, e, k), psi = [];
    E.forEach(lambda => psi.push(eigenvector(d, e, lambda, 3, psi)));
    return { E, psi };
  }

  // ---------------------------------------------------------------- transmon (charge basis, as scqubits.Transmon)
  function transmonMatrix(EJ, EC, ng = 0, ncut = 30) {
    const n = 2 * ncut + 1, d = new Float64Array(n), e = new Float64Array(n - 1);
    for (let i = 0; i < n; i++) { const q = i - ncut - ng; d[i] = 4 * EC * q * q; }
    e.fill(-EJ / 2);
    return { d, e };
  }
  function transmonLevels(EJ, EC, ng = 0, k = 6, ncut = 30) {
    const { d, e } = transmonMatrix(EJ, EC, ng, ncut);
    return lowestEigenvalues(d, e, k);
  }
  // The k lowest transmon states in the charge basis: n[j] = j - ncut, psi[i][j] the amplitude of state i on charge
  // state n[j] (real, sum_j psi^2 = 1). At ng = 0 the eigenstates have definite parity in n (psi_0 even, psi_1 odd);
  // at ng = 1/2 the symmetry is n -> 1 - n instead, so |psi|^2 is mirrored about n = 1/2, not about n = 0.
  function transmonStates(EJ, EC, ng = 0, k = 2, ncut = 30) {
    const { d, e } = transmonMatrix(EJ, EC, ng, ncut);
    const { E, psi } = lowestEigenpairs(d, e, k);
    return { n: Array.from({ length: 2 * ncut + 1 }, (_, j) => j - ncut), E, psi };
  }

  // ---------------------------------------------------------------- fluxonium (phase grid)
  function fluxoniumGrid(EJ, EC, EL, flux, N) {
    // Wide enough for the harmonic envelope and the cosine wells: several oscillator lengths and at least 5 pi.
    const lzpf = Math.pow(8 * EC / Math.max(EL, 1e-9), 0.25);
    const L = Math.max(5 * Math.PI, 14 * lzpf);
    const h = 2 * L / (N - 1), d = new Float64Array(N), e = new Float64Array(N - 1), phi = new Float64Array(N);
    const kin = 4 * EC / (h * h);
    for (let i = 0; i < N; i++) {
      const p = -L + i * h;
      phi[i] = p;
      d[i] = 2 * kin + 0.5 * EL * p * p - EJ * Math.cos(p - 2 * Math.PI * flux);
    }
    e.fill(-kin);
    return { d, e, phi, h };
  }
  function fluxoniumLevels(EJ, EC, EL, flux = 0.5, k = 6, N = 1201) {
    const a = fluxoniumGrid(EJ, EC, EL, flux, N), b = fluxoniumGrid(EJ, EC, EL, flux, 2 * N - 1);
    const Ea = lowestEigenvalues(a.d, a.e, k), Eb = lowestEigenvalues(b.d, b.e, k);
    return Eb.map((x, i) => (4 * x - Ea[i]) / 3);           // Richardson: grid error goes as h^2
  }
  function fluxoniumPotential(EJ, EL, flux, phi) { return 0.5 * EL * phi * phi - EJ * Math.cos(phi - 2 * Math.PI * flux); }
  // The k lowest fluxonium states on the phase grid: psi[i][j] at phi[j], normalised as a continuum wavefunction,
  // sum_j psi^2 h = 1 (so psi^2 is a density per radian). E are the eigenvalues of this grid (not Richardson
  // extrapolated, since the vectors belong to this matrix); they differ from fluxoniumLevels by order h^2.
  // At flux = 1/2 (and 0) the potential is even in phi and the grid is symmetric, so psi_0 is even and psi_1 odd.
  function fluxoniumStates(EJ, EC, EL, flux = 0.5, k = 3, N = 1201) {
    const g = fluxoniumGrid(EJ, EC, EL, flux, N);
    const { E, psi } = lowestEigenpairs(g.d, g.e, k);
    const s = 1 / Math.sqrt(g.h);
    return { phi: g.phi, h: g.h, E, psi: psi.map(v => v.map(x => x * s)) };
  }

  // ---------------------------------------------------------------- summaries
  // Transition frequencies and anharmonicity from a list of levels.
  function summary(E) {
    const f01 = E[1] - E[0], f12 = E[2] - E[1];
    return { f01, f12, anharmonicity: f12 - f01, levels: E.map(x => x - E[0]) };
  }
  // Asymptotic charge dispersion of the 0-1 transition (Koch et al. 2007, eq. 2.5): |eps_1| + |eps_0|, since the two
  // levels swing in opposite directions.
  function chargeDispersionKoch(EJ, EC) {
    const eps = m => EC * Math.pow(2, 4 * m + 5) / (m === 0 ? 1 : 1) * Math.sqrt(2 / Math.PI) * Math.pow(EJ / (2 * EC), m / 2 + 0.75) * Math.exp(-Math.sqrt(8 * EJ / EC));
    return eps(0) + eps(1);
  }
  // Transmon at the charge sweet spot ng = 0.5 and at ng = 0, and the charge dispersion of the 0-1 transition.
  function transmonSummary(EJ, EC, ncut = 30) {
    const A = transmonLevels(EJ, EC, 0, 4, ncut), B = transmonLevels(EJ, EC, 0.5, 4, ncut);
    const s = summary(A);
    s.chargeDispersion01 = Math.abs((A[1] - A[0]) - (B[1] - B[0]));
    s.chargeDispersion0 = Math.abs(A[0] - B[0]);
    s.chargeDispersion1 = Math.abs(A[1] - B[1]);
    // The eigenvalues are bisected to about 1e-10 EC, so a dispersion below ~1e-8 EC is round-off, not physics. There
    // the asymptotic formula of Koch et al. 2007 (eq. 2.5) takes over: eps_m = (-1)^m EC 2^(4m+5)/m! sqrt(2/pi)
    // (EJ/2EC)^(m/2+3/4) exp(-sqrt(8EJ/EC)) is the full swing of level m between ng = 0 and 1/2.
    s.chargeDispersion01Asymptotic = chargeDispersionKoch(EJ, EC);
    s.chargeDispersion01Resolved = s.chargeDispersion01 > 1e-8 * EC;
    if (!s.chargeDispersion01Resolved) s.chargeDispersion01 = s.chargeDispersion01Asymptotic;
    // The asymptotic transmon formulas (Koch et al. 2007), shown next to the exact numbers for teaching.
    s.f01_approx = Math.sqrt(8 * EJ * EC) - EC;
    s.ejec = EJ / EC;
    return s;
  }
  function fluxoniumSummary(EJ, EC, EL, flux = 0.5) { return summary(fluxoniumLevels(EJ, EC, EL, flux, 4)); }

  const api = { sturmCount, lowestEigenvalues, eigenvector, lowestEigenpairs, transmonMatrix, transmonLevels, transmonStates, transmonSummary,
    fluxoniumGrid, fluxoniumLevels, fluxoniumPotential, fluxoniumStates, fluxoniumSummary, summary };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.QVLevels = api;
})(typeof window !== "undefined" ? window : globalThis);
