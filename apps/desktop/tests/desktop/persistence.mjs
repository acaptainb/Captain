// Desktop acceptance test (doc 01 §8: "close the app, reopen it, and continue
// without losing data"). Drives the real Tauri app through WebView2's DevTools
// port, creates data, kills the app (a crash, not a clean exit), relaunches on
// the same throwaway database and checks what came back, and what deliberately
// did not (D-039: Reader content stays in memory until the encrypted vault exists).
//
// Usage: npm run test:desktop   (builds the debug app first)
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { attachPage, killTree, sleep } from "../e2e/cdp.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const exe = process.argv[2] ?? join(root, "src-tauri", "target", "debug", "captain-desktop.exe");
if (!existsSync(exe)) {
  console.error(`Desktop app not found at ${exe}. Run: npx tauri build --debug --no-bundle`);
  process.exit(2);
}
const dataDir = mkdtempSync(join(tmpdir(), "captain-desktop-test-"));
const fixtureDir = mkdtempSync(join(tmpdir(), "captain-desktop-fixture-"));
const note = join(fixtureDir, "note.md");
writeFileSync(note, "# Private note\n\nThis must not be saved before the vault exists.");
// 4,000 synthetic bars: big enough that a 100-pair walk-forward is still running when the app is killed.
const prices = join(fixtureDir, "big.csv");
{
  const lines = ["Date,Close"];
  let price = 100;
  for (let i = 0; i < 4000; i++) {
    price *= 1 + 0.0002 + 0.006 * Math.sin(i / 30) + 0.003 * Math.sin(i * 7.31);
    lines.push(`${new Date(Date.UTC(2010, 0, 1 + i)).toISOString().slice(0, 10)},${price.toFixed(4)}`);
  }
  writeFileSync(prices, lines.join("\n"));
}

const freePort = () =>
  new Promise((resolve) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

async function launch() {
  const port = await freePort();
  const proc = spawn(exe, [], {
    stdio: "ignore",
    env: { ...process.env, CAPTAIN_DATA_DIR: dataDir, CAPTAIN_WEBVIEW_DEBUG_PORT: String(port) },
  });
  let target;
  for (let i = 0; i < 150 && !target; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      target = list.find((t) => t.type === "page" && /tauri/.test(t.url));
    } catch {
      /* not up yet */
    }
    if (!target) await sleep(200);
  }
  if (!target) {
    killTree(proc.pid);
    throw new Error("the desktop app did not expose its WebView2 DevTools endpoint");
  }
  const { page, ws } = await attachPage(target.webSocketDebuggerUrl, { emulate: false });
  await page.waitFor("document.querySelector('.shell') && document.querySelector('.workspace h1')", 20_000);
  const crash = async () => {
    ws.close();
    killTree(proc.pid);
    await sleep(1500);
  };
  return { page, crash };
}

const step = (msg) => console.log(`  · ${msg}`);
const open = async (page, title, readySelector) => {
  await page.clickButton(title, "document.querySelector('.sidebar')");
  await page.waitFor(`document.querySelector(${JSON.stringify(readySelector)})`, 10_000);
};
const kv = (page) => page.eval("Object.fromEntries([...document.querySelectorAll('th[scope=row]')].map(t => [t.textContent, t.nextElementSibling.textContent]))");

