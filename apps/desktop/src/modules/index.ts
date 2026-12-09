import type { CaptainModule } from "../core/module-contract";
import { lazy } from "react";
import { ModuleRegistry } from "../core/registry";

/*
 * Module views load on first use (code splitting, doc 07 §2): start-up only
 * pays for the shell, and heavy dependencies such as KaTeX ship with the
 * modules that need them.
 */
const MathGymView = lazy(() => import("./math-gym/MathGymView").then((m) => ({ default: m.MathGymView })));
const ProgrammingAcademyView = lazy(() => import("./programming-academy/ProgrammingAcademyView").then((m) => ({ default: m.ProgrammingAcademyView })));
const PutnamAcademyView = lazy(() => import("./putnam-academy/PutnamAcademyView").then((m) => ({ default: m.PutnamAcademyView })));
const ReaderView = lazy(() => import("./reader/ReaderView").then((m) => ({ default: m.ReaderView })));
const QuantLabView = lazy(() => import("./quant-lab/QuantLabView").then((m) => ({ default: m.QuantLabView })));
const QuantumStudioView = lazy(() => import("./quantum-studio/QuantumStudioView").then((m) => ({ default: m.QuantumStudioView })));
const PhysicsLabView = lazy(() => import("./physics-lab/PhysicsLabView").then((m) => ({ default: m.PhysicsLabView })));
const CognitiveTrainingView = lazy(() => import("./cognitive-training/CognitiveTrainingView").then((m) => ({ default: m.CognitiveTrainingView })));
const KnowledgeVaultView = lazy(() => import("./knowledge-vault/KnowledgeVaultView").then((m) => ({ default: m.KnowledgeVaultView })));
const ChessStrategyView = lazy(() => import("./chess-strategy/ChessStrategyView").then((m) => ({ default: m.ChessStrategyView })));
const SystemsLabView = lazy(() => import("./systems-lab/SystemsLabView").then((m) => ({ default: m.SystemsLabView })));
const ResearchAssistantView = lazy(() => import("./research-assistant/ResearchAssistantView").then((m) => ({ default: m.ResearchAssistantView })));
const MindscapeView = lazy(() => import("./mindscape/MindscapeView").then((m) => ({ default: m.MindscapeView })));

/**
 * The 13 Captain environments (doc 01 §4). Status is deliberately conservative:
 * only modules with a working data path are anything other than "planned".
 */
