# Captain build status

Last updated: 2026-12-10 (Sprints A–D). The project was renamed NEXUS → Captain on 2026-12-08 (D-017). This file tracks verified capabilities in the codebase.

## Sprint checklist (doc 08 §2)

| # | Item | Status |
|---|---|---|
| 1 | Windows desktop app builds and launches | **Done.** Tauri 2.13 app (`core:default` capability only, strict CSP, 960×600 minimum window), ship helm icon, Desktop/Start Menu shortcuts (`%LOCALAPPDATA%\Captain\Captain.exe`), and incremental `captain-updater.mjs` (`app:install`). Rust build output is stored outside OneDrive (`C:\Users\acapt\dev\captain-target`). |
| 2 | Navigation, settings, command/search shell, module registry | **Done.** Navigation, validated 13-module registry, per-module error boundary, Home **Mission Control / Daily Mix + Focus Timer + Recall due widget**, Ctrl+K command palette with encrypted **FTS5 library-wide search** (D-048), cross-module citation navigation (`NavigateProvider`), lazy-loaded **Settings page** (`Ctrl+,`: display/hints/drills/reader/vault password/encrypted `.captainbackup` archive panel), and lazy-loaded Diagnostics. |
| 3 | SQLite + migrations | **Done (SQLCipher, D-039, D-045).** Bundled SQLCipher 4.20.0 (SQLite 3.54.1 + vendored OpenSSL) in WAL mode with `user_version` migrations, whitelisted collections (including `recall-items`, `mission-tasks`, `mission-plans`, and non-indexed `mindscape-threads`), validated JSON records, and transactional batches. |
| 4 | Vault setup/unlock + Backup | **Done (D-045, Sprint B).** Argon2id-calibrated DEK wrapping (password + recovery key), SQLCipher whole-database encryption, AEAD encrypted object store (`objects/<sha256>.enc`), plaintext-to-SQLCipher migration, lock screen (`Ctrl+L` / inactivity auto-lock), password change, plus authenticated **`CAPBAK1` `.captainbackup` export, offline verification, and transactional restore**. |
| 5 | Document import → search | **Done (TXT / MD / EPUB / PDF, Sprint B).** Reader supports `.txt`, `.md`, DRM-free **`.epub`**, and **`.pdf`** (`pdf-extract` Rust command + pure-JS fallback, encrypted-PDF refusal, per-page TOC, encrypted binary original storage, FTS5 indexing across text blocks). |
| 6 | Local model runtime + RAG | **Done (D-006, D-052, Sprint C).** Ollama `0.40.21` over loopback TCP (`127.0.0.1:11434`) only — zero frontend network access and zero cloud fallback. Supports `/api/version`, `/api/tags`, streaming `/api/chat`, cancel tokens, and **`/api/embed` dense vector embeddings** powering **hybrid FTS5 + cosine-similarity RAG** in Personal Research Assistant (falling back cleanly to FTS5 offline). |
| 7 | Codeforces metadata + Offline pack | **Done (`3f50c7b`).** Imports user-saved `problemset.problems` JSON and includes the 468-problem offline `open-r1/codeforces` pack (`CC-BY-4.0`, split across 8 lazy chunks) with KaTeX statements, sample I/O, and offline editorials inside Hint Ladder. |
| 8 | Competitive-practice workflow + Local runner | **Done (Sprint C).** Metadata library, filters, timed attempts, notes/code, 6-level hint ladder, Socratic `LocalAiNudge`, and an **opt-in isolated temp local test runner** (`python`, `node`, `g++`/`clang++`, `rustc`) running in a scrubbed throwaway directory with a strict wall-clock kill timeout and 64 KiB output cap. |
| 9 | Putnam proof workspace | **Done (Sprint C).** Year/label/topic index, split proof editor with live KaTeX preview, scratchpad, debounced autosave, version snapshots, self-review wording/LaTeX checks, 6-level no-spoiler hint ladder, plus **structured exploratory proof critique** via local AI (`putnam_hinting`). |
| 10 | Zetamac / Bits / Quant Math Gym | **Done (Sprint A).** Arithmetic speed drills, **Hex/Binary/Bitwise drills**, and **Probability & Quant drills** (Expected Value, Bayes, Combinatorics, Kelly/Variance); misses feed cleanly into the cross-module **Recall (`ts-fsrs`) spaced-repetition queue**. |
| 11 | MINDSCAPE local companion | **Done (Sprint D).** Five conversation modes (`Freeflow`, `Companion`, `Scenario Studio` with isolated named fictional worlds, `Mind Companion`, `Reflection`), **encrypted `mindscape-threads` SQLCipher persistence** strictly excluded from Ctrl+K Search and Research Assistant, per-chat **`Ephemeral (session-only)` toggle**, JSON export, delete, and opt-in **Save to Knowledge Vault** insight promotion. |
| 12 | Responsive during heavy jobs | **Done (D-047).** Durable background `JobManager` running heavy walk-forward tests in a Web Worker with progress, cancel, and post-crash `"interrupted"` status; local AI and CP code execution run in Rust `spawn_blocking`. |
| 13 | Verification & desktop package | **Done (Sprints A–D).** 289 unit tests (40 files), 28 Rust tests (+1 ignored KDF benchmark), 25 Playwright/CDP scenarios across dev & prod builds (`npm run e2e`, `npm run e2e:prod`), real desktop crash/vault/backup/CP/MINDSCAPE acceptance test (`npm run test:desktop`), and incremental installer `npm run app:install`. |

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

## Roadmap modules & Sprint A–D highlights

All 13 Captain environments now have persistent encrypted storage, unit tests, and E2E verification. Recent Sprint A–D additions:

- **Mission Control, Daily Mix & Recall Engine (`shared/mission/`, `shared/recall/`, Sprint A):** Cross-module FSRS spaced-repetition scheduler (`ts-fsrs`, `recall-items`), Daily Mix checklist, and countdown Focus Timer (`mission-tasks`, `mission-plans`).
- **Quantum Computing Studio (`#6`, Sprint A):** 1–4 qubit circuit editor, step-by-step amplitude/Bloch state evolution, Deutsch–Jozsa, Grover's Search (`|11⟩`), Quantum Teleportation presets, and readout depolarizing noise simulation (`applyDepolarizingNoise`).
- **Physics & Engineering Lab (`#7`, Sprint A):** Series RLC RK4 + exact solver, AC frequency response Bode sweep (`frequencyResponse`), and wave superposition (`waveSuperposition`).
- **Reader & Encrypted Vault Backups (`#9`, Settings, Sprint B):** Local PDF ingestion alongside EPUB and TXT/MD, plus authenticated `.captainbackup` (`CAPBAK1`) export, verification, and restore.
- **CP Local Runner, Hybrid Embeddings & Proof Critique (Sprints C–D):** Isolated temp directory CP test runner (`cp_runner.rs`), Ollama `/api/embed` hybrid vector re-ranking in Research Assistant, structured Putnam proof critique, and encrypted MINDSCAPE threads with Ephemeral toggle and isolated Scenario Studio worlds.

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
