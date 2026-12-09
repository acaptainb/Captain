/**
 * Display runs for a block of text: Bionic-style emphasis and highlights.
 *
 * This is purely a presentation layer (doc 04 §7): concatenating the runs
 * always reproduces the original text exactly, character for character, so
 * highlight offsets and copy/paste stay correct. Bionic-style emphasis is a
 * preference, not a proven reading-speed aid (doc 03 §09).
 */

export interface Run {
  text: string;
  bold: boolean;
  /** Highlight this run belongs to, if any. */
  highlightId: string | null;
}

export interface HighlightRange {
  id: string;
  /** Character offsets into the block text, end exclusive. */
  start: number;
  end: number;
}

/** A word, keeping contractions like "isn't" / "it’s" whole. */
const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;

/** Number of leading characters to emphasise in a word of `len` letters. */
export function emphasisLength(len: number, ratio: number): number {
  if (len <= 0) return 0;
  if (len <= 3) return 1;
  return Math.min(len, Math.max(1, Math.ceil(len * ratio)));
}

/** Bold/non-bold segments for a string; non-word characters are never bold. */
export function bionicSegments(text: string, ratio: number): { text: string; bold: boolean }[] {
  const out: { text: string; bold: boolean }[] = [];
  let pos = 0;
  for (const m of text.matchAll(WORD)) {
    const at = m.index ?? 0;
    if (at > pos) out.push({ text: text.slice(pos, at), bold: false });
    const k = emphasisLength(m[0].length, ratio);
    out.push({ text: m[0].slice(0, k), bold: true });
    if (k < m[0].length) out.push({ text: m[0].slice(k), bold: false });
    pos = at + m[0].length;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), bold: false });
  return out;
}

/**
 * Splits `text` at highlight boundaries, then (optionally) applies Bionic
 * emphasis inside each piece. Overlapping highlights: the earlier-starting one wins.
 */
export function renderRuns(text: string, highlights: readonly HighlightRange[], bionicRatio: number | null): Run[] {
  const valid = highlights
    .map((h) => ({ ...h, start: Math.max(0, h.start), end: Math.min(text.length, h.end) }))
    .filter((h) => h.end > h.start)
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const pieces: { text: string; highlightId: string | null }[] = [];
  let pos = 0;
  for (const h of valid) {
    if (h.end <= pos) continue;
    const start = Math.max(h.start, pos);
    if (start > pos) pieces.push({ text: text.slice(pos, start), highlightId: null });
    pieces.push({ text: text.slice(start, h.end), highlightId: h.id });
    pos = h.end;
  }
  if (pos < text.length) pieces.push({ text: text.slice(pos), highlightId: null });

  const runs: Run[] = [];
  for (const p of pieces) {
    if (bionicRatio === null) {
      runs.push({ text: p.text, bold: false, highlightId: p.highlightId });
      continue;
    }
    for (const seg of bionicSegments(p.text, bionicRatio)) runs.push({ ...seg, highlightId: p.highlightId });
  }
  return runs;
}
