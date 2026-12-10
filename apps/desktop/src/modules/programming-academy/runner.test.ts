import { describe, expect, it } from "vitest";
import { buildSampleTests, detectCpRuntimes, runCpTests } from "./runner";

describe("CP runner helpers", () => {
  it("converts problem examples cleanly and rejects execution in browser preview mode", async () => {
    expect(buildSampleTests(undefined)).toEqual([]);
    expect(buildSampleTests([{ input: "1 2\n", output: "3\n" }])).toEqual([{ input: "1 2\n", expected: "3\n" }]);
    expect(await detectCpRuntimes()).toEqual([]);
    await expect(runCpTests("python", "print(1)", [{ input: "", expected: "1" }])).rejects.toThrow(/desktop app/i);
  });
});
