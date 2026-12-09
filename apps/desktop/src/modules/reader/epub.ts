/**
 * EPUB text extraction (doc 03 §09, doc 04 §3 "EPUB: parse metadata, spine,
 * chapters ... and text"). The book's HTML is never rendered: chapters are
 * parsed with DOMParser (an inert document, so scripts never run) and only
 * text is taken. DRM-protected books are refused, never circumvented (doc 04 §7).
 */
import { ZipError, ZipReader } from "../../shared/zip";
import type { Block } from "./document";

export class EpubError extends Error {}

export interface EpubBook {
  title: string | null;
  author: string | null;
  language: string | null;
  /** Blocks in reading (spine) order, without indices. */
  blocks: Omit<Block, "index">[];
  /** Spine items that could not be read (skipped, reported to the user). */
  skipped: string[];
}

const HEADINGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);
const PARAGRAPHS = new Set(["p", "li", "dt", "dd", "figcaption", "caption", "blockquote", "td", "th"]);
const SKIP = new Set(["script", "style", "head", "nav", "noscript", "template", "svg", "math", "object", "iframe"]);
const BLOCKISH = new Set([...HEADINGS, ...PARAGRAPHS, "pre", "div", "section", "article", "aside", "header", "footer", "main", "ul", "ol", "dl", "table", "tbody", "thead", "tr", "figure", "hr", "body"]);

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

function parseXml(text: string, type: DOMParserSupportedType): Document {
  return new DOMParser().parseFromString(text, type);
}

/** Resolves an href relative to a file inside the archive (no "..", no leading "/"). */
export function resolveHref(base: string, href: string): string {
  const clean = decodeURIComponent(href.split("#")[0]!.split("?")[0]!);
  const parts = (clean.startsWith("/") ? [] : base.split("/").slice(0, -1)).concat(clean.replace(/^\/+/, "").split("/"));
  const out: string[] = [];
  for (const p of parts) {
    if (p === "" || p === ".") continue;
    if (p === "..") out.pop();
    else out.push(p);
  }
  return out.join("/");
}

/** Text of an inline run, skipping script/style and similar. */
function inlineText(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? "";
  if (node.nodeType !== 1) return "";
  const el = node as Element;
  if (SKIP.has(el.localName.toLowerCase())) return "";
  if (el.localName.toLowerCase() === "br") return " ";
  return [...el.childNodes].map(inlineText).join("");
}

/**
 * Text blocks from one XHTML chapter. Walks child nodes so that inline text
 * mixed with block elements (e.g. `<div>Intro<p>Para</p></div>`) is kept:
 * runs of inline content become paragraphs, flushed at each block element.
 */
export function chapterBlocks(doc: Document): Omit<Block, "index">[] {
  const out: Omit<Block, "index">[] = [];
  const isBlock = (n: Node) => n.nodeType === 1 && BLOCKISH.has((n as Element).localName.toLowerCase());

  const walkContainer = (el: Element) => {
    let run = "";
    const flush = () => {
      const text = norm(run);
      if (text) out.push({ kind: "paragraph", text });
      run = "";
    };
    for (const child of el.childNodes) {
      if (isBlock(child)) {
        flush();
        walkBlock(child as Element);
      } else {
        run += inlineText(child);
      }
    }
    flush();
  };

  const walkBlock = (el: Element) => {
    const tag = el.localName.toLowerCase();
    if (SKIP.has(tag)) return;
    if (HEADINGS.has(tag)) {
      const text = norm(inlineText(el));
      if (text) out.push({ kind: "heading", level: Number(tag[1]), text });
      return;
    }
    if (tag === "pre") {
      const text = (el.textContent ?? "").replace(/\s+$/, "");
      if (text.trim()) out.push({ kind: "pre", text });
      return;
    }
    // Paragraph-like and container elements alike: inline runs become paragraphs, block children recurse.
    walkContainer(el);
  };

  const body = doc.querySelector("body") ?? doc.documentElement;
  if (body) walkContainer(body);
  return out;
}

export async function parseEpub(bytes: Uint8Array): Promise<EpubBook> {
  let zip: ZipReader;
  try {
    zip = new ZipReader(bytes);
  } catch (e) {
    throw new EpubError(e instanceof ZipError ? `Not a readable EPUB: ${e.message}.` : "Not a readable EPUB.");
  }
  if (zip.has("META-INF/encryption.xml") || zip.has("META-INF/rights.xml")) {
    throw new EpubError("This EPUB is DRM-protected or encrypted. Captain only opens books without DRM and does not remove protection.");
  }
  try {
    const container = parseXml(await zip.readText("META-INF/container.xml"), "application/xml");
    const opfPath = container.querySelector("rootfile")?.getAttribute("full-path");
    if (!opfPath) throw new EpubError("The EPUB has no package file (container.xml lists no rootfile).");
    const opf = parseXml(await zip.readText(opfPath), "application/xml");
    if (opf.querySelector("parsererror")) throw new EpubError("The EPUB's package file is not valid XML.");

    const meta = (name: string) => norm([...opf.getElementsByTagNameNS("*", name)][0]?.textContent ?? "") || null;
    const manifest = new Map<string, { href: string; type: string }>();
    for (const item of opf.getElementsByTagNameNS("*", "item")) {
      const id = item.getAttribute("id");
      const href = item.getAttribute("href");
      if (id && href) manifest.set(id, { href: resolveHref(opfPath, href), type: item.getAttribute("media-type") ?? "" });
    }
    const spine = [...opf.getElementsByTagNameNS("*", "itemref")]
      .filter((r) => r.getAttribute("linear") !== "no")
      .map((r) => manifest.get(r.getAttribute("idref") ?? ""))
      .filter((m): m is { href: string; type: string } => !!m && /html/.test(m.type));
    if (spine.length === 0) throw new EpubError("The EPUB has no readable chapters.");

    const blocks: Omit<Block, "index">[] = [];
    const skipped: string[] = [];
    for (const [n, item] of spine.entries()) {
      let doc: Document;
      try {
        const text = await zip.readText(item.href);
        doc = parseXml(text, "application/xhtml+xml");
        if (doc.querySelector("parsererror")) doc = parseXml(text, "text/html");
      } catch (e) {
        if (e instanceof ZipError && /zip bomb|size limit/.test(e.message)) throw e;
        skipped.push(item.href);
        continue;
      }
      const chapter = chapterBlocks(doc);
      if (chapter.length === 0) continue;
      // Every chapter starts a page: give it a heading if it has none of its own.
      const first = chapter[0]!;
      if (!(first.kind === "heading" && (first.level ?? 1) <= 2)) {
        const title = norm(doc.querySelector("title")?.textContent ?? "") || `Section ${n + 1}`;
        blocks.push({ kind: "heading", level: 2, text: title });
      }
      blocks.push(...chapter);
    }
    if (blocks.length === 0) throw new EpubError("The EPUB contains no text.");
    return { title: meta("title"), author: meta("creator"), language: meta("language"), blocks, skipped };
  } catch (e) {
    if (e instanceof EpubError) throw e;
    if (e instanceof ZipError) throw new EpubError(`The EPUB could not be read: ${e.message}.`);
    throw new EpubError("The EPUB could not be read.");
  }
}
