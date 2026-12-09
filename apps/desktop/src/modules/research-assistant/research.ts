/**
 * Personal Research Assistant (doc 03 §12, doc 05 §9, module 12).
 *
 * Pure local RAG context builder: retrieves ranked FTS5 snippets from allowed
 * Captain collections (excluding MINDSCAPE), builds a bounded prompt with
 * numbered `[1]..[n]` citations, and keeps retrieved facts separate from
 * generated interpretation.
 */
import type { AiMessage } from "../../core/ai";
import { type SearchResult, unmarked } from "../../core/search";

export interface ResearchCitation {
  index: number;
  title: string;
  kind: string;
  snippet: string;
  moduleId: string;
  collection: string;
  id: string;
}

export function buildCitations(results: readonly SearchResult[], maxSources = 6): ResearchCitation[] {
  return results.slice(0, maxSources).map((r, i) => ({
    index: i + 1,
    title: unmarked(r.title),
    kind: r.kind,
    snippet: unmarked(r.snippet),
    moduleId: r.moduleId,
    collection: r.collection,
    id: r.id,
  }));
}

export function buildResearchMessages(question: string, citations: readonly ResearchCitation[]): AiMessage[] {
  const context =
    citations.length === 0
      ? "No matching records were found in the user's library."
      : citations
          .map((c) => `[${c.index}] (${c.kind}) ${c.title}${c.snippet ? `\nExcerpt: ${c.snippet}` : ""}`)
          .join("\n\n");

  return [
    {
      role: "system",
      content:
        "You are Captain's Personal Research Assistant. Answer the user's question grounded strictly in the retrieved library sources below. Cite sources inline as [1], [2], etc. Clearly separate retrieved facts from your interpretation, and state clearly if the sources do not contain enough information. Never invent citations.",
    },
    {
      role: "user",
      content: `Question: ${question}\n\nRetrieved library sources:\n${context}`,
    },
  ];
}
