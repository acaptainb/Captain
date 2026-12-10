import { describe, expect, it } from "vitest";
import { buildPages, contentHash, formatFromName, pageOfBlock, pageRange, parseDocument, searchBlocks, stripInlineMarkdown } from "./document";
import { MemoryReaderStore, bookTitle } from "./reader-store";
import { bionicSegments, emphasisLength, renderRuns } from "./runs";
import { DEFAULT_READER_SETTINGS, sanitizeSettings } from "./settings";

const join = (runs: { text: string }[]) => runs.map((r) => r.text).join("");

describe("parseDocument: plain text", () => {
  it("splits paragraphs on blank lines, joins wrapped lines, detects chapter headings", () => {
    const doc = parseDocument("﻿CHAPTER I. Arrival\r\n\r\nIt was a dark\r\nand stormy night.\n\n\n\nShe waited.\n\nChapter 2\n\nMorning came.", "txt");
    expect(doc.blocks.map((b) => [b.kind, b.text])).toEqual([
      ["heading", "CHAPTER I. Arrival"],
      ["paragraph", "It was a dark and stormy night."],
      ["paragraph", "She waited."],
      ["heading", "Chapter 2"],
      ["paragraph", "Morning came."],
    ]);
    expect(doc.toc.map((t) => t.blockIndex)).toEqual([0, 3]);
    expect(doc.wordCount).toBe(16);
  });

  it("does not treat a long sentence starting with 'Chapter' as a heading", () => {
    const doc = parseDocument("Chapter by chapter, the story grew longer and longer until nobody could remember how it had begun at all.", "txt");
    expect(doc.blocks[0]!.kind).toBe("paragraph");
  });
});

describe("parseDocument: Markdown", () => {
  it("handles headings, lists, quotes, fenced code, and strips inline markup", () => {
    const md = [
      "# Title #",
      "",
      "Some **bold** and *em* text with `code` and a [link](https://x.y).",
      "Continued line.",
      "",
      "- item one",
      "- item two",
      "> quoted",
      "",
      "```",
      "  keep   spacing",
      "<script>",
      "```",
      "## Section",
    ].join("\n");
    const doc = parseDocument(md, "md");
    expect(doc.blocks.map((b) => [b.kind, b.level ?? null, b.text])).toEqual([
      ["heading", 1, "Title"],
      ["paragraph", null, "Some bold and em text with code and a link. Continued line."],
      ["paragraph", null, "item one"],
      ["paragraph", null, "item two"],
      ["paragraph", null, "quoted"],
      ["pre", null, "  keep   spacing\n<script>"],
      ["heading", 2, "Section"],
    ]);
  });

  it("keeps snake_case and arithmetic intact", () => {
    expect(stripInlineMarkdown("use my_var_name and 2*3*4")).toBe("use my_var_name and 2*3*4");
    expect(stripInlineMarkdown("![alt](a.png) __strong__")).toBe("alt strong");
  });

  it("recognises formats by extension", () => {
    expect(formatFromName("Book.TXT")).toBe("txt");
    expect(formatFromName("notes.markdown")).toBe("md");
    expect(formatFromName("book.epub")).toBe("epub");
    expect(formatFromName("paper.pdf")).toBe("pdf");
    expect(formatFromName("paper.docx")).toBeNull();
  });
});

