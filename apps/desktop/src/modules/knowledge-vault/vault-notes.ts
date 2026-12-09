/**
 * Knowledge Vault notes and concept links (doc 03 §01, module 1).
 */
import { safeHttpUrl } from "../../shared/urls";

export interface ConceptLink {
  moduleId: string;
  collection: string;
  id: string;
  label: string;
}

export interface VaultNote {
  id: string;
  title: string;
  folder: string;
  tags: string[];
  body: string;
  sourceUrl: string | null;
  links: ConceptLink[];
  createdAt: string;
  updatedAt: string;
}

export interface VaultNoteDraft {
  title: string;
  folder: string;
  tags: string;
  body: string;
  sourceUrl: string;
}

export const EMPTY_NOTE_DRAFT: VaultNoteDraft = {
  title: "",
  folder: "General",
  tags: "",
  body: "",
  sourceUrl: "",
};

export const MAX_NOTE_TITLE = 200;
export const MAX_NOTE_BODY = 50_000;

export function normalizeTags(raw: string): string[] {
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const t = part.trim().toLowerCase().replace(/\s+/g, "-").slice(0, 40);
    if (t) seen.add(t);
  }
  return [...seen].slice(0, 20);
}

export type NoteDraftResult = { ok: true; note: VaultNote } | { ok: false; errors: string[] };

export function noteFromDraft(
  draft: VaultNoteDraft,
  id: string,
  now: Date,
  existing?: Pick<VaultNote, "createdAt" | "links">,
): NoteDraftResult {
  const errors: string[] = [];
  const title = draft.title.trim();
  const body = draft.body.trim();
  const folder = draft.folder.trim() || "General";
  if (!title) errors.push("Title is required.");
  else if (title.length > MAX_NOTE_TITLE) errors.push(`Title must be at most ${MAX_NOTE_TITLE} characters.`);
  if (!body) errors.push("Note body is required.");
  else if (body.length > MAX_NOTE_BODY) errors.push(`Note body must be at most ${MAX_NOTE_BODY} characters.`);
  let sourceUrl: string | null = null;
  if (draft.sourceUrl.trim()) {
    sourceUrl = safeHttpUrl(draft.sourceUrl);
    if (!sourceUrl) errors.push("Source link must be an http(s) URL.");
  }
  if (errors.length > 0) return { ok: false, errors };
  const iso = now.toISOString();
  return {
    ok: true,
    note: {
      id,
      title,
      folder: folder.slice(0, 60),
      tags: normalizeTags(draft.tags),
      body,
      sourceUrl,
      links: existing?.links ? [...existing.links] : [],
      createdAt: existing?.createdAt ?? iso,
      updatedAt: iso,
    },
  };
}

export function addConceptLink(note: VaultNote, link: ConceptLink, now: Date): VaultNote {
  if (note.links.some((l) => l.collection === link.collection && l.id === link.id)) return note;
  return { ...note, links: [...note.links, link], updatedAt: now.toISOString() };
}

export function removeConceptLink(note: VaultNote, collection: string, id: string, now: Date): VaultNote {
  return {
    ...note,
    links: note.links.filter((l) => !(l.collection === collection && l.id === id)),
    updatedAt: now.toISOString(),
  };
}

export function exportVaultJson(notes: readonly VaultNote[], exportedAt: Date): string {
  return JSON.stringify(
    {
      schema: "captain-knowledge-vault-v1",
      exportedAt: exportedAt.toISOString(),
      noteCount: notes.length,
      notes,
    },
    null,
    2,
  );
}
