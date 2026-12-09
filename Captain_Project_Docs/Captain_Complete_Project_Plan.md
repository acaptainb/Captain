# Captain — Complete Project Plan

Compiled documentation pack. Individual source files are preserved in this folder.


---

# 01 — Captain Product Blueprint

## 1. Vision

Captain is a personal digital environment for becoming more capable through deliberate practice, deep learning, experimentation, reading, research, games, and reflection. It combines the useful parts of a learning platform, scientific laboratory, competitive-training suite, ebook reader, quantitative research workbench, brain-training game collection, personal knowledge system, and private AI companion.

The experience should feel like one cohesive desktop workstation. The user can move from a book passage to a concept note, from that note to a Putnam prerequisite, from a mathematical concept to a simulation, or from a quantitative hypothesis to a backtest—without losing context or duplicating personal data.

## 2. Product principles

### 2.1 A tool the owner actually uses

The product is for daily personal use and enjoyment, not mainly for public presentation. Prioritize low-friction workflows, meaningful depth, reliability, and features that remain valuable after the novelty wears off.

### 2.2 One application, many environments

Use a shared shell and common systems, but allow each environment to have a focused workspace. Do not create 13 separately installed apps. Do not force every feature into one generic chat interface.

### 2.3 Local-first and API-independent

- Local database and files are the source of truth.
- Local deterministic code performs calculations, search, games, simulations, and evaluation wherever possible.
- Local AI is the default inference path after model installation.
- Internet use is optional and purpose-specific: source synchronization, market-data downloads, software/model downloads, and explicitly requested research.
- No module may silently require a hosted AI API.

### 2.4 User-directed AI

The user chooses the interaction style: explain, teach Socratically, challenge assumptions, summarize, brainstorm, listen, roleplay, or stay quiet and record. The assistant should not automatically turn every conversation into a productivity plan.

### 2.5 Verifiable over plausible-sounding

Math results, contest judging, backtests, simulations, and factual retrieval should rely on deterministic engines or traceable source material. LLM output is assistance, not proof. Show uncertainty and citations/provenance where relevant.

### 2.6 Expandability

New modules and ideas should be added without rewriting the core. Shared contracts cover navigation, user profile, data access, AI requests, jobs, search, notifications, and progress events.

## 3. Primary users and personal goals

Initial product owner/use cases:

- Computer engineering student and programmer.
- Long-term competitive programming and ICPC preparation.
- Technical interview preparation.
- Putnam-style mathematics, proof writing, and mathematical maturity.
- Stronger mental arithmetic, probability, statistics, and quantitative reasoning.
- Learning physics, electrical engineering, and quantum computing deeply.
- Reading and studying books/documents with customizable typography and annotations.
- Learning quantitative finance, researching equities, testing strategies with simulated money, and understanding risk.
- Cognitive games for memory, attention, processing speed, spatial reasoning, and logic.
- Private, judgment-free conversation, thought dumping, hypothetical scenarios, and ADHD-friendly task support.

These are training and learning goals, not medical or cognitive diagnoses.

## 4. The Captain environments

| # | Environment | Main job |
|---|---|---|
| 01 | Knowledge Vault | Import, organize, index, search, and connect books, documents, notes, data, and repositories. |
| 02 | Competitive Programming Academy | Build skill through curated problems, contests, code practice, feedback, and adaptive study plans. |
| 03 | Putnam Mathematics Academy | Train mathematical problem solving and proof writing with progressive hints and a proof workspace. |
| 04 | Mathematics & Quantitative Reasoning Gym | Zetamac-style speed training plus probability, statistics, estimation, combinatorics, and quant math. |
| 05 | Quant Research & Paper Trading | Learn finance, inspect market/fundamental data, model risk, backtest, and paper trade. |
| 06 | Physics & Engineering Laboratory | Build interactive physics, circuits, signals, controls, and engineering experiments. |
| 07 | Quantum Computing Studio | Construct and simulate qubit states, gates, circuits, measurement, and algorithms. |
| 08 | Cognitive Training Center | Play configurable memory, attention, reaction, spatial, verbal, and reasoning games. |
| 09 | Reading Environment | Read EPUB/PDF and other supported formats with Bionic-style typography, notes, and study tools. |
| 10 | Chess & Strategy Center | Chess tactics, openings, endgames, engine analysis, and strategy games. |
| 11 | Programming & Systems Laboratory | Explore computer architecture, operating systems, networking, databases, compilers, and debugging. |
| 12 | Personal Research Assistant | Search across the user's library and modules; explain, connect, and organize information. |
| 13 | MINDSCAPE | Private conversational companion for freeflow, reflection, fictional scenarios, voice, and task support. |

## 5. Shared Captain capabilities

### Home dashboard

- Customizable widgets and layouts.
- Resume recent reading, problem, proof, experiment, paper-trading session, or MINDSCAPE conversation.
- Today's optional training plan and reminders.
- Recent imports and background jobs.
- Recent achievements and personal records.
- CPU, RAM, storage, and model-runtime status when requested.
- Quick launch and global search.

### Unified learning profile

- Goals and learning tracks.
- Per-topic skill estimate with evidence and confidence.
- Practice history and error patterns.
- Preferred teaching and hint style.
- Time spent, accuracy, and difficulty trends.
- Cross-module concept links.
- User-approved memories only; no automatic inference presented as fact.

### Progression and gamification

- Optional XP, levels, badges, milestones, streaks, personal records, and challenge boards.
- Separate skill measures for each domain; do not create one misleading universal intelligence score.
- Avoid punitive streak loss, shame, guilt prompts, or manipulative engagement loops.
- User can disable gamification and notifications.

### Cross-module links

Examples:
- A book chapter links to a topic in the Putnam curriculum.
- A probability exercise links to the Quant Research Academy.
- A physics experiment links to differential equations and numerical methods.
- A Codeforces problem links to an algorithm visualization and a weak-topic plan.
- A MINDSCAPE thought can be explicitly saved as a knowledge note, but is not automatically shared with other modules.

## 6. Desktop experience

- Windows-first, keyboard-friendly desktop application.
- Left navigation for environments; central workspace; optional right-side inspector/context panel.
- Global command palette and global search.
- Tabs or workspaces for multiple open tasks.
- Split-view for statement/editorial, book/notes, chart/metrics, or proof/scratchpad.
- Consistent empty states, loading states, error states, and recoverable dialogs.
- Dark theme as a strong initial default; light theme and accessibility controls later.
- Responsive layout within desktop window sizes; no assumption that all windows are maximized.

## 7. Product non-goals

- Not a cloud SaaS that stores all personal data on a vendor's servers.
- Not a replacement for a professional medical, financial, legal, or mental-health service.
- Not a promise that every small local model matches top cloud reasoning systems.
- Not a guarantee that a strategy will make money because a backtest looks good.
- Not a guarantee of formally correct mathematical proofs from an LLM.
- Not a platform for bypassing source-site access controls or copying material against terms/license.
- Not a first-day promise to deliver all modules at production quality.

## 8. Definition of a useful Captain release

A release is useful when the user can install it, unlock it, import their own content, find it again, complete real training sessions, save progress, close the app, reopen it, and continue without losing data. The app must remain responsive during background work and must not require a cloud AI subscription to perform core functions.


---

# 02 — Technical Architecture

## 1. Architectural objective

Build a Windows-first desktop application with a strong local core. Modules should be replaceable and independently testable. Heavy tasks must run outside the UI thread. The local database and user-owned files remain the canonical source of truth.

## 2. Proposed stack

| Layer | Proposed choice | Purpose / notes |
|---|---|---|
| Desktop shell | Tauri 2 | Native desktop packaging and controlled bridge between frontend and backend. |
| UI | React + TypeScript | Modular component architecture and typed interfaces. |
| Styling | Tailwind CSS plus design tokens | Consistent theme and reusable components. |
| Core backend | Rust | Database access, file operations, job orchestration, secure services, system integration. |
| Primary database | SQLite | Local structured data and transactions. |
| Full-text search | SQLite FTS5 | Local indexed search over extracted text and metadata. |
| Vector search | Pluggable local vector index | Embedding-based retrieval; do not make it required for basic search. |
| Document parsing | Format-specific libraries/adapters | EPUB, PDF, DOCX, TXT, Markdown, HTML, CSV, XLSX, JSON, XML. |
| Math rendering | KaTeX or MathJax | LaTeX display in lessons, notes, and proof workspace. |
| 2D visualization | Canvas/SVG | Fast interactive plots and algorithm visualization. |
| 3D visualization | Three.js | Physics, geometry, Bloch sphere, and selected visual simulations. |
| Local LLM runtime | Ollama first adapter; llama.cpp-compatible adapter as alternative | Local chat, generation, embeddings if model supports them. |
| Speech recognition | whisper.cpp-compatible local engine | Optional local voice input. |
| Scientific compute | Rust for core deterministic work; optional isolated Python worker for mature scientific libraries | Keep UI responsive and package worker separately. |
| Code execution | Explicit runner abstraction with OS-level isolation | Never execute arbitrary submitted code in the main app process. |

Stack choices are proposed, not immutable. Run technical spikes before locking dependencies. Keep Tauri capabilities least-privilege and avoid exposing unrestricted filesystem or shell access to the frontend.

## 3. High-level architecture

```text
+-----------------------------------------------------------+
|                  Captain Desktop Shell                      |
|       Tauri 2 / React / TypeScript / Design System        |
+-----------------------------+-----------------------------+
                              |
                     Typed Module Contracts
                              |
+-----------------------------v-----------------------------+
|                     Captain Core                             |
| Navigation | User Profile | Settings | Event Bus           |
| Job Queue  | Notifications | Search   | Progress Service  |
+------+----------------+----------------+-------------------+
       |                |                |
+------v------+ +-------v-------+ +------v------------------+
| Data Layer  | | Local AI Core | | Domain Engines          |
| SQLite      | | Router        | | Math / Quant / Physics  |
| FTS5        | | Model Manager | | Quantum / Games         |
| File Vault  | | Retrieval     | | Code / Contest          |
| Backups     | | Embeddings    | | Reader / Proof          |
+------+------+-+-------+-------+ +-------------------------+
       |                |
+------v----------------v------------------------------------+
| OS / Local Resources: encrypted files, local models,       |
| CPU/GPU/RAM, compilers, optional Python worker, microphone  |
+-----------------------------------------------------------+
```

