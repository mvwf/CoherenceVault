// Checks how the site picks Learn or Research mode (web/mode.js): URL > stored choice > route default > research.
//   node web/tests/mode.test.js
const path = require("path");
const M = require(path.join(__dirname, "..", "mode.js"));
let fails = 0;
const yes = (name, cond) => { console.log(`${cond ? "ok  " : "FAIL"} ${name}`); if (!cond) fails++; };

// Route names from the hash.
yes("home is the empty hash", M.routeOf("") === "home" && M.routeOf("#/") === "home" && M.routeOf("#") === "home");
yes("route name ignores arguments and query", M.routeOf("#/tour/materials?step=2") === "tour" && M.routeOf("#/paper/place2020new") === "paper" && M.routeOf("#/fablab?key=x") === "fablab");

// ?mode= in the link.
yes("mode from the query before the hash", M.modeFromURL("?mode=learn", "#/explore") === "learn");
yes("mode from the query inside the hash", M.modeFromURL("", "#/fablab?key=x&mode=research") === "research");
yes("the hash wins over the query", M.modeFromURL("?mode=research", "#/x?mode=learn") === "learn");
yes("an unknown mode is ignored", M.modeFromURL("?mode=expert", "#/x?mode=LEARN") === null && M.modeFromURL("", "") === null);
yes("a bad hash query falls back to the search", M.modeFromURL("?theme=dark&mode=learn", "#/x?y=1") === "learn");

// Route defaults: the teaching routes open in Learn.
for (const r of ["fablab", "timeline", "quiz", "tour", "levels", "physics", "simulate"]) yes(`${r} defaults to learn`, M.routeDefault(r) === "learn");
for (const r of ["home", "explore", "paper", "analyze", "sql", "notfound", ""]) yes(`${r || "(empty)"} defaults to research`, M.routeDefault(r) === "research");
yes("the list is the one constant", M.LEARN_ROUTES.every(r => M.routeDefault(r) === "learn") && M.routeDefault("explore", ["explore"]) === "learn");

// Order of precedence.
yes("nothing known gives research", M.resolve({}) === "research" && M.resolve() === "research");
yes("route default for a visitor who never chose", M.resolve({ route: "fablab" }) === "learn" && M.resolve({ route: "paper" }) === "research");
yes("a stored choice beats the route default", M.resolve({ stored: "research", route: "fablab" }) === "research" && M.resolve({ stored: "learn", route: "paper" }) === "learn");
yes("the URL beats a stored choice", M.resolve({ url: "learn", stored: "research", route: "paper" }) === "learn" && M.resolve({ url: "research", stored: "learn", route: "quiz" }) === "research");
yes("an invalid stored value is ignored", M.resolve({ stored: "garbage", route: "paper" }) === "research" && M.resolve({ stored: "garbage", route: "timeline" }) === "learn");
yes("an invalid URL value is ignored", M.resolve({ url: "nope", stored: "learn" }) === "learn");
yes("whole links resolve", M.resolve({ url: M.modeFromURL("", "#/tour/junction"), stored: null, route: M.routeOf("#/tour/junction") }) === "learn"
  && M.resolve({ url: M.modeFromURL("?mode=learn", "#/paper/place2020new"), stored: "research", route: M.routeOf("#/paper/place2020new") }) === "learn");

// The usage cleaner keeps the mode as one word.
const U = require(path.join(__dirname, "..", "usage.js"));
const e = U.cleanEvent("paper", "view", { paper: "place2020new", mode: "learn" }, { day: "2026-12-01", dev: "desktop" }, (k, v) => k === "mode" ? ["learn", "research"].includes(v) : true);
yes("usage events carry the mode", e.x.mode === "learn");
yes("usage drops a mode that is not on the list", !U.cleanEvent("paper", "view", { mode: "hacker" }, { day: "2026-12-01" }, (k, v) => k !== "mode" || ["learn", "research"].includes(v)).x);
process.exit(fails ? 1 : 0);
