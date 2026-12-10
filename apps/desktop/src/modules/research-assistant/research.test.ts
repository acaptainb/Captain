import { describe, expect, it } from "vitest";
import { MARK_END, MARK_START } from "../../core/search";
import { buildCitations, buildResearchMessages, cosineSimilarity, rankCitationsHybrid } from "./research";

describe("Personal Research Assistant RAG context", () => {
  it("strips search markers, caps sources, and builds grounded citation messages", () => {
    const hits = [
      {
        collection: "vault-notes",
        id: "n1",
        moduleId: "knowledge-vault",
        kind: "Vault note",
        title: `${MARK_START}Euler${MARK_END} tour`,
        snippet: `flattens a ${MARK_START}tree${MARK_END} into an array`,
      },
      {
        collection: "reader-books",
        id: "b1",
        moduleId: "reader",
        kind: "Book / document",
        title: "Algorithms",
        snippet: "DFS timestamps",
      },
    ];
    const cites = buildCitations(hits, 6);
    expect(cites[0]?.index).toBe(1);
    expect(cites[0]?.title).toBe("Euler tour");
    expect(cites[0]?.snippet).toBe("flattens a tree into an array");

    const msgs = buildResearchMessages("How does Euler tour work?", cites);
    expect(msgs).toHaveLength(2);
    expect(msgs[0]?.role).toBe("system");
    expect(msgs[1]?.content).toContain("[1] (Vault note) Euler tour");
    expect(msgs[1]?.content).toContain("[2] (Book / document) Algorithms");
  });

  it("re-ranks candidates with cosine similarity and falls back to FTS5 offline", () => {
    const hits = [
      { collection: "vault-notes", id: "n1", moduleId: "knowledge-vault", kind: "Note", title: "Weak match", snippet: "mentions term once" },
      { collection: "vault-notes", id: "n2", moduleId: "knowledge-vault", kind: "Note", title: "Strong semantic", snippet: "directly answers question" },
    ];
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 6);
    expect(cosineSimilarity([1, 1], [1, 1])).toBeCloseTo(1, 6);

    const offline = rankCitationsHybrid(hits, null, null, 6);
    expect(offline.map((c) => c.id)).toEqual(["n1", "n2"]);

    const hybrid = rankCitationsHybrid(hits, [1, 0], [[0, 1], [1, 0]], 6);
    expect(hybrid[0]?.id).toBe("n2");
    expect(hybrid[0]?.similarity).toBeCloseTo(1, 6);
  });
});
