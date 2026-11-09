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
process.exit(fails ? 1 : 0);
