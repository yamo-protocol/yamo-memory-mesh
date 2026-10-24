/**
 * Tests for entity canonicalization + word-boundary content matching
 * in Graph-RAG (workspace-hgm).
 *
 * Two-part fix being tested:
 * 1. _extractTriplesHeuristics is gated off by default (was noise)
 * 2. Entities are canonicalized at storage AND query time, and
 *    content-mention check uses word-boundary regex with plural
 *    tolerance (was substring includes — false positives like "Auth"
 *    matching "AuthService")
 */
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert';
import { MemoryMesh } from '../../lib/memory/memory-mesh.js';

const mesh: any = new MemoryMesh({ dbDir: ':memory:', enableYamo: false, enableLLM: false });

describe('MemoryMesh._canonicalizeEntity', () => {
  it('lowercases', () => {
    assert.strictEqual(mesh._canonicalizeEntity('JWT'), 'jwt');
    assert.strictEqual(mesh._canonicalizeEntity('LanceDB'), 'lancedb');
  });

  it('strips leading #', () => {
    assert.strictEqual(mesh._canonicalizeEntity('#authentication'), 'authentication');
  });

  it('normalizes hyphens and underscores to spaces', () => {
    assert.strictEqual(mesh._canonicalizeEntity('JWT-Token'), 'jwt token');
    assert.strictEqual(mesh._canonicalizeEntity('memory_mesh'), 'memory mesh');
  });

  it('strips trailing plural s', () => {
    assert.strictEqual(mesh._canonicalizeEntity('Tokens'), 'token');
    assert.strictEqual(mesh._canonicalizeEntity('Caches'), 'cache');
  });

  it('collapses internal whitespace and trims', () => {
    assert.strictEqual(mesh._canonicalizeEntity('  JWT   Token  '), 'jwt token');
  });

  it('returns empty for empty / non-string', () => {
    assert.strictEqual(mesh._canonicalizeEntity(''), '');
    assert.strictEqual(mesh._canonicalizeEntity(null), '');
    assert.strictEqual(mesh._canonicalizeEntity(123 as any), '');
  });

  it('unifies casing/plural variants', () => {
    const c = mesh._canonicalizeEntity.bind(mesh);
    const variants = ['JWT', 'jwt', 'JWTs', 'Jwt'];
    const canonicals = new Set(variants.map(c));
    assert.strictEqual(canonicals.size, 1, `expected all variants to canonicalize to one form, got ${[...canonicals]}`);
  });
});

describe('MemoryMesh._contentMentions', () => {
  it('matches case-insensitively', () => {
    assert.strictEqual(mesh._contentMentions('Using JWT for auth', 'jwt'), true);
    assert.strictEqual(mesh._contentMentions('using jwt for auth', 'JWT'), true);
  });

  it('respects word boundaries (no substring false positives)', () => {
    // The old `includes()` would have matched "auth" inside "AuthService"
    // and "Authorization" — both wrong.
    assert.strictEqual(mesh._contentMentions('AuthService is the gateway', 'auth'), false);
    assert.strictEqual(mesh._contentMentions('Authorization header required', 'auth'), false);
    // But a real word match should hit
    assert.strictEqual(mesh._contentMentions('We use auth for login', 'auth'), true);
  });

  it('tolerates simple plurals', () => {
    assert.strictEqual(mesh._contentMentions('We refresh tokens hourly', 'token'), true);
    assert.strictEqual(mesh._contentMentions('Issue a token on login', 'tokens'), true);
  });

  it('returns false for empty inputs', () => {
    assert.strictEqual(mesh._contentMentions('', 'jwt'), false);
    assert.strictEqual(mesh._contentMentions('text', ''), false);
    assert.strictEqual(mesh._contentMentions(null, 'jwt'), false);
  });
});

describe('MemoryMesh._extractTriplesHeuristics gating', () => {
  afterEach(() => {
    delete process.env.GRAPH_RAG_HEURISTIC_TRIPLES;
  });

  it('returns [] by default (no graph noise from PascalCase-pairing)', () => {
    const r = mesh._extractTriplesHeuristics('MemoryMesh implements vector storage via LanceDB');
    assert.deepStrictEqual(r, []);
  });

  it('emits canonicalized triples when GRAPH_RAG_HEURISTIC_TRIPLES=on', () => {
    process.env.GRAPH_RAG_HEURISTIC_TRIPLES = 'on';
    const r = mesh._extractTriplesHeuristics('MemoryMesh implements vector storage via LanceDB');
    assert.ok(r.length > 0);
    for (const t of r) {
      // Each source/target must be lowercased (canonicalized)
      assert.strictEqual(t.source, t.source.toLowerCase());
      assert.strictEqual(t.target, t.target.toLowerCase());
      assert.notStrictEqual(t.source, t.target, 'no self-loops');
    }
    // Should contain the memorymesh → lancedb edge
    const hasEdge = r.some((t: any) => t.source === 'memorymesh' && t.target === 'lancedb');
    assert.ok(hasEdge, 'expected canonicalized memorymesh → lancedb edge');
  });
});

