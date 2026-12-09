import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toNavigateTarget, useFocusTarget, useNavigateItem } from "../../core/focus";
import type { SearchResult } from "../../core/search";
import { useServices } from "../../core/services";
import { safeHttpUrl } from "../../shared/urls";
import {
  addConceptLink,
  EMPTY_NOTE_DRAFT,
  exportVaultJson,
  noteFromDraft,
  removeConceptLink,
  type VaultNote,
  type VaultNoteDraft,
} from "./vault-notes";

const newId = () => crypto.randomUUID();

interface LibraryCounts {
  notes: number;
  books: number;
  cpProblems: number;
  putnamProblems: number;
  datasets: number;
  quantum: number;
  physics: number;
  chess: number;
}

export function KnowledgeVaultView() {
  const { vaultNotes, reader, practice, putnam, quant, quantum, physics, chess, search } = useServices();
  const focusId = useFocusTarget("vault-notes");
  const navigate = useNavigateItem();
  const [notes, setNotes] = useState<VaultNote[]>([]);
  const [counts, setCounts] = useState<LibraryCounts | null>(null);
  const [folderFilter, setFolderFilter] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(focusId);
  const [draft, setDraft] = useState<VaultNoteDraft>(EMPTY_NOTE_DRAFT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [libQuery, setLibQuery] = useState("");
  const [libHits, setLibHits] = useState<SearchResult[]>([]);
  const [linkQuery, setLinkQuery] = useState("");
  const [linkCandidates, setLinkCandidates] = useState<SearchResult[]>([]);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const editorRef = useRef<HTMLElement>(null);

  const refresh = useCallback(async () => {
    const [n, b, cp, pu, ds, qu, ph, ch] = await Promise.all([
      vaultNotes.listNotes(),
      reader.listBooks(),
      practice.listProblems(),
      putnam.listProblems(),
      quant.listDatasets(),
      quantum.listExperiments(),
      physics.listExperiments(),
      chess.listGames(),
    ]);
    setNotes(n);
    setCounts({
      notes: n.length,
      books: b.length,
      cpProblems: cp.length,
      putnamProblems: pu.length,
      datasets: ds.length,
      quantum: qu.length,
      physics: ph.length,
      chess: ch.length,
    });
  }, [vaultNotes, reader, practice, putnam, quant, quantum, physics, chess]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (focusId && notes.some((n) => n.id === focusId)) setSelectedId(focusId);
  }, [focusId, notes]);

  useEffect(() => {
    const q = libQuery.trim();
    if (!q) {
      setLibHits([]);
      return;
    }
    let cancelled = false;
    void search.search(q, 20).then((r) => !cancelled && setLibHits(r));
    return () => {
      cancelled = true;
    };
  }, [libQuery, search]);

  useEffect(() => {
    const q = linkQuery.trim();
    if (!q) {
      setLinkCandidates([]);
      return;
    }
    let cancelled = false;
    void search.search(q, 8).then((r) => !cancelled && setLinkCandidates(r));
    return () => {
      cancelled = true;
    };
  }, [linkQuery, search]);

  const folders = useMemo(() => [...new Set(notes.map((n) => n.folder))].sort(), [notes]);
  const visible = useMemo(() => (folderFilter ? notes.filter((n) => n.folder === folderFilter) : notes), [notes, folderFilter]);
  const selected = useMemo(() => notes.find((n) => n.id === selectedId) ?? visible[0] ?? null, [notes, selectedId, visible]);

  const submitNote = async (e: FormEvent) => {
    e.preventDefault();
    const prev = editingId ? notes.find((n) => n.id === editingId) : undefined;
    const res = noteFromDraft(draft, editingId ?? newId(), new Date(), prev);
    if (!res.ok) {
      setErrors(res.errors);
      return;
    }
    setErrors([]);
    await vaultNotes.saveNote(res.note);
    setDraft(EMPTY_NOTE_DRAFT);
    setEditingId(null);
    setSelectedId(res.note.id);
    await refresh();
  };

  const startEdit = (n: VaultNote) => {
    setEditingId(n.id);
    setDraft({
      title: n.title,
      folder: n.folder,
      tags: n.tags.join(", "),
      body: n.body,
      sourceUrl: n.sourceUrl ?? "",
    });
    setErrors([]);
    editorRef.current?.scrollIntoView({ block: "nearest" });
  };

  const attachLink = async (r: SearchResult) => {
    if (!selected) return;
    const updated = addConceptLink(
      selected,
      { moduleId: r.moduleId, collection: r.collection, id: r.id, label: r.title.replace(/[\uE000\uE001]/g, "") },
      new Date(),
    );
    await vaultNotes.saveNote(updated);
    setLinkQuery("");
    setLinkCandidates([]);
    await refresh();
  };

  const detachLink = async (collection: string, id: string) => {
    if (!selected) return;
    await vaultNotes.saveNote(removeConceptLink(selected, collection, id, new Date()));
    await refresh();
  };

  const exportNotes = () => {
    const json = exportVaultJson(notes, new Date());
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `captain-knowledge-vault-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setExportNotice("Exported unencrypted JSON backup of your Knowledge Vault notes.");
  };

  return (
    <div className="knowledge-vault">
      <section className="panel">
        <h2>Library overview</h2>
        {counts ? (
          <div className="kpi-row">
            <div className="stat-tile">
              <span className="stat-label">Vault notes</span>
              <span className="stat-tile-value">{counts.notes}</span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Books</span>
              <span className="stat-tile-value">{counts.books}</span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">CP problems</span>
              <span className="stat-tile-value">{counts.cpProblems}</span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Putnam</span>
              <span className="stat-tile-value">{counts.putnamProblems}</span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Quant datasets</span>
              <span className="stat-tile-value">{counts.datasets}</span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Labs & Chess</span>
              <span className="stat-tile-value">{counts.quantum + counts.physics + counts.chess}</span>
            </div>
          </div>
        ) : (
          <p className="muted">Loading library…</p>
        )}

        <div className="measure-bar">
          <input
            type="search"
            aria-label="Search across vault and modules"
            placeholder="Search notes, books, problems, datasets, experiments…"
            value={libQuery}
            onChange={(e) => setLibQuery(e.target.value)}
            style={{ flex: 1 }}
          />
          <button type="button" onClick={exportNotes} disabled={notes.length === 0}>
            Export notes JSON
          </button>
        </div>
        {exportNotice && (
          <p className="notice" role="status">
            {exportNotice}
          </p>
        )}
        {libHits.length > 0 && (
          <ul className="vault-search-results">
            {libHits.map((r) => (
              <li key={`${r.collection}/${r.id}`}>
                <button
                  type="button"
                  className="link"
                  onClick={() => navigate?.(toNavigateTarget(r))}
                >
                  <strong>{r.title.replace(/[\uE000\uE001]/g, "")}</strong>{" "}
                  <span className="muted">({r.kind})</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel">
        <div className="measure-bar">
          <h2>Notes & Concept Cards ({visible.length})</h2>
          {folders.length > 0 && (
            <label>
              Folder{" "}
              <select aria-label="Filter by folder" value={folderFilter} onChange={(e) => setFolderFilter(e.target.value)}>
                <option value="">All folders</option>
                {folders.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {visible.length === 0 ? (
          <p className="muted empty-vault">No Knowledge Vault notes yet. Add one below.</p>
        ) : (
          <table className="table vault-notes-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Folder</th>
                <th>Tags</th>
                <th>Links</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((n) => (
                <tr key={n.id} className={selected?.id === n.id ? "selected" : undefined}>
                  <td>
                    <button type="button" className="link" onClick={() => setSelectedId(n.id)}>
                      {n.title}
                    </button>
                  </td>
                  <td>{n.folder}</td>
                  <td>{n.tags.join(", ") || "—"}</td>
                  <td>{n.links.length}</td>
                  <td>
                    <button type="button" className="link" onClick={() => startEdit(n)}>
                      Edit
                    </button>{" "}
                    <button
                      type="button"
                      className="link"
                      onClick={() => {
                        void vaultNotes.deleteNote(n.id).then(refresh);
                      }}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {selected && (
          <article className="vault-detail">
            <h3>{selected.title}</h3>
            <p className="muted">
              Folder: {selected.folder}
              {selected.tags.length > 0 ? ` · Tags: ${selected.tags.join(", ")}` : ""}
            </p>
            <p className="vault-body">{selected.body}</p>
            {selected.sourceUrl && safeHttpUrl(selected.sourceUrl) && (
              <p>
                Source:{" "}
                <a href={safeHttpUrl(selected.sourceUrl)!} target="_blank" rel="noreferrer">
                  {selected.sourceUrl}
                </a>
              </p>
            )}
            <div className="vault-links">
              <h4>Connected items across Captain</h4>
              {selected.links.length === 0 ? (
                <p className="muted">No concept links yet.</p>
              ) : (
                <ul>
                  {selected.links.map((l) => (
                    <li key={`${l.collection}/${l.id}`}>
                      <button
                        type="button"
                        className="link"
                        onClick={() => navigate?.({ moduleId: l.moduleId, collection: l.collection, id: l.id })}
                      >
                        {l.label}
                      </button>{" "}
                      <button type="button" className="link muted" onClick={() => void detachLink(l.collection, l.id)}>
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <input
                type="search"
                aria-label="Connect Captain item"
                placeholder="Search any book, problem, dataset, or experiment to link…"
                value={linkQuery}
                onChange={(e) => setLinkQuery(e.target.value)}
              />
              {linkCandidates.length > 0 && (
                <ul className="vault-link-candidates">
                  {linkCandidates.map((c) => (
                    <li key={`${c.collection}/${c.id}`}>
                      <button type="button" className="link" onClick={() => void attachLink(c)}>
                        + Link {c.title.replace(/[\uE000\uE001]/g, "")} ({c.kind})
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </article>
        )}
      </section>

      <section className="panel add-vault-note" ref={editorRef}>
        <h2>{editingId ? "Edit note" : "Add note"}</h2>
        <form onSubmit={(e) => void submitNote(e)} className="vault-form">
          <div className="form-grid">
            <label>
              Title
              <input name="title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            </label>
            <label>
              Folder / subject
              <input name="folder" value={draft.folder} onChange={(e) => setDraft({ ...draft, folder: e.target.value })} />
            </label>
          </div>
          <div className="form-grid">
            <label>
              Tags (comma-separated)
              <input name="tags" value={draft.tags} onChange={(e) => setDraft({ ...draft, tags: e.target.value })} />
            </label>
            <label>
              Source URL (optional)
              <input name="sourceUrl" value={draft.sourceUrl} onChange={(e) => setDraft({ ...draft, sourceUrl: e.target.value })} />
            </label>
          </div>
          <label>
            Notes
            <textarea name="body" rows={4} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
          </label>
          {errors.length > 0 && (
            <ul className="errors" role="alert">
              {errors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          )}
          <div className="actions">
            <button type="submit" className="primary">
              {editingId ? "Save changes" : "Save note"}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setDraft(EMPTY_NOTE_DRAFT);
                  setErrors([]);
                }}
              >
                Cancel edit
              </button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}
