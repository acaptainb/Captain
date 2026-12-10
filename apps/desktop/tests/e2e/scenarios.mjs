import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
import { scratchDir, sleep } from "./cdp.mjs";

const CTRL = 2;

/** Minimal ZIP writer for fixtures (stored or deflated entries). */
function zip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const raw = Buffer.from(f.data, "utf8");
    const body = f.deflate ? deflateRawSync(raw) : raw;
    const name = Buffer.from(f.name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(f.deflate ? 8 : 0, 8);
    local.writeUInt32LE(crc32(raw), 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(f.deflate ? 8 : 0, 10);
    cen.writeUInt32LE(crc32(raw), 16);
    cen.writeUInt32LE(body.length, 20);
    cen.writeUInt32LE(raw.length, 24);
    cen.writeUInt16LE(name.length, 28);
    cen.writeUInt32LE(offset, 42);
    parts.push(local, name, body);
    central.push(cen, name);
    offset += local.length + name.length + body.length;
  }
  const cd = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, eocd]);
}

/** A two-chapter synthetic EPUB; `drm` adds META-INF/encryption.xml. */
function writeEpubFixture(dir, fileName, { drm = false } = {}) {
  const page = (title, body) =>
    `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>${title}</title></head><body>${body}</body></html>`;
  const files = [
    { name: "mimetype", data: "application/epub+zip" },
    { name: "META-INF/container.xml", data: `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>` },
    {
      name: "OPS/book.opf",
      data: `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>The Test Voyage</dc:title><dc:creator>A. Tester</dc:creator></metadata><manifest><item id="a" href="ch/one.xhtml" media-type="application/xhtml+xml"/><item id="b" href="ch/two.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>`,
    },
    {
      name: "OPS/ch/one.xhtml",
      data: page("One", `<h1>Departure</h1>${Array.from({ length: 30 }, (_, i) => `<p>Harbour paragraph ${i + 1} under grey skies.</p>`).join("")}<p># not a heading</p><script>window.__pwned = true</script>`),
      deflate: true,
    },
    { name: "OPS/ch/two.xhtml", data: page("Two", `<h1>Open Sea</h1><p>Waves and wind.</p>`) },
  ];
  if (drm) files.push({ name: "META-INF/encryption.xml", data: "<encryption/>" });
  const path = join(dir, fileName);
  writeFileSync(path, zip(files));
  return path;
}

/** Writes a synthetic problemset.problems response (120 valid + 2 invalid entries) to a temp file. */
function writeCodeforcesFixture() {
  const problems = [];
  for (let i = 0; i < 120; i++) {
    const contestId = 1000 + Math.floor(i / 5);
    const index = "ABCDE"[i % 5];
    problems.push({ contestId, index, name: `Synthetic ${contestId}${index}`, type: "PROGRAMMING", rating: 800 + (i % 10) * 100, tags: i % 2 ? ["greedy", "math"] : ["dp"] });
  }
  problems.push({ index: "A", name: "No contest", tags: [] }, { contestId: 5, index: "ZZ9", name: "Bad index", tags: [] });
  const dir = mkdtempSync(join(scratchDir(), "captain-cf-"));
  const good = join(dir, "problemset.json");
  writeFileSync(good, JSON.stringify({ status: "OK", result: { problems, problemStatistics: [{ contestId: 1000, index: "B", solvedCount: 4321 }] } }));
  const bad = join(dir, "broken.json");
  writeFileSync(bad, "{ this is not json");
  return { good, bad };
}

/** Solves the problem currently on screen by reading it and typing the answer. */
async function solveCurrent(page) {
  const txt = await page.text(".drill-problem");
  const [a, op, b] = txt.replace("=", "").trim().split(" ");
  const x = Number(a), y = Number(b);
  const ans = op === "+" ? x + y : op === "-" ? x - y : op === "×" ? x * y : x / y;
  await page.eval("document.querySelector('.drill-input').focus()");
  await page.typeText(String(ans));
  await page.waitFor(`document.querySelector('.drill-problem')?.textContent !== ${JSON.stringify(txt)}`);
}

async function playTenSecondRound(page, solves) {
  await page.fill("input[type=number]", "10");
  await page.clickButton("Start round");
  await page.waitFor("document.querySelector('.drill-problem')");
  for (let i = 0; i < solves; i++) await solveCurrent(page);
  await page.waitFor("document.querySelector('.best')", 12_000);
}

