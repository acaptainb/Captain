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
