# Captain build status

Last updated: 2026-12-09 (cycle 23). The project was renamed NEXUS → Captain on 2026-12-08 (D-017). The canonical spec is `Captain_Project_Docs/`. This file tracks what actually works.

## Sprint checklist (doc 08 §2)

| # | Item | Status |
|---|---|---|
| 1 | Windows desktop app builds and launches | **Done (prototype).** Tauri 2.13 app (`core:default` capability only, strict CSP, 960×600 minimum window). The release build launches, opens the encrypted vault gate, and exposes no debug port. Rust build output is stored outside OneDrive (`C:\Users\acapt\dev\captain-target`). |
| 2 | Navigation, settings, command/search shell, module registry | **Done.** Navigation, validated 13-module registry (all 13 environments now have interactive prototype views), per-module error boundary, Ctrl+K command palette with **library-wide search** (D-048: saved problems, Reader books, Putnam problems, Knowledge Vault notes, Chess studies, price datasets, backtest runs, walk-forward tests, paper portfolios and experiments; highlighted matches; choosing a result opens that item), cross-module citation navigation (`NavigateProvider`), **Settings page** (Ctrl+, : interface size, reduced motion, hint/drill/reader defaults, vault auto-lock & password change), Diagnostics/About (with "Rebuild search index" and live Ollama runtime status), shared services. |
| 3 | SQLite + migrations | **Done (SQLCipher, D-039, D-045).** Bundled SQLCipher 4.20.0 (SQLite 3.54.1 + vendored OpenSSL) in WAL mode with `user_version` migrations, whitelisted collections, validated JSON records and transactional batches. Schema v2 adds the encrypted FTS5 search index, updated in the same transaction as each record (D-048); a test upgrades a v1 database. The desktop crash test proves all persisted collections (including Reader, Putnam, paper portfolios, jobs, settings, and the search index) survive a crash and restart and are unreadable without the vault key. |
| 4 | Vault setup/unlock | **Done (D-045, pending independent security review).** Argon2id-calibrated DEK wrapping (password + 13-group base32 recovery key), SQLCipher whole-database encryption (`sqlcipher_key_hex`), AEAD encrypted object store (`objects/<sha256>.enc`) for EPUB originals, plaintext-to-SQLCipher `sqlcipher_export` migration, first-run create + one-time recovery key gate, lock screen (`Ctrl+L` / manual Lock button / configurable inactivity auto-lock), and password change via recovery key. Not independently reviewed (doc 06 §9). |
| 5 | Document import → search | **Partial (Reader slice)**: `.txt`, `.md` and DRM-free **`.epub`** files open into the Reading Environment, **persist in the encrypted vault** (`reader-books`, `reader-positions`, `reader-bookmarks`, `reader-highlights`, and encrypted EPUB originals in `objects/`), and are **indexed in encrypted FTS5** (opening a search result opens the book). EPUB uses a built-in ZIP reader with zip-bomb limits, inert DOMParser text extraction (book scripts never run), spine order, metadata, and one page per chapter; DRM-protected books are refused. **Missing:** PDF parser/support (and DOCX/HTML). |
| 6 | Local model runtime | **Done (first version, D-006, D-052).** Ollama 0.40.21 installed locally (`qwen2.5:3b` and `qwen2.5-coder:7b` pulled). Capability-based `AiService` router (`src/core/ai.ts`) routes module capability requests through the Rust core (`src-tauri/src/ai.rs`) over loopback TCP (`127.0.0.1:11434`) only — zero frontend network access and zero cloud fallback. Supports `/api/version` + `/api/tags` inspection, streaming `/api/chat` via Tauri events, and cancel tokens. Diagnostics shows live Ollama status and model count. |
| 7 | Codeforces metadata adapter | **Prototype (file-based)**: imports a `problemset.problems` response the user saved (names, tags → Captain topics, ratings, solve counts, canonical links), with validation, skip reasons, a preview and no overwriting. **No live sync**: the network fetch belongs in the Rust core (D-028). |
| 8 | Competitive-practice workflow | **Prototype**: add problems by hand (metadata + link only, duplicate check, safe links), filter by several topics, timed attempts (pause/resume), notes and code, six-level hint ladder with cooldown, no-spoiler lock and provenance labels, optional Socratic `LocalAiNudge` (`programming_hinting`, respects no-spoiler), solved/gave-up, per-topic progress. Saved in the encrypted SQLCipher database; problems are searchable by title, source, id and rating, never by tags or topics (no-spoiler). Generic hints only; code is not run. |
| 9 | Putnam proof workspace | **Prototype**: add problems by year/label/topics with official and solution links (no shipped texts), proof editor with live KaTeX preview, scratchpad, debounced autosave (plus save on leave), named versions with lossless restore, working timer, self-assessed status, six-level no-spoiler hint ladder (general diagnostic questions, topics, strategy prompts, solution link), optional Socratic `LocalAiNudge` (`putnam_hinting`, respects no-spoiler), and a self-review panel (wording/LaTeX checks plus checklist). **Persists in the encrypted vault** (`putnam-problems`, `putnam-workspaces`) and problems are searchable in encrypted FTS5 (topics excluded for no-spoiler). |
| 10 | Zetamac-like math round | **Prototype**: deterministic, offline, tested, verified in headless Edge. Rounds are saved through `DrillHistoryStore` with personal best and recent history; the desktop app keeps them in SQLite (the browser build keeps them in memory). |
| 11 | MINDSCAPE local text chat | **Prototype (session-only, D-052).** Five conversation modes (Freeflow, Companion, Scenario Studio with isolated fictional context, Mind Companion, Reflection), local model picker / capability router, streaming replies via Rust loopback Ollama adapter, and session-only in-memory history by default (not persisted to disk). Voice (STT/TTS) not yet built. |
| 12 | Responsive during import/model load | **Partial (D-047).** A background job manager runs heavy work in Web Workers with durable job records, progress, cancel, a queue (two at a time), and "interrupted" status after a crash or close. Jobs are listed on Home, and the sidebar shows how many are running. First job: walk-forward testing; the worst main-thread pause measured during a heavy run is about 18–20 ms. Local AI requests run off the main thread in Rust `spawn_blocking`. **Not yet covered:** background document import/OCR jobs. |
| 13 | Tests + Windows build artifact | **Done.** 251 unit tests (32 test files); 24 Rust tests plus 1 ignored measurement (`npm run test:rust`); 22 UI scenarios on dev and production builds (`npm run e2e`, `npm run e2e:prod`); real desktop crash/vault/persistence test (`npm run test:desktop`); start-up bundle budget (`281.2 kB / 300.0 kB` JS, `22.5 kB / 40.0 kB` CSS); and the NSIS installer (`npm run desktop:build`). |

