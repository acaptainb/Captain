/**
 * Loader and parser for open-r1/codeforces (CC-BY-4.0) offline problem packs
 * and Hugging Face JSON/JSONL exports.
 */
import { type ProblemExample, type ProblemRecord, codeforcesUrl } from "./practice";
import { mapCodeforcesTags } from "./taxonomy";

export interface OpenR1PackEntry {
  sourceId: string;
  title: string;
  rating: number | null;
  tags: string[];
  timeLimitSeconds: number | null;
  memoryLimitMb: number | null;
  description: string | null;
  inputFormat: string | null;
  outputFormat: string | null;
  interactionFormat: string | null;
  note: string | null;
  examples: ProblemExample[];
  editorial: string | null;
}

export interface OpenR1Skipped {
  key: string;
  reason: string;
}

export const OPEN_R1_LICENSE = "CC-BY-4.0 (open-r1/codeforces)";
export const OPEN_R1_COUNT = 468;

/**
 * Codeforces / Polygon statements encode inline math with triple dollars
 * (`$$$x + 1$$$`). Convert them to `$x + 1$` so KaTeX `MathText` renders cleanly.
 */
export function normalizeCfMath(text: string): string {
  return text.replace(/\$\$\$([\s\S]*?)\$\$\$/g, (_, tex: string) => `$${tex}$`);
}

function asStr(v: unknown, maxLen = 40_000): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s ? s.slice(0, maxLen) : null;
}

function asExamples(v: unknown): ProblemExample[] {
  if (!Array.isArray(v)) return [];
  const out: ProblemExample[] = [];
  for (const item of v.slice(0, 8)) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const input = typeof rec.input === "string" ? rec.input.slice(0, 8000) : "";
    const output = typeof rec.output === "string" ? rec.output.slice(0, 8000) : "";
    if (input || output) out.push({ input, output });
  }
  return out;
}

/**
 * Parses either compact pack entries or raw `open-r1/codeforces` rows
 * (direct row objects or `{ row: ... }` wrappers from datasets-server).
 */
export function parseOpenR1Rows(
  rawRows: readonly unknown[],
  origin: "open-r1-pack" | "open-r1-file",
  now: Date,
  newId: () => string,
): { problems: ProblemRecord[]; skipped: OpenR1Skipped[] } {
  const problems: ProblemRecord[] = [];
  const skipped: OpenR1Skipped[] = [];
  const seen = new Set<string>();
  const addedAt = now.toISOString();

  rawRows.forEach((entryRaw, i) => {
    const fallbackKey = `entry ${i + 1}`;
    if (!entryRaw || typeof entryRaw !== "object" || Array.isArray(entryRaw)) {
      skipped.push({ key: fallbackKey, reason: "not an object" });
      return;
    }
    const obj = entryRaw as Record<string, unknown>;
    const row = obj.row && typeof obj.row === "object" && !Array.isArray(obj.row) ? (obj.row as Record<string, unknown>) : obj;

    const contest = typeof row.contest_id === "string" ? row.contest_id.trim() : typeof row.contest_id === "number" ? String(row.contest_id) : "";
    const idx = typeof row.index === "string" ? row.index.trim().toUpperCase() : "";
    const rawKey =
      asStr(row.sourceId, 30)?.toUpperCase() ||
      (contest && idx ? `${contest}${idx}` : "") ||
      (typeof row.id === "string" ? row.id.replace("/", "").trim().toUpperCase() : "");

    const key = rawKey || fallbackKey;
    const url = rawKey ? codeforcesUrl(rawKey) : null;
    if (!rawKey || !url) {
      skipped.push({ key, reason: "unrecognised contest ID or problem index" });
      return;
    }
    if (seen.has(rawKey)) {
      skipped.push({ key: rawKey, reason: "listed twice in the dataset" });
      return;
    }

    const title = asStr(row.title, 200) || asStr(row.name, 200);
    if (!title) {
      skipped.push({ key: rawKey, reason: "missing title" });
      return;
    }

    const tagsRaw = Array.isArray(row.tags) ? row.tags : [];
    const sourceTags = [
      ...new Set(tagsRaw.filter((t): t is string => typeof t === "string").map((t) => t.trim()).filter((t) => t && t.length <= 60)),
    ].slice(0, 30);

    const ratingRaw = typeof row.rating === "number" ? row.rating : Number(row.rating);
    const sourceRating = Number.isInteger(ratingRaw) && ratingRaw > 0 && ratingRaw <= 10_000 ? ratingRaw : null;

    const timeLimit = typeof row.timeLimitSeconds === "number" ? row.timeLimitSeconds : typeof row.time_limit === "number" ? row.time_limit : null;
    const memLimit = typeof row.memoryLimitMb === "number" ? row.memoryLimitMb : typeof row.memory_limit === "number" ? row.memory_limit : null;

    seen.add(rawKey);
    problems.push({
      id: newId(),
      source: "codeforces",
      sourceId: rawKey,
      title,
      url,
      editorialUrl: null,
      sourceTags,
      topics: mapCodeforcesTags(sourceTags).topics,
      sourceRating,
      sourceSolvedCount: null,
      timeLimitSeconds: timeLimit,
      memoryLimitMb: memLimit,
      statement: asStr(row.description) ?? asStr(row.statement),
      inputFormat: asStr(row.inputFormat) ?? asStr(row.input_format),
      outputFormat: asStr(row.outputFormat) ?? asStr(row.output_format),
      interactionFormat: asStr(row.interactionFormat) ?? asStr(row.interaction_format),
      note: asStr(row.note),
      examples: asExamples(row.examples),
      editorial: asStr(row.editorial),
      license: OPEN_R1_LICENSE,
      origin,
      addedAt,
    });
  });

  return { problems, skipped };
}

const PACK_LOADERS = import.meta.glob<{ default: OpenR1PackEntry[] }>("./packs/open-r1-*.json");

/**
 * Dynamically imports the bundled open-r1/codeforces chunked JSON files so
 * start-up JS and initial view chunks stay small and within Vite budgets.
 */
export async function loadOpenR1Pack(now: Date, newId: () => string): Promise<ProblemRecord[]> {
  const keys = Object.keys(PACK_LOADERS).sort((a, b) => {
    const na = Number(/open-r1-(\d+)\.json$/.exec(a)?.[1] ?? 0);
    const nb = Number(/open-r1-(\d+)\.json$/.exec(b)?.[1] ?? 0);
    return na - nb;
  });
  const modules = await Promise.all(keys.map((k) => PACK_LOADERS[k]!()));
  const rows = modules.flatMap((m) => (Array.isArray(m.default) ? m.default : []));
  return parseOpenR1Rows(rows, "open-r1-pack", now, newId).problems;
}
