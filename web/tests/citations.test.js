// Checks web/citations-engine.js.   node web/tests/citations.test.js
const path = require("path");
const fs = require("fs");
const C = require(path.join(__dirname, "..", "citations-engine.js"));
let fails = 0;
const check = (name, ok, got) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}`}`); if (!ok) fails++; };

const nodes = [{ key: "a", group: "X" }, { key: "b", group: "X" }, { key: "c", group: "Y" }, { key: "d", group: "Y" }, { key: "lone", group: "Z" }];
const edges = [
  { citing: "b", cited: "a" }, { citing: "c", cited: "a" }, { citing: "d", cited: "a" }, { citing: "d", cited: "c" },
  { citing: "d", cited: "c" },          // duplicate
  { citing: "a", cited: "a" },          // self-citation
  { citing: "b", cited: "outside" },    // paper not in Coherence Vault
];
const g = C.build(nodes, edges);
check("duplicates, self-links and outside papers dropped", g.edges.length === 4, g.edges.length);
check("cited-by counts", g.nodes[0].citedBy.length === 3 && g.nodes[2].citedBy.length === 1, g.nodes.map(v => v.citedBy.length));
check("cites counts", g.nodes[3].cites.length === 2, g.nodes[3].cites);
check("ranking puts the most cited first", C.ranking(g, 2).map(r => r.key).join() === "a,c", C.ranking(g, 2));
check("top groups by size, then name", C.topGroups(nodes, 2).join() === "X,Y", C.topGroups(nodes, 2));
check("a pinned group comes first even when small", C.topGroups(nodes, 2, ["Z"]).join() === "Z,X", C.topGroups(nodes, 2, ["Z"]));

const p1 = C.layout(g, { width: 400, height: 300 }), p2 = C.layout(g, { width: 400, height: 300 });
check("layout is deterministic", JSON.stringify(p1) === JSON.stringify(p2), null);
check("layout has finite positions inside the frame", p1.every(p => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 400 && p.y >= 0 && p.y <= 300), p1);
const ring = Math.hypot((p1[4].x - 200) / 400, (p1[4].y - 150) / 300);
check("an isolated paper sits on the outer ring", Math.abs(ring - 0.49) < 0.01, ring);

// The real table, when the build has one: every link names two Coherence Vault papers, and the layout stays fast.
const root = path.join(__dirname, "..", "..");
const cpath = path.join(root, "data", "build", "cvault_citations.csv"), spath = path.join(root, "data", "build", "cvault_sources.csv");
if (fs.existsSync(cpath) && fs.existsSync(spath)) {
  const rows = fs.readFileSync(cpath, "utf8").trim().split("\n").slice(1).map(l => l.split(","));
  const keys = new Set(fs.readFileSync(spath, "utf8").split("\n").slice(1).map(l => l.split(",")[0]).filter(Boolean));
  check("every built link joins two papers in Coherence Vault", rows.every(([a, b]) => keys.has(a) && keys.has(b)), rows.find(([a, b]) => !keys.has(a) || !keys.has(b)));
  const big = C.build([...keys].map(k => ({ key: k, group: "" })), rows.map(([citing, cited, source]) => ({ citing, cited, source })));
  const t0 = Date.now(); const pos = C.layout(big, { width: 1000, height: 760 }); const ms = Date.now() - t0;
  check(`full layout of ${big.nodes.length} papers and ${big.edges.length} links in under 4 s (${ms} ms)`, ms < 4000 && pos.every(p => Number.isFinite(p.x)), ms);
}

process.exitCode = fails ? 1 : 0;
