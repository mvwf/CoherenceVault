/* fab-engine.js: the physics behind the Fab Lab page (fablab.js). Pure functions, tested by web/tests/fab.test.js.
 *
 * From room-temperature resistance to qubit frequency, the standard chain is
 *   Rn = RA / A                                   (resistance-area product of the barrier, junction area)
 *   Ic = pi Delta / (2 e Rn)                      (Ambegaokar and Baratoff, Phys. Rev. Lett. 10, 486 (1963), T << Tc)
 *   Delta = 1.764 kB Tc                           (BCS gap at zero temperature)
 *   EJ = hbar Ic / (2 e) = Phi0 Ic / (2 pi)       (Josephson energy), so EJ/h = Ic / (4 pi e)
 *   EC = e^2 / (2 C_Sigma)                        (charging energy)
 *   f01 from the transmon Hamiltonian (levels-engine.js, checked against scqubits)
 * Because f01 is close to sqrt(8 EJ EC), a relative spread s in Rn gives about s/2 in f01.
 *
 * The shadow-evaporation geometry is the textbook one: a beam tilted by theta from the substrate normal shifts the
 * pattern of an opening in a resist of height h by h tan(theta) at the substrate.
 */
(function (root) {
  "use strict";
  const e = 1.602176634e-19, hPl = 6.62607015e-34, kB = 1.380649e-23;
  const hbar = hPl / (2 * Math.PI), Phi0 = hPl / (2 * e);

  const gapFromTc = TcK => 1.764 * kB * TcK;                              // J
  const gap_ueV = TcK => gapFromTc(TcK) / e * 1e6;                       // micro-eV
  // Critical current (A) of a junction with normal-state resistance Rn (Ohm), from Ambegaokar-Baratoff at T = 0.
  const icFromRn = (RnOhm, TcK = 1.2) => Math.PI * gapFromTc(TcK) / (2 * e * RnOhm);
  const ejGHzFromIc = IcA => IcA / (4 * Math.PI * e) / 1e9;                // EJ/h in GHz
  const ejGHzFromRn = (RnOhm, TcK = 1.2) => ejGHzFromIc(icFromRn(RnOhm, TcK));
  const rnFromEjGHz = (ejGHz, TcK = 1.2) => Math.PI * gapFromTc(TcK) / (2 * e) / (ejGHz * 1e9 * 4 * Math.PI * e);
  const ecGHzFromC = CfF => e * e / (2 * CfF * 1e-15) / hPl / 1e9;        // EC/h in GHz
  const cFromEcGHz = ecGHz => e * e / (2 * ecGHz * 1e9 * hPl) * 1e15;     // fF
  const icRnProduct_uV = (TcK = 1.2) => Math.PI * gapFromTc(TcK) / (2 * e) * 1e6;

  // Junction resistance from the barrier's RA (Ohm um^2) and the overlap area (um^2), and the room-temperature to
  // cold ratio. The cold resistance is what Ambegaokar-Baratoff needs. The ratio is process dependent and an input.
  const rnFromRA = (RA, areaUm2) => RA / areaUm2;

  // Relative frequency spread from a relative Rn (or Ic) spread, to first order: f01 ~ sqrt(EJ) ~ Rn^(-1/2).
  const freqSpreadFromRnSpread = s => s / 2;
  // Relative frequency shift from a relative Rn change (aging): df/f ~ -(1/2) dRn/Rn.
  const freqShiftFromRnChange = d => -d / 2;

  // Shadow evaporation. Lateral shift (same units as h) of a deposit made at angle theta (degrees from normal).
  const shadowShift = (h, thetaDeg) => h * Math.tan(thetaDeg * Math.PI / 180);
  // Dolan bridge: an opening split by a suspended bridge of width b, resist height h under the bridge. Two
  // evaporations at +theta and -theta shift the two halves toward each other by h tan(theta) each, so they meet under
  // the bridge with an overlap 2 h tan(theta) - b (zero if the shadows do not reach). Width is the line width.
  function dolanOverlap(h, thetaDeg, b) { return Math.max(0, 2 * shadowShift(h, thetaDeg) - b); }
  // Manhattan (cross-type) junction: two orthogonal trenches of widths w1 and w2 in a resist of height h. An evaporation
  // along trench 1 at angle theta fills trench 1 but is shadowed in trench 2 when h tan(theta) > w2 (the beam hits
  // the wall before the floor), and the reverse for the second evaporation. The junction is the w1 x w2 crossing.
  function manhattan(h, thetaDeg, w1, w2) {
    const s = shadowShift(h, thetaDeg);
    return { area: w1 * w2, shadowsOther1: s > w2, shadowsOther2: s > w1, shift: s };
  }

  // Line-of-sight deposition in a 2D cross-section. Evaporation from a distant source is a parallel beam: metal lands
  // on the first surface each ray meets, whatever it is. rects are solid blocks {x, y, w, h, kind} with y up (kind
  // "resist" is removed at lift-off, anything else stays). A beam tilted by thetaDeg from the vertical, travelling
  // towards +x for theta > 0, carries a film of nominal thickness t (measured normal to the beam). A horizontal
  // surface gets t cos(theta), a wall facing the beam t sin(theta).
  // Returns the deposited strips [{edge, x0, y0, x1, y1, thick, on}] with on = "floor" (stays), "top" (on top of a
  // resist, lifted off) or "wall" (on a resist sidewall, lifted off), "solid-wall" (wall of a block that stays), and
  // the cross-section area of metal in each class within [xa, xb].
  function lineOfSight(rects, thetaDeg, { t = 1, xa, xb, n = 1200 } = {}) {
    const th = thetaDeg * Math.PI / 180, dx = Math.sin(th), dy = -Math.cos(th);
    const top = Math.max(...rects.map(r => r.y + r.h)) + 1;
    // Rays enter along a horizontal line far enough out that every surface of [xa, xb] can be reached.
    const span = (top - Math.min(...rects.map(r => r.y))) * Math.abs(Math.tan(th));
    const lo = xa - (dx > 0 ? span : 0) - 1, hi = xb + (dx < 0 ? span : 0) + 1, step = (hi - lo) / n;
    const hits = [];
    for (let i = 0; i < n; i++) {
      const sx = lo + (i + 0.5) * step;
      let best = null;
      rects.forEach((r, ri) => {
        // Top face y = r.y + r.h.
        const tt = (r.y + r.h - top) / dy, xt = sx + dx * tt;
        if (tt > 0 && xt >= r.x && xt <= r.x + r.w && (!best || tt < best.t)) best = { t: tt, ri, face: "top", pos: xt };
        // The side facing the beam.
        if (Math.abs(dx) > 1e-9) {
          const xf = dx > 0 ? r.x : r.x + r.w, ts = (xf - sx) / dx, ys = top + dy * ts;
          if (ts > 0 && ys >= r.y && ys <= r.y + r.h && (!best || ts < best.t)) best = { t: ts, ri, face: dx > 0 ? "left" : "right", pos: ys };
        }
      });
      if (best) hits.push(best);
    }
    // Merge consecutive rays that land on the same face into strips (rays are in order across the beam, so a run of
    // rays on one face is one continuous strip).
    const strips = [], area = { floor: 0, top: 0, wall: 0, "solid-wall": 0 };
    const half = hh => (hh.face === "top" ? step / 2 : step / Math.abs(Math.tan(th)) / 2);
    hits.forEach(hh => {
      const r = rects[hh.ri], resist = r.kind === "resist";
      const on = hh.face === "top" ? (resist ? "top" : "floor") : (resist ? "wall" : "solid-wall");
      const edge = `${hh.ri}:${hh.face}`, last = strips[strips.length - 1];
      if (last && last.edge === edge) { last.lo = Math.min(last.lo, hh.pos - half(hh)); last.hi = Math.max(last.hi, hh.pos + half(hh)); }
      else strips.push({ edge, face: hh.face, ri: hh.ri, on, thick: hh.face === "top" ? t * Math.cos(th) : t * Math.abs(Math.sin(th)), lo: hh.pos - half(hh), hi: hh.pos + half(hh) });
      const xEdge = hh.face === "top" ? hh.pos : hh.face === "left" ? r.x : r.x + r.w;
      if (xEdge >= xa && xEdge <= xb) area[on] += t * step * Math.cos(th);   // each ray carries the same metal
    });
    strips.forEach(st => {
      const r = rects[st.ri];
      if (st.face === "top") Object.assign(st, { x0: Math.max(st.lo, r.x), x1: Math.min(st.hi, r.x + r.w), y0: r.y + r.h, y1: r.y + r.h });
      else { const x = st.face === "left" ? r.x : r.x + r.w; Object.assign(st, { x0: x, x1: x, y0: Math.max(st.lo, r.y), y1: Math.min(st.hi, r.y + r.h) }); }
    });
    const total = area.floor + area.top + area.wall + area["solid-wall"];
    return { strips, area, total, kept: total ? (area.floor + area["solid-wall"]) / total : 0 };
  }

  const api = { e, hPl, hbar, kB, Phi0, gapFromTc, gap_ueV, icFromRn, ejGHzFromIc, ejGHzFromRn, rnFromEjGHz, ecGHzFromC, cFromEcGHz,
    icRnProduct_uV, rnFromRA, freqSpreadFromRnSpread, freqShiftFromRnChange, shadowShift, dolanOverlap, manhattan, lineOfSight };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.QVFab = api;
})(typeof window !== "undefined" ? window : globalThis);
