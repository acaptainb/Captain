import { describe, expect, it } from "vitest";
import { addConceptLink, EMPTY_NOTE_DRAFT, exportVaultJson, normalizeTags, noteFromDraft, removeConceptLink } from "./vault-notes";
import { MemoryVaultNotesStore } from "./vault-store";

describe("Knowledge Vault notes", () => {
  it("validates title, body, safe source URLs, and normalizes tags", () => {
    const bad = noteFromDraft({ ...EMPTY_NOTE_DRAFT, sourceUrl: "javascript:alert(1)" }, "n1", new Date("2026-12-09T10:00:00Z"));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors).toHaveLength(3);

    expect(normalizeTags(" Modular Arithmetic, dp, modular arithmetic , FFT ")).toEqual(["modular-arithmetic", "dp", "fft"]);

    const ok = noteFromDraft(
      { title: "Fermat's Little Theorem", folder: "Number Theory", tags: "number-theory, mod", body: "$a^{p-1} \\equiv 1$", sourceUrl: "https://example.org/flt" },
      "n1",
      new Date("2026-12-09T10:00:00Z"),
    );
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.note.tags).toEqual(["number-theory", "mod"]);
      expect(ok.note.sourceUrl).toBe("https://example.org/flt");
    }
  });

  it("attaches/removes concept links without duplicates and exports JSON", async () => {
    const r = noteFromDraft({ ...EMPTY_NOTE_DRAFT, title: "Trees", folder: "CS", body: "Euler tour" }, "n1", new Date("2026-12-09T10:00:00Z"));
    if (!r.ok) throw new Error();
    const link = { moduleId: "programming-academy", collection: "cp-problems", id: "p1", label: "Segment Tree Beats" };
    let note = addConceptLink(r.note, link, new Date("2026-12-09T10:05:00Z"));
    note = addConceptLink(note, link, new Date("2026-12-09T10:06:00Z"));
    expect(note.links).toHaveLength(1);
    note = removeConceptLink(note, "cp-problems", "p1", new Date("2026-12-09T10:07:00Z"));
    expect(note.links).toHaveLength(0);

    const store = new MemoryVaultNotesStore();
    await store.saveNote(note);
    const json = exportVaultJson(await store.listNotes(), new Date("2026-12-09T10:08:00Z"));
    expect(JSON.parse(json)).toMatchObject({ schema: "captain-knowledge-vault-v1", noteCount: 1 });
  });
});
