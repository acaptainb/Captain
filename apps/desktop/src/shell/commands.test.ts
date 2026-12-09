import { describe, expect, it } from "vitest";
import { type Command, filterCommands, matchScore } from "./commands";

const cmd = (title: string, keywords?: string[]): Command => ({ id: title, title, keywords, run: () => {} });
const titles = (cs: Command[]) => cs.map((c) => c.title);

describe("command palette matching", () => {
  const all = [
    cmd("Go to Home"),
    cmd("Open Math & Quant Reasoning Gym", ["zetamac", "arithmetic"]),
    cmd("Open MINDSCAPE"),
    cmd("Open Reading Environment"),
    cmd("Show Diagnostics"),
  ];

  it("returns everything, in order, for an empty or blank query", () => {
    expect(titles(filterCommands(all, ""))).toEqual(titles(all));
    expect(titles(filterCommands(all, "   "))).toEqual(titles(all));
  });

  it("is case-insensitive and ranks prefix > word-start > substring > fuzzy", () => {
    expect(matchScore(cmd("Show Diagnostics"), "SHOW")).toBe(4);
    expect(matchScore(cmd("Show Diagnostics"), "diag")).toBe(3);
    expect(matchScore(cmd("Show Diagnostics"), "agnos")).toBe(2);
    expect(matchScore(cmd("Show Diagnostics"), "sdgs")).toBe(1);
    expect(matchScore(cmd("Show Diagnostics"), "xyz")).toBeNull();
  });

  it("matches keywords", () => {
    expect(titles(filterCommands(all, "zetamac"))).toEqual(["Open Math & Quant Reasoning Gym"]);
  });

  it("puts better matches first", () => {
    expect(titles(filterCommands(all, "m"))[0]).toBe("Open Math & Quant Reasoning Gym");
    expect(titles(filterCommands(all, "mind"))).toEqual(["Open MINDSCAPE"]);
  });

  it("returns nothing when nothing matches", () => {
    expect(filterCommands(all, "qqqq")).toEqual([]);
  });
});
