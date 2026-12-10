import { describe, expect, it } from "vitest";
import { createFakeInvoke } from "../../core/records";
import { searchSourceFor } from "../../core/search";
import { buildMessages, deriveThreadTitle, exportThreadJson, MINDSCAPE_MODES, modeSpec, promoteTurnToVaultNoteDraft } from "./mindscape";
import { MemoryMindscapeStore, SqliteMindscapeStore } from "./mindscape-store";

describe("MINDSCAPE modes, isolation, and encrypted store", () => {
  it("separates fictional Scenario Studio from personal modes", () => {
    expect(modeSpec("scenario").fictional).toBe(true);
    for (const m of MINDSCAPE_MODES.filter((x) => x.id !== "scenario")) {
      expect(m.fictional).toBe(false);
    }
  });

  it("prepends the active mode system prompt, scenario world isolation, and preserves turn order", () => {
    const msgs = buildMessages("freeflow", [{ id: "1", role: "user", content: "hi" }, { id: "2", role: "assistant", content: "hey" }], "just thinking");
    expect(msgs[0]?.role).toBe("system");
    expect(msgs[0]?.content).toContain("Freeflow");
    expect(msgs.slice(1)).toEqual([
      { role: "user", content: "hi" },
      { role: "assistant", content: "hey" },
      { role: "user", content: "just thinking" },
    ]);

    const worldMsgs = buildMessages("scenario", [], "open gate", { worldName: "Alder Bay", worldBrief: "Tidal clockwork harbor" });
    expect(worldMsgs[0]?.content).toContain("Active isolated fictional world: Alder Bay");
    expect(worldMsgs[0]?.content).toContain("Tidal clockwork harbor");

    // Non-scenario modes never inject scenario world metadata even if passed.
    const companionMsgs = buildMessages("companion", [], "hi", { worldName: "Alder Bay", worldBrief: "Secret" });
    expect(companionMsgs[0]?.content).not.toContain("Alder Bay");
  });

  it("persists threads through SQLite contract without indexing them in search", async () => {
    expect(searchSourceFor("mindscape-threads")).toBeUndefined();

    for (const store of [new MemoryMindscapeStore(), new SqliteMindscapeStore(createFakeInvoke(["mindscape-threads"]))]) {
      const t1 = {
        id: "th-1",
        mode: "scenario" as const,
        title: deriveThreadTitle("scenario", "Hello", "Orbital Glass"),
        worldName: "Orbital Glass",
        worldBrief: "Zero-g glassmakers",
        turns: [{ id: "u1", role: "user" as const, content: "Scene 1" }],
        createdAt: "2026-12-10T01:00:00Z",
        updatedAt: "2026-12-10T01:00:00Z",
      };
      await store.saveThread(t1);
      const list = await store.listThreads();
      expect(list).toHaveLength(1);
      expect(list[0]?.worldName).toBe("Orbital Glass");
      expect(exportThreadJson(t1)).toContain("captain-mindscape-thread-v1");

      const draft = promoteTurnToVaultNoteDraft("scenario", "Idea about resonance", t1.title);
      expect(draft.title).toContain("[Fictional]");
      expect(draft.folder).toBe("Creative");

      await store.deleteThread("th-1");
      expect(await store.listThreads()).toHaveLength(0);
    }
  });
});
