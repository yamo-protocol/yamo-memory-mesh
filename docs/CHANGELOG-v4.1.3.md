# @yamo/memory-mesh v4.1.3

**Date:** 2026-10-24

Patch release.

## Fixed

- **The Ollama provider no longer posts to `/v1/api/chat`.** `LLMClient` calls
  Ollama's native `/api/chat`, which Ollama serves at its root, and appended it
  to the base URL as given. A base URL ending in `/v1` (Ollama's
  OpenAI-compatible prefix, which yamo-os sets in `LLM_BASE_URL` for its own
  client) produced `POST /v1/api/chat` and a 404 on every call. Graph-RAG
  entity extraction and the HyDE query rewrite in `smora()` both use this
  client, are fire-and-forget, and failed silently (workspace-bxi). The client
  now drops a trailing slash and a trailing `/v1` before appending `/api/chat`;
  any other base URL is used unchanged.

- Tests: `test/unit/llm-ollama-url.test.ts` pins the requested URL for five base
  URLs (three fail on 4.1.2). Suite: 370/370. Live: the client with base URL
  `http://localhost:11434/v1` got a 200 from Ollama.