const MODULES: CaptainModule[] = [
  {
    id: "knowledge-vault",
    number: 1,
    title: "Knowledge Vault",
    summary: "Central library of notes, concept links, cross-module search, and encrypted storage overview.",
    status: "prototype",
    phase: 1,
    limitations: [
      "PDF/DOCX ingestion and visual graph layouts are planned; notes, concept links, and JSON export work now.",
    ],
    view: KnowledgeVaultView,
  },
  {
    id: "programming-academy",
    number: 2,
    title: "Competitive Programming Academy",
    summary: "Codeforces/ICPC/interview practice with a Socratic hint ladder.",
    status: "prototype",
    phase: 1,
    limitations: [
      "Problems are added by hand or imported from a Codeforces API file you save yourself; Captain does not sync with Codeforces on its own. Only metadata and links are stored.",
      "Hints are generic problem-solving prompts plus this problem's own tags and editorial link. Problem-specific hints need a local model or stored editorial.",
      "Code is saved but never run: there is no sandboxed runner yet.",
    ],
    view: ProgrammingAcademyView,
  },
  {
    id: "putnam-academy",
    number: 3,
    title: "Putnam Mathematics Academy",
    summary: "Proof workspace with LaTeX preview, autosave, versions and progressive no-spoiler hints.",
    status: "prototype",
    phase: 1,
    limitations: [
      "Captain ships no Putnam problems: you add each one, linking to the official archive.",
      "Hints are general diagnostic questions plus the problem's own topics. A problem-specific key idea needs a local model or stored solution.",
      "Self-review checks wording and LaTeX only; there is no AI proof feedback yet.",
    ],
    view: PutnamAcademyView,
  },
  {
    id: "math-gym",
    number: 4,
    title: "Math & Quant Reasoning Gym",
    summary: "Zetamac-style arithmetic drills, fully offline and deterministic.",
    status: "prototype",
    phase: 1,
    limitations: [
      "Only arithmetic drills so far; probability, statistics and quant categories are planned.",
    ],
    view: MathGymView,
  },
  {
    id: "quant-lab",
    number: 5,
    title: "Quant Research & Paper Trading",
    summary: "Import your own price CSV, run reproducible backtests and walk-forward tests, and paper trade on historical data. All money is simulated.",
    status: "prototype",
    phase: 3,
    limitations: [
      "One backtest strategy (long-only moving-average crossover) with a walk-forward out-of-sample test and a parameter sensitivity grid.",
      "Paper trading replays your imported daily bars: long only, no margin, no currency conversion, and no risk reports beyond drawdown and Sharpe yet.",
      "No market-data download: you supply the CSV. No broker connection is in scope.",
    ],
    view: QuantLabView,
  },
  {
    id: "physics-lab",
    number: 6,
    title: "Physics & Engineering Laboratory",
    summary: "Editable, self-checking experiments: a series RLC circuit's step response, with equations and questions.",
    status: "prototype",
    phase: 3,
    limitations: [
      "One experiment so far (series RLC step response). Mechanics, waves, optics, AC analysis and a circuit builder are planned.",
      "Plots only; no animation yet.",
    ],
    view: PhysicsLabView,
  },
  {
    id: "quantum-studio",
    number: 7,
    title: "Quantum Computing Studio",
    summary: "Build circuits of up to 4 qubits, step through the state vector, see Bloch vectors, and compare predicted with measured outcomes.",
    status: "prototype",
    phase: 3,
    limitations: [
      "Up to 4 qubits; no mid-circuit measurement, noise model, or algorithm walkthroughs (teleportation, Deutsch–Jozsa, Grover) yet.",
      "The Bloch sphere is a 2D drawing with exact coordinates, not an interactive 3D view.",
    ],
    view: QuantumStudioView,
  },
  {
    id: "cognitive-training",
    number: 8,
    title: "Cognitive Training Center",
    summary: "N-back (working memory) and Stroop (attention) games with separate measures and history. Training only, not clinical tests.",
    status: "prototype",
    phase: 4,
    limitations: [
      "Two games so far; reaction time, spatial, sequence recall, verbal and logic games are planned.",
      "Stroop depends on colour perception; the inks are chosen to stay distinct for common colour-vision differences.",
    ],
    view: CognitiveTrainingView,
  },
  {
    id: "reader",
    number: 9,
    title: "Reading Environment",
    summary: "Reader for your own text, Markdown and DRM-free EPUB files with typography controls, Bionic-style emphasis, highlights, bookmarks and saved position.",
    status: "prototype",
    phase: 1,
    limitations: [
      "Opens .txt, .md and DRM-free .epub files (text only: images and styling are not shown). PDF needs a parser component that is not added yet.",
      "No text-to-speech, study mode or comprehension questions yet.",
    ],
    view: ReaderView,
  },
  {
    id: "chess-strategy",
    number: 10,
    title: "Chess & Strategy Center",
    summary: "Interactive chessboard with full legal moves, FEN/PGN import & export, tactics puzzles, and saved studies.",
    status: "prototype",
    phase: 4,
    limitations: [
      "Deterministic rules engine and starter tactics puzzles; no external Stockfish binary integrated yet.",
    ],
    view: ChessStrategyView,
  },
  {
    id: "systems-lab",
    number: 11,
    title: "Programming & Systems Laboratory",
    summary: "Tiny 8-register RISC CPU & assembler, set-associative LRU cache simulator, and TCP/HTTP packet stepper.",
    status: "prototype",
    phase: 4,
    limitations: [
      "Interactive CPU, cache, and packet simulators; full OS scheduler and sandboxed Linux shell are planned.",
    ],
    view: SystemsLabView,
  },
  {
    id: "research-assistant",
    number: 12,
    title: "Personal Research Assistant",
    summary: "Source-grounded answers across your library via local FTS5 retrieval and Ollama, with clickable citations.",
    status: "prototype",
    phase: 2,
    limitations: [
      "Uses FTS5 full-text retrieval (no vector embeddings yet) and excludes MINDSCAPE private context.",
      "Synthesis requires a local Ollama server and pulled model; retrieved sources still display offline.",
    ],
    view: ResearchAssistantView,
  },
  {
    id: "mindscape",
    number: 13,
    title: "MINDSCAPE",
    summary: "Private local companion: freeflow, scenarios, reflection, task support.",
    status: "prototype",
    phase: 2,
    limitations: [
      "Requires a local Ollama server running on this computer with at least one pulled model; no cloud fallback.",
      "Session-only memory in this slice: conversations stay in memory and are not saved to disk.",
      "No local voice (speech-to-text / text-to-speech) yet.",
    ],
    view: MindscapeView,
  },
];

export const registry = new ModuleRegistry(MODULES);
