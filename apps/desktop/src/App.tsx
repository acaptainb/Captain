import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type FocusTarget, NavigateProvider } from "./core/focus";
import type { SearchResult } from "./core/search";
import { registry } from "./modules";
import { AppSettingsProvider, useAppSettings } from "./core/app-settings";
import { isTauri } from "./core/records";
import { createServices, ServicesProvider, useServices } from "./core/services";
import { vaultLock, vaultStatus, type VaultStatus } from "./core/vault";
import { CommandPalette } from "./shell/CommandPalette";
import type { Command } from "./shell/commands";
import { ErrorBoundary } from "./shell/ErrorBoundary";
import { Home } from "./shell/Home";
import { ModulePage } from "./shell/ModulePage";
import { JobsIndicator } from "./shell/JobsPanel";
import { VaultGate } from "./shell/VaultGate";

const ReviewPage = lazy(() => import("./shared/recall/ReviewPage").then((m) => ({ default: m.ReviewPage })));
const SettingsPage = lazy(() => import("./shell/SettingsPage").then((m) => ({ default: m.SettingsPage })));
const Diagnostics = lazy(() => import("./shell/Diagnostics").then((m) => ({ default: m.Diagnostics })));

/** No router dependency until routes need parameters. */
type Route = { kind: "home" } | { kind: "diagnostics" } | { kind: "settings" } | { kind: "review" } | { kind: "module"; id: string; focus?: FocusTarget; nonce?: number };

/** Opening a search result remounts the module even if it is already open. */
const routeKey = (r: Route) => (r.kind === "module" ? `module:${r.id}${r.focus ? `:${r.nonce}` : ""}` : r.kind);

/** Extra palette keywords per module. */
const KEYWORDS: Record<string, string[]> = {
  "math-gym": ["zetamac", "arithmetic", "drill", "mental math"],
  "programming-academy": ["codeforces", "icpc", "algorithms", "leetcode"],
  "putnam-academy": ["proof", "latex", "putnam", "math"],
  reader: ["book", "read", "text", "markdown", "bionic", "highlight"],
  "quant-lab": ["backtest", "stocks", "csv", "simulation", "sharpe"],
  "quantum-studio": ["qubit", "circuit", "bloch", "entanglement", "gates"],
  "physics-lab": ["rlc", "circuit", "oscillator", "damping", "electronics"],
  "cognitive-training": ["n-back", "stroop", "memory", "attention", "game"],
  "knowledge-vault": ["notes", "library", "tags", "concepts", "links"],
  "chess-strategy": ["chess", "pgn", "fen", "tactics", "board"],
  "systems-lab": ["cpu", "assembly", "cache", "tcp", "packets", "architecture"],
  "research-assistant": ["rag", "citations", "research", "ask", "ollama"],
  mindscape: ["chat", "companion", "freeflow", "reflection", "ollama", "local ai"],
};

