import { describe, expect, it } from "vitest";
import { EMPTY_LADDER } from "../../shared/hint-ladder";
import { PROOF_CHECKLIST, proofChecks } from "./proof-check";
import {
  EMPTY_PUTNAM_DRAFT,
  type PutnamDraft,
  type PutnamProblem,
  UnknownVersionError,
  editWorkspace,
  emptyWorkspace,
  findDuplicatePutnam,
  problemLabel,
  putnamFromDraft,
  restoreVersion,
  saveVersion,
  sortProblems,
  statusCounts,
  toggleChecked,
} from "./putnam";
import { PUTNAM_LEVEL_NAMES, putnamHint } from "./putnam-hints";

const r = String.raw;
const NOW = new Date("2026-12-08T12:00:00Z");
const T = (min: number) => new Date(NOW.getTime() + min * 60_000);
const draft = (over: Partial<PutnamDraft>): PutnamDraft => ({ ...EMPTY_PUTNAM_DRAFT, year: "2019", label: "A1", ...over });
const make = (over: Partial<PutnamDraft> = {}, id = "p1"): PutnamProblem => {
  const res = putnamFromDraft(draft(over), id, NOW);
  if (!res.ok) throw new Error(res.errors.join("; "));
  return res.problem;
};

describe("Putnam problem records", () => {
  it("parses year and label, normalising case", () => {
    const p = make({ label: "b3", topics: ["algebra", "algebra"], userDifficulty: "4" });
    expect(p).toMatchObject({ year: 2019, exam: "B", number: 3, topics: ["algebra"], userDifficulty: 4, statement: null });
    expect(problemLabel(p)).toBe("2019 B3");
  });

  it("rejects bad years, labels, links, difficulty and topics", () => {
    const res = putnamFromDraft(
      draft({ year: "1937", label: "C7", officialUrl: "javascript:x", solutionUrl: "file:///c:/x", userDifficulty: "9", topics: ["astrology"] }),
      "p",
      NOW,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors).toHaveLength(6);
    expect(putnamFromDraft(draft({ year: "2027" }), "p", NOW).ok).toBe(false);
    expect(putnamFromDraft(draft({ year: "2026" }), "p", NOW).ok).toBe(true);
  });

  it("keeps a pasted statement verbatim, including LaTeX", () => {
    expect(make({ statement: r`Find all $n$ with $\sum_{k=1}^n k^2$ prime.` }).statement).toBe(r`Find all $n$ with $\sum_{k=1}^n k^2$ prime.`);
  });

  it("detects duplicates and sorts newest exam first", () => {
    const a = make({ year: "2019", label: "A1" }, "a");
    const b = make({ year: "2021", label: "B2" }, "b");
    const c = make({ year: "2021", label: "A6" }, "c");
    expect(findDuplicatePutnam(make({ year: "2019", label: "a1" }, "x"), [a, b])?.id).toBe("a");
    expect(findDuplicatePutnam(a, [a])).toBeUndefined();
    expect(sortProblems([a, b, c]).map(problemLabel)).toEqual(["2021 A6", "2021 B2", "2019 A1"]);
  });
});

