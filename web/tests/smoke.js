// Opens every page of the website from disk in headless Chromium and fails on any script error.
// Also runs the editor's Check button once, which loads Python and runs scripts/validate.py.
//   cd web/tests && npm install --no-save playwright@1.48.2 && npx playwright install chromium && node smoke.js
const path = require("path");
const fs = require("fs");
const { chromium } = require("playwright");

const base = "file://" + path.resolve(__dirname, "..", "index.html");
const routes = ["#/", "#/citations", "#/citations?focus=place2020new&color=year", "#/explore", "#/explore?quantity=T1&type=transmon", "#/paper/place2020new", "#/sql",
  "#/suggest?id=2301.07848", "#/report?source=place2020new", "#/edit", "#/edit/place2020new", "#/tasks",
  "#/tasks?tab=intake", "#/tasks?tab=curation", "#/tasks?tab=versions", "#/download", "#/tools", "#/help",
  "#/figures", "#/figures?quantity=T1", "#/simulate", "#/simulate?kind=ramsey&value=150", "#/simulate?kind=echo&value=200",
  "#/simulate?kind=s21&value=1000000&freq=5", "#/fabrication", "#/fabrication?f=fab_junction_method&v=overlap",
  "#/paper/vandamme2024advanced", "#/setups", "#/paper/joshi2026beta", "#/parameters", "#/parameters?kind=qubits",
  "#/paper/deng2022titanium", "#/levels", "#/levels?kind=fluxonium&EJ=3&EC=0.84&EL=1&flux=0.5&src=nguyen2018high|D1|A",
  "#/fablab", "#/fablab?key=place2020new&dev=D1&step=8", "#/fablab?jj=manhattan",
  "#/compare", "#/compare?pins=bal2023systematic~D1,place2020new~D1,deng2022titanium~D1&q=T1",
  "#/compare?pins=bal2023systematic~D1,bland2025transmons~D1&q=Q&scope=all&style=ecdf&convert=1&diff=1&details=1",
  "#/analyze", "#/analyze?q=T1&v=piranha_clean&conf=1", "#/analyze?cv=film_thickness_nm&cq=T1", "#/analyze?tab=groups",
  "#/analyze?tab=groups&q=Q&by=fab_substrate_preparation&weight=paper&showNS=1", "#/analyze?tab=groups&src=best&by=year",
  "#/analyze?tab=setups", "#/analyze?tab=setups&cell=hemt|4K&find=LNF&x=count&y=T_eff_mK", "#/parameters?sel=1", "#/search", "#/search?q=tantalum%20sapphire", "#/search?q=zzzz", "#/tour/nope", "#/setups?find=HEMT", "#/fablab?key=wang2021transmon&dev=D1&step=8",
  "#/analyze?v=film_thickness_nm", "#/python",
  "#/timeline", "#/timeline?track=qi&by=substrate", "#/timeline?track=cavity", "#/timeline?track=nope", "#/quiz?seed=7", "#/quiz?seed=8", "#/quiz",
  "#/physics", "#/physics?by=substrate&hx=detuning&hy=T1_us", "#/physics?hx=nope",
  "#/privacy", "#/usage", "#/usage?demo=1", "#/usage?demo=1&days=30", "#/about", "#/feedback",
  "#/paper/sah2024decay", "#/paper/zhang2020universal", "#/paper/crowley2023disentangling", "#/paper/reagor2015quantum",
  "#/benchmark", "#/benchmark?T1=85&metal=Ta&sub=sapphire", "#/benchmark?T1=72+85+91+64+110&mode=typical&f=4.8&metric=Q", "#/benchmark?T1=72+85+91&mode=each", "#/benchmark?dev=resonator&Qi=5M",
  "#/benchmark?dev=fluxonium&T1=1000&T2E=2500", "#/benchmark?paper=place2020new", "#/benchmark?paper=nope", "#/benchmark?id=2003.00024", "#/benchmark?id=notanid", "#/benchmark?T1=abc", "#/benchmark?T1=85&T2E=500"];

