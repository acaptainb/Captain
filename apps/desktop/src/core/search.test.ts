import { describe, expect, it } from "vitest";
import { DEFAULT_RLC } from "../modules/physics-lab/rlc";
import { MemoryPhysicsStore } from "../modules/physics-lab/physics-store";
import { EMPTY_DRAFT, problemFromDraft } from "../modules/programming-academy/practice";
import { MemoryPracticeStore } from "../modules/programming-academy/practice-store";
import { MemoryQuantumStore } from "../modules/quantum-studio/quantum-store";
import { type Collection, createFakeInvoke } from "./records";
import { MARK_END, MARK_START, markedParts, matchDocs, MAX_TITLE_CHARS, MemorySearchService, queryWords, searchSourceFor, SqliteSearchService, unmarked } from "./search";
import { SqlitePhysicsStore, SqlitePracticeStore, SqliteQuantumStore } from "./sqlite-stores";

const ALL: Collection[] = ["drill-sessions", "cp-problems", "cp-attempts", "quant-datasets", "quant-runs", "quant-walkforward", "quant-portfolios", "quantum-experiments", "physics-experiments", "cognitive-sessions", "reader-books", "putnam-problems", "vault-notes", "chess-games"];
const m = (w: string) => `${MARK_START}${w}${MARK_END}`;
const doc = (id: string, title: string, body = "") => ({ collection: "cp-problems", id, title, body });

const problem = (title: string, extra: Partial<typeof EMPTY_DRAFT> = {}) => {
  const r = problemFromDraft({ ...EMPTY_DRAFT, source: "codeforces", sourceId: "1700B", title, sourceTags: "dp, greedy", sourceRating: "1400", ...extra }, title, new Date("2026-12-08T10:00:00Z"));
  if (!r.ok) throw new Error(r.errors.join());
  return r.problem;
};
const experiment = (id: string, name: string) => ({ id, name, circuit: { qubits: 2, ops: [{ gate: "H" as const, target: 0 }, { gate: "CX" as const, control: 0, target: 1 }] }, shots: 100, seed: null, savedAt: `2026-12-08T10:00:0${id.length}Z` });

describe("query words and matching (same rules as the Rust FTS5 query)", () => {
  it("keeps letters and digits only, folds case and accents, caps at 8 words", () => {
    expect(queryWords('  NEAR(a b) OR "x" -Ünïcode  ')).toEqual(["near", "a", "b", "or", "x", "unicode"]);
    expect(queryWords("*()\"")).toEqual([]);
    expect(queryWords("a b c d e f g h i j")).toHaveLength(8);
  });

  it("requires every word as a prefix, ranks title matches first, and marks matches", () => {
    const docs = [doc("1", "Graph colouring", "notes mention dynamic ideas"), doc("2", "Dynamic Programming on Trees", "Codeforces 1700B")];
    const hits = matchDocs("dyna", docs, 10);
    expect(hits.map((h) => h.id)).toEqual(["2", "1"]);
    expect(hits[0]!.title).toBe(`${m("Dynamic")} Programming on Trees`);
    expect(hits[1]!.snippet).toBe(`notes mention ${m("dynamic")} ideas`);
    expect(matchDocs("trees DYNAMIC", docs, 10).map((h) => h.id)).toEqual(["2"]);
    expect(matchDocs("colóuring", docs, 10).map((h) => h.id)).toEqual(["1"]);
    expect(matchDocs("graph OR trees", docs, 10)).toEqual([]);
    expect(matchDocs("", docs, 10)).toEqual([]);
    expect(matchDocs("d", docs, 1)).toHaveLength(1);
  });

  it("cuts long bodies into a short snippet around the first match", () => {
    const body = Array.from({ length: 60 }, (_, i) => `w${i}`).join(" ") + " needle " + "tail ".repeat(30);
    const s = matchDocs("needle", [doc("1", "x", body)], 10)[0]!.snippet;
    expect(s.startsWith("…")).toBe(true);
    expect(s.endsWith("…")).toBe(true);
    expect(s).toContain(m("needle"));
    expect(unmarked(s).split(/\s+/).length).toBeLessThanOrEqual(17);
  });

  it("splits marked text into runs for rendering, tolerating stray marks", () => {
    expect(markedParts(`a ${m("b")} c`)).toEqual([
      { text: "a ", mark: false },
      { text: "b", mark: true },
      { text: " c", mark: false },
    ]);
    expect(markedParts(`${MARK_START}open`)).toEqual([{ text: "open", mark: true }]);
    expect(markedParts(`x${MARK_END}y`)).toEqual([{ text: `x${MARK_END}y`, mark: false }]);
  });
});