Internet connectors are optional adapters, not the core architecture. They may sync metadata, download permitted content, fetch licensed market data, or retrieve application/model updates. If the network is unavailable, previously imported data and local workflows continue to work.

## 4. Module contract

Each module should register:

- Stable module ID and display metadata.
- Routes/views and navigation contribution.
- Required shared services.
- Data schema migrations owned by the module.
- Background-job types.
- Global-search providers.
- Optional AI capability requests.
- Progress events.
- Permissions/capabilities required.
- Health check and diagnostics.
- Tests and acceptance criteria.

Example conceptual contract:

```ts
interface CaptainModule {
  id: string;
  title: string;
  version: string;
  routes: RouteDefinition[];
  requiredServices: string[];
  register(context: ModuleContext): Promise<void>;
  healthCheck(): Promise<ModuleHealth>;
}
```

The actual implementation may use Rust traits, TypeScript registries, or generated bindings. Keep the contract simple in the first release; do not build a complex plugin marketplace prematurely.

## 5. Shared services

### 5.1 Application shell

Handles navigation, tabs, command palette, window state, keyboard shortcuts, theme, global search, and module lifecycle.

### 5.2 Storage service

Provides typed access to SQLite and encrypted file storage. Modules should not open arbitrary database connections or bypass migrations.

### 5.3 Job manager

Every heavy task becomes a background job with:
- Job ID, type, state, progress, timestamps.
- Cancellation where safe.
- Checkpoint/resume for long ingestion or sync jobs.
- Error details suitable for diagnostics.
- Retry policy with idempotency.
- Resource limits and concurrency controls.

Examples: importing a large book, extracting PDFs, embedding text, syncing problem metadata, running a backtest, compiling/running code, or benchmarking models.

### 5.4 Search service

Unifies exact, full-text, filtered, and semantic retrieval. Results include provenance: source, page/chapter, URL or source ID, and confidence/relevance where available.

### 5.5 Progress service

Stores practice attempts and emits module-agnostic events. Avoid over-generalizing domain-specific scoring; each module owns its domain metrics and contributes explicit progress events.

### 5.6 AI service

Modules request a capability such as `quick_classification`, `conversation`, `math_tutoring`, `code_review`, `document_explanation`, or `embedding`. They do not hardcode a provider/model. The router selects an installed model and returns model identity, latency, tokens, and whether any external route was used. Cloud routes are disabled by default.

## 6. Suggested repository structure

```text
captain/
  README.md
  docs/
    product/
    architecture/
    modules/
    security/
    decisions/
    backlog/
  apps/
    desktop/
      src/                 # React UI
      src-tauri/           # Tauri + Rust commands
  crates/
    captain-core/            # Core types and services
    captain-storage/         # DB, migrations, encrypted files
    captain-jobs/            # Background jobs
    captain-search/          # FTS and retrieval abstraction
    captain-ai/              # Model router and runtime adapters
    captain-security/        # Key hierarchy and vault operations
    captain-progress/        # Shared progress events
  modules/
    knowledge-vault/
    programming-academy/
    putnam-academy/
    math-gym/
    quant-lab/
    physics-lab/
    quantum-studio/
    cognitive-training/
    reader/
    chess-strategy/
    systems-lab/
    research-assistant/
    mindscape/
  workers/
    document-worker/
    scientific-worker/
    code-runner/
  models/
    registry.example.yaml
  tests/
    integration/
    performance/
    security/
  scripts/
  assets/
```

For the first sprint, this can be a simpler monorepo with fewer crates. Split components only when a clear boundary exists. Avoid creating dozens of empty packages before there is working code.

## 7. Database approach

Use SQLite for structured local state. Use FTS5 for exact/full-text search. Add a vector index only after basic ingestion and search work reliably. Do not put every document's full text, every price bar, model weights, and large binary assets into a single SQLite table.

Recommended storage split:

- SQLite: metadata, relationships, user state, indexes, attempts, annotations, jobs.
- Encrypted object store: original documents, extracted text snapshots when necessary, attachments, audio, backups.
- Model directory: model weights and runtime metadata; separate from the personal vault, with explicit disk-management controls.
- Optional derived cache: embeddings, thumbnails, render artifacts, chart caches; reproducible and safely disposable.

## 8. Initial database entities

Common:

- `app_settings`, `user_profile`, `user_goals`, `module_registry`, `module_preferences`
- `background_jobs`, `job_events`, `notifications`, `audit_events`
- `source_registry`, `source_imports`, `licenses_and_usage_notes`

Knowledge:

- `documents`, `document_versions`, `document_sections`, `document_chunks`, `document_locations`
- `document_tags`, `concepts`, `concept_edges`, `notes`, `note_links`
- `embeddings` or an external/local vector-index mapping table

Learning:

- `learning_tracks`, `topics`, `topic_prerequisites`, `topic_mastery`
- `practice_sessions`, `practice_attempts`, `mistake_categories`, `recommendations`

Programming:

- `problem_sources`, `problems`, `problem_tags`, `problem_progress`, `code_attempts`
- `contests`, `contest_sessions`, `editorial_references`, `hint_sessions`, `hints_used`

Putnam:

- `putnam_problems`, `proof_documents`, `proof_versions`, `proof_annotations`, `proof_hints`

Reader:

- `books`, `reading_sessions`, `reading_positions`, `bookmarks`, `highlights`, `annotations`, `vocabulary_items`

Quant:

- `assets`, `market_data_sources`, `market_bars`, `fundamental_snapshots`, `strategies`
- `backtest_runs`, `backtest_orders`, `paper_portfolios`, `paper_positions`, `paper_trades`

MINDSCAPE:

- `conversation_sessions`, `messages`, `memory_items`, `memory_permissions`, `journal_entries`
- `scenario_worlds`, `scenario_characters`, `scenario_events`

AI/security:

- `model_registry`, `model_capabilities`, `model_assignments`, `model_benchmarks`
- `vault_metadata`, `wrapped_keys`, `recovery_metadata`, `security_events`

Every record should have stable IDs, timestamps, schema versioning where needed, and explicit deletion/export behavior.

## 9. Model and data directories

- User vault: user-selected location, encrypted.
- Database: vault-managed location; never assume the app install directory is writable.
- Models: user-selected directory; show size, license, quantization, checksum, and last-used date.
- Cache: separate and clearable.
- Logs: redact document contents, prompts, tokens, and secrets by default.
- Backups: encrypted, versioned, and tested through restore drills.

## 10. Cross-platform policy

Windows is the supported primary target. Keep Rust/core code portable where reasonable. Avoid Windows-only UI assumptions in core domain models. macOS support is a secondary goal, not a blocker for the first release. Optional Mac mini inference hosting is a later network feature with explicit authentication and TLS or a trusted private tunnel.


---

# 03 — Module Specifications

This document describes the planned behavior of all 13 Captain environments. A module can have a thin first version and a larger future version, but it must use shared Captain infrastructure.

---

## 01. Knowledge Vault

**Purpose:** Captain's central searchable library of user-owned or permitted books, documents, notes, datasets, and repositories.

### Features

- Import PDF, EPUB, DOCX, TXT, Markdown, HTML, CSV, XLSX, JSON, XML, and supported code repositories.
- Preserve original file; create extracted/searchable representations separately.
- Extract metadata, page numbers, chapters, headings, tables, and source identifiers where possible.
- OCR scanned pages as an optional, separately tracked job.
- Detect duplicates using content hashes and metadata heuristics.
- Organize by subject, collection, source, tags, and user-defined folders.
- Exact search, FTS, filters, and later semantic retrieval.
- Page/chapter citations and source provenance in AI responses.
- Concept graph linking documents, notes, topics, and modules.
- Import history, retry, cancel, remove, export, and backup.

### Acceptance criteria

- A user can import a supported file and see the job state.
- Import does not freeze the UI.
- Failed imports show a useful error and do not corrupt existing data.
- Search results link to the correct source and location.
- Duplicates are identified without silently deleting data.
- All derived indexes can be rebuilt from preserved originals.

## 02. Competitive Programming Academy

**Purpose:** A personalized training center for Codeforces, ICPC, interviews, algorithm practice, and contest performance.

### Problem ingestion

- Source adapters for Codeforces, AtCoder, CSES, Kattis, USACO, Project Euler, LeetCode links/metadata where permitted, and ICPC contest archives.
- Source adapters must distinguish metadata access from full statement/editorial rights.
- Store problem ID, source, URL, contest, index, title, tags, rating/difficulty where supplied, statistics, format, and rights/usage notes.
- Import full statements/editorials only when terms, licenses, or user-provided materials allow it.
- Deduplicate by source ID and cross-source identity heuristics without merging uncertain matches automatically.
- Preserve source URL and last-sync information.

### Taxonomy

- Arrays, strings, sorting, searching, two pointers, prefix sums, binary search.
- Greedy, constructive algorithms, implementation, math, number theory, combinatorics.
- Graphs, trees, shortest paths, flows, matching, DSU.
- Dynamic programming: knapsack, digit DP, bitmask DP, tree DP, interval DP, optimization.
- Data structures: segment trees, Fenwick trees, sparse tables, heaps, tries, persistent structures.
- String algorithms: KMP, Z-function, hashing, suffix structures, automata.
- Geometry, probability, game theory, FFT, advanced techniques.
- Interview categories: arrays, linked lists, stacks, queues, trees, graphs, DP, design fundamentals.

Problems may have multiple topics, prerequisite links, estimated time, difficulty, and technique labels. Keep source-provided ratings separate from local estimates.

### Training modes

