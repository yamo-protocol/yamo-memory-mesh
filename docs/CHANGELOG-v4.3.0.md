# @yamo/memory-mesh v4.3.0

**Date:** 2026-12-10

Minor release: one new option.

## Added

- **`think`** (`LLMClient` option) and **`llmThink`** (`MemoryMesh` option), `boolean`,
  default unset. Ollama provider only: the value is sent as `think` on `/api/chat`; unset
  sends nothing, as before. `false` stops a thinking model from spending the completion
  cap on reasoning. Measured with the Graph-RAG extractor prompt and a 300-token cap on
  gemma4:e4b: by default 968 characters of reasoning and empty content in 8 s; with
  `think: false` a full triple array in 0.5 s. A non-thinking model (llama3.2:1b)
  accepts `think: false` (workspace-slrp).

- Tests: 4 new in `test/unit/llm-ollama-think.test.ts` (request body with the option
  false, true and unset; `MemoryMesh` passes `llmThink` to its client). Suite: 383/383.
