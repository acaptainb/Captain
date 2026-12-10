import { type CSSProperties, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusTarget } from "../../core/focus";
import { useServices } from "../../core/services";
import { READER_LIMITS, type Block, buildPages, contentHash, formatFromName, pageOfBlock, pageRange, parseDocument, searchBlocks } from "./document";
import { bytesHash } from "../../shared/hash";
import { parseEpub } from "./epub";
import { parsePdf } from "./pdf";
import { type BookRecord, type Bookmark, type Highlight, bookTitle } from "./reader-store";
import { renderRuns } from "./runs";
import { useAppSettings } from "../../core/app-settings";
import { FONT_STACKS, type ReaderMode, type ReaderSettings, SETTING_RANGES } from "./settings";

const newId = () => crypto.randomUUID();
const POSITION_SAVE_MS = 500;

export function ReaderView() {
  const focusId = useFocusTarget("reader-books");
  const [openId, setOpenId] = useState<string | null>(focusId);
  return openId ? <BookView bookId={openId} onClose={() => setOpenId(null)} /> : <Library onOpen={setOpenId} />;
}

// ---------------------------------------------------------------------------
// Library
// ---------------------------------------------------------------------------

function Library({ onOpen }: { onOpen: (id: string) => void }) {
  const { reader } = useServices();
  const [books, setBooks] = useState<(BookRecord & { progress: number })[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      const list = await reader.listBooks();
      const withProgress = await Promise.all(
        list.map(async (b) => {
          const pos = await reader.getPosition(b.id);
          return { ...b, progress: pos && b.blockCount ? Math.round(((pos.blockIndex + 1) / b.blockCount) * 100) : 0 };
        }),
      );
      setBooks(withProgress);
    })();
  }, [reader]);

  const openFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const format = formatFromName(file.name);
    if (!format) return setError("Only .txt, .md, .epub and .pdf files can be opened.");
    if (file.size > READER_LIMITS.maxFileBytes) return setError(`The file is larger than ${READER_LIMITS.maxFileBytes / 1048576} MB.`);
    setBusy(true);
    try {
      const now = new Date().toISOString();
      let id: string;
      let make: () => Promise<Omit<BookRecord, "id" | "importedAt" | "lastOpenedAt">>;
      if (format === "epub" || format === "pdf") {
        const bytes = new Uint8Array(await file.arrayBuffer());
        id = await bytesHash(bytes);
        make = async () => {
          const book = format === "epub" ? await parseEpub(bytes) : await parsePdf(bytes, file.name);
          const text = JSON.stringify({ blocks: book.blocks });
          const doc = parseDocument(text, format);
          return { title: (book.title ?? file.name.replace(/\.[^.]+$/, "")).slice(0, 200), author: book.author, fileName: file.name, format, sizeBytes: file.size, wordCount: doc.wordCount, blockCount: doc.blocks.length, text, original: bytes };
        };
      } else {
        const text = await file.text();
        id = await contentHash(text);
        make = async () => {
          const doc = parseDocument(text, format);
          if (doc.blocks.length === 0) throw new Error("The file has no readable text.");
          return { title: bookTitle(file.name, doc, format), fileName: file.name, format, sizeBytes: file.size, wordCount: doc.wordCount, blockCount: doc.blocks.length, text };
        };
      }
      const existing = await reader.getBook(id);
      if (existing) await reader.saveBook({ ...existing, lastOpenedAt: now });
      else await reader.saveBook({ id, ...(await make()), importedAt: now, lastOpenedAt: now });
      onOpen(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The file could not be read.");
      setBusy(false);
    }
  };

  return (
    <>
      <section className="panel reader-open">
        <h2>Open a document</h2>
        <p className="muted">
          Plain text, Markdown, DRM-free EPUB, and text PDF files you own or may use. Originals stay unmodified in the encrypted object store; reading styles are a display layer only.
        </p>
        <input type="file" accept=".txt,.md,.markdown,.epub,.pdf,text/plain,text/markdown,application/epub+zip,application/pdf" aria-label="Open document" disabled={busy} onChange={(e) => void openFile(e.target.files?.[0])} />
        {error && (
          <p className="errors" role="alert">
            {error}
          </p>
        )}
      </section>
      <section className="panel">
        <h2>Library</h2>
        {!books ? (
          <p className="muted">Loading…</p>
        ) : books.length === 0 ? (
          <p className="muted empty-library">No documents yet.</p>
        ) : (
          <table className="table library-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Words</th>
                <th>Progress</th>
                <th>Last opened</th>
              </tr>
            </thead>
            <tbody>
              {books.map((b) => (
                <tr key={b.id}>
                  <td>
                    <button className="link" onClick={() => onOpen(b.id)}>
                      {b.title}
                    </button>
                    {b.author && <div className="muted book-author">{b.author}</div>}
                  </td>
                  <td>{b.wordCount.toLocaleString()}</td>
                  <td className="progress-cell">{b.progress}%</td>
                  <td className="muted">{new Date(b.lastOpenedAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------
// Book
// ---------------------------------------------------------------------------

/** Character offset of (node, offset) within `root`'s text, independent of the spans used for styling. */
function textOffset(root: Node, node: Node, offset: number): number {
  const r = document.createRange();
  r.selectNodeContents(root);
  r.setEnd(node, offset);
  return r.toString().length;
}

/**
 * The block element containing a selection boundary. The boundary node may be a
 * text node or (e.g. after a triple-click) the block element itself.
 */
function blockOf(node: Node): HTMLElement | null {
  const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  return el?.closest<HTMLElement>("[data-block]") ?? null;
}

interface PendingSelection {
  blockIndex: number;
  start: number;
  end: number;
  quote: string;
}

function BookView({ bookId, onClose }: { bookId: string; onClose: () => void }) {
  const { reader } = useServices();
  const [book, setBook] = useState<BookRecord | null>(null);
  // Typography lives in app settings (saved in the desktop app, unlike book content).
  const { settings: app, update: updateApp } = useAppSettings();
  const settings = app.reader;
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [page, setPage] = useState(0);
  const [topBlock, setTopBlock] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<PendingSelection | null>(null);
  const [note, setNote] = useState("");

  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollTarget = useRef<number | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);
  /** Top visible block; null until the saved position has loaded, so nothing can overwrite it with 0. */
  const lastTop = useRef<number | null>(null);

  const [missing, setMissing] = useState(false);

  const doc = useMemo(() => (book ? parseDocument(book.text, book.format) : null), [book]);
  const pages = useMemo(() => (doc ? buildPages(doc.blocks) : [0]), [doc]);
  const highlightsByBlock = useMemo(() => {
    const m = new Map<number, Highlight[]>();
    for (const h of highlights) m.set(h.blockIndex, [...(m.get(h.blockIndex) ?? []), h]);
    return m;
  }, [highlights]);

  // Load the book, its annotations, settings and saved position.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [b, bm, hl, pos] = await Promise.all([
        reader.getBook(bookId),
        reader.listBookmarks(bookId),
        reader.listHighlights(bookId),
        reader.getPosition(bookId),
      ]);
      if (cancelled) return;
      if (!b) return setMissing(true);
      const start = Math.min(pos?.blockIndex ?? 0, b.blockCount - 1);
      setBookmarks(bm);
      setHighlights(hl);
      setBook(b);
      lastTop.current = start;
      setTopBlock(start);
      setPage(pageOfBlock(buildPages(parseDocument(b.text, b.format).blocks), start));
      scrollTarget.current = start;
    })();
    return () => {
      cancelled = true;
    };
  }, [reader, bookId]);

  const savePosition = useCallback(
    (blockIndex: number) => void reader.savePosition({ bookId, blockIndex, updatedAt: new Date().toISOString() }),
    [reader, bookId],
  );

  // Flush the position when leaving the book.
  useEffect(
    () => () => {
      window.clearTimeout(saveTimer.current);
      // Leaving before the book loaded (or React StrictMode's dev re-mount) must not reset the position.
      if (lastTop.current !== null) savePosition(lastTop.current);
    },
    [savePosition],
  );

  // After a page renders, scroll to a requested block (open, TOC, search, bookmark).
  useEffect(() => {
    const target = scrollTarget.current;
    if (target === null || !scrollRef.current) return;
    const el = scrollRef.current.querySelector<HTMLElement>(`[data-block="${target}"]`);
    if (!el) return;
    // .reader-scroll is position: relative, so offsetTop is measured from it.
    scrollRef.current.scrollTop = el.offsetTop;
    scrollTarget.current = null;
  });

  const goToBlock = (blockIndex: number) => {
    scrollTarget.current = blockIndex;
    setPage(pageOfBlock(pages, blockIndex));
    setTopBlock(blockIndex);
    lastTop.current = blockIndex;
    savePosition(blockIndex);
  };

  const onScroll = () => {
    const container = scrollRef.current;
    if (!container) return;
    const top = container.getBoundingClientRect().top;
    const blocks = container.querySelectorAll<HTMLElement>("[data-block]");
    for (const el of blocks) {
      if (el.getBoundingClientRect().bottom > top + 4) {
        const idx = Number(el.dataset.block);
        if (idx !== lastTop.current) {
          lastTop.current = idx;
          setTopBlock(idx);
          window.clearTimeout(saveTimer.current);
          saveTimer.current = window.setTimeout(() => savePosition(idx), POSITION_SAVE_MS);
        }
        return;
      }
    }
  };

  // Track text selections inside a single block; they become the pending highlight.
  useEffect(() => {
    const onSelection = () => {
      const sel = document.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0 || !scrollRef.current) return;
      const range = sel.getRangeAt(0);
      const startBlock = blockOf(range.startContainer);
      const endBlock = blockOf(range.endContainer);
      if (!startBlock || startBlock !== endBlock || !scrollRef.current.contains(startBlock)) return;
      const start = textOffset(startBlock, range.startContainer, range.startOffset);
      const end = textOffset(startBlock, range.endContainer, range.endOffset);
      const quote = range.toString();
      if (end > start && quote.trim()) setPending({ blockIndex: Number(startBlock.dataset.block), start, end, quote });
    };
    document.addEventListener("selectionchange", onSelection);
    return () => document.removeEventListener("selectionchange", onSelection);
  }, []);

  const updateSettings = (patch: Partial<ReaderSettings>) => {
    updateApp({ reader: { ...settings, ...patch } });
  };

  if (missing) {
    return (
      <section className="panel" role="alert">
        <p>This document is no longer in the library.</p>
        <button onClick={onClose}>← Library</button>
      </section>
    );
  }
  if (!book || !doc) return <p className="muted">Loading…</p>;

  const [from, to] = pageRange(pages, page, doc.blocks.length);
  const visible = doc.blocks.slice(from, to);
  const hits = searchBlocks(doc.blocks, query, 50);
  const progress = Math.round(((topBlock + 1) / doc.blocks.length) * 100);
  const bionic = settings.mode === "bionic" ? settings.bionicRatio : null;
  const pageStyle = {
    fontFamily: FONT_STACKS[settings.font],
    fontSize: `${settings.fontSize}px`,
    lineHeight: settings.lineHeight,
    maxWidth: `${settings.measure}ch`,
    "--para-gap": `${settings.paragraphSpacing}em`,
  } as CSSProperties;

  const saveHighlight = async () => {
    if (!pending) return;
    const h: Highlight = { id: newId(), bookId, ...pending, note: note.trim(), createdAt: new Date().toISOString() };
    await reader.saveHighlight(h);
    setHighlights(await reader.listHighlights(bookId));
    setPending(null);
    setNote("");
    document.getSelection()?.removeAllRanges();
  };

  const addBookmark = async () => {
    const b = doc.blocks[topBlock];
    await reader.saveBookmark({ id: newId(), bookId, blockIndex: topBlock, label: (b?.text ?? "").slice(0, 60), createdAt: new Date().toISOString() });
    setBookmarks(await reader.listBookmarks(bookId));
  };

  return (
    <div className="reader">
      <div className="reader-toolbar">
        <button onClick={onClose}>← Library</button>
        {doc.toc.length > 0 && (
          <select aria-label="Contents" value="" onChange={(e) => e.target.value && goToBlock(Number(e.target.value))}>
            <option value="">Contents…</option>
            {doc.toc.map((t) => (
              <option key={t.blockIndex} value={t.blockIndex}>
                {"  ".repeat(Math.max(0, t.level - 1)) + t.title}
              </option>
            ))}
          </select>
        )}
        <button disabled={page === 0} onClick={() => goToBlock(pages[page - 1]!)} aria-label="Previous page">
          ←
        </button>
        <span className="muted page-label">
          Page {page + 1} of {pages.length} · {progress}%
        </span>
        <button disabled={page >= pages.length - 1} onClick={() => goToBlock(pages[page + 1]!)} aria-label="Next page">
          →
        </button>
        <span className="spacer" />
        <button onClick={() => void addBookmark()}>Bookmark here</button>
        <button className={showSettings ? "active" : ""} onClick={() => setShowSettings((s) => !s)}>
          Aa
        </button>
      </div>

      {showSettings && <SettingsPanel settings={settings} onChange={updateSettings} />}

      <div className="reader-body">
        <div ref={scrollRef} className={`reader-scroll theme-${settings.theme}`} onScroll={onScroll}>
          <h1 className="reader-title">{book.title}</h1>
          <article className={`reader-page mode-${settings.mode}`} style={pageStyle}>
            {visible.map((b) => (
              <BlockView
                key={b.index}
                block={b}
                bionic={b.kind === "pre" ? null : bionic}
                highlights={highlightsByBlock.get(b.index) ?? NO_HIGHLIGHTS}
                dimmed={settings.mode === "focus" && b.index !== topBlock}
              />
            ))}
          </article>
          <div className="reader-page-end">
            {page < pages.length - 1 ? <button onClick={() => goToBlock(pages[page + 1]!)}>Continue to page {page + 2} →</button> : <p className="muted">End of document.</p>}
          </div>
        </div>

        <aside className="reader-side">
          <input aria-label="Search in document" placeholder="Search in document" value={query} onChange={(e) => setQuery(e.target.value)} />
          {query.trim().length >= 2 && (
            <ul className="search-hits">
              {hits.length === 0 && <li className="muted">No matches.</li>}
              {hits.map((h) => (
                <li key={h.blockIndex}>
                  <button className="link" onClick={() => goToBlock(h.blockIndex)}>
                    {h.snippet}
                  </button>
                </li>
              ))}
            </ul>
          )}

          <h3>Selection</h3>
          {pending ? (
            <div className="pending-highlight">
              <blockquote>{pending.quote.length > 160 ? `${pending.quote.slice(0, 160)}…` : pending.quote}</blockquote>
              <textarea aria-label="Highlight note" placeholder="Note (optional)" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
              <div className="actions">
                <button className="primary" onClick={() => void saveHighlight()}>
                  Save highlight
                </button>
                <button onClick={() => setPending(null)}>Clear</button>
              </div>
            </div>
          ) : (
            <p className="muted">Select text in one paragraph to highlight it.</p>
          )}

          <h3>Highlights</h3>
          {highlights.length === 0 ? (
            <p className="muted">None yet.</p>
          ) : (
            <ul className="highlight-list">
              {highlights.map((h) => (
                <li key={h.id}>
                  <button className="link" onClick={() => goToBlock(h.blockIndex)}>
                    “{h.quote.length > 80 ? `${h.quote.slice(0, 80)}…` : h.quote}”
                  </button>
                  {h.note && <p className="highlight-note">{h.note}</p>}
                  <button
                    className="link danger"
                    aria-label="Delete highlight"
                    onClick={async () => {
                      await reader.deleteHighlight(h.id);
                      setHighlights(await reader.listHighlights(bookId));
                    }}
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          )}

          <h3>Bookmarks</h3>
          {bookmarks.length === 0 ? (
            <p className="muted">None yet.</p>
          ) : (
            <ul className="bookmark-list">
              {bookmarks.map((b) => (
                <li key={b.id}>
                  <button className="link" onClick={() => goToBlock(b.blockIndex)}>
                    {b.label || `Paragraph ${b.blockIndex + 1}`}
                  </button>
                  <button
                    className="link danger"
                    aria-label="Delete bookmark"
                    onClick={async () => {
                      await reader.deleteBookmark(b.id);
                      setBookmarks(await reader.listBookmarks(bookId));
                    }}
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}

const NO_HIGHLIGHTS: Highlight[] = [];

/** Memoised: scrolling re-renders the page, but unchanged blocks are skipped. */
const BlockView = memo(function BlockView({ block, bionic, highlights, dimmed }: { block: Block; bionic: number | null; highlights: Highlight[]; dimmed: boolean }) {
  const runs = useMemo(() => renderRuns(block.text, highlights, bionic), [block.text, highlights, bionic]);
  const content = runs.map((r, i) => {
    const inner = r.bold ? <b>{r.text}</b> : r.text;
    return r.highlightId ? (
      <mark key={i} data-highlight={r.highlightId}>
        {inner}
      </mark>
    ) : (
      <span key={i}>{inner}</span>
    );
  });
  const common = { "data-block": block.index, className: `rb rb-${block.kind}${dimmed ? " dimmed" : ""}` };
  if (block.kind === "heading") {
    const level = Math.min(6, (block.level ?? 1) + 1);
    const H = `h${level}` as "h2";
    return <H {...common}>{content}</H>;
  }
  if (block.kind === "pre") return <pre {...common}>{content}</pre>;
  return <p {...common}>{content}</p>;
});

function SettingsPanel({ settings, onChange }: { settings: ReaderSettings; onChange: (p: Partial<ReaderSettings>) => void }) {
  const slider = (key: keyof typeof SETTING_RANGES, label: string, format: (v: number) => string) => (
    <label className="reader-slider">
      <span>
        {label}: {format(settings[key])}
      </span>
      <input
        type="range"
        aria-label={label}
        min={SETTING_RANGES[key].min}
        max={SETTING_RANGES[key].max}
        step={SETTING_RANGES[key].step}
        value={settings[key]}
        onChange={(e) => onChange({ [key]: Number(e.target.value) })}
      />
    </label>
  );
  return (
    <section className="panel reader-settings">
      <div className="reader-settings-row">
        <fieldset>
          <legend>Mode</legend>
          {(["normal", "bionic", "focus"] as ReaderMode[]).map((m) => (
            <label key={m} className="check">
              <input type="radio" name="reader-mode" value={m} checked={settings.mode === m} onChange={() => onChange({ mode: m })} />
              {m === "normal" ? "Normal" : m === "bionic" ? "Bionic-style" : "Focus"}
            </label>
          ))}
        </fieldset>
        <label>
          Theme{" "}
          <select aria-label="Theme" value={settings.theme} onChange={(e) => onChange({ theme: e.target.value as ReaderSettings["theme"] })}>
            <option value="dark">Dark</option>
            <option value="sepia">Sepia</option>
            <option value="light">Light</option>
          </select>
        </label>
        <label>
          Font{" "}
          <select aria-label="Font" value={settings.font} onChange={(e) => onChange({ font: e.target.value as ReaderSettings["font"] })}>
            <option value="serif">Serif</option>
            <option value="sans">Sans-serif</option>
            <option value="mono">Monospace</option>
          </select>
        </label>
      </div>
      <div className="reader-settings-row">
        {slider("fontSize", "Text size", (v) => `${v}px`)}
        {slider("lineHeight", "Line height", (v) => v.toFixed(1))}
        {slider("paragraphSpacing", "Paragraph spacing", (v) => `${v.toFixed(1)}em`)}
        {slider("measure", "Line length", (v) => `${v}ch`)}
        {settings.mode === "bionic" && slider("bionicRatio", "Emphasis", (v) => `${Math.round(v * 100)}%`)}
      </div>
      {settings.mode === "bionic" && <p className="muted">Bionic-style emphasis is a display preference; it is not proven to speed up reading or comprehension.</p>}
    </section>
  );
}
