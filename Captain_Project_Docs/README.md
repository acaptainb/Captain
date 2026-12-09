# Captain — Personal Intelligence & Simulation Environment

> **Project documentation pack · Draft 0.1 · 7 December 2026**  
> Windows-first · Local-first · Modular · Privacy-focused · Expandable

Captain is a personal desktop environment for learning, problem-solving, reading, research, simulation, cognitive games, quantitative experimentation, and private conversation. It is intended to become a long-lived tool that its owner uses regularly—not a résumé demo, disposable hackathon prototype, or collection of disconnected AI chat windows.

## Start here

1. Read **[01 — Product Blueprint](01_Product_Blueprint.md)** for the overall vision and the 13 environments.
2. Read **[02 — Technical Architecture](02_Technical_Architecture.md)** for the proposed stack, app structure, shared services, and data model.
3. Read **[03 — Module Specifications](03_Module_Specifications.md)** for detailed behavior and acceptance criteria for every environment.
4. Read **[04 — Knowledge and Data Ingestion](04_Knowledge_and_Data_Ingestion.md)** for books, documents, problem archives, datasets, provenance, and source restrictions.
5. Read **[05 — Local AI and Model Orchestration](05_Local_AI_and_Model_Orchestration.md)** for the no-permanent-API goal and dynamic local model manager.
6. Read **[06 — Security and Privacy](06_Security_and_Privacy.md)** before implementing authentication or encryption.
7. Read **[07 — Performance, Reliability, and Testing](07_Performance_Reliability_and_Testing.md)** for responsiveness and quality requirements.
8. Read **[08 — 24-Hour Build Plan and Roadmap](08_24_Hour_Build_Plan_and_Roadmap.md)** for what to build first and what must remain future work.
9. Use **[09 — New Ideas and Future Improvements](09_New_Ideas_and_Future_Improvements.md)** as the permanent inbox for ideas that have not been thought of yet.
10. Use **[10 — Decisions, Risks, and Open Questions](10_Decisions_Risks_and_Open_Questions.md)** to record decisions instead of silently changing the design.

## Product definition

Captain is a **local-first personal learning and experimentation workstation**. Its modules share one desktop shell, encrypted storage, searchable knowledge base, user profile, progress system, background-job manager, and local AI service.

The 13 planned environments are:

1. Knowledge Vault
2. Competitive Programming Academy
3. Putnam Mathematics Academy
4. Mathematics and Quantitative Reasoning Gym
5. Quant Research and Paper-Trading Laboratory
6. Physics and Engineering Laboratory
7. Quantum Computing Studio
8. Cognitive Training Center
9. Reading Environment
10. Chess and Strategy Center
11. Programming and Computer Systems Laboratory
12. Personal Research Assistant
13. MINDSCAPE — private conversational companion

Shared infrastructure also includes the Captain Home dashboard, Local Intelligence Engine, security vault, import/index pipeline, search, notifications, backup, diagnostics, and future-ideas workflow.

## Guiding promises

- **Windows first.** Windows is the primary development and daily-use target. macOS compatibility is secondary and should be preserved where practical.
- **Local-first.** Core app functions, saved content, calculations, games, simulations, and installed local models should work without a cloud AI API.
- **No permanent AI API dependency.** Claude API credits may be used during development, but the shipped product must not require Claude, OpenAI, or another hosted model to operate.
- **Modular, not fragmented.** Each environment is a plug-in-like module using shared services and a consistent interface.
- **Real features, not fake screens.** A feature is not “done” because a page exists. It must have working data flow, error handling, persistence, and tests.
- **Fast interactions.** UI navigation and local operations must not wait for model inference or network access.
- **User-controlled memory.** Personal memories, journals, and fictional scenarios have distinct storage and consent rules.
- **Source-aware knowledge.** Imported facts retain source, location, license/usage notes, and provenance.
- **Security claims must be honest.** Use established cryptography and threat modeling; do not claim “military-grade,” “unhackable,” or exclusive access under every threat condition.

## Scope reality

The full vision is intentionally much larger than one day. The first 24-hour sprint should create a reliable desktop shell and a few complete end-to-end vertical slices. It should not pretend to deliver all 13 mature environments, a fully populated global problem archive, a polished quant research suite, and independently audited encryption in 24 hours.

The first release should prove that the architecture works: Windows desktop app, local database, encrypted vault design, job system, document import/search, local-model connection, and usable first slices of reading, problem training, and math practice. Additional modules are added through the same contracts.

## Project status

- Vision: defined at a high level.
- Architecture: proposed; validate implementation choices during the first technical spike.
- Security: design requirements documented; implementation requires careful review and testing.
- Data sources: adapters planned; each source requires a rights/terms check before bulk ingestion.
- 24-hour build: not yet started.

## Document conventions

- **MUST**: required for the stated release or subsystem.
- **SHOULD**: strongly recommended unless a documented reason says otherwise.
- **MAY**: optional or future capability.
- **MVP**: minimum viable first working slice, not the entire vision.
- **Future**: explicitly not promised in the first sprint.

## Change process

Every new idea goes into `09_New_Ideas_and_Future_Improvements.md`. Before implementation, record its user value, affected modules, dependencies, privacy/performance impact, source/data requirements, and acceptance criteria. Promote it into a module spec only after deciding its priority. Keep architectural decisions in `10_Decisions_Risks_and_Open_Questions.md`.
