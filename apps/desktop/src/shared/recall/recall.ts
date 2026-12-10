/**
 * Recall Engine: one spaced-repetition queue shared by every module (IDEA C-01).
 *
 * Scheduling is delegated to ts-fsrs (MIT). This file adapts it to Captain's rules:
 *  - Pure: time is always passed in (D-019); nothing reads a clock.
 *  - Deterministic: fuzzing is off, so the same history gives the same schedule.
 *  - Items are plain JSON (dates as ISO strings) so they persist unchanged.
 */
import { createEmptyCard, fsrs, generatorParameters, Rating, type Card, type Grade } from "ts-fsrs";

/** Where an item came from; shown to the user. */
export interface RecallSource {
  moduleId: string;
  /** Module-specific reference (problem id, drill text, word…). */
  ref: string;
}

/** Plain-JSON copy of a ts-fsrs Card. */
export interface CardState {
  due: string;
  stability: number;
  difficulty: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  /** 0 new, 1 learning, 2 review, 3 relearning (ts-fsrs State). */
  state: 0 | 1 | 2 | 3;
  lastReview: string | null;
}

export type Grade4 = "again" | "hard" | "good" | "easy";
export const GRADES: readonly Grade4[] = ["again", "hard", "good", "easy"];

export interface ReviewLogEntry {
  at: string;
  grade: Grade4;
  wasDue: string;
}

export interface RecallItem {
  /** Stable id; adding the same id twice is a no-op. */
  id: string;
  source: RecallSource;
  front: string;
  back: string;
  note?: string;
  tags: string[];
  createdAt: string;
  card: CardState;
  log: ReviewLogEntry[];
  suspended: boolean;
}

export interface NewRecallItem {
  id: string;
  source: RecallSource;
  front: string;
  back: string;
  note?: string;
  tags?: string[];
}

const GRADE_TO_RATING: Record<Grade4, Grade> = {
  again: Rating.Again as Grade,
  hard: Rating.Hard as Grade,
  good: Rating.Good as Grade,
  easy: Rating.Easy as Grade,
};

const scheduler = fsrs(generatorParameters({ enable_fuzz: false }));

function toCardState(c: Card): CardState {
  return {
    due: c.due.toISOString(),
    stability: c.stability,
    difficulty: c.difficulty,
    scheduledDays: c.scheduled_days,
    learningSteps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state as CardState["state"],
    lastReview: c.last_review ? c.last_review.toISOString() : null,
  };
}

function fromCardState(s: CardState): Card {
  return {
    due: new Date(s.due),
    stability: s.stability,
    difficulty: s.difficulty,
    elapsed_days: 0,
    scheduled_days: s.scheduledDays,
    learning_steps: s.learningSteps,
    reps: s.reps,
    lapses: s.lapses,
    state: s.state,
    last_review: s.lastReview ? new Date(s.lastReview) : undefined,
  } as Card;
}

export class RecallValidationError extends Error {}

export function createRecallItem(input: NewRecallItem, now: Date): RecallItem {
  const front = input.front.trim();
  const back = input.back.trim();
  if (!input.id.trim()) throw new RecallValidationError("Item id is required");
  if (!front) throw new RecallValidationError("Front text is required");
  if (!back) throw new RecallValidationError("Back text is required");
  if (front.length > 2000 || back.length > 4000) throw new RecallValidationError("Card text is too long");
  const note = input.note?.trim();
  return {
    id: input.id,
    source: { ...input.source },
    front,
    back,
    ...(note ? { note } : {}),
    tags: [...new Set((input.tags ?? []).map((t) => t.trim()).filter(Boolean))],
    createdAt: now.toISOString(),
    card: toCardState(createEmptyCard(now)),
    log: [],
    suspended: false,
  };
}

/** Applies one review. Returns a new item; the input is never mutated. */
export function reviewItem(item: RecallItem, grade: Grade4, now: Date): RecallItem {
  const result = scheduler.next(fromCardState(item.card), now, GRADE_TO_RATING[grade]);
  return {
    ...item,
    card: toCardState(result.card),
    log: [...item.log, { at: now.toISOString(), grade, wasDue: item.card.due }],
  };
}

/** What each button would schedule, for "Good · 3d" style labels. */
export function previewIntervals(item: RecallItem, now: Date): Record<Grade4, string> {
  const out = {} as Record<Grade4, string>;
  for (const g of GRADES) {
    const next = scheduler.next(fromCardState(item.card), now, GRADE_TO_RATING[g]);
    out[g] = formatInterval(next.card.due.getTime() - now.getTime());
  }
  return out;
}

export function formatInterval(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60_000));
  if (min < 60) return `${Math.max(1, min)}m`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  if (d < 31) return `${d}d`;
  const mo = Math.round(d / 30);
  return mo < 12 ? `${mo}mo` : `${(d / 365).toFixed(1)}y`;
}

export const isDue = (item: RecallItem, now: Date): boolean =>
  !item.suspended && new Date(item.card.due).getTime() <= now.getTime();

/** Due items, most overdue first; ties broken by id for a stable order. */
export function dueItems(items: readonly RecallItem[], now: Date, limit = Infinity): RecallItem[] {
  return items
    .filter((i) => isDue(i, now))
    .sort((a, b) => a.card.due.localeCompare(b.card.due) || a.id.localeCompare(b.id))
    .slice(0, limit);
}

export interface RecallStats {
  total: number;
  due: number;
  new: number;
  learning: number;
  review: number;
  suspended: number;
  reviewedToday: number;
}

/** `dayStart` is local midnight, passed in so the function stays pure. */
export function recallStats(items: readonly RecallItem[], now: Date, dayStart: Date): RecallStats {
  const s: RecallStats = { total: items.length, due: 0, new: 0, learning: 0, review: 0, suspended: 0, reviewedToday: 0 };
  const since = dayStart.toISOString();
  for (const i of items) {
    if (i.suspended) s.suspended++;
    else if (isDue(i, now)) s.due++;
    if (i.card.state === 0) s.new++;
    else if (i.card.state === 2) s.review++;
    else s.learning++;
    s.reviewedToday += i.log.filter((l) => l.at >= since).length;
  }
  return s;
}