- Topic practice and mixed practice.
- Personalized daily/weekly plan.
- Codeforces rating-oriented practice.
- ICPC-style timed sets and virtual contests.
- Interview preparation tracks.
- Upsolving workflow after contests.
- NeetCode-style interview topic checklists where permitted; use links or user-maintained material where redistribution is not authorized.
- Custom lists and bookmarks.
- Weak-topic detection based on attempts, time, hints, and repeated mistakes.

### Problem-solving workspace

- Statement, constraints, samples, notes, timer, code editor, test inputs, run output, saved submissions.
- Compiler/language profiles and templates.
- Local test runner with explicit safety isolation.
- Submission status and manual or source-supported judging. Never claim to be an official judge if it is not connected to one.
- Side-by-side statement, editor, and hints/editorial.

### Socratic hint ladder

1. Tiny nudge.
2. Structural observation.
3. Relevant concept or pattern.
4. Technique suggestion.
5. State/invariant/algorithm outline.
6. Full explanation and implementation.

Hints should be grounded in a verified editorial or known solution when available. If not, label them exploratory. Respect no-spoiler mode, hint cooldown/limits, user's prior attempts, and already revealed hints. Do not fabricate a source-backed solution.

### Personalization

Maintain separate tracks for:
- ICPC and competitive programming.
- Technical interviews.
- Codeforces rating improvement.
- General data structures and algorithms.

Track accuracy, solve rate, time-to-solve, hints used, retries, code quality observations, and topic mastery. Recommendations should explain why a problem was selected.

### Acceptance criteria

A user can import permitted problem metadata, filter by several topics, open a problem, record an attempt, save code/notes, request a non-spoiler hint, mark solved, and see progress persist after restart.

## 03. Putnam Mathematics Academy

**Purpose:** Dedicated undergraduate problem-solving and proof-writing environment.

### Archive

- Organize historical problems by year, A1–A6, B1–B6, and topic.
- Topic taxonomy: algebra, number theory, combinatorics, geometry, probability, analysis, inequalities, functional equations, sequences/series, linear algebra, discrete math.
- Store official source references and separate problem text, solution text, and user notes according to permitted usage.
- Track difficulty estimates separately from official metadata.

### Proof workspace

- LaTeX-capable editor with rendered preview.
- Scratchpad, diagrams, lemmas, claims, counterexamples, and proof versions.
- Autosave and version history.
- Optional handwritten scan/image attachment.
- Timer and attempt log.
- A no-spoiler panel that does not reveal solution content by default.

### Putnam tutor

- Subtle, progressive hints that may leave the central trick undisclosed.
- Adjustable hint intensity and minimum wait/attempt preference.
- Ask diagnostic questions about definitions, symmetry, equality cases, extremal elements, invariants, substitutions, or small cases.
- Remember the user's attempt and previous hints to avoid repetition.
- Separate exploratory suggestions from hints derived from official solutions.
- Full solution reveal only when the user requests it.

### Proof feedback

- Identify undefined variables, missing cases, unjustified implications, circular arguments, and unclear transitions.
- Distinguish “possible issue” from “definite logical error.”
- Never label an LLM-reviewed proof formally verified.
- Future: Lean integration or other proof-assistant workflow.

### Personalized curriculum

Prerequisite graph, topic diagnostics, targeted drills, review schedule, and a mixture of foundational and Putnam-level problems.

### Acceptance criteria

A user can open a historical problem, write and save a proof, request progressive hints without seeing a full solution, return to the problem later, and see an honest review of possible proof gaps.

## 04. Mathematics & Quantitative Reasoning Gym

**Purpose:** Zetamac-inspired fast practice plus deeper quantitative reasoning.

### Training categories

- Basic arithmetic: addition, subtraction, multiplication, division.
- Advanced arithmetic: fractions, percentages, ratios, roots, powers, estimation.
- Mental algebra and numerical manipulation.
- Probability: conditional probability, Bayes, distributions, expected value.
- Statistics: mean, variance, standard deviation, covariance, correlation, sampling.
- Combinatorics: permutations, combinations, counting, recurrence.
- Quant math: logarithms, compounding, returns, odds, risk, expected value, estimation.
- Logic and numerical pattern recognition.

### Modes

- Timed rounds, untimed practice, accuracy mode, speed mode, custom ranges, difficulty ladders, daily sessions, personal-record mode, tournament mode.
- Custom sessions mixing categories and durations.
- Adaptive difficulty based on accuracy and response time.
- Per-skill dashboards; separate speed and accuracy metrics.
- Review mistakes and generate similar exercises.

### Acceptance criteria

Games start instantly without AI or network. Difficulty, scoring, and history are deterministic and persist locally.

## 05. Quant Research & Paper-Trading Laboratory

**Purpose:** Learn quantitative finance and test hypotheses with simulated capital; no requirement to connect a real brokerage account.

### Market dashboard

- Watchlists, OHLCV charts, returns, market cap, volume, volatility, drawdown, sector comparisons, correlations, and corporate events where data is available.
- Fundamental data: income statement, balance sheet, cash flow, revenue growth, margins, debt, free cash flow, ROE/ROIC, valuation multiples, earnings growth.
- Every data field records provider, timestamp, currency, adjustment basis, and freshness.
- Handle missing, stale, adjusted/unadjusted, and conflicting data transparently.

### Quant curriculum

Probability, statistics, linear algebra, calculus, optimization, stochastic processes, Brownian motion, time series, financial mathematics, portfolio theory, risk management, and market microstructure foundations.

### Strategy research

- Moving-average crossover, momentum, mean reversion, pairs trading, statistical arbitrage experiments, factor models, volatility targeting, rebalancing, and user-written strategies.
- Backtesting with fees, spread, slippage, borrow/carry assumptions where relevant, latency assumptions where relevant, dividends/splits/corporate actions, and position constraints.
- Avoid look-ahead bias, survivorship bias, leakage, unrealistic fills, and overfitting.
- Include in-sample/out-of-sample split, walk-forward testing, benchmark comparisons, and parameter sensitivity.

### Models and analysis

Monte Carlo, geometric Brownian motion, volatility estimation, GARCH-style models, covariance/correlation, VaR, CVaR, maximum drawdown, Sharpe/Sortino, efficient frontier, scenario and sensitivity analysis.

### Paper trading

- Virtual cash, virtual orders, positions, trade ledger, realized/unrealized P&L, commissions, spread, slippage, stop/limit orders, portfolio performance, and risk reports.
- Clearly label delayed/historical/simulated data.
- Paper trading remains simulated; no broker execution in initial scope.
- No AI-generated strategy is treated as reliable without test results and human review.

### Acceptance criteria

The user can import permitted historical market data, define a strategy, run a reproducible backtest with transaction-cost assumptions, inspect trades and drawdown, and paper trade with virtual money. Every run is saved with data/version/parameter provenance.

## 06. Physics & Engineering Laboratory

**Purpose:** Interactive experiments that connect physical behavior, equations, and engineering design.

### Physics areas

Classical mechanics, projectile motion, rotational dynamics, gravitation, oscillations, waves, fluid mechanics, thermodynamics, electromagnetism, induction, optics, special relativity visualizations, and selected modern physics.

### Electrical engineering

Circuit builder for resistors, capacitors, inductors, sources, switches, op-amps, filters, and dependent sources; DC operating points; transient response; AC/frequency response; RC/RL/RLC behavior; oscilloscope-like plotting; digital logic and Boolean systems; signals and control systems.

### Experiment workflow

Build or choose a system, adjust parameters, run deterministic simulation, inspect plots/animation, view equations and assumptions, save experiment, and answer related questions.

### Acceptance criteria

At least one deterministic experiment is editable, repeatable, locally computed, and responsive without an AI/network dependency.

## 07. Quantum Computing Studio

**Purpose:** Teach quantum information and quantum computing through interactive state and circuit visualization.

- Qubit state vectors and Bloch sphere.
- Superposition and measurement probabilities.
- Pauli X/Y/Z, Hadamard, phase, CNOT, and controlled gates.
- Tensor products and multi-qubit systems.
- Entanglement and Bell states.
- Drag-and-drop quantum circuit editor.
- Step-by-step state evolution and measurement histograms.
- Quantum teleportation, Deutsch-Jozsa, Grover, and Shor demonstrations with limitations explained.
- Compare predicted state/probabilities with simulator output.

### Acceptance criteria

User can create a small circuit, apply gates, inspect state/probabilities, run repeated measurements, and save the experiment locally.

## 08. Cognitive Training Center

**Purpose:** Games for memory, attention, speed, spatial reasoning, language, and logic. These are recreational/training metrics, not clinical tests.

- Dual N-back or related working-memory tasks.
- Sequence recall and visual memory.
- Mental rotation and spatial reasoning.
- Reaction-time and visual search.
- Stroop-style attention tasks.
- Pattern completion and matrix reasoning.
- Verbal and vocabulary memory.
- Auditory memory when audio is enabled.
- Deduction, logic grids, and constraint puzzles.

Track accuracy, response time, difficulty, consistency, and practice history separately. Avoid one unvalidated “IQ” score.

## 09. Reading Environment

**Purpose:** A customizable reader and study environment for user-provided or properly licensed books/documents.

- EPUB, PDF, TXT, Markdown, and later DOCX/HTML.
- Bionic-style reading: configurable bold emphasis on beginnings of words; customizable emphasis ratio and typography.
- Normal, Bionic, Focus, Speed presentation, Study, and Recall modes.
- Font family/size, line height, paragraph spacing, width, colors, margins, and focus settings.
- Bookmarks, highlights, annotations, vocabulary collection, search, chapter navigation, notes, and reading-position persistence.
- Text-to-speech via local engine where supported.
- Chapter review and comprehension questions using local AI.
- Preserve original source. Do not alter or redistribute a book just because it is imported. Bionic presentation is a user preference, not a proven guarantee of faster reading or comprehension.

### Acceptance criteria

Open a local EPUB or text PDF, change typography, save reading position, annotate selected text, close/reopen, and continue from the saved location.

