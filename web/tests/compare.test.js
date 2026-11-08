// Checks web/compare-engine.js.   node web/tests/compare.test.js
const path = require("path");
const C = require(path.join(__dirname, "..", "compare-engine.js"));
let fails = 0;
const check = (name, ok, got) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}`}`); if (!ok) fails++; };
const near = (a, b, rel = 1e-12) => Math.abs(a - b) <= rel * Math.abs(b);

check("T1 of 102e-6 s shows as 102 µs", near(C.toDisplay("T1", 102e-6), 102, 1e-12) && C.displayUnit("T1") === "µs", C.toDisplay("T1", 102e-6));
check("f01 of 4.711e9 Hz shows as 4.711 GHz", near(C.toDisplay("f01", 4.711e9), 4.711), C.toDisplay("f01", 4.711e9));
check("Q keeps its value", C.toDisplay("Q", 3.2e6) === 3.2e6 && C.displayUnit("Q") === "", C.toDisplay("Q", 3.2e6));
// Q = 2 pi f T1: a 5 GHz qubit with T1 = 100 us has Q = 2 pi * 5e9 * 1e-4 = 3.14159e6.
check("Q from T1 = 100 µs at 5 GHz", near(C.qFromT1(100, 5), 2 * Math.PI * 5e9 * 100e-6), C.qFromT1(100, 5));
check("T1 from Q round trip", near(C.t1FromQ(C.qFromT1(123.4, 4.2), 4.2), 123.4), C.t1FromQ(C.qFromT1(123.4, 4.2), 4.2));
check("median, odd count", C.median([3, 1, 2]) === 2, C.median([3, 1, 2]));
check("median, even count", C.median([4, 1, 3, 2]) === 2.5, C.median([4, 1, 3, 2]));
check("median ignores NaN", C.median([NaN, 5]) === 5, C.median([NaN, 5]));
const e = C.ecdf([30, 10, 20, 40]);
check("ecdf sorted with fractions", JSON.stringify(e) === JSON.stringify([{ x: 10, f: 0.25 }, { x: 20, f: 0.5 }, { x: 30, f: 0.75 }, { x: 40, f: 1 }]), e);
const st = C.ecdfSteps([1, 2]);
check("ecdf staircase", JSON.stringify(st) === JSON.stringify([{ x: 1, y: 0 }, { x: 1, y: 0.5 }, { x: 2, y: 0.5 }, { x: 2, y: 1 }]), st);
check("jitter stays inside the strip", [...Array(200).keys()].every(i => Math.abs(C.jitter(i)) <= 0.28), null);
check("jitter is repeatable", C.jitter(7) === C.jitter(7), null);
check("pin round trip with ~ in a citekey", JSON.stringify(C.parsePin(C.pinId("a~b", "D1"))) === JSON.stringify({ citekey: "a~b", device: "D1" }), C.parsePin("a~b~D1"));
check("pins parsed, duplicates and junk dropped", JSON.stringify(C.parsePins("x~D1,,x~D1,bad,y~D2")) === JSON.stringify(["x~D1", "y~D2"]), C.parsePins("x~D1,,x~D1,bad,y~D2"));
check("agreement same", C.agreement(["Nb", "Nb"]) === "same", C.agreement(["Nb", "Nb"]));
check("agreement differs", C.agreement(["Nb", "Ta", ""]) === "differs", C.agreement(["Nb", "Ta", ""]));
check("agreement partial when one column is silent", C.agreement(["Nb", ""]) === "partial" && C.agreement(["Nb", "Nb", ""]) === "partial", C.agreement(["Nb", "Nb", ""]));
// links into Qublitz's Fridge Noise Explorer
{
  const line = { parts: [{ part: "attenuator", stage: "4K", dB: 20 }, { part: "lowpass_filter", stage: "mxc" }, { part: "attenuator", stage: "mxc", dB: 30, count: 2 }, { part: "attenuator", stage: "mxc", dB: 10, optional: true }] };
  const q = C.qublitzFridge(line, 20);
  check("a line on 4 K and MXC loads exactly, counting repeats, skipping optional parts and filters", q.exact && q.url.endsWith("?T=300,50,4,0.7,0.02&A=0,0,20,0,60&from=qvault"), q.url);
  const cp = C.qublitzFridge({ parts: [{ part: "attenuator", stage: "cold_plate", dB: 20 }, { part: "attenuator", stage: "mxc", dB: 20 }] });
  check("a cold-plate attenuator links to the comparison table instead", !cp.exact && cp.url.endsWith("#qvCard"), cp.url);
  const unk = C.qublitzFridge({ parts: [{ part: "attenuator", stage: "4K", dB: null }] });
  check("an attenuator without a stated dB is never guessed", !unk.exact);
  check("more than 60 dB on one stage does not load", !C.qublitzFridge({ parts: [{ part: "attenuator", stage: "mxc", dB: 40, count: 2 }] }).exact);
}
process.exit(fails ? 1 : 0);
