// Citation graph engine: graph building, metrics and a deterministic force-directed layout.
// Pure functions with no DOM, so web/tests/citations.test.js can check them in Node.
"use strict";

const CitationEngine = (() => {
  // nodes: [{key, group, year}], edges: [{citing, cited, source}] -> graph with adjacency and degrees
  function build(nodes, edges) {
    const idx = new Map(nodes.map((n, i) => [n.key, i]));
    const N = nodes.map(n => ({ ...n, cites: [], citedBy: [] }));
    const E = [];
    const seen = new Set();
    for (const e of edges) {
      const a = idx.get(e.citing), b = idx.get(e.cited);
      if (a == null || b == null || a === b) continue;
      const id = a + ">" + b;
      if (seen.has(id)) continue;
      seen.add(id);
      E.push({ a, b, source: e.source || "" });
      N[a].cites.push(b);
      N[b].citedBy.push(a);
    }
    return { nodes: N, edges: E };
  }

  // Small seeded generator so the layout is the same on every visit (and in the tests).
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }

  // Force-directed layout (Fruchterman-Reingold with cooling). Groups start on a ring by group, so papers of a lab
  // begin near each other and the picture is stable. Isolated papers are placed on an outer ring afterwards.
  function layout(g, { width = 1000, height = 800, iterations = 260, seed = 7 } = {}) {
    const n = g.nodes.length;
    const rand = rng(seed);
    const groups = [...new Set(g.nodes.map(v => v.group))];
    const linked = g.nodes.map(v => v.cites.length + v.citedBy.length > 0);
    const P = g.nodes.map((v, i) => {
      const gi = groups.indexOf(v.group);
      const ang = 2 * Math.PI * (gi + 0.6 * rand()) / Math.max(1, groups.length);
      const r = 0.25 * Math.min(width, height) * (0.5 + 0.5 * rand());
      return { x: width / 2 + r * Math.cos(ang), y: height / 2 + r * Math.sin(ang), dx: 0, dy: 0 };
    });
    const live = [...Array(n).keys()].filter(i => linked[i]);
    const area = width * height;
    const k = 0.9 * Math.sqrt(area / Math.max(1, live.length));
    let t = width / 8;
    const cool = t / (iterations + 1);
    for (let it = 0; it < iterations; it++) {
      for (const i of live) { P[i].dx = 0; P[i].dy = 0; }
      for (let a = 0; a < live.length; a++) {            // repulsion between every pair of linked papers
        const i = live[a], pi = P[i];
        for (let b = a + 1; b < live.length; b++) {
          const j = live[b], pj = P[j];
          let dx = pi.x - pj.x, dy = pi.y - pj.y;
          let d2 = dx * dx + dy * dy;
          if (d2 < 0.01) { dx = rand() - 0.5; dy = rand() - 0.5; d2 = dx * dx + dy * dy; }
          const f = (k * k) / d2;
          pi.dx += dx * f; pi.dy += dy * f; pj.dx -= dx * f; pj.dy -= dy * f;
        }
      }
      for (const e of g.edges) {                         // attraction along citations
        const pa = P[e.a], pb = P[e.b];
        const dx = pa.x - pb.x, dy = pa.y - pb.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
        const f = d / k;
        pa.dx -= dx * f; pa.dy -= dy * f; pb.dx += dx * f; pb.dy += dy * f;
      }
      for (const i of live) {                            // gravity keeps components on the canvas
        const p = P[i];
        p.dx -= (p.x - width / 2) * 0.02 * k / 10;
        p.dy -= (p.y - height / 2) * 0.02 * k / 10;
        const d = Math.sqrt(p.dx * p.dx + p.dy * p.dy) || 1;
        const s = Math.min(d, t) / d;
        p.x += p.dx * s; p.y += p.dy * s;
      }
      t -= cool;
    }
    // Fit linked papers into the frame, then put isolated papers on a ring around them.
    // Fit to the central 96 percent of papers, so a few far-flung ones do not shrink the main cluster, then clamp.
    const q = (arr, f) => { const a = [...arr].sort((u, v) => u - v); return a.length ? a[Math.min(a.length - 1, Math.max(0, Math.round(f * (a.length - 1))))] : 0; };
    const xs = live.map(i => P[i].x), ys = live.map(i => P[i].y);
    const [x0, x1, y0, y1] = xs.length ? [q(xs, 0.02), q(xs, 0.98), q(ys, 0.02), q(ys, 0.98)] : [0, 1, 0, 1];
    const pad = 0.07, sx = (1 - 2 * pad) * width / Math.max(1, x1 - x0), sy = (1 - 2 * pad) * height / Math.max(1, y1 - y0);
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    for (const i of live) {
      P[i].x = clamp(width / 2 + (P[i].x - (x0 + x1) / 2) * sx, 0.02 * width, 0.98 * width);
      P[i].y = clamp(height / 2 + (P[i].y - (y0 + y1) / 2) * sy, 0.02 * height, 0.98 * height);
    }
    const lone = [...Array(n).keys()].filter(i => !linked[i]);
    lone.forEach((i, m) => {
      const ang = 2 * Math.PI * m / Math.max(1, lone.length);
      P[i].x = width / 2 + 0.49 * width * Math.cos(ang);
      P[i].y = height / 2 + 0.49 * height * Math.sin(ang);
    });
    return P.map(p => ({ x: p.x, y: p.y }));
  }

  // Papers ranked by how often other Coherence Vault papers cite them.
  function ranking(g, top = 20) {
    return g.nodes.map((v, i) => ({ i, key: v.key, citedBy: v.citedBy.length, cites: v.cites.length }))
      .sort((a, b) => b.citedBy - a.citedBy || a.key.localeCompare(b.key)).slice(0, top);
  }

  // Groups with at least `min` papers keep their own colour; the rest share "Other".
  // `pinned` groups always get a colour, first, whatever their size.
  function topGroups(nodes, max = 8, pinned = []) {
    const count = new Map();
    for (const v of nodes) count.set(v.group, (count.get(v.group) || 0) + 1);
    const rest = [...count.entries()].filter(([gname]) => gname && !pinned.includes(gname))
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([gname]) => gname);
    return [...pinned.filter(p => count.has(p)), ...rest].slice(0, max);
  }

  return { build, layout, ranking, topGroups, rng };
})();

if (typeof module !== "undefined") module.exports = CitationEngine;