## 10. Chess & Strategy Center

- Local chessboard, legal moves, puzzles, tactics, opening repertoire, endgames, annotations, PGN import/export, game review, and optional Stockfish analysis.
- General strategy/optimization puzzles may be added later.
- Chess engine is a separate deterministic tool, not an LLM pretending to calculate exact moves.

## 11. Programming & Computer Systems Laboratory

- CPU architecture and instruction execution visualizer.
- Registers, memory, cache hierarchy, cache hit/miss experiments.
- Assembly and compiler pipeline demonstrations.
- Process scheduling and memory-management visualization.
- Networking and TCP/IP packet-flow demonstrations.
- Database internals and indexing experiments.
- Linux/terminal command lessons, Git practice, debugging, and compiler fundamentals.
- Sandboxed labs with reversible state.

## 12. Personal Research Assistant

- Unified natural-language search across the Knowledge Vault and enabled module data.
- Answers grounded in source passages, pages, problem IDs, experiments, or data records.
- Citation/provenance on claims drawn from personal files.
- Explain, compare, summarize, create study plans, generate questions, and connect concepts.
- Distinguish retrieved facts, generated interpretation, computation, and uncertain claims.
- Respect module-level access controls; cannot search MINDSCAPE private journals unless user explicitly enables that source for a query.

## 13. MINDSCAPE — Private Companion

**Purpose:** A comfortable, private environment for free conversation, thought dumping, hypothetical scenarios, reflection, voice, and ADHD-friendly executive-function support.

### Conversation modes

- Freeflow: unstructured thoughts; do not force organization or advice.
- Companion: ordinary conversation, discussion, humor, debate, and questions.
- Scenario Studio: fictional stories, alternate realities, hypothetical relationships/situationships, characters, branching events, and persistent fictional worlds.
- Mind Companion: task initiation, breaking tasks into small steps, body doubling, focus sessions, flexible routines, and gentle time-awareness support.
- Reflection: explore experiences, decisions, recurring thoughts, and interpretations without presenting a diagnosis.

### Voice

- Local speech recognition.
- Local text-to-speech.
- Push-to-talk and continuous conversation options.
- Streaming response playback, interruption/barge-in, adjustable speed/voice, and pause detection.
- Voice processing should remain local by default.

### Memory boundaries

Separate:
- Current session memory.
- Explicitly approved personal memory.
- Private journal archive.
- Fictional scenario/world memory.

Provide review, edit, export, opt-out, and deletion. Scenario characters must not be confused with real people or personal facts. User should decide whether any content is promoted from MINDSCAPE to the Knowledge Vault.

### Interaction principles

- Nonjudgmental, not moralizing, and not reflexively prescriptive.
- Ask whether the user wants listening, reflection, challenge, advice, or practical help.
- Do not turn every conversation into a task list.
- Do not claim literal absence of all safety boundaries; preserve appropriate protections and clear limits for genuinely harmful requests.
- Do not diagnose ADHD or other conditions. “ADHD-friendly” describes interaction design, not medical treatment.

### Acceptance criteria

A user can start a local conversation, switch modes, save/disable memory, keep fictional scenario memory separate, and continue a conversation after restart. Voice is a later vertical slice if not feasible in the first sprint.

---

## Shared Home and Progress layer

All modules can publish meaningful activity events. The home dashboard can display learning plans, recent work, and optional milestones. Users can customize widgets and disable gamification. A unified “daily session” can combine a CP problem, quant math, cognitive game, reading, or science exercise without requiring the same activity every day.


---

# 04 — Knowledge and Data Ingestion

## 1. Goal

Captain should be able to ingest a large personal library and selected public datasets into a local, searchable, source-aware database. The system must preserve originals, retain provenance, avoid duplicate work, support incremental imports, and never assume that public visibility means unlimited scraping or redistribution rights.

## 2. Ingestion pipeline

```text
Select files/source
      |
      v
Validate type, size, path, permissions, and source rules
      |
      v
Hash + duplicate check + create import record
      |
      v
Extract content and metadata in background worker
      |
      v
Normalize to canonical document/record structure
      |
      v
Split into sections/chunks with page/chapter/source locations
      |
      v
Optional OCR / classification / tags / embeddings
      |
      v
Write database + full-text index + encrypted object storage
      |
      v
Validate counts, show import summary, make searchable
```

Every stage should be resumable where safe. The app must remain responsive.

## 3. Supported document and data inputs

| Format | Initial support | Notes |
|---|---|---|
| PDF | Yes | Text extraction first; OCR for scans as optional job; retain page numbers. |
| EPUB | Yes | Parse metadata, spine, chapters, anchors, and text. |
| TXT / Markdown | Yes | Preserve headings and offsets. |
| DOCX | Target | Extract paragraphs, headings, tables, and document metadata. |
| HTML | Target | Sanitize and preserve source URL/title/date. |
| CSV | Target | Preview schema, types, encoding, delimiter, and row count. |
| XLSX | Target | Workbook/sheet/row metadata; preserve formulas and values where possible. |
| JSON / XML | Target | Structured tree and searchable fields. |
| Code repositories | Later | File indexing, language detection, symbol index, ignore rules. |
| Images/scans | Later | OCR with language, confidence, and page/image location. |
| Audio | Later | Local transcription with speaker/time metadata if supported. |

## 4. Preserve original, derived, and indexed data separately

Each imported item should have:

- Original file or source reference.
- SHA-256 content hash when practical.
- Original filename and detected media type.
- Source title, author, publisher/site, URL, license/usage note, and import timestamp where available.
- Extracted canonical text.
- Sections/chunks with offsets and location metadata.
- Extraction warnings and parser version.
- Optional OCR output with confidence and page reference.
- Optional generated tags/summary clearly marked as AI-derived.
- Optional embeddings with model/version identifiers.

Do not overwrite the original file with Bionic Reading markup, AI summaries, or normalized text.

## 5. Large collections and databases

- Import in batches with concurrency and memory limits.
- Use streaming parsers for large files where possible.
- Avoid loading an entire 10-GB document collection into memory.
- Support cancel/resume and partial failure reporting.
- Use a durable job queue with checkpoints.
- Show estimated disk use and model/embedding cache growth.
- Allow rebuilding FTS/vector indexes from source data.
- Include backup before destructive bulk operations.
- Provide collection-level export and removal.

## 6. Search strategy

### Stage 1 — Full text

Use SQLite FTS5 for local full-text retrieval over titles, metadata, extracted text, notes, and problem statements the user is permitted to store. FTS5 supports phrase, prefix, and boolean-style queries and ranked results. Use filters for source, date, subject, collection, document type, and module.

### Stage 2 — Semantic search

Add local embeddings and a local vector index after text ingestion, provenance, and exact search are reliable. Store the embedding model name/version and text chunk ID. Embeddings are derived data and can be rebuilt.

### Stage 3 — Hybrid retrieval and reranking

Combine exact matches, metadata filters, semantic similarity, and optional local reranking. Results should show why a source matched and where the relevant passage appears.

## 7. Books, copyright, and personal libraries

Captain is a personal reader and knowledge organizer. The user may import content they own or are permitted to process. Importing a book does not grant the right to redistribute it, share the extracted text, or bypass DRM. The application should not include DRM circumvention. Do not create a service that bulk-republishes copyrighted books. Preserve the original file and keep extracted material in the user's private vault. For source material with uncertain rights, store bibliographic metadata and a link rather than copying the complete content.

The Bionic Reading feature should render a configurable typography layer over imported text. It must not modify or republish the underlying book file. Do not promise that the formatting scientifically improves reading speed or comprehension.

## 8. Competitive-programming problem ingestion

### Source adapter design

Each source adapter implements:
- `discover()` — retrieve available metadata/catalog entries.
- `fetch_metadata()` — IDs, title, tags, rating/difficulty, contest, stats, source URL.
- `fetch_statement()` — only if permitted and technically available under source rules.
- `fetch_editorial_reference()` — store URL/metadata or content only where allowed.
- `sync_delta()` — obtain new/changed records without reimporting everything.
- `respect_limits()` — rate limits, caching, backoff, and user opt-in.

### Initial candidate sources

- Codeforces: official API exposes problemset metadata and tags; it should be the first metadata adapter. Do not assume the API provides the full problem statement or editorial body. Store canonical URLs and user progress locally.
- AtCoder: investigate supported data access, policies, and archive conditions before automated harvesting.
- CSES: support source links and user-provided/authorized materials; verify terms before bulk statement storage.
- Kattis: use public metadata/links and only fetch full content where permitted.
- USACO: use source metadata and links; inspect competition-site usage terms.
- Project Euler: preserve links and user notes; verify content terms before storing full problem statements/solutions.
- ICPC archives: index contest names/problem metadata and source links; only import full statements when rights permit.
- LeetCode: do not scrape protected or restricted content. Use user-provided links, permitted metadata, or licensed/public data sources.

### Categorization

Store source tags separately from Captain tags. Add a taxonomy layer with multiple topics, prerequisite concepts, difficulty estimates, and confidence. Never replace the original platform rating with a local estimate. For a predicted category, store `origin=local_model`, model/version, and confidence.

### Editorial and hint integrity

A hint generated from an official editorial should carry the editorial source ID and passage reference. A hint generated without an authoritative solution must be labeled exploratory. Keep a no-spoiler mode and do not reveal full solutions by default.

## 9. Putnam ingestion

The MAA's official Putnam archive provides recent problem and solution links. Captain should use the official archive as the source of truth for discovery and attribution. Import files the user has obtained or is authorized to use; preserve year, A/B index, source URL, and whether an official solution is available. Do not bulk-republish archive materials or assume reuse permission.

## 10. Market-data ingestion

- Support CSV/Parquet or provider-specific historical data imports.
- Record symbol, exchange, currency, timezone, provider, retrieval date, frequency, adjustment basis, and corporate-action treatment.
- Distinguish raw price, adjusted price, total-return series, and fundamental snapshots.
- Handle missing bars, delisted securities, splits, dividends, and survivorship limitations.
- Persist a data snapshot/version with each backtest so results are reproducible.
- Respect market-data licenses, API terms, retention, and redistribution restrictions.