describe("proof workspace", () => {
  it("starts empty and paused; first edit marks it working", () => {
    const ws = emptyWorkspace("p1");
    expect(ws).toMatchObject({ status: "not-started", ladder: EMPTY_LADDER, timer: { accumulatedMs: 0, runningSince: null } });
    const edited = editWorkspace(ws, "draft", "Proof.", NOW);
    expect(edited).toMatchObject({ status: "working", draft: "Proof.", updatedAt: NOW.toISOString() });
    expect(editWorkspace(edited, "draft", "Proof.", T(1))).toBe(edited);
    expect(editWorkspace({ ...edited, status: "proved" }, "scratch", "x", NOW).status).toBe("proved");
  });

  it("saves versions, skipping empty or unchanged drafts unless a note is given", () => {
    let ws = emptyWorkspace("p1");
    expect(saveVersion(ws, "v0", "", NOW)).toBe(ws);
    ws = editWorkspace(ws, "draft", "v1 text", NOW);
    ws = saveVersion(ws, "v1", "", T(1));
    expect(saveVersion(ws, "dup", "", T(2))).toBe(ws);
    ws = saveVersion(ws, "v1b", "  milestone ", T(2));
    expect(ws.versions.map((v) => [v.id, v.note])).toEqual([
      ["v1", ""],
      ["v1b", "milestone"],
    ]);
  });

  it("restoring never loses the current draft", () => {
    let ws = editWorkspace(emptyWorkspace("p1"), "draft", "first", NOW);
    ws = saveVersion(ws, "v1", "", T(1));
    ws = editWorkspace(ws, "draft", "second, unsaved", T(2));
    ws = restoreVersion(ws, "v1", "snap", T(3));
    expect(ws.draft).toBe("first");
    expect(ws.versions.map((v) => v.text)).toEqual(["first", "second, unsaved"]);
    expect(ws.versions[1]!.note).toMatch(/^Before restoring/);
    // Restoring again when the draft already equals the latest version adds nothing.
    const again = restoreVersion(ws, "v1", "snap2", T(4));
    expect(again.versions).toHaveLength(2);
    expect(() => restoreVersion(ws, "missing", "s", NOW)).toThrow(UnknownVersionError);
  });

  it("toggles checklist items and counts statuses", () => {
    let ws = toggleChecked(emptyWorkspace("p1"), "defined");
    expect(ws.checked).toEqual(["defined"]);
    ws = toggleChecked(ws, "defined");
    expect(ws.checked).toEqual([]);
    const ps = [make({}, "p1"), make({ label: "A2" }, "p2"), make({ label: "A3" }, "p3")];
    expect(statusCounts(ps, [{ ...emptyWorkspace("p1"), status: "proved" }, { ...emptyWorkspace("p2"), status: "working" }])).toEqual({
      "not-started": 1,
      working: 1,
      proved: 1,
      stuck: 0,
    });
  });
});

describe("proof checks", () => {
  it("flags an empty proof", () => {
    expect(proofChecks("  ").map((i) => i.kind)).toEqual(["empty"]);
  });

  it("flags hand-waving, WLOG and placeholders in prose with accurate positions", () => {
    const text = "Clearly $a>0$. WLOG $a \\le b$. It is easy to see that TODO ?? holds.";
    const issues = proofChecks(text);
    expect(issues.map((i) => i.kind)).toEqual(["hand-wave", "wlog", "hand-wave", "placeholder", "placeholder"]);
    for (const i of issues) expect(text.slice(i.at!, i.at! + 2).toLowerCase()).toMatch(/^(cl|wl|it|to|\?\?)/);
  });

  it("ignores words inside math and handles \\$ in prose", () => {
    expect(proofChecks(r`Costs \$5. Then $\text{clearly } x = 1$ holds.`)).toEqual([]);
  });

  it("reports unrenderable and unclosed math", () => {
    const kinds = proofChecks(r`We have $\frac{1}{$ and then $x`).map((i) => i.kind);
    expect(kinds).toContain("tex-error");
    expect(kinds).toContain("unclosed-math");
  });

  it("passes a clean proof", () => {
    expect(proofChecks(r`Let $n \ge 1$. By induction on $n$, the sum is $\frac{n(n+1)}{2}$.`)).toEqual([]);
  });

  it("has a stable checklist", () => {
    expect(new Set(PROOF_CHECKLIST.map((c) => c.id)).size).toBe(PROOF_CHECKLIST.length);
  });
});

describe("Putnam hints", () => {
  it("gives generic diagnostic questions, then topics, then strategy prompts", () => {
    const p = make({ topics: ["inequalities", "number-theory"] });
    expect(putnamHint(p, 1)?.provenance.kind).toBe("generic");
    expect(putnamHint(p, 2)?.text).toMatch(/symmetry.*extremal.*invariant.*equality/s);
    expect(putnamHint(p, 3)).toEqual({ text: "Area: Inequalities, Number theory.", provenance: { kind: "problem-metadata", field: "topics" } });
    expect(putnamHint(p, 4)?.text).toMatch(/^Inequalities: .*\nNumber theory: /);
  });

  it("never invents a key idea, and only links a solution at level 6", () => {
    const p = make({ topics: ["algebra"], solutionUrl: "https://kskedlaya.org/putnam-archive/2019s.pdf" });
    expect(putnamHint(p, 5)).toBeNull();
    expect(putnamHint(p, 6)).toMatchObject({ url: "https://kskedlaya.org/putnam-archive/2019s.pdf", provenance: { kind: "editorial-link" } });
    expect(putnamHint(make(), 3)).toBeNull();
    expect(putnamHint(make(), 6)).toBeNull();
    expect(PUTNAM_LEVEL_NAMES[6]).toBe("Full solution");
  });
});
