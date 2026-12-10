/**
 * Hint sources. The ladder (hint-ladder.ts) enforces order/cooldown/no-spoiler;
 * a source only supplies text + provenance for a level.
 *
 * The only source available without a local model or stored editorials is the
 * generic source below. It never claims to know this problem's solution.
 * Future sources (local AI grounded in an editorial) implement the same interface.
 */
import type { HintContent, HintLevel, LevelNames } from "../../shared/hint-ladder";
import { normalizeCfMath } from "./open-r1";
import type { ProblemRecord } from "./practice";
import { getTopic } from "./taxonomy";

export const CP_LEVEL_NAMES: LevelNames = {
  1: "Tiny nudge",
  2: "Structural observation",
  3: "Relevant concept or pattern",
  4: "Technique suggestion",
  5: "State, invariant or algorithm outline",
  6: "Full explanation and implementation",
};

export interface HintSource {
  id: string;
  /** Returns null when this source has nothing honest to say at this level. */
  hintFor(problem: ProblemRecord, level: HintLevel): HintContent | null;
}

const CONSTRAINT_GUIDE =
  "Read the constraints first; they usually reveal the intended complexity. Rough guide: n ≤ 10 → permutations; n ≤ 20 → 2ⁿ / bitmasks; " +
  "n ≤ 500 → O(n³); n ≤ 5000 → O(n²); n ≤ 2·10⁵ → O(n log n); n ≤ 10⁷ → O(n); larger → O(log n) or a formula.";

const STRUCTURE_PROMPT =
  "Solve the smallest cases by hand (n = 1, 2, 3) and write the answers down. What stays invariant, what is monotone, " +
  "and can the problem be split into independent parts?";

export const genericHintSource: HintSource = {
  id: "generic",
  hintFor(problem, level) {
    switch (level) {
      case 1:
        return { text: CONSTRAINT_GUIDE, provenance: { kind: "generic" } };
      case 2:
        return { text: STRUCTURE_PROMPT, provenance: { kind: "generic" } };
      case 3: {
        const labels = problem.topics.map((t) => getTopic(t)?.label ?? t);
        if (labels.length) return { text: `This problem is tagged: ${labels.join(", ")}.`, provenance: { kind: "problem-metadata", field: "topics" } };
        if (problem.sourceTags.length) {
          return { text: `Source tags: ${problem.sourceTags.join(", ")}.`, provenance: { kind: "problem-metadata", field: "source tags" } };
        }
        return null;
      }
      case 4: {
        const techniques = problem.topics.map((t) => getTopic(t)).filter((t) => t?.technique);
        if (!techniques.length) return null;
        return {
          text: techniques.map((t) => `${t!.label}: ${t!.technique}`).join("\n"),
          provenance: { kind: "generic" },
        };
      }
      case 5: {
        if (!problem.editorial) {
          // An outline needs knowledge of this specific problem; generic text would be dishonest.
          return null;
        }
        const firstPara = normalizeCfMath(problem.editorial)
          .split(/\n{2,}/)
          .map((p) => p.trim())
          .find((p) => p.length > 0);
        if (!firstPara) return null;
        const snippet = firstPara.length > 420 ? `${firstPara.slice(0, 417)}…` : firstPara;
        return {
          text: snippet,
          provenance: { kind: "editorial", sourceId: problem.sourceId ?? problem.id, passageRef: "Opening observation (open-r1/codeforces)" },
        };
      }
      case 6:
        if (problem.editorial) {
          return {
            text: normalizeCfMath(problem.editorial),
            url: problem.editorialUrl ?? undefined,
            provenance: { kind: "editorial", sourceId: problem.sourceId ?? problem.id, passageRef: "Editorial (open-r1/codeforces, CC-BY-4.0)" },
          };
        }
        return problem.editorialUrl
          ? { text: "Open the editorial for the full solution.", url: problem.editorialUrl, provenance: { kind: "editorial-link", url: problem.editorialUrl } }
          : null;
    }
  },
};
