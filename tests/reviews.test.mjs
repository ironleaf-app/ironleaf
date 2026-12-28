// node --test tests/reviews.test.mjs — the weekly review (src/main/reviews.ts; 9.5 fourth pass): the
// week's draft read against the week's starting words, even when a project file moved since. Made-up projects only.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-reviews-'));
let M;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, ['src/main/reviews.ts', 'src/main/projects.ts'].map((f) => `export * from ${JSON.stringify(path.join(root, f))};\n`).join(''));
  await build({ input: entry, platform: 'node', external: [/^node:/], output: { file: path.join(work, 'r.mjs'), format: 'esm' }, logLevel: 'silent' });
  M = await import(pathToFileURL(path.join(work, 'r.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('a project renamed mid-week is still read against its week-old words (9.5 fourth pass)', async () => {
  const oldText = '---\ntype: project\nstatus: active\n---\n# Shop\n\n## What’s next\n\n- [ ] Paint the sign\n';
  const newText = '---\ntype: project\nstatus: active\n---\n# Shop\n\n## What’s next\n\n- [x] Paint the sign\n- [ ] Hang the sign\n';
  const notes = new Map([['Projects/New.md', newText]]);
  const r = new M.Reviews({
    index: {
      get: (p) => (notes.has(p) ? { path: p, title: 'Shop', mtime: 0, props: { type: 'project' }, links: [] } : undefined),
      content: (p) => notes.get(p),
      resolve: () => null,
    },
    projects: {
      list: () => [{ path: 'Projects/New.md', name: 'Shop' }],
      view: () => ({ project: { folder: null }, activity: [], notes: [], linkedFrom: [] }),
      known: () => ({ people: [] }),
    },
    history: { record: () => {}, peek: () => undefined, counts: () => ({}) },
    writeNote: async () => {},
    writeAlone: async () => {},
    exists: async () => false,
    trash: async () => {},
    versions: async () => [],
    version: async () => { throw new Error('none'); },
    load: async () => ({ last: null, baselines: { 'Projects/Old.md': { time: new Date(2026, 9, 14).getTime(), text: oldText } } }),
    save: async () => {},
    job: async () => ({ reply: null, error: 'no' }),
    undoProject: async () => ({}),
  });
  const draft = await r.draft(new Date(2026, 9, 21, 12));
  const shop = draft.projects.find((p) => p.name === 'Shop');
  assert.ok(shop.changed.some((c) => /Done: Paint the sign/.test(c.words)), 'the ticked step is seen');
  assert.ok(shop.changed.some((c) => /New next step: Hang the sign/.test(c.words)), 'the added step is seen');
});

test('a finished week undone puts every project back as it was, and its note goes', async () => {
  const project = (name) => `---\ntype: project\nstatus: active\n---\n# ${name}\n\n## What’s next\n\n- [ ] Paint the sign\n`;
  const notes = new Map([['Projects/Shop.md', project('Shop')], ['Projects/Van.md', project('Van')]]);
  const was = new Map(notes);
  const history = new M.ProjectHistory();
  // As the app does it: a note that names projects in its properties is linked back in each of them, unless it is saved alone.
  const linkedBack = async (rel, text) => {
    notes.set(rel, text);
    if (!rel.startsWith('Reviews/')) return;
    for (const p of was.keys()) notes.set(p, notes.get(p).replace('status: active', 'status: active\nprojects:\n  - "[[Weekly review]]"'));
  };
  const r = new M.Reviews({
    index: { get: () => undefined, content: (p) => notes.get(p), resolve: () => null },
    projects: { list: () => [...was.keys()].map((p) => ({ path: p, name: p })) },
    history,
    writeNote: linkedBack,
    writeAlone: async (rel, text) => void notes.set(rel, text),
    exists: async (rel) => notes.has(rel),
    trash: async (rel) => void notes.delete(rel),
    load: async () => ({}),
    save: async () => {},
    undoProject: async (rel) => {
      const step = history.peek(rel);
      if (notes.get(rel) !== step.after) throw new Error('changed since');
      notes.set(rel, step.before);
      history.shift(rel, false);
    },
  });
  const week = (p, name) => ({ path: p, name, health: 'on track', quiet: false, changed: [], slipped: [], chase: [], next: [], stats: {}, proposals: [{ id: 'n', kind: 'next', by: 'you', accept: true, words: 'Add a next step', value: 'Hang the sign' }] });
  const done = await r.apply({ title: 'Week', from: '2026-10-15', to: '2026-10-21', projects: [week('Projects/Shop.md', 'Shop'), week('Projects/Van.md', 'Van')] }, new Date(2026, 9, 21, 12));
  assert.equal(done.changes, 2);
  assert.match(notes.get('Projects/Shop.md'), /Hang the sign/);
  assert.ok(notes.has(done.note));
  assert.equal(await r.undo(done.id), 'Undid the review: its changes and its note.');
  assert.deepEqual([...notes], [...was]);
});
