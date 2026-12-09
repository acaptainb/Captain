/**
 * Putnam tutor hints without AI (doc 03 §03 "Putnam tutor", decision D-022).
 * Levels 1–2 are diagnostic questions that apply to any problem, level 3 shows
 * the problem's own topics, level 4 gives strategy prompts for those topics.
 * Level 5 (the key idea) needs problem-specific knowledge, so this source
 * returns nothing there rather than inventing one. Level 6 links to a solution.
 */
import type { HintContent, HintLevel, LevelNames } from "../../shared/hint-ladder";
import { type PutnamProblem, putnamTopic } from "./putnam";

export const PUTNAM_LEVEL_NAMES: LevelNames = {
  1: "Understand the problem",
  2: "Diagnostic questions",
  3: "Relevant area",
  4: "Strategy prompts",
  5: "Key idea",
  6: "Full solution",
};

const ORIENTATION =
  "Restate the problem in your own words. Work out the smallest cases or a concrete example and guess the answer before trying to prove it. " +
  "Which hypotheses look essential, and what would go wrong without each one?";

const DIAGNOSTIC =
  "Is there a symmetry to exploit? Consider an extremal element (largest, smallest, first). What quantity is invariant or changes monotonically? " +
  "When does equality hold? Would a substitution or change of variables simplify the expression? What happens at the boundary cases?";

export function putnamHint(problem: PutnamProblem, level: HintLevel): HintContent | null {
  switch (level) {
    case 1:
      return { text: ORIENTATION, provenance: { kind: "generic" } };
    case 2:
      return { text: DIAGNOSTIC, provenance: { kind: "generic" } };
    case 3: {
      const labels = problem.topics.map((t) => putnamTopic(t)?.label ?? t);
      return labels.length ? { text: `Area: ${labels.join(", ")}.`, provenance: { kind: "problem-metadata", field: "topics" } } : null;
    }
    case 4: {
      const prompts = problem.topics.map((t) => putnamTopic(t)).filter((t) => t !== undefined);
      return prompts.length ? { text: prompts.map((t) => `${t.label}: ${t.prompt}`).join("\n"), provenance: { kind: "generic" } } : null;
    }
    case 5:
      return null;
    case 6:
      return problem.solutionUrl
        ? { text: "Open the solution.", url: problem.solutionUrl, provenance: { kind: "editorial-link", url: problem.solutionUrl } }
        : null;
  }
}
