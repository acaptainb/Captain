/**
 * Proof self-review (doc 03 §03 "Proof feedback"), without AI.
 *
 * Two parts, both honest about their limits:
 *  - Automatic text checks: math that will not render, unclosed delimiters,
 *    hand-waving phrases and leftover placeholders. They look at wording only
 *    and say nothing about whether the logic is correct.
 *  - A checklist the user ticks themselves.
 * Nothing here marks a proof as verified (doc 03: never label a proof formally verified).
 */
import { mathErrors, splitMath } from "../../shared/math-text";

export type IssueKind = "empty" | "unclosed-math" | "tex-error" | "hand-wave" | "wlog" | "placeholder";

export interface ProofIssue {
  kind: IssueKind;
  message: string;
  /** Character index in the draft, when the issue has a location. */
  at: number | null;
  excerpt: string | null;
}

const HAND_WAVE = /\b(clearly|obviously|trivially|evidently|it is (?:easy|trivial|clear|obvious) to (?:see|show|check))\b/gi;
const WLOG = /\b(wlog|without loss of generality)\b/gi;
const PLACEHOLDER = /\b(TODO|FIXME|TBD)\b|\?\?/g;

function excerptAt(text: string, at: number, len: number): string {
  const start = Math.max(0, at - 25);
  const end = Math.min(text.length, at + len + 25);
  return (start > 0 ? "…" : "") + text.slice(start, end).replace(/\s+/g, " ") + (end < text.length ? "…" : "");
}

/**
 * The draft with every math segment blanked to spaces (same length), so wording
 * checks see only prose while match positions still index into the original text.
 */
function proseOnly(text: string): string {
  let out = text;
  for (const t of splitMath(text).tokens) {
    if (t.kind !== "text") out = out.slice(0, t.start) + " ".repeat(t.end - t.start) + out.slice(t.end);
  }
  return out;
}

export function proofChecks(text: string): ProofIssue[] {
  if (!text.trim()) return [{ kind: "empty", message: "The proof is empty.", at: null, excerpt: null }];
  const issues: ProofIssue[] = [];

  const { unclosedAt } = splitMath(text);
  if (unclosedAt !== null) {
    issues.push({ kind: "unclosed-math", message: "A math delimiter is opened but never closed.", at: unclosedAt, excerpt: excerptAt(text, unclosedAt, 1) });
  }
  for (const e of mathErrors(text)) {
    issues.push({ kind: "tex-error", message: `This math does not render: ${e.message}`, at: e.start, excerpt: excerptAt(text, e.start, e.tex.length) });
  }

  const prose = proseOnly(text);
  for (const [re, kind, message] of [
    [HAND_WAVE, "hand-wave", "Possible gap: a step is asserted as obvious. Can you justify it in one line?"],
    [WLOG, "wlog", "WLOG used: say which symmetry makes this assumption harmless."],
    [PLACEHOLDER, "placeholder", "Unfinished placeholder left in the proof."],
  ] as const) {
    for (const m of prose.matchAll(re)) {
      const at = m.index ?? 0;
      issues.push({ kind, message, at, excerpt: excerptAt(text, at, m[0].length) });
    }
  }
  return issues.sort((a, b) => (a.at ?? -1) - (b.at ?? -1));
}

/** Self-review checklist; the user decides each item. */
export const PROOF_CHECKLIST = [
  { id: "defined", text: "Every symbol and variable is defined before it is used." },
  { id: "cases", text: "All cases are covered, including small and boundary cases (n = 0, 1, equality)." },
  { id: "hypotheses", text: "Every hypothesis is used. An unused hypothesis is a warning sign." },
  { id: "justified", text: "Each step follows from earlier ones or a named theorem whose conditions are checked." },
  { id: "circular", text: "The argument never assumes what it is trying to prove." },
  { id: "answer", text: "The final answer or conclusion is stated explicitly." },
  { id: "example", text: "The result was sanity-checked on a small example." },
] as const;
