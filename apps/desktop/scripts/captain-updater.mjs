#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  watch,
  writeFileSync,
} from "node:fs";
import { connect } from "node:net";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const APP_ROOT = resolve(__dirname, "..");
export const TARGET_DIR = process.env.CARGO_TARGET_DIR || "C:\\Users\\acapt\\dev\\captain-target";
export const RELEASE_EXE = join(TARGET_DIR, "fast", "captain-desktop.exe");
export const SOURCE_ICO = join(APP_ROOT, "src-tauri", "icons", "icon.ico");
export const INSTALL_DIR = join(process.env.LOCALAPPDATA || join(process.env.USERPROFILE || "", "AppData", "Local"), "Captain");
export const EXE_PATH = join(INSTALL_DIR, "Captain.exe");
export const ICO_PATH = join(INSTALL_DIR, "Captain.ico");
export const STAMP_PATH = join(INSTALL_DIR, "build-stamp.txt");
export const PENDING_EXE = join(INSTALL_DIR, "Captain.pending.exe");
export const PENDING_STAMP = join(INSTALL_DIR, "pending-stamp.txt");
export const LOCK_PATH = join(INSTALL_DIR, "build.lock");
export const WATCHER_PID_PATH = join(INSTALL_DIR, "watcher.pid");
export const LOG_PATH = join(INSTALL_DIR, "updater.log");

const WATCH_DIRS = [
  join(APP_ROOT, "src"),
  join(APP_ROOT, "src-tauri", "src"),
  join(APP_ROOT, "src-tauri", "icons"),
];
const WATCH_FILES = [
  join(APP_ROOT, "index.html"),
  join(APP_ROOT, "package.json"),
  join(APP_ROOT, "tsconfig.json"),
  join(APP_ROOT, "vite.config.ts"),
  join(APP_ROOT, "src-tauri", "Cargo.toml"),
  join(APP_ROOT, "src-tauri", "tauri.conf.json"),
  join(APP_ROOT, "src-tauri", "build.rs"),
];

function ensureInstallDir() {
  mkdirSync(INSTALL_DIR, { recursive: true });
}

function log(msg) {
  ensureInstallDir();
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  try {
    appendFileSync(LOG_PATH, line, "utf8");
  } catch {
    /* ignore log write issues */
  }
}

function collectFiles(dir, out) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "target" || entry.name === "dist") continue;
      collectFiles(full, out);
    } else if (entry.isFile()) {
      if (/\.test\.(ts|tsx|js|jsx|mjs)$/i.test(entry.name)) continue;
      out.push(full);
    }
  }
}

/** Computes a deterministic SHA-256 hash of all app frontend, Rust, config, and icon sources. */
export function computeSourceHash() {
  const files = [];
  for (const d of WATCH_DIRS) collectFiles(d, files);
  for (const f of WATCH_FILES) {
    if (existsSync(f)) files.push(f);
  }
  files.sort();
  const h = createHash("sha256");
  for (const f of files) {
    const rel = relative(APP_ROOT, f).replace(/\\/g, "/");
    h.update(rel);
    h.update("\0");
    h.update(readFileSync(f));
    h.update("\0");
  }
  return h.digest("hex");
}