## 11. AI-generated metadata and quality control

AI may suggest tags, summaries, difficulty, prerequisites, or relationships. Keep generated metadata visibly labeled and editable. Use confidence thresholds and review queues. Never silently convert model guesses into official source data. Keep original extracted text and source references available for correction.

## 12. Import acceptance tests

- Duplicate file does not create a second full record unless the user chooses to keep both.
- Interrupted import resumes or rolls back cleanly.
- Search result returns a stable file/page/chapter reference.
- Rebuilding FTS does not alter original files.
- User can delete an import and its derived indexes according to a clear retention policy.
- A source adapter respects rate limits and records sync history.
- Content with uncertain reuse rights is represented by metadata and a link, not bulk-copied by default.


---

# 05 — Local AI and Model Orchestration

## 1. Goal

After development, Captain should not require an external AI API. It should run installed models locally, choose an appropriate model for each task, load/unload models according to memory and latency needs, and allow the owner to replace models without rewriting modules.

Claude API credits are a temporary development resource only. The runtime architecture must not depend on those credits or on a permanently paid cloud AI account.

## 2. Core design: capability-based routing

Modules request capabilities, not model names. Examples:

- `fast_classification`
- `metadata_tagging`
- `conversation_general`
- `conversation_mindscape`
- `math_tutoring`
- `putnam_hinting`
- `programming_hinting`
- `code_review`
- `document_explanation`
- `long_context_synthesis`
- `embedding_generation`
- `reranking`
- `speech_recognition`
- `text_to_speech`

The Model Router chooses an installed model based on capability, model benchmark results, task complexity, context length, hardware resources, user preference, current model residency, and privacy rules.

## 3. Five model classes

These are operational tiers, not guarantees based on parameter count.

| Class | Indicative size | Appropriate work |
|---|---|---|
| Micro | ~1B–4B | Fast classification, routing assistance, small rewrites, light organization. |
| General | ~7B–9B | Everyday explanations, summaries, ordinary conversation. |
| Specialist | ~7B–14B | Coding, math, embeddings, reranking, domain-specific tasks. |
| Advanced reasoning | ~14B–32B or larger if hardware supports it | Difficult proof discussion, complex planning, multi-step analysis. |
| Non-generative models | Task-specific | Embeddings, reranking, speech recognition, OCR, transcription, TTS. |

A well-trained small specialist may outperform a larger general model on a narrow task. Choose by benchmark, not parameter count alone.

## 4. Runtime adapters

### First adapter: Ollama

Use a local Ollama server as the first practical integration because it provides a local HTTP API, local model inventory, and controls for model residency. Keep the adapter behind Captain interfaces. Model loading/retention/unloading can be managed with supported keep-alive controls. Verify runtime version and API behavior when implementing.

### Alternative adapter: llama.cpp server

Support a llama.cpp-compatible server as an alternative for GGUF models, quantization experiments, CPU/GPU configuration, and finer control. It exposes HTTP inference interfaces, but details can evolve; keep the adapter versioned and tested.

### Optional testing UI: LM Studio

LM Studio may be useful to manually test models and compare prompts. It should not become a mandatory dependency of the packaged Captain application.

## 5. Model Registry

For every installed model, store:

- Stable model ID and display name.
- Provider/runtime and runtime version.
- Model family and exact model revision.
- Quantization/format and file checksum.
- File size and disk path.
- Context limit as declared and as validated.
- Supported modalities and capabilities.
- License and source URL.
- Hardware requirements/observations.
- Benchmark scores and test-set version.
- Default memory estimate and observed peak.
- Last used date and current residency state.

Never download or execute a model silently. Show size, source, license, checksum/status, and required storage before installing.

## 6. Intelligent model routing

Routing inputs:

1. Requested capability.
2. Module privacy policy.
3. User's per-module or per-task model preference.
4. Required context length.
5. Model benchmark quality for the requested task.
6. Estimated RAM/VRAM/unified-memory requirements.
7. Available system memory and currently running processes.
8. Latency preference (fast response vs stronger reasoning).
9. Whether the model is already resident.
10. Offline-only policy.

Routing outputs:

- Selected model and runtime.
- Estimated load time/memory, where available.
- Fallback plan if unavailable.
- Reason for selection.
- Whether any network route is used (should be false by default).

User controls:
- Pin model for a conversation/session.
- Assign preferred model to a module/capability.
- Disable automatic switching.
- Set maximum RAM/VRAM budget.
- Set idle-unload policy.
- Choose fast/balanced/quality preference.
- Prohibit cloud routes globally and per module.

## 7. Load/unload lifecycle

- Model runtime is a managed service, not called directly by UI components.
- Load models asynchronously.
- Avoid blocking the UI while a model is loading.
- Maintain per-model state: absent, downloading, installed, loading, ready, busy, unloading, error.
- Support cancellation of queued requests.
- Use an LRU/priority policy only within user-configured resource limits.
- Pin a model for an active MINDSCAPE conversation to maintain tone and continuity.
- Unload idle models when memory pressure requires it.
- Preload a model only when the user requests it or a predictable session is about to start.
- Do not unload a model during an active generation.
- If memory is insufficient, explain the limitation and offer a smaller model or sequential execution.

## 8. Hardware profiles

Known initial test machines:

- Windows laptop: Intel Core Ultra 7-class system, 16 GB RAM.
- Mac mini: Apple Silicon, 32 GB unified memory.

The Windows laptop is the main target. The Mac mini may later serve as an optional private LAN inference host. Do not assume exact GPU/VRAM or achievable token rates without measuring them.

Initial Windows profile:
- Small quantized model for quick tasks.
- One modest general model for everyday tutoring/conversation if memory tests pass.
- Compact embedding model.
- Avoid simultaneous large model residency.

Mac mini profile:
- Test 2B–4B, 7B–9B, and possibly larger quantized models based on available unified memory and concurrent workload.
- Optionally host inference for the Windows client over a trusted, authenticated private connection.

## 9. Local knowledge retrieval (RAG)

Pipeline:
1. User asks a question.
2. Apply module permission filter.
3. Retrieve exact/full-text candidates.
4. Retrieve semantic candidates if vector index exists.
5. Rerank locally if an appropriate model is installed.
6. Construct a bounded context containing relevant passages and source locations.
7. Generate with local model.
8. Return answer with clickable citations to source document/page/chapter/problem.
9. Let user save a note or memory explicitly.

Do not feed the entire personal library to a model. Do not let MINDSCAPE journals enter the general retrieval pool without explicit per-query permission.

## 10. Voice pipeline

Optional local voice path:

Microphone → voice activity detection → local speech recognition (e.g., whisper.cpp adapter) → conversation model → local TTS → playback.

Requirements:
- Push-to-talk and continuous modes.
- Interrupt/barge-in when technically supported.
- Local audio processing by default.
- Clear microphone state and recording indicator.
- No silent background recording.
- User-controlled retention; delete raw audio by default after transcription unless explicitly saved.
- Local TTS engine must be replaceable; evaluate available licenses and Windows packaging before selection.

## 11. Benchmarking Lab

Build a repeatable local benchmark suite with representative tasks:

- Simple classification/tagging.
- Short document explanation.
- Long-context retrieval-grounded answer.
- Code explanation/debugging.
- Algorithm hint quality.
- Putnam hint non-spoiler quality.
- Probability/quant math correctness.
- MINDSCAPE conversational continuity.

Measure:
- Time to first token.
- Tokens/second.
- Total latency.
- Peak RAM/VRAM/unified memory.
- Context length used.
- Task accuracy/rubric score.
- Hallucination/provenance errors.
- User preference rating.

Keep a benchmark dataset with known expected answers and versions. Never rank a model only by speed or one anecdotal conversation.

## 12. Privacy and network policy

- `offline_only` is a global mode and default AI policy after model installation.
- No silent cloud fallback.
- Every network request must be declared and shown in diagnostics.
- Model downloads require user action.
- Cloud AI can be a future optional adapter, but it must be off by default, clearly labeled, and never necessary for core features.
- Development API credentials must not ship in the application, repository, logs, or client bundle.

## 13. Acceptance criteria

- Captain can list installed local models.
- A module can request a capability without knowing the model provider.
- Router selects a configured local model and streams a response.
- Model loading/unloading is asynchronous and does not freeze the UI.
- User can pin/override a model.
- Offline mode prevents outbound AI requests.
- Model usage and resource consumption are visible.
- A missing/failed model produces a recoverable explanation, not a crash.


---

# 06 — Security and Privacy

## 1. Security objective

Protect personal books, documents, notes, journals, conversations, code, market research, and progress data against unauthorized access to files at rest. Make the local application difficult to misuse, but do not promise absolute security. A compromised or unlocked operating system can expose data to malware, keyloggers, malicious processes, or an attacker with sufficient privileges.

Security is a product requirement and must be designed before bulk data import.

## 2. Threat model

Primary threats:
- Someone copies the database or user vault from disk.
- Someone accesses the Windows user account while Captain is locked.
- A backup or export is lost.
- A model/runtime or document parser processes malicious files.
- A module accesses data it should not see (especially MINDSCAPE journal content).
- A secret or key leaks through logs, crash reports, frontend state, or repository files.
- A malicious or compromised plugin/network connector exfiltrates data.
- A corrupt process or power loss interrupts a write/import.

Out of scope for a first personal release (must be stated clearly):
- Protection against a fully compromised OS while Captain is unlocked.
- Guaranteed prevention of memory scraping by an administrator/kernel-level attacker.
- Formal certification or independent security audit.
- Perfect protection against every side-channel or physical attack.

## 3. Cryptographic design

### 3.1 Do not encrypt the whole database with RSA

RSA is not the appropriate bulk data-encryption mechanism. Use authenticated symmetric encryption for database/files and public-key cryptography only where a specific key-exchange, sharing, or signature use case justifies it.

