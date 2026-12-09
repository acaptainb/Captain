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
