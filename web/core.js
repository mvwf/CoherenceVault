// Coherence Vault website, shared code: the data bundle, parsers, routing, and helpers.
// Plain scripts with no build step, so the site also works when web/index.html is opened from disk.
"use strict";

const QV = {};
const PYODIDE_URL = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/";

// ------------------------------------------------------------------ small helpers

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// h("tag.class", {attrs}, ...children) builds an element. Strings become text nodes.
function h(tag, attrs, ...kids) {
  const [name, ...cls] = tag.split(".");
  const node = document.createElement(name || "div");
  if (cls.length) node.className = cls.join(" ");
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (k === "html") node.innerHTML = v;
    else node.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) node.append(kid instanceof Node ? kid : String(kid));
  return node;
}

// A number as text with at most digits + 2 significant figures (trailing zeros dropped), in scientific form outside
// 1e-3 to 1e5. Both forms give the same precision, so fmt(v, 1) is three significant figures, "3.16e5" or "316".
function fmt(v, digits = 3) {
  if (v === "" || v == null) return "";
  const x = Number(v);
  if (!Number.isFinite(x)) return String(v);
  const r = +x.toPrecision(digits + 2);   // rounded first, so 99999 at three figures reads 1e5 and not 100000
  if (r !== 0 && (Math.abs(r) >= 1e5 || Math.abs(r) < 1e-3)) {
    const [m, e] = x.toExponential(digits + 1).split("e");
    return `${+m}e${e.replace("+", "")}`;
  }
  return String(r);
}

function download(name, text, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  h("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch { return false; }
}

function toast(msg) {
  const t = h("div.toast", { role: "status" }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 3500);
}

// ------------------------------------------------------------------ CSV and BibTeX

function parseCSV(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const head = rows.shift() || [];
  return rows.filter(r => r.length > 1 || r[0] !== "").map(r => Object.fromEntries(head.map((k, j) => [k, r[j] ?? ""])));
}

function toCSV(rows, cols) {
  cols = cols || (rows[0] ? Object.keys(rows[0]) : []);
  const q = v => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.join(","), ...rows.map(r => cols.map(c => q(r[c])).join(","))].join("\n") + "\n";
}

// Entries of a .bib file as {type, key, fields, text}. Values keep their inner braces.
function parseBib(text) {
  const out = [];
  const re = /@(\w+)\s*\{\s*([^,\s]+)\s*,/g;
  let m;
  while ((m = re.exec(text))) {
    let i = re.lastIndex, depth = 1;
    while (i < text.length && depth > 0) { if (text[i] === "{") depth++; else if (text[i] === "}") depth--; i++; }
    const body = text.slice(re.lastIndex, i - 1);
    const fields = {};
    const fre = /(\w+)\s*=\s*/g;
    let f;
    while ((f = fre.exec(body))) {
      let j = fre.lastIndex, val = "";
      if (body[j] === "{") {
        let d = 1, k = j + 1;
        while (k < body.length && d > 0) { if (body[k] === "{") d++; else if (body[k] === "}") d--; k++; }
        val = body.slice(j + 1, k - 1); fre.lastIndex = k;
      } else {
        const end = body.indexOf(",", j);
        val = body.slice(j, end < 0 ? undefined : end).trim().replace(/^"|"$/g, ""); fre.lastIndex = end < 0 ? body.length : end;
      }
      fields[f[1].toLowerCase()] = val.replace(/\s+/g, " ").trim();
    }
    out.push({ type: m[1].toLowerCase(), key: m[2], fields, text: text.slice(m.index, i) });
    re.lastIndex = i;
  }
  return out;
}

// BibTeX text as plain text: braces gone, escapes undone, and inline math such as "$T<20$ mK" or "$\\sim0.1\\,$ s"
// turned into readable characters.
const TEX_SYMBOLS = { tau: "τ", mu: "µ", alpha: "α", beta: "β", gamma: "γ", Gamma: "Γ", delta: "δ", Delta: "Δ", lambda: "λ", omega: "ω", Omega: "Ω",
  phi: "φ", Phi: "Φ", pi: "π", sigma: "σ", chi: "χ", kappa: "κ", sim: "~", approx: "≈", times: "×", le: "≤", ge: "≥", pm: "±", infty: "∞", circ: "°" };
const plainBib = s => String(s || "")
  .replace(/\$([^$]*)\$/g, (_, m) => m.replace(/\\([A-Za-z]+)\s?/g, (x, c) => TEX_SYMBOLS[c] ?? "").replace(/\\[,;:! ]/g, " ").replace(/\^\{?([^}]*)\}?/g, "$1").replace(/_\{?([^}]*)\}?/g, "$1").replace(/\s*=\s*/g, " = "))
  .replace(/[{}]/g, "").replace(/\\&/g, "&").replace(/\\_/g, "_").replace(/\s{2,}/g, " ");

