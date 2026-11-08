// Checks web/physics-engine.js against values worked out by hand.   node web/tests/physics.test.js
const path = require("path");
const P = require(path.join(__dirname, "..", "physics-engine.js"));
let fails = 0;
const near = (name, got, want, rel = 1e-6) => {
  const ok = Math.abs(got - want) <= rel * Math.abs(want);
  console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${Number(got).toPrecision(6)} (expected ${want})`);
  if (!ok) fails++;
};
const yes = (name, cond) => { console.log(`${cond ? "ok  " : "FAIL"} ${name}`); if (!cond) fails++; };

near("Q of T1 = 100 us at 5 GHz", P.qFromT1(100, 5), 2 * Math.PI * 5e9 * 100e-6);
near("T1 round trip through Q", P.t1FromQ(P.qFromT1(123, 4.2), 4.2), 123, 1e-12);
near("Tphi from T1 = 100, T2 = 100 us", P.tphi(100, 100), 200);           // 1/100 - 1/200 = 1/200
yes("Tphi infinite at the 2T1 limit", P.tphi(100, 200) === Infinity && P.tphi(100, 210) === Infinity);
near("T2 from T1 and Tphi round trip", P.t2From(100, P.tphi(100, 150)), 150, 1e-12);
near("T2 with no dephasing is 2T1", P.t2From(80, Infinity), 160, 1e-12);
// g = 100 MHz, delta = 1000 MHz, kappa = 1 MHz: gamma = 2 pi * 1 MHz * 0.01 = 2 pi * 1e4 /s, T1 = 15.915 us
near("Purcell T1, g 100, delta 1000, kappa 1 MHz", P.purcellT1(100, 1000, 1), 1 / (2 * Math.PI * 0.01));
// TLS model limits: far above n_c Qi -> Q_other, at n -> 0 and T -> 0 it is the parallel sum
const m = { qtls0: 1e6, qother: 1e7, nc: 10, beta: 0.5, f_GHz: 6, T_mK: 1 };
near("TLS Qi at n -> 0, T -> 0", P.tlsQi(1e-9, m), 1 / (1e-6 + 1e-7), 1e-6);
near("TLS Qi at n >> n_c", P.tlsQi(1e14, m), 1e7, 1e-3);
// tanh(h f / 2 kB T) at 6 GHz and 144 mK: h f / 2 kB T = 0.9998, tanh = 0.7615
near("TLS thermal saturation factor", 1 / P.tlsQi(1e-9, { ...m, qother: 1e300, T_mK: 144 }) * 1e6, Math.tanh(P.H * 6e9 / (2 * P.KB * 0.144)), 1e-9);
// Fit recovers the model from noiseless synthetic points
const truth = { qtls0: 3e5, qother: 5e6, nc: 3, beta: 0.5, f_GHz: 6, T_mK: 10 };
const pts = [1e-2, 1e-1, 1, 10, 1e2, 1e3, 1e4, 1e5, 1e6].map(n => ({ n, q: P.tlsQi(n, truth) }));
const fit = P.fitTLS(pts, { f_GHz: 6, T_mK: 10 });
near("TLS fit Q_TLS0", fit.qtls0, 3e5, 1e-3);
near("TLS fit Q_other", fit.qother, 5e6, 1e-3);
near("TLS fit n_c", fit.nc, 3, 1e-2);
yes("TLS fit residual tiny", fit.rms < 1e-4);
near("median of even list", P.median([4, 1, 3, 2]), 2.5);
const s = P.spread([1, 2, 4]);
near("spread max/min", s.ratio, 4); near("spread median", s.median, 2);
const d = P.doubling([{ x: 2000, y: 1 }, { x: 2002, y: 2 }, { x: 2004, y: 4 }, { x: 2006, y: 8 }]);
near("doubling time", d.years, 2, 1e-12);
const fr = P.frontier([{ x: 1, y: 3 }, { x: 2, y: 1 }, { x: 3, y: 5 }, { x: 3, y: 4 }, { x: 4, y: 5 }]);
yes("frontier keeps only new records", fr.length === 2 && fr[1].y === 5);
yes("bucketOf", P.bucketOf(0.5, [{ hi: 0.1 }, { lo: 0.1, hi: 0.4 }, { lo: 0.4 }]) === 2);
yes("ecdf ends at 1", P.ecdf([3, 1, 2]).at(-1).y === 1);
near("derived Q", P.DERIVED.Q_from_T1.f({ T1_us: "100", f01_GHz: "5" }), P.qFromT1(100, 5));
yes("derived missing value is null", P.DERIVED.T2E_over_2T1.f({ T1_us: "100", T2E_us: "" }) === null);
process.exit(fails ? 1 : 0);
