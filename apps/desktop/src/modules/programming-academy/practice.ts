/**
 * Competitive-programming practice records (sprint item 8: "records topic,
 * attempt, timer, and hint state"). Pure functions; time is always passed in.
 */
import { EMPTY_LADDER, type LadderState } from "../../shared/hint-ladder";
import { type TimerState, pauseTimer, startTimer } from "../../shared/timer";
import { safeHttpUrl } from "../../shared/urls";
import { getTopic } from "./taxonomy";

export const SOURCES = [
  { id: "codeforces", label: "Codeforces" },
  { id: "atcoder", label: "AtCoder" },
  { id: "cses", label: "CSES" },
  { id: "kattis", label: "Kattis" },
  { id: "usaco", label: "USACO" },
  { id: "project-euler", label: "Project Euler" },
  { id: "icpc", label: "ICPC archive" },
  { id: "leetcode", label: "LeetCode" },
  { id: "other", label: "Other" },
] as const;
export type SourceId = (typeof SOURCES)[number]["id"];

/**
 * Sample input/output pair stored for offline study.
 */
export interface ProblemExample {
  input: string;
  output: string;
}

/**
 * A problem known to Captain. Official API entries keep metadata + links only;
 * CC-BY-4.0 datasets (like open-r1/codeforces) and private study notes may also
 * carry statements, sample I/O, and editorials offline.
 */
export interface ProblemRecord {
  id: string;
  source: SourceId;
  /** Platform identifier, e.g. Codeforces "1700B". */
  sourceId: string | null;
  title: string;
  url: string | null;
  editorialUrl: string | null;
  /** Tags exactly as the source/user gave them. */
  sourceTags: string[];
  /** Captain taxonomy topics. */
  topics: string[];
  /** Source-provided rating/difficulty; never overwritten by local estimates. */
  sourceRating: number | null;
  /** Source-provided number of solvers, when the source reports it. */
  sourceSolvedCount: number | null;
  /** Optional offline problem content (from CC-BY-4.0 open-r1/codeforces or user notes). */
  timeLimitSeconds?: number | null;
  memoryLimitMb?: number | null;
  statement?: string | null;
  inputFormat?: string | null;
  outputFormat?: string | null;
  interactionFormat?: string | null;
  note?: string | null;
  examples?: ProblemExample[];
  editorial?: string | null;
  license?: string | null;
  /** How the record entered Captain. */
  origin: "manual" | "codeforces-file" | "open-r1-pack" | "open-r1-file";
  addedAt: string;
}

export interface ProblemDraft {
  source: SourceId;
  sourceId: string;
  title: string;
  url: string;
  editorialUrl: string;
  sourceTags: string;
  topics: string[];
  sourceRating: string;
}

export const EMPTY_DRAFT: ProblemDraft = {
  source: "codeforces",
  sourceId: "",
  title: "",
  url: "",
  editorialUrl: "",
  sourceTags: "",
  topics: [],
  sourceRating: "",
};

export { safeHttpUrl };

/** Canonical Codeforces problem URL for IDs like "1700B" or "1857D2". */
export function codeforcesUrl(sourceId: string): string | null {
  const m = /^(\d{1,5})([A-Z]\d?)$/.exec(sourceId.trim().toUpperCase());
  return m ? `https://codeforces.com/problemset/problem/${m[1]}/${m[2]}` : null;
}

export type DraftResult = { ok: true; problem: ProblemRecord } | { ok: false; errors: string[] };

export function problemFromDraft(d: ProblemDraft, id: string, now: Date): DraftResult {
  const errors: string[] = [];
  const title = d.title.trim();
  if (!title) errors.push("Title is required");
  if (title.length > 200) errors.push("Title must be at most 200 characters");

  const sourceId = d.sourceId.trim() || null;
  if (d.source === "codeforces" && sourceId && !codeforcesUrl(sourceId)) {
    errors.push('Codeforces ID should look like "1700B" (contest number + problem index)');
  }

  let url: string | null = null;
  if (d.url.trim()) {
    url = safeHttpUrl(d.url);
    if (!url) errors.push("Problem link must be an http(s) URL");
  } else if (d.source === "codeforces" && sourceId) {
    url = codeforcesUrl(sourceId);
  }

  let editorialUrl: string | null = null;
  if (d.editorialUrl.trim()) {
    editorialUrl = safeHttpUrl(d.editorialUrl);
    if (!editorialUrl) errors.push("Editorial link must be an http(s) URL");
  }

  let sourceRating: number | null = null;
  if (d.sourceRating.trim()) {
    const r = Number(d.sourceRating);
    if (!Number.isInteger(r) || r < 0 || r > 10_000) errors.push("Rating must be a whole number between 0 and 10000");
    else sourceRating = r;
  }

  for (const t of d.topics) if (!getTopic(t)) errors.push(`Unknown topic "${t}"`);

  if (errors.length) return { ok: false, errors };
  const sourceTags = [...new Set(d.sourceTags.split(",").map((t) => t.trim()).filter(Boolean))];
  return {
    ok: true,
    problem: {
      id,
      source: d.source,
      sourceId: d.source === "codeforces" && sourceId ? sourceId.toUpperCase() : sourceId,
      title,
      url,
      editorialUrl,
      sourceTags,
      topics: [...new Set(d.topics)],
      sourceRating,
      sourceSolvedCount: null,
      origin: "manual",
      addedAt: now.toISOString(),
    },
  };
}

