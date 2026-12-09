# Captain

Captain is a local-first Windows desktop assistant and personal workspace for study, problem solving, simulations, and offline AI chat. Everything runs directly on your machine so your notes and workflows stay yours even without an internet connection.

## Highlights

- **Personal Knowledge & Reading:** Organize notes and concept links, import books/documents to read offline, and ask questions across your saved library with citations.
- **Problem Solving & Drills:** Practice competitive programming, write math proofs with live rendering, and sharpen mental arithmetic and focus.
- **Interactive Labs:** Explore strategy with a chess study board, step through a tiny RISC CPU/cache/network simulator, test quantum circuits, run physics circuit experiments, and analyze strategy simulations.
- **Local AI Assistant:** Connects strictly to a local Ollama instance on your computer for offline chat and study nudges.

## Quick Start (Windows)

Requires **Node.js 22+**, **Rust (MSVC)**, Visual Studio C++ Build Tools, and **Ollama** (optional, for local AI features).

```powershell
cd apps/desktop
npm install
npm run app:install   # builds Captain and adds Desktop / Start Menu shortcuts
```

### Useful Scripts

```powershell
npm test              # run unit tests
npm run e2e           # run browser UI checks
npm run desktop:dev   # run in Tauri dev mode
npm run desktop:build # build Windows NSIS installer
```