describe("pages and search", () => {
  const doc = parseDocument(
    ["# One", ...Array.from({ length: 5 }, (_, i) => `p${i}`), "## Two", "a", "### Three", "b"].join("\n\n"),
    "md",
  );

  it("starts a page at level 1–2 headings and caps page length", () => {
    expect(buildPages(doc.blocks)).toEqual([0, 6]);
    expect(buildPages(doc.blocks, 3)).toEqual([0, 3, 6, 9]);
    expect(buildPages([])).toEqual([0]);
  });

  it("keeps a title heading on the same page as the first chapter heading", () => {
    const d = parseDocument("# Book\n\n## Chapter 1\n\ntext\n\n## Chapter 2\n\nmore", "md");
    expect(buildPages(d.blocks)).toEqual([0, 3]);
  });

  it("maps blocks to pages and pages to ranges", () => {
    const pages = buildPages(doc.blocks);
    expect(pageOfBlock(pages, 0)).toBe(0);
    expect(pageOfBlock(pages, 5)).toBe(0);
    expect(pageOfBlock(pages, 9)).toBe(1);
    expect(pageRange(pages, 1, doc.blocks.length)).toEqual([6, 10]);
  });

  it("finds case-insensitive matches with snippets", () => {
    const d = parseDocument(`intro\n\n${"x".repeat(60)} The Needle is here ${"y".repeat(60)}`, "txt");
    const hits = searchBlocks(d.blocks, "needle");
    expect(hits).toHaveLength(1);
    expect(hits[0]!.snippet).toMatch(/^….*The Needle is here.*…$/);
    expect(searchBlocks(d.blocks, "n")).toEqual([]);
  });

  it("hashes content stably", async () => {
    expect(await contentHash("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("display runs", () => {
  it("emphasises word beginnings and always reproduces the original text", () => {
    expect(emphasisLength(1, 0.5)).toBe(1);
    expect(emphasisLength(10, 0.45)).toBe(5);
    const text = "Reading isn't slower—it's “different”, 42 times!";
    const segs = bionicSegments(text, 0.5);
    expect(join(segs)).toBe(text);
    expect(segs.filter((s) => s.bold).map((s) => s.text)).toEqual(["Read", "isn", "slo", "it", "diffe", "4", "tim"]);
  });

  it("splits at highlights, clamps them, and resolves overlaps", () => {
    const text = "The quick brown fox";
    const runs = renderRuns(text, [{ id: "h2", start: 8, end: 99 }, { id: "h1", start: 4, end: 9 }], null);
    expect(join(runs)).toBe(text);
    expect(runs.map((r) => [r.text, r.highlightId])).toEqual([
      ["The ", null],
      ["quick", "h1"],
      [" brown fox", "h2"],
    ]);
  });

  it("combines highlights with Bionic emphasis", () => {
    const text = "alpha beta gamma";
    const runs = renderRuns(text, [{ id: "h", start: 6, end: 10 }], 0.5);
    expect(join(runs)).toBe(text);
    expect(runs.filter((r) => r.highlightId === "h").map((r) => [r.text, r.bold])).toEqual([
      ["be", true],
      ["ta", false],
    ]);
  });
});

describe("settings and store", () => {
  it("sanitises settings from storage", () => {
    expect(sanitizeSettings({})).toEqual(DEFAULT_READER_SETTINGS);
    expect(sanitizeSettings({ fontSize: 99, lineHeight: 0, mode: "evil" as never, measure: NaN })).toMatchObject({
      fontSize: 32,
      lineHeight: 1.2,
      mode: "normal",
      measure: DEFAULT_READER_SETTINGS.measure,
    });
  });

  it("stores books, positions, bookmarks and highlights per book", async () => {
    const s = new MemoryReaderStore();
    const doc = parseDocument("# My Book\n\ntext", "md");
    expect(bookTitle("file.md", doc, "md")).toBe("My Book");
    expect(bookTitle("file.txt", parseDocument("text", "txt"), "txt")).toBe("file");
    const book = (id: string, opened: string) => ({
      id, title: id, fileName: `${id}.txt`, format: "txt" as const, sizeBytes: 4, wordCount: 1, blockCount: 1, text: "text", importedAt: opened, lastOpenedAt: opened,
    });
    await s.saveBook(book("a", "2026-12-08T10:00:00Z"));
    await s.saveBook(book("b", "2026-12-08T11:00:00Z"));
    expect((await s.listBooks()).map((b) => b.id)).toEqual(["b", "a"]);

    await s.savePosition({ bookId: "a", blockIndex: 7, updatedAt: "t" });
    expect((await s.getPosition("a"))?.blockIndex).toBe(7);
    expect(await s.getPosition("b")).toBeNull();

    await s.saveBookmark({ id: "m2", bookId: "a", blockIndex: 9, label: "", createdAt: "t" });
    await s.saveBookmark({ id: "m1", bookId: "a", blockIndex: 3, label: "", createdAt: "t" });
    await s.saveBookmark({ id: "m3", bookId: "b", blockIndex: 1, label: "", createdAt: "t" });
    expect((await s.listBookmarks("a")).map((b) => b.id)).toEqual(["m1", "m2"]);
    await s.deleteBookmark("m1");
    expect((await s.listBookmarks("a")).map((b) => b.id)).toEqual(["m2"]);

    await s.saveHighlight({ id: "h", bookId: "a", blockIndex: 0, start: 0, end: 2, quote: "te", note: "n", createdAt: "t" });
    expect(await s.listHighlights("a")).toHaveLength(1);
    expect(await s.listHighlights("b")).toEqual([]);

  });
});
