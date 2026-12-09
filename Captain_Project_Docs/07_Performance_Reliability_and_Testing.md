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