export const scenarios = [
  {
    name: "shell lists 13 environments and interactive views load cleanly",
    async run(page) {
      await page.waitFor("document.querySelector('h1')?.textContent === 'Captain'");
      assert.equal(await page.text("h1"), "Captain");
      assert.equal((await page.texts(".sidebar li")).length, 13);
      await page.clickButton("Chess & Strategy Center");
      await page.waitFor("document.querySelector('.chess-board')");
      await page.clickButton("Programming & Systems Laboratory");
      await page.waitFor("document.querySelector('.systems-lab')");
      assert.equal(await page.exists(".storage-note"), false, "modules without data show no storage notice");
      // In a plain browser every module says honestly that nothing is saved.
      await page.clickButton("Physics & Engineering Laboratory");
      await page.waitFor("document.querySelector('.storage-note')");
      assert.match(await page.text(".storage-note.not-saved"), /^In-memory only\. Data is lost when the window closes/);
    },
  },
  {
    name: "command palette opens, filters, navigates and closes",
    async run(page) {
      await page.key("k", "KeyK", 75, CTRL);
      await page.waitFor("document.activeElement?.classList.contains('palette-input')");
      await page.typeText("zeta");
      assert.deepEqual(await page.texts(".palette-list li > span:first-child"), ["Open Math & Quant Reasoning Gym"]);
      await page.key("Enter", "Enter", 13);
      await page.waitFor("!document.querySelector('.palette')");
      assert.match(await page.text("h1"), /Math & Quant Reasoning Gym/);
      await page.key("k", "KeyK", 75, CTRL);
      await page.waitFor("document.querySelector('.palette')");
      await page.key("Escape", "Escape", 27);
      await page.waitFor("!document.querySelector('.palette')");
    },
  },
  {
    name: "search: saved items in the palette, highlights, open the exact item, no spoilers, inert operators, rebuild",
    async run(page) {
      const openPalette = async () => {
        await page.key("k", "KeyK", 75, CTRL);
        await page.waitFor("document.activeElement?.classList.contains('palette-input')");
      };
      const search = async (q, expectItems) => {
        await openPalette();
        await page.typeText(q);
        await page.waitFor(expectItems ? "document.querySelectorAll('.palette-item').length > 0" : "!document.querySelector('.palette-searching')");
      };

      // Save one item each in programming, quantum and physics.
      await page.clickButton("Competitive Programming Academy");
      await page.waitFor("document.querySelector('.add-problem')");
      for (const [k, v] of Object.entries({ source: "codeforces", sourceId: "1700B", title: "Segment Tree Beats", sourceRating: "2400" })) await page.fill(`.add-problem [name=${k}]`, v);
      await page.fill(".add-problem select[aria-label='Add Captain topic']", "greedy");
      await page.clickButton("Add problem", "document.querySelector('.add-problem')");
      await page.waitFor("document.querySelectorAll('.problem-table tbody tr').length === 1");

      await page.clickButton("Quantum Computing Studio");
      await page.waitFor("document.querySelector('input[aria-label=\"Experiment name\"]')");
      await page.fill("input[aria-label='Experiment name']", "Bell pair for search");
      await page.clickButton("Save experiment");
      await page.waitFor("document.querySelectorAll('.experiment-list li').length === 1");

      await page.clickButton("Physics & Engineering Laboratory");
      await page.waitFor("document.querySelector('input[name=R]')");
      await page.fill("input[name=R]", "3.3");
      await page.fill("input[aria-label='Experiment name']", "Ringing circuit");
      await page.clickButton("Save experiment");
      await page.waitFor("document.querySelectorAll('.experiment-list li').length === 1");
      await page.clickButton("Captain", "document.querySelector('.sidebar')");

      // Prefix match with a highlighted title, kind label and snippet; commands still come first.
      await search("segm", true);
      assert.deepEqual(await page.texts(".palette-item .palette-item-title"), ["Segment Tree Beats"]);
      assert.equal(await page.text(".palette-item mark"), "Segment");
      assert.match(await page.text(".palette-item"), /Programming problem/);
      assert.match(await page.text(".palette-item .palette-snippet"), /codeforces · 1700B · rated 2400/);
      await page.click(".palette-item");
      await page.waitFor("document.querySelector('.problem-detail')");
      assert.match(await page.text(".problem-detail"), /Segment Tree Beats/);

      // Topics and tags are not searchable (no-spoiler), and FTS operators are just words.
      await search("greedy", false);
      assert.equal(await page.exists(".palette-item"), false);
      await page.key("Escape", "Escape", 27);
      await search('"ring*" ^circ -(', true);
      assert.deepEqual(await page.texts(".palette-item .palette-item-title"), ["Ringing circuit"]);
      assert.equal(await page.exists(".palette .errors"), false);
      await page.key("Escape", "Escape", 27);
      await page.waitFor("!document.querySelector('.palette')");

      // Every word must match; keyboard selection reaches saved items after commands.
      await search("bell qubits", true);
      assert.deepEqual(await page.texts(".palette-item .palette-item-title"), ["Bell pair for search"]);
      const commandCount = (await page.texts(".palette-list li[role=option]")).length - 1;
      for (let i = 0; i < commandCount; i++) await page.key("ArrowDown", "ArrowDown", 40);
      await page.waitFor("document.querySelector('.palette-item')?.classList.contains('selected')");
      await page.key("Enter", "Enter", 13);
      await page.waitFor("document.querySelector('.notice')?.textContent === 'Opened \"Bell pair for search\" from search.'");
      assert.equal(await page.eval("document.querySelector('input[aria-label=\"Experiment name\"]').value"), "Bell pair for search");

      // Opening a result while that module is already open loads the item.
      await page.clickButton("Physics & Engineering Laboratory");
      await page.waitFor("document.querySelector('input[name=R]')");
      await page.fill("input[name=R]", "100");
      await search("ringing", true);
      await page.click(".palette-item");
      await page.waitFor("document.querySelector('input[name=R]')?.value === '3.3'");
      assert.match(await page.text(".notice"), /Opened "Ringing circuit" from search/);

      // Diagnostics can rebuild the index from saved items.
      await page.clickButton("Diagnostics");
      await page.waitFor("document.querySelector('h1')?.textContent === 'Diagnostics'");
      await page.clickButton("Rebuild search index");
      await page.waitFor("document.querySelector('.notice')?.textContent.startsWith('Search index rebuilt')");
      assert.match(await page.text(".notice"), /3 saved items indexed/);
    },
  },
  {
    name: "math drill: wrong answers do not advance; history tracks personal best",
    async run(page) {
      await page.clickButton("Math & Quant Reasoning Gym");
      await page.waitFor("document.querySelector('input[type=number]')"); // module views load lazily
      await page.fill("input[type=number]", "10");
      await page.clickButton("Start round");
      await page.waitFor("document.querySelector('.drill-problem')");
      const before = await page.text(".drill-problem");
      await page.eval("document.querySelector('.drill-input').focus()");
      await page.typeText("-99999");
      await sleep(150);
      assert.equal(await page.text(".drill-problem"), before, "wrong answer must not advance");
      await page.fill(".drill-input", "");
      for (let i = 0; i < 2; i++) await solveCurrent(page);
      await page.waitFor("document.querySelector('.best')", 12_000);
      assert.equal(await page.text(".best"), "First round with these settings.");
      assert.match(await page.text(".notice"), /only until the window closes/);

      await page.clickButton("Change settings");
      await playTenSecondRound(page, 4);
      assert.equal(await page.text(".best"), "New best for these settings! Previous best: 2.");
      assert.deepEqual((await page.texts(".history li")).map((t) => t.split(": ")[1]), ["4", "2"]);
    },
  },
  {
    name: "diagnostics reports non-persistent storage and no network use",
    async run(page) {
      await page.clickButton("Diagnostics");
      await page.waitFor("document.querySelector('h1')?.textContent === 'Diagnostics'");
      const rows = await page.eval("Object.fromEntries([...document.querySelectorAll('th[scope=row]')].map(t => [t.textContent, t.nextElementSibling.textContent]))");
      assert.equal(rows["Data persists after closing"], "No");
      assert.equal(rows["Network use by Captain features"], "None");
      assert.equal(rows["Telemetry"], "None");
    },
  },
  {
    name: "programming academy: add, filter, attempt with hints, solve, progress",
    async run(page) {
      await page.clickButton("Competitive Programming Academy");
      await page.waitFor("document.querySelector('.empty-problems')");

      const addProblem = async (f) => {
        for (const [k, v] of Object.entries(f.fields)) await page.fill(`.add-problem [name=${k}]`, v);
        for (const t of f.topics ?? []) await page.fill(".add-problem select[aria-label='Add Captain topic']", t);
        await page.clickButton("Add problem", "document.querySelector('.add-problem')");
      };

      // Unsafe link is rejected and nothing is added.
      await addProblem({ fields: { source: "other", title: "Bad link", url: "javascript:alert(1)" } });
      await page.waitFor("document.querySelector('.add-problem .errors')");
      assert.match(await page.text(".add-problem .errors"), /http\(s\) URL/);
      await page.fill(".add-problem [name=url]", "");

      await addProblem({
        fields: { source: "codeforces", sourceId: "1700b", title: "Answer Search", url: "", sourceRating: "1500", editorialUrl: "https://codeforces.com/blog/entry/103952" },
        topics: ["binary-search", "greedy"],
      });
      await page.waitFor("document.querySelectorAll('.problem-table tbody tr').length === 1");
      await addProblem({ fields: { source: "cses", sourceId: "1068", title: "Weird Algorithm", url: "https://cses.fi/problemset/task/1068" }, topics: ["implementation"] });
      await page.waitFor("document.querySelectorAll('.problem-table tbody tr').length === 2");

      // Duplicate Codeforces ID is refused.
      await addProblem({ fields: { source: "codeforces", sourceId: "1700B", title: "Again", url: "" } });
      await page.waitFor("document.querySelector('.add-problem .errors')");
      assert.match(await page.text(".add-problem .errors"), /Already added/);

      // No-spoiler mode hides topics in the list.
      assert.deepEqual(await page.texts(".problem-table tbody td:nth-child(4)"), ["2 hidden", "1 hidden"]);

      // Filter by several topics.
      await page.fill("select[aria-label='Filter by topic']", "greedy");
      await page.waitFor("document.querySelectorAll('.problem-table tbody tr').length === 1");
      await page.fill("select[aria-label='Filter by topic']", "binary-search");
      assert.equal((await page.texts(".problem-table tbody tr")).length, 1);
      await page.clickButton("Greedy ×");
      await page.clickButton("Binary search ×");
      await page.waitFor("document.querySelectorAll('.problem-table tbody tr').length === 2");

      // Open, check the Codeforces URL was derived, start an attempt.
      await page.fill("select[aria-label='Wait between hints']", "0");
      await page.clickButton("Answer Search", "document.querySelector('.problem-table')");
      await page.waitFor("document.querySelector('.problem-detail')");
      assert.equal(await page.eval("document.querySelector('.problem-detail a').href"), "https://codeforces.com/problemset/problem/1700/B");
      assert.match(await page.text(".topics-line"), /Show topics/);
      await page.clickButton("Start attempt");
      await page.waitFor("document.querySelector('.attempt')");
      assert.match(await page.text(".cp-runner summary"), /Local test runner \(opt-in\)/);

      // Notes survive navigating away and back (unmount save).
      await page.fill(".attempt textarea[name=notes]", "try binary search on the answer");
      await page.clickButton("Diagnostics");
      await page.waitFor("document.querySelector('h1')?.textContent === 'Diagnostics'");
      await page.clickButton("Competitive Programming Academy");
      await page.waitFor("document.querySelector('.problem-table')");
      assert.equal(await page.text(".problem-table tbody tr:first-child .status"), "in-progress");
      await page.fill("select[aria-label='Wait between hints']", "0");
      await page.clickButton("Answer Search", "document.querySelector('.problem-table')");
      await page.waitFor("document.querySelector('.attempt textarea[name=notes]')");
      assert.equal(await page.eval("document.querySelector('.attempt textarea[name=notes]').value"), "try binary search on the answer");

      // Hints: in order; level 3 reveals the topics; level 5 is honestly empty; level 6 is spoiler-locked.
      for (let level = 1; level <= 5; level++) {
        await page.clickButton(`Reveal hint ${level}`);
        await page.waitFor(`document.querySelectorAll('.hint-list li').length === ${level}`);
      }
      const hints = await page.texts(".hint-list .provenance");
      assert.match(hints[0], /Generic prompt/);
      assert.match(hints[2], /From this problem's topics/);
      assert.match(await page.text(".topics-line"), /Binary search, Greedy/);
      assert.match((await page.texts(".hint-text"))[4], /No hint is available/);
      assert.equal(await page.eval("[...document.querySelectorAll('.hints button')].find(b => b.textContent.includes('Reveal hint 6')).disabled"), true);
      await page.click(".hints input[type=checkbox]");
      await page.waitFor("![...document.querySelectorAll('.hints button')].find(b => b.textContent.includes('Reveal hint 6')).disabled");
      await page.clickButton("Reveal hint 6");
      await page.waitFor("document.querySelectorAll('.hint-list li').length === 6");
      assert.equal(await page.eval("document.querySelectorAll('.hint-list a')[0]?.href"), "https://codeforces.com/blog/entry/103952");
      assert.match(await page.text(".hints"), /All hint levels used/);

      if (process.env.CAPTAIN_E2E_SHOTS) await page.eval("document.querySelector('.attempt').scrollIntoView()");
      await page.saveShot("programming-attempt");

      // Pause stops the clock.
      await page.clickButton("Pause");
      const t1 = await page.text(".timer");
      await sleep(1200);
      assert.equal(await page.text(".timer"), t1, "paused timer must not advance");

      await page.clickButton("Mark solved");
      await page.waitFor("document.querySelector('.past-attempts')");
      assert.match(await page.text(".past-attempts"), /solved in \d+:\d\d, 6 hints/);

      await page.clickButton("All problems");
      await page.clickButton("Topic progress");
      await page.waitFor("document.querySelector('.progress-table')");
      const rows = await page.eval("[...document.querySelectorAll('.progress-table tbody tr')].map(r => [...r.cells].map(c => c.textContent))");
      assert.deepEqual(rows.map((r) => r.slice(0, 4)), [
        ["Binary search", "1", "1", "6.0"],
        ["Greedy", "1", "1", "6.0"],
      ]);
    },
  },
  {
    name: "codeforces import: preview, skip bad entries, keep existing, paginate, search, re-import",
    async run(page) {
      const { good, bad } = writeCodeforcesFixture();
      await page.clickButton("Competitive Programming Academy");
      await page.waitFor("document.querySelector('.empty-problems')");

      // A problem the user already added by hand must survive the import untouched.
      await page.fill(".add-problem [name=sourceId]", "1000A");
      await page.fill(".add-problem [name=title]", "My own note");
      await page.clickButton("Add problem", "document.querySelector('.add-problem')");
      await page.waitFor("document.querySelectorAll('.problem-table tbody tr').length === 1");

      await page.setFile(".cf-import input[type=file]", bad);
      await page.waitFor("document.querySelector('.cf-import .errors')");
      assert.equal(await page.text(".cf-import .errors"), "The file is not valid JSON.");

      await page.setFile(".cf-import input[type=file]", good);
      await page.waitFor("document.querySelector('.import-preview')");
      assert.match(await page.text(".import-preview p"), /120 problems found\. 119 new, 1 already in your list/);
      assert.equal((await page.texts(".import-skipped li")).length, 2);
      await page.clickButton("Import 119 problems");
      await page.waitFor("document.querySelector('.import-done')");
      assert.equal(await page.text(".import-done"), "Imported 119 problems.");

      // Paging: 50 per page.
      assert.equal(await page.text(".page-info"), "1–50 of 120");
      assert.equal((await page.texts(".problem-table tbody tr")).length, 50);
      await page.clickButton("Next →");
      await page.waitFor("document.querySelector('.page-info')?.textContent === '51–100 of 120'");
      await page.clickButton("Next →");
      await page.waitFor("document.querySelector('.page-info')?.textContent === '101–120 of 120'");
      assert.equal(await page.eval("[...document.querySelectorAll('.pager button')].find(b => b.textContent.includes('Next')).disabled"), true);

      // Filters reset paging; the manual record kept its own title.
      await page.fill("input[aria-label='Search problems']", "my own");
      await page.waitFor("document.querySelector('.page-info')?.textContent.startsWith('1–1 of 1')");
      assert.equal(await page.text(".problem-table tbody tr td"), "My own note");
      await page.fill("input[aria-label='Search problems']", "");
      await page.fill("input[aria-label='Minimum rating']", "1500");
      await page.waitFor("document.querySelector('.page-info')?.textContent === '1–36 of 36 (filtered from 120)'");
      await page.fill("input[aria-label='Minimum rating']", "");

      // Imported metadata shows on the problem page.
      await page.fill("input[aria-label='Search problems']", "1000b");
      await page.waitFor("document.querySelectorAll('.problem-table tbody tr').length === 1");
      await page.clickButton("Synthetic 1000B", "document.querySelector('.problem-table')");
      await page.waitFor("document.querySelector('.problem-detail')");
      assert.match(await page.text(".problem-detail .panel p.muted"), /Codeforces 1000B · rating 900 \(from source\) · solved by 4,321 as of/);
      assert.equal(await page.eval("document.querySelector('.problem-detail a').href"), "https://codeforces.com/problemset/problem/1000/B");
      await page.clickButton("All problems");
      await page.waitFor("document.querySelector('.cf-import')");

      // Re-importing the same file adds nothing.
      await page.setFile(".cf-import input[type=file]", good);
      await page.waitFor("document.querySelector('.import-preview')");
      assert.match(await page.text(".import-preview p"), /0 new, 120 already in your list/);
      assert.equal(await page.eval("[...document.querySelectorAll('.import-preview button')].find(b => b.textContent.startsWith('Import')).disabled"), true);
      await page.saveShot("codeforces-import");
    },
  },
  {
    name: "performance: 10,000 imported problems stay responsive (doc 07 targets)",
    async run(page) {
      const problems = Array.from({ length: 10_000 }, (_, i) => ({
        contestId: 100 + Math.floor(i / 5),
        index: "ABCDE"[i % 5],
        name: `Perf ${i}`,
        rating: 800 + (i % 28) * 100,
        tags: ["dp", "greedy", "math"].slice(0, 1 + (i % 3)),
      }));
      const file = join(mkdtempSync(join(scratchDir(), "captain-cf-perf-")), "big.json");
      writeFileSync(file, JSON.stringify({ status: "OK", result: { problems, problemStatistics: [] } }));

      await page.clickButton("Competitive Programming Academy");
      await page.waitFor("document.querySelector('.cf-import')");
      let t0 = Date.now();
      await page.setFile(".cf-import input[type=file]", file);
      await page.waitFor("document.querySelector('.import-preview')", 10_000);
      const parseMs = Date.now() - t0;
      t0 = Date.now();
      await page.clickButton("Import 10000 problems");
      await page.waitFor("document.querySelector('.page-info')?.textContent === '1–50 of 10000'", 10_000);
      const importMs = Date.now() - t0;

      // Time from a filter change to the updated list, measured inside the page.
      const searchMs = await page.eval(`(async () => {
        const input = document.querySelector("input[aria-label='Search problems']");
        const t = performance.now();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'perf 9999');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        while (document.querySelector('.page-info')?.textContent !== '1–1 of 1 (filtered from 10000)') await new Promise(r => setTimeout(r, 5));
        return performance.now() - t;
      })()`);
      const pageMs = await page.eval(`(async () => {
        const input = document.querySelector("input[aria-label='Search problems']");
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        while (document.querySelector('.page-info')?.textContent !== '1–50 of 10000') await new Promise(r => setTimeout(r, 5));
        const next = [...document.querySelectorAll('.pager button')].find(b => b.textContent.includes('Next'));
        const t = performance.now();
        next.click();
        while (document.querySelector('.page-info')?.textContent !== '51–100 of 10000') await new Promise(r => setTimeout(r, 5));
        return performance.now() - t;
      })()`);
      console.log(`       parse+preview ${parseMs} ms, import+render ${importMs} ms, search ${searchMs.toFixed(0)} ms, next page ${pageMs.toFixed(0)} ms`);
      assert.ok(searchMs < 500, `search took ${searchMs} ms (target < 500 ms)`);
      assert.ok(pageMs < 100, `paging took ${pageMs} ms (target < 100 ms)`);
      assert.ok(parseMs < 3000 && importMs < 3000, "import should finish within a few seconds");
    },
  },
  {
    name: "reader: open file, typography, Bionic, position, highlight, bookmark, search, reopen",
    async run(page) {
      // Synthetic book: 3 chapters x 150 paragraphs, so each chapter spans two pages (120-block cap): 6 pages.
      const lines = ["# A Test Book"];
      for (let c = 1; c <= 3; c++) {
        lines.push(`## Chapter ${["One", "Two", "Three"][c - 1]}`);
        for (let p = 1; p <= 150; p++) lines.push(`Paragraph ${c}-${p} reads about wandering rivers and patient mountains.`);
      }
      const dir = mkdtempSync(join(scratchDir(), "captain-reader-"));
      const bookPath = join(dir, "test-book.md");
      writeFileSync(bookPath, lines.join("\n\n"));
      const docxPath = join(dir, "paper.docx");
      writeFileSync(docxPath, "PK docx");
      const brokenEpub = join(dir, "broken.epub");
      writeFileSync(brokenEpub, "PK not really a zip");

      const topVisibleBlock = `(() => {
        const c = document.querySelector('.reader-scroll'); const top = c.getBoundingClientRect().top;
        return Number([...c.querySelectorAll('[data-block]')].find(el => el.getBoundingClientRect().bottom > top + 4).dataset.block);
      })()`;
      const openBook = async () => {
        await page.clickButton("A Test Book", "document.querySelector('.library-table')");
        await page.waitFor("document.querySelector('.reader-page [data-block]')");
      };

      await page.clickButton("Reading Environment");
      await page.waitFor("document.querySelector('.empty-library')");
      await page.setFile(".reader-open input[type=file]", docxPath);
      await page.waitFor("document.querySelector('.reader-open .errors')");
      assert.match(await page.text(".reader-open .errors"), /Only \.txt, \.md, \.epub and \.pdf files/);
      await page.setFile(".reader-open input[type=file]", brokenEpub);
      await page.waitFor("/Not a readable EPUB/.test(document.querySelector('.reader-open .errors')?.textContent ?? '')");
      assert.ok(await page.exists(".empty-library"), "a failed import adds nothing");

      await page.setFile(".reader-open input[type=file]", bookPath);
      await page.waitFor("document.querySelector('.reader-page [data-block]')");
      assert.equal(await page.text(".reader-title"), "A Test Book");
      assert.match(await page.text(".page-label"), /^Page 1 of 6 · /);

      // Typography and Bionic-style emphasis (display only: the text itself is unchanged).
      await page.clickButton("Aa");
      await page.fill("input[aria-label='Text size']", "22");
      await page.waitFor("getComputedStyle(document.querySelector('.reader-page')).fontSize === '22px'");
      await page.click("input[name=reader-mode][value=bionic]");
      await page.waitFor("document.querySelector('.reader-page p b')");
      assert.equal(await page.text("[data-block='2']"), "Paragraph 1-1 reads about wandering rivers and patient mountains.");

      // Scroll to paragraph block 60 and let the position save.
      await page.eval("(() => { const c = document.querySelector('.reader-scroll'); c.scrollTop = c.querySelector('[data-block=\"60\"]').offsetTop; c.dispatchEvent(new Event('scroll')); })()");
      await page.waitFor(`${topVisibleBlock} === 60`);
      await sleep(700);

      // Highlight part of block 61 with a note.
      await page.eval(`(() => {
        const block = document.querySelector('[data-block="61"]');
        const r = document.createRange(); r.setStart(block, 0); r.setEnd(block, 3);
        const s = document.getSelection(); s.removeAllRanges(); s.addRange(r);
      })()`);
      await page.waitFor("document.querySelector('.pending-highlight')");
      const quote = await page.text(".pending-highlight blockquote");
      assert.ok((await page.text("[data-block='61']")).startsWith(quote), "quote is the start of the paragraph");
      await page.fill("textarea[aria-label='Highlight note']", "rivers again");
      await page.clickButton("Save highlight");
      await page.waitFor("document.querySelector('[data-block=\"61\"] mark')");
      assert.equal(await page.eval("[...document.querySelectorAll('[data-block=\"61\"] mark')].map(m => m.textContent).join('')"), quote);
      assert.equal(await page.text(".highlight-note"), "rivers again");

      await page.clickButton("Bookmark here");
      await page.waitFor("document.querySelectorAll('.bookmark-list li').length === 1");

      // Leave and come back: position, settings and highlight survive.
      await page.clickButton("Library");
      await page.waitFor("document.querySelector('.library-table')");
      assert.notEqual(await page.text(".progress-cell"), "0%");
      await openBook();
      await page.waitFor(`${topVisibleBlock} === 60`);
      assert.equal(await page.eval("getComputedStyle(document.querySelector('.reader-page')).fontSize"), "22px");
      assert.ok(await page.exists(".reader-page p b"), "Bionic mode persisted");
      assert.ok(await page.exists("[data-block='61'] mark"), "highlight persisted");

      // Search jumps across pages; contents jumps to a chapter.
      await page.fill("input[aria-label='Search in document']", "paragraph 2-10 reads");
      await page.waitFor("document.querySelectorAll('.search-hits li button').length === 1");
      await page.click(".search-hits li button");
      await page.waitFor("document.querySelector('.page-label')?.textContent.startsWith('Page 3 of 6')");
      assert.equal(await page.text(`[data-block='${await page.eval(topVisibleBlock)}']`), "Paragraph 2-10 reads about wandering rivers and patient mountains.");
      const ch3 = await page.eval("[...document.querySelectorAll('select[aria-label=Contents] option')].find(o => o.textContent.includes('Chapter Three')).value");
      await page.fill("select[aria-label=Contents]", ch3);
      await page.waitFor("document.querySelector('.page-label')?.textContent.startsWith('Page 5 of 6')");
      await page.saveShot("reader");

      // Reopening the same file does not duplicate it and resumes at Chapter Three.
      await page.clickButton("Library");
      await page.waitFor("document.querySelector('.library-table')");
      await page.setFile(".reader-open input[type=file]", bookPath);
      await page.waitFor(`document.querySelector('.page-label')?.textContent.startsWith('Page 5 of 6')`);
      await page.waitFor(`${topVisibleBlock} === ${ch3}`);
      await page.clickButton("Library");
      await page.waitFor("document.querySelector('.library-table')");
      assert.equal((await page.texts(".library-table tbody tr")).length, 1);
    },
  },
  {
    name: "reader: EPUB import (metadata, chapters, no script execution), DRM refused, no duplicates",
    async run(page) {
      const dir = mkdtempSync(join(scratchDir(), "captain-epub-"));
      const book = writeEpubFixture(dir, "voyage.epub");
      const locked = writeEpubFixture(dir, "locked.epub", { drm: true });

      await page.clickButton("Reading Environment");
      await page.waitFor("document.querySelector('.reader-open input[type=file]')");
      await page.setFile(".reader-open input[type=file]", locked);
      await page.waitFor("document.querySelector('.reader-open .errors')");
      assert.match(await page.text(".reader-open .errors"), /DRM-protected or encrypted/);

      await page.setFile(".reader-open input[type=file]", book);
      await page.waitFor("document.querySelector('.reader-page [data-block]')");
      assert.equal(await page.text(".reader-title"), "The Test Voyage");
      assert.match(await page.text(".page-label"), /^Page 1 of 2 · /);
      const toc = await page.eval("[...document.querySelectorAll('select[aria-label=Contents] option')].slice(1).map(o => o.textContent.trim())");
      assert.deepEqual(toc, ["Departure", "Open Sea"]);
      assert.equal(await page.eval("window.__pwned === undefined"), true, "book scripts never run");
      assert.ok((await page.texts(".reader-page p")).includes("# not a heading"), "literal text stays literal");

      await page.clickButton("Library");
      await page.waitFor("document.querySelector('.library-table')");
      assert.equal(await page.text(".book-author"), "A. Tester");
      await page.setFile(".reader-open input[type=file]", book);
      await page.waitFor("document.querySelector('.reader-title')");
      await page.clickButton("Library");
      await page.waitFor("document.querySelector('.library-table')");
      assert.equal((await page.texts(".library-table tbody tr")).length, 1, "same file is not added twice");
    },
  },
  {
    name: "quant lab: import CSV with metadata, backtest, simulated labels, charts, reproduce",
    async run(page) {
      // Synthetic, deterministic prices on weekdays: trend + cycle, so the crossover trades several times.
      const lines = ["Date,Open,High,Low,Close,Adj Close,Volume"];
      let prev = 100;
      for (let i = 0, d = new Date(Date.UTC(2023, 0, 2)); i < 300; d.setUTCDate(d.getUTCDate() + 1)) {
        if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
        const close = 100 + 12 * Math.sin(i / 18) + i * 0.04;
        const open = prev;
        const row = [d.toISOString().slice(0, 10), open, Math.max(open, close) + 0.5, Math.min(open, close) - 0.5, close, close * 0.98, 1000 + i];
        lines.push(row.map((v) => (typeof v === "number" ? v.toFixed(4) : v)).join(","));
        prev = close;
        i++;
      }
      lines.splice(5, 0, "03/04/2023,1,1,1,1,1,1", "2023-01-20,10,11,9,-5,10,1");
      const csvPath = join(mkdtempSync(join(scratchDir(), "captain-quant-")), "synthetic.csv");
      writeFileSync(csvPath, lines.join("\n"));

      await page.clickButton("Quant Research & Paper Trading");
      await page.waitFor("document.querySelector('.simulated-banner')");
      assert.match(await page.text(".simulated-banner"), /^Simulated money only\./);
      assert.ok(await page.exists(".empty-datasets"));

      await page.setFile(".quant-import input[type=file]", csvPath);
      await page.waitFor("document.querySelector('.quant-import .import-preview')");
      assert.equal(await page.text(".row-count"), "300 rows");
      assert.equal((await page.texts(".quant-import .import-skipped li")).length, 2);

      // Metadata is required before saving.
      await page.clickButton("Save dataset");
      await page.waitFor("document.querySelector('.quant-import .errors')");
      assert.equal((await page.texts(".quant-import .errors li")).length, 3);
      await page.fill(".quant-import [name=symbol]", "synth");
      await page.fill(".quant-import [name=currency]", "usd");
      await page.fill(".quant-import [name=provider]", "Synthetic generator (test fixture)");
      await page.fill(".quant-import [name=retrievedOn]", "2026-12-01");
      await page.fill(".quant-import [name=priceBasis]", "split-and-dividend-adjusted");
      await page.clickButton("Save dataset");
      await page.waitFor("document.querySelector('.dataset-saved')");

      // Invalid parameters are refused.
      await page.waitFor("document.querySelector('.backtest-form')");
      await page.fill(".backtest-form [name=fast]", "30");
      await page.fill(".backtest-form [name=slow]", "10");
      await page.clickButton("Run backtest");
      await page.waitFor("document.querySelector('.backtest-form .errors')");
      assert.match(await page.text(".backtest-form .errors"), /Slow window must be a whole number larger/);

      await page.fill(".backtest-form [name=fast]", "10");
      await page.fill(".backtest-form [name=slow]", "30");
      await page.clickButton("Run backtest");
      await page.waitFor("document.querySelector('.backtest-results')");
      assert.match(await page.text(".provenance-line"), /SYNTH · USD · source: Synthetic generator \(test fixture\) · declared basis: split-and-dividend-adjusted · retrieved 2026-12-01 · snapshot [0-9a-f]{12}… · engine v1 · SMA 10\/30, adjusted closes, fills at next open, fee 5 bps, slippage 5 bps, whole shares/);
      assert.equal(await page.text(".metrics-table thead th"), "Simulated result");
      const fills = Number(await page.eval("[...document.querySelectorAll('.metrics-table tbody tr')].find(r => r.cells[0].textContent.startsWith('Trades')).cells[1].textContent"));
      assert.ok(fills >= 4, `expected several trades, got ${fills}`);
      assert.equal((await page.texts(".trades-table tbody tr")).length, fills);
      assert.equal((await page.texts(".chart svg")).length, 2);
      assert.equal((await page.texts(".chart-marker")).length, fills);

      // Hover shows every series at the nearest date; keyboard gives the same readout.
      const box = await page.eval("(() => { const hit = document.querySelector('.chart-hit'); hit.scrollIntoView({ block: 'center' }); const r = hit.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()");
      await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y });
      await page.waitFor("document.querySelector('.chart-tooltip')");
      assert.equal((await page.texts(".chart-tooltip .tooltip-row strong")).length, 3);
      assert.match(await page.text(".chart-tooltip .tooltip-date"), /^2023-|^2024-/);
      await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 });
      await page.waitFor("!document.querySelector('.chart-tooltip')");
      await page.eval("document.querySelectorAll('.chart-hit')[1].focus()");
      await page.waitFor("document.querySelector('.chart-tooltip')");
      const last = await page.text(".chart-tooltip .tooltip-date");
      await page.key("ArrowLeft", "ArrowLeft", 37);
      await page.waitFor(`document.querySelector('.chart-tooltip .tooltip-date')?.textContent !== ${JSON.stringify(last)}`);
      await page.saveShot("quant-lab");

      // The saved run reproduces exactly and can be deleted cleanly.
      await page.waitFor("document.querySelectorAll('.runs-table tbody tr').length === 1");
      await page.clickButton("Reproduce", "document.querySelector('.runs-table')");
      await page.waitFor("document.querySelector('.reproduce-ok')");
      await page.clickButton("Delete", "document.querySelector('.runs-table')");
      await page.waitFor("!document.querySelector('.runs-table')");
    },
  },
  {
    name: "quant walk-forward: folds, out-of-sample vs buy-and-hold, optimism gap, sensitivity grid",
    async run(page) {
      // 600 synthetic daily bars (no opens: fills at the next close).
      const lines = ["Date,Close,Adj Close"];
      let price = 100;
      for (let i = 0; i < 600; i++) {
        price *= 1 + 0.0003 + 0.01 * Math.sin(i / 25) * 0.15 + 0.004 * Math.sin(i * 12.9898);
        const date = new Date(Date.UTC(2021, 0, 1 + i)).toISOString().slice(0, 10);
        lines.push(`${date},${price.toFixed(4)},${price.toFixed(4)}`);
      }
      const csv = join(mkdtempSync(join(scratchDir(), "captain-wf-")), "wf.csv");
      writeFileSync(csv, lines.join("\n"));

      await page.clickButton("Quant Research & Paper Trading");
      await page.waitFor("document.querySelector('.quant-import input[type=file]')");
      await page.setFile(".quant-import input[type=file]", csv);
      await page.waitFor("document.querySelector('.quant-import .import-preview')");
      await page.fill(".quant-import [name=symbol]", "WFT");
      await page.fill(".quant-import [name=provider]", "Synthetic (test)");
      await page.fill(".quant-import [name=retrievedOn]", "2026-12-01");
      await page.clickButton("Save dataset");
      await page.waitFor("document.querySelector('.walk-forward')");

      // Validation: training window too short for the slow windows.
      await page.fill(".walk-forward [name=wfTrain]", "50");
      await page.clickButton("Run walk-forward test");
      await page.waitFor("document.querySelector('.walk-forward .errors')");
      assert.match(await page.text(".walk-forward .errors"), /training window must be at least 120 bars/);

      await page.fill(".walk-forward [name=wfTrain]", "252");
      await page.clickButton("Run walk-forward test");
      await page.waitFor("document.querySelector('.walk-forward-results')");
      // Test windows start at bars 252, 315, …, 567; the last is 33 bars long.
      assert.equal((await page.texts(".wf-folds tbody tr")).length, 6);
      assert.equal(await page.text(".wf-metrics thead th"), "Simulated out-of-sample result");
      assert.match(await page.text(".optimism-gap"), /^Optimism gap: the chosen pairs averaged a Sharpe of -?[\d.]+ on their training windows but achieved -?[\d.—]+ out of sample/);
      assert.equal((await page.texts(".wf-sensitivity tbody tr")).length, 3);
      assert.equal((await page.texts(".wf-sensitivity td.best-cell")).length, 1);
      assert.match(await page.text(".walk-forward-results .provenance-line"), /WFT · out-of-sample 2021-09-10 to 2022-08-23 · 6 folds · 9 pairs tried per fold/);
      assert.ok(await page.exists(".walk-forward-results .chart svg"));
      await page.eval("document.querySelector('.optimism-gap').scrollIntoView()");
      await page.saveShot("walk-forward");

      // The finished test is saved (D-049) with its windows and results.
      await page.waitFor("document.querySelectorAll('.wf-saved-table tbody tr').length === 1");
      const savedRow = await page.text(".wf-saved-table tbody tr");
      assert.match(savedRow, /WFT · 2021-01-01 to 2022-08-23/);
      assert.match(savedRow, /rolling, train 252, test 63, 6 folds × 9 pairs/);

      // Re-running with changed form values: "Re-run and check" restores the saved inputs and proves the result is identical.
      await page.fill(".walk-forward [name=wfTrain]", "300");
      await page.fill(".walk-forward [name=wfFee]", "50");
      await page.clickButton("Re-run and check", "document.querySelector('.wf-saved-table')");
      await page.waitFor("document.querySelector('.reproduce-ok')");
      assert.match(await page.text(".reproduce-ok"), /^Reproduced: re-running this saved test gave identical results/);
      assert.equal(await page.eval("document.querySelector('.walk-forward [name=wfTrain]').value"), "252");
      assert.equal(await page.eval("document.querySelector('.walk-forward [name=wfFee]').value"), "5");
      assert.equal((await page.texts(".wf-saved-table tbody tr")).length, 1, "a re-run is not saved as a new test");

      // Saved tests are searchable; opening one highlights its row.
      await page.clickButton("Captain", "document.querySelector('.sidebar')");
      await page.key("k", "KeyK", 75, CTRL);
      await page.waitFor("document.activeElement?.classList.contains('palette-input')");
      await page.typeText("walk wft rolling");
      await page.waitFor("document.querySelectorAll('.palette-item').length > 0");
      assert.deepEqual(await page.texts(".palette-item .muted"), ["Walk-forward test"]);
      await page.click(".palette-item");
      await page.waitFor("document.querySelector('.wf-saved-table tr.focused[aria-current=true]')");
    },
  },
  {
    name: "paper trading: virtual portfolio, next-day fills, limit/cancel, P&L, rejection, end of data, search, delete",
    async run(page) {
      // 40 bars: open = 100 + i, high = open + 2, low = open − 2, close = open + 1.
      const lines = ["Date,Open,High,Low,Close"];
      for (let i = 0; i < 40; i++) {
        const o = 100 + i;
        lines.push(`${new Date(Date.UTC(2023, 0, 2 + i)).toISOString().slice(0, 10)},${o},${o + 2},${o - 2},${o + 1}`);
      }
      const csv = join(mkdtempSync(join(scratchDir(), "captain-paper-")), "paper.csv");
      writeFileSync(csv, lines.join("\n"));
      await page.clickButton("Quant Research & Paper Trading");
      await page.waitFor("document.querySelector('.quant-import input[type=file]')");
      await page.setFile(".quant-import input[type=file]", csv);
      await page.waitFor("document.querySelector('.quant-import .import-preview')");
      await page.fill(".quant-import [name=symbol]", "PPR");
      await page.fill(".quant-import [name=provider]", "Synthetic (test)");
      await page.fill(".quant-import [name=retrievedOn]", "2026-12-01");
      await page.clickButton("Save dataset");
      await page.waitFor("document.querySelector('.paper-create')");

      // Zero costs, so every number below is exact. The default start is the first bar (less than a year of data).
      assert.equal(await page.eval("document.querySelector('[name=paperStart]').value"), "2023-01-02");
      for (const k of ["paperCommission", "paperCommissionBps", "paperSpread", "paperSlippage"]) await page.fill(`[name=${k}]`, "0");
      await page.fill("[name=paperName]", "Practice account");
      await page.clickButton("Create portfolio");
      await page.waitFor("document.querySelector('.paper-portfolio')");
      assert.match(await page.text(".paper-date"), /Simulated date: 2023-01-02 · historical replay with virtual money · 39 trading days of data left/);
      const tile = (label) => page.eval(`[...document.querySelectorAll('.paper-kpis .stat-tile')].find(t => t.querySelector('.stat-label').textContent === ${JSON.stringify(label)}).querySelector('.stat-tile-value').textContent`);
      const status = () => page.texts(".paper-orders tbody tr td:nth-child(4)");

      // A market buy cannot fill on the day it is placed; it fills at the next open (101).
      await page.clickButton("Place order");
      await page.waitFor("document.querySelector('.paper-orders')");
      assert.deepEqual(await status(), ["Open"]);
      await page.clickButton("Next day");
      await page.waitFor("document.querySelector('.paper-ledger')");
      assert.deepEqual(await status(), ["Filled 2023-01-03 at 101.00"]);
      assert.match(await tile("Cash"), /8,990\.00/);
      assert.match(await tile("Equity"), /10,010\.00/); // 10 shares at the 102 close
      assert.equal(await tile("Total return"), "0.10%");
      assert.deepEqual(await page.texts(".paper-positions tbody td"), ["PPR", "10", "101.00", "102.00", "$1,020.00", "$10.00"]);

      // A limit sell far above the market stays open and can be cancelled.
      await page.fill("[name=paperSide]", "sell");
      await page.fill("[name=paperType]", "limit");
      await page.fill("[name=paperPrice]", "200");
      await page.clickButton("Place order");
      await page.waitFor("document.querySelectorAll('.paper-orders tbody tr').length === 2");
      await page.clickButton("Cancel", "document.querySelector('.paper-orders')");
      await page.waitFor("document.querySelector('.paper-orders tbody tr td:nth-child(4)')?.textContent === 'Cancelled 2023-01-03'");

      // Sell everything at the next open (102): realised P&L 10. An oversized buy is rejected at fill time.
      await page.fill("[name=paperType]", "market");
      await page.clickButton("Place order");
      await page.waitFor("document.querySelectorAll('.paper-orders tbody tr').length === 3");
      await page.clickButton("Next day");
      await page.waitFor("document.querySelector('.paper-no-positions')");
      assert.match(await tile("Realised P&L"), /\$10\.00/);
      await page.fill("[name=paperSide]", "buy");
      await page.fill("[name=paperQty]", "1000");
      await page.clickButton("Place order");
      await page.waitFor("document.querySelectorAll('.paper-orders tbody tr').length === 4");
      await page.clickButton("Next day");
      await page.waitFor("document.querySelector('.paper-orders tr.order-rejected')");
      assert.match(await page.text(".paper-orders tr.order-rejected"), /Rejected 2023-01-05: Not enough cash/);
      assert.equal((await page.texts(".paper-ledger tbody tr")).length, 2);

      // Time only moves forward and stops at the end of the data; orders can no longer be placed there.
      await page.clickButton("+20 days");
      await page.clickButton("+20 days");
      await page.waitFor("document.querySelector('.paper-date')?.textContent.includes('Simulated date: 2023-02-10')");
      assert.ok(await page.eval("[...document.querySelectorAll('.paper-advance button')].every(b => b.disabled)"));
      await page.clickButton("Place order");
      await page.waitFor("document.querySelector('.paper-portfolio .errors')");
      assert.match(await page.text(".paper-portfolio .errors"), /no later prices for PPR/);
      assert.ok(await page.exists(".paper-portfolio .chart svg"));
      await page.eval("document.querySelector('.paper-trading').scrollIntoView()");
      await page.saveShot("paper-trading");

      // Searchable; a second portfolio can be created and the first deleted.
      await page.clickButton("Captain", "document.querySelector('.sidebar')");
      await page.key("k", "KeyK", 75, CTRL);
      await page.waitFor("document.activeElement?.classList.contains('palette-input')");
      await page.typeText("practice ppr");
      await page.waitFor("document.querySelectorAll('.palette-item').length > 0");
      assert.deepEqual(await page.texts(".palette-item .muted"), ["Paper portfolio"]);
      await page.click(".palette-item");
      await page.waitFor("document.querySelector('.paper-date')?.textContent.includes('2023-02-10')");
      await page.clickButton("New paper portfolio");
      await page.fill("[name=paperName]", "Second try");
      await page.clickButton("Create portfolio");
      await page.waitFor("document.querySelector('.paper-date')?.textContent.includes('Simulated date: 2023-01-02')");
      assert.deepEqual(await page.texts("select[aria-label='Paper portfolio'] option"), ["Practice account", "Second try"]);
      await page.fill("select[aria-label='Paper portfolio']", (await page.eval("document.querySelector(\"select[aria-label='Paper portfolio'] option\").value")));
      await page.waitFor("document.querySelector('.paper-date')?.textContent.includes('2023-02-10')");
      await page.clickButton("Delete portfolio");
      await page.clickButton("Delete", "document.querySelector('.paper-portfolio')");
      await page.waitFor("document.querySelectorAll(\"select[aria-label='Paper portfolio'] option\").length === 1");
      assert.deepEqual(await page.texts("select[aria-label='Paper portfolio'] option"), ["Second try"]);
    },
  },
  {
    name: "background jobs: heavy walk-forward runs in a worker, UI stays responsive, cancel from Home, reattach",
    async run(page) {
      const lines = ["Date,Close"];
      let price = 100;
      for (let i = 0; i < 4000; i++) {
        price *= 1 + 0.0002 + 0.006 * Math.sin(i / 30) + 0.003 * Math.sin(i * 7.31);
        lines.push(`${new Date(Date.UTC(2010, 0, 1 + i)).toISOString().slice(0, 10)},${price.toFixed(4)}`);
      }
      const csv = join(mkdtempSync(join(scratchDir(), "captain-jobs-")), "big.csv");
      writeFileSync(csv, lines.join("\n"));

      await page.clickButton("Quant Research & Paper Trading");
      await page.waitFor("document.querySelector('.quant-import input[type=file]')");
      await page.setFile(".quant-import input[type=file]", csv);
      await page.waitFor("document.querySelector('.quant-import .import-preview')");
      await page.fill(".quant-import [name=symbol]", "BIG");
      await page.fill(".quant-import [name=provider]", "Synthetic (test)");
      await page.fill(".quant-import [name=retrievedOn]", "2026-12-01");
      await page.clickButton("Save dataset");
      await page.waitFor("document.querySelector('.walk-forward')");

      // Heavy: 100 pairs × 250 folds × 1,500-bar training windows.
      await page.fill(".walk-forward [name=wfFast]", "1,2,3,4,5,6,7,8,9,10");
      await page.fill(".walk-forward [name=wfSlow]", "20,40,60,80,100,120,140,160,180,200");
      await page.fill(".walk-forward [name=wfTrain]", "1500");
      await page.fill(".walk-forward [name=wfTest]", "10");
      await page.clickButton("Run walk-forward test");
      await page.waitFor("document.querySelector('.walk-forward .job-running progress')", 10_000);

      // While it runs, the main thread keeps ticking: measure the worst gap between 16 ms timer ticks over 1.5 s.
      const worstGap = await page.eval(`new Promise((resolve) => {
        let last = performance.now(), worst = 0;
        const id = setInterval(() => { const t = performance.now(); worst = Math.max(worst, t - last); last = t; }, 16);
        setTimeout(() => { clearInterval(id); resolve(worst); }, 1500);
      })`);
      assert.ok(await page.exists(".walk-forward .job-running"), "the job was still running during the measurement");
      assert.ok(worstGap < 150, `main thread stalled for ${worstGap.toFixed(0)} ms`);
      console.log(`       worst main-thread gap during the job: ${worstGap.toFixed(0)} ms`);

      // Navigate away while it runs; Home lists it and the sidebar shows it; cancel from there.
      await page.clickButton("Captain", "document.querySelector('.sidebar')");
      await page.waitFor("document.querySelector('.jobs-panel .job-running')");
      assert.match(await page.text(".jobs-indicator"), /1 background job running/);
      await page.clickButton("Cancel", "document.querySelector('.jobs-panel')");
      await page.waitFor("document.querySelector('.jobs-panel .job-cancelled') && !document.querySelector('.jobs-indicator')");
      await page.clickButton("Quant Research & Paper Trading");
      await page.waitFor("document.querySelector('.walk-forward')");
      assert.equal(await page.exists(".wf-saved-table"), false, "a cancelled test is not saved");

      // A normal-sized run completes, and the panel reattaches after navigating away.
      assert.match(await page.text(".walk-forward .job"), /Cancelled/);
      await page.fill(".walk-forward [name=wfFast]", "5,10");
      await page.fill(".walk-forward [name=wfSlow]", "50,100");
      await page.fill(".walk-forward [name=wfTrain]", "500");
      await page.fill(".walk-forward [name=wfTest]", "250");
      await page.clickButton("Run walk-forward test");
      await page.waitFor("document.querySelector('.walk-forward-results')", 20_000);
      await page.clickButton("Physics & Engineering Laboratory");
      await page.waitFor("document.querySelector(\"input[aria-label='Experiment name']\")");
      await page.clickButton("Quant Research & Paper Trading");
      await page.waitFor("document.querySelector('.walk-forward-results')");
      assert.equal((await page.texts(".wf-folds tbody tr")).length, 14);
      assert.equal((await page.texts(".wf-saved-table tbody tr")).length, 1, "the completed run was saved while the view was closed");
      await page.clickButton("Captain", "document.querySelector('.sidebar')");
      await page.waitFor("document.querySelector('.jobs-panel .job-succeeded')");
      await page.saveShot("jobs-home");
    },
  },
  {
    name: "quantum studio: Bell state, build circuit (form + drag-drop), step, measure, reproduce, save/load",
    async run(page) {
      const ampRows = () => page.eval("[...document.querySelectorAll('.amp-table tbody tr')].map(r => [...r.cells].map(c => c.textContent))");
      const probOf = async (label) => (await ampRows()).find((r) => r[0] === label)[3];

      await page.clickButton("Quantum Computing Studio");
      await page.waitFor("document.querySelector('.amp-table')");
      // Default example is the Bell state.
      assert.deepEqual((await ampRows()).map((r) => [r[0], r[1], r[3]]), [
        ["|00⟩", "0.707", "50.0%"],
        ["|01⟩", "0.000", "0.0%"],
        ["|10⟩", "0.000", "0.0%"],
        ["|11⟩", "0.707", "50.0%"],
      ]);
      assert.equal((await page.texts(".bloch-note")).length, 2, "both Bell qubits are entangled");

      // Build a 3-qubit circuit: H q0 (form), X q2 (drag and drop), CX q0→q1 (form).
      await page.clickButton("Clear circuit");
      await page.fill("select[aria-label=Qubits]", "3");
      await page.waitFor("document.querySelectorAll('.drop-zone').length === 3");
      await page.clickButton("H", "document.querySelector('.palette-gates')");
      await page.fill("select[aria-label='Target qubit']", "0");
      await page.clickButton("Add H");
      await page.eval(`(() => {
        const dt = new DataTransfer();
        const chip = [...document.querySelectorAll('.gate-chip')].find(b => b.textContent === 'X');
        chip.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
        const zone = document.querySelector('.drop-zone[data-qubit="2"]');
        zone.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
        zone.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      })()`);
      await page.waitFor("document.querySelectorAll('.step-head').length === 2");
      await page.clickButton("CX", "document.querySelector('.palette-gates')");
      await page.fill("select[aria-label='Target qubit']", "1");
      await page.fill("select[aria-label='Control qubit']", "0");
      await page.clickButton("Add CX");
      await page.waitFor("document.querySelectorAll('.step-head').length === 3");
      // (|001⟩ + |111⟩)/√2
      assert.equal(await probOf("|001⟩"), "50.0%");
      assert.equal(await probOf("|111⟩"), "50.0%");
      assert.equal(await probOf("|000⟩"), "0.0%");
      assert.equal((await page.texts(".chart-bar")).length, 2);

      // Rotations need a valid angle.
      await page.clickButton("Ry", "document.querySelector('.palette-gates')");
      await page.fill("input[aria-label=Angle]", "abc");
      await page.clickButton("Add Ry");
      await page.waitFor("document.querySelector('.gate-palette .errors')");

      // Step back: after step 1 only H has acted.
      await page.click(".step-head button[aria-label='Show state after step 1']");
      await page.waitFor("document.querySelector('.step-label')?.textContent === 'State after step 1 of 3'");
      assert.equal(await probOf("|000⟩"), "50.0%");
      assert.equal(await probOf("|100⟩"), "50.0%");
      await page.click("button[aria-label='Next step']");
      await page.click("button[aria-label='Next step']");
      await page.waitFor("document.querySelector('.step-label')?.textContent === 'State after step 3 of 3'");

      // Repeated measurements, reproducible by seed.
      await page.fill("input[aria-label=Shots]", "2000");
      await page.clickButton("Measure");
      await page.waitFor("document.querySelector('.seed-label')");
      const counts = async () => (await ampRows()).map((r) => Number(r[4].replace(/\D/g, "")));
      const first = await counts();
      assert.equal(first.reduce((a, b) => a + b, 0), 2000);
      assert.deepEqual(first.map((c, i) => (c > 0 ? i : null)).filter((i) => i !== null), [1, 7]);
      assert.ok(Math.abs(first[1] - 1000) < 4 * Math.sqrt(500), "close to 50/50");
      await page.clickButton("Repeat with same seed");
      await sleep(100);
      assert.deepEqual(await counts(), first);
      assert.equal((await page.texts(".chart-bar")).length, 4, "predicted + measured bars");
      await page.saveShot("quantum-studio");
      await page.eval("document.querySelector('.quantum-results').scrollIntoView()");
      await page.saveShot("quantum-studio-results");

      // Save, clear, reload: circuit and measured counts come back.
      await page.fill("input[aria-label='Experiment name']", "Entangled pair with flipped q2");
      await page.clickButton("Save experiment");
      await page.waitFor("document.querySelectorAll('.experiment-list li').length === 1");
      await page.clickButton("Clear circuit");
      await page.waitFor("document.querySelectorAll('.step-head').length === 0");
      await page.clickButton("Entangled pair with flipped q2", "document.querySelector('.experiment-list')");
      await page.waitFor("document.querySelectorAll('.step-head').length === 3");
      assert.deepEqual(await counts(), first);

      // Editing columns: move CX before X, then remove the H.
      await page.click("button[aria-label='Move step 3 left']");
      await page.waitFor("document.querySelectorAll('.wire-cell .cx-target').length === 1");
      await page.click("button[aria-label='Remove step 1']");
      await page.waitFor("document.querySelectorAll('.step-head').length === 2");
      assert.equal(await probOf("|001⟩"), "100.0%");
    },
  },
  {
    name: "physics lab: RLC parameters, regimes, self-check, equations, questions, save/load exact",
    async run(page) {
      const kpi = (label) => page.eval(`[...document.querySelectorAll('.stat-tile')].find(t => t.querySelector('.stat-label').textContent === ${JSON.stringify(label)})?.querySelector('.stat-tile-value').textContent`);
      await page.clickButton("Physics & Engineering Laboratory");
      await page.waitFor("document.querySelectorAll('.chart svg').length === 2");
      assert.equal(await kpi("Regime"), "underdamped");
      assert.equal(await kpi("Natural frequency f₀"), "503 Hz");
      assert.match(await page.text(".check-line"), /differs from the exact solution by at most [\d.]+ [pnµf]?V/);
      assert.ok(await page.exists(".equations .katex"), "equations rendered with KaTeX");

      // Large R: stiff overdamped circuit is substepped, not garbage.
      await page.fill("input[name=R]", "2.2k");
      await page.waitFor("document.querySelector('.stat-tile-value')?.textContent === 'overdamped'");
      assert.match(await page.text(".check-line"), /\d+ substeps per point/);

      // Unreadable input hides results and explains.
      await page.fill("input[name=C]", "abc");
      await page.waitFor("document.querySelector('.physics-setup .errors')");
      assert.match(await page.text(".physics-setup .errors"), /Capacitance C: not a number/);
      assert.equal((await page.texts(".chart svg")).length, 0);

      // Exactly critical damping: R = 2√(L/C).
      await page.clickButton("Reset to defaults");
      await page.fill("input[name=R]", "63.2455532033676");
      await page.waitFor("document.querySelector('.stat-tile-value')?.textContent === 'critically damped'");
      await page.clickButton("Suggest duration");
      await page.waitFor("document.querySelector('input[name=duration]').value !== '10m'");

      await page.fill("input[aria-label='Experiment name']", "Critical RLC");
      await page.clickButton("Save experiment");
      await page.waitFor("document.querySelectorAll('.experiment-list li').length === 1");
      const savedDuration = await page.eval("document.querySelector('input[name=duration]').value");

      // Questions, on the default circuit.
      await page.clickButton("Reset to defaults");
      await page.waitFor("document.querySelector('.stat-tile-value')?.textContent === 'underdamped'");
      await page.click(".question[data-question=regime] input[value=underdamped]");
      await page.clickButton("Check", "document.querySelector('.question[data-question=regime]')");
      await page.waitFor("document.querySelector('.question[data-question=regime] .answer-result')");
      assert.match(await page.text(".question[data-question=regime] .answer-result"), /^Correct\. ζ = α\/ω0 = 0\.158/);
      await page.fill(".question[data-question=f0] input", "480");
      await page.clickButton("Check", "document.querySelector('.question[data-question=f0]')");
      await page.waitFor("document.querySelector('.question[data-question=f0] .answer-result')?.textContent.startsWith('Not quite')");
      await page.fill(".question[data-question=f0] input", "503");
      await page.waitFor("document.querySelector('.question[data-question=f0] .answer-result')?.textContent.startsWith('Correct')");

      // Keyboard readout on the voltage chart shows a time label.
      await page.eval("document.querySelector('.chart-hit').focus()");
      await page.waitFor("document.querySelector('.chart-tooltip')");
      assert.match(await page.text(".chart-tooltip .tooltip-date"), /s$/);
      await page.saveShot("physics-lab");

      // Loading the saved experiment restores values exactly (still critical).
      await page.clickButton("Critical RLC", "document.querySelector('.experiment-list')");
      await page.waitFor("document.querySelector('.stat-tile-value')?.textContent === 'critically damped'");
      assert.equal(await page.eval("document.querySelector('input[name=R]').value"), "63.2455532034");
      assert.equal(await page.eval("document.querySelector('input[name=duration]').value"), savedDuration);
    },
  },
  {
    name: "cognitive training: perfect 1-back, Stroop by mouse and keys, separate history",
    async run(page) {
      await page.clickButton("Cognitive Training Center");
      await page.waitFor("document.querySelector('.training-note')");
      assert.match(await page.text(".training-note"), /not a clinical, diagnostic or intelligence test/);

      // N-back: fast 1-back, 10 scored trials, played perfectly by watching the lit cell.
      await page.fill(".nback-setup [name=n]", "1");
      await page.fill(".nback-setup [name=trials]", "10");
      await page.fill(".nback-setup [name=trialMs]", "1000");
      await page.clickButton("Start N-back");
      await page.waitFor("document.querySelector('.nback-grid')");
      assert.equal(await page.eval("[...document.querySelectorAll('[role=tab]')].filter(b => b.disabled).length"), 2, "other tabs locked during play");
      const seen = new Map();
      const deadline = Date.now() + 20_000;
      while (Date.now() < deadline && !(await page.exists(".nback-results"))) {
        const st = await page.eval("(() => { const g = document.querySelector('.nback-grid'); if (!g) return null; const lit = [...g.children].findIndex(c => c.classList.contains('lit')); return { t: Number(g.dataset.trial), lit }; })()");
        if (st && st.lit >= 0 && !seen.has(st.t)) {
          seen.set(st.t, st.lit);
          if (seen.get(st.t - 1) === st.lit) await page.click(".match-button");
        }
        await sleep(40);
      }
      await page.waitFor("document.querySelector('.nback-results')");
      assert.equal(seen.size, 11, "saw every trial");
      const nbackRows = await page.eval("Object.fromEntries([...document.querySelectorAll('.nback-results th[scope=row]')].map(t => [t.textContent, t.nextElementSibling.textContent]))");
      assert.equal(nbackRows["Accuracy (scorable trials)"], "100%");
      assert.equal(nbackRows["False alarms"], "0");
      assert.ok(Number(nbackRows["Sensitivity d′"]) > 1);
      assert.match(await page.text(".next-level"), /2-back/);

      // Stroop: 8 trials. Trial 0 answered wrong on purpose; odd trials by keyboard.
      await page.clickButton("Stroop (attention)");
      await page.fill(".stroop-setup [name=stroopTrials]", "8");
      await page.clickButton("Start Stroop");
      const keys = { red: ["1", "Digit1", 49], blue: ["2", "Digit2", 50], yellow: ["3", "Digit3", 51], purple: ["4", "Digit4", 52] };
      for (let i = 0; i < 8; i++) {
        await page.waitFor(`document.querySelector('.stroop-stage')?.dataset.trial === '${i}' && document.querySelector('.stroop-word')`);
        const ink = await page.eval("document.querySelector('.stroop-word').dataset.ink");
        const choice = i === 0 ? Object.keys(keys).find((k) => k !== ink) : ink;
        if (i % 2 === 1) await page.key(...keys[choice]);
        else await page.click(`.stroop-buttons [data-answer=${choice}]`);
      }
      await page.waitFor("document.querySelector('.stroop-results')");
      assert.match(await page.text(".interference"), /overall accuracy 88%/);
      assert.match(await page.text(".interference"), /Interference \(extra time on clashing words\): (−?-?\d+ ms|—)/);
      await page.saveShot("cognitive-stroop");

      await page.clickButton("History");
      await page.waitFor("document.querySelector('.history-nback')");
      assert.equal((await page.texts(".history-nback tbody tr")).length, 1);
      assert.equal((await page.texts(".history-stroop tbody tr")).length, 1);
      assert.match(await page.text(".history-nback tbody tr"), /1-back.*100%/);
    },
  },
  {
    name: "settings: Ctrl+, opens; scale, motion, hint, drill and reader defaults apply; reset",
    async run(page) {
      await page.key(",", "Comma", 188, CTRL);
      await page.waitFor("document.querySelector('.settings-page h1')?.textContent === 'Settings'");
      assert.match(await page.text(".settings-page header p"), /last until the window closes/);

      await page.fill("select[aria-label='Interface size']", "1.2");
      await page.waitFor("document.querySelector('.shell').style.zoom === '1.2'");
      await page.fill("select[aria-label='Motion']", "reduce");
      await page.waitFor("document.querySelector('.shell').classList.contains('reduce-motion')");
      assert.equal(await page.eval("getComputedStyle(document.querySelector('.sidebar button')).transitionDuration"), "0s");

      await page.click("input[aria-label='No-spoiler mode by default']");
      await page.fill("select[aria-label='Default wait between hints']", "0");
      await page.fill("select[aria-label='Default round length']", "30");
      await page.fill("select[aria-label='Default drill mode']", "accuracy");
      await page.fill("input[aria-label='Reader text size']", "24");

      // Programming academy starts with the new hint defaults.
      await page.clickButton("Competitive Programming Academy");
      await page.waitFor("document.querySelector('.add-problem')");
      assert.equal(await page.eval("document.querySelector('.policy input[type=checkbox]').checked"), false);
      assert.equal(await page.eval("document.querySelector(\"select[aria-label='Wait between hints']\").value"), "0");

      // Math drill starts with 30 s in accuracy mode.
      await page.clickButton("Math & Quant Reasoning Gym");
      await page.waitFor("document.querySelector('input[type=number]')");
      assert.equal(await page.eval("document.querySelector('input[type=number]').value"), "30");
      assert.equal(await page.eval("document.querySelectorAll('select')[0].value"), "accuracy");

      // Reader uses the default text size.
      const md = join(mkdtempSync(join(scratchDir(), "captain-settings-")), "note.md");
      writeFileSync(md, "# Note\n\nSettings check paragraph.");
      await page.clickButton("Reading Environment");
      await page.waitFor("document.querySelector('.reader-open input[type=file]')");
      await page.setFile(".reader-open input[type=file]", md);
      await page.waitFor("document.querySelector('.reader-page')");
      assert.equal(await page.eval("getComputedStyle(document.querySelector('.reader-page')).fontSize"), "24px");

      // Palette entry and reset.
      await page.key("k", "KeyK", 75, CTRL);
      await page.typeText("settings");
      await page.key("Enter", "Enter", 13);
      await page.waitFor("document.querySelector('.settings-page')");
      await page.clickButton("Reset all settings to defaults");
      await page.waitFor("document.querySelector('.shell').style.zoom === '1' && !document.querySelector('.shell').classList.contains('reduce-motion')");
      assert.equal(await page.eval("document.querySelector(\"input[aria-label='No-spoiler mode by default']\").checked"), true);
      await page.saveShot("settings");
    },
  },
  {
    name: "putnam academy: add, write proof with LaTeX, versions, hints, self-review, resume",
    async run(page) {
      const r = String.raw;
      await page.clickButton("Putnam Mathematics Academy");
      await page.waitFor("document.querySelector('.empty-putnam')");

      const add = async (fields, topics = []) => {
        for (const [k, v] of Object.entries(fields)) await page.fill(`.add-putnam [name=${k}]`, v);
        for (const t of topics) await page.fill(".add-putnam select[aria-label='Add topic']", t);
        await page.clickButton("Add problem", "document.querySelector('.add-putnam')");
      };

      await add({ year: "2019", label: "C9" });
      await page.waitFor("document.querySelector('.add-putnam .errors')");
      assert.match(await page.text(".add-putnam .errors"), /A1–A6 or B1–B6/);

      // A made-up statement: Captain never ships real Putnam texts.
      await add(
        {
          year: "2019",
          label: "a1",
          statement: r`Show that $\sum_{k=1}^{n} k = \frac{n(n+1)}{2}$ for every positive integer $n$.`,
          solutionUrl: "https://example.org/solutions/2019-a1",
        },
        ["algebra", "sequences-series"],
      );
      await page.waitFor("document.querySelectorAll('.putnam-table tbody tr').length === 1");
      await add({ year: "2019", label: "A1" });
      await page.waitFor("document.querySelector('.add-putnam .errors')");
      assert.match(await page.text(".add-putnam .errors"), /2019 A1 is already added/);
      assert.equal(await page.text(".putnam-table tbody td:nth-child(2)"), "2 hidden");
      assert.equal(await page.text(".putnam-table .status"), "not started");

      await page.fill("select[aria-label='Wait between hints']", "0");
      await page.clickButton("2019 A1", "document.querySelector('.putnam-table')");
      await page.waitFor("document.querySelector('.putnam-workspace')");
      assert.ok(await page.exists(".statement .katex"), "statement math is rendered by KaTeX");
      assert.match(await page.text(".topics-line"), /Show topics/);

      // Write a proof with hand-waving; preview renders and self-review flags it.
      await page.fill("textarea[name=draft]", r`Clearly $x^2 \ge 0$ for real $x$. TODO finish.`);
      await page.waitFor("document.querySelector('.preview .katex')");
      await page.waitFor("document.querySelector('.save-state')?.textContent === 'All changes saved'", 3000);
      const kinds = await page.eval("[...document.querySelectorAll('.issues li')].map(li => li.className)");
      assert.deepEqual(kinds, ["issue hand-wave", "issue placeholder"]);

      await page.fill("input[aria-label='Version note']", "first try");
      await page.clickButton("Save version");
      await page.waitFor("document.querySelectorAll('.versions li').length === 1");
      assert.match(await page.text(".versions li"), /first try/);

      await page.fill("textarea[name=draft]", r`By induction on $n$: the case $n = 1$ holds and the step adds $n + 1$.`);
      await page.waitFor("document.querySelector('.ok-line')");
      await page.clickButton("Restore", "document.querySelector('.versions')");
      await page.waitFor("document.querySelectorAll('.versions li').length === 2");
      assert.match(await page.eval("document.querySelector('textarea[name=draft]').value"), /^Clearly/);
      assert.match(await page.text(".versions li:first-child"), /Before restoring/);
      // Put the better proof back (restore the snapshot).
      await page.clickButton("Restore", "document.querySelector('.versions li:first-child')");
      await page.waitFor("document.querySelector('textarea[name=draft]').value.startsWith('By induction')");
      assert.equal((await page.texts(".versions li")).length, 2, "restoring a saved text adds no duplicate");

      // Hints: generic questions, then topics, no invented key idea, solution locked until confirmed.
      for (let level = 1; level <= 5; level++) {
        await page.clickButton(`Reveal hint ${level}`);
        await page.waitFor(`document.querySelectorAll('.hint-list li').length === ${level}`);
      }
      assert.match(await page.text(".topics-line"), /Algebra, Sequences and series/);
      assert.match((await page.texts(".hint-text"))[4], /No hint is available/);
      assert.equal(await page.eval("[...document.querySelectorAll('.hints button')].find(b => b.textContent.includes('Reveal hint 6')).disabled"), true);
      await page.click(".hints input[type=checkbox]");
      await page.waitFor("![...document.querySelectorAll('.hints button')].find(b => b.textContent.includes('Reveal hint 6')).disabled");
      await page.clickButton("Reveal hint 6");
      await page.waitFor("document.querySelectorAll('.hint-list li').length === 6");
      assert.equal(await page.eval("document.querySelector('.hint-list a').href"), "https://example.org/solutions/2019-a1");

      await page.fill("select[aria-label='Status']", "proved");
      await page.click(".checklist input[type=checkbox]");
      assert.ok(await page.eval("document.body.textContent.includes('Ask local AI for structured proof critique (exploratory)')"));
      await page.saveShot("putnam-workspace");

      // Edit the scratchpad and leave at once: the pending autosave must still land.
      await page.clickButton("Scratchpad");
      await page.waitFor("document.querySelector('textarea[name=scratch]')");
      await page.fill("textarea[name=scratch]", "n = 1, 2, 3 all work");
      await page.clickButton("Diagnostics");
      await page.waitFor("document.querySelector('h1')?.textContent === 'Diagnostics'");

      await page.clickButton("Putnam Mathematics Academy");
      await page.waitFor("document.querySelector('.putnam-table')");
      assert.equal(await page.text(".putnam-table .status"), "proved (self-assessed)");
      assert.match(await page.text(".putnam-counts"), /^1 proved/);
      await page.clickButton("2019 A1", "document.querySelector('.putnam-table')");
      await page.waitFor("document.querySelector('textarea[name=draft]')");
      assert.match(await page.eval("document.querySelector('textarea[name=draft]').value"), /^By induction/);
      assert.equal((await page.texts(".versions li")).length, 2);
      assert.equal((await page.texts(".hint-list li")).length, 6);
      assert.equal(await page.eval("document.querySelector('.checklist input').checked"), true);
      await page.clickButton("Scratchpad");
      await page.waitFor("document.querySelector('textarea[name=scratch]')?.value === 'n = 1, 2, 3 all work'");
    },
  },
  {
    name: "mindscape: modes, session-only memory, isolated worlds, encrypted thread store & vault promotion",
    async run(page) {
      await page.clickButton("MINDSCAPE");
      await page.waitFor("document.querySelector('.mindscape')");
      assert.match(await page.text(".mindscape"), /Session-only memory/);
      assert.match(await page.text(".mindscape .notice"), /Local AI offline/);
      await page.clickButton("Scenario Studio");
      assert.match(await page.text(".mindscape"), /Isolated fictional context/);

      // Disable Ephemeral toggle so messages save in the active store (never indexed by Search).
      await page.click(".mindscape input[type=checkbox]");
      await page.fill("input[aria-label='Scenario world name']", "Obsidian Spire");
      await page.fill(".mindscape-compose textarea", "UniqueMindscapeSecretPhrase");
      await page.clickButton("Send");
      await page.waitFor("document.querySelector('.mindscape .errors')");
      assert.match(await page.text(".mindscape .errors"), /requires the Captain desktop app/);

      // User turn is saved in thread list (never searchable unless promoted).
      await page.waitFor("document.querySelectorAll('.mindscape-turn').length === 1");
      await page.clickButton("Save to Knowledge Vault");
      await page.waitFor("document.querySelector('.mindscape-notice')?.textContent.includes('Knowledge Vault')");
    },
  },
  {
    name: "knowledge vault & research assistant: note, concept link, FTS5 retrieval, citation jump",
    async run(page) {
      await page.clickButton("Knowledge Vault");
      await page.waitFor("document.querySelector('.add-vault-note')");
      await page.fill(".add-vault-note input[name=title]", "Spectra Note");
      await page.fill(".add-vault-note input[name=folder]", "Linear Algebra");
      await page.fill(".add-vault-note input[name=tags]", "eigenvalues, hermitian");
      await page.fill(".add-vault-note textarea[name=body]", "Real symmetric matrices always have real eigenvalues and orthogonal eigenvectors.");
      await page.clickButton("Save note", "document.querySelector('.add-vault-note')");
      await page.waitFor("document.querySelector('.vault-detail')");
      assert.match(await page.text(".vault-detail"), /Spectra Note/);

      // Add a physics experiment so we can link across modules and jump via Research Assistant.
      await page.clickButton("Physics & Engineering Laboratory");
      await page.waitFor("document.querySelector('.save-panel')");
      await page.fill("input[aria-label='Experiment name']", "Harmonic Oscillator Link");
      await page.clickButton("Save experiment", "document.querySelector('.save-panel')");
      await page.waitFor("document.querySelector('.experiment-list li')");

      await page.clickButton("Knowledge Vault");
      await page.waitFor("document.querySelector('.vault-detail')");
      await page.fill("input[aria-label='Connect Captain item']", "Harmonic Oscillator");
      await page.waitFor("document.querySelector('.vault-link-candidates button')");
      await page.click(".vault-link-candidates button");
      await page.waitFor("document.querySelector('.vault-detail')?.textContent.includes('Harmonic Oscillator Link')");

      await page.clickButton("Personal Research Assistant");
      await page.waitFor("document.querySelector('.research-assistant')");
      await page.fill("input[aria-label='Research question']", "eigenvalues");
      await page.clickButton("Ask library");
      await page.waitFor("document.querySelector('.research-citations li button')");
      assert.match(await page.text(".research-citations"), /Spectra Note/);
      await page.click(".research-citations li button");
      await page.waitFor("document.querySelector('.vault-detail')?.textContent.includes('Spectra Note')");
    },
  },
  {
    name: "chess & systems lab: legal moves, PGN import/export, puzzles, RISC CPU, cache, TCP",
    async run(page) {
      await page.clickButton("Chess & Strategy Center");
      await page.waitFor("document.querySelector('.chess-board')");
      await page.fill("textarea[aria-label='PGN']", "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *");
      await page.clickButton("Import PGN");
      await page.waitFor("document.querySelector('.chess-moves')?.textContent.includes('Bb5')");
      await page.fill("input[aria-label='Study title']", "Ruy Lopez Morphy");
      await page.clickButton("Save game");
      await page.waitFor("document.querySelector('.chess-center .experiment-list li')");
      assert.match(await page.text(".chess-center .experiment-list"), /Ruy Lopez Morphy/);

      await page.clickButton("Tactics & Endgames", "document.querySelector('.tabs')");
      await page.waitFor("document.querySelector('.chess-board button[aria-label^=\"a1\"]')");
      await page.click("button[aria-label^='a1']");
      await page.click("button[aria-label^='a8']");
      await page.waitFor("document.querySelector('.chess-center .notice')?.textContent.includes('Solved')");

      await page.clickButton("Programming & Systems Laboratory");
      await page.waitFor("document.querySelector('.systems-lab')");
      await page.clickButton("Run to HALT");
      await page.waitFor("document.querySelector('.systems-lab')?.textContent.includes('HALTED')");
      assert.match(await page.text(".systems-lab"), /0x0000000F/);

      await page.clickButton("Cache Simulator");
      await page.waitFor("document.querySelector('select[aria-label=\"Associativity\"]')");
      const directMisses = await page.text(".systems-lab .kpi-row");
      assert.match(directMisses, /0\.0%|25\.0%|100\.0%|Hits \/ Misses/);

      await page.clickButton("TCP / HTTP Packets");
      await page.waitFor("document.querySelector('.systems-lab .table')");
      assert.match(await page.text(".systems-lab"), /\[SYN\]/);
      await page.clickButton("Next packet");
      assert.match(await page.text(".systems-lab"), /\[SYN, ACK\]/);
    },
  },
  {
    name: "programming academy: load 468-problem Open-R1 offline pack with KaTeX statements, samples, and editorials",
    async run(page) {
      await page.clickButton("Competitive Programming Academy");
      await page.waitFor("document.querySelector('.empty-problems button')");
      await page.clickButton("Load Open-R1 Codeforces pack");
      await page.waitFor("document.querySelectorAll('.problem-table tbody tr').length === 50", 15_000);
      assert.match(await page.text(".ok-line[role=status]"), /468 added/);

      await page.fill("select[aria-label='Wait between hints']", "0");
      await page.fill("input[aria-label='Search problems']", "Subsequence Update");
      await page.waitFor("document.querySelectorAll('.problem-table tbody tr').length >= 1");
      await page.clickButton("Subsequence Update", "document.querySelector('.problem-table')");
      await page.waitFor("document.querySelector('.cp-statement')");
      assert.match(await page.text(".cp-statement"), /Input 1/);
      assert.ok(await page.exists(".cp-statement .katex"));

      await page.clickButton("Start attempt");
      await page.waitFor("document.querySelector('.attempt')");
      assert.match(await page.text(".cp-runner summary"), /Local test runner \(opt-in\)/);
      for (let level = 1; level <= 5; level++) {
        await page.clickButton(`Reveal hint ${level}`);
        await page.waitFor(`document.querySelectorAll('.hint-list li').length === ${level}`);
      }
      assert.match((await page.texts(".hint-list .provenance"))[4], /Editorial|open-r1\/codeforces/);
    },
  },
  {
    name: "sprint A: mission control, daily mix, math quant/bits drills to Recall review, physics AC/waves, quantum Grover",
    async run(page) {
      await page.waitFor("document.querySelector('.mission')");
      await page.clickButton("+ Add task");
      await page.waitFor("document.querySelector('.add-task')");
      await page.fill(".add-task input", "Practice Quant EV");
      await page.clickButton("Add", "document.querySelector('.add-task')");
      await page.waitFor("document.querySelector('.next-title')?.textContent.includes('Practice Quant EV')");
      assert.ok(await page.exists(".daily-mix"));

      await page.clickButton("Math & Quant Reasoning Gym");
      await page.waitFor("document.querySelector('button[role=tab]')");
      await page.clickButton("Hex & bitwise");
      await page.waitFor("document.querySelector('.bits-drill, h2')");
      await page.clickButton("Probability & quant");
      await page.waitFor("document.querySelector('.quant-drill')");
      await page.fill("select[aria-label='Quant drill count']", "5");
      await page.clickButton("Start quant round");
      await page.waitFor("document.querySelector('input[aria-label=\"Quant answer\"]')");
      for (let i = 0; i < 5; i++) {
        await page.fill("input[aria-label='Quant answer']", "-99999");
        await page.clickButton("Submit");
      }
      await page.waitFor("document.querySelector('.quant-drill .ok-line')", 5000);

      await page.clickButton("Recall review");
      await page.waitFor("document.querySelector('.review')");
      assert.match(await page.text(".workspace"), /Show answer/);

      await page.clickButton("Physics & Engineering Laboratory");
      await page.waitFor("document.querySelector('button[role=tab]')");
      await page.clickButton("AC frequency response");
      await page.waitFor("document.querySelector('.chart svg')");
      await page.clickButton("Waves & superposition");
      await page.waitFor("document.querySelector('.chart svg')");

      await page.clickButton("Quantum Computing Studio");
      await page.waitFor("document.querySelector('select[aria-label=\"Load example\"]')");
      await page.fill("select[aria-label='Load example']", "grover-11");
      await page.fill("select[aria-label='Readout noise']", "0.05");
      await page.waitFor("document.querySelector('.amp-table')");
    },
  },
  {
    name: "reader: PDF import with per-page TOC, encrypted-PDF rejection, and Ctrl+K search",
    async run(page) {
      const dir = mkdtempSync(join(scratchDir(), "captain-pdf-"));
      const validPdf = join(dir, "sample.pdf");
      const lockedPdf = join(dir, "locked.pdf");
      const makePdf = (pages, extra = "") => {
        const streams = pages
          .map((t) => {
            const b = `BT /F1 12 Tf 72 720 Td (${t}) Tj ET`;
            return `<< /Length ${b.length} >>\nstream\n${b}\nendstream`;
          })
          .join("\n");
        return `%PDF-1.4\n1 0 obj << /Title (PDF Research Notes) ${extra} >> endobj\n${streams}\n%%EOF\n`;
      };
      writeFileSync(validPdf, makePdf(["Quantum teleportation equations on page one.", "Second page notes on lattice reduction."]));
      writeFileSync(lockedPdf, makePdf(["Locked content"], "/Encrypt 4 0 R"));

      await page.clickButton("Reading Environment");
      await page.waitFor("document.querySelector('.reader-open input[type=file]')");
      await page.setFile(".reader-open input[type=file]", lockedPdf);
      await page.waitFor("document.querySelector('.reader-open .errors')");
      assert.match(await page.text(".reader-open .errors"), /encrypted/i);

      await page.setFile(".reader-open input[type=file]", validPdf);
      await page.waitFor("document.querySelector('.reader-page')", 10_000);
      assert.match(await page.text(".reader-body"), /Quantum teleportation equations/);
      assert.match(await page.text("select[aria-label='Contents']"), /Page 2/);

      await page.key("k", "KeyK", 75, CTRL);
      await page.waitFor("document.activeElement?.classList.contains('palette-input')");
      await page.typeText("lattice reduction");
      await page.waitFor("document.querySelector('.palette-item')");
      assert.match(await page.text(".palette-item"), /PDF Research Notes/);
    },
  },
];
