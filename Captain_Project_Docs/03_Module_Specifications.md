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
