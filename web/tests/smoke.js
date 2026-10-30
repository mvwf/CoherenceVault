// Opens every page of the website from disk in headless Chromium and fails on any script error.
// Also runs the editor's Check button once, which loads Python and runs scripts/validate.py.
//   cd web/tests && npm install --no-save playwright@1.48.2 && npx playwright install chromium && node smoke.js
const path = require("path");
const { chromium } = require("playwright");

const base = "file://" + path.resolve(__dirname, "..", "index.html");
const routes = ["#/", "#/explore", "#/explore?quantity=T1&type=transmon", "#/paper/place2020new", "#/sql",
  "#/suggest?id=2301.07848", "#/report?source=place2020new", "#/edit", "#/edit/place2020new", "#/tasks",
  "#/tasks?tab=intake", "#/tasks?tab=curation", "#/tasks?tab=versions", "#/download", "#/tools", "#/help"];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(`${page.url()}: ${e.message}`));
  for (const r of routes) {
    await page.goto(base + r);
    await page.waitForTimeout(r === "#/sql" ? 2500 : 300);
    const failed = await page.evaluate(() => document.querySelector("main .notice.error")?.innerText);
    if (failed) errors.push(`${r}: ${failed}`);
    console.log(`ok ${r}`);
  }
  await page.goto(base + "#/sql");
  await page.waitForFunction(() => /\d+ rows/.test(document.querySelector("main").innerText), null, { timeout: 30000 });
  console.log("ok SQL returns rows");

  await page.goto(base + "#/edit/place2020new");
  await page.click("text=Check (runs validate.py)");
  await page.waitForFunction(() => /passed|error|could not run/.test(document.querySelector(".check-out")?.innerText || ""), null, { timeout: 240000 });
  const check = await page.evaluate(() => document.querySelector(".check-out").innerText);
  if (!check.includes("validate.py passed")) errors.push(`editor check on an unchanged record did not pass:\n${check}`);
  else console.log("ok editor Check runs validate.py and passes");

  await browser.close();
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exit(1);
  }
})();
