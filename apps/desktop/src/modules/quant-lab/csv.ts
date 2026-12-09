/**
 * Historical price CSV import (doc 03 §05, doc 04 §10, doc 08 Hour 19–21).
 *
 * The CSV is untrusted input: it is parsed with a strict RFC 4180 reader,
 * every row is validated, and bad rows are skipped with a reason rather than
 * guessed at. Dates must be unambiguous (ISO YYYY-MM-DD, optionally with a
 * time); "03/04/2024" is rejected because it could be March or April.
 */

export const CSV_LIMITS = { maxFileBytes: 20 * 1024 * 1024, maxRows: 200_000 } as const;

export class CsvError extends Error {}

/** RFC 4180 parser: quoted fields, doubled quotes, CRLF/LF, configurable delimiter. */
export function parseCsv(text: string, delimiter = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
      continue;
    }
    if (c === '"' && field === "") inQuotes = true;
    else if (c === delimiter) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (inQuotes) throw new CsvError("A quoted field is never closed.");
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

/** Picks the delimiter that splits the header line into the most fields. */
export function detectDelimiter(text: string): string {
  const firstLine = text.replace(/^﻿/, "").split(/\r?\n/, 1)[0] ?? "";
  let best = ",";
  let bestCount = 0;
  for (const d of [",", ";", "\t"]) {
    const n = firstLine.split(d).length;
    if (n > bestCount) {
      best = d;
      bestCount = n;
    }
  }
  return best;
}

export interface Bar {
  /** ISO date (YYYY-MM-DD) or ISO date-time, as given. */
  date: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number;
  adjClose: number | null;
  volume: number | null;
}

export type Column = "date" | "open" | "high" | "low" | "close" | "adjClose" | "volume";

const ALIASES: Record<Column, string[]> = {
  date: ["date", "datetime", "timestamp", "time", "day"],
  open: ["open", "o"],
  high: ["high", "h"],
  low: ["low", "l"],
  close: ["close", "c", "last", "price"],
  adjClose: ["adj close", "adj_close", "adjclose", "adjusted close", "adjusted_close", "adj. close"],
  volume: ["volume", "vol", "v"],
};

export interface SkippedRow {
  /** 1-based line number in the file (header is line 1). */
  line: number;
  reason: string;
}

export interface OhlcvParseResult {
  bars: Bar[];
  columns: Column[];
  skipped: SkippedRow[];
  warnings: string[];
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const SLASH_YMD = /^(\d{4})\/(\d{2})\/(\d{2})$/;

/** Returns a normalised ISO date string, or null if the value is not an unambiguous valid date. */
export function parseDate(raw: string): string | null {
  const t = raw.trim();
  const slash = SLASH_YMD.exec(t);
  const iso = slash ? `${slash[1]}-${slash[2]}-${slash[3]}` : t;
  const m = ISO_DATE.exec(iso);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return iso;
}

function parseNumber(raw: string | undefined): number | null | "invalid" {
  if (raw === undefined) return null;
  const t = raw.trim();
  if (t === "" || /^(null|nan|n\/a|na|-)$/i.test(t)) return null;
  const n = Number(t.replace(/,(?=\d{3}(\D|$))/g, ""));
  return Number.isFinite(n) ? n : "invalid";
}

export function parseOhlcv(text: string): OhlcvParseResult {
  const delimiter = detectDelimiter(text);
  const rows = parseCsv(text, delimiter);
  if (rows.length < 2) throw new CsvError("The file needs a header row and at least one data row.");
  if (rows.length - 1 > CSV_LIMITS.maxRows) throw new CsvError(`The file has ${rows.length - 1} rows; the limit is ${CSV_LIMITS.maxRows}.`);

  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  const index: Partial<Record<Column, number>> = {};
  for (const col of Object.keys(ALIASES) as Column[]) {
    const at = header.findIndex((h) => ALIASES[col].includes(h));
    if (at !== -1) index[col] = at;
  }
  if (index.date === undefined) throw new CsvError("No date column found (expected a header such as Date).");
  if (index.close === undefined && index.adjClose === undefined) throw new CsvError("No close price column found (expected Close or Adj Close).");
  const columns = (Object.keys(index) as Column[]).sort((a, b) => index[a]! - index[b]!);

  const byDate = new Map<string, Bar>();
  const skipped: SkippedRow[] = [];
  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const date = parseDate(r[index.date!] ?? "");
    if (!date) return skipped.push({ line, reason: "date missing or not in YYYY-MM-DD form" });
    const values: Partial<Record<Column, number | null>> = {};
    for (const col of ["open", "high", "low", "close", "adjClose", "volume"] as const) {
      if (index[col] === undefined) continue;
      const v = parseNumber(r[index[col]!]);
      if (v === "invalid") return skipped.push({ line, reason: `${col} is not a number` });
      values[col] = v;
    }
    const close = values.close ?? values.adjClose ?? null;
    if (close === null) return skipped.push({ line, reason: "no close price" });
    for (const col of ["open", "high", "low", "close", "adjClose"] as const) {
      const v = values[col];
      if (v !== undefined && v !== null && v <= 0) return skipped.push({ line, reason: `${col} must be positive` });
    }
    if (values.volume !== undefined && values.volume !== null && values.volume < 0) return skipped.push({ line, reason: "volume is negative" });
    const { open = null, high = null, low = null } = values;
    if (high !== null && low !== null && high < low) return skipped.push({ line, reason: "high is below low" });
    const rawClose = values.close ?? close;
    if (high !== null && Math.max(open ?? rawClose, rawClose) > high * (1 + 1e-9)) return skipped.push({ line, reason: "open/close above high" });
    if (low !== null && Math.min(open ?? rawClose, rawClose) < low * (1 - 1e-9)) return skipped.push({ line, reason: "open/close below low" });
    if (byDate.has(date)) return skipped.push({ line, reason: "duplicate date" });
    byDate.set(date, { date, open, high, low, close: rawClose, adjClose: values.adjClose ?? null, volume: values.volume ?? null });
  });

  const bars = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const warnings: string[] = [];
  const wasSorted = [...byDate.keys()].every((d, i, arr) => i === 0 || arr[i - 1]! <= d);
  if (!wasSorted) warnings.push("Rows were not in date order; they have been sorted oldest first.");
  if (index.adjClose === undefined) warnings.push("No adjusted close column: splits and dividends are not accounted for unless the prices are already adjusted.");
  if (index.open === undefined) warnings.push("No open column: trades will execute at the next day's close.");
  return { bars, columns, skipped, warnings };
}