function readTrimmed(p) {
  try {
    return readFileSync(p, "utf8").trim();
  } catch {
    return null;
  }
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function isCaptainRunning() {
  if (process.platform !== "win32") return false;
  const r = spawnSync("tasklist", ["/FI", "IMAGENAME eq Captain.exe", "/FO", "CSV", "/NH"], {
    encoding: "utf8",
    windowsHide: true,
  });
  return (r.stdout || "").toLowerCase().includes('"captain.exe"');
}

export function applyPendingIfIdle() {
  if (!existsSync(PENDING_EXE) || !existsSync(PENDING_STAMP)) return false;
  if (isCaptainRunning()) return false;
  ensureInstallDir();
  try {
    if (existsSync(EXE_PATH)) unlinkSync(EXE_PATH);
    renameSync(PENDING_EXE, EXE_PATH);
    const stamp = readTrimmed(PENDING_STAMP);
    if (stamp) writeFileSync(STAMP_PATH, `${stamp}\n`, "utf8");
    try {
      unlinkSync(PENDING_STAMP);
    } catch {
      /* ignore */
    }
    if (existsSync(SOURCE_ICO)) copyFileSync(SOURCE_ICO, ICO_PATH);
    log("Applied staged Captain.pending.exe update.");
    return true;
  } catch (err) {
    log(`Failed to apply pending update: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

function findVcvars64() {
  const candidates = [
    "C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\VC\\Auxiliary\\Build\\vcvars64.bat",
    "C:\\Program Files\\Microsoft Visual Studio\\2022\\Community\\VC\\Auxiliary\\Build\\vcvars64.bat",
    "C:\\Program Files\\Microsoft Visual Studio\\2022\\Professional\\VC\\Auxiliary\\Build\\vcvars64.bat",
    "C:\\Program Files\\Microsoft Visual Studio\\2022\\Enterprise\\VC\\Auxiliary\\Build\\vcvars64.bat",
  ];
  return candidates.find((p) => existsSync(p)) ?? null;
}

function acquireLock() {
  ensureInstallDir();
  if (existsSync(LOCK_PATH)) {
    const raw = readTrimmed(LOCK_PATH);
    const pid = Number(raw);
    if (isPidAlive(pid)) return false;
    try {
      unlinkSync(LOCK_PATH);
    } catch {
      return false;
    }
  }
  writeFileSync(LOCK_PATH, `${process.pid}\n`, "utf8");
  return true;
}

function releaseLock() {
  try {
    if (readTrimmed(LOCK_PATH) === String(process.pid)) unlinkSync(LOCK_PATH);
  } catch {
    /* ignore */
  }
}

export function getStatus() {
  const sourceHash = computeSourceHash();
  const installed = existsSync(EXE_PATH);
  const installedHash = readTrimmed(STAMP_PATH);
  const pendingHash = readTrimmed(PENDING_STAMP);
  const running = isCaptainRunning();
  return {
    installed,
    upToDate: installed && installedHash === sourceHash,
    pendingReady: existsSync(PENDING_EXE) && pendingHash === sourceHash,
    running,
    sourceHash,
    installedHash,
    exePath: EXE_PATH,
    icoPath: ICO_PATH,
  };
}

export function buildAndInstall({ force = false } = {}) {
  ensureInstallDir();
  applyPendingIfIdle();
  const hashBefore = computeSourceHash();
  if (!force && existsSync(EXE_PATH) && readTrimmed(STAMP_PATH) === hashBefore) {
    if (existsSync(SOURCE_ICO)) copyFileSync(SOURCE_ICO, ICO_PATH);
    return { ok: true, skipped: true, hash: hashBefore };
  }

  if (!acquireLock()) {
    log("Another build is already in progress; waiting briefly.");
    return { ok: false, busy: true, error: "Another build is already in progress." };
  }

  try {
    const vcvars = findVcvars64();
    if (!vcvars) {
      throw new Error("Visual Studio 2022 C++ Build Tools (vcvars64.bat) not found.");
    }
    log(`Starting incremental release build for hash ${hashBefore.slice(0, 12)}...`);

    const envPrefix = `set "PATH=${process.env.USERPROFILE}\\.cargo\\bin;C:\\Users\\acapt\\dev\\strawberry-perl\\perl\\bin;C:\\Program Files\\nodejs;%PATH%" && set "CARGO_TARGET_DIR=${TARGET_DIR}"`;
    // Retry frontend build once if OneDrive sync momentarily locks `dist\assets` during rimraf.
    const buildCmd = `"${vcvars}" && ${envPrefix} && cd /d "${APP_ROOT}" && (npm.cmd run build || (rmdir /s /q dist 2>nul & npm.cmd run build)) && cargo build --profile fast --manifest-path src-tauri/Cargo.toml --features tauri/custom-protocol`;
    const res = spawnSync(buildCmd, {
      shell: true,
      encoding: "utf8",
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024,
    });
    if (res.status !== 0) {
      const tail = ((res.stderr || "") + "\n" + (res.stdout || "")).trim().slice(-2500);
      log(`Build failed (exit ${res.status}):\n${tail}`);
      return { ok: false, error: tail || `Exit ${res.status}` };
    }
    if (!existsSync(RELEASE_EXE)) {
      throw new Error(`Expected release binary missing at ${RELEASE_EXE}`);
    }

    const hashAfter = computeSourceHash();
    if (existsSync(SOURCE_ICO)) copyFileSync(SOURCE_ICO, ICO_PATH);

    if (isCaptainRunning()) {
      copyFileSync(RELEASE_EXE, PENDING_EXE);
      writeFileSync(PENDING_STAMP, `${hashAfter}\n`, "utf8");
      log(`Built release binary and staged to Captain.pending.exe (${hashAfter.slice(0, 12)}) because Captain.exe is running.`);
      return { ok: true, staged: true, hash: hashAfter };
    }

    copyFileSync(RELEASE_EXE, EXE_PATH);
    writeFileSync(STAMP_PATH, `${hashAfter}\n`, "utf8");
    try {
      if (existsSync(PENDING_EXE)) unlinkSync(PENDING_EXE);
      if (existsSync(PENDING_STAMP)) unlinkSync(PENDING_STAMP);
    } catch {
      /* ignore */
    }
    log(`Updated ${EXE_PATH} cleanly (${hashAfter.slice(0, 12)}).`);
    return { ok: true, updated: true, hash: hashAfter };
  } finally {
    releaseLock();
  }
}

export function installShortcuts() {
  ensureInstallDir();
  if (existsSync(SOURCE_ICO)) copyFileSync(SOURCE_ICO, ICO_PATH);
  const vbsPath = join(__dirname, "captain-launch.vbs");
  const psScript = `
$wsh = New-Object -ComObject WScript.Shell
$desktopDir = [Environment]::GetFolderPath('Desktop')
$startMenuDir = Join-Path ([Environment]::GetFolderPath('Programs')) ''
foreach ($targetDir in @($desktopDir, $startMenuDir)) {
  if ($targetDir -and (Test-Path $targetDir)) {
    $lnk = $wsh.CreateShortcut((Join-Path $targetDir 'Captain.lnk'))
    $lnk.TargetPath = "$env:SystemRoot\\System32\\wscript.exe"
    $lnk.Arguments = '//B "' + '${vbsPath.replace(/'/g, "''")}' + '"'
    $lnk.WorkingDirectory = '${APP_ROOT.replace(/'/g, "''")}'
    $lnk.IconLocation = '${ICO_PATH.replace(/'/g, "''")},0'
    $lnk.Description = 'Captain — Local-first Learning & Experimentation Workstation (Auto-Updating)'
    $lnk.Save()
  }
}
`;
  const r = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", psScript], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (r.status !== 0) {
    throw new Error(`Failed creating shortcuts: ${r.stderr || r.stdout}`);
  }
  log("Installed Desktop and Start Menu Captain.lnk shortcuts with Ship Helm icon.");
}

function isPortOpen(port) {
  return new Promise((resolvePort) => {
    const s = connect(port, "127.0.0.1");
    s.once("connect", () => {
      s.destroy();
      resolvePort(true);
    });
    s.once("error", () => resolvePort(false));
  });
}

async function ensureOllamaRunning() {
  const ollama = join(process.env.LOCALAPPDATA || "", "Programs", "Ollama", "ollama.exe");
  if (!existsSync(ollama)) return;
  if (await isPortOpen(11434)) return;
  const child = spawn(ollama, ["serve"], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();
  log("Started local Ollama daemon silently.");
}

async function runWatch() {
  ensureInstallDir();
  const prevPid = Number(readTrimmed(WATCHER_PID_PATH));
  if (prevPid && prevPid !== process.pid && isPidAlive(prevPid)) {
    // One live watcher is already active.
    return;
  }
  writeFileSync(WATCHER_PID_PATH, `${process.pid}\n`, "utf8");
  log(`File watcher started (pid ${process.pid}).`);

  let timer = null;
  let lastActivityAt = Date.now();
  const IDLE_MS = 60 * 60 * 1000;

  const triggerCheck = () => {
    lastActivityAt = Date.now();
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      const currentHash = computeSourceHash();
      const targetHash = existsSync(PENDING_STAMP) ? readTrimmed(PENDING_STAMP) : readTrimmed(STAMP_PATH);
      if (currentHash !== targetHash || !existsSync(EXE_PATH)) {
        buildAndInstall();
      }
    }, 1500);
  };

  const watchers = [];
  for (const d of WATCH_DIRS) {
    if (!existsSync(d)) continue;
    try {
      watchers.push(
        watch(d, { recursive: true }, (_ev, filename) => {
          if (filename && /\.test\.(ts|tsx|js|jsx|mjs)$/i.test(String(filename))) return;
          triggerCheck();
        }),
      );
    } catch {
      /* ignore watch error */
    }
  }
  for (const f of WATCH_FILES) {
    if (!existsSync(f)) continue;
    try {
      watchers.push(watch(f, () => triggerCheck()));
    } catch {
      /* ignore watch error */
    }
  }

  const interval = setInterval(() => {
    applyPendingIfIdle();
    const running = isCaptainRunning();
    if (running) lastActivityAt = Date.now();
    if (!running && Date.now() - lastActivityAt > IDLE_MS) {
      log(`Watcher exiting after 60m idle (pid ${process.pid}).`);
      clearInterval(interval);
      for (const w of watchers) w.close();
      try {
        if (readTrimmed(WATCHER_PID_PATH) === String(process.pid)) unlinkSync(WATCHER_PID_PATH);
      } catch {
        /* ignore */
      }
      process.exit(0);
    }
  }, 2000);
}

const cmd = process.argv[2] || "status";
switch (cmd) {
  case "status":
    console.log(JSON.stringify(getStatus()));
    break;
  case "apply-pending":
    applyPendingIfIdle();
    console.log(JSON.stringify(getStatus()));
    break;
  case "build": {
    const out = buildAndInstall({ force: process.argv.includes("--force") });
    console.log(JSON.stringify(out));
    if (!out.ok) process.exit(1);
    break;
  }
  case "install-shortcuts":
    installShortcuts();
    console.log(JSON.stringify({ ok: true }));
    break;
  case "ensure-ollama":
    await ensureOllamaRunning();
    break;
  case "watch":
    await runWatch();
    break;
  default:
    console.error(`Unknown command: ${cmd}`);
    process.exit(2);
}