let failed = false;
try {
  console.log("Run 1: create data, then crash the app");
  let { page, crash } = await launch();

  await open(page, "Diagnostics", "th[scope=row]");
  await page.waitFor("!document.body.textContent.includes('Checking…')");
  const d = await kv(page);
  assert.match(d.Host, /desktop app/);
  assert.match(d.Database, /^SQLite 3\.\d+\.\d+, schema v2, WAL journal, not encrypted$/);
  assert.match(d["Data persists after closing"], /^Yes, except Reader and Putnam/);
  step(`diagnostics: ${d.Database}`);

  await open(page, "Settings", "select[aria-label='Interface size']");
  await page.fill("select[aria-label='Interface size']", "1.1");
  await page.waitFor("document.querySelector('.shell').style.zoom === '1.1'");
  step("settings: interface size 110%");

  // Wait for an element inside the (lazy) view, not the page frame around it.
  await open(page, "Physics & Engineering Laboratory", "input[aria-label='Experiment name']");
  assert.match(await page.text(".storage-note.saved"), /Saved on this computer/);
  await page.fill("input[aria-label='Experiment name']", "Persist RLC");
  await page.clickButton("Save experiment");
  await page.waitFor("document.querySelector('.experiment-list')?.textContent.includes('Persist RLC')");
  step("physics: experiment saved");

  await open(page, "Quantum Computing Studio", "input[aria-label='Experiment name']");
  await page.fill("input[aria-label='Experiment name']", "Persist Bell");
  await page.clickButton("Save experiment");
  await page.waitFor("document.querySelector('.experiment-list')?.textContent.includes('Persist Bell')");
  step("quantum: experiment saved");

  await open(page, "Competitive Programming Academy", ".add-problem");
  await page.fill(".add-problem [name=sourceId]", "1800A");
  await page.fill(".add-problem [name=title]", "Persist Problem");
  await page.clickButton("Add problem", "document.querySelector('.add-problem')");
  await page.waitFor("document.querySelector('.problem-table')");
  await page.clickButton("Persist Problem", "document.querySelector('.problem-table')");
  await page.clickButton("Start attempt");
  await page.waitFor("document.querySelector('.attempt textarea[name=notes]')");
  await page.fill(".attempt textarea[name=notes]", "remember me");
  await sleep(2500);
  await open(page, "Reading Environment", ".reader-open input[type=file]"); // leaving saves the attempt
  step("programming: problem added, attempt running with notes");

  assert.match(await page.text(".storage-note.not-saved"), /Kept in memory on purpose/);
  await page.setFile(".reader-open input[type=file]", note);
  await page.waitFor("document.querySelector('.reader-page')");
  step("reader: document opened (should not be saved)");

  await open(page, "Quant Research & Paper Trading", ".quant-import input[type=file]");
  await page.setFile(".quant-import input[type=file]", prices);
  await page.waitFor("document.querySelector('.quant-import .import-preview')");
  await page.fill(".quant-import [name=symbol]", "BIG");
  await page.fill(".quant-import [name=provider]", "Synthetic (test)");
  await page.fill(".quant-import [name=retrievedOn]", "2026-12-01");
  await page.clickButton("Save dataset");
  await page.waitFor("document.querySelector('.walk-forward')");
  await page.fill(".walk-forward [name=wfFast]", "1,2,3,4,5,6,7,8,9,10");
  await page.fill(".walk-forward [name=wfSlow]", "20,40,60,80,100,120,140,160,180,200");
  await page.fill(".walk-forward [name=wfTrain]", "1500");
  await page.fill(".walk-forward [name=wfTest]", "10");
  await page.clickButton("Run walk-forward test");
  // The progress bar only advances if the module worker really loaded under Tauri's protocol and CSP.
  await page.waitFor("(document.querySelector('.walk-forward .job-running progress')?.value ?? 0) > 0", 20_000);
  step("quant: dataset saved; heavy walk-forward running in a Web Worker");

  const rows = await page.eval("window.__TAURI_INTERNALS__.invoke('record_list', { collection: 'physics-experiments', descending: true, limit: null })");
  assert.equal(rows.length, 1, "the physics experiment is in SQLite");
  assert.ok(existsSync(join(dataDir, "captain.sqlite3")), "database file created in CAPTAIN_DATA_DIR");
  await crash();
  step("app killed");

  console.log("Run 2: relaunch on the same database");
  ({ page, crash } = await launch());
  await page.waitFor("document.querySelector('.shell').style.zoom === '1.1'", 10_000);
  step("settings restored (110%)");

  await open(page, "Physics & Engineering Laboratory", ".save-panel");
  await page.waitFor("document.querySelector('.experiment-list')?.textContent.includes('Persist RLC')");
  await open(page, "Quantum Computing Studio", ".save-panel");
  await page.waitFor("document.querySelector('.experiment-list')?.textContent.includes('Persist Bell')");
  step("physics and quantum experiments restored");

  await open(page, "Competitive Programming Academy", ".problem-table");
  assert.equal(await page.text(".problem-table tbody tr .status"), "in-progress");
  await page.clickButton("Persist Problem", "document.querySelector('.problem-table')");
  await page.waitFor("document.querySelector('.attempt')");
  assert.equal(await page.eval("document.querySelector('.attempt textarea[name=notes]').value"), "remember me");
  assert.ok(await page.eval("[...document.querySelectorAll('.attempt-bar button')].some(b => b.textContent === 'Resume')"), "restored attempt is paused");
  const [m, s] = (await page.text(".timer")).split(":").map(Number);
  assert.ok(m * 60 + s >= 2, `working time kept (${m}:${s})`);
  step(`programming attempt restored paused at ${m}:${String(s).padStart(2, "0")} with notes`);

  await open(page, "Reading Environment", ".reader-open");
  assert.ok(await page.exists(".empty-library"), "reader documents are not persisted before the vault exists");
  step("reader: nothing saved, as intended");

  await open(page, "Quant Research & Paper Trading", ".walk-forward");
  assert.ok((await page.text(".walk-forward select")).includes("BIG"), "quant dataset restored");
  await page.clickButton("Captain", "document.querySelector('.sidebar')");
  await page.waitFor("document.querySelector('.jobs-panel .job-interrupted')");
  assert.match(await page.text(".jobs-panel .job-interrupted"), /Walk-forward test · BIG[\s\S]*Captain closed while this job was running/);
  step("quant dataset restored; the killed job is reported as interrupted");

  // Full-text search: the FTS5 index was written with each record and survived the crash.
  const status = await page.eval("window.__TAURI_INTERNALS__.invoke('search_status')");
  for (const c of ["cp-problems", "quant-datasets", "physics-experiments", "quantum-experiments"]) {
    const s = status.find((x) => x.collection === c);
    assert.ok(s && s.records > 0 && s.indexed === s.records, `${c} fully indexed: ${JSON.stringify(s)}`);
  }
  const searchFor = async (q) => {
    await page.key("k", "KeyK", 75, 2);
    await page.waitFor("document.activeElement?.classList.contains('palette-input')");
    await page.typeText(q);
    await page.waitFor("document.querySelectorAll('.palette-item').length > 0");
  };
  await searchFor("persist");
  assert.deepEqual((await page.texts(".palette-item .palette-item-title")).sort(), ["Persist Bell", "Persist Problem", "Persist RLC"]);
  await page.key("Escape", "Escape", 27);
  await searchFor("big dail");
  assert.deepEqual(await page.texts(".palette-item .palette-item-title"), ["BIG daily prices"]);
  assert.equal(await page.text(".palette-item mark"), "BIG");
  await page.click(".palette-item");
  await page.waitFor("document.querySelector('.backtest-form select')?.selectedOptions[0]?.textContent.startsWith('BIG')");
  step("search: FTS5 index intact after the crash; a result opens its dataset");

  // The walk-forward test killed with the app left no saved result; a completed one is saved and indexed.
  await page.waitFor("document.querySelector('.walk-forward')");
  assert.equal(await page.exists(".wf-saved-table"), false, "an interrupted test is not saved");
  await page.fill(".walk-forward [name=wfFast]", "5,10");
  await page.fill(".walk-forward [name=wfSlow]", "50,100");
  await page.fill(".walk-forward [name=wfTrain]", "500");
  await page.fill(".walk-forward [name=wfTest]", "250");
  await page.clickButton("Run walk-forward test");
  await page.waitFor("document.querySelectorAll('.wf-saved-table tbody tr').length === 1", 30_000);
  const wf = await page.eval("window.__TAURI_INTERNALS__.invoke('record_list', { collection: 'quant-walkforward', descending: true, limit: null })");
  assert.equal(wf.length, 1, "the walk-forward test is in SQLite");
  assert.match(JSON.parse(wf[0]).resultHash, /^[0-9a-f]{64}$/);
  const wfIndex = (await page.eval("window.__TAURI_INTERNALS__.invoke('search_status')")).find((x) => x.collection === "quant-walkforward");
  assert.deepEqual([wfIndex?.records, wfIndex?.indexed], [1, 1], "and in the search index");
  await page.clickButton("Re-run and check", "document.querySelector('.wf-saved-table')");
  await page.waitFor("document.querySelector('.reproduce-ok')", 30_000);
  step("walk-forward: killed test not saved; a completed one saved to SQLite, indexed, and reproduced exactly");

  assert.deepEqual(page.consoleProblems, [], "no console errors or warnings");
  await crash();
  console.log("\ndesktop persistence: all checks passed");
} catch (e) {
  failed = true;
  console.error(`\nFAIL: ${e.message}`);
} finally {
  for (const d of [dataDir, fixtureDir]) {
    // The killed app can hold the database files for a moment; retry for up to ~10 s.
    for (let i = 0; i < 40 && existsSync(d); i++) {
      try {
        rmSync(d, { recursive: true, force: true });
      } catch {
        await sleep(250);
      }
    }
    if (existsSync(d)) console.error(`warning: could not remove ${d}`);
  }
}
process.exit(failed ? 1 : 0);