## Other sprint-plan slices (doc 08 §3, not numbered in §2)

- **Quant CSV proof-of-concept (Hour 19–21): Prototype.**
  - Import your own daily OHLCV CSV with declared symbol, currency, source, price basis and retrieval date. The CSV is validated, bad rows are skipped with reasons, and dates must be unambiguous.
  - One deterministic long-only SMA-crossover backtest with fees, adverse slippage and next-day fills (no look-ahead), compared with buy-and-hold.
  - Two accessible charts and the trade list. Each saved run keeps its dataset hash, engine version and parameters, and can be reproduced exactly.
  - Every amount is labelled simulated.
  - **Walk-forward test (cycle 17, D-046):** rolling or anchored folds that pick the best SMA pair by training-window Sharpe and trade the next unseen window. One continuous out-of-sample simulation against buy-and-hold over the same period, a graded optimism-gap warning, per-fold results, and a full-sample sensitivity grid. Tests prove no look-ahead.
  - Walk-forward tests run as background jobs in a Web Worker (cycle 18, D-047), with progress and Cancel; the UI stays responsive.
  - **Saved walk-forward tests (cycle 20, D-049):** each completed test is saved with its dataset snapshot, engine versions, parameters, summary and fold table, plus a SHA-256 fingerprint of the full result. "Re-run and check" restores the inputs and confirms the result is bit-for-bit identical (also verified in the desktop app). Cancelled or interrupted tests are not saved. Saved tests are searchable.
  - **Paper portfolio (cycle 21, D-050):** virtual portfolios replayed deterministically from imported historical daily bars (no look-ahead, market/limit/stop orders, Day/GTC, spread, adverse slippage, fixed + bps commission, no margin or short selling). Saved in `quant-portfolios` and searchable.
  - Datasets, backtest runs (with delete support), walk-forward tests (with delete support) and paper portfolios are saved in the desktop app.

## Remaining core & roadmap modules (cycle 23, D-053)

All 13 Captain environments now have interactive prototype views and tests:

- **Knowledge Vault (`#1`, Prototype):** Encrypted notes (`vault-notes`), folders/tags, concept links to any item across Captain modules, cross-library FTS5 search, library counts, and JSON export.
- **Chess & Strategy Center (`#10`, Prototype):** Deterministic rules engine (legal moves incl. castling, en passant, promotions, check/checkmate/stalemate/50-move rule), FEN & PGN codec, interactive board, starter tactics puzzles, and saved studies (`chess-games` encrypted SQLite + FTS5).
- **Programming & Systems Laboratory (`#11`, Prototype):** Tiny 8-register RISC CPU & assembler (`Step`, `Run to HALT`, Fibonacci/Popcount/Sum presets), set-associative LRU cache simulator, and TCP 3-way handshake / HTTP/1.1 packet stepper.
- **Personal Research Assistant (`#12`, Prototype):** Local FTS5 retrieval across the encrypted library (excluding MINDSCAPE), clickable citations jumping directly to source modules, and streaming local Ollama synthesis.

