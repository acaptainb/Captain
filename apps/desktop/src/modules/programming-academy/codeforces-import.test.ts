import { describe, expect, it } from "vitest";
import { CodeforcesFileError, IMPORT_LIMITS, parseCodeforcesFileText, parseCodeforcesProblemset, planImport, summarizeSkipped } from "./codeforces-import";
import { EMPTY_DRAFT, problemFromDraft } from "./practice";
import { EMPTY_QUERY, paginate, parseRatingBound, queryProblems } from "./problem-query";

const NOW = new Date("2026-12-08T12:00:00Z");
let n = 0;
const ids = () => `id${++n}`;

/** Shape of the documented problemset.problems response; names are synthetic. */
const response = (problems: unknown[], problemStatistics: unknown[] = []) => ({ status: "OK", result: { problems, problemStatistics } });
const cf = (contestId: unknown, index: unknown, extra: Record<string, unknown> = {}) => ({ contestId, index, name: `Sample ${contestId}${index}`, type: "PROGRAMMING", tags: [], ...extra });

describe("parseCodeforcesProblemset", () => {
  it("maps metadata, tags, rating, solved count and canonical URL", () => {
    const { problems, skipped } = parseCodeforcesProblemset(
      response(
        [cf(2001, "b", { rating: 1400, tags: ["greedy", "data structures", "greedy", 7] }), cf(2001, "A")],
        [{ contestId: 2001, index: "B", solvedCount: 1234 }],
      ),
      NOW,
      ids,
    );
    expect(skipped).toEqual([]);
    expect(problems[0]).toMatchObject({
      source: "codeforces",
      sourceId: "2001B",
      title: "Sample 2001b",
      url: "https://codeforces.com/problemset/problem/2001/B",
      sourceTags: ["greedy", "data structures"],
      topics: ["greedy"],
      sourceRating: 1400,
      sourceSolvedCount: 1234,
      origin: "codeforces-file",
      editorialUrl: null,
      addedAt: NOW.toISOString(),
    });
    expect(problems[1]).toMatchObject({ sourceId: "2001A", sourceRating: null, sourceSolvedCount: null, topics: [] });
  });

  it("accepts the bare result object as well as the full response", () => {
    expect(parseCodeforcesProblemset({ problems: [cf(1, "A")] }, NOW, ids).problems).toHaveLength(1);
  });

  it("skips bad entries with reasons instead of failing the import", () => {
    const { problems, skipped } = parseCodeforcesProblemset(
      response([
        cf(1, "A"),
        "junk",
        { index: "A", name: "No contest", tags: [] },
        cf(1, "A"),
        cf(1, "ZZ9"),
        cf(2, "B", { name: "   " }),
        cf(3, "C", { name: "x".repeat(IMPORT_LIMITS.maxTitleChars + 1) }),
        cf(4, "D", { rating: -5 }),
      ]),
      NOW,
      ids,
    );
    expect(problems.map((p) => p.sourceId)).toEqual(["1A", "4D"]);
    expect(problems[1]!.sourceRating).toBeNull();
    expect(skipped.map((s) => s.reason)).toEqual([
      "not an object",
      "no contest ID (not in the main problemset)",
      "listed twice in the file",
      "unrecognised contest ID or problem index",
      "missing name",
      "name too long",
    ]);
    expect(summarizeSkipped([...skipped, { key: "9Z", reason: "missing name" }])[0]).toEqual({ reason: "missing name", count: 2, examples: ["2B", "9Z"] });
  });

  it("rejects files that are not a usable response", () => {
    expect(() => parseCodeforcesFileText("{not json", NOW, ids)).toThrow(CodeforcesFileError);
    expect(() => parseCodeforcesProblemset([], NOW, ids)).toThrow(/expected a JSON object/);
    expect(() => parseCodeforcesProblemset({ status: "FAILED", comment: "Call limit exceeded" }, NOW, ids)).toThrow(/failed request.*Call limit exceeded/);
    expect(() => parseCodeforcesProblemset({ status: "OK", result: { contests: [] } }, NOW, ids)).toThrow(/problemset.problems/);
    const tooMany = new Array(IMPORT_LIMITS.maxProblems + 1).fill(null);
    expect(() => parseCodeforcesProblemset(response(tooMany), NOW, ids)).toThrow(/limit is 50000/);
  });
});

describe("planImport", () => {
  it("never re-adds or overwrites problems already in the list", () => {
    const manual = problemFromDraft({ ...EMPTY_DRAFT, title: "Mine", sourceId: "1a" }, "m1", NOW);
    if (!manual.ok) throw new Error();
    const parsed = parseCodeforcesProblemset(response([cf(1, "A"), cf(1, "B")]), NOW, ids).problems;
    const plan = planImport(parsed, [manual.problem]);
    expect(plan.toAdd.map((p) => p.sourceId)).toEqual(["1B"]);
    expect(plan.alreadyPresent).toBe(1);
    expect(planImport(parsed, [...parsed]).toAdd).toEqual([]);
  });

  it("plans a large import quickly", () => {
    const many = Array.from({ length: 10_000 }, (_, i) => cf(1000 + Math.floor(i / 5), "ABCDE"[i % 5]));
    const parsed = parseCodeforcesProblemset(response(many), NOW, ids).problems;
    const t0 = performance.now();
    expect(planImport(parsed, parsed.slice(0, 5000)).toAdd).toHaveLength(5000);
    expect(performance.now() - t0).toBeLessThan(200);
  });
});

describe("problem list queries", () => {
  const parsed = parseCodeforcesProblemset(
    response([cf(10, "A", { rating: 800, tags: ["dp"] }), cf(10, "B", { rating: 1600, tags: ["dp", "greedy"] }), cf(11, "A", { name: "Graph Walk" })]),
    NOW,
    ids,
  ).problems;

  it("searches title and ID, filters topics and rating; unrated never matches a rating filter", () => {
    const ids_ = (q: Partial<typeof EMPTY_QUERY>) => queryProblems(parsed, { ...EMPTY_QUERY, ...q }).map((p) => p.sourceId);
    expect(ids_({})).toEqual(["10A", "10B", "11A"]);
    expect(ids_({ text: "graph" })).toEqual(["11A"]);
    expect(ids_({ text: "10b" })).toEqual(["10B"]);
    expect(ids_({ topics: ["dp", "greedy"] })).toEqual(["10B"]);
    expect(ids_({ minRating: 1000 })).toEqual(["10B"]);
    expect(ids_({ maxRating: 1000 })).toEqual(["10A"]);
  });

  it("paginates with clamping", () => {
    const items = Array.from({ length: 120 }, (_, i) => i);
    expect(paginate(items, 0, 50)).toMatchObject({ page: 0, pageCount: 3, total: 120 });
    expect(paginate(items, 2, 50).items).toEqual(items.slice(100));
    expect(paginate(items, 99, 50).page).toBe(2);
    expect(paginate([], 5, 50)).toEqual({ items: [], page: 0, pageCount: 1, total: 0 });
  });

  it("parses rating bounds leniently", () => {
    expect(parseRatingBound(" 1200 ")).toBe(1200);
    expect(parseRatingBound("")).toBeNull();
    expect(parseRatingBound("12a")).toBeNull();
  });
});
