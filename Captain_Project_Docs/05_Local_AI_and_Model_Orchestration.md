# 05 — Local AI and Model Orchestration

## 1. Goal

After development, Captain should not require an external AI API. It should run installed models locally, choose an appropriate model for each task, load/unload models according to memory and latency needs, and allow the owner to replace models without rewriting modules.

Claude API credits are a temporary development resource only. The runtime architecture must not depend on those credits or on a permanently paid cloud AI account.

## 2. Core design: capability-based routing

Modules request capabilities, not model names. Examples:

- `fast_classification`
- `metadata_tagging`
- `conversation_general`
- `conversation_mindscape`
- `math_tutoring`
- `putnam_hinting`
- `programming_hinting`
- `code_review`
- `document_explanation`
- `long_context_synthesis`
- `embedding_generation`
- `reranking`
- `speech_recognition`
- `text_to_speech`

The Model Router chooses an installed model based on capability, model benchmark results, task complexity, context length, hardware resources, user preference, current model residency, and privacy rules.

## 3. Five model classes

These are operational tiers, not guarantees based on parameter count.

| Class | Indicative size | Appropriate work |
|---|---|---|
| Micro | ~1B–4B | Fast classification, routing assistance, small rewrites, light organization. |
| General | ~7B–9B | Everyday explanations, summaries, ordinary conversation. |
| Specialist | ~7B–14B | Coding, math, embeddings, reranking, domain-specific tasks. |
| Advanced reasoning | ~14B–32B or larger if hardware supports it | Difficult proof discussion, complex planning, multi-step analysis. |
| Non-generative models | Task-specific | Embeddings, reranking, speech recognition, OCR, transcription, TTS. |

A well-trained small specialist may outperform a larger general model on a narrow task. Choose by benchmark, not parameter count alone.

## 4. Runtime adapters

### First adapter: Ollama

Use a local Ollama server as the first practical integration because it provides a local HTTP API, local model inventory, and controls for model residency. Keep the adapter behind Captain interfaces. Model loading/retention/unloading can be managed with supported keep-alive controls. Verify runtime version and API behavior when implementing.

### Alternative adapter: llama.cpp server

Support a llama.cpp-compatible server as an alternative for GGUF models, quantization experiments, CPU/GPU configuration, and finer control. It exposes HTTP inference interfaces, but details can evolve; keep the adapter versioned and tested.

### Optional testing UI: LM Studio

LM Studio may be useful to manually test models and compare prompts. It should not become a mandatory dependency of the packaged Captain application.

## 5. Model Registry

For every installed model, store:

- Stable model ID and display name.
- Provider/runtime and runtime version.
- Model family and exact model revision.
- Quantization/format and file checksum.
- File size and disk path.
- Context limit as declared and as validated.
- Supported modalities and capabilities.
- License and source URL.
- Hardware requirements/observations.
- Benchmark scores and test-set version.
- Default memory estimate and observed peak.
- Last used date and current residency state.

Never download or execute a model silently. Show size, source, license, checksum/status, and required storage before installing.

## 6. Intelligent model routing

Routing inputs:

1. Requested capability.
2. Module privacy policy.
3. User's per-module or per-task model preference.
4. Required context length.
5. Model benchmark quality for the requested task.
6. Estimated RAM/VRAM/unified-memory requirements.
7. Available system memory and currently running processes.
8. Latency preference (fast response vs stronger reasoning).
9. Whether the model is already resident.
10. Offline-only policy.

Routing outputs:

- Selected model and runtime.
- Estimated load time/memory, where available.
- Fallback plan if unavailable.
- Reason for selection.
- Whether any network route is used (should be false by default).

User controls:
- Pin model for a conversation/session.
- Assign preferred model to a module/capability.
- Disable automatic switching.
- Set maximum RAM/VRAM budget.
- Set idle-unload policy.
- Choose fast/balanced/quality preference.
- Prohibit cloud routes globally and per module.

## 7. Load/unload lifecycle

