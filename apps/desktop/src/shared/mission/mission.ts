/**
 * Mission Control: ADHD-friendly focus layer (IDEA C-02). Pure functions only;
 * time and dates are always passed in (D-019).
 *
 * Design rules (doc 03 §13, doc 01 §5): one obvious next action, visible time,
 * tiny starts, no punishment. "ADHD-friendly" describes interaction design,
 * not diagnosis or treatment.
 */

/** A task the user wants to do; optionally tied to a Captain module. */
export interface MissionTask {
  id: string;
  title: string;
  /** Module to open when starting, if any. */
  moduleId?: string;
  /** User's guess in minutes before starting. */
  estimateMin: number | null;
  /** Small steps (≤ 10 min each is the suggestion, not a rule). */
  steps: { text: string; done: boolean }[];
  createdAt: string;
  /** Pinned as the Next Action. At most one task is pinned. */
  pinned: boolean;
  /** Finished focus sessions for this task. */
  sessions: FocusSession[];
  done: boolean;
}

export interface FocusSession {
  /** Wall-clock ISO start. */
  startedAt: string;
  /** Planned length in minutes (5 for "Just 5 minutes"). */
  plannedMin: number;
  /** Actual focused minutes (paused time excluded). */
  actualMin: number;
  /** Estimate shown before starting, copied for estimate-vs-actual history. */
  estimateMin: number | null;
  kind: "just-5" | "timed";
}

export class MissionValidationError extends Error {}

export function createTask(input: { id: string; title: string; moduleId?: string; estimateMin?: number | null; steps?: string[] }, now: Date): MissionTask {
  const title = input.title.trim();
  if (!title) throw new MissionValidationError("Give the task a short name");
  if (title.length > 200) throw new MissionValidationError("Task name is too long (200 characters max)");
  const est = input.estimateMin ?? null;
  if (est !== null && (!Number.isFinite(est) || est <= 0 || est > 24 * 60)) throw new MissionValidationError("Estimate must be between 1 minute and 24 hours");
  return {
    id: input.id,
    title,
    ...(input.moduleId ? { moduleId: input.moduleId } : {}),
    estimateMin: est === null ? null : Math.round(est),
    steps: (input.steps ?? []).map((s) => s.trim()).filter(Boolean).map((text) => ({ text, done: false })),
    createdAt: now.toISOString(),
    pinned: false,
    sessions: [],
    done: false,
  };
}

/**
 * The single Next Action: the pinned task, else the oldest open task with an
 * unfinished step, else the oldest open task. Null when nothing is open.
 */
export function nextAction(tasks: readonly MissionTask[]): MissionTask | null {
  const open = tasks.filter((t) => !t.done);
  const pinned = open.find((t) => t.pinned);
  if (pinned) return pinned;
  const byAge = [...open].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  return byAge.find((t) => t.steps.some((s) => !s.done)) ?? byAge[0] ?? null;
}

/** The first unfinished step of a task: the literal next thing to do. */
export const nextStep = (t: MissionTask): string | null => t.steps.find((s) => !s.done)?.text ?? null;

/** Pins one task and unpins every other one. */
export function pinTask(tasks: readonly MissionTask[], id: string): MissionTask[] {
  return tasks.map((t) => ({ ...t, pinned: t.id === id }));
}

// ---------------------------------------------------------------------------
// Visible countdown
// ---------------------------------------------------------------------------

export interface Countdown {
  remainingMs: number;
  /** 1 → 0 as time runs out, for a shrinking bar. */
  fraction: number;
  /** Colour band: plenty, half, last 20%, over. */
  band: "plenty" | "half" | "low" | "over";
  label: string;
}

export function countdown(plannedMs: number, elapsedMs: number): Countdown {
  const remainingMs = plannedMs - elapsedMs;
  const fraction = plannedMs <= 0 ? 0 : Math.max(0, Math.min(1, remainingMs / plannedMs));
  const band = remainingMs <= 0 ? "over" : fraction <= 0.2 ? "low" : fraction <= 0.5 ? "half" : "plenty";
  const abs = Math.abs(remainingMs);
  const m = Math.floor(abs / 60_000);
  const s = Math.floor((abs % 60_000) / 1000);
  const clock = `${m}:${String(s).padStart(2, "0")}`;
  return { remainingMs, fraction, band, label: remainingMs < 0 ? `+${clock} over` : clock };
}

// ---------------------------------------------------------------------------
// Estimate vs actual (time-estimation training)
// ---------------------------------------------------------------------------