/** Same platform problem added twice (doc 03: deduplicate by source ID). */
export function findDuplicate(p: ProblemRecord, existing: readonly ProblemRecord[]): ProblemRecord | undefined {
  if (!p.sourceId) return undefined;
  return existing.find((e) => e.id !== p.id && e.source === p.source && e.sourceId?.toUpperCase() === p.sourceId?.toUpperCase());
}

/** Problems carrying ALL selected topics (filtering "by several topics"). */
export function filterByTopics(problems: readonly ProblemRecord[], topics: readonly string[]): ProblemRecord[] {
  return problems.filter((p) => topics.every((t) => p.topics.includes(t)));
}

// ---------------------------------------------------------------------------
// Attempts
// ---------------------------------------------------------------------------

export type AttemptOutcome = "in-progress" | "solved" | "gave-up";

export interface AttemptRecord {
  id: string;
  problemId: string;
  startedAt: string;
  endedAt: string | null;
  outcome: AttemptOutcome;
  /** Working time, pauses excluded. Updated when the attempt ends or is saved. */
  elapsedMs: number;
  timer: TimerState;
  notes: string;
  code: string;
  language: string;
  ladder: LadderState;
}

export function startAttempt(id: string, problemId: string, nowMono: number, nowWall: Date): AttemptRecord {
  return {
    id,
    problemId,
    startedAt: nowWall.toISOString(),
    endedAt: null,
    outcome: "in-progress",
    elapsedMs: 0,
    timer: startTimer(nowMono),
    notes: "",
    code: "",
    language: "cpp",
    ladder: EMPTY_LADDER,
  };
}

export class AttemptClosedError extends Error {}

export function finishAttempt(a: AttemptRecord, outcome: Exclude<AttemptOutcome, "in-progress">, nowMono: number, nowWall: Date): AttemptRecord {
  if (a.outcome !== "in-progress") throw new AttemptClosedError(`Attempt already ${a.outcome}`);
  const timer = pauseTimer(a.timer, nowMono);
  return { ...a, outcome, timer, elapsedMs: timer.accumulatedMs, endedAt: nowWall.toISOString() };
}

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------

export interface TopicProgress {
  topic: string;
  problemsAttempted: number;
  problemsSolved: number;
  /** Mean hints revealed per finished attempt; null if none finished. */
  meanHints: number | null;
  /** Median working time of solved attempts; null if none. */
  medianSolveMs: number | null;
}

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** Per-topic progress from finished attempts; topics with no attempts are omitted. */
export function topicProgress(problems: readonly ProblemRecord[], attempts: readonly AttemptRecord[]): TopicProgress[] {
  const byId = new Map(problems.map((p) => [p.id, p]));
  const finished = attempts.filter((a) => a.outcome !== "in-progress" && byId.has(a.problemId));
  const topics = new Set(finished.flatMap((a) => byId.get(a.problemId)!.topics));
  return [...topics]
    .map((topic) => {
      const mine = finished.filter((a) => byId.get(a.problemId)!.topics.includes(topic));
      const solved = mine.filter((a) => a.outcome === "solved");
      return {
        topic,
        problemsAttempted: new Set(mine.map((a) => a.problemId)).size,
        problemsSolved: new Set(solved.map((a) => a.problemId)).size,
        meanHints: mine.length ? mine.reduce((n, a) => n + a.ladder.revealed.length, 0) / mine.length : null,
        medianSolveMs: median(solved.map((a) => a.elapsedMs)),
      };
    })
    .sort((a, b) => b.problemsAttempted - a.problemsAttempted || a.topic.localeCompare(b.topic));
}

export type ProblemStatus = "new" | "in-progress" | "solved" | "attempted";

export function problemStatus(problemId: string, attempts: readonly AttemptRecord[]): ProblemStatus {
  const mine = attempts.filter((a) => a.problemId === problemId);
  if (mine.some((a) => a.outcome === "solved")) return "solved";
  if (mine.some((a) => a.outcome === "in-progress")) return "in-progress";
  return mine.length ? "attempted" : "new";
}