## Roadmap modules started early (doc 08 §6 phase 3)

- **Quantum Computing Studio: Prototype.** Meets the doc 03 §07 acceptance criteria except durable saving:
  - A circuit editor for 1–4 qubits with H, X, Y, Z, S, S†, T, T†, Rx/Ry/Rz, CX, CZ and SWAP, added by form or drag-and-drop, with columns you can move and delete.
  - Step-by-step state evolution with an amplitude/phase/probability table and Bloch vectors from each qubit's reduced state (entanglement is visible as |r| < 1).
  - Predicted-versus-measured bar chart with seeded, reproducible shots; example circuits (Bell, GHZ, |−⟩, |+i⟩); saved experiments.
  - **Saved in SQLite** in the desktop app (`quantum-experiments`); no algorithm walkthroughs, noise, or 3D sphere yet.
- **Physics & Engineering Lab: Prototype (one experiment).** Meets the doc 03 §06 acceptance criterion except durable saving:
  - An editable series RLC step response with engineering-notation inputs, live updates, and damping regime, ζ, f₀, α and Q tiles.
  - Voltage and current plots, solved by RK4 and by the exact solution, with the largest difference shown as a self-check. Stiff circuits are substepped automatically.
  - KaTeX equations, an assumptions list, three auto-checked questions, and saved experiments that reload exactly.
  - **Saved in SQLite** in the desktop app (`physics-experiments`); one experiment, no animation.
- **Cognitive Training Center: Prototype (two games).**
  - N-back (1–6 back, adjustable pace) with signal-detection scoring and a next-level suggestion.
  - Stroop with colour-vision-checked inks, keyboard (1–4) or mouse, and per-condition accuracy, response times and interference.
  - A per-game history with tables and charts. No combined score, and labelled as not a clinical test.
  - **Saved in SQLite** in the desktop app (`cognitive-sessions`); other game types are planned.

## Environment findings (2026-12-09)

- Present: Node 26.13, npm 11.20, Python 3.15, git 2.56, WebView2 158, Rust 1.100.1 (stable MSVC), Visual Studio Build Tools 2022, Strawberry Perl 5.42.3 (portable at `C:\Users\acapt\dev\strawberry-perl`), Ollama 0.40.21 (`%LOCALAPPDATA%\Programs\Ollama\ollama.exe`).
- Rust build artifacts moved out of OneDrive to `C:\Users\acapt\dev\captain-target`.
- Smart App Control is off (D-040 resolved).
- Hardware: Core Ultra X7 358H, 31.4 GB RAM (docs assumed 16 GB).

## Start-up bundle (cycle 14; production build)

Before code-splitting: one 674 kB JS file (207 kB gzipped) and 48 kB CSS. After: start-up loads 249 kB JS (80 kB gzipped, mostly React) and 18 kB CSS. Each module is an 11–29 kB chunk loaded on first open; KaTeX (261 kB JS, 30 kB CSS) loads only with Putnam and Physics. `npm run build` fails above 300 kB start-up JS, 40 kB start-up CSS, or any 400 kB chunk, and if a module or KaTeX chunk leaks into start-up (D-043).

## Performance baseline (cycle 5; Vite dev build, headless Edge, this machine)

10,000 Codeforces problems: parse and preview 60–175 ms, import and first render 100–260 ms, search update 4–13 ms, next page 15–61 ms across cycles 5–9 (run-to-run noise on a busy machine). All well inside doc 07 targets. Re-measure on the Tauri release build.

Full-text search (cycle 19, Rust storage test, this machine): indexing 10,000 problems in one batch takes about 134 ms (release; 356 ms debug), and a query takes about 0.7 ms (release; 1.3 ms debug), against the doc 07 target of under 500 ms.

## Next steps, in priority order

1. **PDF ingestion & OCR background jobs:** add a local PDF text extractor alongside EPUB and TXT/MD in Reader (`#9`) backed by `JobManager`.
2. **CP sandboxed runner & editorial grounding:** evaluate an OS-level sandbox for running Competitive Programming solutions locally.
3. **Reconcile `captain-features` branch & voice/vectors:** review and selectively port verified features (`Recall Engine`, `Mission Control`, etc.), local embeddings/vector search, and optional local STT/TTS for MINDSCAPE.
