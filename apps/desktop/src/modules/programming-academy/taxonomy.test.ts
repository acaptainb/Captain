import { describe, expect, it } from "vitest";
import { TOPICS, getTopic, mapCodeforcesTags } from "./taxonomy";
import { genericHintSource } from "./hint-sources";
import { EMPTY_DRAFT, problemFromDraft } from "./practice";

describe("taxonomy", () => {
  it("has unique kebab-case ids", () => {
    const ids = TOPICS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z][a-z0-9-]*$/);
  });

  it("maps Codeforces tags and reports the rest as unmapped", () => {
    expect(mapCodeforcesTags(["dp", "Binary Search", "data structures", "*special", "dp", " greedy "])).toEqual({
      topics: ["dp", "binary-search", "greedy"],
      unmapped: ["data structures", "*special"],
    });
    for (const t of mapCodeforcesTags(["dfs and similar", "games", "sortings"]).topics) expect(getTopic(t)).toBeDefined();
  });
});

describe("generic hint source", () => {
  const make = (over = {}) => {
    const r = problemFromDraft({ ...EMPTY_DRAFT, title: "T", ...over }, "p", new Date(0));
    if (!r.ok) throw new Error();
    return r.problem;
  };

  it("gives generic prompts at levels 1–2 for any problem", () => {
    const p = make();
    expect(genericHintSource.hintFor(p, 1)?.provenance.kind).toBe("generic");
    expect(genericHintSource.hintFor(p, 2)?.provenance.kind).toBe("generic");
  });

  it("reveals topics at level 3, technique prompts at level 4", () => {
    const p = make({ topics: ["binary-search", "greedy"] });
    expect(genericHintSource.hintFor(p, 3)).toEqual({
      text: "This problem is tagged: Binary search, Greedy.",
      provenance: { kind: "problem-metadata", field: "topics" },
    });
    expect(genericHintSource.hintFor(p, 4)?.text).toMatch(/^Binary search: .*\nGreedy: /);
  });

  it("falls back to source tags at level 3 and has nothing when there is no metadata", () => {
    expect(genericHintSource.hintFor(make({ sourceTags: "dp" }), 3)?.text).toBe("Source tags: dp.");
    expect(genericHintSource.hintFor(make(), 3)).toBeNull();
    expect(genericHintSource.hintFor(make(), 4)).toBeNull();
  });

  it("never fakes an outline, and level 6 is only an editorial link", () => {
    const p = make({ editorialUrl: "https://codeforces.com/blog/entry/1" });
    expect(genericHintSource.hintFor(p, 5)).toBeNull();
    expect(genericHintSource.hintFor(p, 6)).toMatchObject({ url: "https://codeforces.com/blog/entry/1", provenance: { kind: "editorial-link" } });
    expect(genericHintSource.hintFor(make(), 6)).toBeNull();
  });
});
