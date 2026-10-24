import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert';
import { LLMClient } from '../../lib/llm/client.js';

/**
 * workspace-bxi: the Ollama path calls the native /api/chat, which Ollama
 * serves at its root. yamo-os sets LLM_BASE_URL to the OpenAI-compatible
 * http://localhost:11434/v1, so graph-RAG extraction and HyDE posted to
 * /v1/api/chat and got a 404 on every call. Offline: fetch is stubbed.
 */
describe('LLMClient ollama native URL', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  async function requestedUrl(baseUrl: string): Promise<string> {
    let url = '';
    globalThis.fetch = (async (input: any) => {
      url = String(input);
      return new Response(JSON.stringify({ message: { content: 'ok' } }), { status: 200 });
    }) as typeof fetch;
    const client = new LLMClient({ provider: 'ollama', baseUrl, maxRetries: 1 });
    await client.complete('system', 'user');
    return url;
  }

  for (const [baseUrl, expected] of [
    ['http://localhost:11434/v1', 'http://localhost:11434/api/chat'],
    ['http://localhost:11434/v1/', 'http://localhost:11434/api/chat'],
    ['http://localhost:11434', 'http://localhost:11434/api/chat'],
    ['http://localhost:11434/', 'http://localhost:11434/api/chat'],
    ['http://gpu.lan/ollama', 'http://gpu.lan/ollama/api/chat'],
  ]) {
    it(`posts ${baseUrl} to ${expected}`, async () => {
      assert.strictEqual(await requestedUrl(baseUrl), expected);
    });
  }
});
