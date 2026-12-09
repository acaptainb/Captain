// Start-up bundle budget (doc 07 §2–3: fast start, measured not guessed).
// Reads dist/index.html to find exactly what the browser loads at start-up
// (entry script, modulepreloads, stylesheets) and fails the build if it grows
// past the budget or if a module-only dependency leaks into start-up.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BUDGET = {
  startupJsBytes: 300 * 1024,
  startupCssBytes: 40 * 1024,
  anyChunkBytes: 400 * 1024,
};
/** Chunks that must only load with the modules that use them. */
const MUST_BE_LAZY = [/^MathText-/, /View-/];

const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const html = readFileSync(join(dist, "index.html"), "utf8");
const refs = [...html.matchAll(/(?:src|href)="\/?(assets\/[^"]+)"/g)].map((m) => m[1]);
const size = (rel) => statSync(join(dist, rel)).size;
const kb = (n) => `${(n / 1024).toFixed(1)} kB`;

const startupJs = refs.filter((r) => r.endsWith(".js"));
const startupCss = refs.filter((r) => r.endsWith(".css"));
const jsBytes = startupJs.reduce((n, r) => n + size(r), 0);
const cssBytes = startupCss.reduce((n, r) => n + size(r), 0);

const problems = [];
if (jsBytes > BUDGET.startupJsBytes) problems.push(`start-up JS ${kb(jsBytes)} exceeds ${kb(BUDGET.startupJsBytes)}`);
if (cssBytes > BUDGET.startupCssBytes) problems.push(`start-up CSS ${kb(cssBytes)} exceeds ${kb(BUDGET.startupCssBytes)}`);
for (const r of refs) {
  const name = r.replace(/^assets\//, "");
  if (MUST_BE_LAZY.some((re) => re.test(name))) problems.push(`${name} is loaded at start-up but should be lazy`);
}
for (const f of readdirSync(join(dist, "assets")).filter((f) => f.endsWith(".js"))) {
  const n = size(join("assets", f));
  if (n > BUDGET.anyChunkBytes) problems.push(`chunk ${f} is ${kb(n)} (limit ${kb(BUDGET.anyChunkBytes)})`);
}

console.log(`bundle budget: start-up JS ${kb(jsBytes)} / ${kb(BUDGET.startupJsBytes)}, start-up CSS ${kb(cssBytes)} / ${kb(BUDGET.startupCssBytes)}`);
if (problems.length) {
  for (const p of problems) console.error(`  ✗ ${p}`);
  process.exit(1);
}
console.log("  ✓ within budget");
