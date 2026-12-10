/**
 * MINDSCAPE — Private local companion (doc 03 §13, sprint item 11, Sprint D).
 *
 * Conversation modes, isolated Scenario Studio fictional worlds, encrypted
 * thread records (excluded from Ctrl+K search and Research Assistant), JSON
 * export, and explicit Knowledge Vault promotion helpers.
 */
import type { AiMessage } from "../../core/ai";
import type { VaultNoteDraft } from "../knowledge-vault/vault-notes";

export type MindscapeMode = "freeflow" | "companion" | "scenario" | "focus" | "reflection";

export interface ModeSpec {
  id: MindscapeMode;
  label: string;
  description: string;
  systemPrompt: string;
  fictional: boolean;
}

export const MINDSCAPE_MODES: readonly ModeSpec[] = [
  {
    id: "freeflow",
    label: "Freeflow",
    description: "Unstructured thought dump. Listens without forcing organization or unsolicited advice.",
    fictional: false,
    systemPrompt:
      "You are MINDSCAPE in Freeflow mode inside Captain (a private local desktop app). Let the user think aloud without forcing structure, action items, or moralizing. Only offer organization or advice if the user asks for it.",
  },
  {
    id: "companion",
    label: "Companion",
    description: "Ordinary conversation, curiosity, humor, and discussion.",
    fictional: false,
    systemPrompt:
      "You are MINDSCAPE in Companion mode inside Captain. Be a thoughtful, concise, nonjudgmental conversational partner. Do not turn every topic into a task list.",
  },
  {
    id: "scenario",
    label: "Scenario Studio",
    description: "Fictional stories, characters, and alternate worlds. Kept separate from personal facts.",
    fictional: true,
    systemPrompt:
      "You are MINDSCAPE in Scenario Studio mode. Everything here is fictional creative exploration (stories, characters, hypothetical worlds). Keep scenario details fictional and never confuse them with real-world facts.",
  },
  {
    id: "focus",
    label: "Mind Companion",
    description: "Task initiation, tiny next steps, and gentle time awareness (ADHD-friendly design, not medical treatment).",
    fictional: false,
    systemPrompt:
      "You are MINDSCAPE in Mind Companion mode. Help the user start or break down a task into concrete, low-friction steps of 5–10 minutes with gentle time awareness. Keep tone calm and practical; never claim clinical or medical diagnosis.",
  },
  {
    id: "reflection",
    label: "Reflection",
    description: "Explore decisions and perspectives; choose listening, reflection, challenge, or practical help.",
    fictional: false,
    systemPrompt:
      "You are MINDSCAPE in Reflection mode. Ask or respect whether the user wants listening, reflection, constructive challenge, or practical help. Stay grounded and nonjudgmental.",
  },
];

export function modeSpec(id: MindscapeMode): ModeSpec {
  return MINDSCAPE_MODES.find((m) => m.id === id) ?? MINDSCAPE_MODES[0]!;
}

export interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  model?: string;
}

export interface ScenarioWorldSpec {
  worldName?: string | null;
  worldBrief?: string | null;
}

export interface MindscapeThread {
  id: string;
  mode: MindscapeMode;
  title: string;
  /** Fictional world isolation metadata when mode === "scenario". */
  worldName?: string | null;
  worldBrief?: string | null;
  turns: ChatTurn[];
  createdAt: string;
  updatedAt: string;
}

export function deriveThreadTitle(mode: MindscapeMode, firstMessage: string, worldName?: string | null): string {
  const cleanWorld = worldName?.trim();
  if (mode === "scenario" && cleanWorld) return cleanWorld.slice(0, 60);
  const firstLine = firstMessage.trim().split(/\r?\n/)[0]?.trim() ?? "";
  if (firstLine) return firstLine.slice(0, 60);
  return `${modeSpec(mode).label} session`;
}

export function buildMessages(
  mode: MindscapeMode,
  history: readonly ChatTurn[],
  userText: string,
  scenarioWorld?: ScenarioWorldSpec,
): AiMessage[] {
  const spec = modeSpec(mode);
  let systemPrompt = spec.systemPrompt;
  if (spec.fictional && scenarioWorld) {
    const world = scenarioWorld.worldName?.trim();
    const brief = scenarioWorld.worldBrief?.trim();
    if (world || brief) {
      systemPrompt += `\n\nActive isolated fictional world: ${world || "Untitled world"}.${brief ? `\nWorld premise & constraints: ${brief}` : ""}`;
    }
  }
  return [
    { role: "system", content: systemPrompt },
    ...history.map((t) => ({ role: t.role, content: t.content })),
    { role: "user", content: userText },
  ];
}

export function exportThreadJson(thread: MindscapeThread): string {
  return JSON.stringify(
    {
      format: "captain-mindscape-thread-v1",
      ...thread,
    },
    null,
    2,
  );
}

export function promoteTurnToVaultNoteDraft(
  mode: MindscapeMode,
  content: string,
  threadTitle: string,
): VaultNoteDraft {
  const spec = modeSpec(mode);
  const cleanTitle = (threadTitle.trim() || `${spec.label} insight`).slice(0, 140);
  return {
    title: spec.fictional ? `[Fictional] ${cleanTitle}` : cleanTitle,
    folder: spec.fictional ? "Creative" : "Insights",
    tags: `mindscape, ${mode}${spec.fictional ? ", fictional" : ""}`,
    body: content.trim(),
    sourceUrl: "",
  };
}
