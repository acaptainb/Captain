/**
 * Library-wide search (sprint items 2 and 5, D-048).
 *
 * Each searchable collection declares what text represents a record. The
 * desktop app writes that text into a SQLite FTS5 index in the same
 * transaction as the record; the browser build searches its in-memory stores
 * with the same matching rules (every word must match as a word prefix,
 * case- and accent-insensitive, title matches first).
 *
 * Walk-forward tests (D-049) and paper portfolios (D-050) are searchable too.
 * Reader books and Putnam problems are indexed inside the encrypted SQLCipher
 * database (D-045).
 *
 * Deliberately NOT searchable: programming attempts (free notes and code), and
 * problem tags/topics (they would bypass the no-spoiler setting in the result list).
 */
import type { PhysicsExperiment } from "../modules/physics-lab/physics-store";
import { formatEng } from "../modules/physics-lab/units";
import type { ProblemRecord } from "../modules/programming-academy/practice";
import type { PutnamProblem } from "../modules/putnam-academy/putnam";
import type { PaperPortfolio } from "../modules/quant-lab/paper";
import type { BacktestRun, Dataset, WalkForwardRun } from "../modules/quant-lab/quant-store";
import type { Experiment } from "../modules/quantum-studio/quantum-store";
import type { BookRecord } from "../modules/reader/reader-store";
import type { SavedChessGame } from "../modules/chess-strategy/chess-store";
import type { VaultNote } from "../modules/knowledge-vault/vault-notes";

/** Matched terms are wrapped in these private-use characters (never HTML). */
export const MARK_START = "";
export const MARK_END = "";

export const MAX_TITLE_CHARS = 500;
/** Characters, so the UTF-8 size stays under the Rust limit of 200 KiB. */
export const MAX_BODY_CHARS = 60_000;

export interface SearchText {
  title: string;
  body: string;
}

export interface SearchHit {
  collection: string;
  id: string;
  /** Title with matches marked. */
  title: string;
  /** Part of the body around the matches, marked; may be empty. */
  snippet: string;
}

export interface SearchResult extends SearchHit {
  moduleId: string;
  kind: string;
}

export interface SearchSource<T = never> {
  collection: string;
  moduleId: string;
  /** Shown next to each result, e.g. "Price dataset". */
  kind: string;
  text(value: T): SearchText;
}

const clean = (t: SearchText): SearchText => ({
  title: t.title.replace(/[]/g, "").slice(0, MAX_TITLE_CHARS),
  body: t.body.replace(/[]/g, "").slice(0, MAX_BODY_CHARS),
});
const join = (parts: readonly (string | number | null | undefined | false)[]) => parts.filter((p) => p !== null && p !== undefined && p !== false && p !== "").join(" · ");

/** A record whose shape the extractor does not expect is indexed as empty: search must never make a save fail. */
function source<T>(s: SearchSource<T>): SearchSource<unknown> {
  return {
    ...s,
    text: (v) => {
      try {
        return clean(s.text(v as T));
      } catch {
        return { title: "", body: "" };
      }
    },
  };
}

