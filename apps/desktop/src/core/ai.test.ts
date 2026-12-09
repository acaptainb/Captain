import { describe, expect, it } from "vitest";
import { type LocalModelInfo, OllamaTauriAiService, selectModel, UnavailableAiService } from "./ai";
import type { Invoke } from "./records";

const MODELS: LocalModelInfo[] = [
  { name: "llama3.2:3b", sizeBytes: 2_000_000_000, family: "llama", parameterSize: "3B", quantization: "Q4_K_M", modifiedAt: null },
  { name: "qwen2.5-coder:7b", sizeBytes: 4_700_000_000, family: "qwen2", parameterSize: "7B", quantization: "Q4_K_M", modifiedAt: null },
  { name: "deepseek-r1:14b", sizeBytes: 9_000_000_000, family: "qwen2", parameterSize: "14B", quantization: "Q4_K_M", modifiedAt: null },
];

describe("capability-based local model routing", () => {
  it("picks smallest for fast classification, coder for coding, strongest for reasoning, and honors pins", () => {
    expect(selectModel("fast_classification", MODELS)?.model).toBe("llama3.2:3b");
    expect(selectModel("programming_hinting", MODELS)?.model).toBe("qwen2.5-coder:7b");
    expect(selectModel("putnam_hinting", MODELS)?.model).toBe("deepseek-r1:14b");
    expect(selectModel("putnam_hinting", MODELS, "llama3.2:3b")?.model).toBe("llama3.2:3b");
    expect(selectModel("conversation_general", [])).toBeNull();
  });

  it("reports a recoverable error when Ollama is offline or has no models", async () => {
    const offline = new OllamaTauriAiService((async (cmd: string) => {
      if (cmd === "ai_status") return { available: false, provider: "ollama", endpoint: "http://127.0.0.1:11434", version: null, models: [], error: "connection refused" };
      throw new Error(`unexpected ${cmd}`);
    }) as Invoke);
    await expect(offline.chat({ capability: "conversation_general", messages: [{ role: "user", content: "hi" }] })).rejects.toThrow(/connection refused/);

    const empty = new OllamaTauriAiService((async (cmd: string) => {
      if (cmd === "ai_status") return { available: true, provider: "ollama", endpoint: "http://127.0.0.1:11434", version: "0.40.21", models: [], error: null };
      throw new Error(`unexpected ${cmd}`);
    }) as Invoke);
    await expect(empty.chat({ capability: "conversation_general", messages: [{ role: "user", content: "hi" }] })).rejects.toThrow(/no local models/);

    const browser = new UnavailableAiService();
    expect((await browser.status()).available).toBe(false);
  });

  it("routes a chat request through the Tauri command contract", async () => {
    const calls: { cmd: string; args?: Record<string, unknown> }[] = [];
    const ai = new OllamaTauriAiService((async (cmd: string, args?: Record<string, unknown>) => {
      calls.push({ cmd, args });
      if (cmd === "ai_status") return { available: true, provider: "ollama", endpoint: "http://127.0.0.1:11434", version: "0.40.21", models: MODELS, error: null };
      if (cmd === "ai_chat") return "Try checking parity mod 2.";
      return null;
    }) as Invoke);
    const res = await ai.chat({ capability: "putnam_hinting", messages: [{ role: "user", content: "Hint?" }] });
    expect(res.model).toBe("deepseek-r1:14b");
    expect(res.content).toBe("Try checking parity mod 2.");
    expect(calls[1]?.cmd).toBe("ai_chat");
    expect(calls[1]?.args?.model).toBe("deepseek-r1:14b");
  });
});
