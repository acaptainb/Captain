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
  similarity?: number;
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 1e-12 ? dot / denom : 0;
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

/**
 * Re-ranks FTS5 candidates using local vector cosine similarity when Ollama
 * embeddings are available; falls back cleanly to pure FTS5 order when offline.
 */
export function rankCitationsHybrid(
  results: readonly SearchResult[],
  queryVector: readonly number[] | null,
  docVectors: ReadonlyArray<readonly number[]> | null,
  maxSources = 6,
): ResearchCitation[] {
  if (!queryVector || !docVectors || docVectors.length === 0) {
    return buildCitations(results, maxSources);
  }
  const scored = results.map((r, idx) => {
    const vec = docVectors[idx];
    const sim = vec && vec.length > 0 ? cosineSimilarity(queryVector, vec) : 0;
    const ftsScore = 1 / (idx + 1);
    const hybrid = 0.65 * Math.max(0, sim) + 0.35 * ftsScore;
    return { r, sim, hybrid };
  });
  scored.sort((a, b) => b.hybrid - a.hybrid);
  return scored.slice(0, maxSources).map((item, i) => ({
    index: i + 1,
    title: unmarked(item.r.title),
    kind: item.r.kind,
    snippet: unmarked(item.r.snippet),
    moduleId: item.r.moduleId,
    collection: item.r.collection,
    id: item.r.id,
    similarity: item.sim,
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
