import { describe, expect, it } from "vitest";
import { DEFAULT_APP_SETTINGS, MemorySettingsStore, SqliteSettingsStore, sanitizeAppSettings } from "./app-settings";
import { createFakeInvoke } from "./records";

describe("app settings", () => {
  it("fills everything missing or malformed from defaults", () => {
    expect(sanitizeAppSettings(undefined)).toEqual(DEFAULT_APP_SETTINGS);
    expect(sanitizeAppSettings("nonsense")).toEqual(DEFAULT_APP_SETTINGS);
    expect(sanitizeAppSettings({ uiScale: "big", motion: 3, hintDefaults: { noSpoiler: "yes", cooldownMs: -5 }, drillDefaults: { durationSeconds: 1.5, mode: "x" }, reader: { fontSize: 500 } })).toEqual({
      ...DEFAULT_APP_SETTINGS,
      hintDefaults: { noSpoiler: true, cooldownMs: 0 },
      reader: { ...DEFAULT_APP_SETTINGS.reader, fontSize: 32 },
    });
  });

  it("snaps numeric choices to the offered options", () => {
    const s = sanitizeAppSettings({ uiScale: 1.17, hintDefaults: { noSpoiler: false, cooldownMs: 50_000 }, drillDefaults: { durationSeconds: 300, mode: "accuracy" }, motion: "reduce" });
    expect(s).toMatchObject({ uiScale: 1.2, motion: "reduce", hintDefaults: { noSpoiler: false, cooldownMs: 60_000 }, drillDefaults: { durationSeconds: 300, mode: "accuracy" } });
  });

  it("round-trips through both stores (SQLite via the command contract)", async () => {
    const changed = sanitizeAppSettings({ ...DEFAULT_APP_SETTINGS, uiScale: 1.3, reader: { ...DEFAULT_APP_SETTINGS.reader, theme: "sepia" } });
    const mem = new MemorySettingsStore();
    expect(await mem.load()).toEqual(DEFAULT_APP_SETTINGS);
    await mem.save(changed);
    expect(await mem.load()).toEqual(changed);

    const sql = new SqliteSettingsStore(createFakeInvoke(["app-settings"]));
    expect(await sql.load()).toEqual(DEFAULT_APP_SETTINGS);
    await sql.save(changed);
    expect(await sql.load()).toEqual(changed);
    expect(sql.backend.persistent).toBe(true);
  });
});
