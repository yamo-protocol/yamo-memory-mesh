# @yamo/memory-mesh v4.2.0

**Date:** 2026-10-24

Minor release: one new option, one parser fix.

## Added

- **`graphExtractSkipTypes`** (`MemoryMesh` option, `string[]`, default `[]`).
  `add()` skips Graph-RAG triple extraction for memories whose `metadata.type`
  is listed: no extractor call, no edge. Meant for a consumer's own log records.
  In yamo-os, telemetry (`system_op`) and kernel `retain` / `recall` blocks
  produced boilerplate hub edges (`system → vital`, `document → kernel`) that
  add noise to the boost step (workspace-ahe9). Every type extracts, as before,
  unless listed.

## Fixed

- **Extractor replies in a bare code fence are parsed.** `_extractTriplesLLM`
  stripped only a ```` ```json ```` fence. llama3.2:1b fences most replies with
  a bare ```` ``` ````, so they parsed to nothing and no edge was stored: on 40
  sampled live yamo-os memories, 36 gave no edge. The reply is now unfenced
  with or without a language tag, with the outermost `[...]` as a fallback; 38
  of the 40 yield edges (workspace-ahe9).

- Tests: 9 new in `test/unit/graph-rag-canonicalization.test.ts` (reply
  shapes, skip types). Suite: 379/379. Not changed: `export-import.test.ts`
  "consecutive exports … byte-identical" failed once in four full runs and
  passed alone; it runs with the LLM off and does not reach this code.