export const SEARCH_SOURCES: readonly SearchSource<unknown>[] = [
  source<ProblemRecord>({
    collection: "cp-problems",
    moduleId: "programming-academy",
    kind: "Programming problem",
    text: (p) => ({ title: p.title, body: join([p.source, p.sourceId, p.sourceRating !== null && `rated ${p.sourceRating}`]) }),
  }),
  source<Dataset>({
    collection: "quant-datasets",
    moduleId: "quant-lab",
    kind: "Price dataset",
    text: (d) => ({
      title: `${d.symbol} daily prices`,
      body: join([d.provider, d.currency, d.priceBasis, d.fileName, d.bars.length > 0 && `${d.bars[0]!.date.slice(0, 10)} to ${d.bars.at(-1)!.date.slice(0, 10)}`, `retrieved ${d.retrievedOn}`]),
    }),
  }),
  source<BacktestRun>({
    collection: "quant-runs",
    moduleId: "quant-lab",
    kind: "Backtest run",
    text: (r) => ({ title: `Backtest ${r.datasetLabel}`, body: join([`SMA ${r.params.fast}/${r.params.slow}`, `fee ${r.params.feeBps} bps`, `slippage ${r.params.slippageBps} bps`, r.createdAt.slice(0, 10)]) }),
  }),
  source<WalkForwardRun>({
    collection: "quant-walkforward",
    moduleId: "quant-lab",
    kind: "Walk-forward test",
    text: (r) => ({
      title: `Walk-forward ${r.datasetLabel}`,
      body: join([
        r.options.anchored ? "anchored" : "rolling",
        `train ${r.options.trainBars}`,
        `test ${r.options.testBars}`,
        `${r.folds.length} folds`,
        `fast ${r.options.fastCandidates.join(" ")}`,
        `slow ${r.options.slowCandidates.join(" ")}`,
        `out of sample ${r.outOfSampleFrom} to ${r.outOfSampleTo}`,
        r.createdAt.slice(0, 10),
      ]),
    }),
  }),
  source<PaperPortfolio>({
    collection: "quant-portfolios",
    moduleId: "quant-lab",
    kind: "Paper portfolio",
    text: (p) => ({
      title: p.name,
      body: join(["paper trading", p.settings.instruments.map((i) => i.symbol).join(" "), `started ${p.settings.startDate}`, `simulated date ${p.currentDate}`, `${p.orders.length} orders`]),
    }),
  }),
  source<Experiment>({
    collection: "quantum-experiments",
    moduleId: "quantum-studio",
    kind: "Quantum experiment",
    text: (e) => ({ title: e.name, body: join([`${e.circuit.qubits} qubit${e.circuit.qubits === 1 ? "" : "s"}`, [...new Set(e.circuit.ops.map((o) => o.gate))].join(" ")]) }),
  }),
  source<PhysicsExperiment>({
    collection: "physics-experiments",
    moduleId: "physics-lab",
    kind: "Physics experiment",
    text: (e) => ({ title: e.name, body: join(["Series RLC step response", `R ${formatEng(e.params.R, "Ω")}`, `L ${formatEng(e.params.L, "H")}`, `C ${formatEng(e.params.C, "F")}`]) }),
  }),
  source<BookRecord>({
    collection: "reader-books",
    moduleId: "reader",
    kind: "Book / document",
    text: (b) => {
      let bodyText = b.text;
      if (b.format === "epub" || b.format === "pdf") {
        try {
          const parsed = JSON.parse(b.text) as { blocks?: { text: string }[] };
          bodyText = (parsed.blocks ?? []).map((blk) => blk.text).join("\n");
        } catch {
          bodyText = "";
        }
      }
      return { title: b.title, body: join([b.author, b.fileName, b.format.toUpperCase(), bodyText]) };
    },
  }),
  source<PutnamProblem>({
    collection: "putnam-problems",
    moduleId: "putnam-academy",
    kind: "Putnam problem",
    // Topics are omitted so Ctrl+K search respects no-spoiler mode.
    text: (p) => ({ title: `${p.year} ${p.exam}${p.number}`, body: join([p.statement]) }),
  }),
  source<VaultNote>({
    collection: "vault-notes",
    moduleId: "knowledge-vault",
    kind: "Vault note",
    text: (n) => ({ title: n.title, body: join([n.folder, n.tags.join(" "), n.body]) }),
  }),
  source<SavedChessGame>({
    collection: "chess-games",
    moduleId: "chess-strategy",
    kind: "Chess study",
    text: (g) => ({ title: g.title, body: join([g.notes, g.pgn]) }),
  }),
];

export const searchSourceFor = (collection: string) => SEARCH_SOURCES.find((s) => s.collection === collection);

export function toResult(hit: SearchHit): SearchResult | null {
  const s = searchSourceFor(hit.collection);
  return s ? { ...hit, moduleId: s.moduleId, kind: s.kind } : null;
}

/** Splits marked text into plain and highlighted runs for rendering. */
export function markedParts(text: string): { text: string; mark: boolean }[] {
  const parts: { text: string; mark: boolean }[] = [];
  for (const [i, chunk] of text.split(MARK_START).entries()) {
    if (i === 0) {
      if (chunk) parts.push({ text: chunk, mark: false });
      continue;
    }
    const end = chunk.indexOf(MARK_END);
    if (end < 0) {
      parts.push({ text: chunk, mark: true });
    } else {
      if (end > 0) parts.push({ text: chunk.slice(0, end), mark: true });
      const rest = chunk.slice(end + 1).replaceAll(MARK_END, "");
      if (rest) parts.push({ text: rest, mark: false });
    }
  }
  return parts;
}

export const unmarked = (text: string) => text.replace(/[]/g, "");

// ---------------------------------------------------------------------------
// In-memory matching with the same rules as the FTS5 query (Rust `fts_query`).
// ---------------------------------------------------------------------------

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const WORD = /[\p{L}\p{N}]+/gu;

/** Query words: letters and digits only, at most 8, each at most 64 characters. */
export function queryWords(query: string): string[] {
  return (fold(query).match(WORD) ?? []).slice(0, 8).map((w) => w.slice(0, 64));
}

function markWords(text: string, words: readonly string[]): { marked: string; hits: number[] } {
  let out = "";
  let last = 0;
  const hits: number[] = [];
  for (const m of text.matchAll(WORD)) {
    const w = fold(m[0]);
    if (words.some((q) => w.startsWith(q))) {
      out += text.slice(last, m.index) + MARK_START + m[0] + MARK_END;
      last = m.index + m[0].length;
      hits.push(m.index);
    }
  }
  return { marked: out + text.slice(last), hits };
}

