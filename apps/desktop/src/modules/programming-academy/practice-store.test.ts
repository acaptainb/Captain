import { describe, expect, it } from "vitest";
import { MemoryPracticeStore } from "./practice-store";
import { EMPTY_DRAFT, problemFromDraft, startAttempt } from "./practice";

describe("MemoryPracticeStore", () => {
  it("upserts problems and attempts and returns isolated copies", async () => {
    const s = new MemoryPracticeStore();
    const r = problemFromDraft({ ...EMPTY_DRAFT, title: "A" }, "p1", new Date(0));
    if (!r.ok) throw new Error();
    await s.saveProblem(r.problem);
    await s.saveProblem({ ...r.problem, title: "A2" });
    expect((await s.listProblems()).map((p) => p.title)).toEqual(["A2"]);

    const a1 = startAttempt("a1", "p1", 0, new Date("2026-12-08T10:00:00Z"));
    const a2 = startAttempt("a2", "p1", 0, new Date("2026-12-08T11:00:00Z"));
    await s.saveAttempt(a1);
    await s.saveAttempt(a2);
    await s.saveAttempt({ ...a1, notes: "edited" });
    const list = await s.listAttempts();
    expect(list.map((a) => a.id)).toEqual(["a2", "a1"]);
    expect(list[1]!.notes).toBe("edited");
    list[1]!.notes = "mutated";
    expect((await s.listAttempts())[1]!.notes).toBe("edited");
    expect(s.backend.persistent).toBe(false);
  });
});