export function App() {
  const [vault, setVault] = useState<VaultStatus | null>(() => (isTauri() ? null : { state: "unlocked", hasPlaintextDb: false, encrypted: false }));
  const [session, setSession] = useState(0);

  const refreshVault = useCallback(async () => {
    const s = await vaultStatus();
    setVault(s);
    if (s.state === "unlocked") setSession((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    void refreshVault();
  }, [refreshVault]);

  const lockNow = useCallback(async () => {
    await vaultLock();
    setVault({ state: "locked", hasPlaintextDb: false, encrypted: true });
  }, []);

  const services = useMemo(() => {
    void session;
    return createServices();
  }, [session]);

  if (!vault) {
    return (
      <div className="vault-gate">
        <p className="muted">Opening Captain…</p>
      </div>
    );
  }
  if (vault.state !== "unlocked") {
    return <VaultGate status={vault} onUnlocked={() => void refreshVault()} />;
  }

  return (
    <ServicesProvider key={session} services={services}>
      <AppSettingsProvider store={services.settings}>
        <Shell onLock={() => void lockNow()} />
      </AppSettingsProvider>
    </ServicesProvider>
  );
}

function Shell({ onLock }: { onLock: () => void }) {
  const { settings, loaded } = useAppSettings();
  const { jobs, search } = useServices();
  // Load job history once; jobs left running by a previous session become "interrupted".
  useEffect(() => {
    void jobs.init();
  }, [jobs]);
  // Fill in search entries for records saved before the index existed (desktop only does work).
  useEffect(() => {
    search.ensureIndexed().catch(() => undefined);
  }, [search]);
  const [route, setRoute] = useState<Route>({ kind: "home" });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const active = route.kind === "module" ? registry.get(route.id) : undefined;
  const open = useCallback((id: string) => setRoute({ kind: "module", id }), []);
  const focusCount = useRef(0);
  const openResult = useCallback((r: SearchResult) => setRoute({ kind: "module", id: r.moduleId, focus: { collection: r.collection, id: r.id }, nonce: ++focusCount.current }), []);
  const navigateItem = useCallback(
    (t: { moduleId: string; collection?: string; id?: string }) =>
      setRoute({
        kind: "module",
        id: t.moduleId,
        focus: t.collection && t.id ? { collection: t.collection, id: t.id } : undefined,
        nonce: ++focusCount.current,
      }),
    [],
  );

  const commands = useMemo<Command[]>(
    () => [
      { id: "home", title: "Go to Home", run: () => setRoute({ kind: "home" }) },
      ...registry.modules.map((m) => ({
        id: `open-${m.id}`,
        title: `Open ${m.title}`,
        hint: m.status,
        keywords: KEYWORDS[m.id],
        run: () => open(m.id),
      })),
      { id: "review", title: "Review due cards (Recall)", keywords: ["recall", "flashcards", "spaced repetition", "fsrs"], run: () => setRoute({ kind: "review" }) },
      { id: "settings", title: "Open Settings", hint: "Ctrl ,", keywords: ["preferences", "options", "accessibility", "zoom", "size"], run: () => setRoute({ kind: "settings" }) },
      { id: "diagnostics", title: "Show Diagnostics", keywords: ["about", "version", "status"], run: () => setRoute({ kind: "diagnostics" }) },
      ...(isTauri() ? [{ id: "lock-vault", title: "Lock vault", hint: "Ctrl L", keywords: ["security", "password", "lock"], run: onLock }] : []),
    ],
    [open, onLock],
  );

  // Auto-lock after configured inactivity in the desktop app (doc 06 §4).
  useEffect(() => {
    if (!isTauri() || !loaded || settings.autoLockMinutes <= 0) return;
    const ms = settings.autoLockMinutes * 60_000;
    let timer = window.setTimeout(onLock, ms);
    const bump = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(onLock, ms);
    };
    const events = ["pointerdown", "keydown", "wheel"] as const;
    for (const ev of events) window.addEventListener(ev, bump, { passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const ev of events) window.removeEventListener(ev, bump);
    };
  }, [loaded, settings.autoLockMinutes, onLock]);

  // Layout effect, not useEffect: the shortcut must work as soon as the shell is visible.
  // A passive effect can run after first paint, leaving a window where Ctrl+K is ignored.
  useLayoutEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key === ",") {
        e.preventDefault();
        setRoute({ kind: "settings" });
      } else if (isTauri() && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "l") {
        e.preventDefault();
        onLock();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onLock]);

  return (
    <div className={`shell${settings.motion === "reduce" ? " reduce-motion" : ""}`} style={{ zoom: settings.uiScale }}>
        <nav className="sidebar" aria-label="Environments">
          <button className={`brand ${route.kind === "home" ? "active" : ""}`} onClick={() => setRoute({ kind: "home" })}>
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 64 64" fill="none">
              <circle cx="32" cy="32" r="18" stroke="#5b9dff" strokeWidth="5.5" />
              <circle cx="32" cy="32" r="5.5" fill="#e7a645" />
              <path d="M32 6v52M6 32h52M13.6 13.6l36.8 36.8M50.4 13.6L13.6 50.4" stroke="#5b9dff" strokeWidth="3.5" strokeLinecap="round" />
              <circle cx="32" cy="6" r="3" fill="#e7a645" />
              <circle cx="32" cy="58" r="3" fill="#e7a645" />
              <circle cx="6" cy="32" r="3" fill="#e7a645" />
              <circle cx="58" cy="32" r="3" fill="#e7a645" />
            </svg>
            Captain
          </button>
          <button className="palette-hint" onClick={() => setPaletteOpen(true)}>
            Search <kbd>Ctrl K</kbd>
          </button>
          <JobsIndicator onClick={() => setRoute({ kind: "home" })} />
          <button className={`review-link ${route.kind === "review" ? "active" : ""}`} onClick={() => setRoute({ kind: "review" })}>
            Recall review
          </button>
          <ul>
            {registry.modules.map((m) => (
              <li key={m.id}>
                <button className={active?.id === m.id ? "active" : ""} onClick={() => open(m.id)}>
                  <span className="num">{String(m.number).padStart(2, "0")}</span>
                  <span className="title">{m.title}</span>
                  {m.status !== "planned" && <span className={`badge ${m.status}`}>{m.status}</span>}
                </button>
              </li>
            ))}
          </ul>
          <button className={`footer-link ${route.kind === "settings" ? "active" : ""}`} onClick={() => setRoute({ kind: "settings" })}>
            Settings
          </button>
          <button className={`footer-link ${route.kind === "diagnostics" ? "active" : ""}`} onClick={() => setRoute({ kind: "diagnostics" })}>
            Diagnostics
          </button>
          {isTauri() && (
            <button className="footer-link lock-btn" onClick={onLock}>
              Lock vault <kbd>Ctrl L</kbd>
            </button>
          )}
        </nav>
        <main className="workspace">
          {/* key resets the boundary (and view state) on navigation */}
          {/* Views read their defaults from settings when they mount, so wait for stored settings first. */}
          {loaded && (
          <NavigateProvider value={navigateItem}>
          <ErrorBoundary key={routeKey(route)}>
            {active ? (
              <ModulePage module={active} focus={route.kind === "module" ? (route.focus ?? null) : null} />
            ) : route.kind === "diagnostics" ? (
              <Suspense fallback={<p className="muted module-loading">Loading…</p>}>
                <Diagnostics modules={registry.modules} />
              </Suspense>
            ) : route.kind === "settings" ? (
              <Suspense fallback={<p className="muted module-loading">Loading…</p>}>
                <SettingsPage />
              </Suspense>
            ) : route.kind === "review" ? (
              <div className="module">
                <header>
                  <h1>Recall review</h1>
                  <p className="muted">One spaced-repetition queue for every environment, scheduled by FSRS. Keys: Space shows the answer, 1–4 grade it.</p>
                </header>
                <Suspense fallback={<p className="muted module-loading">Loading…</p>}>
                  <ReviewPage moduleTitle={(id) => registry.get(id)?.title ?? id} onDone={() => setRoute({ kind: "home" })} />
                </Suspense>
              </div>
            ) : (
              <Home modules={registry.modules} onOpen={open} onReview={() => setRoute({ kind: "review" })} />
            )}
          </ErrorBoundary>
          </NavigateProvider>
          )}
        </main>
        {paletteOpen && <CommandPalette commands={commands} search={search} onOpenResult={openResult} onClose={() => setPaletteOpen(false)} />}
    </div>
  );
}