describe("search sources", () => {
  it("leave problem tags and topics out (no-spoiler) and strip marker characters", () => {
    const t = searchSourceFor("cp-problems")!.text(problem(`Tricky ${MARK_START}sum`));
    expect(t.title).toBe("Tricky sum");
    expect(t.body).toBe("codeforces · 1700B · rated 1400");
    expect(`${t.title} ${t.body}`).not.toMatch(/dp|greedy/);
    expect(searchSourceFor("cp-problems")!.text({ ...problem("x"), title: "x".repeat(600) }).title).toHaveLength(MAX_TITLE_CHARS);
    // Unexpected shapes are indexed as empty rather than failing the save.
    expect(searchSourceFor("quant-runs")!.text({ n: 1 })).toEqual({ title: "", body: "" });
  });

  it("are not defined for sensitive or free-form collections", () => {
    for (const c of ["cp-attempts", "drill-sessions", "cognitive-sessions", "app-settings", "jobs", "putnam-workspaces", "reader-positions", "reader-bookmarks", "reader-highlights", "recall-items", "mission-tasks", "mission-plans", "mindscape-threads"]) expect(searchSourceFor(c)).toBeUndefined();
  });

  it("indexes reader books (extracting epub block text) and putnam problems without leaking topics", () => {
    const book = searchSourceFor("reader-books")!.text({
      id: "b1",
      title: "Crypto Notes",
      author: "Alice",
      fileName: "notes.epub",
      format: "epub",
      sizeBytes: 100,
      wordCount: 3,
      blockCount: 1,
      text: JSON.stringify({ blocks: [{ kind: "paragraph", text: "Modular arithmetic basics" }] }),
      importedAt: "1",
      lastOpenedAt: "1",
    });
    expect(book.title).toBe("Crypto Notes");
    expect(book.body).toContain("Modular arithmetic basics");

    const putnam = searchSourceFor("putnam-problems")!.text({
      id: "p1",
      year: 2021,
      exam: "A",
      number: 2,
      topics: ["inequalities"],
      statement: "Prove the limit exists",
      officialUrl: null,
      solutionUrl: null,
      userDifficulty: null,
      addedAt: "1",
    });
    expect(putnam.title).toBe("2021 A2");
    expect(putnam.body).toBe("Prove the limit exists");
    expect(putnam.body).not.toContain("inequalities");
  });

  it("indexes vault notes and chess studies cleanly", () => {
    const note = searchSourceFor("vault-notes")!.text({
      id: "n1",
      title: "Galois Theory",
      folder: "Algebra",
      tags: ["fields", "groups"],
      body: "Field extensions and automorphism groups.",
    });
    expect(note.title).toBe("Galois Theory");
    expect(note.body).toContain("Algebra");
    expect(note.body).toContain("fields groups");
    expect(note.body).toContain("Field extensions");

    const game = searchSourceFor("chess-games")!.text({
      id: "g1",
      title: "Ruy Lopez Study",
      notes: "Solid endgame structure.",
      pgn: "1. e4 e5 2. Nf3 Nc6 3. Bb5 Nf6",
    });
    expect(game.title).toBe("Ruy Lopez Study");
    expect(game.body).toContain("Solid endgame structure.");
    expect(game.body).toContain("1. e4 e5");
  });
});

describe("desktop search service over the command contract", () => {
  it("indexes on write, follows updates and deletes, and maps hits to modules", async () => {
    const invoke = createFakeInvoke(ALL);
    const search = new SqliteSearchService(invoke);
    const practice = new SqlitePracticeStore(invoke, "s", () => 0);
    const quantum = new SqliteQuantumStore(invoke);
    const p = problem("Segment tree beats");
    await practice.saveProblem(p);
    await quantum.saveExperiment(experiment("e1", "Bell pair"));
    await quantum.saveExperiment(experiment("e22", "Teleport"));

    const [hit] = await search.search("segm");
    expect(hit).toMatchObject({ collection: "cp-problems", id: p.id, moduleId: "programming-academy", kind: "Programming problem", title: `${m("Segment")} tree beats` });
    expect((await search.search("cx")).map((r) => r.id)).toEqual(["e1", "e22"]);

    await quantum.saveExperiment({ ...experiment("e1", "Renamed"), savedAt: "2026-12-08T11:00:00Z" });
    expect(await search.search("bell")).toEqual([]);
    await quantum.deleteExperiment("e22");
    expect((await search.search("cx")).map((r) => r.id)).toEqual(["e1"]);
    expect(await search.search("  \"  ")).toEqual([]);
  });

  it("rebuilds collections whose index is incomplete (records written before search existed)", async () => {
    const invoke = createFakeInvoke(ALL);
    // Written without search text, as by a schema v1 app.
    await invoke("record_put", { collection: "physics-experiments", id: "x", sortKey: "1", data: JSON.stringify({ id: "x", name: "Underdamped ringing", kind: "series-rlc-step", engineVersion: 1, params: DEFAULT_RLC, savedAt: "1" }) });
    await invoke("record_put", { collection: "drill-sessions", id: "d", sortKey: "1", data: "{}" });
    const search = new SqliteSearchService(invoke);
    expect(await search.search("ringing")).toEqual([]);
    expect(await search.ensureIndexed()).toEqual(["physics-experiments"]);
    expect((await search.search("ringing rlc")).map((r) => r.id)).toEqual(["x"]);
    expect(await search.ensureIndexed()).toEqual([]);
    await new SqlitePhysicsStore(invoke).saveExperiment({ id: "y", name: "Second", kind: "series-rlc-step", engineVersion: 1, params: DEFAULT_RLC, savedAt: "2" });
    expect(await search.rebuild()).toBe(2);
  });
});

describe("browser search service", () => {
  it("searches the in-memory stores with the same rules", async () => {
    const practice = new MemoryPracticeStore();
    const quantum = new MemoryQuantumStore();
    const physics = new MemoryPhysicsStore();
    await practice.saveProblem(problem("Bell numbers"));
    await quantum.saveExperiment(experiment("e1", "Bell pair"));
    const search = new MemorySearchService({ "cp-problems": () => practice.listProblems(), "quantum-experiments": () => quantum.listExperiments(), "physics-experiments": () => physics.listExperiments() });
    expect((await search.search("bell")).map((r) => r.kind)).toEqual(["Programming problem", "Quantum experiment"]);
    expect((await search.search("bell qubits")).map((r) => r.kind)).toEqual(["Quantum experiment"]);
    expect(await search.ensureIndexed()).toEqual([]);
  });
});
