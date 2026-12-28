// node --test tests/phase1-notebook-hybrid.test.mjs — Phase 1A Hybrid Notebook RAG & Persistent Chats
// (src/shared/notebook.ts, src/shared/notebook-chats.ts, src/main/notebook.ts):
// Hybrid BM25 + semantic RRF retrieval (real embeddings + hashed meaning vectors), unticked-source isolation,
// optional cross-encoder reranking, raised 16-chunk / 24,000-char retrieval budget & small-model cap,
// strict grounded citation [1] & refusal, Notebook/Chats exclusion from auto-discovered sources,
// and persistent portable Markdown chat save/load/list/delete round-trips preserving clickable Citation[] chips.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { door } from './job-door.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-phase1-nb-'));
let M;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const stub = path.join(work, 'electron-stub.mjs');
  writeFileSync(stub, 'export const dialog = {};\nexport const shell = { trashItem: async () => {} };\nexport const app = {};\n');
  const src = (p) => JSON.stringify(path.join(root, p));
  writeFileSync(
    entry,
    [
      `export * from ${src('src/shared/notebook.ts')};`,
      `export * from ${src('src/shared/notebook-chats.ts')};`,
      `export * from ${src('src/main/notebook.ts')};`,
      `export { VaultIndex } from ${src('src/main/indexer.ts')};`,
      `export { Vault } from ${src('src/main/vault.ts')};`,
      `export { EMBED_DIM } from ${src('src/shared/meaning.ts')};`,
    ].join('\n'),
  );
  await build({
    input: entry,
    platform: 'node',
    external: ['yaml', /^node:/],
    plugins: [{ name: 'electron-stub', resolveId: (id) => (id === 'electron' ? stub : null) }],
    output: { file: path.join(work, 'nb.mjs'), format: 'esm' },
    logLevel: 'silent',
  });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try {
    symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction');
  } catch {}
  M = await import(pathToFileURL(path.join(work, 'nb.mjs')).href);
});

after(() => rmSync(work, { recursive: true, force: true }));

/** Builds a unit vector of dimension EMBED_DIM pointing primarily along axis `axis`. */
function unitVec(axis, extra = []) {
  const v = new Float32Array(M.EMBED_DIM);
  v[axis] = 1;
  for (const [idx, val] of extra) v[idx] = val;
  let norm = 0;
  for (let i = 0; i < v.length; i++) norm += v[i] * v[i];
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= norm;
  return v;
}

async function createNotebookFixture({ aiAskText, embedQuery, reranker, holds } = {}) {
  const dir = mkdtempSync(path.join(work, 'vault-'));
  const writeDisk = (rel, text) => {
    const abs = path.join(dir, ...rel.split('/'));
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, text, 'utf8');
  };

  const vault = await M.Vault.open(dir);
  const index = new M.VaultIndex();
  const handlers = new Map();

  const writeNote = async (rel, text) => {
    writeDisk(rel, text);
    const stat = { mtime: Date.now(), size: Buffer.byteLength(text) };
    index.set(rel, text, stat.mtime, stat.size);
  };

  const aiPrompts = [];
  const jobs = await door({
    holds,
    text: async (system, user) => {
      aiPrompts.push({ system, user });
      if (aiAskText) return aiAskText(system, user);
      return { text: 'Supported answer from first passage [c1].' };
    },
  });

  const service = M.registerNotebook({
    handle: (ch, fn) => handlers.set(ch, fn),
    requireCreate: async () => {},
    vault: () => vault,
    index,
    jobs,
    modelName: () => 'TestModel',
    readFile: async () => ({ state: 'text', text: '' }),
    writeNote,
    freeName: async (folder, base, ext) => `${folder ? `${folder}/` : ''}${base}${ext}`,
    skip: () => false,
    today: () => '2026-10-21',
    meaning: () => index.meanings(),
    ...(embedQuery ? { embedQuery } : {}),
    ...(reranker ? { reranker } : {}),
  });

  return { dir, vault, index, service, handlers, writeNote, aiPrompts };
}

