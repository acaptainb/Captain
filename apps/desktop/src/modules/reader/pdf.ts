/**
 * Local PDF text extraction per page (doc 03 §09, doc 04 §3).
 *
 * - Validates `%PDF-` header and refuses DRM/password-encrypted PDFs (`/Encrypt`).
 * - In the Tauri desktop app, delegates extraction off the UI thread to Rust
 *   (`extract_pdf_pages` via `pdf-extract`) for accurate Unicode/ToUnicode decoding.
 * - In plain browser/tests, extracts uncompressed and `FlateDecode` PDF text
 *   operators page-by-page without external dependencies.
 */
import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { isTauri } from "../../core/records";
import type { Block } from "./document";

export class PdfError extends Error {}

export interface PdfBook {
  title: string | null;
  author: string | null;
  pageCount: number;
  blocks: Omit<Block, "index">[];
}

export interface RustPdfOut {
  title: string | null;
  author: string | null;
  pages: string[];
}

function bytesToLatin1(bytes: Uint8Array, maxBytes?: number): string {
  const view = maxBytes && bytes.length > maxBytes ? bytes.subarray(0, maxBytes) : bytes;
  let out = "";
  for (let i = 0; i < view.length; i += 32_768) {
    out += String.fromCharCode(...view.subarray(i, Math.min(view.length, i + 32_768)));
  }
  return out;
}

async function inflateZlib(raw: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === "undefined") return null;
  for (const fmt of ["deflate", "deflate-raw"] as const) {
    try {
      const ds = new DecompressionStream(fmt);
      const writer = ds.writable.getWriter();
      const copy = new Uint8Array(raw.byteLength);
      copy.set(raw);
      await writer.write(copy);
      await writer.close();
      const buf = await new Response(ds.readable).arrayBuffer();
      return new Uint8Array(buf);
    } catch {
      /* try next format */
    }
  }
  return null;
}

function unescapePdfLiteral(raw: string): string {
  return raw
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\([()\\])/g, "$1")
    .replace(/\\([0-7]{1,3})/g, (_, oct: string) => String.fromCharCode(parseInt(oct, 8)));
}

function extractTextFromContentStream(streamText: string): string {
  const parts: string[] = [];
  const btBlocks = streamText.match(/BT[\s\S]*?ET/g) ?? [streamText];
  for (const blk of btBlocks) {
    const tokens = blk.matchAll(/(\((?:\\.|[^\\)])*\)\s*Tj|\[[^\]]*\]\s*TJ)/g);
    const lineChunks: string[] = [];
    for (const m of tokens) {
      const tok = m[0];
      if (tok.endsWith("Tj")) {
        const inner = /^\(([\s\S]*)\)\s*Tj$/.exec(tok);
        if (inner) lineChunks.push(unescapePdfLiteral(inner[1]!));
      } else {
        for (const lit of tok.matchAll(/\((?:\\.|[^\\)])*\)/g)) {
          lineChunks.push(unescapePdfLiteral(lit[0].slice(1, -1)));
        }
      }
    }
    const line = lineChunks.join("").replace(/\s+/g, " ").trim();
    if (line) parts.push(line);
  }
  return parts.join("\n");
}

function extractInfoField(rawLatin1: string, field: "Title" | "Author"): string | null {
  const m = new RegExp(`\\/${field}\\s*\\(([^()]{1,200})\\)`).exec(rawLatin1);
  if (!m) return null;
  const val = unescapePdfLiteral(m[1]!).replace(/\s+/g, " ").trim();
  return val || null;
}

/** Pure-JS fallback parser supporting uncompressed & FlateDecode PDF streams. */
export async function parsePdfFallback(bytes: Uint8Array): Promise<RustPdfOut> {
  const raw = bytesToLatin1(bytes);
  const pages: string[] = [];

  const streamRe = /(<<[\s\S]*?>>)\s*stream\r?\n/g;
  let match: RegExpExecArray | null;
  while ((match = streamRe.exec(raw)) !== null) {
    const dict = match[1]!;
    const start = match.index + match[0].length;
    const end = raw.indexOf("endstream", start);
    if (end < 0) break;
    let bodyEnd = end;
    while (bodyEnd > start && (raw[bodyEnd - 1] === "\n" || raw[bodyEnd - 1] === "\r")) bodyEnd--;

    const slice = bytes.subarray(start, bodyEnd);
    let content: string;
    if (/\/FlateDecode/.test(dict)) {
      const inflated = await inflateZlib(slice);
      if (!inflated) continue;
      content = new TextDecoder("latin1").decode(inflated);
    } else if (!/\/Filter\s*\//.test(dict)) {
      content = raw.slice(start, bodyEnd);
    } else {
      continue;
    }
    if (content.includes("BT") && (content.includes("Tj") || content.includes("TJ"))) {
      const text = extractTextFromContentStream(content);
      if (text) pages.push(text);
    }
  }

  return {
    title: extractInfoField(raw, "Title"),
    author: extractInfoField(raw, "Author"),
    pages,
  };
}

export function validatePdfHeader(bytes: Uint8Array): void {
  const head = bytesToLatin1(bytes, 1024);
  if (!head.includes("%PDF-")) {
    throw new PdfError("Not a valid PDF file (missing %PDF- header).");
  }
  const rawTail = bytesToLatin1(bytes.subarray(Math.max(0, bytes.length - 65_536)));
  if (/\/Encrypt\s+\d+\s+\d+\s+R|\/Encrypt\s*<</.test(head) || /\/Encrypt\s+\d+\s+\d+\s+R|\/Encrypt\s*<</.test(rawTail)) {
    throw new PdfError("This PDF is encrypted or password-protected. Only DRM-free PDFs can be opened.");
  }
}

export function pagesToBlocks(pages: readonly string[]): Omit<Block, "index">[] {
  const blocks: Omit<Block, "index">[] = [];
  pages.forEach((rawPage, idx) => {
    const text = rawPage.replace(/\r\n?/g, "\n").trim();
    if (!text) return;
    blocks.push({ kind: "heading", level: 1, text: `Page ${idx + 1}` });
    for (const para of text.split(/\n[ \t]*\n+/)) {
      const clean = para.replace(/\s*\n\s*/g, " ").replace(/\s+/g, " ").trim();
      if (clean) blocks.push({ kind: "paragraph", text: clean });
    }
  });
  return blocks;
}

export async function parsePdf(bytes: Uint8Array, fileName: string): Promise<PdfBook> {
  validatePdfHeader(bytes);
  const extracted = isTauri()
    ? await tauriInvoke<RustPdfOut>("extract_pdf_pages", { bytes: Array.from(bytes) })
    : await parsePdfFallback(bytes);

  const blocks = pagesToBlocks(extracted.pages);
  if (blocks.length === 0) {
    throw new PdfError("No extractable text found in this PDF (it may be scanned images; OCR is planned).");
  }
  return {
    title: extracted.title || fileName.replace(/\.pdf$/i, "") || fileName,
    author: extracted.author,
    pageCount: extracted.pages.filter((p) => p.trim().length > 0).length,
    blocks,
  };
}
