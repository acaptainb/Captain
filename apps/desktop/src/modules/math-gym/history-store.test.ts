import { describe, expect, it } from "vitest";
import { ZETAMAC_DEFAULTS, startRound, toSessionRecord } from "./engine";
import { MemoryDrillHistoryStore } from "./history-store";

const rec = (iso: string, seed = 1) => toSessionRecord(startRound(structuredClone(ZETAMAC_DEFAULTS), seed, 0), new Date(iso));

describe("MemoryDrillHistoryStore", () => {
  it("reports itself as non-persistent", () => {
    expect(new MemoryDrillHistoryStore().backend.persistent).toBe(false);
  });

  it("lists newest first and honours limit", async () => {
    const s = new MemoryDrillHistoryStore();
    await s.save(rec("2026-12-08T10:00:00Z", 1));
    await s.save(rec("2026-12-08T12:00:00Z", 2));
    await s.save(rec("2026-12-08T11:00:00Z", 3));
    expect((await s.list()).map((r) => r.seed)).toEqual([2, 3, 1]);
    expect((await s.list({ limit: 1 })).map((r) => r.seed)).toEqual([2]);
  });

  it("is idempotent for the same round", async () => {
    const s = new MemoryDrillHistoryStore();
    const r = rec("2026-12-08T10:00:00Z");
    await s.save(r);
    await s.save(r);
    expect(await s.list()).toHaveLength(1);
  });

  it("isolates stored records from caller mutation", async () => {
    const s = new MemoryDrillHistoryStore();
    const r = rec("2026-12-08T10:00:00Z");
    await s.save(r);
    r.summary.score = 999;
    (await s.list())[0]!.summary.score = 555;
    expect((await s.list())[0]!.summary.score).toBe(0);
  });
});
