/**
 * App-wide preferences (sprint item 2 "settings"; doc 02 §8 `app_settings`).
 * One versioned record, sanitised on load because stored data is untrusted
 * input. Only settings for features that exist are offered.
 */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_HINT_POLICY, type HintPolicy } from "../shared/hint-ladder";
import { DEFAULT_READER_SETTINGS, type ReaderSettings, sanitizeSettings as sanitizeReader } from "../modules/reader/settings";
import { type Invoke, RecordCollection } from "./records";
import { MEMORY_BACKEND, SQLITE_BACKEND, type StorageBackendInfo } from "./storage";
import { AUTO_LOCK_OPTIONS } from "./vault";

export type MotionPreference = "system" | "reduce";

export interface AppSettings {
  version: 1;
  /** Interface zoom, 0.9–1.3. */
  uiScale: number;
  motion: MotionPreference;
  /** Starting hint policy for the Programming and Putnam academies. */
  hintDefaults: HintPolicy;
  /** Starting drill length and mode in the Math Gym. */
  drillDefaults: { durationSeconds: number; mode: "speed" | "accuracy" };
  /** Reader typography and mode (applies to every document). */
  reader: ReaderSettings;
  /** Inactivity minutes before locking the desktop vault (0 = off). */
  autoLockMinutes: number;
}

export const UI_SCALES = [0.9, 1, 1.1, 1.2, 1.3] as const;
export const COOLDOWNS_MS = [0, 30_000, 60_000, 120_000, 300_000] as const;

export const DEFAULT_APP_SETTINGS: AppSettings = {
  version: 1,
  uiScale: 1,
  motion: "system",
  hintDefaults: DEFAULT_HINT_POLICY,
  drillDefaults: { durationSeconds: 120, mode: "speed" },
  reader: DEFAULT_READER_SETTINGS,
  autoLockMinutes: 15,
};

const nearest = <T extends number>(options: readonly T[], v: unknown, fallback: T): T =>
  typeof v === "number" && Number.isFinite(v) ? options.reduce((best, o) => (Math.abs(o - v) < Math.abs(best - v) ? o : best), options[0]!) : fallback;

/** Repairs anything malformed back to defaults (stored settings are untrusted input). */
export function sanitizeAppSettings(raw: unknown): AppSettings {
  const d = DEFAULT_APP_SETTINGS;
  const s = (typeof raw === "object" && raw !== null ? raw : {}) as Partial<AppSettings>;
  const hint = (s.hintDefaults ?? {}) as Partial<HintPolicy>;
  const drill = (s.drillDefaults ?? {}) as Partial<AppSettings["drillDefaults"]>;
  const duration = Number(drill.durationSeconds);
  return {
    version: 1,
    uiScale: nearest(UI_SCALES, s.uiScale, d.uiScale),
    motion: s.motion === "reduce" ? "reduce" : "system",
    hintDefaults: {
      noSpoiler: typeof hint.noSpoiler === "boolean" ? hint.noSpoiler : d.hintDefaults.noSpoiler,
      cooldownMs: nearest(COOLDOWNS_MS, hint.cooldownMs, d.hintDefaults.cooldownMs as (typeof COOLDOWNS_MS)[number]),
    },
    drillDefaults: {
      durationSeconds: Number.isInteger(duration) && duration >= 10 && duration <= 3600 ? duration : d.drillDefaults.durationSeconds,
      mode: drill.mode === "accuracy" ? "accuracy" : "speed",
    },
    reader: sanitizeReader((s.reader ?? {}) as Partial<ReaderSettings>),
    autoLockMinutes: nearest(AUTO_LOCK_OPTIONS, s.autoLockMinutes, d.autoLockMinutes),
  };
}

export interface SettingsStore {
  readonly backend: StorageBackendInfo;
  load(): Promise<AppSettings>;
  save(s: AppSettings): Promise<void>;
}

export class MemorySettingsStore implements SettingsStore {
  readonly backend = MEMORY_BACKEND;
  private value: AppSettings = DEFAULT_APP_SETTINGS;
  async load() {
    return structuredClone(this.value);
  }
  async save(s: AppSettings) {
    this.value = sanitizeAppSettings(structuredClone(s));
  }
}

export class SqliteSettingsStore implements SettingsStore {
  readonly backend = SQLITE_BACKEND;
  private readonly c: RecordCollection<AppSettings>;
  constructor(invoke?: Invoke) {
    this.c = new RecordCollection("app-settings", invoke);
  }
  async load() {
    return sanitizeAppSettings(await this.c.get("app"));
  }
  save(s: AppSettings) {
    return this.c.put("app", "app", sanitizeAppSettings(s));
  }
}

interface SettingsContextValue {
  settings: AppSettings;
  /** True once stored settings have been read (views can wait for real defaults). */
  loaded: boolean;
  update(patch: Partial<AppSettings>): void;
  reset(): void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function AppSettingsProvider({ store, children }: { store: SettingsStore; children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    store.load().then(
      (s) => {
        if (cancelled) return;
        setSettings(s);
        setLoaded(true);
      },
      () => !cancelled && setLoaded(true),
    );
    return () => {
      cancelled = true;
    };
  }, [store]);

  // The latest value, so updates compose without side effects inside a state updater.
  const current = useRef(settings);
  current.current = settings;

  const update = useCallback(
    (patch: Partial<AppSettings>) => {
      const next = sanitizeAppSettings({ ...current.current, ...patch });
      current.current = next;
      setSettings(next);
      void store.save(next);
    },
    [store],
  );
  const reset = useCallback(() => {
    current.current = DEFAULT_APP_SETTINGS;
    setSettings(DEFAULT_APP_SETTINGS);
    void store.save(DEFAULT_APP_SETTINGS);
  }, [store]);

  const value = useMemo(() => ({ settings, loaded, update, reset }), [settings, loaded, update, reset]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useAppSettings(): SettingsContextValue {
  const v = useContext(SettingsContext);
  if (!v) throw new Error("useAppSettings() called outside <AppSettingsProvider>");
  return v;
}
