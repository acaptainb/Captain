/**
 * Stroop-style attention task (doc 03 §08). Pure and seeded. A colour word is
 * shown in an ink colour; the player names the INK, not the word. Training
 * metrics only, not a clinical test.
 *
 * Accessibility: the task depends on telling four inks apart, and the ink
 * cannot carry a second cue (that would give the answer away). So the inks
 * themselves were chosen with the dataviz validator: red/blue/yellow/purple
 * keep every pair ≥ 15 ΔE apart under simulated deutan, protan and tritan
 * vision on the app surface (the classic red/green pair measured only 7.4).
 * The UI still notes that colour-vision differences can affect scores.
 */
import { mulberry32 } from "../../shared/random";

export const INKS = [
  { id: "red", word: "RED", hex: "#ef4444", key: "1" },
  { id: "blue", word: "BLUE", hex: "#38bdf8", key: "2" },
  { id: "yellow", word: "YELLOW", hex: "#facc15", key: "3" },
  { id: "purple", word: "PURPLE", hex: "#a855f7", key: "4" },
] as const;
export type InkId = (typeof INKS)[number]["id"];

export interface StroopTrial {
  word: InkId;
  ink: InkId;
  congruent: boolean;
}

export interface StroopSettings {
  trials: number;
  congruentRate: number;
}

export const DEFAULT_STROOP: StroopSettings = { trials: 24, congruentRate: 0.5 };

export function validateStroop(s: StroopSettings): string[] {
  const errs: string[] = [];
  if (!Number.isInteger(s.trials) || s.trials < 8 || s.trials > 200) errs.push("Trials must be 8–200");
  if (!(s.congruentRate >= 0.2 && s.congruentRate <= 0.8)) errs.push("Matching rate must be 20–80%");
  return errs;
}

/** Exactly round(trials × congruentRate) matching trials, in seeded order. */
export function generateStroop(seed: number, s: StroopSettings): StroopTrial[] {
  const rng = mulberry32(seed);
  const pick = () => INKS[Math.floor(rng() * INKS.length)]!.id;
  const congruentCount = Math.round(s.trials * s.congruentRate);
  const kinds = Array.from({ length: s.trials }, (_, i) => i < congruentCount);
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [kinds[i], kinds[j]] = [kinds[j]!, kinds[i]!];
  }
  return kinds.map((congruent) => {
    const word = pick();
    if (congruent) return { word, ink: word, congruent };
    const others = INKS.filter((x) => x.id !== word);
    return { word, ink: others[Math.floor(rng() * others.length)]!.id, congruent };
  });
}

export interface StroopAnswer {
  answer: InkId;
  rtMs: number;
}

export interface StroopScore {
  accuracy: number;
  congruentAccuracy: number | null;
  incongruentAccuracy: number | null;
  /** Mean RT of correct answers per condition. */
  congruentRtMs: number | null;
  incongruentRtMs: number | null;
  /** Extra time on clashing trials: incongruent − congruent mean RT (correct answers only). */
  interferenceMs: number | null;
  /** Standard deviation of correct RTs: lower means steadier responding. */
  rtSdMs: number | null;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function scoreStroop(trials: readonly StroopTrial[], answers: readonly StroopAnswer[]): StroopScore {
  const rows = answers.map((a, i) => ({ t: trials[i]!, a, correct: a.answer === trials[i]!.ink }));
  const cond = (c: boolean) => rows.filter((r) => r.t.congruent === c);
  const acc = (rs: typeof rows) => (rs.length ? rs.filter((r) => r.correct).length / rs.length : null);
  const rt = (rs: typeof rows) => mean(rs.filter((r) => r.correct).map((r) => r.a.rtMs));
  const cRt = rt(cond(true));
  const iRt = rt(cond(false));
  const correctRts = rows.filter((r) => r.correct).map((r) => r.a.rtMs);
  const m = mean(correctRts);
  const sd = m !== null && correctRts.length >= 2 ? Math.sqrt(correctRts.reduce((s, x) => s + (x - m) ** 2, 0) / (correctRts.length - 1)) : null;
  return {
    accuracy: rows.length ? rows.filter((r) => r.correct).length / rows.length : 0,
    congruentAccuracy: acc(cond(true)),
    incongruentAccuracy: acc(cond(false)),
    congruentRtMs: cRt,
    incongruentRtMs: iRt,
    interferenceMs: cRt !== null && iRt !== null ? iRt - cRt : null,
    rtSdMs: sd,
  };
}
