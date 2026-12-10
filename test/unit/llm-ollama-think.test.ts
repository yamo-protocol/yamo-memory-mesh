import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert';
import { LLMClient } from '../../lib/llm/client.js';
import { MemoryMesh } from '../../lib/memory/memory-mesh.js';

/**
 * workspace-slrp: a thinking model behind the Ollama path (gemma4:e4b) spent the completion
 * cap on reasoning and returned empty content. `think` is passed through to /api/chat when
 * set, and left out of the request otherwise. Offline: fetch is stubbed.
 */
describe('LLMClient ollama think option', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  async function requestBody(config: Record<string, unknown>): Promise<Record<string, unknown>> {
    let body: Record<string, unknown> = {};
    globalThis.fetch = (async (_input: any, init: any) => {
      body = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ message: { content: 'ok' } }), { status: 200 });
    }) as typeof fetch;
    const client = new LLMClient({
      provider: 'ollama',
      baseUrl: 'http://localhost:11434/v1',
      model: 'gemma4:e4b',
      maxRetries: 1,
      ...config,
    });
    await client.complete('system', 'user');
    return body;
  }

  it('sends think:false when configured', async () => {
    const body = await requestBody({ think: false });
    assert.strictEqual(body.think, false);
    assert.strictEqual(body.model, 'gemma4:e4b');
    assert.strictEqual(body.stream, false);
  });

  it('sends think:true when configured', async () => {
    assert.strictEqual((await requestBody({ think: true })).think, true);
  });

  it('leaves think out of the request by default', async () => {
    assert.ok(!('think' in (await requestBody({}))));
  });

  it('MemoryMesh passes llmThink to its client', () => {
    const off = new MemoryMesh({ llmProvider: 'ollama', llmModel: 'gemma4:e4b', llmThink: false });
    assert.strictEqual((off as any).llmClient.think, false);
    const unset = new MemoryMesh({ llmProvider: 'ollama', llmModel: 'gemma4:e4b' });
    assert.strictEqual((unset as any).llmClient.think, undefined);
  });
});