export interface EstimateStats {
  /** Sessions that had an estimate. */
  count: number;
  /** Median of actual/estimate; 1.0 is perfect, 2.0 means tasks take twice as long. */
  medianRatio: number | null;
  /** Suggested multiplier for the next estimate (median ratio, clamped 0.5–4). */
  suggestedFactor: number | null;
  /** Ratios of the last 10 estimated sessions, oldest first, for a trend line. */
  recentRatios: number[];
}

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export function estimateStats(tasks: readonly MissionTask[]): EstimateStats {
  const sessions = tasks
    .flatMap((t) => t.sessions)
    .filter((s) => s.estimateMin !== null && s.estimateMin > 0 && s.actualMin > 0 && s.kind === "timed")
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const ratios = sessions.map((s) => s.actualMin / s.estimateMin!);
  const m = median(ratios);
  return {
    count: ratios.length,
    medianRatio: m,
    suggestedFactor: m === null ? null : Math.min(4, Math.max(0.5, Math.round(m * 10) / 10)),
    recentRatios: ratios.slice(-10),
  };
}

// ---------------------------------------------------------------------------
// Soft streaks: "5 of the last 7 days" — never resets to zero, never shames
// ---------------------------------------------------------------------------

/** Local calendar day key YYYY-MM-DD for a date, using the given UTC offset in minutes. */
export function dayKey(d: Date, tzOffsetMin: number): string {
  return new Date(d.getTime() - tzOffsetMin * 60_000).toISOString().slice(0, 10);
}

export interface SoftStreak {
  activeDays: number;
  windowDays: number;
  /** One flag per day, oldest first, today last. */
  days: { key: string; active: boolean }[];
  message: string;
}

export function softStreak(activityDates: readonly Date[], today: Date, tzOffsetMin: number, windowDays = 7): SoftStreak {
  const active = new Set(activityDates.map((d) => dayKey(d, tzOffsetMin)));
  const days: SoftStreak["days"] = [];
  for (let i = windowDays - 1; i >= 0; i--) {
    const key = dayKey(new Date(today.getTime() - i * 86_400_000), tzOffsetMin);
    days.push({ key, active: active.has(key) });
  }
  const n = days.filter((d) => d.active).length;
  const message =
    n === 0
      ? "A fresh start: any small session today counts."
      : n === windowDays
        ? `Every day this week. Rest days are allowed too.`
        : `${n} of the last ${windowDays} days. Nice.`;
  return { activeDays: n, windowDays, days, message };
}

// ---------------------------------------------------------------------------
// If–then plans ("If it's 21:00, then open Putnam A1")
// ---------------------------------------------------------------------------

export interface IfThenPlan {
  id: string;
  /** Local time "HH:MM". */
  time: string;
  /** 0 = Sunday … 6 = Saturday; empty = every day. */
  weekdays: number[];
  action: string;
  moduleId?: string;
  enabled: boolean;
  /** Local day key on which this plan was last shown, so it prompts once a day. */
  lastPromptedDay: string | null;
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function validatePlan(p: Pick<IfThenPlan, "time" | "action" | "weekdays">): string[] {
  const errs: string[] = [];
  if (!TIME_RE.test(p.time)) errs.push("Time must be HH:MM (24-hour)");
  if (!p.action.trim()) errs.push("Say what you will do");
  if (p.action.length > 200) errs.push("Action is too long");
  if (p.weekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) errs.push("Invalid weekday");
  return errs;
}

/**
 * Plans to prompt now: enabled, scheduled today, time reached within the last
 * `graceMin` minutes, and not already shown today. `local` is the user's local
 * wall time expressed as a Date whose UTC fields hold local values.
 */
export function plansToPrompt(plans: readonly IfThenPlan[], localNow: { dayKey: string; weekday: number; minutes: number }, graceMin = 60): IfThenPlan[] {
  return plans.filter((p) => {
    if (!p.enabled || p.lastPromptedDay === localNow.dayKey) return false;
    if (p.weekdays.length > 0 && !p.weekdays.includes(localNow.weekday)) return false;
    const m = TIME_RE.exec(p.time);
    if (!m) return false;
    const at = Number(m[1]) * 60 + Number(m[2]);
    return localNow.minutes >= at && localNow.minutes - at <= graceMin;
  });
}

/** Local clock parts from a real Date, kept separate so plansToPrompt stays pure. */
export function localParts(d: Date): { dayKey: string; weekday: number; minutes: number } {
  return { dayKey: dayKey(d, d.getTimezoneOffset()), weekday: d.getDay(), minutes: d.getHours() * 60 + d.getMinutes() };
}
