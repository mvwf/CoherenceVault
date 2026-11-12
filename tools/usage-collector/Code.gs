/* Code.gs: the Coherence Vault usage collector, a Google Apps Script web app bound to a Google Sheet the lab owns.
 * Modelled on Qublitz's tools/outreach-collector/Code.gs.
 *
 *   POST (from web/usage.js)  { v: 1, events: [{ page, ev, day, dev, value?, dur_s?, x? }, ...] }
 *        One row per event in the "events" tab. Everything is validated and capped again here: the browser is not
 *        trusted. Text that is not a single short label is dropped, identifier-like keys are dropped, and no IP
 *        address, cookie or identifier is ever received or stored (Apps Script does not see the visitor's address).
 *   GET  ?summary=1[&days=90]  aggregate counts as JSON for the site's #/usage page. Totals only, never rows.
 *
 * Setup: tools/usage-collector/README.md. cleanEventRow and summarize are pure and also run in Node
 * (web/tests/usage.test.js).
 */
var COLUMNS = ['received', 'day', 'page', 'event', 'value', 'dur_s', 'device', 'extra'];
var MAX_BODY = 30000, MAX_EVENTS = 60, CACHE_S = 300;
var RE_PAGE = /^[a-z][a-z0-9-]{0,23}$/, RE_EV = /^[a-z][a-z_]{0,31}$/, RE_DAY = /^\d{4}-\d{2}-\d{2}$/;
var RE_XKEY = /^[a-z][a-z0-9_]{0,31}$/, RE_XTOK = /^[A-Za-z0-9_.:|+-]{1,40}$/;
var RE_XBADKEY = /(^|_)(ids?|uid|uuid|guid|ip|user|username|name|email|mail|phone|session|token|device|fingerprint|address|school|student|query_text|text|search)(_|$)/;
var RE_XBADVAL = /^\d{1,3}(\.\d{1,3}){3}$|\d{6,}|@/;

function doPost(e) {
  try {
    var body = e && e.postData && e.postData.contents;
    if (!body || body.length > MAX_BODY) return text_('too big');
    var msg = JSON.parse(body);
    if (!msg || msg.v !== 1 || !Array.isArray(msg.events)) return text_('bad message');
    var now = new Date(), rows = [];
    msg.events.slice(0, MAX_EVENTS).forEach(function (ev) { var r = cleanEventRow(ev, now); if (r) rows.push(r); });
    if (rows.length) {
      var lock = LockService.getScriptLock();
      lock.waitLock(10000);
      try { var sh = sheet_(); sh.getRange(sh.getLastRow() + 1, 1, rows.length, COLUMNS.length).setValues(rows); }
      finally { lock.releaseLock(); }
      CacheService.getScriptCache().put('ver', String(now.getTime()), 21600);
    }
    return text_('ok');
  } catch (err) { return text_('error'); }
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (!p.summary) return text_('Coherence Vault usage collector: ok');
  var days = Math.max(1, Math.min(730, parseInt(p.days || '90', 10) || 90));
  var cache = CacheService.getScriptCache(), key = 'summary' + days + ':' + (cache.get('ver') || '0'), hit = cache.get(key);
  if (hit) return json_(hit);
  var sh = sheet_(), n = sh.getLastRow();
  var rows = n < 2 ? [] : sh.getRange(2, 1, n - 1, COLUMNS.length).getValues();
  var out = JSON.stringify(summarize(rows, days, new Date()));
  if (out.length < 90000) cache.put(key, out, CACHE_S);
  return json_(out);
}

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('events');
  if (!sh) { sh = ss.insertSheet('events'); sh.appendRow(COLUMNS); sh.setFrozenRows(1); }
  return sh;
}
function text_(s) { return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.TEXT); }
function json_(s) { return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.JSON); }

