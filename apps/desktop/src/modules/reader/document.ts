/**
 * Reader document model (doc 03 §09, doc 04 §3 "TXT / Markdown").
 *
 * The original text is kept unchanged; parsing produces a separate list of
 * blocks with stable indices (the reading "location" is a block index plus,
 * for highlights, character offsets within that block's display text).
 * Markdown is never rendered as HTML: inline markup is stripped to plain text
 * and everything is shown through React's escaping.
 */

/** "epub" / "pdf": the stored text is the extracted block list as JSON; original bytes are stored in the encrypted object store. */
export type DocFormat = "txt" | "md" | "epub" | "pdf";

export interface Block {
  index: number;
  kind: "heading" | "paragraph" | "pre";
  /** Heading level 1–6; 1 for detected plain-text chapter headings. */
  level?: number;
  text: string;
}

export interface TocEntry {
  blockIndex: number;
  level: number;
  title: string;
}

export interface ParsedDocument {
  blocks: Block[];
  toc: TocEntry[];
  wordCount: number;
}

export const READER_LIMITS = { maxFileBytes: 20 * 1024 * 1024 } as const;

export function formatFromName(name: string): DocFormat | null {
  const ext = name.toLowerCase().split(".").pop();
  if (ext === "txt") return "txt";
  if (ext === "md" || ext === "markdown") return "md";
  if (ext === "epub") return "epub";
  if (ext === "pdf") return "pdf";
  return null;
}

/** "Chapter 3", "CHAPTER IV. The Storm", "Part Two", "Book 1" alone on a paragraph. */
const PLAIN_CHAPTER = /^(chapter|part|book|prologue|epilogue)(\s+[\w.:-]+.*)?$/i;

/** Removes common inline Markdown (emphasis, code, links, images) leaving readable text. */
export function stripInlineMarkdown(s: string): string {
  return s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(^|[^\w*])[*_]([^*_\s][^*_]*?)[*_](?=[^\w*]|$)/g, "$1$2");
}

function normaliseNewlines(text: string): string {
  return text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
}

function countWords(s: string): number {
  const m = s.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu);
  return m ? m.length : 0;
}

/** Assigns indices and derives the table of contents and word count. */
export function blocksToDocument(raw: readonly Omit<Block, "index">[]): ParsedDocument {
  const blocks = raw.filter((b) => b.kind === "pre" || b.text.trim()).map((b, index) => ({ ...b, index }));
  const toc = blocks.filter((b) => b.kind === "heading").map((b) => ({ blockIndex: b.index, level: b.level ?? 1, title: b.text }));
  return { blocks, toc, wordCount: blocks.reduce((n, b) => n + countWords(b.text), 0) };
}

export function parseDocument(raw: string, format: DocFormat): ParsedDocument {
  if (format === "epub" || format === "pdf") return blocksToDocument((JSON.parse(raw) as { blocks: Omit<Block, "index">[] }).blocks);
  const text = normaliseNewlines(raw);
  const blocks: Block[] = [];
  const push = (b: Omit<Block, "index">) => {
    if (b.kind !== "pre" && !b.text.trim()) return;
    blocks.push({ ...b, index: blocks.length });
  };

  if (format === "txt") {
    for (const para of text.split(/\n[ \t]*\n+/)) {
      const t = para.replace(/\s*\n\s*/g, " ").trim();
      if (!t) continue;
      if (t.length <= 80 && PLAIN_CHAPTER.test(t)) push({ kind: "heading", level: 1, text: t });
      else push({ kind: "paragraph", text: t });
    }
  } else {
    const lines = text.split("\n");
    let para: string[] = [];
    const flushPara = () => {
      if (para.length) push({ kind: "paragraph", text: stripInlineMarkdown(para.join(" ").trim()) });
      para = [];
    };
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      const fence = /^\s*(```|~~~)/.exec(line);
      if (fence) {
        flushPara();
        const body: string[] = [];
        i++;
        while (i < lines.length && !lines[i]!.trimStart().startsWith(fence[1]!)) body.push(lines[i++]!);
        push({ kind: "pre", text: body.join("\n") });
        continue;
      }
      const heading = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
      if (heading) {
        flushPara();
        push({ kind: "heading", level: heading[1]!.length, text: stripInlineMarkdown(heading[2]!) });
        continue;
      }
      if (!line.trim()) {
        flushPara();
        continue;
      }
      // List items and block quotes start their own paragraph; their markers are dropped.
      const item = /^\s*(?:[-*+]|\d+[.)]|>)\s+(.*)$/.exec(line);
      if (item) {
        flushPara();
        para.push(item[1]!);
        continue;
      }
      para.push(line.trim());
    }
    flushPara();
  }

  const toc = blocks.filter((b) => b.kind === "heading").map((b) => ({ blockIndex: b.index, level: b.level ?? 1, title: b.text }));
  const wordCount = blocks.reduce((n, b) => n + countWords(b.text), 0);
  return { blocks, toc, wordCount };
}

/**
 * Splits blocks into pages so only one page is in the DOM at a time. A page
 * starts at each level 1–2 heading (unless the current page holds only
 * headings so far, e.g. a book title directly followed by "Chapter 1"), and is
 * also cut after `maxBlocks` blocks. Returns the starting block index of each page.
 */
export function buildPages(blocks: readonly Block[], maxBlocks = 120): number[] {
  if (blocks.length === 0) return [0];
  const starts = [0];
  let size = 0;
  let hasContent = false;
  for (const b of blocks) {
    const isMajorHeading = b.kind === "heading" && (b.level ?? 1) <= 2;
    if ((isMajorHeading && hasContent) || size >= maxBlocks) {
      starts.push(b.index);
      size = 0;
      hasContent = false;
    }
    size++;
    if (b.kind !== "heading") hasContent = true;
  }
  return starts;
}

export function pageOfBlock(pageStarts: readonly number[], blockIndex: number): number {
  let lo = 0;
  let hi = pageStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pageStarts[mid]! <= blockIndex) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function pageRange(pageStarts: readonly number[], page: number, blockCount: number): [number, number] {
  return [pageStarts[page] ?? 0, pageStarts[page + 1] ?? blockCount];
}

export interface SearchHit {
  blockIndex: number;
  snippet: string;
}

/** Case-insensitive search over block text; at most `limit` hits. */
export function searchBlocks(blocks: readonly Block[], query: string, limit = 100): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const hits: SearchHit[] = [];
  for (const b of blocks) {
    const at = b.text.toLowerCase().indexOf(q);
    if (at === -1) continue;
    const start = Math.max(0, at - 40);
    const end = Math.min(b.text.length, at + q.length + 40);
    hits.push({ blockIndex: b.index, snippet: (start > 0 ? "…" : "") + b.text.slice(start, end) + (end < b.text.length ? "…" : "") });
    if (hits.length >= limit) break;
  }
  return hits;
}

/** SHA-256 of the original text: a stable document ID, so reopening a file finds its saved position. */
export { contentHash } from "../../shared/hash";