describe('MemoryMesh._extractTriplesLLM canonicalization', () => {
  it('canonicalizes LLM-extracted source/target', async () => {
    const m: any = new MemoryMesh({ dbDir: ':memory:', enableYamo: false, enableLLM: true });
    // Mock LLM to return mixed-case triples
    m.llmClient = {
      complete: async () => JSON.stringify([
        { source: 'JWT', target: 'Tokens', relation: 'has', weight: 0.9 },
        { source: '#Authentication', target: 'JWT', relation: 'uses', weight: 0.8 },
      ]),
    };
    const r = await m._extractTriplesLLM('JWT defines token format');
    assert.strictEqual(r.length, 2);
    // All entities lowercased + hashtag stripped + plurals stripped
    assert.strictEqual(r[0].source, 'jwt');
    assert.strictEqual(r[0].target, 'token');
    assert.strictEqual(r[1].source, 'authentication');
    assert.strictEqual(r[1].target, 'jwt');
  });

  it('drops self-loops emitted by LLM', async () => {
    const m: any = new MemoryMesh({ dbDir: ':memory:', enableYamo: false, enableLLM: true });
    m.llmClient = {
      complete: async () => JSON.stringify([
        { source: 'JWT', target: 'JWTs', relation: 'is', weight: 1.0 }, // canonicalizes to jwt/jwt
        { source: 'jwt', target: 'token', relation: 'has', weight: 1.0 },
      ]),
    };
    const r = await m._extractTriplesLLM('any');
    assert.strictEqual(r.length, 1, 'self-loop should be dropped');
    assert.deepStrictEqual({ source: r[0].source, target: r[0].target }, { source: 'jwt', target: 'token' });
  });

  it('drops triples with empty endpoints', async () => {
    const m: any = new MemoryMesh({ dbDir: ':memory:', enableYamo: false, enableLLM: true });
    m.llmClient = {
      complete: async () => JSON.stringify([
        { source: '', target: 'JWT', relation: 'x', weight: 1.0 },
        { source: 'JWT', target: '#', relation: 'x', weight: 1.0 },
        { source: 'JWT', target: 'Token', relation: 'x', weight: 1.0 },
      ]),
    };
    const r = await m._extractTriplesLLM('any');
    assert.strictEqual(r.length, 1, 'empty/punctuation-only endpoints should be dropped');
  });
});

// workspace-ahe9: llama3.2:1b fences most replies with a bare ``` (no
// language tag); only ```json used to be stripped, so those replies parsed
// to nothing and no edge was stored.
describe('MemoryMesh._extractTriplesLLM reply parsing', () => {
  const ARRAY = JSON.stringify([{ source: 'JWT', target: 'Token', relation: 'has', weight: 0.9 }], null, 2);
  const cases: Array<[string, string]> = [
    ['plain array', ARRAY],
    ['```json fence', '```json\n' + ARRAY + '\n```'],
    ['bare ``` fence', '```\n' + ARRAY + '\n```'],
    ['fence with trailing whitespace', '```\n' + ARRAY + '\n```\n  '],
    ['prose around the array', 'Here are the triples:\n' + ARRAY + '\nHope this helps.'],
  ];
  for (const [name, reply] of cases) {
    it(`parses a ${name}`, async () => {
      const m: any = new MemoryMesh({ dbDir: ':memory:', enableYamo: false, enableLLM: true });
      m.llmClient = { complete: async () => reply };
      const r = await m._extractTriplesLLM('JWT defines token format');
      assert.deepStrictEqual(r.map((t: any) => [t.source, t.target]), [['jwt', 'token']]);
    });
  }

  it('returns [] for a reply with no JSON array', async () => {
    const m: any = new MemoryMesh({ dbDir: ':memory:', enableYamo: false, enableLLM: true });
    m.llmClient = { complete: async () => '{ "source": "a" } { "source": "b" }' };
    assert.deepStrictEqual(await m._extractTriplesLLM('any'), []);
  });

  it('returns [] for a JSON object that is not an array', async () => {
    const m: any = new MemoryMesh({ dbDir: ':memory:', enableYamo: false, enableLLM: true });
    m.llmClient = { complete: async () => '```json\n{"title": "entities", "type": "object"}\n```' };
    assert.deepStrictEqual(await m._extractTriplesLLM('any'), []);
  });
});

// workspace-ahe9: a consumer's own log records gave boilerplate hub edges
// (system → vital); graphExtractSkipTypes keeps them out of the graph and
// spares their add() the extraction call.
describe('MemoryMesh graphExtractSkipTypes', () => {
  it('skips extraction for listed types and extracts for the rest', async () => {
    const m: any = new MemoryMesh({
      dbDir: ':memory:', enableYamo: false, enableLLM: true,
      graphExtractSkipTypes: ['system_op', 'retain'],
    });
    const calls: string[] = [];
    m.llmClient = {
      complete: async (system: string, prompt: string) => {
        if (system.includes('Graph-RAG')) calls.push(prompt);
        return '```\n[{"source": "LanceDB", "target": "Arrow", "relation": "uses", "weight": 1}]\n```';
      },
    };
    await m.add('System vitals: rss=900MB heap=170MB lag=1ms', { type: 'system_op' });
    await m.add('RETAIN: agent;Kernel;intent;execute_fast', { type: 'retain' });
    assert.strictEqual(calls.length, 0, 'listed types must not reach the extractor');
    assert.strictEqual((await m.graphTable.query().toArray()).length, 0);

    await m.add('LanceDB stores vectors in Apache Arrow format.', { type: 'pattern' });
    assert.strictEqual(calls.length, 1);
    const edges = await m.graphTable.query().toArray();
    assert.deepStrictEqual(edges.map((e: any) => [e.source, e.target]), [['lancedb', 'arrow']]);
  });

  it('extracts for every type by default', async () => {
    const m: any = new MemoryMesh({ dbDir: ':memory:', enableYamo: false, enableLLM: true });
    assert.strictEqual(m.graphExtractSkipTypes.size, 0);
  });
});
