# CAPTAIN

CAPTAIN is a Windows-first, local-first personal software environment.

> **Status:** Early stage. Nine working slices exist in the desktop shell frontend: an offline arithmetic drill, a competitive-programming practice tracker (with Codeforces metadata import from a saved file), a Putnam proof workspace with LaTeX preview, a reader for local text, Markdown and DRM-free EPUB files, a quant lab that backtests your own price CSV and simulates paper trading (virtual money only), a quantum circuit studio, a physics lab with a self-checking RLC circuit experiment, cognitive training games (N-back, Stroop), and a session-only MINDSCAPE chat slice backed by a local Ollama runtime. The Windows desktop app encrypts its local SQLite database (SQLCipher + Argon2id vault) and object store; a browser-only view saves nothing. See [docs/STATUS.md](docs/STATUS.md).

## Vision

CAPTAIN aims to be a single, coherent environment for the software an individual relies on day to day, built around two principles:

- **Windows-first.** Windows is the primary target platform. Design decisions, tooling, and testing prioritize a native Windows experience rather than treating it as a secondary port.
- **Local-first.** Data and functionality live on the user's own machine. The environment should remain useful without a network connection, and the user should keep ownership of and control over their data.

## Specification

The product specified for this repository is **Captain**. The full design pack is in [`Captain_Project_Docs/`](Captain_Project_Docs/README.md). Decisions are logged in [`10_Decisions_Risks_and_Open_Questions.md`](Captain_Project_Docs/10_Decisions_Risks_and_Open_Questions.md).

## Status and Roadmap

What works and what doesn't is tracked in [docs/STATUS.md](docs/STATUS.md).

## Development

Requires Node.js 22+ (developed on 26). The desktop app also needs Rust (stable, MSVC) and the Visual Studio C++ Build Tools. Windows Smart App Control must be off to compile Rust locally (decision D-040).

```sh
cd apps/desktop
npm install
npm test               # unit tests
npm run e2e            # end-to-end UI checks in headless Microsoft Edge (dev server)
npm run e2e:prod       # the same checks against the production build
npm run dev            # browser-only frontend at http://localhost:1420 (nothing is saved)
npm run build          # typecheck + production bundle + start-up size budget
npm run test:rust      # Rust storage tests
npm run test:desktop   # drives the real desktop app: save, crash, relaunch, verify
npm run desktop:dev    # the desktop app (saves to a local SQLite database)
npm run desktop:build  # Windows installer (NSIS)
```