- Model runtime is a managed service, not called directly by UI components.
- Load models asynchronously.
- Avoid blocking the UI while a model is loading.
- Maintain per-model state: absent, downloading, installed, loading, ready, busy, unloading, error.
- Support cancellation of queued requests.
- Use an LRU/priority policy only within user-configured resource limits.
- Pin a model for an active MINDSCAPE conversation to maintain tone and continuity.
- Unload idle models when memory pressure requires it.
- Preload a model only when the user requests it or a predictable session is about to start.
- Do not unload a model during an active generation.
- If memory is insufficient, explain the limitation and offer a smaller model or sequential execution.

## 8. Hardware profiles

Known initial test machines:

- Windows laptop: Intel Core Ultra 7-class system, 16 GB RAM.
- Mac mini: Apple Silicon, 32 GB unified memory.

The Windows laptop is the main target. The Mac mini may later serve as an optional private LAN inference host. Do not assume exact GPU/VRAM or achievable token rates without measuring them.

Initial Windows profile:
- Small quantized model for quick tasks.
- One modest general model for everyday tutoring/conversation if memory tests pass.
- Compact embedding model.
- Avoid simultaneous large model residency.

Mac mini profile:
- Test 2B–4B, 7B–9B, and possibly larger quantized models based on available unified memory and concurrent workload.
- Optionally host inference for the Windows client over a trusted, authenticated private connection.

## 9. Local knowledge retrieval (RAG)

Pipeline:
1. User asks a question.
2. Apply module permission filter.
3. Retrieve exact/full-text candidates.
4. Retrieve semantic candidates if vector index exists.
5. Rerank locally if an appropriate model is installed.
6. Construct a bounded context containing relevant passages and source locations.
7. Generate with local model.
8. Return answer with clickable citations to source document/page/chapter/problem.
9. Let user save a note or memory explicitly.

Do not feed the entire personal library to a model. Do not let MINDSCAPE journals enter the general retrieval pool without explicit per-query permission.

## 10. Voice pipeline

Optional local voice path:

Microphone → voice activity detection → local speech recognition (e.g., whisper.cpp adapter) → conversation model → local TTS → playback.

Requirements:
- Push-to-talk and continuous modes.
- Interrupt/barge-in when technically supported.
- Local audio processing by default.
- Clear microphone state and recording indicator.
- No silent background recording.
- User-controlled retention; delete raw audio by default after transcription unless explicitly saved.
- Local TTS engine must be replaceable; evaluate available licenses and Windows packaging before selection.

## 11. Benchmarking Lab

Build a repeatable local benchmark suite with representative tasks:

- Simple classification/tagging.
- Short document explanation.
- Long-context retrieval-grounded answer.
- Code explanation/debugging.
- Algorithm hint quality.
- Putnam hint non-spoiler quality.
- Probability/quant math correctness.
- MINDSCAPE conversational continuity.

Measure:
- Time to first token.
- Tokens/second.
- Total latency.
- Peak RAM/VRAM/unified memory.
- Context length used.
- Task accuracy/rubric score.
- Hallucination/provenance errors.
- User preference rating.

Keep a benchmark dataset with known expected answers and versions. Never rank a model only by speed or one anecdotal conversation.

## 12. Privacy and network policy

- `offline_only` is a global mode and default AI policy after model installation.
- No silent cloud fallback.
- Every network request must be declared and shown in diagnostics.
- Model downloads require user action.
- Cloud AI can be a future optional adapter, but it must be off by default, clearly labeled, and never necessary for core features.
- Development API credentials must not ship in the application, repository, logs, or client bundle.

## 13. Acceptance criteria

- Captain can list installed local models.
- A module can request a capability without knowing the model provider.
- Router selects a configured local model and streams a response.
- Model loading/unloading is asynchronous and does not freeze the UI.
- User can pin/override a model.
- Offline mode prevents outbound AI requests.
- Model usage and resource consumption are visible.
- A missing/failed model produces a recoverable explanation, not a crash.
