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
