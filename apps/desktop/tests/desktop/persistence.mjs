// Desktop acceptance test (doc 01 §8: "close the app, reopen it, and continue
// without losing data", doc 06 §9: vault create, unlock, recovery, lock, and
// encrypted persistence). Drives the real Tauri app through WebView2's DevTools
// port, creates a vault + data, kills the app (a crash, not a clean exit),
// verifies the on-disk database is encrypted, relaunches and unlocks, and checks
// everything survived.
//
// Usage: npm run test:desktop   (builds the debug app first)
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { attachPage, killTree, sleep } from "../e2e/cdp.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const defaultTargetDir = process.env.CARGO_TARGET_DIR ?? (existsSync("C:\\Users\\acapt\\dev\\captain-target") ? "C:\\Users\\acapt\\dev\\captain-target" : join(root, "src-tauri", "target"));
const exe = process.argv[2] ?? join(defaultTargetDir, "debug", "captain-desktop.exe");
if (!existsSync(exe)) {
  console.error(`Desktop app not found at ${exe}. Run: npx tauri build --debug --no-bundle`);
  process.exit(2);
}
const dataDir = mkdtempSync(join(tmpdir(), "captain-desktop-test-"));
const fixtureDir = mkdtempSync(join(tmpdir(), "captain-desktop-fixture-"));
const note = join(fixtureDir, "note.md");
writeFileSync(note, "# Encrypted Vault Note\n\nSecret phrase inside SQLCipher vault.");
// 4,000 synthetic bars: big enough that a 100-pair walk-forward is still running when the app is killed.
const prices = join(fixtureDir, "big.csv");
{
  const lines = ["Date,Open,High,Low,Close"];
  let price = 100;
  for (let i = 0; i < 4000; i++) {
    price *= 1 + 0.0002 + 0.006 * Math.sin(i / 30) + 0.003 * Math.sin(i * 7.31);
    const o = price;
    lines.push(`${new Date(Date.UTC(2010, 0, 1 + i)).toISOString().slice(0, 10)},${o.toFixed(4)},${(o + 1).toFixed(4)},${(o - 1).toFixed(4)},${price.toFixed(4)}`);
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
  await page.waitFor("document.querySelector('.vault-gate, .shell')", 20_000);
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

const VAULT_PW = "captain-desktop-passphrase-2026";
let recoveryKey = "";
let failed = false;
let page, crash;

try {
  console.log("Run 1: create encrypted vault and data, then crash the app");
  ({ page, crash } = await launch());

  await page.waitFor("document.querySelector('.vault-form input[name=password]')");
  await page.fill(".vault-form input[name=password]", VAULT_PW);
  await page.fill(".vault-form input[name=confirm]", VAULT_PW);
  await page.clickButton("Create vault");
  await page.waitFor("document.querySelector('.recovery-key')", 20_000);
  recoveryKey = await page.text(".recovery-key");
  assert.match(recoveryKey, /^[A-Z2-7]{4}(-[A-Z2-7]{4}){12}$/);
  await page.click(".vault-ack input[type=checkbox]");
  await page.clickButton("Open Captain");
  await page.waitFor("document.querySelector('.shell') && document.querySelector('.workspace h1')", 20_000);
  step("vault created, recovery key captured, workspace unlocked");

  await open(page, "Diagnostics", "th[scope=row]");
  await page.waitFor("!document.body.textContent.includes('Checking…')");
  const d = await kv(page);
  assert.match(d.Host, /desktop app/);
  assert.match(d.Database, /^SQLite 3\.\d+\.\d+, schema v2, WAL journal, encrypted$/);
  assert.match(d["Data persists after closing"], /^Yes, inside your encrypted SQLCipher vault$/);
  step(`diagnostics: ${d.Database}`);

  await open(page, "Settings", "select[aria-label='Interface size']");
  await page.fill("select[aria-label='Interface size']", "1.1");
  await page.waitFor("document.querySelector('.shell').style.zoom === '1.1'");
  step("settings: interface size 110%");

  await open(page, "Physics & Engineering Laboratory", "input[aria-label='Experiment name']");
  assert.match(await page.text(".storage-note.saved"), /encrypted SQLite database \(SQLCipher\)/);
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

  assert.match(await page.text(".storage-note.saved"), /encrypted SQLite database \(SQLCipher\)/);
  await page.setFile(".reader-open input[type=file]", note);
  await page.waitFor("document.querySelector('.reader-page')");
  step("reader: document opened and saved in encrypted vault");

  await open(page, "Putnam Mathematics Academy", ".add-putnam");
  await page.fill(".add-putnam [name=year]", "2020");
  await page.fill(".add-putnam [name=label]", "A1");
  await page.fill(".add-putnam [name=statement]", "Prove every even square is divisible by 4.");
  await page.clickButton("Add problem", "document.querySelector('.add-putnam')");
  await page.waitFor("document.querySelector('.putnam-table')");
  await page.clickButton("2020 A1", "document.querySelector('.putnam-table')");
  await page.waitFor("document.querySelector('textarea[name=draft]')");
  await page.fill("textarea[name=draft]", "Write n = 2k so n^2 = 4k^2.");
  await page.waitFor("document.querySelector('.save-state')?.textContent === 'All changes saved'", 5000);
  step("putnam: problem and proof saved in encrypted vault");

  await open(page, "Quant Research & Paper Trading", ".quant-import input[type=file]");
  await page.setFile(".quant-import input[type=file]", prices);
  await page.waitFor("document.querySelector('.quant-import .import-preview')");
  await page.fill(".quant-import [name=symbol]", "BIG");
  await page.fill(".quant-import [name=provider]", "Synthetic (test)");
  await page.fill(".quant-import [name=retrievedOn]", "2026-12-01");
  await page.clickButton("Save dataset");
  await page.waitFor("document.querySelector('.paper-create')");
  await page.fill("[name=paperName]", "Desktop paper");
  await page.clickButton("Create portfolio");
  await page.waitFor("document.querySelector('.paper-portfolio')");
  await page.clickButton("Place order");
  await page.waitFor("document.querySelector('.paper-orders tbody tr')");
  await page.clickButton("Next day");
  await page.waitFor("document.querySelector('.paper-ledger tbody tr')");
  step("quant: paper portfolio created and filled");

  await page.fill(".walk-forward [name=wfFast]", "1,2,3,4,5,6,7,8,9,10");
  await page.fill(".walk-forward [name=wfSlow]", "20,40,60,80,100,120,140,160,180,200");
  await page.fill(".walk-forward [name=wfTrain]", "1500");
  await page.fill(".walk-forward [name=wfTest]", "10");
  await page.clickButton("Run walk-forward test");
  // The progress bar only advances if the module worker really loaded under Tauri's protocol and CSP.
  await page.waitFor("(document.querySelector('.walk-forward .job-running progress')?.value ?? 0) > 0", 20_000);
  step("quant: dataset saved; heavy walk-forward running in a Web Worker");

  await open(page, "Knowledge Vault", ".add-vault-note");
  await page.fill(".add-vault-note input[name=title]", "Vault Persist Note");
  await page.fill(".add-vault-note input[name=folder]", "Systems");
  await page.fill(".add-vault-note textarea[name=body]", "LRU cache associativity reduces conflict misses.");
  await page.clickButton("Save note", "document.querySelector('.add-vault-note')");
  await page.waitFor("document.querySelector('.vault-detail')");
  step("knowledge vault: note saved in encrypted vault");

  await open(page, "Chess & Strategy Center", ".chess-board");
  await page.fill("textarea[aria-label='PGN']", "1. d4 d5 2. c4 *");
  await page.clickButton("Import PGN");
  await page.waitFor("document.querySelector('.chess-moves')?.textContent.includes('c4')");
  await page.fill("input[aria-label='Study title']", "Queens Gambit Study");
  await page.clickButton("Save game");
  await page.waitFor("document.querySelector('.chess-center .experiment-list li')");
  step("chess: study saved in encrypted vault");

  const rows = await page.eval("window.__TAURI_INTERNALS__.invoke('record_list', { collection: 'physics-experiments', descending: true, limit: null })");
  assert.equal(rows.length, 1, "the physics experiment is in SQLite");
  assert.ok(existsSync(join(dataDir, "vault.json")), "vault header created in CAPTAIN_DATA_DIR");
  assert.ok(existsSync(join(dataDir, "captain.sqlite3")), "database file created in CAPTAIN_DATA_DIR");
  await crash();
  step("app killed");

  const dbBytes = readFileSync(join(dataDir, "captain.sqlite3"));
  assert.equal(dbBytes.subarray(0, 15).toString("utf8") === "SQLite format 3", false, "database on disk must not be plaintext SQLite");
  assert.equal(dbBytes.includes("Encrypted Vault Note"), false, "reader text must not appear in plaintext on disk");
  assert.equal(dbBytes.includes("Persist RLC"), false, "experiment names must not appear in plaintext on disk");
  step("disk check: SQLite file is encrypted (no plaintext header or record content)");

  console.log("Run 2: relaunch on the same encrypted vault");
  ({ page, crash } = await launch());
  await page.waitFor("document.querySelector('.vault-form input[name=secret]')", 10_000);
  await page.fill(".vault-form input[name=secret]", "wrong-passphrase-123");
  await page.clickButton("Unlock");
  await page.waitFor("document.querySelector('.vault-form .errors')", 10_000);
  assert.match(await page.text(".vault-form .errors"), /password or recovery key is not correct/);
  await page.clickButton("Use recovery key");
  await page.fill(".vault-form input[name=secret]", recoveryKey);
  await page.clickButton("Unlock");
  await page.waitFor("document.querySelector('.shell')?.style.zoom === '1.1'", 15_000);
  step("wrong password rejected; recovery key unlocked vault and restored 110% zoom");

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

  await open(page, "Reading Environment", ".library-table");
  assert.ok((await page.text(".library-table")).includes("Encrypted Vault Note"), "reader book survived crash inside encrypted vault");
  step("reader: book persisted in encrypted vault");

  await open(page, "Putnam Mathematics Academy", ".putnam-table");
  assert.ok((await page.text(".putnam-table")).includes("2020 A1"), "putnam problem survived crash inside encrypted vault");
  await page.clickButton("2020 A1", "document.querySelector('.putnam-table')");
  await page.waitFor("document.querySelector('textarea[name=draft]')");
  assert.equal(await page.eval("document.querySelector('textarea[name=draft]').value"), "Write n = 2k so n^2 = 4k^2.");
  step("putnam: problem and proof persisted in encrypted vault");

  await open(page, "Quant Research & Paper Trading", ".walk-forward select");
  assert.ok((await page.text(".walk-forward select")).includes("BIG"), "quant dataset restored");
  await page.waitFor("document.querySelector('.paper-ledger tbody tr')");
  assert.ok((await page.text(".paper-trading")).includes("Desktop paper"), "paper portfolio restored");
  assert.equal((await page.texts(".paper-ledger tbody tr")).length, 1, "paper fill restored");
  await page.clickButton("Captain", "document.querySelector('.sidebar')");
  await page.waitFor("document.querySelector('.jobs-panel .job-interrupted')");
  assert.match(await page.text(".jobs-panel .job-interrupted"), /Walk-forward test · BIG[\s\S]*Captain closed while this job was running/);
  step("quant dataset + paper portfolio restored; killed job reported as interrupted");

  await open(page, "Knowledge Vault", ".add-vault-note");
  assert.ok((await page.text(".knowledge-vault")).includes("Vault Persist Note"), "vault note survived crash");
  await open(page, "Chess & Strategy Center", ".chess-board");
  assert.ok((await page.text(".chess-center .experiment-list")).includes("Queens Gambit Study"), "chess study survived crash");
  step("knowledge vault and chess study restored");

  // Full-text search: the encrypted FTS5 index survived the crash.
  const status = await page.eval("window.__TAURI_INTERNALS__.invoke('search_status')");
  for (const c of ["cp-problems", "quant-datasets", "quant-portfolios", "physics-experiments", "quantum-experiments", "reader-books", "putnam-problems", "vault-notes", "chess-games"]) {
    const st = status.find((x) => x.collection === c);
    assert.ok(st && st.records > 0 && st.indexed === st.records, `${c} fully indexed: ${JSON.stringify(st)}`);
  }
  const searchFor = async (q) => {
    await page.key("k", "KeyK", 75, 2);
    await page.waitFor("document.activeElement?.classList.contains('palette-input')");
    await page.typeText(q);
    await page.waitFor("document.querySelectorAll('.palette-item').length > 0");
  };
  await searchFor("persist");
  assert.deepEqual((await page.texts(".palette-item .palette-item-title")).sort(), ["Persist Bell", "Persist Problem", "Persist RLC", "Vault Persist Note"]);
  await page.key("Escape", "Escape", 27);
  await searchFor("queens gambit");
  assert.deepEqual(await page.texts(".palette-item .palette-item-title"), ["Queens Gambit Study"]);
  await page.key("Escape", "Escape", 27);
  await searchFor("encrypted vault note");
  assert.deepEqual(await page.texts(".palette-item .palette-item-title"), ["Encrypted Vault Note"]);
  await page.click(".palette-item");
  await page.waitFor("document.querySelector('.reader-page')");
  await searchFor("big dail");
  assert.deepEqual(await page.texts(".palette-item .palette-item-title"), ["BIG daily prices"]);
  assert.equal(await page.text(".palette-item mark"), "BIG");
  await page.click(".palette-item");
  await page.waitFor("document.querySelector('.backtest-form select')?.selectedOptions[0]?.textContent.startsWith('BIG')");
  step("search: encrypted FTS5 index intact across all collections including Reader and Paper Trading");

  // Walk-forward: killed test not saved; completed one saved and reproduced exactly.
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

  // Manual lock clears workspace and locks the vault; password unlocks again.
  await page.clickButton("Lock vault", "document.querySelector('.sidebar')");
  await page.waitFor("document.querySelector('.vault-form input[name=secret]')");
  await page.fill(".vault-form input[name=secret]", VAULT_PW);
  await page.clickButton("Unlock");
  await page.waitFor("document.querySelector('.shell')", 15_000);
  step("manual lock and password unlock verified");

  // Encrypted backup export & verification in real SQLCipher desktop vault (DB + encrypted objects).
  const backupSum = await page.eval(`(async () => {
    const sampleBytes = [37, 80, 68, 70, 45, 49, 46, 52];
    const hashBuf = await crypto.subtle.digest('SHA-256', new Uint8Array(sampleBytes));
    const oid = Array.from(new Uint8Array(hashBuf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    await window.__TAURI_INTERNALS__.invoke('object_put', { id: oid, bytes: sampleBytes });
    const raw = await window.__TAURI_INTERNALS__.invoke('vault_export_backup', { createdAt: '2026-12-10T00:00:00Z' });
    return await window.__TAURI_INTERNALS__.invoke('vault_verify_backup', { bytes: raw, secret: ${JSON.stringify(VAULT_PW)}, isRecovery: false });
  })()`);
  assert.ok(backupSum && backupSum.dbBytes > 0 && backupSum.objectCount >= 1, `backup verified: ${JSON.stringify(backupSum)}`);
  step(`encrypted backup verified (${backupSum.dbBytes} bytes DB, ${backupSum.objectCount} encrypted objects)`);

  const runtimes = await page.eval("window.__TAURI_INTERNALS__.invoke('cp_detect_runtimes')");
  assert.ok(Array.isArray(runtimes) && runtimes.some((r) => r.id === "python"), "CP runtime probe returned entries");
  const pyReady = runtimes.find((r) => r.id === "python" && r.available);
  if (pyReady) {
    const cpRes = await page.eval(`window.__TAURI_INTERNALS__.invoke('cp_run_tests', {
      language: 'python',
      code: 'a, b = map(int, input().split())\\nprint(a + b)',
      tests: [{ input: '3 4\\n', expected: '7' }],
      timeoutMs: 3000
    })`);
    assert.equal(cpRes.compileOk, true);
    assert.equal(cpRes.passedCount, 1);
    step(`cp runner verified (python ${cpRes.passedCount}/${cpRes.totalCount} in ${cpRes.verdicts[0]?.runtimeMs ?? 0} ms)`);
  }

  // MINDSCAPE encrypted SQLCipher thread persistence must stay excluded from Search.
  await page.eval(`(async () => {
    await window.__TAURI_INTERNALS__.invoke('record_put', {
      collection: 'mindscape-threads',
      id: 'ms-desktop-1',
      sortKey: '2026-12-10T01:00:00Z',
      data: JSON.stringify({
        id: 'ms-desktop-1',
        mode: 'scenario',
        title: 'Whispering Harbor',
        worldName: 'Whispering Harbor',
        worldBrief: 'Fictional test',
        turns: [{ id: 't1', role: 'user', content: 'UltraPrivateMindscapeToken991' }],
        createdAt: '2026-12-10T01:00:00Z',
        updatedAt: '2026-12-10T01:00:00Z'
      }),
      search: null
    });
  })()`);
  const leakHits = await page.eval("window.__TAURI_INTERNALS__.invoke('search', { query: 'UltraPrivateMindscapeToken991', limit: 10 })");
  assert.equal(leakHits.length, 0, "MINDSCAPE threads must never appear in FTS5 search");
  const msRows = await page.eval("window.__TAURI_INTERNALS__.invoke('record_list', { collection: 'mindscape-threads', descending: true, limit: null })");
  assert.equal(msRows.length, 1, "MINDSCAPE thread saved encrypted in SQLCipher");
  step("mindscape: encrypted SQLCipher thread persisted and excluded from FTS5 search");

  assert.deepEqual(page.consoleProblems, [], "no console errors or warnings");
  await crash();
  console.log("\ndesktop persistence: all checks passed");
} catch (e) {
  failed = true;
  console.error(`\nFAIL: ${e.message}`);
} finally {
  if (typeof crash === "function") {
    try {
      await crash();
    } catch {
      /* ignore if already closed */
    }
  }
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
