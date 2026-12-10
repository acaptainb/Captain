import { describe, expect, it } from "vitest";
import { createFakeInvoke } from "../../core/records";
import { createRecallItem, dueItems, formatInterval, previewIntervals, RecallValidationError, recallStats, reviewItem } from "./recall";
import { MemoryRecallStore, SqliteRecallStore } from "./recall-store";

const T0 = new Date("2026-12-08T10:00:00Z");
const item = (id = "math-gym:hex:1", now = T0) =>
  createRecallItem({ id, source: { moduleId: "math-gym", ref: "0x3F & 0xA5" }, front: "0x3F & 0xA5", back: "0x25", tags: ["hex", " hex ", ""] }, now);

describe("recall engine", () => {
  it("creates a new item that is due immediately, with clean tags", () => {
    const i = item();
    expect(i.card.state).toBe(0);
    expect(i.card.due).toBe(T0.toISOString());
    expect(i.tags).toEqual(["hex"]);
    expect(dueItems([i], T0)).toHaveLength(1);
  });

  it("validates input", () => {
    expect(() => createRecallItem({ id: "x", source: { moduleId: "m", ref: "r" }, front: "  ", back: "b" }, T0)).toThrow(RecallValidationError);
    expect(() => createRecallItem({ id: "", source: { moduleId: "m", ref: "r" }, front: "f", back: "b" }, T0)).toThrow(RecallValidationError);
  });

  it("schedules Good later than Again and never mutates the input", () => {
    const i = item();
    const snapshot = structuredClone(i);
    const good = reviewItem(i, "good", T0);
    const again = reviewItem(i, "again", T0);
    expect(i).toEqual(snapshot);
    expect(new Date(good.card.due).getTime()).toBeGreaterThan(new Date(again.card.due).getTime());
    expect(good.log).toEqual([{ at: T0.toISOString(), grade: "good", wasDue: T0.toISOString() }]);
  });

  it("is deterministic: the same history gives the same schedule", () => {
    const run = () => {
      let i = item();
      let t = T0;
      for (const g of ["good", "good", "hard", "good", "easy"] as const) {
        i = reviewItem(i, g, t);
        t = new Date(i.card.due);
      }
      return i.card;
    };
    expect(run()).toEqual(run());
  });

  it("intervals grow with successful reviews (reaches days, then weeks)", () => {
    let i = item();
    let t = T0;
    const gaps: number[] = [];
    for (let k = 0; k < 6; k++) {
      i = reviewItem(i, "good", t);
      const next = new Date(i.card.due);
      gaps.push(next.getTime() - t.getTime());
      t = next;
    }
    expect(gaps[5]!).toBeGreaterThan(gaps[2]!);
    expect(gaps[5]!).toBeGreaterThan(7 * 86_400_000);
    expect(i.card.state).toBe(2);
  });

  it("previews one label per grade and formats intervals", () => {
    const p = previewIntervals(item(), T0);
    expect(Object.keys(p)).toEqual(["again", "hard", "good", "easy"]);
    expect(formatInterval(30_000)).toBe("1m");
    expect(formatInterval(3 * 3_600_000)).toBe("3h");
    expect(formatInterval(5 * 86_400_000)).toBe("5d");
  });

  it("orders due items most-overdue first and skips suspended ones", () => {
    const a = item("a", new Date("2026-12-01T00:00:00Z"));
    const b = item("b", new Date("2026-11-01T00:00:00Z"));
    const c = { ...item("c", new Date("2026-10-01T00:00:00Z")), suspended: true };
    const future = reviewItem(item("d"), "easy", T0);
    expect(dueItems([a, b, c, future], T0).map((i) => i.id)).toEqual(["b", "a"]);
    const s = recallStats([a, b, c, future], T0, new Date("2026-12-08T00:00:00Z"));
    expect(s).toMatchObject({ total: 4, due: 2, suspended: 1, reviewedToday: 1 });
  });
});

describe.each([
  ["memory", () => new MemoryRecallStore()],
  ["sqlite", () => new SqliteRecallStore(createFakeInvoke(["recall-items"]))],
])("%s recall store", (_name, make) => {
  it("adds only missing items, upserts on save, lists and deletes", async () => {
    const s = make();
    expect(await s.addIfMissing([item("a"), item("b")])).toBe(2);
    const reviewed = reviewItem(item("a"), "good", T0);
    expect(await s.addIfMissing([reviewed, item("c")])).toBe(1);
    expect((await s.get("a"))!.log).toHaveLength(0);
    await s.save(reviewed);
    expect((await s.get("a"))!.log).toHaveLength(1);
    expect((await s.list()).map((i) => i.id).sort()).toEqual(["a", "b", "c"]);
    await s.delete("b");
    expect(await s.get("b")).toBeNull();
  });
});
