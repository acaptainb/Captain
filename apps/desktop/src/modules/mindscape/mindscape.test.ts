import { describe, expect, it } from "vitest";
import { buildMessages, MINDSCAPE_MODES, modeSpec } from "./mindscape";

describe("MINDSCAPE modes and message assembly", () => {
  it("separates fictional Scenario Studio from personal modes", () => {
    expect(modeSpec("scenario").fictional).toBe(true);
    for (const m of MINDSCAPE_MODES.filter((x) => x.id !== "scenario")) {
      expect(m.fictional).toBe(false);
    }
  });

  it("prepends the active mode system prompt and preserves turn order", () => {
    const msgs = buildMessages("freeflow", [{ id: "1", role: "user", content: "hi" }, { id: "2", role: "assistant", content: "hey" }], "just thinking");
    expect(msgs[0]?.role).toBe("system");
    expect(msgs[0]?.content).toContain("Freeflow");
    expect(msgs.slice(1)).toEqual([
      { role: "user", content: "hi" },
      { role: "assistant", content: "hey" },
      { role: "user", content: "just thinking" },
    ]);
  });
});