// The same rules as scripts/suggest.py parse_identifier and import_zotero.py real_doi / arxiv_id.
function parseIdentifier(text) {
  const t = String(text || "").trim();
  let m = t.match(/arxiv\.org\/(?:abs|pdf)\/([^\s?#]+?)(?:\.pdf)?(?:[?#\s]|$)/i);
  if (m) return ["arxiv", m[1].replace(/v\d+$/, "")];
  m = t.match(/\b(10\.\d{4,9}\/[^\s"<>]+)/i);
  if (m) {
    const doi = m[1].replace(/[.,;)\]]+$/, "").toLowerCase();
    return doi.startsWith("10.48550/arxiv.") ? ["arxiv", doi.split("arxiv.")[1]] : ["doi", doi];
  }
  m = t.match(/(?<![\d.])(\d{4}\.\d{4,5})(v\d+)?(?!\d)/) || t.match(/\b([a-z-]+(?:\.[A-Z]{2})?\/\d{7})(v\d+)?\b/);
  return m ? ["arxiv", m[1]] : ["", ""];
}

function bibIds(f) {
  let doi = (f.doi || "").trim().toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, "").replace(/[\].]+$/, "");
  if (!doi.startsWith("10.") || doi.startsWith("10.48550/")) doi = "";
  let aid = "";
  if (f.eprint && /^(\d{4}\.\d{4,5}|[a-z-]+(\.[A-Z]{2})?\/\d{7})(v\d+)?$/.test(f.eprint)) aid = f.eprint.replace(/v\d+$/, "");
  else for (const k of ["doi", "url", "note", "journal"]) {
    const m = (f[k] || "").replace(/\\_/g, "_").match(/(?:arxiv(?:\.org\/(?:abs|pdf)\/|[.:\s]\s*))(\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})/i);
    if (m) { aid = m[1]; break; }
  }
  return { doi, aid };
}

// ------------------------------------------------------------------ the data bundle

function loadBundle() {
  const B = window.CVAULT_BUNDLE;
  if (!B) return false;
  const F = B.files;
  QV.bundle = B;
  QV.repo = B.repo;
  QV.files = F;
  QV.csv = name => (F[name] ? parseCSV(F[name]) : []);
  QV.measAll = QV.csv("data/build/cvault_measurements.csv");
  QV.meas = QV.measAll.filter(r => r.status === "current");
  QV.points = QV.csv("data/build/cvault_series_points.csv");
  QV.sources = QV.csv("data/build/cvault_sources.csv");
  QV.sourceMap = Object.fromEntries(QV.sources.map(s => [s.citekey, s]));
  QV.subDevices = QV.csv("data/build/cvault_sub_devices.csv");
  QV.devices = QV.csv("data/build/cvault_devices.csv");
  QV.setupParts = QV.csv("data/build/cvault_setup_parts.csv");
  QV.params = QV.csv("data/build/cvault_parameters.csv");
  QV.resources = QV.csv("data/build/cvault_resources.csv");
  QV.citations = QV.csv("data/build/cvault_citations.csv");
  QV.openAccess = Object.fromEntries(QV.csv("data/build/cvault_open_access.csv").map(r => [r.citekey, r]));
  QV.citeCounts = Object.fromEntries(QV.csv("data/build/cvault_citation_counts.csv").map(r => [r.citekey, r]));
  QV.audit = QV.csv("data/build/cvault_audit.csv");
  QV.tasks = QV.csv("logs/vor_queue.csv");
  QV.curationLog = QV.csv("logs/curation_log.csv");
  QV.versionLog = QV.csv("logs/version_log.csv");
  QV.bib = parseBib(F["bib/cvault.bib"] || "");
  QV.candidates = parseBib(F["bib/candidates.bib"] || "");
  QV.vocab = jsyaml.load(F["schema/vocab.yaml"] || "{}") || {};
  const meta = jsyaml.load(F["ui/metadata.yml"] || "{}") || {};
  QV.queries = (meta.databases?.cvault?.queries) || {};
  QV.recordPaths = Object.keys(F).filter(p => p.startsWith("data/sources/") && p.endsWith(".yaml"));
  return true;
}

QV.recordText = key => QV.files[`data/sources/${key}.yaml`];
QV.record = key => { try { return jsyaml.load(QV.recordText(key) || ""); } catch { return null; } };

// Where a citekey, DOI or arXiv ID already lives: in Coherence Vault, in the intake queue, or nowhere.
function findWork(kind, id) {
  id = (id || "").toLowerCase();
  for (const [where, list] of [["cvault", QV.bib], ["candidates", QV.candidates]]) {
    for (const e of list) {
      const ids = bibIds(e.fields);
      if ((kind === "doi" && ids.doi === id) || (kind === "arxiv" && ids.aid.toLowerCase() === id) || (kind === "key" && e.key === id))
        return { where, entry: e };
    }
  }
  return null;
}

// ------------------------------------------------------------------ GitHub links (no token, the person's own account)

function ghURL(path) { return `https://github.com/${QV.repo}/${path}`; }

// A pre-filled issue form. GitHub fills form fields whose id matches a query parameter.
function issueURL(template, fields, title) {
  const p = new URLSearchParams({ template });
  if (title) p.set("title", title);
  for (const [k, v] of Object.entries(fields)) if (v) p.set(k, v);
  return ghURL(`issues/new?${p}`);
}
const MAX_URL = 7500;   // longer pre-filled URLs are truncated by some browsers and by GitHub

// ------------------------------------------------------------------ SQLite in the browser (sql.js)

QV.sql = null;
async function getSQL() {
  if (QV.sql) return QV.sql;
  const bin = Uint8Array.from(atob(window.SQL_WASM_BASE64), c => c.charCodeAt(0));
  const SQL = await initSqlJs({ wasmBinary: bin });
  const db = new SQL.Database();
  // The tables carry the names of the Datasette views, so the saved queries of ui/metadata.yml run unchanged.
  const tables = {
    measurements_flat: "data/build/cvault_measurements.csv",
    series_points_flat: "data/build/cvault_series_points.csv",
    sources: "data/build/cvault_sources.csv",
    sub_devices: "data/build/cvault_sub_devices.csv",
    setup_parts: "data/build/cvault_setup_parts.csv",
    devices: "data/build/cvault_devices.csv",
    series_summary: "data/build/cvault_series_summary.csv",
    parameters: "data/build/cvault_parameters.csv",
    resources: "data/build/cvault_resources.csv",
    citations: "data/build/cvault_citations.csv",
    citation_counts: "data/build/cvault_citation_counts.csv",
    open_access: "data/build/cvault_open_access.csv",
    audit: "data/build/cvault_audit.csv",
    vor_queue: "logs/vor_queue.csv",
    curation_log: "logs/curation_log.csv",
    version_log: "logs/version_log.csv",
  };
  for (const [name, path] of Object.entries(tables)) {
    const rows = QV.csv(path);
    const head = rows.length ? Object.keys(rows[0]) : (QV.files[path] || "").split("\n")[0].split(",").filter(Boolean);
    if (!head.length) continue;
    const numeric = head.map(c => rows.length > 0 && rows.every(r => r[c] === "" || Number.isFinite(Number(r[c]))) && rows.some(r => r[c] !== ""));
    db.run(`CREATE TABLE ${name} (${head.map((c, i) => `"${c}" ${numeric[i] ? "REAL" : "TEXT"}`).join(", ")})`);
    const stmt = db.prepare(`INSERT INTO ${name} VALUES (${head.map(() => "?").join(",")})`);
    db.run("BEGIN");
    for (const r of rows) stmt.run(head.map((c, i) => (r[c] === "" ? null : numeric[i] ? Number(r[c]) : r[c])));
    db.run("COMMIT");
    stmt.free();
  }
  db.run("CREATE VIEW measurements AS SELECT * FROM measurements_flat; CREATE VIEW series_points AS SELECT * FROM series_points_flat;");
  QV.sql = db;
  return db;
}

// ------------------------------------------------------------------ validate.py in the browser (Pyodide)

QV.py = null;
function loadScript(src) {
  return new Promise((ok, fail) => document.head.append(h("script", { src, onload: ok, onerror: () => fail(new Error(`could not load ${src}`)) })));
}

async function getPython(status) {
  if (QV.py) return QV.py;
  status?.("Loading Python in your browser (about 10 MB, once per visit)...");
  if (!window.loadPyodide) await loadScript(PYODIDE_URL + "pyodide.js");
  const py = await loadPyodide({ indexURL: PYODIDE_URL });
  status?.("Loading PyYAML...");
  await py.loadPackage("pyyaml");
  QV.py = py;
  return py;
}

// Apply a record with scripts/submit_record.py and then run scripts/validate.py, in the browser, on a
// fresh copy of the repository files. This is what the record bot does on GitHub, so the result matches.
async function runCheck(recordText, bibText, status) {
  const py = await getPython(status);
  status?.("Running scripts/submit_record.py and scripts/validate.py...");
  py.globals.set("bundle_json", JSON.stringify(QV.files));
  py.globals.set("record_text", recordText);
  py.globals.set("bib_text", bibText || "");
  const out = py.runPython(`
import io, json, os, shutil, sys, contextlib, runpy
root = "/repo"
shutil.rmtree(root, ignore_errors=True)
for path, text in json.loads(bundle_json).items():
    full = os.path.join(root, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "w", encoding="utf-8") as fh:
        fh.write(text)
if root + "/scripts" not in sys.path:
    sys.path.insert(0, root + "/scripts")
for name in ("validate", "qvlib", "import_zotero", "submit_record"):
    sys.modules.pop(name, None)
import submit_record
buf, code, summary = io.StringIO(), 0, None
try:
    summary = submit_record.prepare(record_text, bib_text, curator="website check")
except submit_record.RecordError as e:
    code = 1
    print(f"ERROR {e}", file=buf)
if summary is not None:
    with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
        sys.argv = ["validate.py"]
        try:
            runpy.run_path(root + "/scripts/validate.py", run_name="__main__")
        except SystemExit as e:
            code = e.code or 0
        except Exception as e:
            code = 2
            print(f"ERROR validate.py crashed: {type(e).__name__}: {e}")
json.dumps({"code": code, "out": buf.getvalue(), "summary": summary})
`);
  return JSON.parse(out);
}

// ------------------------------------------------------------------ routing

QV.routes = {};
function route(name, fn) { QV.routes[name] = fn; }

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, "");
  const [path, query] = raw.split("?");
  const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
  return { name: parts[0] || "home", args: parts.slice(1), params: new URLSearchParams(query || "") };
}

function go(path, params) {
  const q = params && [...new URLSearchParams(params)].length ? `?${new URLSearchParams(params)}` : "";
  location.hash = `#/${path}${q}`;
}

// Update the query string without re-rendering (filters keep their state in the URL, so links can be shared).
function setParams(params) {
  const { name, args } = parseHash();
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "" && v != null));
  history.replaceState(null, "", `#/${[name, ...args].map(encodeURIComponent).join("/")}${[...q].length ? "?" + q : ""}`);
}

function render() {
  const main = document.getElementById("main");
  const { name, args, params } = parseHash();
  document.querySelectorAll("nav a[data-route]").forEach(a => a.setAttribute("aria-current", a.dataset.route === name ? "page" : "false"));
  main.replaceChildren();
  const view = QV.routes[name] || QV.routes.notfound;
  try {
    view(main, args, params);
  } catch (err) {
    console.error(err);
    main.append(h("div.notice.error", {}, h("strong", {}, "This page failed to draw. "), String(err)));
  }
  // The "Was this page useful?" strip (feedback.js).
  if (typeof fbAfterRender === "function") { try { fbAfterRender(main, name); } catch (err) { console.error(err); } }
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
