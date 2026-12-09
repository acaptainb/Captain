/**
 * MINDSCAPE — Private local companion (doc 03 §13, sprint item 11).
 *
 * Pure conversation-mode definitions, system prompts, and session-only message
 * helpers. Session memory stays in memory only by default ("memory off by
 * default until permissions work"). Scenario Studio is explicitly separated
 * from personal context.
 */
import type { AiMessage } from "../../core/ai";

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

export function buildMessages(mode: MindscapeMode, history: readonly ChatTurn[], userText: string): AiMessage[] {
  const spec = modeSpec(mode);
  return [
    { role: "system", content: spec.systemPrompt },
    ...history.map((t) => ({ role: t.role, content: t.content })),
    { role: "user", content: userText },
  ];
}
