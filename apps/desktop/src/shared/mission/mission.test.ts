import { describe, expect, it } from "vitest";
import { countdown, createTask, dayKey, estimateStats, MissionValidationError, nextAction, nextStep, pinTask, plansToPrompt, softStreak, validatePlan, type IfThenPlan, type MissionTask } from "./mission";

const T0 = new Date("2026-12-08T10:00:00Z");
const task = (id: string, created: string, extra: Partial<MissionTask> = {}): MissionTask => ({
  ...createTask({ id, title: `Task ${id}` }, new Date(created)),
  ...extra,
});

describe("tasks and next action", () => {
  it("validates and normalises new tasks", () => {
    const t = createTask({ id: "a", title: "  Putnam A1  ", estimateMin: 24.6, steps: ["read", " ", "first idea"] }, T0);
    expect(t.title).toBe("Putnam A1");
    expect(t.estimateMin).toBe(25);
    expect(t.steps.map((s) => s.text)).toEqual(["read", "first idea"]);
    expect(() => createTask({ id: "b", title: "  " }, T0)).toThrow(MissionValidationError);
    expect(() => createTask({ id: "c", title: "x", estimateMin: 0 }, T0)).toThrow(MissionValidationError);
  });

  it("prefers the pinned task, then the oldest with an open step, then the oldest", () => {
    const old = task("old", "2026-12-01T00:00:00Z");
    const withStep = task("step", "2026-12-05T00:00:00Z", { steps: [{ text: "open file", done: false }] });
    const done = task("done", "2026-11-01T00:00:00Z", { done: true });
    expect(nextAction([old, withStep, done])!.id).toBe("step");
    expect(nextAction([old, done])!.id).toBe("old");
    expect(nextAction(pinTask([old, withStep], "old"))!.id).toBe("old");
    expect(pinTask([old, withStep], "old").filter((t) => t.pinned)).toHaveLength(1);
    expect(nextAction([done])).toBeNull();
    expect(nextStep(withStep)).toBe("open file");
  });
});

describe("countdown", () => {
  it("shrinks from 1 to 0 and changes band", () => {
    expect(countdown(300_000, 0)).toMatchObject({ fraction: 1, band: "plenty", label: "5:00" });
    expect(countdown(300_000, 200_000).band).toBe("half");
    expect(countdown(300_000, 250_000).band).toBe("low");
    const over = countdown(300_000, 365_000);
    expect(over).toMatchObject({ fraction: 0, band: "over", label: "+1:05 over" });
  });
});

describe("estimate vs actual", () => {
  it("uses the median ratio and ignores unestimated and just-5 sessions", () => {
    const sessions = [
      { startedAt: "2026-12-01T00:00:00Z", plannedMin: 20, actualMin: 40, estimateMin: 20, kind: "timed" as const },
      { startedAt: "2026-12-02T00:00:00Z", plannedMin: 10, actualMin: 15, estimateMin: 10, kind: "timed" as const },
      { startedAt: "2026-12-03T00:00:00Z", plannedMin: 30, actualMin: 90, estimateMin: 30, kind: "timed" as const },
      { startedAt: "2026-12-04T00:00:00Z", plannedMin: 5, actualMin: 5, estimateMin: 5, kind: "just-5" as const },
      { startedAt: "2026-12-05T00:00:00Z", plannedMin: 25, actualMin: 25, estimateMin: null, kind: "timed" as const },
    ];
    const s = estimateStats([task("a", "2026-12-01T00:00:00Z", { sessions })]);
    expect(s.count).toBe(3);
    expect(s.medianRatio).toBe(2);
    expect(s.suggestedFactor).toBe(2);
    expect(s.recentRatios).toEqual([2, 1.5, 3]);
    expect(estimateStats([]).medianRatio).toBeNull();
  });
});

describe("soft streak", () => {
  it("counts active days in the window and never punishes", () => {
    const tz = 0;
    const days = ["2026-12-08T09:00:00Z", "2026-12-07T20:00:00Z", "2026-12-07T21:00:00Z", "2026-12-04T09:00:00Z", "2026-11-20T09:00:00Z"].map((d) => new Date(d));
    const s = softStreak(days, T0, tz);
    expect(s.activeDays).toBe(3);
    expect(s.days).toHaveLength(7);
    expect(s.days.at(-1)).toEqual({ key: "2026-12-08", active: true });
    expect(s.message).toBe("3 of the last 7 days. Nice.");
    expect(softStreak([], T0, tz).message).toMatch(/fresh start/);
  });

  it("uses the local day boundary", () => {
    // 23:30 UTC on the 7th is already the 8th in Tashkent (UTC+5, offset -300).
    expect(dayKey(new Date("2026-12-07T23:30:00Z"), -300)).toBe("2026-12-08");
  });
});

describe("if-then plans", () => {
  const plan = (over: Partial<IfThenPlan>): IfThenPlan => ({ id: "p", time: "21:00", weekdays: [], action: "Open Putnam A1", enabled: true, lastPromptedDay: null, ...over });
  const at = (minutes: number, weekday = 2) => ({ dayKey: "2026-12-08", weekday, minutes });

  it("prompts once, after the time, within the grace window, on matching weekdays", () => {
    expect(plansToPrompt([plan({})], at(20 * 60 + 59))).toHaveLength(0);
    expect(plansToPrompt([plan({})], at(21 * 60 + 5))).toHaveLength(1);
    expect(plansToPrompt([plan({})], at(22 * 60 + 30))).toHaveLength(0);
    expect(plansToPrompt([plan({ lastPromptedDay: "2026-12-08" })], at(21 * 60 + 5))).toHaveLength(0);
    expect(plansToPrompt([plan({ weekdays: [1] })], at(21 * 60 + 5, 2))).toHaveLength(0);
    expect(plansToPrompt([plan({ enabled: false })], at(21 * 60 + 5))).toHaveLength(0);
  });

  it("validates plans", () => {
    expect(validatePlan({ time: "21:00", action: "x", weekdays: [] })).toEqual([]);
    expect(validatePlan({ time: "25:00", action: " ", weekdays: [7] })).toHaveLength(3);
  });
});
