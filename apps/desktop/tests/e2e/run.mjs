// End-to-end UI checks. Usage: npm run e2e  (optionally: npm run e2e -- <name-filter>); npm run e2e:prod tests the production build.
// Starts its own Vite server on a non-default port, drives headless Edge, exits non-zero on failure.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, preview } from "vite";
import { findEdge, launchBrowser } from "./cdp.mjs";
import { scenarios } from "./scenarios.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const artifacts = join(root, "tests", "e2e", "artifacts");
// --prod: test the production build in dist/ (real code-split chunks) instead of the dev server.
const prod = process.argv.includes("--prod");
const filter = process.argv.slice(2).find((a) => !a.startsWith("--"));

const selected = scenarios.filter((s) => !filter || s.name.includes(filter));
if (selected.length === 0) {
  console.error(`No scenario matches "${filter}".`);
  process.exit(1);
}

if (!findEdge()) {
  console.error("SKIP: Microsoft Edge not found (set Captain_EDGE).");
  process.exit(2);
}

const PORT = 1499;
const server = prod
  ? await preview({ root, logLevel: "error", preview: { port: PORT, strictPort: true } })
  : await createServer({ root, logLevel: "error", server: { port: PORT, strictPort: true } });
if (!prod) await server.listen();
console.log(prod ? "Testing the production build (dist/)" : "Testing the dev server");
// One scratch folder per run for generated fixtures; removed at the end.
const scratch = mkdtempSync(join(tmpdir(), "captain-e2e-run-"));
process.env.CAPTAIN_E2E_SCRATCH = scratch;
const { page, close } = await launchBrowser();
let cleanedUp = false;
const cleanup = async () => {
  if (cleanedUp) return;
  cleanedUp = true;
  await close();
  await server.close();
  rmSync(scratch, { recursive: true, force: true });
};
process.once("SIGINT", () => void cleanup().then(() => process.exit(130)));
const base = `http://localhost:${PORT}/`;
/** Mid-scenario screenshot, only when CAPTAIN_E2E_SHOTS is set. */
page.saveShot = async (name) => {
  if (!process.env.CAPTAIN_E2E_SHOTS) return;
  mkdirSync(artifacts, { recursive: true });
  writeFileSync(join(artifacts, `${name}.png`), await page.screenshot());
};

let failed = 0;
try {
for (const s of selected) {
  const t0 = Date.now();
  page.consoleProblems.length = 0;
  try {
    await page.goto(base);
    await s.run(page);
    if (page.consoleProblems.length) throw new Error(`console errors/warnings: ${page.consoleProblems.join(" | ")}`);
    console.log(`  ok   ${s.name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    if (process.env.CAPTAIN_E2E_SHOTS) {
      mkdirSync(artifacts, { recursive: true });
      writeFileSync(join(artifacts, `${s.name.replace(/\W+/g, "-")}.ok.png`), await page.screenshot());
    }
  } catch (e) {
    failed++;
    console.log(`  FAIL ${s.name}: ${e.message}`);
    mkdirSync(artifacts, { recursive: true });
    const file = join(artifacts, `${s.name.replace(/\W+/g, "-")}.png`);
    writeFileSync(file, await page.screenshot());
    console.log(`       screenshot: ${file}`);
  }
}

} finally {
  await cleanup();
}
console.log(failed ? `\n${failed} scenario(s) failed` : "\nall scenarios passed");
process.exit(failed ? 1 : 0);
