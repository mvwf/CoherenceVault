// Checks that the usage counts can carry nothing private: the browser cleaner (web/usage.js) and the collector
// (tools/usage-collector/Code.gs) both drop free text, identifier-like keys, IP-like and long-number values.
//   node web/tests/usage.test.js
const path = require("path");
const U = require(path.join(__dirname, "..", "usage.js"));
const C = require(path.join(__dirname, "..", "..", "tools", "usage-collector", "Code.gs"));
let fails = 0;
const yes = (name, cond) => { console.log(`${cond ? "ok  " : "FAIL"} ${name}`); if (!cond) fails++; };
const ctx = { day: "2026-11-08", dev: "desktop" };

const e = U.cleanEvent("explore", "filter", { quantity: "T1", text: "my secret search", user_id: "abc", email: "a@b.c", note: "two words",
  ip: "10.0.0.1", phone: "6035551234", label: "1234567", ok: true, n: 3 }, ctx);
yes("keeps an allowed label", e.x.quantity === "T1");
yes("drops a text key", !("text" in e.x));
yes("drops identifier-like keys", !("user_id" in e.x) && !("email" in e.x) && !("ip" in e.x) && !("phone" in e.x));
yes("drops text with spaces", !("note" in e.x));
yes("drops long numbers", !("label" in e.x));
yes("keeps booleans and numbers", e.x.ok === true && e.x.n === 3);
yes("only the day, no time", e.day === "2026-11-08" && Object.keys(e).every(k => ["page", "ev", "day", "dev", "x"].includes(k)));
yes("allow-list can veto a label", !U.cleanEvent("explore", "filter", { quantity: "JohnSmith" }, ctx, (k, v) => v === "T1").x);
yes("bad page or event name is refused", U.cleanEvent("Explore Page", "view", {}, ctx) === null && U.cleanEvent("explore", "drop table", {}, ctx) === null);
yes("test hosts send nothing", U.isTestHost("localhost") && U.isTestHost("127.0.0.1") && U.isTestHost("x.local") && U.isTestHost("mvwf.github.io", true) && !U.isTestHost("mvwf.github.io", false));
yes("bucket is coarse", U.bucket(0) === 0 && U.bucket(3) === 5 && U.bucket(57) === 100);

const now = new Date("2026-11-08T15:00:00Z");
const row = C.cleanEventRow({ page: "paper", ev: "view", day: "2026-11-08", dev: "touch", x: { paper: "place2020new", name: "Jane Doe", email: "x@y.z", q: "hello world", ip_addr: "1.2.3.4" } }, now);
yes("collector stores the day, never the time", row[0] === "2026-11-08" && row[1] === "2026-11-08");
const x = JSON.parse(row[7]);
yes("collector keeps a label", x.paper === "place2020new");
yes("collector drops names, emails, text, IPs", !("name" in x) && !("email" in x) && !("q" in x) && !("ip_addr" in x));
yes("collector rejects a far-off day", C.cleanEventRow({ page: "home", ev: "view", day: "2020-01-01" }, now)[1] === "2026-11-08");
yes("collector rejects bad names", C.cleanEventRow({ page: "<script>", ev: "view" }, now) === null);
const rows = [
  C.cleanEventRow({ page: "home", ev: "view", day: "2026-11-08" }, now),
  C.cleanEventRow({ page: "paper", ev: "view", day: "2026-11-08", x: { paper: "place2020new" } }, now),
  C.cleanEventRow({ page: "physics", ev: "predict", day: "2026-11-08", x: { section: "loss", right: true } }, now),
  C.cleanEventRow({ page: "physics", ev: "predict", day: "2026-11-08", x: { section: "loss", skipped: true } }, now),
  C.cleanEventRow({ page: "paper", ev: "leave", day: "2026-11-08", dur_s: 240, value: 3 }, now)];
const S = C.summarize(rows, 30, now);
yes("summary counts views and visits", S.views === 2 && S.visits === 1 && S.pages.paper === 1);
yes("summary counts labels", S.labels["paper view paper"].place2020new === 1);
yes("summary predict accuracy", S.predict.loss.n === 2 && S.predict.loss.right === 1 && S.predict.loss.skipped === 1);
yes("summary median visit", S.visit.median_minutes === 4 && S.visit.median_pages === 3);
yes("summary holds no rows", !JSON.stringify(S).includes("received"));
process.exit(fails ? 1 : 0);
