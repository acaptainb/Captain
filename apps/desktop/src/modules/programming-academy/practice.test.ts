import { describe, expect, it } from "vitest";
import {
  AttemptClosedError,
  EMPTY_DRAFT,
  type AttemptRecord,
  type ProblemDraft,
  type ProblemRecord,
  codeforcesUrl,
  filterByTopics,
  findDuplicate,
  finishAttempt,
  problemFromDraft,
  problemStatus,
  safeHttpUrl,
  startAttempt,
  topicProgress,
} from "./practice";
import { EMPTY_LADDER, reveal } from "../../shared/hint-ladder";
import { elapsedMs, pauseTimer, resumeTimer, startTimer } from "../../shared/timer";

const NOW = new Date("2026-12-08T12:00:00Z");
const draft = (over: Partial<ProblemDraft>): ProblemDraft => ({ ...EMPTY_DRAFT, title: "Example", ...over });
const ok = (d: ProblemDraft, id = "p1"): ProblemRecord => {
  const r = problemFromDraft(d, id, NOW);
  if (!r.ok) throw new Error(r.errors.join("; "));
  return r.problem;
};

describe("problem drafts", () => {
  it("builds the canonical Codeforces URL from the ID", () => {
    expect(codeforcesUrl("1700b")).toBe("https://codeforces.com/problemset/problem/1700/B");
    expect(codeforcesUrl("1857D2")).toBe("https://codeforces.com/problemset/problem/1857/D2");
    expect(codeforcesUrl("abc")).toBeNull();
    const p = ok(draft({ sourceId: "1700b" }));
    expect(p).toMatchObject({ sourceId: "1700B", url: "https://codeforces.com/problemset/problem/1700/B", origin: "manual" });
  });

  it("only accepts http(s) links (no javascript: or file: URLs)", () => {
    expect(safeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(safeHttpUrl("file:///C:/secret")).toBeNull();
    expect(safeHttpUrl("not a url")).toBeNull();
    expect(safeHttpUrl(" https://cses.fi/problemset/task/1068 ")).toBe("https://cses.fi/problemset/task/1068");
    const r = problemFromDraft(draft({ source: "other", url: "javascript:alert(1)" }), "p", NOW);
    expect(r).toEqual({ ok: false, errors: ["Problem link must be an http(s) URL"] });
  });

  it("validates title, rating, Codeforces ID and topics", () => {
    const r = problemFromDraft(draft({ title: "  ", sourceRating: "12.5", sourceId: "x1", topics: ["nope"] }), "p", NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toHaveLength(4);
  });

  it("keeps source tags verbatim and separate from Captain topics", () => {
    const p = ok(draft({ sourceTags: "dp, greedy , ,dp", topics: ["dp", "dp"], sourceRating: "1500" }));
    expect(p.sourceTags).toEqual(["dp", "greedy"]);
    expect(p.topics).toEqual(["dp"]);
    expect(p.sourceRating).toBe(1500);
  });

  it("detects the same platform problem added twice", () => {
    const a = ok(draft({ sourceId: "1700B" }), "a");
    const b = ok(draft({ sourceId: "1700b" }), "b");
    const other = ok(draft({ source: "atcoder", sourceId: "1700B" }), "c");
    expect(findDuplicate(b, [a])?.id).toBe("a");
    expect(findDuplicate(other, [a])).toBeUndefined();
    expect(findDuplicate(a, [a])).toBeUndefined();
  });

  it("filters by all selected topics", () => {
    const ps = [ok(draft({ topics: ["dp", "greedy"] }), "1"), ok(draft({ topics: ["dp"] }), "2"), ok(draft({ topics: [] }), "3")];
    expect(filterByTopics(ps, []).map((p) => p.id)).toEqual(["1", "2", "3"]);
    expect(filterByTopics(ps, ["dp"]).map((p) => p.id)).toEqual(["1", "2"]);
    expect(filterByTopics(ps, ["dp", "greedy"]).map((p) => p.id)).toEqual(["1"]);
  });
});

describe("timer", () => {
  it("excludes paused time and is idempotent for repeated pause/resume", () => {
    let t = startTimer(1000);
    expect(elapsedMs(t, 4000)).toBe(3000);
    t = pauseTimer(t, 4000);
    expect(pauseTimer(t, 9000)).toBe(t);
    expect(elapsedMs(t, 100_000)).toBe(3000);
    t = resumeTimer(t, 10_000);
    expect(resumeTimer(t, 11_000)).toBe(t);
    expect(elapsedMs(t, 12_000)).toBe(5000);
  });
});

describe("attempts and progress", () => {
  const finish = (a: AttemptRecord, outcome: "solved" | "gave-up", at: number) => finishAttempt(a, outcome, at, NOW);

  it("finishing freezes working time and cannot happen twice", () => {
    const a = startAttempt("a1", "p1", 0, NOW);
    const done = finish({ ...a, timer: pauseTimer(a.timer, 5000) }, "solved", 99_999);
    expect(done).toMatchObject({ outcome: "solved", elapsedMs: 5000, endedAt: NOW.toISOString() });
    expect(() => finish(done, "gave-up", 1)).toThrow(AttemptClosedError);
  });

  it("derives problem status", () => {
    const a = startAttempt("a1", "p1", 0, NOW);
    expect(problemStatus("p1", [])).toBe("new");
    expect(problemStatus("p1", [a])).toBe("in-progress");
    expect(problemStatus("p1", [finish(a, "gave-up", 1)])).toBe("attempted");
    expect(problemStatus("p1", [finish(a, "gave-up", 1), finish({ ...a, id: "a2" }, "solved", 1)])).toBe("solved");
  });

  it("computes per-topic progress from finished attempts only", () => {
    const p1 = ok(draft({ topics: ["dp", "greedy"] }), "p1");
    const p2 = ok(draft({ topics: ["dp"] }), "p2");
    const withHints = (a: AttemptRecord, n: number): AttemptRecord => {
      let ladder = EMPTY_LADDER;
      for (let i = 0; i < n; i++) ladder = reveal(ladder, { noSpoiler: false, cooldownMs: 0 }, null, i, NOW);
      return { ...a, ladder };
    };
    const attempts = [
      finish(withHints(startAttempt("a1", "p1", 0, NOW), 2), "solved", 10_000),
      finish(startAttempt("a2", "p2", 0, NOW), "gave-up", 3_000),
      finish(startAttempt("a3", "p2", 0, NOW), "solved", 30_000),
      startAttempt("a4", "p1", 0, NOW), // in progress: ignored
    ];
    const prog = topicProgress([p1, p2], attempts);
    expect(prog.map((t) => t.topic)).toEqual(["dp", "greedy"]);
    expect(prog[0]).toEqual({ topic: "dp", problemsAttempted: 2, problemsSolved: 2, meanHints: 2 / 3, medianSolveMs: 20_000 });
    expect(prog[1]).toEqual({ topic: "greedy", problemsAttempted: 1, problemsSolved: 1, meanHints: 2, medianSolveMs: 10_000 });
  });
});
