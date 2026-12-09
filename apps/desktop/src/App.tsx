import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { FocusTarget } from "./core/focus";
import type { SearchResult } from "./core/search";
import { registry } from "./modules";
import { AppSettingsProvider, useAppSettings } from "./core/app-settings";
import { createServices, ServicesProvider, useServices } from "./core/services";
import { CommandPalette } from "./shell/CommandPalette";
import type { Command } from "./shell/commands";
import { Diagnostics } from "./shell/Diagnostics";
import { ErrorBoundary } from "./shell/ErrorBoundary";
import { Home } from "./shell/Home";
import { ModulePage } from "./shell/ModulePage";
import { SettingsPage } from "./shell/SettingsPage";
import { JobsIndicator } from "./shell/JobsPanel";

/** No router dependency until routes need parameters. */
type Route = { kind: "home" } | { kind: "diagnostics" } | { kind: "settings" } | { kind: "module"; id: string; focus?: FocusTarget; nonce?: number };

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
};

export function App() {
  const services = useMemo(createServices, []);
  return (
    <ServicesProvider services={services}>
      <AppSettingsProvider store={services.settings}>
        <Shell />
      </AppSettingsProvider>
    </ServicesProvider>
  );
}

function Shell() {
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
      { id: "settings", title: "Open Settings", hint: "Ctrl ,", keywords: ["preferences", "options", "accessibility", "zoom", "size"], run: () => setRoute({ kind: "settings" }) },
      { id: "diagnostics", title: "Show Diagnostics", keywords: ["about", "version", "status"], run: () => setRoute({ kind: "diagnostics" }) },
    ],
    [open],
  );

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
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className={`shell${settings.motion === "reduce" ? " reduce-motion" : ""}`} style={{ zoom: settings.uiScale }}>
        <nav className="sidebar" aria-label="Environments">
          <button className={`brand ${route.kind === "home" ? "active" : ""}`} onClick={() => setRoute({ kind: "home" })}>
            Captain
          </button>
          <button className="palette-hint" onClick={() => setPaletteOpen(true)}>
            Search <kbd>Ctrl K</kbd>
          </button>
          <JobsIndicator onClick={() => setRoute({ kind: "home" })} />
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
        </nav>
        <main className="workspace">
          {/* key resets the boundary (and view state) on navigation */}
          {/* Views read their defaults from settings when they mount, so wait for stored settings first. */}
          {loaded && (
          <ErrorBoundary key={routeKey(route)}>
            {active ? (
              <ModulePage module={active} focus={route.kind === "module" ? (route.focus ?? null) : null} />
            ) : route.kind === "diagnostics" ? (
              <Diagnostics modules={registry.modules} />
            ) : route.kind === "settings" ? (
              <SettingsPage />
            ) : (
              <Home modules={registry.modules} onOpen={open} />
            )}
          </ErrorBoundary>
          )}
        </main>
        {paletteOpen && <CommandPalette commands={commands} search={search} onOpenResult={openResult} onClose={() => setPaletteOpen(false)} />}
    </div>
  );
}
