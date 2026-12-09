/** Command palette model (doc 01 §6: global command palette). Pure; no React. */

export interface Command {
  id: string;
  title: string;
  /** Secondary text, e.g. module status. Not matched against the query. */
  hint?: string;
  /** Extra words that should match (e.g. "zetamac" for the math gym). */
  keywords?: string[];
  run: () => void;
}

/**
 * Match quality, higher is better; null means no match.
 *  4: title starts with query   3: a word in the title starts with query
 *  2: substring of title/keywords   1: characters appear in order (fuzzy)
 */
export function matchScore(cmd: Command, query: string): number | null {
  const q = query.trim().toLowerCase();
  if (q === "") return 0;
  const title = cmd.title.toLowerCase();
  if (title.startsWith(q)) return 4;
  if (title.split(/[^a-z0-9]+/).some((w) => w.startsWith(q))) return 3;
  const haystacks = [title, ...(cmd.keywords ?? []).map((k) => k.toLowerCase())];
  if (haystacks.some((h) => h.includes(q))) return 2;
  let i = 0;
  for (const ch of title) if (ch === q[i]) i++;
  return i === q.length ? 1 : null;
}

/** Filter and rank; equal scores keep their original order (stable). */
export function filterCommands(commands: readonly Command[], query: string): Command[] {
  return commands
    .map((c, idx) => ({ c, idx, score: matchScore(c, query) }))
    .filter((x): x is { c: Command; idx: number; score: number } => x.score !== null)
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .map((x) => x.c);
}