test('Hybrid RRF boosts semantically relevant ticked source over lexical misses and respects unticked isolation', async () => {
  const qVec = unitVec(0);
  const { vault, index, service, writeNote, aiPrompts } = await createNotebookFixture({
    embedQuery: async () => qVec,
    aiAskText: async (_sys, user) => {
      // Confirm the semantically relevant ticked source arrived first ([c1])!
      return { text: user.includes('freight carrier') ? 'The freight carrier arrived late again [c1].' : 'The ticked sources don’t say.' };
    },
  });

  try {
    // Source A: pure paraphrase of "Which vendor was late with shipments?" (no literal words "vendor", "late", "shipments")
    await writeNote(
      'Supply/Freight Log.md',
      '# Freight Log\n\n## Delays\n\nOur freight carrier arrived three hours behind schedule again on Tuesday morning.\n',
    );
    // Source B: completely unrelated note
    await writeNote(
      'Supply/Oven Spec.md',
      '# Oven Spec\n\n## Dimensions\n\nThe deck oven measures 180 cm wide and requires 32 amps.\n',
    );
    // Source C: unticked source (outside Supply folder — NOT added) with even higher vector similarity
    await writeNote(
      'Archive/Secret Vendor.md',
      '# Secret Vendor\n\nArchived courier complaint from 2022.\n',
    );

    // Install 384-d embeddings: Freight Log matches qVec strongly, Oven Spec orthogonal, Archive note matches too
    index.meanings().setVector('Supply/Freight Log.md', Array.from(unitVec(0, [[1, 0.1]])));
    index.meanings().setVector('Supply/Oven Spec.md', Array.from(unitVec(5)));
    index.meanings().setVector('Archive/Secret Vendor.md', Array.from(unitVec(0)));

    // Sanity check: pure BM25 lexical rankChunks misses Freight Log completely on the paraphrase query!
    const lexOnly = M.rankChunks(
      M.chunkNote('Supply/Freight Log.md', 'Freight Log', index.content('Supply/Freight Log.md')),
      'Which vendor was late with shipments?',
    );
    assert.equal(lexOnly.length, 0, 'lexical BM25 alone misses the paraphrase');

    // Hybrid Notebook ask retrieves Freight Log semantically, cites it accurately, and never leaks Archive/Secret Vendor.md
    const ans = await service.ask('Supply', 'Which vendor was late with shipments?');
    assert.equal(ans.refused, false);
    assert.equal(ans.citations.length, 1);
    assert.equal(ans.citations[0].path, 'Supply/Freight Log.md');
    assert.equal(ans.citations[0].n, 1);
    assert.ok(!aiPrompts[0].user.includes('Secret Vendor'), 'unticked/out-of-folder source must never enter prompt');

    // Also test unticking Freight Log inside Supply/Notebook/Sources.md -> must refuse cleanly
    await service.writeChoice('Supply', { added: [], off: ['Supply/Freight Log.md'] });
    const refused = await service.ask('Supply', 'Which vendor was late with shipments?');
    assert.equal(refused.refused, true);
    assert.equal(refused.text, M.NOTEBOOK_REFUSAL);
    assert.deepEqual(refused.citations, []);
  } finally {
    vault.close();
  }
});

