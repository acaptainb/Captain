/**
 * Renders user text containing LaTeX math to HTML (decision D-025).
 *
 * Delimiters: $…$ and \(…\) inline; $$…$$ and \[…\] display. "\$" is a literal dollar.
 * Safety: every non-math character is HTML-escaped, and KaTeX runs with
 * trust: false (no \href/\url/\includegraphics/\htmlClass etc.), so neither the
 * prose nor the math can inject markup or links.
 */
import katex from "katex";

export type MathToken =
  | { kind: "text"; value: string }
  /** start/end: source indices of the whole segment, delimiters included (end exclusive). */
  | { kind: "inline" | "display"; value: string; start: number; end: number };

export interface SplitResult {
  tokens: MathToken[];
  /** Index of an opening delimiter that was never closed (rest is treated as text). */
  unclosedAt: number | null;
}

const BACKSLASH = "\\";

const OPENERS: { open: string; close: string; kind: "inline" | "display" }[] = [
  { open: "$$", close: "$$", kind: "display" },
  { open: BACKSLASH + "[", close: BACKSLASH + "]", kind: "display" },
  { open: BACKSLASH + "(", close: BACKSLASH + ")", kind: "inline" },
  { open: "$", close: "$", kind: "inline" },
];

const ESCAPED_DOLLAR = BACKSLASH + "$";

/** Finds `close` at or after `from`, skipping backslash-escaped dollars. */
function findClose(src: string, close: string, from: number): number {
  let i = from;
  while (i < src.length) {
    const j = src.indexOf(close, i);
    if (j === -1) return -1;
    if (close.startsWith("$") && j > 0 && src[j - 1] === BACKSLASH) {
      i = j + 1;
      continue;
    }
    return j;
  }
  return -1;
}

export function splitMath(src: string): SplitResult {
  const tokens: MathToken[] = [];
  let text = "";
  let i = 0;
  const flush = () => {
    if (text) tokens.push({ kind: "text", value: text });
    text = "";
  };
  while (i < src.length) {
    if (src.startsWith(ESCAPED_DOLLAR, i)) {
      text += "$";
      i += 2;
      continue;
    }
    const opener = OPENERS.find((o) => src.startsWith(o.open, i));
    if (!opener) {
      text += src[i];
      i++;
      continue;
    }
    const end = findClose(src, opener.close, i + opener.open.length);
    if (end === -1) {
      text += src.slice(i).split(ESCAPED_DOLLAR).join("$");
      flush();
      return { tokens, unclosedAt: i };
    }
    flush();
    const segmentEnd = end + opener.close.length;
    tokens.push({ kind: opener.kind, value: src.slice(i + opener.open.length, end), start: i, end: segmentEnd });
    i = segmentEnd;
  }
  flush();
  return { tokens, unclosedAt: null };
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const KATEX_OPTIONS = { throwOnError: false, trust: false, strict: "ignore", maxExpand: 1000 } as const;

function renderTex(tex: string, displayMode: boolean): string {
  return katex.renderToString(tex, { ...KATEX_OPTIONS, displayMode });
}

/** Errors KaTeX would report for each math segment (for the proof checks). */
export function mathErrors(src: string): { start: number; tex: string; message: string }[] {
  const out: { start: number; tex: string; message: string }[] = [];
  for (const t of splitMath(src).tokens) {
    if (t.kind === "text") continue;
    try {
      katex.renderToString(t.value, { ...KATEX_OPTIONS, throwOnError: true, displayMode: t.kind === "display" });
    } catch (e) {
      out.push({ start: t.start, tex: t.value, message: e instanceof Error ? e.message.replace(/^KaTeX parse error: /, "") : String(e) });
    }
  }
  return out;
}

/**
 * HTML for display. Blank lines separate paragraphs; single newlines become
 * line breaks. Display math renders as a block.
 */
export function renderMathText(src: string): string {
  const paragraphs: string[] = [];
  let current = "";
  const endParagraph = () => {
    if (current.trim()) paragraphs.push(`<div class="mt-para">${current}</div>`);
    current = "";
  };
  for (const t of splitMath(src).tokens) {
    if (t.kind === "text") {
      const parts = t.value.split(/\n[ \t]*\n/);
      parts.forEach((part, idx) => {
        if (idx > 0) endParagraph();
        current += escapeHtml(part).replace(/\n/g, "<br>");
      });
    } else if (t.kind === "inline") {
      current += renderTex(t.value, false);
    } else {
      current += `<div class="mt-display">${renderTex(t.value, true)}</div>`;
    }
  }
  endParagraph();
  return paragraphs.join("");
}