### 3.2 Recommended envelope-encryption model

- Generate a random Data Encryption Key (DEK) using a cryptographically secure random generator.
- Encrypt data using an authenticated cipher such as AES-256-GCM (or another reviewed AEAD construction selected by implementation review).
- Derive a Key Encryption Key (KEK) from the user's master password using Argon2id with a unique random salt and calibrated parameters.
- Use the KEK to wrap/protect the DEK.
- Store salts, nonces, KDF parameters, algorithm/version identifiers, and wrapped keys—not the plaintext master password or DEK.
- Use distinct nonces according to the chosen cipher's requirements; never reuse AES-GCM nonces with the same key.
- Design a versioned key-rotation and migration procedure before release.

### 3.3 Database and file protection

Evaluate a vetted encrypted SQLite implementation such as SQLCipher for database-at-rest protection and confirm its licensing/build requirements. Alternatively, evaluate a reviewed architecture with encrypted database pages and encrypted object storage. FTS/vector indexes, WAL files, journals, temporary files, thumbnails, exports, and backups must be included in the threat model; encrypting only the main database file is insufficient.

Large originals and attachments should use chunked authenticated encryption or a vetted encrypted object-store design. Do not invent custom cryptography.

### 3.4 Master password and additional factors

- Master password is never stored in plaintext.
- Argon2id parameters are benchmarked on target machines and recorded with each vault.
- Optional Windows Hello/OS-protected key wrapping can improve convenience but does not replace the master password's recovery role.
- A separate TOTP/security-key factor may be offered as additional protection.
- Do not use a password that changes predictably by weekday/date as the security mechanism. Predictable calendar transformations do not create a strong independent factor and risk lockout.
- Provide a recovery key/backup mechanism stored separately from the encrypted vault. Explain that losing both master password and recovery material may make data unrecoverable.

## 4. Authentication and locking

- Initial setup creates a vault and recovery material.
- Unlock requires the configured master secret and optional second factor.
- Auto-lock after user-configurable inactivity.
- Reauthentication for sensitive exports, key changes, recovery, and security settings.
- Lock screen hides private previews and notifications.
- Provide emergency/manual lock shortcut.
- Do not display private MINDSCAPE content in OS notifications by default.

## 5. Data isolation and permissions

- MINDSCAPE personal memory/journal is private by default.
- Fictional scenario memory is separate from real-person/personal memory.
- General research assistant cannot search MINDSCAPE unless explicitly granted for that query/session.
- Modules receive only the services and data scopes they require.
- Tauri capabilities should be least-privilege and separated by window/module where practical.
- Do not expose unrestricted shell, arbitrary filesystem, or network access to the frontend.
- Background workers receive scoped file handles/paths and limited permissions.

## 6. Logs, telemetry, and secrets

- No analytics or telemetry by default.
- Logs redact prompts, document contents, personal names, tokens, secrets, and full file paths where practical.
- API keys are development secrets only and must not be included in frontend bundles or release artifacts.
- Use OS credential storage for optional connector credentials.
- Diagnostic export requires user review and redacts sensitive information.
- Crash dumps should not automatically include plaintext vault contents.

## 7. Import and execution safety

- Treat PDFs, EPUBs, office files, HTML, images, code repositories, model files, and network responses as untrusted input.
- Validate type, size, path, and decompression limits.
- Avoid path traversal and archive extraction vulnerabilities.
- Run parsers and OCR in constrained worker processes where appropriate.
- Do not execute imported scripts automatically.
- Untrusted code submissions must not execute in the main app process. Use an OS-level sandbox/container/isolated runner with CPU, memory, time, filesystem, and network controls. A simple child process is not a security sandbox.
- Make compilation/execution opt-in and show the environment used.

## 8. Backup and recovery

- Encrypted backups with versioning and integrity checks.
- Backup before destructive migrations or bulk deletion.
- Restore wizard with a dry-run/validation step where possible.
- Periodic restore test is part of QA.
- Recovery materials are not stored inside the same directory as the only encrypted copy.
- Explain whether metadata required to locate/unlock a vault is encrypted or public.

## 9. Security verification checklist

- Master password is never logged or stored in plaintext.
- Database, WAL/journal files, object store, exports, and backups are considered.
- No predictable date-based password scheme.
- Password KDF is Argon2id or a reviewed equivalent with calibrated parameters.
- Encryption uses vetted authenticated encryption.
- Key/nonce handling reviewed by a qualified engineer.
- Lock/unlock, wrong password, interrupted write, key rotation, recovery, and backup restore tested.
- MINDSCAPE data isolation tested.
- Tauri capabilities audited.
- Import parsers and code runner treated as attack surfaces.
- Security claims reviewed before publication.

## 10. Reference

Use RFC 9106 (Argon2) as a design reference. Final implementation parameters must be measured and reviewed; do not blindly copy server-oriented RFC examples onto a 16 GB laptop. Select parameters appropriate to the local threat model, latency, and memory budget.


---

# 07 — Performance, Reliability, and Testing

## 1. Product requirement

Captain should feel responsive. Clicking a module, opening a local problem, starting a mental arithmetic round, switching a book chapter, or moving between dashboards should not wait for an LLM or network call. The interface must remain usable while imports, embeddings, model loads, backtests, or simulations run.

## 2. Responsiveness principles

- No AI call in the critical path of navigation, local search, simple calculations, or game startup.
- No synchronous file extraction or large database query on the UI thread.
- Use asynchronous commands and streams for long operations.
- Show loading/progress state only where there is real work.
- Paginate and virtualize long problem/document lists.
- Use incremental rendering for large knowledge graphs.
- Cache reusable metadata and rendered content with safe invalidation.
- Use prepared queries, indexes, transactions, and batch writes.
- Avoid launching multiple large models simultaneously on constrained hardware.

## 3. Provisional performance targets

These are targets to measure, not claims about current performance.

| Operation | Initial target |
|---|---|
| Navigate between already loaded modules | Perceived immediate; aim <100 ms for local state transition. |
| Start local mini-game | Aim <100 ms after module is ready. |
| Open locally cached problem metadata | Aim <250 ms for typical record. |
| Search indexed local metadata/text | Aim <500 ms for normal queries on a representative library. |
| Type into editor/reader controls | No visible stutter under normal load. |
| Background import | UI remains responsive; progress visible. |
| Model loading | Asynchronous; actual time measured and shown, never blocks whole application. |
| Large simulation/backtest | Runs in background with progress/cancel/checkpoint if safe. |

Record baseline hardware, data size, model configuration, and test procedure. Optimize based on profiling, not guesses.

## 4. Reliability requirements

- SQLite transactions and appropriate journaling configuration.
- Schema migrations with rollback or backup plan.
- Idempotent import jobs.
- Durable job states and checkpoints for long-running operations.
- Atomic file writes and temp-file cleanup.
- Autosave for proofs, notes, editor state, and conversations.
- Recover interrupted sessions after restart.
- Validate backup restore, not merely backup creation.
- Detect corrupt indexes and rebuild derived data.
- Graceful handling of unavailable model runtime, missing model, network outage, and low memory.
- User-facing errors explain recovery steps without exposing secrets.

## 5. Resource management

- CPU, memory, GPU/VRAM/unified-memory observations where available.
- Per-job concurrency and memory ceilings.
- Model residency manager and idle-unload policy.
- Throttle bulk imports if the user is actively interacting.
- Pause or defer large embeddings/backtests under high memory pressure.
- Model downloads are user-initiated and show disk size.
- Clearable caches are separated from user data.

## 6. Testing layers

### Unit tests

Taxonomy, scoring, progress calculations, math generators, statistical routines, encryption wrappers, parsing helpers, route selection, and deterministic simulation components.

### Integration tests

- Import → extract → index → search → open source location.
- Problem metadata sync → category filter → training session → save attempt.
- Putnam problem → proof autosave → hint request → restart → resume.
- Reader open → style change → bookmark → restart → restore location.
- Quant data import → strategy → backtest → saved report.
- Local model request → stream response → unload → recover from runtime error.
- MINDSCAPE session → memory opt-in/off → restart → verify privacy separation.

### End-to-end tests

Install/build, first-run setup, vault creation, lock/unlock, use major workflows, backup, restore, and update/migration.

### Performance tests

Representative sizes:
- Thousands of problem metadata entries.
- Hundreds/thousands of documents and extracted chunks.
- Large EPUB and PDF.
- Long conversation history.
- Large chart datasets.
- Repeated model switching.
- Concurrent background import and active UI.

### Security tests

Wrong password, tampered encrypted blob, nonce handling, interrupted write, path traversal, malicious archive, parser crash, permission boundaries, log redaction, local network access, and code-runner isolation.

## 7. Quality gates

A module is not considered complete until:
- Its main workflow is usable end-to-end.
- Data persists after restart.
- Empty/loading/error states exist.
- It has automated tests for core logic.
- It respects module privacy permissions.
- It does not block the UI during heavy work.
- It has a usable offline path if its core function is local.
- Its data and source provenance are clear.

## 8. Crash diagnostics

Capture app version, OS, module, job ID, stack trace, and safe diagnostic metadata. Do not capture private prompts, document text, master keys, raw audio, or journal contents by default. Diagnostic sharing is opt-in.


---

# 08 — 24-Hour Build Plan and Longer Roadmap

## 1. Reality check

The full Captain vision includes 13 environments, multi-format document ingestion, large permitted problem collections, personalized curricula, local AI orchestration, quant backtesting, multiple scientific simulators, voice, and strong encryption. A single 24-hour sprint cannot responsibly complete all of those at production quality.

The objective of the first 24 hours is to build a working, testable **Captain foundation with end-to-end vertical slices**. Avoid fake screens. A module may be marked “planned” or “prototype,” but must not appear complete until its data path works.

## 2. First-sprint definition of done

At the end of the first sprint, aim for:

