// Checks web/search-engine.js.   node web/tests/search.test.js
const path = require("path");
const S = require(path.join(__dirname, "..", "search-engine.js"));
let fails = 0;
const check = (name, ok, got) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}`}`); if (!ok) fails++; };

check("fold LaTeX accents", S.fold("Bizn{\\'a}rov{\\'a}") === "biznarova", S.fold("Bizn{\\'a}rov{\\'a}"));
check("fold Unicode accents", S.fold("Biznárová, Janka") === "biznarova janka", S.fold("Biznárová, Janka"));
check("fold keeps part numbers", S.fold("LNF-LNC4_8C") === "lnf-lnc4 8c", S.fold("LNF-LNC4_8C"));
check("fold µ", S.fold("Jc (µA/µm²)") === "jc ua/um", S.fold("Jc (µA/µm²)"));
check("whole word beats word start beats inside", S.termScore("ta on sapphire", "ta") === 3 && S.termScore("tantalum", "ta") === 2 && S.termScore("metal", "ta") === 1, null);

const idx = [
  { kind: "Paper", title: "New material platform for superconducting transmon qubits", fields: [{ text: "New material platform for superconducting transmon qubits", w: 3 }, { text: "Place, Alexander P. M. and Rodgers", w: 2 }] },
  { kind: "Device", title: "Place 2021 · D1", fields: [{ text: "Place 2021 D1", w: 3 }, { text: "transmon Ta c-plane sapphire", w: 2 }] },
  { kind: "Component", title: "LNF-LNC4_8C", fields: [{ text: "LNF-LNC4_8C", w: 3 }, { text: "HEMT amplifier", w: 2 }] },
];
const r1 = S.search(idx, "place");
check("author and device both found, device title wins", r1.length === 2 && r1[0].kind === "Device", r1.map(e => e.kind));
check("every term must match", S.search(idx, "place hemt").length === 0, S.search(idx, "place hemt"));
check("two terms across fields", S.search(idx, "ta sapphire")[0]?.kind === "Device", S.search(idx, "ta sapphire"));
check("part number by prefix", S.search(idx, "lnc4")[0]?.kind === "Component", S.search(idx, "lnc4"));
check("empty query", S.search(idx, "  ").length === 0, null);
check("limit", S.search(idx, "a", { limit: 1 }).length === 1, null);
process.exit(fails ? 1 : 0);