(async () => {
  const browser = await chromium.launch();
  // One context, so storage carries over between tabs as it did with one tab.
  const context = await browser.newContext();
  const errors = [];
  // Every visit reloads the full data bundle (tens of MB), which can take over 30 s on a busy CI runner. A tab that has
  // done that a hundred times grows slow enough on a CI runner to miss the later timeouts, so the test opens a fresh
  // tab every few dozen visits and before the last checks.
  let page;
  const freshTab = async () => {
    if (page) await page.close();
    page = await context.newPage();
    page.setDefaultNavigationTimeout(120000);
    page.on("pageerror", e => errors.push(`${page.url()}: ${e.message}`));
  };
  await freshTab();
  let visits = 0;
  for (const r of routes) {
    if (++visits % 30 === 0) await freshTab();
    await page.goto(base + r);
    await page.waitForTimeout(r === "#/sql" ? 2500 : 300);
    const failed = await page.evaluate(() => document.querySelector("main .notice.error")?.innerText);
    if (failed) errors.push(`${r}: ${failed}`);
    console.log(`ok ${r}`);
  }
  // Device-card spectrum: an2025zz has two fixed and two SQUID transmons and two fluxonium couplers with stored EJ, EC (EL).
  await page.goto(base + "#/paper/an2025zz");
  await page.waitForSelector(".spec-fig svg");
  const spec = await page.evaluate(() => ({ n: document.querySelectorAll(".spec-fig").length, label: /model from stored EJ, EC/.test(document.querySelector(".spec-fig").innerText) }));
  if (spec.n !== 4 || !spec.label) errors.push(`spectrum on an2025zz: ${JSON.stringify(spec)}`);
  else console.log("ok spectrum against flux on the an2025zz device cards");
  // The compare tray: a pin on a paper page shows the tray button, and the Compare page draws the pinned device.
  await page.goto(base + "#/compare?pins=");
  await page.evaluate(() => { QV.tray = []; saveTray(); });
  await page.goto(base + "#/paper/place2020new");
  await page.waitForTimeout(300);
  await page.click("button.pin >> nth=0");
  const pill = await page.evaluate(() => !document.getElementById("tray-pill").hidden && document.getElementById("tray-pill").innerText);
  await page.goto(base + "#/compare");
  await page.waitForTimeout(400);
  const cards = await page.evaluate(() => document.querySelectorAll(".tray-card").length);
  const dots = await page.evaluate(() => document.querySelectorAll(".compare-overlay circle.dot").length);
  if (!pill || cards !== 1 || dots < 1) errors.push(`compare tray: pill ${pill}, ${cards} cards, ${dots} dots`);
  else console.log(`ok compare tray (${pill}, ${dots} points)`);

  // Linked views: a box dragged on the parameter scatter selects devices, the selection bar appears, the same devices
  // light up on another page, a group name selects its devices, and Escape clears.
  await page.goto(base + "#/parameters?x=f01_GHz&y=T1_us");
  await page.waitForTimeout(400);
  await page.evaluate(() => QVSel.clear());
  const box = await page.locator(".chart svg.brushable").first().boundingBox();
  await page.mouse.move(box.x + box.width * 0.12, box.y + box.height * 0.05);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.95, box.y + box.height * 0.8, { steps: 6 });
  await page.mouse.up();
  const brushed = await page.evaluate(() => [QVSel.size(), !document.getElementById("selbar").hidden, document.querySelectorAll(".chart .dot.sel-on").length]);
  await page.goto(base + "#/analyze?tab=groups");
  await page.waitForTimeout(400);
  const elsewhere = await page.evaluate(() => document.querySelectorAll(".hstrip-dot.sel-on").length);
  await page.click(".hstrip-pick >> nth=0");
  const picked = await page.evaluate(() => QVSel.size());
  await page.keyboard.press("Escape");
  const cleared = await page.evaluate(() => [QVSel.size(), document.getElementById("selbar").hidden]);
  if (!(brushed[0] > 0 && brushed[1] && brushed[2] > 0 && elsewhere > 0 && picked > 0 && cleared[0] === 0 && cleared[1]))
    errors.push(`linked views: brushed ${brushed}, elsewhere ${elsewhere}, picked ${picked}, cleared ${cleared}`);
  else console.log(`ok linked views (${brushed[0]} devices brushed, ${elsewhere} dots lit on Analyze, group pick ${picked}, Escape clears)`);

  // Getting around: a menu opens and lists its pages, "/" focuses the search, typing finds a paper and Enter opens
  // the first result, long pages get an "on this page" bar, and on a phone the menu button and folded sections work.
  await page.goto(base + "#/");
  await page.waitForTimeout(300);
  await page.click(".nav-btn >> text=Fabrication");
  // The menu must be on top and visible, not just present: the point at the centre of its first link must be that link.
  const menu = await page.evaluate(() => [...document.querySelectorAll('.nav-btn[aria-expanded="true"] + .nav-menu a')].filter(a => {
    const r = a.getBoundingClientRect();
    return r.height > 0 && a.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  }).map(a => a.dataset.route).join(" "));
  await page.keyboard.press("Escape");
  await page.keyboard.press("/");
  await page.keyboard.type("place 2021");
  await page.waitForSelector(".sr-item");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  const landed = await page.evaluate(() => location.hash);
  const toc = await page.evaluate(() => document.querySelectorAll("nav.toc a").length);
  if (menu !== "fabrication fablab setups" || !/^#\/paper\/place2020new/.test(landed) || toc < 4) errors.push(`getting around: menu "${menu}", search went to ${landed}, ${toc} section links`);
  else console.log(`ok menus, search (/ → "place 2021" → ${landed}), on-this-page bar with ${toc} sections`);
  const phone = await browser.newPage({ viewport: { width: 390, height: 800 } });
  phone.setDefaultNavigationTimeout(120000);
  phone.on("pageerror", e => errors.push(`phone ${phone.url()}: ${e.message}`));
  await phone.goto(base + "#/fabrication");
  await phone.waitForTimeout(500);
  const foldedN = await phone.evaluate(() => document.querySelectorAll("h2.folded").length);
  await phone.click("nav.toc a >> nth=2");
  await phone.waitForTimeout(300);
  const opened = await phone.evaluate(() => !document.querySelectorAll("main h2")[2].classList.contains("folded"));
  await phone.click(".menu-toggle");
  const menuOpen = await phone.evaluate(() => document.getElementById("main-nav").classList.contains("open") && document.querySelector('#main-nav a[data-route="analyze"]').offsetParent !== null);
  if (!(foldedN >= 3 && opened && menuOpen)) errors.push(`phone: ${foldedN} folded, section link unfolds ${opened}, menu opens ${menuOpen}`);
  else console.log(`ok phone: ${foldedN} sections folded, a section link unfolds its section, the menu button opens the menu`);
  await phone.close();

  // Guided tours: walk every step of every tour, and each step's target must be on the page.
  for (const t of await page.evaluate(() => TOURS.map(t => ({ id: t.id, n: t.steps.length })))) {
    await page.goto(base + `#/tour/${t.id}`);
    for (let i = 0; i < t.n; i++) {
      await page.waitForTimeout(700);
      const ok = await page.evaluate(() => [!!document.querySelector(".tour-target"), document.querySelector(".tour-panel h3")?.innerText]);
      if (!ok[0]) errors.push(`tour ${t.id} step ${i + 1} (${ok[1]}): target not found`);
      if (i < t.n - 1) await page.click(".tour-panel button >> text=Next");
    }
    await page.click(".tour-panel button >> text=Finish");
    if (!errors.some(e => e.startsWith(`tour ${t.id} `))) console.log(`ok tour ${t.id}: ${t.n} steps, every target found`);
  }

  // Clicking a chart point opens the same action menu everywhere; Add to Compare pins; a shared link restores a selection.
  await page.goto(base + "#/compare?pins=");
  await page.evaluate(() => { QV.tray = []; saveTray(); QVSel.clear(); });
  for (const r of ["#/parameters", "#/analyze?tab=groups&weight=all", "#/compare?pins=place2020new~D1&q=T1"]) {
    await page.goto(base + r);
    // Wait for the chart to draw (it takes longer as Coherence Vault grows), then for the menu, instead of a fixed pause.
    const dot = r.includes("analyze") ? ".hstrip-dot >> nth=3" : ".chart circle.dot.link >> nth=2";
    await page.waitForSelector(dot, { state: "attached", timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(300);
    await page.click(dot, { force: true });
    await page.waitForSelector(".pt-menu .pt-item", { timeout: 5000 }).catch(() => {});
    const items = await page.evaluate(() => [...document.querySelectorAll(".pt-menu .pt-item")].map(b => b.innerText));
    if (items.length < 3 || items[0] !== "Open the paper") errors.push(`point menu on ${r}: ${items}`);
    else console.log(`ok point menu on ${r}: ${items.join(" | ")}`);
    await page.keyboard.press("Escape");
  }
  await page.goto(base + "#/parameters");
  await page.waitForSelector(".chart circle.dot.link");
  await page.evaluate(() => { QV.tray = []; saveTray(); });
  // The chart can still redraw just after it first appears (and a redraw closes the menu), so open the menu until it
  // stays open. On a slow runner one fixed wait was not always enough.
  for (let tries = 0; tries < 5; tries++) {
    await page.waitForTimeout(300);
    await page.click(".chart circle.dot.link >> nth=2", { force: true });
    if (await page.waitForSelector(".pt-menu .pt-item >> text=Add to Compare", { timeout: 2000 }).then(() => true, () => false)) break;
  }
  await page.click(".pt-menu .pt-item >> text=Add to Compare");
  const pinnedN = await page.evaluate(() => QV.tray.length);
  await page.goto(base + "#/explore?qvsel=place2020new~D1,wang2021transmon~D1");
  await page.waitForTimeout(400);
  const restored = await page.evaluate(() => [QVSel.size(), location.hash.includes("qvsel"), viewLink().includes("qvsel=place2020new")]);
  if (pinnedN !== 1 || restored[0] !== 2 || restored[1] || !restored[2]) errors.push(`menu pin ${pinnedN}, shared selection ${restored}`);
  else console.log("ok Add to Compare from a point, and a shared link restores its selection");
  await page.evaluate(() => { QVSel.clear(); QV.tray = []; saveTray(); });

  // Benchmark: typing a value ranks it and draws it, and nothing typed leaves the browser. A paper already in Coherence Vault is
  // recognised without any lookup and is not compared with itself, the T2 check fires, and the log survives a reload.
  const outgoing = [];
  const onRequest = req => { if (!req.url().startsWith("file:") && !req.url().startsWith("data:") && !req.url().startsWith("blob:")) outgoing.push(req.url()); };
  await page.goto(base + "#/benchmark");
  await page.waitForTimeout(300);
  await page.evaluate(() => localStorage.removeItem("qvault-benchmark-log"));
  await page.reload();
  await page.waitForTimeout(300);
  page.on("request", onRequest);
  await page.fill('.bm-field[data-field="T1"] input', "85");
  await page.selectOption('.bm-field:has-text("Base metal") select', "Ta");
  await page.waitForSelector(".bm-verdict .bm-strip");
  const bench = await page.evaluate(() => ({ head: document.querySelector(".bm-headline").innerText, groups: document.querySelectorAll(".bm-groups tbody tr").length,
    you: [...document.querySelectorAll(".chart .legend-item")].some(l => l.textContent === "you"), hash: location.hash }));
  page.off("request", onRequest);
  if (outgoing.length) errors.push(`benchmark sent requests while typing: ${outgoing.join(", ")}`);
  if (!/85 µs/.test(bench.head) || !/Better than \d+ %/.test(bench.head) || bench.groups < 2 || !bench.you || !bench.hash.includes("T1=85")) errors.push(`benchmark: ${JSON.stringify(bench)}`);
  else console.log(`ok Benchmark ranks a typed value ("${bench.head.replace(/\s+/g, " ")}"), ${bench.groups} groups, nothing sent while typing`);
  await page.click(".bm-verdict button:has-text('Save to my log')");
  await page.reload();
  await page.waitForTimeout(400);
  const logged = await page.evaluate(() => [...document.querySelectorAll(".bm-results h2")].some(x => x.textContent.startsWith("My log")) && [...document.querySelectorAll(".bm-results .table-wrap tbody tr")].filter(tr => /Load/.test(tr.innerText)).length);
  if (logged !== 1) errors.push(`benchmark log after reload: ${logged}`);
  else console.log("ok Benchmark log survives a reload");
  await page.evaluate(() => localStorage.removeItem("qvault-benchmark-log"));
  await page.goto(base + "#/benchmark");
  await page.waitForTimeout(300);
  page.on("request", onRequest);
  outgoing.length = 0;
  await page.fill(".bm-lookup input", "https://arxiv.org/abs/2003.00024v3");
  await page.click(".bm-lookup button");
  await page.waitForSelector(".bm-paper a");
  await page.waitForTimeout(300);
  page.off("request", onRequest);
  const known = await page.evaluate(() => ({ text: document.querySelector(".bm-paper").innerText, t1: document.querySelector('.bm-field[data-field="T1"] input').value, hash: location.hash,
    self: [...document.querySelectorAll(".bm-results a")].some(a => a.getAttribute("href") === "#/paper/place2020new" && a.closest("table")) }));
  if (outgoing.length || !/Already in Coherence Vault/.test(known.text) || !(+known.t1 > 0) || !known.hash.includes("paper=place2020new") || known.self) errors.push(`benchmark duplicate: ${JSON.stringify(known)}, requests ${outgoing}`);
  else console.log(`ok Benchmark recognises a paper already in Coherence Vault with no lookup (T1 ${known.t1} µs loaded), and leaves it out of its own field`);
  await page.goto(base + "#/benchmark?T1=85&T2E=500");
  await page.waitForTimeout(400);
  if (!await page.evaluate(() => /above 2 T1/.test(document.querySelector(".bm-verdict .bm-bad")?.innerText || ""))) errors.push("benchmark: T2 above 2 T1 not flagged");
  else console.log("ok Benchmark flags T2 above 2 T1");
  // A paper not in Coherence Vault, with the lookup service stubbed so that this needs no network: the abstract fills the form and
  // the paper can be suggested. An off-topic paper cannot be suggested until the visitor confirms it is in scope.
  const datacite = "https://api.datacite.org/**";
  const stub = (title, description) => route => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ data: { attributes: { titles: [{ title }], creators: [{ name: "Testauthor, Ann" }], publicationYear: 2026, descriptions: [{ descriptionType: "Abstract", description }] } } }) });
  const lookUp = async id => {
    await page.click("button.bm-clear");
    await page.fill(".bm-lookup input", id);
    await page.click(".bm-lookup button");
    await page.waitForFunction(() => { const n = document.querySelector(".bm-paper"); return n && !/Looking the paper up|One moment/.test(n.innerText); }, null, { timeout: 15000 });
    await page.waitForTimeout(200);
  };
  const suggestShown = () => page.locator(".bm-paper a.button").first().isVisible();
  await page.goto(base + "#/benchmark");
  await page.waitForTimeout(300);
  await page.route(datacite, stub("A tantalum transmon on sapphire", "We measure a maximum T1 of 412 us in a tantalum transmon on sapphire."));
  await lookUp("2601.00001");
  const fresh = await page.evaluate(() => ({ t1: document.querySelector('.bm-field[data-field="T1"] input').value, head: document.querySelector(".bm-headline")?.innerText || "", box: document.querySelector(".bm-paper").innerText }));
  const freshSuggest = await suggestShown();
  await page.unroute(datacite);
  await page.route(datacite, stub("Spin qubits in a quantum dot", "A long coherence time in silicon."));
  await lookUp("2601.00002");
  const gated = await suggestShown();
  await page.check(".bm-confirm input");
  const ungated = await suggestShown();
  await page.unroute(datacite);
  if (fresh.t1 !== "412" || !/412 µs/.test(fresh.head) || !/Not in Coherence Vault yet/.test(fresh.box) || !freshSuggest || gated || !ungated) errors.push(`benchmark lookup: ${JSON.stringify(fresh)}, suggest ${freshSuggest}, off-topic ${gated} then ${ungated}`);
  else console.log("ok Benchmark reads a new paper's abstract, offers Suggest, and gates an off-topic paper");

  // Fab Lab 3D: the model draws (or says why it cannot), the cross-section through the junction shows both electrodes and
  // the barrier, and "step by step" follows the process steps.
  await page.goto(base + "#/fablab?key=place2020new&dev=D1");
  await page.waitForTimeout(1500);
  await page.click(".f3 .chip >> text=Junction");
  await page.click(".f3 .chip >> text=Cut along x");
  await page.waitForTimeout(400);
  const f3 = await page.evaluate(() => ({ drawn: !!document.querySelector(".f3-canvas canvas") || !!document.querySelector(".f3-canvas .notice"),
    layers: [...new Set([...document.querySelectorAll(".f3-section .legend span")].map(s => s.innerText))] }));
  await page.click(".f3 .chip >> text=Build it step by step");
  await page.click(".fl-steps li:nth-child(6) button");
  await page.waitForTimeout(300);
  const at6 = await page.evaluate(() => document.querySelector(".f3-legend h4").innerText + " | " + [...document.querySelectorAll(".f3-legend li b")].map(b => b.innerText).join(", "));
  if (!f3.drawn || !["Bottom electrode (first Al)", "Top electrode (second Al)", "Tunnel barrier: the junction (AlOx)"].every(n => f3.layers.includes(n)) || !/Junction resist/.test(at6))
    errors.push(`fab lab 3D: drawn ${f3.drawn}, section ${f3.layers}, step 6 ${at6}`);
  else console.log(`ok Fab Lab 3D: cross-section through the junction shows ${f3.layers.length} layers, step 6 shows ${at6.split("|")[1].trim()}`);
  // Turning the model: the turntable runs on load and stops at the first touch of a turn button; dragging changes the picture.
  await page.goto(base + "#/fablab?key=place2020new&dev=D1");
  await page.waitForTimeout(1500);
  const spinOn = await page.evaluate(() => [...document.querySelectorAll(".f3-hud-btn")].find(b => b.textContent === "Auto-rotate")?.getAttribute("aria-pressed"));
  await page.click(".f3-hud-btn >> text=Top");
  const spinOff = await page.evaluate(() => [...document.querySelectorAll(".f3-hud-btn")].find(b => b.textContent === "Auto-rotate")?.getAttribute("aria-pressed"));
  const hasGL = await page.evaluate(() => !!document.querySelector(".f3-canvas canvas"));
  let turned = !hasGL;
  if (hasGL) {
    const cv = await page.$(".f3-canvas canvas"), bx = await cv.boundingBox();
    await page.waitForTimeout(600);
    const before = await cv.screenshot();
    await page.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2); await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(bx.x + bx.width / 2 + i * 15, bx.y + bx.height / 2 + i * 4);
    await page.mouse.up(); await page.waitForTimeout(600);
    turned = !before.equals(await cv.screenshot());
  }
  if (spinOn !== "true" || spinOff !== "false" || !turned) errors.push(`fab lab turning: spin ${spinOn} -> ${spinOff}, drag turned ${turned}`);
  else console.log(`ok Fab Lab 3D turns: turntable stops at a touch, dragging ${hasGL ? "turns the model" : "(no WebGL here)"}`);
  // The package view (the default): a PCB sample box for a planar chip, a coaxial cavity for Reagor 2016, and the
  // facts table of what the record states.
  const pkgOf = async key => { await page.goto(base + `#/fablab?key=${key}&dev=D1`); await page.waitForTimeout(1500); await page.click(".f3 .chip >> text=Cut along x"); await page.waitForTimeout(300);
    return page.evaluate(() => ({ facts: document.querySelector(".f3-facts summary")?.innerText || "", parts: [...document.querySelectorAll(".f3-section .legend span")].map(x => x.innerText) })); };
  const pcbView = await pkgOf("place2020new"), coaxView = await pkgOf("reagor2015quantum");
  if (!/PCB/.test(pcbView.facts) || !pcbView.parts.includes("Printed circuit board") || !pcbView.parts.includes("Substrate") || !/coaxial/.test(coaxView.facts) || !coaxView.parts.includes("Centre stub (λ/4)"))
    errors.push(`fab lab package: ${JSON.stringify(pcbView)} ${JSON.stringify(coaxView)}`);
  else console.log(`ok Fab Lab package view: ${pcbView.parts.length} parts in the PCB box section, coaxial cavity for reagor2015quantum`);

  await freshTab();
  // The theme switch: Arena is the default, the button cycles all five themes, and ?theme= picks one.
  await page.goto(base + "#/");
  await page.waitForTimeout(300);
  const themes = [await page.evaluate(() => document.documentElement.dataset.theme)];
  for (let i = 0; i < 5; i++) { await page.click(".theme"); themes.push(await page.evaluate(() => document.documentElement.dataset.theme)); }
  if (themes.join(" ") !== "arena synthwave phosphor light dark arena") errors.push(`theme cycle: ${themes.join(" ")}`);
  else console.log("ok theme switch cycles " + themes.join(" > "));
  await page.goto(base.replace("index.html", "index.html?theme=phosphor") + "#/paper/joshi2026beta");
  await page.waitForTimeout(500);
  if (await page.evaluate(() => document.documentElement.dataset.theme) !== "phosphor") errors.push("?theme=phosphor not applied");
  else console.log("ok ?theme= picks a theme");
  await page.goto(base + "#/sql");
  await page.waitForFunction(() => /\d+ rows/.test(document.querySelector("main").innerText), null, { timeout: 90000 });
  console.log("ok SQL returns rows");

  // Each synthetic trace is fitted, and the fit must land near the value it started from.
  for (const [kind, value] of [["t1", 300], ["ramsey", 150], ["echo", 200], ["s21", 1e6]]) {
    await page.goto(base + `#/simulate?kind=${kind}&value=${value}&freq=5&seed=7`);
    await page.waitForTimeout(400);
    const diff = await page.evaluate(() => [...document.querySelectorAll(".stat")].find(s => s.innerText.startsWith("Difference"))?.querySelector("b").innerText);
    if (!diff || Math.abs(parseFloat(diff)) > 10) errors.push(`simulate ${kind}: fit is off by ${diff}`);
    else console.log(`ok simulate ${kind} fit within ${diff}`);
  }

  // Python exports: every comparison carries its interval and evidence, the effect detail and the Python page hand out
  // a notebook and a script, and the script reads the site's CSV tables. With PY_EXPORT_DIR set (CI), the scripts and
  // the page's own numbers are saved there for pyexport_check.py, which runs them and compares.
  await page.goto(base + "#/analyze?v=film_thickness_nm");
  await page.waitForSelector(".effect-detail .py-export");
  const ev = await page.evaluate(() => allEffects().filter(e => !e.s || !EVIDENCE[e.s.evidence]).length);
  const fileOf = async (sel, out) => {
    const [d] = await Promise.all([page.waitForEvent("download"), page.click(sel)]);
    const p = out || await d.path();
    if (out) await d.saveAs(out);
    return [d.suggestedFilename(), fs.readFileSync(p, "utf8")];
  };
  const outDir = process.env.PY_EXPORT_DIR;
  if (outDir) fs.mkdirSync(outDir, { recursive: true });
  const [nbName, nbText] = await fileOf(".effect-detail .py-export button:has-text('Notebook')");
  let nbOk = false;
  try { const nb = JSON.parse(nbText); nbOk = nb.nbformat === 4 && nb.cells.some(c => c.cell_type === "code" && c.source.join("").includes("def effect(")); } catch { /* reported below */ }
  const [pyName, pyText] = await fileOf(".effect-detail .py-export button:has-text('Script')", outDir && path.join(outDir, "effect.py"));
  if (ev || !nbOk || !nbName.endsWith(".ipynb") || !pyName.endsWith(".py") || !pyText.includes("cvault_series_points") || !/data\/csv\//.test(pyText))
    errors.push(`python export: ${ev} comparisons without evidence, notebook ${nbName} ok=${nbOk}, script ${pyName}`);
  else console.log(`ok Python export of a comparison (${nbName}, ${pyName})`);
  await page.goto(base + "#/python");
  await page.waitForSelector(".py-recipe .py-export");
  const recipes = await page.locator(".py-recipe").count();
  if (outDir) {
    for (let i = 0; i < recipes; i++) await fileOf(`.py-recipe >> nth=${i} >> button:has-text('Script')`, path.join(outDir, `recipe${i}.py`));
    await page.goto(base + "#/analyze");
    await page.waitForSelector(".effect-detail");
    fs.writeFileSync(path.join(outDir, "site_effects.json"), JSON.stringify(await page.evaluate(() => allEffects().map(e => ({
      key: e.key, sid: e.sid, variable: e.variable, level: e.c.level, baseline: e.effect.baseline, ratio: e.c.ratio, control: e.c.control,
      lo: e.s.ci ? e.s.ci.lo : null, hi: e.s.ci ? e.s.ci.hi : null, p: e.s.test ? e.s.test.p : null, evidence: e.s.evidence, nb: e.s.nBase, nc: e.s.nChanged })))));
  }
  if (recipes < 3) errors.push(`python page: ${recipes} recipes`);
  else console.log(`ok Python page with ${recipes} ready-made notebooks${outDir ? `, saved to ${outDir}` : ""}`);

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
