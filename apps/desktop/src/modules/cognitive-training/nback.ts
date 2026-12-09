/**
 * Visual-position N-back (doc 03 §08: working memory). Pure and seeded.
 * These are training metrics for practice, not a clinical or IQ measure.
 *
 * Each trial lights one cell of a 3×3 grid. The player responds "match" when
 * the position equals the one n trials earlier.
 */
import { mulberry32 } from "../../shared/random";

export const GRID_CELLS = 9;

export interface NBackSettings {
  n: number;
  /** Scored trials (after the first n, which cannot be targets). */
  trials: number;
  /** Milliseconds per trial (stimulus + gap). */
  trialMs: number;
  /** Share of scorable trials that are matches. */
  targetRate: number;
}

export const DEFAULT_NBACK: NBackSettings = { n: 2, trials: 20, trialMs: 2500, targetRate: 0.3 };

export function validateNBack(s: NBackSettings): string[] {
  const errs: string[] = [];
  if (!Number.isInteger(s.n) || s.n < 1 || s.n > 6) errs.push("n must be 1–6");
  if (!Number.isInteger(s.trials) || s.trials < 10 || s.trials > 100) errs.push("Trials must be 10–100");
  if (!Number.isInteger(s.trialMs) || s.trialMs < 800 || s.trialMs > 5000) errs.push("Trial time must be 800–5000 ms");
  if (!(s.targetRate >= 0.1 && s.targetRate <= 0.5)) errs.push("Match rate must be 10–50%");
  return errs;
}

/**
 * Positions for n + trials steps. Exactly round(trials × targetRate) matches,
 * placed by the seed; non-match trials never repeat the position n back, so
 * there are no accidental targets.
 */
export function generateNBack(seed: number, s: NBackSettings): number[] {
  const rng = mulberry32(seed);
  const total = s.n + s.trials;
  const targetCount = Math.round(s.trials * s.targetRate);
  // Choose which scorable trials are targets (partial Fisher–Yates).
  const idx = Array.from({ length: s.trials }, (_, i) => i + s.n);
  for (let i = 0; i < targetCount; i++) {
    const j = i + Math.floor(rng() * (idx.length - i));
    [idx[i], idx[j]] = [idx[j]!, idx[i]!];
  }
  const targets = new Set(idx.slice(0, targetCount));
  const pos: number[] = [];
  for (let t = 0; t < total; t++) {
    if (targets.has(t)) pos.push(pos[t - s.n]!);
    else {
      const avoid = t >= s.n ? pos[t - s.n]! : -1;
      let p = Math.floor(rng() * (GRID_CELLS - (avoid >= 0 ? 1 : 0)));
      if (avoid >= 0 && p >= avoid) p++;
      pos.push(p);
    }
  }
  return pos;
}

export const isTarget = (pos: readonly number[], n: number, t: number) => t >= n && pos[t] === pos[t - n];

/** Trial index showing at `elapsedMs` since start; null once the session is over. */
export function trialAt(elapsedMs: number, trialMs: number, total: number): number | null {
  if (elapsedMs < 0) return 0;
  const t = Math.floor(elapsedMs / trialMs);
  return t < total ? t : null;
}

/** Response times (ms from trial onset) of "match" presses; at most one per trial. */
export type NBackResponses = Readonly<Record<number, number>>;

export function respond(responses: NBackResponses, trial: number, rtMs: number): NBackResponses {
  return trial in responses ? responses : { ...responses, [trial]: rtMs };
}

export interface NBackScore {
  hits: number;
  misses: number;
  falseAlarms: number;
  correctRejections: number;
  /** (hits + correct rejections) / scorable trials */
  accuracy: number;
  hitRate: number;
  falseAlarmRate: number;
  /** Sensitivity d′ with the log-linear correction (Hautus 1995), so 0% or 100% rates stay finite. */
  dPrime: number;
  meanHitRtMs: number | null;
  /** Suggested n for the next session. */
  nextN: number;
}

/** Inverse standard normal CDF (Acklam's rational approximation, |error| < 1.2e-9). */
export function probit(p: number): number {
  if (p <= 0 || p >= 1) throw new RangeError("probit needs 0 < p < 1");
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1);
  }
  if (p > 1 - lo) return -probit(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q) / (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1);
}

export function scoreNBack(pos: readonly number[], n: number, responses: NBackResponses): NBackScore {
  let hits = 0;
  let misses = 0;
  let falseAlarms = 0;
  let correctRejections = 0;
  const hitRts: number[] = [];
  for (let t = n; t < pos.length; t++) {
    const target = isTarget(pos, n, t);
    const pressed = t in responses;
    if (target && pressed) {
      hits++;
      hitRts.push(responses[t]!);
    } else if (target) misses++;
    else if (pressed) falseAlarms++;
    else correctRejections++;
  }
  // Presses during the first n trials (before any target is possible) count as false alarms.
  for (let t = 0; t < n; t++) if (t in responses) falseAlarms++;
  const targets = hits + misses;
  const nonTargets = falseAlarms + correctRejections;
  const hitRate = targets ? hits / targets : 0;
  const falseAlarmRate = nonTargets ? falseAlarms / nonTargets : 0;
  const dPrime = probit((hits + 0.5) / (targets + 1)) - probit((falseAlarms + 0.5) / (nonTargets + 1));
  const accuracy = (hits + correctRejections) / Math.max(1, pos.length - n);
  const nextN = accuracy >= 0.9 ? Math.min(6, n + 1) : accuracy < 0.7 ? Math.max(1, n - 1) : n;
  return {
    hits,
    misses,
    falseAlarms,
    correctRejections,
    accuracy,
    hitRate,
    falseAlarmRate,
    dPrime,
    meanHitRtMs: hitRts.length ? hitRts.reduce((a, b) => a + b, 0) / hitRts.length : null,
    nextN,
  };
}
