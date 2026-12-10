/**
 * Codeforces problemset import from a user-supplied file (sprint item 7, decision D-028).
 *
 * The user saves the response of the documented API method
 * https://codeforces.com/api/problemset.problems themselves; Captain makes no
 * network request. The response contains metadata only (contest, index, name,
 * rating, tags, solved count), never statements or editorials, which is what
 * doc 04 §8 allows us to store.
 *
 * The file is untrusted input (doc 06 §7): size, count, types and lengths are
 * validated, and bad entries are skipped with a reason rather than failing the
 * whole import.
 */
import { type ProblemRecord, codeforcesUrl } from "./practice";
import { parseOpenR1Rows } from "./open-r1";
import { mapCodeforcesTags } from "./taxonomy";

export const IMPORT_LIMITS = {
  maxFileBytes: 25 * 1024 * 1024,
  maxProblems: 50_000,
  maxTitleChars: 200,
  maxTags: 30,
  maxTagChars: 60,
} as const;

export class CodeforcesFileError extends Error {}

export interface SkippedEntry {
  key: string;
  reason: string;
}

export interface CodeforcesParseResult {
  problems: ProblemRecord[];
  skipped: SkippedEntry[];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Accepts the full API response ({status, result}) or just its `result` object. */
function extractResult(json: unknown): { problems: unknown[]; statistics: unknown[] } {
  if (!isObject(json)) throw new CodeforcesFileError("The file is not a Codeforces API response (expected a JSON object).");
  let result: unknown = json;
  if ("status" in json) {
    if (json.status !== "OK") {
      const comment = typeof json.comment === "string" ? `: ${json.comment.slice(0, 200)}` : "";
      throw new CodeforcesFileError(`The saved response reports a failed request (status ${String(json.status).slice(0, 20)}${comment}).`);
    }
    result = json.result;
  }
  if (!isObject(result) || !Array.isArray(result.problems)) {
    throw new CodeforcesFileError("No problem list found. Save the response of problemset.problems, not another API method.");
  }
  if (result.problems.length > IMPORT_LIMITS.maxProblems) {
    throw new CodeforcesFileError(`The file lists ${result.problems.length} problems; the limit is ${IMPORT_LIMITS.maxProblems}.`);
  }
  return { problems: result.problems, statistics: Array.isArray(result.problemStatistics) ? result.problemStatistics : [] };
}

function solvedCounts(statistics: unknown[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of statistics) {
    if (!isObject(s) || !Number.isInteger(s.contestId) || typeof s.index !== "string" || !Number.isInteger(s.solvedCount)) continue;
    out.set(`${s.contestId}${s.index.toUpperCase()}`, s.solvedCount as number);
  }
  return out;
}

export function parseCodeforcesProblemset(json: unknown, now: Date, newId: () => string): CodeforcesParseResult {
  const { problems: raw, statistics } = extractResult(json);
  const solved = solvedCounts(statistics);
  const problems: ProblemRecord[] = [];
  const skipped: SkippedEntry[] = [];
  const seen = new Set<string>();
  const addedAt = now.toISOString();

  raw.forEach((entry, i) => {
    const fallbackKey = `entry ${i + 1}`;
    if (!isObject(entry)) return skipped.push({ key: fallbackKey, reason: "not an object" });
    const index = typeof entry.index === "string" ? entry.index.trim().toUpperCase() : "";
    const contestId = entry.contestId;
    const key = Number.isInteger(contestId) && index ? `${contestId}${index}` : fallbackKey;

    if (!Number.isInteger(contestId)) return skipped.push({ key, reason: "no contest ID (not in the main problemset)" });
    const url = codeforcesUrl(key);
    if (!url) return skipped.push({ key, reason: "unrecognised contest ID or problem index" });
    if (seen.has(key)) return skipped.push({ key, reason: "listed twice in the file" });

    const title = typeof entry.name === "string" ? entry.name.trim() : "";
    if (!title) return skipped.push({ key, reason: "missing name" });
    if (title.length > IMPORT_LIMITS.maxTitleChars) return skipped.push({ key, reason: "name too long" });

    const tagsRaw = Array.isArray(entry.tags) ? entry.tags : [];
    const sourceTags = [
      ...new Set(
        tagsRaw
          .filter((t): t is string => typeof t === "string")
          .map((t) => t.trim())
          .filter((t) => t && t.length <= IMPORT_LIMITS.maxTagChars),
      ),
    ].slice(0, IMPORT_LIMITS.maxTags);

    const rating = Number.isInteger(entry.rating) && (entry.rating as number) > 0 && (entry.rating as number) <= 10_000 ? (entry.rating as number) : null;

    seen.add(key);
    problems.push({
      id: newId(),
      source: "codeforces",
      sourceId: key,
      title,
      url,
      editorialUrl: null,
      sourceTags,
      topics: mapCodeforcesTags(sourceTags).topics,
      sourceRating: rating,
      sourceSolvedCount: solved.get(key) ?? null,
      origin: "codeforces-file",
      addedAt,
    });
  });
  return { problems, skipped };
}

/** Parses Codeforces API JSON or open-r1/codeforces JSON/JSONL exports; syntax errors become CodeforcesFileError. */
export function parseCodeforcesFileText(text: string, now: Date, newId: () => string): CodeforcesParseResult {
  const trimmed = text.trim();
  if (!trimmed) throw new CodeforcesFileError("The file is empty.");
  let json: unknown;
  try {
    json = JSON.parse(trimmed);
  } catch {
    // Try JSONL (one Open-R1 JSON object per line).
    if (trimmed.includes("\n")) {
      const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const rows: unknown[] = [];
      for (const line of lines) {
        try {
          rows.push(JSON.parse(line));
        } catch {
          throw new CodeforcesFileError("The file is not valid JSON or JSONL.");
        }
      }
      if (rows.length > IMPORT_LIMITS.maxProblems) {
        throw new CodeforcesFileError(`The file lists ${rows.length} problems; the limit is ${IMPORT_LIMITS.maxProblems}.`);
      }
      return parseOpenR1Rows(rows, "open-r1-file", now, newId);
    }
    throw new CodeforcesFileError("The file is not valid JSON.");
  }
  if (Array.isArray(json)) {
    if (json.length > IMPORT_LIMITS.maxProblems) {
      throw new CodeforcesFileError(`The file lists ${json.length} problems; the limit is ${IMPORT_LIMITS.maxProblems}.`);
    }
    return parseOpenR1Rows(json, "open-r1-file", now, newId);
  }
  if (isObject(json) && Array.isArray(json.rows)) {
    if (json.rows.length > IMPORT_LIMITS.maxProblems) {
      throw new CodeforcesFileError(`The file lists ${json.rows.length} problems; the limit is ${IMPORT_LIMITS.maxProblems}.`);
    }
    return parseOpenR1Rows(json.rows, "open-r1-file", now, newId);
  }
  if (isObject(json) && (isObject(json.row) || typeof json.contest_id === "string" || typeof json.description === "string")) {
    return parseOpenR1Rows([json], "open-r1-file", now, newId);
  }
  return parseCodeforcesProblemset(json, now, newId);
}

export interface ImportPlan {
  toAdd: ProblemRecord[];
  /** Problems already in the user's list; never overwritten (they may hold the user's own edits). */
  alreadyPresent: number;
}

/** Splits parsed problems into new ones and ones already present (O(n) via a key map). */
export function planImport(parsed: readonly ProblemRecord[], existing: readonly ProblemRecord[]): ImportPlan {
  const keyOf = (p: ProblemRecord) => `${p.source}:${p.sourceId?.toUpperCase() ?? ""}`;
  const have = new Set(existing.filter((p) => p.sourceId).map(keyOf));
  const toAdd = parsed.filter((p) => !have.has(keyOf(p)));
  return { toAdd, alreadyPresent: parsed.length - toAdd.length };
}

/** Skip reasons grouped for display: reason → count and a few example keys. */
export function summarizeSkipped(skipped: readonly SkippedEntry[]): { reason: string; count: number; examples: string[] }[] {
  const by = new Map<string, string[]>();
  for (const s of skipped) by.set(s.reason, [...(by.get(s.reason) ?? []), s.key]);
  return [...by.entries()].map(([reason, keys]) => ({ reason, count: keys.length, examples: keys.slice(0, 3) })).sort((a, b) => b.count - a.count);
}
