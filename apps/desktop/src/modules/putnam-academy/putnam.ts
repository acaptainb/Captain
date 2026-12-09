/**
 * Putnam Mathematics Academy records (doc 03 §03, sprint item 9).
 *
 * Rights (doc 04 §9): Captain ships no Putnam problem texts. The user enters a
 * problem's year/label/topics and links to the official MAA archive; a statement
 * may be pasted for private study and is marked as user-provided.
 */
import { EMPTY_LADDER, type LadderState } from "../../shared/hint-ladder";
import type { TimerState } from "../../shared/timer";
import { safeHttpUrl } from "../../shared/urls";

export const PUTNAM_TOPICS = [
  { id: "algebra", label: "Algebra", prompt: "Polynomials: think about roots, Vieta's formulas, factorisation and degree. Try writing the expression as a polynomial in one variable." },
  { id: "number-theory", label: "Number theory", prompt: "Work modulo small primes or prime powers; look at p-adic valuations, gcds and orders. Small cases often reveal the residue pattern." },
  { id: "combinatorics", label: "Combinatorics", prompt: "Count the same thing two ways, look for a bijection, or apply the pigeonhole principle. Recursion on n often helps." },
  { id: "geometry", label: "Geometry", prompt: "Choose coordinates, vectors or complex numbers that make the configuration symmetric; check whether a transformation (reflection, inversion) simplifies it." },
  { id: "probability", label: "Probability", prompt: "Use linearity of expectation with indicator variables, and look for a symmetry that makes outcomes equally likely." },
  { id: "analysis", label: "Analysis", prompt: "Consider the intermediate and mean value theorems, monotonicity, compactness, and comparing sums with integrals." },
  { id: "inequalities", label: "Inequalities", prompt: "Find where equality holds first. Then consider AM–GM, Cauchy–Schwarz, convexity (Jensen) or a smoothing argument." },
  { id: "functional-equations", label: "Functional equations", prompt: "Substitute special values (0, 1, x = y, y = −x), swap variables, and test whether f must be injective, surjective or monotone." },
  { id: "sequences-series", label: "Sequences and series", prompt: "Compute the first terms, guess a closed form or invariant, and prove it by induction; for convergence, bound or telescope." },
  { id: "linear-algebra", label: "Linear algebra", prompt: "Think about eigenvalues, trace, determinant, rank and the characteristic polynomial; small matrices (2×2) often reveal the structure." },
  { id: "discrete-math", label: "Discrete mathematics", prompt: "Model it as a graph or game; look for an invariant or monovariant, and try strong induction." },
] as const;

export type PutnamTopicId = (typeof PUTNAM_TOPICS)[number]["id"];

export function putnamTopic(id: string) {
  return PUTNAM_TOPICS.find((t) => t.id === id);
}

export const FIRST_PUTNAM_YEAR = 1938;
export const OFFICIAL_ARCHIVE_URL = "https://maa.org/maa-putnam-archive/";

export interface PutnamProblem {
  id: string;
  year: number;
  exam: "A" | "B";
  number: 1 | 2 | 3 | 4 | 5 | 6;
  topics: string[];
  /** Statement pasted by the user for private study; null if only linked. */
  statement: string | null;
  /** Link to the official problem source (e.g. the MAA archive). */
  officialUrl: string | null;
  /** Link to an official or trusted solution; level 6 of the hint ladder points here. */
  solutionUrl: string | null;
  /** The user's own difficulty estimate (1–5), kept separate from any official data. */
  userDifficulty: number | null;
  addedAt: string;
}

export function problemLabel(p: Pick<PutnamProblem, "year" | "exam" | "number">): string {
  return `${p.year} ${p.exam}${p.number}`;
}

export interface PutnamDraft {
  year: string;
  label: string;
  topics: string[];
  statement: string;
  officialUrl: string;
  solutionUrl: string;
  userDifficulty: string;
}

export const EMPTY_PUTNAM_DRAFT: PutnamDraft = { year: "", label: "", topics: [], statement: "", officialUrl: "", solutionUrl: "", userDifficulty: "" };

export const MAX_STATEMENT_CHARS = 20_000;

export type PutnamDraftResult = { ok: true; problem: PutnamProblem } | { ok: false; errors: string[] };

