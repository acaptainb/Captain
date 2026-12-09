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
