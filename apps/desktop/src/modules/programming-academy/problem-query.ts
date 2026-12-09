/**
 * Search, filter and paging for the problem list. Thousands of imported
 * problems must never be rendered at once (doc 07 §2: paginate long lists).
 */
import type { ProblemRecord } from "./practice";

export interface ProblemQuery {
  /** Matches title or platform ID, case-insensitive. */
  text: string;
  /** All of these topics must be present. */
  topics: string[];
  minRating: number | null;
  maxRating: number | null;
}

export const EMPTY_QUERY: ProblemQuery = { text: "", topics: [], minRating: null, maxRating: null };

export function queryProblems(problems: readonly ProblemRecord[], q: ProblemQuery): ProblemRecord[] {
  const text = q.text.trim().toLowerCase();
  const ratingFilter = q.minRating !== null || q.maxRating !== null;
  return problems.filter((p) => {
    if (text && !p.title.toLowerCase().includes(text) && !(p.sourceId ?? "").toLowerCase().includes(text)) return false;
    if (!q.topics.every((t) => p.topics.includes(t))) return false;
    if (ratingFilter) {
      // An unrated problem cannot satisfy a rating filter.
      if (p.sourceRating === null) return false;
      if (q.minRating !== null && p.sourceRating < q.minRating) return false;
      if (q.maxRating !== null && p.sourceRating > q.maxRating) return false;
    }
    return true;
  });
}

export interface Page<T> {
  items: T[];
  /** 0-based, clamped into range. */
  page: number;
  pageCount: number;
  total: number;
}

export function paginate<T>(items: readonly T[], page: number, pageSize: number): Page<T> {
  const size = Math.max(1, Math.floor(pageSize));
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const p = Math.min(Math.max(0, Math.floor(page)), pageCount - 1);
  return { items: items.slice(p * size, p * size + size), page: p, pageCount, total: items.length };
}

/** Parses an optional rating bound typed by the user; blank or invalid means "no bound". */
export function parseRatingBound(raw: string): number | null {
  const t = raw.trim();
  if (!/^\d{1,5}$/.test(t)) return null;
  return Number(t);
}