export function putnamFromDraft(d: PutnamDraft, id: string, now: Date): PutnamDraftResult {
  const errors: string[] = [];
  const year = Number(d.year.trim());
  if (!Number.isInteger(year) || year < FIRST_PUTNAM_YEAR || year > now.getUTCFullYear()) {
    errors.push(`Year must be between ${FIRST_PUTNAM_YEAR} and ${now.getUTCFullYear()}`);
  }
  const m = /^([AB])([1-6])$/.exec(d.label.trim().toUpperCase());
  if (!m) errors.push('Problem must be A1–A6 or B1–B6 (e.g. "B3")');

  let officialUrl: string | null = null;
  if (d.officialUrl.trim()) {
    officialUrl = safeHttpUrl(d.officialUrl);
    if (!officialUrl) errors.push("Official link must be an http(s) URL");
  }
  let solutionUrl: string | null = null;
  if (d.solutionUrl.trim()) {
    solutionUrl = safeHttpUrl(d.solutionUrl);
    if (!solutionUrl) errors.push("Solution link must be an http(s) URL");
  }
  if (d.statement.length > MAX_STATEMENT_CHARS) errors.push(`Statement must be at most ${MAX_STATEMENT_CHARS} characters`);

  let userDifficulty: number | null = null;
  if (d.userDifficulty.trim()) {
    const v = Number(d.userDifficulty);
    if (!Number.isInteger(v) || v < 1 || v > 5) errors.push("Your difficulty estimate must be 1–5");
    else userDifficulty = v;
  }
  for (const t of d.topics) if (!putnamTopic(t)) errors.push(`Unknown topic "${t}"`);

  if (errors.length || !m) return { ok: false, errors };
  return {
    ok: true,
    problem: {
      id,
      year,
      exam: m[1] as "A" | "B",
      number: Number(m[2]) as PutnamProblem["number"],
      topics: [...new Set(d.topics)],
      statement: d.statement.trim() ? d.statement : null,
      officialUrl,
      solutionUrl,
      userDifficulty,
      addedAt: now.toISOString(),
    },
  };
}

export function findDuplicatePutnam(p: PutnamProblem, existing: readonly PutnamProblem[]): PutnamProblem | undefined {
  return existing.find((e) => e.id !== p.id && e.year === p.year && e.exam === p.exam && e.number === p.number);
}

/** Newest exam first, then A before B, then by number. */
export function sortProblems(ps: readonly PutnamProblem[]): PutnamProblem[] {
  return [...ps].sort((a, b) => b.year - a.year || a.exam.localeCompare(b.exam) || a.number - b.number);
}

// ---------------------------------------------------------------------------
// Proof workspace
// ---------------------------------------------------------------------------

/** Self-assessed status; Captain never claims to have verified a proof. */
export type ProofStatus = "not-started" | "working" | "proved" | "stuck";

export interface ProofVersion {
  id: string;
  savedAt: string;
  text: string;
  note: string;
}

export interface ProofWorkspace {
  problemId: string;
  draft: string;
  scratch: string;
  /** Oldest first. */
  versions: ProofVersion[];
  ladder: LadderState;
  timer: TimerState;
  status: ProofStatus;
  /** IDs of self-review checklist items the user has ticked. */
  checked: string[];
  updatedAt: string | null;
}

export function emptyWorkspace(problemId: string): ProofWorkspace {
  return {
    problemId,
    draft: "",
    scratch: "",
    versions: [],
    ladder: EMPTY_LADDER,
    timer: { accumulatedMs: 0, runningSince: null },
    status: "not-started",
    checked: [],
    updatedAt: null,
  };
}

/** Edits the proof or scratchpad. The first edit moves "not-started" to "working". */
export function editWorkspace(ws: ProofWorkspace, field: "draft" | "scratch", text: string, now: Date): ProofWorkspace {
  if (ws[field] === text) return ws;
  return { ...ws, [field]: text, status: ws.status === "not-started" ? "working" : ws.status, updatedAt: now.toISOString() };
}

/**
 * Snapshots the current draft. Returns the same object (no new version) when the
 * draft is empty, or unchanged since the last version and no note was given.
 */
export function saveVersion(ws: ProofWorkspace, id: string, note: string, now: Date): ProofWorkspace {
  const latest = ws.versions.at(-1);
  if (!ws.draft.trim()) return ws;
  if (latest && latest.text === ws.draft && !note.trim()) return ws;
  return { ...ws, versions: [...ws.versions, { id, savedAt: now.toISOString(), text: ws.draft, note: note.trim() }], updatedAt: now.toISOString() };
}

export class UnknownVersionError extends Error {}

/**
 * Replaces the draft with an earlier version. The current draft is snapshotted
 * first unless it is empty or already identical to some saved version, so
 * restoring never loses work and never duplicates a version.
 */
export function restoreVersion(ws: ProofWorkspace, versionId: string, snapshotId: string, now: Date): ProofWorkspace {
  const v = ws.versions.find((x) => x.id === versionId);
  if (!v) throw new UnknownVersionError(`No version ${versionId}`);
  const alreadySaved = ws.versions.some((x) => x.text === ws.draft);
  const saved = alreadySaved ? ws : saveVersion(ws, snapshotId, "", now);
  const withNote =
    saved === ws
      ? saved
      : { ...saved, versions: saved.versions.map((x) => (x.id === snapshotId ? { ...x, note: `Before restoring the version from ${new Date(v.savedAt).toLocaleString()}` } : x)) };
  return { ...withNote, draft: v.text, updatedAt: now.toISOString() };
}

export function toggleChecked(ws: ProofWorkspace, itemId: string): ProofWorkspace {
  const checked = ws.checked.includes(itemId) ? ws.checked.filter((c) => c !== itemId) : [...ws.checked, itemId];
  return { ...ws, checked };
}

export function statusCounts(problems: readonly PutnamProblem[], workspaces: readonly ProofWorkspace[]): Record<ProofStatus, number> {
  const byId = new Map(workspaces.map((w) => [w.problemId, w.status]));
  const counts: Record<ProofStatus, number> = { "not-started": 0, working: 0, proved: 0, stuck: 0 };
  for (const p of problems) counts[byId.get(p.id) ?? "not-started"]++;
  return counts;
}
