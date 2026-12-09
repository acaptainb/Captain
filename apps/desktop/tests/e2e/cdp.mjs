// Minimal Chrome DevTools Protocol driver for headless Microsoft Edge.
// Edge is chosen because it shares the WebView2 engine the Tauri shell will use on Windows.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const EDGE_CANDIDATES = [
  process.env.Captain_EDGE,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
].filter(Boolean);

export function findEdge() {
  return EDGE_CANDIDATES.find((p) => existsSync(p)) ?? null;
}

/** Folder for generated fixtures: the runner's per-run scratch folder (deleted afterwards). */
export const scratchDir = () => process.env.CAPTAIN_E2E_SCRATCH ?? tmpdir();

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Kills a process and all its children (Edge spawns many). */
export function killTree(pid) {
  if (!pid) return;
  try {
    if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
    else process.kill(-pid, "SIGKILL");
  } catch {
    /* already gone */
  }
}

/**
 * Attaches to one page over its DevTools WebSocket and returns the page helpers.
 * Used for headless Edge (launchBrowser) and for the real desktop app's WebView2.
 */
export async function attachPage(wsUrl, { emulate = true } = {}) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  });

  let nextId = 0;
  const pending = new Map();
  const consoleProblems = [];
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    }
    if (m.method === "Runtime.exceptionThrown") consoleProblems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(m.params.type)) {
      consoleProblems.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
      ws.send(JSON.stringify({ id, method, params }));
    });
  await send("Runtime.enable");
  await send("Page.enable");
  if (emulate) {
    // --window-size is not reliably honoured by headless Edge; pin a typical desktop viewport.
    await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
  }
  // A page is not necessarily the focused window; without this, element.focus() fires no focus events.
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });

  const page = {
    consoleProblems,
    send,
    async goto(url) {
      await send("Page.navigate", { url });
      // Generous: a cold dev server pre-bundles dependencies on the first request.
      await page.waitFor("document.readyState === 'complete' && !!document.querySelector('.shell')", 30_000);
    },
    async eval(expression) {
      const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(`eval failed: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
      return r.result.value;
    },
    /** Polls until the expression is truthy. */
    async waitFor(expression, timeoutMs = 5000) {
      const end = Date.now() + timeoutMs;
      while (Date.now() < end) {
        if (await page.eval(`!!(${expression})`)) return;
        await sleep(50);
      }
      throw new Error(`Timed out waiting for: ${expression}`);
    },
    text: (selector) => page.eval(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? null`),
    texts: (selector) => page.eval(`[...document.querySelectorAll(${JSON.stringify(selector)})].map(e => e.textContent)`),
    exists: (selector) => page.eval(`!!document.querySelector(${JSON.stringify(selector)})`),
    /** Clicks the first button whose text includes `label`. */
    async clickButton(label, scope = "document") {
      const ok = await page.eval(
        `(() => { const b=[...${scope}.querySelectorAll('button')].find(b => b.textContent.includes(${JSON.stringify(label)})); if (!b) return false; b.click(); return true; })()`,
      );
      if (!ok) throw new Error(`No button containing "${label}"`);
    },
    async click(selector) {
      const ok = await page.eval(`(() => { const e=document.querySelector(${JSON.stringify(selector)}); if (!e) return false; e.click(); return true; })()`);
      if (!ok) throw new Error(`Nothing matches ${selector}`);
    },
    /** Sets a React-controlled input/textarea/select value. */
    async fill(selector, value) {
      const ok = await page.eval(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return false;
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
        el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
        return true;
      })()`);
      if (!ok) throw new Error(`Nothing matches ${selector}`);
    },
    /** Chooses a file in an <input type=file>, as a user picking it in the dialog would. */
    async setFile(selector, absolutePath) {
      const { root } = await send("DOM.getDocument", { depth: 0 });
      const { nodeId } = await send("DOM.querySelector", { nodeId: root.nodeId, selector });
      if (!nodeId) throw new Error(`Nothing matches ${selector}`);
      await send("DOM.setFileInputFiles", { nodeId, files: [absolutePath] });
    },
    /** Types as a user would (into the focused element). */
    typeText: (text) => send("Input.insertText", { text }),
    async key(key, code, keyCode, modifiers = 0) {
      for (const type of ["rawKeyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: keyCode, modifiers });
    },
    async screenshot() {
      return Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64");
    },
  };
  return { page, send, ws };
}

export async function launchBrowser() {
  const edge = findEdge();
  if (!edge) throw new Error("Microsoft Edge not found; set Captain_EDGE to msedge.exe");
  const profile = mkdtempSync(join(tmpdir(), "captain-e2e-profile-"));
  // Port 0: Edge picks a free port and writes it to DevToolsActivePort in the profile,
  // so a stale browser from an earlier run can never be attached to by mistake.
  const proc = spawn(edge, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "about:blank"], {
    stdio: "ignore",
  });
  const cleanupProfile = () => {
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      /* Edge may still hold files briefly */
    }
  };
  let port = null;
  for (let i = 0; i < 100 && !port; i++) {
    try {
      port = Number(readFileSync(join(profile, "DevToolsActivePort"), "utf8").split(/\r?\n/)[0]) || null;
    } catch {
      await sleep(100);
    }
  }
  let targets;
  for (let i = 0; port && i < 50 && !targets; i++) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    } catch {
      await sleep(100);
    }
  }
  if (!targets) {
    killTree(proc.pid);
    cleanupProfile();
    throw new Error("Edge did not expose a DevTools endpoint");
  }
  const { page, send, ws } = await attachPage(targets.find((t) => t.type === "page").webSocketDebuggerUrl);

  const close = async () => {
    // Ask the browser to exit, then make sure the whole process tree is gone, then remove the profile.
    try {
      await Promise.race([send("Browser.close"), sleep(1000)]);
    } catch {
      /* connection may already be closed */
    }
    ws.close();
    killTree(proc.pid);
    for (let i = 0; i < 10; i++) {
      cleanupProfile();
      if (!existsSync(profile)) break;
      await sleep(200);
    }
  };
  return { page, close };
}
