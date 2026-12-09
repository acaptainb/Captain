# Captain build status

Last updated: 2026-12-08 (cycle 20). The project was renamed NEXUS → Captain on 2026-12-08 (D-017). The canonical spec is `Captain_Project_Docs/`. This file tracks what actually works.

## Sprint checklist (doc 08 §2)

| # | Item | Status |
|---|---|---|
| 1 | Windows desktop app builds and launches | **Done (prototype).** Tauri 2.13 app (`core:default` capability only, strict CSP, 960×600 minimum window). The release build launches, creates its database, and exposes no debug port. Installer: `src-tauri/target/release/bundle/nsis/Captain_0.1.0_x64-setup.exe` (2.69 MiB, unsigned, so Windows SmartScreen will warn "unknown publisher"). |
| 2 | Navigation, settings, command/search shell, module registry | **Done.** Navigation, validated 13-module registry, per-module error boundary, Ctrl+K command palette with **library-wide search** (D-048: saved problems, price datasets, backtest runs, walk-forward tests and experiments; highlighted matches; choosing a result opens that item), **Settings page** (Ctrl+, : interface size, reduced motion, hint/drill/reader defaults; saved in the desktop app via the `app-settings` collection), Diagnostics/About (with "Rebuild search index"), shared services. |
| 3 | SQLite + migrations | **Done (first version, D-039).** Bundled SQLite 3.54.1 in WAL mode with `user_version` migrations, whitelisted collections, validated JSON records and transactional batches. Schema v2 adds the FTS5 search index, updated in the same transaction as each record (D-048); a test upgrades a v1 database. The desktop test proves data survives a crash and restart (settings, physics, quantum, programming problems and an in-progress attempt, quant datasets, the job list (a job killed with the app shows as interrupted), and the search index). **Not encrypted yet**; Reader and Putnam stay in memory until the vault exists. |
| 4 | Vault setup/unlock | **Partial.** Key hierarchy done and tested (D-045): Argon2id-wrapped random DEK, recovery key, password change, tamper and downgrade detection, parameters calibrated here (256 MiB, 4 passes, 4 lanes ≈ 0.6 s). **Not yet wired into storage or UI.** Proposed: SQLCipher for the database, which needs the owner to approve installing a native Windows Perl to build it. No sensitive data is stored unencrypted: Reader and Putnam stay in memory. Not independently reviewed. |
| 5 | Document import → search | **Partial (Reader slice)**: `.txt`, `.md` and DRM-free **`.epub`** files open into the Reading Environment. EPUB uses a built-in ZIP reader with zip-bomb limits, inert DOMParser text extraction (book scripts never run), spine order, metadata, and one page per chapter; DRM-protected books are refused. SHA-256 identity means no duplicates; the original is preserved; in-document search, position, highlights, bookmarks, typography, Bionic/Focus modes. Library-wide search exists (D-048) but does not index Reader documents. **Missing:** PDF, persistence and indexing of documents (the Reader stays in memory until the encrypted vault exists). |
| 6 | Local model runtime | Not started. Ollama is not installed. |
| 7 | Codeforces metadata adapter | **Prototype (file-based)**: imports a `problemset.problems` response the user saved (names, tags → Captain topics, ratings, solve counts, canonical links), with validation, skip reasons, a preview and no overwriting. **No live sync**: the network fetch belongs in the Rust core (D-028). |
| 8 | Competitive-practice workflow | **Prototype**: add problems by hand (metadata + link only, duplicate check, safe links), filter by several topics, timed attempts (pause/resume), notes and code, six-level hint ladder with cooldown, no-spoiler lock and provenance labels, solved/gave-up, per-topic progress. Saved in the desktop app (SQLite, not encrypted); problems are searchable by title, source, id and rating, never by tags or topics (no-spoiler). Generic hints only; code is not run. |
| 9 | Putnam proof workspace | **Prototype**: add problems by year/label/topics with official and solution links (no shipped texts), proof editor with live KaTeX preview, scratchpad, debounced autosave (plus save on leave), named versions with lossless restore, working timer, self-assessed status, six-level no-spoiler hint ladder (general diagnostic questions, topics, strategy prompts, solution link), and a self-review panel (wording/LaTeX checks plus checklist). **In memory only**; no AI proof feedback. |
| 10 | Zetamac-like math round | **Prototype**: deterministic, offline, tested, verified in headless Edge. Rounds are saved through `DrillHistoryStore` with personal best and recent history; the desktop app keeps them in SQLite (the browser build keeps them in memory). |
| 11 | MINDSCAPE local text chat | Not started |
| 12 | Responsive during import/model load | **Partial (D-047).** A background job manager runs heavy work in Web Workers with durable job records, progress, cancel, a queue (two at a time), and "interrupted" status after a crash or close. Jobs are listed on Home, and the sidebar shows how many are running. First job: walk-forward testing; the worst main-thread pause measured during a heavy run is about 20 ms. **Not yet covered:** document import and model loading (they don't exist yet), and Rust-side jobs. |
| 13 | Tests + Windows build artifact | **Done.** 221 unit tests; 19 Rust tests plus 1 ignored measurement (`npm run test:rust`); 18 UI scenarios on dev and on the production build (`npm run e2e`, `npm run e2e:prod`); a desktop persistence test that drives the real app (`npm run test:desktop`); a start-up bundle budget; and the NSIS installer from `npm run desktop:build`. |

## Other sprint-plan slices (doc 08 §3, not numbered in §2)

- **Quant CSV proof-of-concept (Hour 19–21): Prototype.**
  - Import your own daily OHLCV CSV with declared symbol, currency, source, price basis and retrieval date. The CSV is validated, bad rows are skipped with reasons, and dates must be unambiguous.
  - One deterministic long-only SMA-crossover backtest with fees, adverse slippage and next-day fills (no look-ahead), compared with buy-and-hold.
  - Two accessible charts and the trade list. Each saved run keeps its dataset hash, engine version and parameters, and can be reproduced exactly.
  - Every amount is labelled simulated.
  - **Walk-forward test (cycle 17, D-046):** rolling or anchored folds that pick the best SMA pair by training-window Sharpe and trade the next unseen window. One continuous out-of-sample simulation against buy-and-hold over the same period, a graded optimism-gap warning, per-fold results, and a full-sample sensitivity grid. Tests prove no look-ahead.
  - Walk-forward tests run as background jobs in a Web Worker (cycle 18, D-047), with progress and Cancel; the UI stays responsive.
  - **Saved walk-forward tests (cycle 20, D-049):** each completed test is saved with its dataset snapshot, engine versions, parameters, summary and fold table, plus a SHA-256 fingerprint of the full result. "Re-run and check" restores the inputs and confirms the result is bit-for-bit identical (also verified in the desktop app). Cancelled or interrupted tests are not saved. Saved tests are searchable.
  - Datasets, backtest runs and walk-forward tests are saved in the desktop app. No paper portfolio yet.

## Roadmap modules started early (doc 08 §6 phase 3)

- **Quantum Computing Studio: Prototype.** Meets the doc 03 §07 acceptance criteria except durable saving:
  - A circuit editor for 1–4 qubits with H, X, Y, Z, S, S†, T, T†, Rx/Ry/Rz, CX, CZ and SWAP, added by form or drag-and-drop, with columns you can move and delete.
  - Step-by-step state evolution with an amplitude/phase/probability table and Bloch vectors from each qubit's reduced state (entanglement is visible as |r| < 1).
  - Predicted-versus-measured bar chart with seeded, reproducible shots; example circuits (Bell, GHZ, |−⟩, |+i⟩); saved experiments.
  - **In memory only**; no algorithm walkthroughs, noise, or 3D sphere yet.
- **Physics & Engineering Lab: Prototype (one experiment).** Meets the doc 03 §06 acceptance criterion except durable saving:
  - An editable series RLC step response with engineering-notation inputs, live updates, and damping regime, ζ, f₀, α and Q tiles.
  - Voltage and current plots, solved by RK4 and by the exact solution, with the largest difference shown as a self-check. Stiff circuits are substepped automatically.
  - KaTeX equations, an assumptions list, three auto-checked questions, and saved experiments that reload exactly.
  - **In memory only**; one experiment, no animation.
- **Cognitive Training Center: Prototype (two games).**
  - N-back (1–6 back, adjustable pace) with signal-detection scoring and a next-level suggestion.
  - Stroop with colour-vision-checked inks, keyboard (1–4) or mouse, and per-condition accuracy, response times and interference.
  - A per-game history with tables and charts. No combined score, and labelled as not a clinical test.
  - **In memory only**; other game types are planned.

## Environment findings (2026-12-08)

- Present: Node 26.13, npm 11.20, Python 3.15, git 2.56, WebView2 158.
- Installed by the owner during cycle 10/11 (about 10:36): Rust 1.100.1 (stable MSVC), cargo, rustup 1.29.3, Visual Studio Build Tools 2022 (C++ workload), Windows SDK 10.0.26100.
- Smart App Control was ON during cycles 11–14 and blocked Rust builds; the owner turned it off before cycle 15 (D-040 resolved).
- Missing: Ollama.
- Hardware: Core Ultra X7 358H, 31.4 GB RAM (docs assumed 16 GB).

## Start-up bundle (cycle 14; production build)

Before code-splitting: one 674 kB JS file (207 kB gzipped) and 48 kB CSS. After: start-up loads 249 kB JS (80 kB gzipped, mostly React) and 18 kB CSS. Each module is an 11–29 kB chunk loaded on first open; KaTeX (261 kB JS, 30 kB CSS) loads only with Putnam and Physics. `npm run build` fails above 300 kB start-up JS, 40 kB start-up CSS, or any 400 kB chunk, and if a module or KaTeX chunk leaks into start-up (D-043).

## Performance baseline (cycle 5; Vite dev build, headless Edge, this machine)

10,000 Codeforces problems: parse and preview 60–175 ms, import and first render 100–260 ms, search update 4–13 ms, next page 15–61 ms across cycles 5–9 (run-to-run noise on a busy machine). All well inside doc 07 targets. Re-measure on the Tauri release build.

Full-text search (cycle 19, Rust storage test, this machine): indexing 10,000 problems in one batch takes about 134 ms (release; 356 ms debug), and a query takes about 0.7 ms (release; 1.3 ms debug), against the doc 07 target of under 500 ms.

## Next steps, in priority order

1. **Owner:** try the installer, or run `npm run desktop:dev`. Data in drill, programming, quant, quantum, physics and cognitive training and in Settings is now saved on this computer (not encrypted).
2. Encrypted vault (items 4 and 5), D-045: the key hierarchy is done. **Owner decision:** install Strawberry Perl (`winget install StrawberryPerl.StrawberryPerl`) so SQLCipher can be built. Then:
   - Switch rusqlite to `bundled-sqlcipher-vendored-openssl` and key it with the DEK.
   - Migrate the existing plaintext database with `sqlcipher_export`, after a backup.
   - Build the create/unlock/lock/recovery UI and auto-lock.
   - Move the Reader and Putnam stores in, and put EPUB originals in an encrypted object store.
3. Document import into the vault with FTS5 indexing of extracted text (item 5), once the vault exists; large imports and indexing as jobs (D-047).
4. Local AI (items 6 and 11) once Ollama is approved.

### Other work (frontend, no owner input needed)
- Quant paper portfolio (doc 03 §05): virtual cash, orders filled against historical bars, positions, ledger, P&L, costs. Next in line.
- Chess & Strategy Center: legal-move generator and PGN import in TypeScript; an engine (Stockfish) would be a separate local binary, so ask first.
