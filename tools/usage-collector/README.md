# Coherence Vault usage collector

Counting is **off** until `endpoint` is set in [`web/usage-config.js`](../../web/usage-config.js).

This is a Google Apps Script web app bound to a Google Sheet that the lab owns. It receives the anonymous usage counts
sent by [`web/usage.js`](../../web/usage.js) and serves aggregate counts to the site's `#/usage` page. It is modelled
on Qublitz's outreach collector, but has its own Sheet, so the two sites' data stay apart.

## What it stores

One tab, `events`, one row per event:

| Column | Example | Notes |
|---|---|---|
| received | 2026-11-08 | the day the server got it, never the time |
| day | 2026-11-08 | the visitor's day (kept only if within two days of the server's) |
| page | `explore` | a route name of the site |
| event | `view`, `filter`, `download`, `pin`, `chart`, `predict`, `run`, `open`, `share`, `leave` | |
| value | 5 | a number: pages seen in a visit, a coarse row count, a choice index |
| dur_s | 412 | active seconds, on `leave` only |
| device | `desktop` or `touch` | |
| extra | `{"quantity":"T1","type":"transmon"}` | up to 10 labels, each a number, true/false or one allow-listed word |

**Never stored:** names, emails, accounts, cookies, identifiers, IP addresses (Apps Script does not receive them),
times of day, the URL, the referrer, or anything a visitor types: search text, SQL, the explore text filter and records
written in the editor are not sent at all. The browser sends a label only when it is on an allow-list built from the
database (citekeys, quantities, field names) or from the site (page, tab and section names). The collector checks
everything again and drops identifier-like keys, IP-like or long-number values and any text with spaces.

## What it can tell us

- Which pages and papers people open, and how many pages a visit covers, with median active time.
- Which quantities, device types, metals and variables people filter and plot (Explore, Analyze, Parameters, Physics).
- What gets downloaded (by file type), which saved SQL queries are run, how often Compare is used and with how many pins.
- How people use the charts (zoom, legend, click to place) and which search result kinds they open.
- On the Physics page, how often each predict-first question is answered correctly or skipped: where intuition fails.

## Set it up (about 10 minutes)

1. Create a Google Sheet in a Dartmouth account, for example *Coherence Vault usage*. Share it with no one who does not need it.
2. **Extensions → Apps Script.** Replace `Code.gs` with this folder's [`Code.gs`](Code.gs). Save.
3. **Deploy → New deployment → Web app.** Execute as: *Me*. Who has access: *Anyone*. Deploy, authorise, and copy the
   **Web app URL** (it ends in `/exec`).
4. Paste the URL into `web/usage-config.js` as `endpoint`, commit, and let Pages deploy.
5. Open `https://mvwf.github.io/MARQUIS_Q_VAULT/#/usage`. It reads `?summary=1` from the same URL. `#/usage?demo=1`
   shows synthetic data, labelled as such, before any real data exists.

To change the script later use **Deploy → Manage deployments → Edit → New version**, so the URL stays the same.
The tab and its header row are created on the first request.

## Who sends nothing

Downloaded copies opened from disk, localhost and automated browsers (tests, the smoke test), visitors who opt out
(footer link, remembered in their browser) and browsers that send Do Not Track or Global Privacy Control.