function snippetOf(body: string, words: readonly string[], maxWords = 16): string {
  const tokens = [...body.matchAll(WORD)];
  if (tokens.length === 0) return "";
  const firstHit = Math.max(0, tokens.findIndex((t) => words.some((q) => fold(t[0]).startsWith(q))));
  const startTok = Math.max(0, Math.min(firstHit - 3, tokens.length - maxWords));
  const endTok = Math.min(tokens.length, startTok + maxWords);
  const from = startTok === 0 ? 0 : tokens[startTok]!.index;
  const to = endTok === tokens.length ? body.length : tokens[endTok - 1]!.index + tokens[endTok - 1]![0].length;
  return (startTok > 0 ? "…" : "") + markWords(body.slice(from, to), words).marked + (endTok < tokens.length ? "…" : "");
}

export interface MemoryDoc extends SearchText {
  collection: string;
  id: string;
}

/** Every query word must prefix-match a word of the title or body. Title matches rank first. */
export function matchDocs(query: string, docs: readonly MemoryDoc[], limit: number): SearchHit[] {
  const words = queryWords(query);
  if (words.length === 0) return [];
  const scored: { hit: SearchHit; score: number }[] = [];
  for (const d of docs) {
    const titleWords = (fold(d.title).match(WORD) ?? []);
    const bodyWords = (fold(d.body).match(WORD) ?? []);
    let score = 0;
    let all = true;
    for (const q of words) {
      const inTitle = titleWords.filter((w) => w.startsWith(q)).length;
      const inBody = bodyWords.filter((w) => w.startsWith(q)).length;
      if (inTitle + inBody === 0) {
        all = false;
        break;
      }
      score += 10 * inTitle + inBody;
    }
    if (!all) continue;
    scored.push({ hit: { collection: d.collection, id: d.id, title: markWords(d.title, words).marked, snippet: snippetOf(d.body, words) }, score });
  }
  scored.sort((a, b) => b.score - a.score || a.hit.collection.localeCompare(b.hit.collection) || a.hit.id.localeCompare(b.hit.id));
  return scored.slice(0, Math.min(limit, 100)).map((s) => s.hit);
}

// ---------------------------------------------------------------------------
// Services
// ---------------------------------------------------------------------------

export interface SearchService {
  /** Ranked results across every searchable collection. */
  search(query: string, limit?: number): Promise<SearchResult[]>;
  /** Rebuilds missing index entries (desktop); returns the collections rebuilt. */
  ensureIndexed(): Promise<string[]>;
  /** Rebuilds the whole index from the stored records; returns the number of entries. */
  rebuild(): Promise<number>;
}

export type Invoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

/** Desktop: the SQLite FTS5 index in the Rust core. */
export class SqliteSearchService implements SearchService {
  constructor(private readonly invoke: Invoke) {}

  async search(query: string, limit = 30): Promise<SearchResult[]> {
    if (queryWords(query).length === 0) return [];
    const hits = await this.invoke<SearchHit[]>("search", { query, limit });
    return hits.map(toResult).filter((r): r is SearchResult => r !== null);
  }

  private async reindex(collection: string): Promise<number> {
    const src = searchSourceFor(collection)!;
    const raw = await this.invoke<string[]>("record_list", { collection, descending: false, limit: null });
    const entries = raw.map((r) => {
      const v = JSON.parse(r) as { id: string };
      return { id: v.id, ...src.text(v) };
    });
    return this.invoke<number>("search_reindex", { collection, entries });
  }

  async ensureIndexed(): Promise<string[]> {
    const status = await this.invoke<{ collection: string; records: number; indexed: number }[]>("search_status");
    const stale = status.filter((s) => s.records !== s.indexed && searchSourceFor(s.collection)).map((s) => s.collection);
    for (const c of stale) await this.reindex(c);
    return stale;
  }

  async rebuild(): Promise<number> {
    let n = 0;
    for (const s of SEARCH_SOURCES) n += await this.reindex(s.collection);
    return n;
  }
}

/** Browser build: searches the in-memory stores directly with the same rules. */
export class MemorySearchService implements SearchService {
  constructor(private readonly lists: Readonly<Record<string, () => Promise<readonly unknown[]>>>) {}

  private async docs(): Promise<MemoryDoc[]> {
    const out: MemoryDoc[] = [];
    for (const s of SEARCH_SOURCES) {
      const list = this.lists[s.collection];
      if (!list) continue;
      for (const v of await list()) out.push({ collection: s.collection, id: (v as { id: string }).id, ...s.text(v) });
    }
    return out;
  }

  async search(query: string, limit = 30): Promise<SearchResult[]> {
    if (queryWords(query).length === 0) return [];
    return matchDocs(query, await this.docs(), limit)
      .map(toResult)
      .filter((r): r is SearchResult => r !== null);
  }

  async ensureIndexed(): Promise<string[]> {
    return [];
  }

  async rebuild(): Promise<number> {
    return (await this.docs()).length;
  }
}
