import { describe, expect, it } from "vitest";
import { parseCodeforcesFileText } from "./codeforces-import";
import { genericHintSource } from "./hint-sources";
import { OPEN_R1_COUNT, OPEN_R1_LICENSE, loadOpenR1Pack, normalizeCfMath, parseOpenR1Rows } from "./open-r1";

describe("open-r1/codeforces offline pack & parser", () => {
  it("normalizes triple-dollar Codeforces inline math to KaTeX delimiters", () => {
    expect(normalizeCfMath("Solve for $$$1 \\le n \\le 10^5$$$ in $$$O(n)$$$.")).toBe(
      "Solve for $1 \\le n \\le 10^5$ in $O(n)$.",
    );
  });

  it("loads the entire 468-problem offline pack with statements, samples, and editorials", async () => {
    let seq = 0;
    const problems = await loadOpenR1Pack(new Date("2026-12-09T00:00:00Z"), () => `id-${++seq}`);
    expect(problems.length).toBe(OPEN_R1_COUNT);
    expect(problems[0]).toMatchObject({
      source: "codeforces",
      origin: "open-r1-pack",
      license: OPEN_R1_LICENSE,
    });
    expect(problems.every((p) => !!p.url && !!p.statement)).toBe(true);
    expect(problems.filter((p) => (p.examples?.length ?? 0) > 0).length).toBeGreaterThan(450);

    const withEditorial = problems.find((p) => !!p.editorial)!;
    expect(withEditorial).toBeDefined();
    const h5 = genericHintSource.hintFor(withEditorial, 5);
    const h6 = genericHintSource.hintFor(withEditorial, 6);
    expect(h5?.provenance).toMatchObject({ kind: "editorial" });
    expect(h6?.provenance).toMatchObject({ kind: "editorial" });
    expect(h6?.text).toContain(normalizeCfMath(withEditorial.editorial!));
  });

  it("parses raw Hugging Face rows and JSONL exports cleanly", () => {
    const line1 = JSON.stringify({
      row: {
        contest_id: "2063",
        index: "B",
        title: "Subsequence Update",
        rating: 1100,
        tags: ["greedy", "sortings"],
        description: "Find the min sum for $$$n$$$.",
        examples: [{ input: "1\n", output: "1\n" }],
        editorial: "Sort both halves and pick minimum elements.",
      },
    });
    const parsed = parseCodeforcesFileText(`${line1}\n`, new Date("2026-12-09T00:00:00Z"), () => "r1");
    expect(parsed.problems).toHaveLength(1);
    expect(parsed.problems[0]).toMatchObject({
      sourceId: "2063B",
      title: "Subsequence Update",
      sourceRating: 1100,
      origin: "open-r1-file",
      topics: ["greedy", "sorting"],
    });

    const bad = parseOpenR1Rows([{ id: "invalid" }, "not-an-object"], "open-r1-file", new Date(), () => "x");
    expect(bad.problems).toEqual([]);
    expect(bad.skipped).toHaveLength(2);
  });
});
