/**
 * Math & Quantitative Reasoning Gym — arithmetic drill engine (doc 03 §04).
 *
 * Requirements this file satisfies:
 *  - Starts instantly, with no AI or network dependency.
 *  - Deterministic: problem i of a round is a pure function of (seed, settings, i),
 *    so any round can be replayed exactly from its saved seed + settings.
 *  - Scoring and timing are pure functions of the input events and timestamps
 *    (time is always passed in; the engine never reads a clock).
 *
 * Zetamac-style defaults: addition (2–100)+(2–100), subtraction is addition in
 * reverse, multiplication (2–12)×(2–100), division is multiplication in reverse.
 */

import { mulberry32, newSeed } from "../../shared/random";

export type Operator = "+" | "-" | "×" | "÷";
export const OPERATORS: readonly Operator[] = ["+", "-", "×", "÷"];

/** Inclusive integer range. */
export interface Range {
  min: number;
  max: number;
}

/**
 * speed:    Zetamac behaviour. The answer is accepted the moment it is typed
 *           correctly; wrong answers are never recorded.
 * accuracy: Enter submits. Wrong answers are recorded and the round moves on.
 */
export type DrillMode = "speed" | "accuracy";

export interface DrillSettings {
  durationSeconds: number;
  mode: DrillMode;
  operators: Operator[];
  addLeft: Range;
  addRight: Range;
  mulLeft: Range;
  mulRight: Range;
}

export const ZETAMAC_DEFAULTS: DrillSettings = Object.freeze({
  durationSeconds: 120,
  mode: "speed",
  operators: [...OPERATORS],
  addLeft: { min: 2, max: 100 },
  addRight: { min: 2, max: 100 },
  mulLeft: { min: 2, max: 12 },
  mulRight: { min: 2, max: 100 },
}) as DrillSettings;

export const LIMITS = {
  minDurationSeconds: 10,
  maxDurationSeconds: 3600,
  maxOperand: 1_000_000,
} as const;

export interface Problem {
  index: number;
  operator: Operator;
  left: number;
  right: number;
  answer: number;
  text: string;
}

export interface Attempt {
  problemIndex: number;
  operator: Operator;
  text: string;
  answer: number;
  given: number | null;
  correct: boolean;
  responseMs: number;
}

export interface RoundState {
  readonly seed: number;
  readonly settings: DrillSettings;
  /**
   * Monotonic clock reading (e.g. performance.now()), NOT wall-clock time.
   * Used only for durations; the wall-clock start is supplied to toSessionRecord.
   */
  readonly startedAt: number;
  readonly endsAt: number;
  readonly current: Problem;
  /** When the current problem was first shown; basis for responseMs. */
  readonly currentShownAt: number;
  readonly attempts: readonly Attempt[];
}

// ---------------------------------------------------------------------------
// Deterministic randomness
// ---------------------------------------------------------------------------

export { mulberry32, newSeed };

function randInt(rng: () => number, r: Range): number {
  return r.min + Math.floor(rng() * (r.max - r.min + 1));
}

