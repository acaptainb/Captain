import { MEMORY_BACKEND, type StorageBackendInfo } from "../../core/storage";
import type { DocFormat, ParsedDocument } from "./document";

/** A document in the reading library (future tables: books, reading_positions, bookmarks, highlights; doc 02 §8). */
export interface BookRecord {
  /** SHA-256 of the original file (text, or bytes for EPUB). */
  id: string;
  title: string;
  /** From the book's metadata (EPUB); null when unknown. */
  author?: string | null;
  fileName: string;
  format: DocFormat;
  sizeBytes: number;
  wordCount: number;
  blockCount: number;
  /**
   * txt/md: the original text, unmodified (doc 04 §4: preserve the original).
   * epub: the extracted blocks as JSON (derived, rebuildable from `original`).
   */
  text: string;
  /** EPUB: the original file bytes, kept unmodified. */
  original?: Uint8Array;
  importedAt: string;
  lastOpenedAt: string;
}

export interface ReadingPosition {
  bookId: string;
  blockIndex: number;
  updatedAt: string;
}

export interface Bookmark {
  id: string;
  bookId: string;
  blockIndex: number;
  label: string;
  createdAt: string;
}

export interface Highlight {
  id: string;
  bookId: string;
  blockIndex: number;
  /** Offsets into the block's display text, end exclusive. */
  start: number;
  end: number;
  quote: string;
  note: string;
  createdAt: string;
}

export function bookTitle(fileName: string, doc: ParsedDocument, format: DocFormat): string {
  const firstHeading = format === "md" ? doc.toc[0]?.title : undefined;
  return (firstHeading || fileName.replace(/\.[^.]+$/, "")).slice(0, 200);
}

export interface ReaderStore {
  readonly backend: StorageBackendInfo;
  saveBook(b: BookRecord): Promise<void>;
  getBook(id: string): Promise<BookRecord | null>;
  /** Most recently opened first. */
  listBooks(): Promise<BookRecord[]>;
  savePosition(p: ReadingPosition): Promise<void>;
  getPosition(bookId: string): Promise<ReadingPosition | null>;
  saveBookmark(b: Bookmark): Promise<void>;
  deleteBookmark(id: string): Promise<void>;
  listBookmarks(bookId: string): Promise<Bookmark[]>;
  saveHighlight(h: Highlight): Promise<void>;
  deleteHighlight(id: string): Promise<void>;
  listHighlights(bookId: string): Promise<Highlight[]>;
}

export class MemoryReaderStore implements ReaderStore {
  readonly backend = MEMORY_BACKEND;
  private books = new Map<string, BookRecord>();
  private positions = new Map<string, ReadingPosition>();
  private bookmarks = new Map<string, Bookmark>();
  private highlights = new Map<string, Highlight>();

  async saveBook(b: BookRecord) {
    this.books.set(b.id, structuredClone(b));
  }
  async getBook(id: string) {
    const b = this.books.get(id);
    return b ? structuredClone(b) : null;
  }
  async listBooks() {
    return [...this.books.values()].sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt)).map((b) => structuredClone(b));
  }
  async savePosition(p: ReadingPosition) {
    this.positions.set(p.bookId, { ...p });
  }
  async getPosition(bookId: string) {
    const p = this.positions.get(bookId);
    return p ? { ...p } : null;
  }
  async saveBookmark(b: Bookmark) {
    this.bookmarks.set(b.id, { ...b });
  }
  async deleteBookmark(id: string) {
    this.bookmarks.delete(id);
  }
  async listBookmarks(bookId: string) {
    return [...this.bookmarks.values()].filter((b) => b.bookId === bookId).sort((a, b) => a.blockIndex - b.blockIndex).map((b) => ({ ...b }));
  }
  async saveHighlight(h: Highlight) {
    this.highlights.set(h.id, { ...h });
  }
  async deleteHighlight(id: string) {
    this.highlights.delete(id);
  }
  async listHighlights(bookId: string) {
    return [...this.highlights.values()]
      .filter((h) => h.bookId === bookId)
      .sort((a, b) => a.blockIndex - b.blockIndex || a.start - b.start)
      .map((h) => ({ ...h }));
  }
}