// ------------------------------------------------------------------ pure (also run in Node)
function dayOf_(d) { return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2); }
function dayKey_(v) {
  if (v && typeof v.getFullYear === 'function') return v.getFullYear() + '-' + ('0' + (v.getMonth() + 1)).slice(-2) + '-' + ('0' + v.getDate()).slice(-2);
  return String(v);
}
function cleanExtra_(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return '';
  var out = {}, n = 0;
  Object.keys(x).forEach(function (k) {
    if (n >= 10 || !RE_XKEY.test(k) || RE_XBADKEY.test(k)) return;
    var v = x[k];
    if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'number' && isFinite(v) && Math.abs(v) <= 1e9) out[k] = v;
    else if (typeof v === 'string' && RE_XTOK.test(v) && !RE_XBADVAL.test(v)) out[k] = v;
    else return;
    n++;
  });
  return n ? JSON.stringify(out) : '';
}
// One event -> one sheet row, or null. The day the browser sends is kept only if it is a plain date within two days
// of today; otherwise the server's day is used. No time of day is stored ("received" is the day too).
function cleanEventRow(ev, now) {
  if (!ev || !RE_PAGE.test(ev.page || '') || !RE_EV.test(ev.ev || '')) return null;
  var today = dayOf_(now), day = today;
  if (typeof ev.day === 'string' && RE_DAY.test(ev.day) && Math.abs(new Date(ev.day + 'T12:00:00Z') - now) < 3 * 864e5) day = ev.day;
  var value = (typeof ev.value === 'number' && isFinite(ev.value) && Math.abs(ev.value) <= 1e6) ? ev.value : '';
  var dur = (typeof ev.dur_s === 'number' && isFinite(ev.dur_s) && ev.dur_s >= 0 && ev.dur_s <= 86400) ? Math.round(ev.dur_s) : '';
  return [today, day, ev.page, ev.ev, value, dur, ev.dev === 'touch' ? 'touch' : 'desktop', cleanExtra_(ev.x)];
}
function median_(a) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }), m = (s.length - 1) / 2; return (s[Math.floor(m)] + s[Math.ceil(m)]) / 2; }
// Aggregate rows of the last `days` days. Only counts, medians and shares leave the Sheet.
function summarize(rows, days, now) {
  var since = dayOf_(new Date(now.getTime() - (days - 1) * 864e5));
  var S = { generated: now.toISOString(), days: days, since: since, events: 0, visits: 0, views: 0,
    by_day: {}, pages: {}, actions: {}, labels: {}, devices: { touch: 0, desktop: 0 }, predict: {}, visit: { median_minutes: null, median_pages: null } };
  var durs = [], pages = [];
  rows.forEach(function (r) {
    var day = dayKey_(r[1]); if (day < since) return;
    var page = String(r[2]), ev = String(r[3]), value = r[4], dur = r[5], dev = r[6], x = {};
    try { x = r[7] ? JSON.parse(r[7]) : {}; } catch (err) { x = {}; }
    S.events++;
    S.devices[dev === 'touch' ? 'touch' : 'desktop']++;
    var d = S.by_day[day] || (S.by_day[day] = { views: 0, visits: 0 });
    var a = page + ' ' + ev; S.actions[a] = (S.actions[a] || 0) + 1;
    if (ev === 'view') { S.views++; d.views++; S.pages[page] = (S.pages[page] || 0) + 1; }
    if (ev === 'leave') { S.visits++; d.visits++; if (dur !== '' && dur != null) durs.push(Number(dur) / 60); if (value !== '' && value != null) pages.push(Number(value)); }
    if (page === 'physics' && ev === 'predict' && x.section) {
      var p = S.predict[x.section] || (S.predict[x.section] = { n: 0, right: 0, skipped: 0 });
      p.n++; if (x.right === true) p.right++; if (x.skipped === true) p.skipped++;
    }
    Object.keys(x).forEach(function (k) {
      var v = x[k]; if (typeof v !== 'string' && typeof v !== 'boolean') return;
      var key = a + ' ' + k, L = S.labels[key] || (S.labels[key] = {}), vs = String(v);
      L[vs] = (L[vs] || 0) + 1;
    });
  });
  // Keep each label table to its 40 most frequent values.
  Object.keys(S.labels).forEach(function (k) {
    var e = Object.keys(S.labels[k]).map(function (v) { return [v, S.labels[k][v]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 40), o = {};
    e.forEach(function (p) { o[p[0]] = p[1]; }); S.labels[k] = o;
  });
  S.visit.median_minutes = median_(durs); S.visit.median_pages = median_(pages);
  return S;
}

if (typeof module !== 'undefined') module.exports = { cleanEventRow: cleanEventRow, summarize: summarize, cleanExtra_: cleanExtra_ };