1. Windows desktop app builds and launches.
2. Shared navigation, settings, command/search shell, and modular module registry work.
3. Local SQLite database and migration system work.
4. Vault setup/unlock path is implemented only with a reviewed crypto library and a documented backup/recovery flow; if not safely completed, keep real sensitive data out of it and label the security layer prototype.
5. One document import path works end-to-end (PDF or EPUB, plus plain text if practical): import, extract, store, index, search, reopen.
6. One local model runtime can be detected and called through a central AI interface; no cloud fallback.
7. One Codeforces metadata adapter imports permitted metadata/tags/IDs and stores source links; no bulk statement scraping without rights review.
8. One usable competitive-practice workflow records topic, attempt, timer, and hint state.
9. A Putnam proof workspace saves typed/LaTeX notes and has a no-spoiler hint workflow prototype.
10. A Zetamac-like math round runs instantly offline and saves metrics.
11. MINDSCAPE has a basic local text conversation mode only if the local model is available; memory off by default until permissions work.
12. App remains responsive during document import and model loading.
13. Tests and a Windows build artifact exist.

If time slips, prioritize a safe, reliable foundation over a broad but fake set of screens. Do not claim independently audited security.

## 3. Suggested 24-hour sequence

### Hour 0–1: Repository and scope lock
- Create repo and initial docs.
- Verify Windows toolchain and target build.
- Create issue/task board from this plan.
- Decide initial database location and backup strategy.
- Record the minimum vertical slices.

### Hour 1–3: Desktop shell
- Tauri/React app skeleton.
- Navigation, route registry, theme tokens, global error boundary.
- Command palette/search entry point.
- Basic settings and about/diagnostics page.

### Hour 3–5: Core data layer
- SQLite migrations.
- Typed repository/service boundaries.
- Background job records and progress events.
- First integration tests.

### Hour 5–7: Security foundation
- Evaluate encrypted SQLite/object-store implementation and licensing.
- Build key-management abstraction and vault metadata schema.
- If secure implementation cannot be completed and tested, do not store sensitive personal data in an unencrypted prototype. Use non-sensitive fixtures until the vault is ready.

### Hour 7–10: Knowledge ingestion vertical slice
- Implement one reliable file format.
- Preserve original file.
- Extract text and stable locations.
- Insert metadata and FTS index.
- Import progress, cancel/error handling, and search UI.

### Hour 10–12: Local AI adapter
- Detect local Ollama or llama.cpp runtime.
- List available models.
- Route one capability request through a provider-neutral service.
- Stream response asynchronously.
- Prove offline behavior and ensure no cloud fallback.

### Hour 12–15: Competitive programming vertical slice
- Codeforces metadata adapter using official documented fields.
- Problem taxonomy and filters.
- Practice session, timer, saved attempt, topic progress.
- Hint ladder UI with clearly labeled generated/verified source status.

### Hour 15–17: Putnam and math vertical slice
- Proof/LaTeX workspace with autosave.
- Problem metadata schema and manual/import workflow.
- Math drill generator with deterministic scoring and response-time tracking.

### Hour 17–19: Reading and MINDSCAPE slice
- Basic EPUB/PDF or text reader with saved position and configurable typography.
- MINDSCAPE local chat screen with session-only memory; no automatic personal memory.
- If local voice is not ready, leave it explicitly for later.

### Hour 19–21: Quant proof-of-concept
- Import a small user-provided historical CSV.
- Plot adjusted/declared input data with metadata.
- Run one deterministic baseline backtest with fees/slippage assumptions and saved parameters.
- Label all money as simulated.

### Hour 21–23: Integration and regression
- Test restart/persistence.
- Test offline path.
- Test background job while UI remains usable.
- Test model unavailable and import failure.
- Check memory/CPU use and fix major regressions.

### Hour 23–24: Package and handoff
- Produce Windows build.
- Create backup/restore notes.
- Update feature status and known limitations.
- Record next tasks in backlog.

## 4. Budget approach for expiring Claude API credits

Treat the $200 as a development-time resource, not a requirement to spend it all.

Suggested ceiling allocation:

| Work | Budget ceiling |
|---|---:|
| Architecture and design review | $20 |
| Core desktop and database | $35 |
| Knowledge/problem ingestion | $35 |
| Programming and Putnam workflows | $35 |
| Quant and math engines | $25 |
| Reader/interactive module work | $20 |
| Testing/security/debugging | $20 |
| Reserve | $10 |
| **Total** | **$200** |

Use cheaper models for mechanical edits and tests; reserve the strongest available model for architecture, complex debugging, and security review. Monitor usage and context sizes. Cache repeated context where supported. Never put credentials in the frontend or repository. Do not let agents modify the same files without coordination.

## 5. Development workflow

1. One canonical architecture/spec in the repo.
2. One issue per meaningful unit of work with acceptance criteria.
3. Agents receive a narrow task, relevant files, and explicit constraints.
4. One integration owner reviews every change.
5. Tests run before merging.
6. No large parallel rewrites of shared schema or navigation.
7. Keep a working build at all times.
8. Update docs when an architecture decision changes.

## 6. Roadmap after the first day

### Phase 0 — Working foundation
- Desktop shell, storage, jobs, module contracts, vault, core diagnostics.

### Phase 1 — Daily-use learning core
- Knowledge Vault improvements.
- Reader, bionic typography, annotations.
- Competitive Programming Academy.
- Putnam proof workspace and hint controls.
- Math/quant drills.

### Phase 2 — Local intelligence
- Model registry, routing, loading/unloading, model benchmark suite.
- Local embeddings and hybrid retrieval.
- Source-grounded Personal Research Assistant.
- MINDSCAPE sessions and selective memory.

### Phase 3 — Quant and scientific laboratories
- Reproducible market datasets and backtesting.
- Paper portfolio and risk analytics.
- Physics and circuit experiments.
- Quantum circuit simulator.

### Phase 4 — Deeper modules
- Cognitive training collection.
- Chess/Stockfish integration.
- Computer systems lab.
- Local voice pipeline.
- Advanced concept graph and cross-module learning plans.

### Phase 5 — Polish and ecosystem growth
- Plugin/module SDK stability.
- Advanced personalization.
- Optional private Mac mini inference host.
- Rich dashboards and optional achievements.
- More data-source adapters and user-requested modules.

## 7. Release gates

A phase is complete only when its main workflow works from entry to persistence to restart. A module may remain useful in a limited form; the status must be honest (planned, prototype, beta, stable). Security-sensitive functions require stronger review than ordinary UI features.


---

# 09 — New Ideas and Future Improvements

> **THIS SECTION IS RESERVED FOR NEW IDEAS.**  
> It is intentionally open-ended. New ideas from future conversations, testing, discoveries, or spontaneous inspiration should be recorded here before they get lost.

Captain is expected to grow. The current plan is a starting point, not a closed feature list. Do not delete this section when the project becomes larger. Add dated entries and keep ideas even when they are not immediately scheduled.

## 1. New idea inbox

Use this template for every new idea:

```md
### IDEA-YYYYMMDD-Short-Name
- Date added:
- Idea:
- Problem or desire it addresses:
- Which Captain environment(s):
- What the user should be able to do:
- Why it would be enjoyable/useful:
- Required data or external sources:
- Local AI requirement (if any):
- Privacy/security implications:
- Performance implications:
- Dependencies:
- Smallest useful version:
- Acceptance criteria:
- Priority: (Inbox / Explore / Planned / In Progress / Shipped / Parked)
- Notes and links:
```

## 2. Blank idea entries

### IDEA-NEW-001
- Date added:
- Idea:
- Problem or desire it addresses:
- Which Captain environment(s):
- What the user should be able to do:
- Why it would be enjoyable/useful:
- Required data or external sources:
- Local AI requirement (if any):
- Privacy/security implications:
- Performance implications:
- Dependencies:
- Smallest useful version:
- Acceptance criteria:
- Priority: Inbox
- Notes and links:

### IDEA-NEW-002
- Date added:
- Idea:
- Problem or desire it addresses:
- Which Captain environment(s):
- What the user should be able to do:
- Why it would be enjoyable/useful:
- Required data or external sources:
- Local AI requirement (if any):
- Privacy/security implications:
- Performance implications:
- Dependencies:
- Smallest useful version:
- Acceptance criteria:
- Priority: Inbox
- Notes and links:

### IDEA-NEW-003
- Date added:
- Idea:
- Problem or desire it addresses:
- Which Captain environment(s):
- What the user should be able to do:
- Why it would be enjoyable/useful:
- Required data or external sources:
- Local AI requirement (if any):
- Privacy/security implications:
- Performance implications:
- Dependencies:
- Smallest useful version:
- Acceptance criteria:
- Priority: Inbox
- Notes and links:

## 3. Future improvement categories

Use these categories to make sure improvement ideas are not limited to new modules.

### A. Better experience
- Faster navigation and fewer clicks.
- Better keyboard shortcuts and command palette.
- Customizable layouts and multi-window workspaces.
- Accessibility, font scaling, contrast, and reduced motion.
- Better onboarding and empty states.
- More responsive touch/pen support if useful.

### B. Smarter personalization
- Better learning-path adaptation.
- Better mistake diagnosis and review scheduling.
- Per-module teaching styles and hint preferences.
- More transparent progress models.
- Explainable recommendation reasons.

### C. Better data and research
- New document formats and dataset connectors.
- Advanced OCR and table extraction.
- Better citation/provenance handling.
- Cross-library concept linking.
- Source update monitoring and data-quality checks.

### D. More local intelligence
- More specialist models.
- Model fine-tuning or adapter experiments only when justified.
- Better local embeddings and reranking.
- Model benchmark automation.
- Low-memory inference strategies.
- Local speech, translation, vision, and multimodal workflows.

### E. More games and challenges
- New cognitive games.
- Competitive leaderboards against personal bests or local agents.
- Procedural puzzle generation with answer validation.
- Strategy simulations and tournaments.
- User-created challenges and shareable challenge packs, with privacy controls.

