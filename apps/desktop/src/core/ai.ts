/**
 * Capability-based local AI router and runtime port (sprint item 6, doc 05).
 *
 * Modules request capabilities (e.g. `programming_hinting`, `putnam_hinting`,
 * `conversation_mindscape`), never model names or provider URLs. In the desktop
 * app, requests go through the Rust core to a local loopback Ollama server
 * (`127.0.0.1:11434`). There is zero cloud fallback.
 */
import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isTauri, type Invoke } from "./records";

export type AiCapability =
  | "fast_classification"
  | "metadata_tagging"
  | "conversation_general"
  | "conversation_mindscape"
  | "math_tutoring"
  | "putnam_hinting"
  | "programming_hinting"
  | "code_review"
  | "document_explanation"
  | "long_context_synthesis";

export interface LocalModelInfo {
  name: string;
  sizeBytes: number;
  family: string | null;
  parameterSize: string | null;
  quantization: string | null;
  modifiedAt: string | null;
}

export interface AiRuntimeStatus {
  available: boolean;
  provider: "ollama" | "none";
  endpoint: string;
  version: string | null;
  models: LocalModelInfo[];
  error: string | null;
}

export interface AiMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AiChatRequest {
  capability: AiCapability;
  messages: AiMessage[];
  /** Optional user-pinned model name; otherwise selected by capability routing. */
  preferredModel?: string | null;
  temperature?: number;
}

export interface AiRoutingDecision {
  model: string;
  reason: string;
}

export interface AiChatResponse {
  model: string;
  reason: string;
  content: string;
  done: boolean;
}

export interface AiEmbedResponse {
  model: string;
  vectors: number[][];
}

export interface AiService {
  status(): Promise<AiRuntimeStatus>;
  chat(request: AiChatRequest, onDelta?: (chunk: string) => void): Promise<AiChatResponse>;
  cancel(requestId: string): Promise<void>;
  embed?(texts: string[], preferredModel?: string | null): Promise<AiEmbedResponse | null>;
}

const SMALL_CAPS = new Set<AiCapability>(["fast_classification", "metadata_tagging"]);
const CODING_CAPS = new Set<AiCapability>(["programming_hinting", "code_review"]);
const REASONING_CAPS = new Set<AiCapability>(["putnam_hinting", "math_tutoring", "long_context_synthesis"]);

/**
 * Deterministic capability-based model selector (doc 05 §6).
 * Picks a pinned model if installed; otherwise chooses the best local match
 * from the installed Ollama inventory.
 */
export function selectModel(capability: AiCapability, models: readonly LocalModelInfo[], preferred?: string | null): AiRoutingDecision | null {
  if (models.length === 0) return null;
  if (preferred) {
    const exact = models.find((m) => m.name === preferred);
    if (exact) return { model: exact.name, reason: `Pinned by user for ${capability}` };
  }
  const byName = (patterns: RegExp[]) => models.find((m) => patterns.some((re) => re.test(m.name.toLowerCase())));

  if (SMALL_CAPS.has(capability)) {
    const small = [...models].sort((a, b) => a.sizeBytes - b.sizeBytes)[0]!;
    return { model: small.name, reason: `Smallest installed model for ${capability}` };
  }
  if (CODING_CAPS.has(capability)) {
    const coder = byName([/coder/, /code/, /deepseek/, /qwen.*coder/, /starcoder/]);
    if (coder) return { model: coder.name, reason: `Code-specialized local model for ${capability}` };
  }
  if (REASONING_CAPS.has(capability)) {
    const strong =
      byName([/deepseek-r1/, /qwq/, /math/, /32b/, /14b/, /8b/]) ??
      [...models].sort((a, b) => b.sizeBytes - a.sizeBytes)[0]!;
    return { model: strong.name, reason: `Strongest local reasoning model for ${capability}` };
  }
  const general = byName([/llama/, /qwen/, /gemma/, /mistral/, /phi/]) ?? models[0]!;
  return { model: general.name, reason: `Installed local model for ${capability}` };
}

export function selectEmbedModel(models: readonly LocalModelInfo[], preferred?: string | null): string | null {
  if (models.length === 0) return null;
  if (preferred) {
    const exact = models.find((m) => m.name === preferred);
    if (exact) return exact.name;
  }
  const embedder = models.find((m) => /embed|bge|minilm|e5|nomic/i.test(m.name));
  if (embedder) return embedder.name;
  return [...models].sort((a, b) => a.sizeBytes - b.sizeBytes)[0]!.name;
}

/** Browser mode: local runtime is only reachable from the desktop app (strict CSP). */
export class UnavailableAiService implements AiService {
  async status(): Promise<AiRuntimeStatus> {
    return {
      available: false,
      provider: "none",
      endpoint: "http://127.0.0.1:11434",
      version: null,
      models: [],
      error: "Local AI requires the Captain desktop app.",
    };
  }
  async chat(): Promise<AiChatResponse> {
    throw new Error("Local AI requires the Captain desktop app with Ollama running locally.");
  }
  async cancel(): Promise<void> {}
  async embed(): Promise<AiEmbedResponse | null> {
    return null;
  }
}

/** Desktop mode: routes requests through the Rust core to loopback Ollama. */
export class OllamaTauriAiService implements AiService {
  constructor(private readonly invoke: Invoke = tauriInvoke as Invoke) {}

  status(): Promise<AiRuntimeStatus> {
    return this.invoke("ai_status");
  }

  async chat(request: AiChatRequest, onDelta?: (chunk: string) => void): Promise<AiChatResponse> {
    const st = await this.status();
    if (!st.available) {
      throw new Error(st.error ?? "Ollama is not running on 127.0.0.1:11434.");
    }
    const chosen = selectModel(request.capability, st.models, request.preferredModel);
    if (!chosen) {
      throw new Error("Ollama is running, but no local models are installed yet. Pull one with `ollama pull <model>`.");
    }
    const requestId = crypto.randomUUID();
    const unlisten =
      onDelta && isTauri()
        ? await listen<{ requestId: string; content: string }>("ai://chunk", (ev) => {
            if (ev.payload.requestId === requestId) onDelta(ev.payload.content);
          })
        : null;
    try {
      const content = await this.invoke<string>("ai_chat", {
        requestId,
        model: chosen.model,
        messages: request.messages,
        temperature: request.temperature ?? null,
      });
      return { model: chosen.model, reason: chosen.reason, content, done: true };
    } finally {
      unlisten?.();
    }
  }

  async cancel(requestId: string): Promise<void> {
    await this.invoke("ai_cancel", { requestId });
  }

  async embed(texts: string[], preferredModel?: string | null): Promise<AiEmbedResponse | null> {
    if (texts.length === 0) return null;
    const st = await this.status();
    if (!st.available || st.models.length === 0) return null;
    const model = selectEmbedModel(st.models, preferredModel);
    if (!model) return null;
    const vectors = await this.invoke<number[][]>("ai_embed", { model, inputs: texts });
    return { model, vectors };
  }
}