test('Optional cross-encoder reranker re-orders fused passages and respects raised 16-chunk budget + small-model cap', async () => {
  const { vault, service, writeNote, aiPrompts } = await createNotebookFixture({
    reranker: () => ({
      ready: true,
      score: async (_q, texts) => texts.map((t) => (t.includes('GOLD_FACT_MARKER') ? 0.99 : 0.1)),
      close: async () => {},
    }),
  });

  try {
    // Create 14 distinct notes matching "flour" so default 16-chunk budget (> old 8-chunk cap) is proven!
    for (let i = 1; i <= 14; i++) {
      const marker = i === 12 ? ' GOLD_FACT_MARKER special milled winter blend.' : ' Standard pantry flour note.';
      await writeNote(`Multi/Note ${String(i).padStart(2, '0')}.md`, `# Note ${i}\n\nFlour stock details for batch ${i}.${marker}\n`);
    }

    const ans = await service.ask('Multi', 'flour stock');
    assert.equal(ans.refused, false);
    assert.equal(ans.read, 14, 'raised default budget (16 chunks / 24,000 chars) includes all 14 matching passages (> old cap of 8)');
    // Reranker must have promoted Note 12 (GOLD_FACT_MARKER) into <source id="c1">!
    // Each passage goes in a block of the fence (src/main/ai/fence.ts), which closes with a tag nobody could guess.
    assert.match(aiPrompts[0].user, /^<note-[0-9a-f]{12} id="c1" from="Note 12/);
    assert.equal(ans.citations[0].path, 'Multi/Note 12.md');
  } finally {
    vault.close();
  }

  // A model that holds little reads less: what fits comes from the connection's own number (`jobs.room`), not a setting.
  const small = await createNotebookFixture({ holds: { tokens: 4_096, known: true } });
  try {
    for (let i = 1; i <= 10; i++) {
      await small.writeNote(`Cap/Doc ${i}.md`, `# Doc ${i}\n\n${`Sourdough starter hydration ratio ${i}. `.repeat(30)}\n`);
    }
    const ans = await small.service.ask('Cap', 'sourdough starter hydration');
    assert.ok(ans.read >= 2 && ans.read <= 5, `${ans.read} passages: only what fits`);
  } finally {
    small.vault.close();
  }
});

test('Strict grounding & refusal: uncited LLM replies and off-topic questions are refused', async () => {
  const { vault, service, writeNote, aiPrompts } = await createNotebookFixture({
    aiAskText: async () => ({ text: 'Here is an uncited hallucination with a bogus tag [c99].' }),
  });

  try {
    await writeNote('Study/Baking.md', '# Baking\n\nSourdough ferments for 14 hours at 18 degrees.\n');

    // 1. Off-topic question (no lexical or semantic hit) -> refused BEFORE calling AI
    const offTopic = await service.ask('Study', 'quantum chromodynamics gluons');
    assert.equal(offTopic.refused, true);
    assert.equal(offTopic.text, M.NOTEBOOK_REFUSAL);
    assert.equal(offTopic.read, 0);
    assert.equal(aiPrompts.length, 0, 'model not called when zero passages retrieved');

    // 2. Matching question where model fails to cite valid ids -> refused strictly
    const uncited = await service.ask('Study', 'How long does sourdough ferment?');
    assert.equal(uncited.refused, true);
    assert.equal(uncited.text, M.NOTEBOOK_REFUSAL);
    assert.deepEqual(uncited.citations, []);
    assert.equal(aiPrompts.length, 1);
  } finally {
    vault.close();
  }
});

test('Persistent Notebook chats: Markdown save/load/list/delete round-trip preserves citations and excludes Notebook/Chats from sources', async () => {
  const { dir, vault, service, handlers, writeNote } = await createNotebookFixture();

  try {
    await writeNote('Supply/Flour.md', '# Flour\n\n## Mill\n\nWestern Plains Mill supplies all winter pallets.\n');

    const thread = {
      id: '../Flour Suppliers!! 2026',
      folder: 'Supply',
      title: 'Flour Suppliers & Pricing',
      updated: '2026-10-21T10:30:00.000Z',
      turns: [
        {
          id: 't1',
          question: 'Which mill do we buy from?',
          answer: 'We buy from Western Plains Mill [1].\n\n## Subheading inside answer\n\nArrow test --> stays lossless [2].',
          citations: [
            {
              n: 1,
              key: 'Supply/Flour.md#0',
              path: 'Supply/Flour.md',
              title: 'Flour',
              kind: 'note',
              heading: 'Mill',
              line: 4,
              endLine: 4,
              quote: 'Western Plains Mill supplies all winter pallets.',
            },
            {
              n: 2,
              key: 'Supply/Safety.pdf#1',
              path: 'Supply/Safety.pdf',
              title: 'Safety.pdf',
              kind: 'pdf',
              page: 2,
              quote: 'Walk-in fridge stays at 4 degrees.',
            },
          ],
          refused: false,
          read: 5,
          at: '2026-10-21T10:29:00.000Z',
        },
        {
          id: 't2',
          question: 'What colour is the delivery van?',
          answer: M.NOTEBOOK_REFUSAL,
          citations: [],
          refused: true,
          read: 0,
          at: '2026-10-21T10:30:00.000Z',
        },
      ],
    };

    // Save via IPC handler
    const saved = await handlers.get('notebook:saveChat')('Supply', thread);
    assert.equal(saved.id, 'flour-suppliers-2026', 'unsafe characters and traversal stripped into safe slug');
    assert.equal(saved.path, 'Supply/Notebook/Chats/flour-suppliers-2026.md');
    assert.equal(saved.turns, 2);

    // Inspect plain portable Markdown on disk
    const absChat = path.join(dir, 'Supply', 'Notebook', 'Chats', 'flour-suppliers-2026.md');
    assert.equal(existsSync(absChat), true);
    const rawMd = readFileSync(absChat, 'utf8');
    assert.match(rawMd, /^---\ntype: notebook-chat\nnotebook: "Supply"\nchat_id: "flour-suppliers-2026"\ntitle: "Flour Suppliers & Pricing"\nupdated: "2026-10-21T10:30:00\.000Z"\n---/);
    assert.match(rawMd, /## Which mill do we buy from\?/);
    assert.match(rawMd, /### Sources/);
    assert.match(rawMd, /\[\[Supply\/Flour#Mill\|Flour › Mill\]\]/);

    // Verify Notebook/Chats/*.md is EXCLUDED from Notebook auto-discovered sources AND outputs!
    const st = await service.state('Supply');
    assert.deepEqual(st.sources.map((s) => s.path), ['Supply/Flour.md'], 'Notebook/Chats must not pollute sources');
    assert.equal(st.outputs.some((o) => o.path.includes('Chats/')), false, 'Notebook/Chats must not pollute outputs');

    // Save a second chat in root vault notebook ('') and check its path is Notebook/Chats/<id>.md
    const rootSaved = await service.saveChat('', {
      id: 'root-thread',
      folder: '',
      title: 'Vault Overview',
      updated: '2026-10-22T08:00:00.000Z',
      turns: [{ id: 'r1', question: 'Hi', answer: 'Hello [1]', citations: [thread.turns[0].citations[0]] }],
    });
    assert.equal(rootSaved.path, 'Notebook/Chats/root-thread.md');
    const rootState = await service.state('');
    assert.equal(rootState.sources.some((s) => s.path.includes('Notebook/Chats/')), false, 'root Notebook/Chats excluded from sources');

    // List chats via IPC (sorted newest first)
    await service.saveChat('Supply', {
      id: 'earlier-chat',
      folder: 'Supply',
      title: 'Earlier Chat',
      updated: '2026-10-20T08:00:00.000Z',
      turns: [{ id: 'e1', question: 'Old question', answer: 'Old answer', citations: [] }],
    });
    const listed = await handlers.get('notebook:chats')('Supply');
    assert.deepEqual(listed.map((c) => c.id), ['flour-suppliers-2026', 'earlier-chat']);

    // Load chat via IPC & verify lossless restoration of full Citation[] chips + multiline/arrow answers
    const loaded = await handlers.get('notebook:loadChat')('Supply', 'flour-suppliers-2026');
    assert.ok(loaded);
    assert.equal(loaded.id, 'flour-suppliers-2026');
    assert.equal(loaded.folder, 'Supply');
    assert.equal(loaded.title, 'Flour Suppliers & Pricing');
    assert.equal(loaded.turns.length, 2);
    assert.equal(loaded.turns[0].answer, thread.turns[0].answer, 'multiline heading & --> preserved losslessly');
    assert.deepEqual(loaded.turns[0].citations, thread.turns[0].citations, 'all Citation fields restored losslessly');
    assert.equal(loaded.turns[1].refused, true);

    // Delete chat via IPC
    assert.equal(await handlers.get('notebook:deleteChat')('Supply', 'earlier-chat'), true);
    assert.equal(await handlers.get('notebook:deleteChat')('Supply', 'earlier-chat'), false);
    assert.equal(await handlers.get('notebook:loadChat')('Supply', 'earlier-chat'), null);
    assert.deepEqual((await handlers.get('notebook:chats')('Supply')).map((c) => c.id), ['flour-suppliers-2026']);
  } finally {
    vault.close();
  }
});