### F. More science and engineering
- Chemistry and materials exploration.
- Electronics and PCB design support.
- Control systems and robotics simulation.
- Signal processing and audio lab.
- Astronomy and orbital mechanics.
- Numerical methods and optimization experiments.

### G. More personal organization
- Task capture and calendar integration.
- Research projects and reading queues.
- Notes and spaced repetition.
- Personal knowledge review.
- Private daily/weekly reflection.

### H. Security and resilience
- Hardware security key support.
- Safer recovery and encrypted sync.
- More granular vaults and module permissions.
- Tamper-evident audit history.
- Better backup verification and emergency recovery.

## 4. Idea triage rubric

Score each idea from 1–5:

- Personal usefulness/frequency.
- Enjoyment and motivation.
- Learning value.
- Feasibility.
- Fit with local-first architecture.
- Reuse of existing shared services.
- Data/source availability.
- Risk and maintenance burden (reverse score).

Promote ideas that add meaningful value without creating fragile complexity. A smaller, deeply integrated feature is often better than another disconnected dashboard.

## 5. Do not lose the idea

When an idea is not ready, keep it in the inbox or mark it `Parked`. Do not silently remove it because it is not part of the first release. Before implementation, add acceptance criteria and determine whether it requires new data, permissions, models, or external services.


---

# 10 — Decisions, Risks, and Open Questions

This is the project decision log. Record decisions here so the architecture does not drift between conversations or coding sessions.

## 1. Current decisions / working assumptions

| ID | Topic | Current position | Status |
|---|---|---|---|
| D-001 | Product shape | One modular desktop environment with 13 planned environments. | Accepted direction |
| D-002 | Primary OS | Windows first; macOS secondary. | Accepted direction |
| D-003 | Desktop shell | Tauri 2 + React + TypeScript, with Rust core services. | Proposed; validate |
| D-004 | Storage | Local SQLite plus encrypted file/object storage. | Proposed; validate crypto implementation |
| D-005 | Search | SQLite FTS5 first; local vectors later. | Proposed |
| D-006 | AI runtime | Local-first, capability-based model router; Ollama first adapter, llama.cpp alternative. | Accepted direction; validate hardware |
| D-007 | Cloud AI | No permanent API dependency; cloud AI disabled by default. | Accepted direction |
| D-008 | Data ingestion | Preserve originals, metadata, provenance, and usage notes. | Accepted direction |
| D-009 | Problem archives | Use official metadata APIs/links and import full content only where permitted. | Accepted direction |
| D-010 | Putnam coach | Progressive no-spoiler Socratic hint system; authoritative-source status tracked. | Accepted direction |
| D-011 | Quant trading | Paper trading only initially; no broker execution. | Accepted direction |
| D-012 | Security | Argon2id-derived key + envelope encryption; do not use RSA for bulk database encryption. | Proposed; security review required |
| D-013 | Extra password behavior | No predictable weekday/date password scheme; optional real second factor instead. | Accepted direction |
| D-014 | MINDSCAPE | Separate session, personal, journal, and fictional scenario memory. | Accepted direction |
| D-015 | Future ideas | Permanent idea inbox and improvement categories. | Accepted direction |
| D-016 | 24-hour scope | Build foundation and vertical slices; do not claim full product completion. | Accepted direction |

## 2. Open technical decisions

1. Which encrypted SQLite implementation and license are acceptable for the intended distribution?
2. Should the encrypted object store use an established library/container format or a vetted chunked AEAD implementation?
3. Which local vector-search engine best fits Windows packaging and the expected library size?
4. Should the first desktop release embed Ollama as an external local service, bundle llama.cpp, or support both?
5. Which local embedding and reranking models perform well on the target machines?
6. Which document parser libraries have acceptable licenses and reliable Windows builds?
7. Which EPUB/PDF components provide the needed rendering, text selection, location, and annotation behavior?
8. Which local TTS model has acceptable quality, speed, and license?
9. Which sandbox is available for untrusted code execution on Windows, and what protections can be verified?
10. Should the scientific worker be a packaged Python sidecar, Rust-only initially, or a hybrid after profiling?
11. What market-data provider or user-file format will be the first supported source, and what are its licensing/retention requirements?
12. Which problem archives allow metadata sync, full statement retrieval, and editorial storage?
13. What exact benchmark set will select model assignments for Putnam, CP, quant math, and MINDSCAPE?

## 3. Risks and mitigations

| Risk | Why it matters | Mitigation |
|---|---|---|
| Scope explosion | Many environments could result in lots of shallow, unfinished screens. | Vertical slices, status labels, release gates, one canonical backlog. |
| Copyright/terms violations | Bulk copying statements/books may violate rights or source rules. | Source adapters, license records, metadata/link fallback, user-provided content. |
| Hallucinated hints/solutions | Bad guidance can waste hours or teach false methods. | Ground hints in editorials where possible; label exploratory hints; validate solutions. |
| LLM math errors | Plausible explanations may be wrong. | Deterministic calculations, symbolic/numeric checks, clear uncertainty. |
| Backtest overfitting | Strategy performance may be misleading. | Out-of-sample testing, fees/slippage, survivorship/look-ahead checks, reproducible snapshots. |
| Encryption mistakes | A custom crypto design can expose all data. | Use vetted libraries, no custom algorithms, review key/nonce handling, restore tests. |
| Lockout/data loss | Master password/recovery mistakes can destroy access. | Recovery design, encrypted backup, tested restore and clear warnings. |
| Memory overload | Large local models can exhaust 16 GB machines. | Hardware-aware routing, model unloading, concurrency limits, benchmarking. |
| UI freezes | Heavy imports/models/simulations can block interaction. | Background jobs, async operations, virtualization, profiling. |
| Unsafe code execution | User code may access files/network or exhaust resources. | OS-level sandbox, quotas, explicit opt-in; no main-process execution. |
| Model license issues | Some weights restrict use or redistribution. | Record license/source and make user accept before download. |
| Data staleness | Market/problem sources change. | Last-sync labels, timestamps, source provenance, manual refresh. |

## 4. Personal hardware assumptions to validate

- Windows laptop: Intel Core Ultra 7-class hardware and 16 GB RAM.
- Mac mini: Apple Silicon with 32 GB unified memory.

Before committing to model sizes or simulation capabilities, run memory, CPU/GPU, inference, and battery/thermal benchmarks on the actual devices. Do not infer GPU memory from system RAM.

## 5. Decision record template

```md
### D-XXX — Short decision title
- Date:
- Status: Proposed / Accepted / Rejected / Superseded
- Context:
- Options considered:
- Decision:
- Consequences:
- Security/privacy impact:
- Performance impact:
- Migration/compatibility impact:
- References:
```

## 6. What would change the plan?

- Actual hardware benchmark results.
- Confirmed library licensing or packaging constraints.
- A source platform changing its API/terms.
- A new user priority or idea.
- A security review finding.
- A real usage pattern showing that a feature is unnecessary or too slow.


---

# 11 — References and Research Notes

This is a starting list of primary documentation to consult during implementation. Check versions and terms again when coding; APIs, package licenses, and source-site rules can change.

## Desktop framework and permissions

- Tauri 2 security capabilities: https://v2.tauri.app/security/capabilities/
- Tauri documentation: https://v2.tauri.app/

Design note: Tauri capabilities grant/deny permissions to windows and webviews. Keep permissions granular and do not expose broad shell/filesystem access to every frontend surface.

## Local model runtime

- Ollama API introduction: https://github.com/ollama/ollama/blob/main/docs/api/introduction.mdx
- Ollama API reference: https://github.com/ollama/ollama/blob/main/docs/api.md
- Ollama FAQ on preloading and keep-alive/unloading: https://github.com/ollama/ollama/blob/main/docs/faq.mdx
- llama.cpp server documentation: https://github.com/ggml-org/llama.cpp/tree/master/tools/server
- LM Studio: https://lmstudio.ai/

Design note: Ollama documents a local HTTP API and controls for how long models remain resident. llama.cpp server supports local inference endpoints and quantized model workflows. Keep runtime adapters replaceable.

## Search and storage

- SQLite FTS5: https://www.sqlite.org/fts5.html
- SQLCipher: https://www.zetetic.net/sqlcipher/

Design note: FTS5 is SQLite's full-text search extension. SQLCipher is an encrypted SQLite option to evaluate; confirm licensing, build, maintenance, and platform support before choosing it.

## Password derivation

- RFC 9106 — Argon2: https://www.rfc-editor.org/rfc/rfc9106.html

Design note: Argon2id is a memory-hard password hashing/key-derivation option. Parameters should be calibrated for the actual device and threat model. Do not copy server-oriented memory parameters blindly.

## Local speech recognition

- whisper.cpp: https://github.com/ggml-org/whisper.cpp

Design note: whisper.cpp is a local C/C++ implementation of Whisper inference. Test Windows build, acceleration, supported model sizes, and licenses for bundled model files.

## Competitive programming data

- Codeforces API help: https://codeforces.com/apiHelp

Design note: the documented `problemset.problems` method returns problem and statistics metadata and can filter by tags. Do not assume it supplies complete statements/editorials. Check current API limits and Codeforces rules before syncing.

## Putnam archive

- Mathematical Association of America — Putnam Archive: https://maa.org/maa-putnam-archive/
- MAA Putnam main page: https://maa.org/putnam/

Design note: use the official archive as the source of truth for discovery and attribution. Check reuse rights before copying archive content into a distributable corpus.

## Research notes to complete

- Confirm Tauri 2 Windows packaging and updater strategy.
- Confirm Rust/React build versions and dependency licenses.
- Evaluate SQLCipher vs other encrypted database approaches.
- Evaluate encrypted backup format and recovery process.
- Evaluate local vector index and embedding model.
- Evaluate Windows local TTS options and model licenses.
- Evaluate source-specific problem archive terms and rate limits.
- Evaluate quant data providers and retention/redistribution rights.
- Evaluate a Windows sandbox for local code execution.
- Evaluate local quantum simulation libraries vs a small custom state-vector engine.
