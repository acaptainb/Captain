import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { markedParts, queryWords, type SearchResult, type SearchService, unmarked } from "../core/search";
import { type Command, filterCommands } from "./commands";

/** Renders search highlights as <mark> elements; the text is never parsed as HTML. */
export function Marked({ text }: { text: string }) {
  return (
    <>
      {markedParts(text).map((p, i) => (p.mark ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>))}
    </>
  );
}

type Entry = { kind: "command"; command: Command } | { kind: "item"; result: SearchResult };

type ItemState = { query: string; results: SearchResult[]; error: string | null };

/** Waits this long after the last keystroke before searching saved items. */
const SEARCH_DELAY_MS = 120;

export function CommandPalette({
  commands,
  onClose,
  search,
  onOpenResult,
}: {
  commands: readonly Command[];
  onClose: () => void;
  /** Library-wide search over saved items; omitted = commands only. */
  search?: SearchService;
  onOpenResult?: (r: SearchResult) => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const [items, setItems] = useState<ItemState | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const results = useMemo(() => filterCommands(commands, query), [commands, query]);
  const searchable = !!search && queryWords(query).length > 0;

  useEffect(() => inputRef.current?.focus(), []);
  useEffect(() => setSelected(0), [query]);

  useEffect(() => {
    if (!search || !searchable) return;
    let cancelled = false;
    const t = setTimeout(() => {
      search.search(query, 20).then(
        (r) => !cancelled && setItems({ query, results: r, error: null }),
        (e: unknown) => !cancelled && setItems({ query, results: [], error: e instanceof Error ? e.message : String(e) }),
      );
    }, SEARCH_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [search, searchable, query]);

  // Results for an older query are never shown or selectable.
  const current = searchable && items?.query === query ? items : null;
  const pending = searchable && !current;
  const entries: Entry[] = [...results.map((command) => ({ kind: "command" as const, command })), ...(current?.results ?? []).map((result) => ({ kind: "item" as const, result }))];

  const run = (e: Entry | undefined) => {
    if (!e) return;
    onClose();
    if (e.kind === "command") e.command.run();
    else onOpenResult?.(e.result);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelected((i) => (entries.length === 0 ? 0 : (i + 1) % entries.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelected((i) => (entries.length === 0 ? 0 : (i - 1 + entries.length) % entries.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(entries[selected]);
    }
  };

  const option = (i: number) => ({
    id: `palette-opt-${i}`,
    role: "option",
    "aria-selected": i === selected,
    onMouseEnter: () => setSelected(i),
    onClick: () => run(entries[i]),
  });

  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Command palette and search" onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          className="palette-input"
          placeholder={search ? "Type a command, or search your saved items…" : "Type a command or environment…"}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={entries[selected] ? `palette-opt-${selected}` : undefined}
        />
        <ul id="palette-list" role="listbox" className="palette-list">
          {results.map((c, i) => (
            <li key={c.id} {...option(i)} className={i === selected ? "selected" : undefined}>
              <span>{c.title}</span>
              {c.hint && <span className="muted">{c.hint}</span>}
            </li>
          ))}
          {current && current.results.length > 0 && (
            <li role="presentation" className="palette-group">
              Saved items
            </li>
          )}
          {current?.results.map((r, j) => {
            const i = results.length + j;
            return (
              <li key={`${r.collection}/${r.id}`} {...option(i)} aria-label={`${unmarked(r.title)}, ${r.kind}`} className={`palette-item${i === selected ? " selected" : ""}`}>
                <span className="palette-item-title">
                  <Marked text={r.title} />
                </span>
                <span className="muted">{r.kind}</span>
                {r.snippet && (
                  <span className="palette-snippet">
                    <Marked text={r.snippet} />
                  </span>
                )}
              </li>
            );
          })}
          {current?.error && (
            <li role="presentation" className="errors palette-empty">
              Search failed: {current.error}
            </li>
          )}
          {entries.length === 0 && !pending && !current?.error && <li className="muted palette-empty">{search ? "No matching commands or saved items" : "No matching commands"}</li>}
          {pending && (
            <li role="presentation" className="muted palette-empty palette-searching">
              Searching saved items…
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}