/** Independent stream per problem index so problems never depend on input history. */
function rngFor(seed: number, index: number): () => number {
  return mulberry32((seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0);
}

// ---------------------------------------------------------------------------
// Settings validation
// ---------------------------------------------------------------------------

function rangeErrors(name: string, r: Range, minAllowed: number): string[] {
  const errs: string[] = [];
  if (!Number.isInteger(r.min) || !Number.isInteger(r.max)) {
    errs.push(`${name}: bounds must be whole numbers`);
    return errs;
  }
  if (r.min > r.max) errs.push(`${name}: minimum is greater than maximum`);
  if (r.min < minAllowed) errs.push(`${name}: minimum must be at least ${minAllowed}`);
  if (r.max > LIMITS.maxOperand) errs.push(`${name}: maximum must be at most ${LIMITS.maxOperand}`);
  return errs;
}

/** Returns human-readable problems with the settings; empty array means valid. */
export function validateSettings(s: DrillSettings): string[] {
  const errs: string[] = [];
  if (
    !Number.isInteger(s.durationSeconds) ||
    s.durationSeconds < LIMITS.minDurationSeconds ||
    s.durationSeconds > LIMITS.maxDurationSeconds
  ) {
    errs.push(
      `Duration must be a whole number of seconds between ${LIMITS.minDurationSeconds} and ${LIMITS.maxDurationSeconds}`,
    );
  }
  if (s.mode !== "speed" && s.mode !== "accuracy") errs.push(`Unknown mode "${String(s.mode)}"`);
  if (s.operators.length === 0) errs.push("Select at least one operation");
  if (new Set(s.operators).size !== s.operators.length) errs.push("Operations must not repeat");
  for (const op of s.operators) if (!OPERATORS.includes(op)) errs.push(`Unknown operation "${op}"`);

  const usesAdd = s.operators.includes("+") || s.operators.includes("-");
  const usesMul = s.operators.includes("×") || s.operators.includes("÷");
  if (usesAdd) {
    errs.push(...rangeErrors("Addition left range", s.addLeft, 0));
    errs.push(...rangeErrors("Addition right range", s.addRight, 0));
  }
  if (usesMul) {
    // Division divides by the left factor, so it must never be zero.
    const leftMin = s.operators.includes("÷") ? 1 : 0;
    errs.push(...rangeErrors("Multiplication left range", s.mulLeft, leftMin));
    errs.push(...rangeErrors("Multiplication right range", s.mulRight, 0));
  }
  return errs;
}

// ---------------------------------------------------------------------------
// Problem generation
// ---------------------------------------------------------------------------

export function problemAt(seed: number, settings: DrillSettings, index: number): Problem {
  const rng = rngFor(seed, index);
  const ops = settings.operators;
  const operator = ops[Math.floor(rng() * ops.length)]!;
  let left: number;
  let right: number;
  let answer: number;
  switch (operator) {
    case "+": {
      left = randInt(rng, settings.addLeft);
      right = randInt(rng, settings.addRight);
      answer = left + right;
      break;
    }
    case "-": {
      const a = randInt(rng, settings.addLeft);
      const b = randInt(rng, settings.addRight);
      left = a + b;
      right = a;
      answer = b;
      break;
    }
    case "×": {
      left = randInt(rng, settings.mulLeft);
      right = randInt(rng, settings.mulRight);
      answer = left * right;
      break;
    }
    case "÷": {
      const a = randInt(rng, settings.mulLeft);
      const b = randInt(rng, settings.mulRight);
      left = a * b;
      right = a;
      answer = b;
      break;
    }
  }
  return { index, operator, left, right, answer, text: `${left} ${operator} ${right}` };
}

// ---------------------------------------------------------------------------
// Round lifecycle
// ---------------------------------------------------------------------------

export class InvalidSettingsError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid drill settings: ${problems.join("; ")}`);
  }
}

export function startRound(settings: DrillSettings, seed: number, now: number): RoundState {
  const problems = validateSettings(settings);
  if (problems.length > 0) throw new InvalidSettingsError(problems);
  const frozen: DrillSettings = structuredClone(settings);
  return {
    seed: seed >>> 0,
    settings: frozen,
    startedAt: now,
    endsAt: now + settings.durationSeconds * 1000,
    current: problemAt(seed >>> 0, frozen, 0),
    currentShownAt: now,
    attempts: [],
  };
}

export function remainingMs(state: RoundState, now: number): number {
  return Math.max(0, state.endsAt - now);
}

export function isFinished(state: RoundState, now: number): boolean {
  return now >= state.endsAt;
}

/** Strict integer parse: optional leading minus, digits only. */
export function parseAnswer(raw: string): number | null {
  const t = raw.trim();
  if (!/^-?\d{1,9}$/.test(t)) return null;
  return Number(t);
}

function advance(state: RoundState, given: number | null, now: number): RoundState {
  const p = state.current;
  const attempt: Attempt = {
    problemIndex: p.index,
    operator: p.operator,
    text: p.text,
    answer: p.answer,
    given,
    correct: given === p.answer,
    responseMs: now - state.currentShownAt,
  };
  return {
    ...state,
    attempts: [...state.attempts, attempt],
    current: problemAt(state.seed, state.settings, p.index + 1),
    currentShownAt: now,
  };
}

/**
 * Speed mode: call on every keystroke. Advances only when the typed value is
 * exactly the answer. Returns the same state object when nothing changes.
 */
export function handleInput(state: RoundState, raw: string, now: number): RoundState {
  if (state.settings.mode !== "speed" || isFinished(state, now)) return state;
  const given = parseAnswer(raw);
  return given === state.current.answer ? advance(state, given, now) : state;
}

/**
 * Accuracy mode: call on Enter. Records the attempt (right or wrong) and moves on.
 * Empty or non-numeric input is ignored so a stray Enter does not cost a problem.
 */
export function submitAnswer(state: RoundState, raw: string, now: number): RoundState {
  if (state.settings.mode !== "accuracy" || isFinished(state, now)) return state;
  const given = parseAnswer(raw);
  if (given === null) return state;
  return advance(state, given, now);
}

// ---------------------------------------------------------------------------
// Metrics
// ---------------------------------------------------------------------------

export interface OperatorStats {
  attempted: number;
  correct: number;
  /** Mean response time over correct answers; null when none. */
  meanCorrectMs: number | null;
}

export interface RoundSummary {
  score: number;
  attempted: number;
  /** correct / attempted; null when nothing was attempted. */
  accuracy: number | null;
  meanCorrectMs: number | null;
  perOperator: Record<Operator, OperatorStats>;
}

function mean(xs: number[]): number | null {
  return xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length;
}

export function summarize(state: RoundState): RoundSummary {
  const perOperator = {} as Record<Operator, OperatorStats>;
  for (const op of OPERATORS) {
    const mine = state.attempts.filter((a) => a.operator === op);
    const correct = mine.filter((a) => a.correct);
    perOperator[op] = {
      attempted: mine.length,
      correct: correct.length,
      meanCorrectMs: mean(correct.map((a) => a.responseMs)),
    };
  }
  const correct = state.attempts.filter((a) => a.correct);
  return {
    score: correct.length,
    attempted: state.attempts.length,
    accuracy: state.attempts.length === 0 ? null : correct.length / state.attempts.length,
    meanCorrectMs: mean(correct.map((a) => a.responseMs)),
    perOperator,
  };
}

/**
 * Shape of the record the storage core will persist (future `practice_sessions`
 * + `practice_attempts` tables, doc 02 §8). Seed + settings make it replayable.
 */
export interface DrillSessionRecord {
  /** Stable, deterministic ID so saving the same round twice is an idempotent upsert. */
  id: string;
  moduleId: "math-gym";
  kind: "arithmetic-drill";
  engineVersion: 1;
  seed: number;
  settings: DrillSettings;
  /** Wall-clock start, ISO 8601 UTC. */
  startedAt: string;
  durationMs: number;
  summary: RoundSummary;
  attempts: readonly Attempt[];
}

/**
 * @param wallClockStart when the round began in real time. RoundState only holds
 * monotonic readings, which cannot be converted to a date.
 */
export function toSessionRecord(state: RoundState, wallClockStart: Date): DrillSessionRecord {
  const startedAt = wallClockStart.toISOString();
  return {
    id: `drill-${startedAt}-${state.seed}`,
    moduleId: "math-gym",
    kind: "arithmetic-drill",
    engineVersion: 1,
    seed: state.seed,
    settings: state.settings,
    startedAt,
    durationMs: state.endsAt - state.startedAt,
    summary: summarize(state),
    attempts: state.attempts,
  };
}

// ---------------------------------------------------------------------------
// History comparison
// ---------------------------------------------------------------------------

/**
 * Canonical key for "same drill". Scores are only comparable between rounds
 * with identical duration, mode, operators and ranges.
 */
export function settingsKey(s: DrillSettings): string {
  const r = (x: Range) => `${x.min}-${x.max}`;
  const ops = OPERATORS.filter((o) => s.operators.includes(o)).join("");
  return [s.durationSeconds, s.mode, ops, r(s.addLeft), r(s.addRight), r(s.mulLeft), r(s.mulRight)].join("|");
}

export interface HistoryComparison {
  /** Earlier rounds with identical settings (the current record excluded). */
  comparableRounds: number;
  /** Best earlier score with identical settings; null if none. */
  previousBest: number | null;
  /** True only when beating an existing best, not on the first round. */
  isNewBest: boolean;
}

export function compareToHistory(current: DrillSessionRecord, history: readonly DrillSessionRecord[]): HistoryComparison {
  const key = settingsKey(current.settings);
  const earlier = history.filter((h) => h.id !== current.id && settingsKey(h.settings) === key);
  const previousBest = earlier.length === 0 ? null : Math.max(...earlier.map((h) => h.summary.score));
  return {
    comparableRounds: earlier.length,
    previousBest,
    isNewBest: previousBest !== null && current.summary.score > previousBest,
  };
}
