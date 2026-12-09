import { describe, expect, it } from "vitest";
import { MemoryPutnamStore } from "./putnam-store";
import { EMPTY_PUTNAM_DRAFT, editWorkspace, emptyWorkspace, putnamFromDraft } from "./putnam";

describe("MemoryPutnamStore", () => {
  it("upserts problems and one workspace per problem, returning isolated copies", async () => {
    const s = new MemoryPutnamStore();
    const res = putnamFromDraft({ ...EMPTY_PUTNAM_DRAFT, year: "2020", label: "A1" }, "p1", new Date("2026-01-01"));
    if (!res.ok) throw new Error();
    await s.saveProblem(res.problem);
    expect(await s.listProblems()).toHaveLength(1);

    expect(await s.getWorkspace("p1")).toBeNull();
    await s.saveWorkspace(editWorkspace(emptyWorkspace("p1"), "draft", "one", new Date()));
    await s.saveWorkspace(editWorkspace(emptyWorkspace("p1"), "draft", "two", new Date()));
    const w = await s.getWorkspace("p1");
    expect(w?.draft).toBe("two");
    w!.draft = "mutated";
    expect((await s.getWorkspace("p1"))?.draft).toBe("two");
    expect(await s.listWorkspaces()).toHaveLength(1);
    expect(s.backend.persistent).toBe(false);
  });
});
