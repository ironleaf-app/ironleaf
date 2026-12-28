// node --test tests/search-ask-87.test.mjs — the 8.7 search and Ask (w2c round 2): one search over notes, tasks,
// projects, people, meetings and files with the mock-up's filter strip and one flat Best matches list; the helper's
// answers in the side chat panel (4 Nov 2026, p9-one-ask: the floating bar and its answer card are gone) with
// numbered sources and Undo on the card and in a toast; the notebook's ticked sources as one Ask scope. The pure rules
// (src/shared/search-ask-87.ts) run here against a made-up vault; the windows and wiring are guarded by what they must
// contain. No model is called (the shots' stand-in is tools/w2c-standin.js).
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-search-ask-87-'));
const read = (f) => readFileSync(path.join(root, f), 'utf8');
let S;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  await build({ input: path.join(root, 'src/shared/search-ask-87.ts'), platform: 'node', output: { file: path.join(work, 's.mjs'), format: 'esm' }, logLevel: 'silent' });
  S = await import(pathToFileURL(path.join(work, 's.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const hit = (path, snippets = [], mtime = Date.now()) => ({ path, title: path.split('/').pop().replace(/\.md$/, ''), score: 1, snippets, matches: snippets.length, mtime });
const typeOf = (p) => (p.startsWith('Projects/') && !p.slice(9).includes('/') ? 'project' : p.startsWith('People/') ? 'person' : p.startsWith('Meetings/') ? 'meeting' : undefined);
const metaOf = (h) => S.metaForSearch(h.path, h.title, typeOf(h.path), h.props);

test('a hit is a project, person or meeting by its type, a task by a tick-box match, else a note', () => {
  assert.equal(S.kindOfHit(hit('Projects/Shop.md'), typeOf), 'projects');
  assert.equal(S.kindOfHit(hit('People/Mia Tran.md'), typeOf), 'people');
  assert.equal(S.kindOfHit(hit('Meetings/Sync.md'), typeOf), 'meetings');
  assert.equal(S.kindOfHit(hit('Notes/List.md', [{ line: 3, text: '- [ ] Buy flour', ranges: [] }]), typeOf), 'tasks');
  assert.equal(S.kindOfHit(hit('Notes/Ideas.md', [{ line: 1, text: 'Buy flour soon', ranges: [] }]), typeOf), 'notes');
});

test('every kind is counted, even at zero', () => {
  const counts = S.countByKind([hit('Projects/Shop.md'), hit('Notes/A.md'), hit('Notes/B.md')], typeOf);
  assert.deepEqual(counts, { projects: 1, people: 0, meetings: 0, tasks: 0, notes: 2 });
});

test('the filters leave only the hits that match kind, person, project and date together', () => {
  const now = new Date(2026, 9, 30, 12).getTime();
  const day = 24 * 3600 * 1000;
  const a = { ...hit('Projects/Shop.md', [], now - day), props: { owner: 'Mia Tran' } };
  const b = { ...hit('Notes/Old.md', [], now - 40 * day), props: { attendees: ['Mia Tran', 'Tom Nguyen'] } };
  const hits = [a, b];
  assert.deepEqual(S.filterHits(hits, metaOf, typeOf, { kind: 'projects', person: '', project: '', date: 'any' }, now).map((h) => h.path), ['Projects/Shop.md']);
  assert.deepEqual(S.filterHits(hits, metaOf, typeOf, { kind: 'all', person: 'mia tran', project: '', date: 'any' }, now).map((h) => h.path), ['Projects/Shop.md', 'Notes/Old.md']);
  assert.deepEqual(S.filterHits(hits, metaOf, typeOf, { kind: 'all', person: '', project: 'Shop', date: 'any' }, now).map((h) => h.path), ['Projects/Shop.md']);
  assert.deepEqual(S.filterHits(hits, metaOf, typeOf, { kind: 'all', person: '', project: '', date: 'month' }, now).map((h) => h.path), ['Projects/Shop.md']);
  assert.deepEqual(S.filterHits(hits, metaOf, typeOf, { kind: 'all', person: 'Tom Nguyen', project: '', date: 'month' }, now).map((h) => h.path), []);
  assert.deepEqual(S.filterHits(hits, metaOf, typeOf, { kind: 'files', person: '', project: '', date: 'any' }, now), [], 'files shows no note hits');
});

test('the person and project menus list who and what the hits name, most-named first', () => {
  const hits = [
    { ...hit('Projects/Shop.md'), props: { owner: 'Mia Tran' } },
    { ...hit('Notes/A.md'), props: { attendees: ['Mia Tran', 'Tom Nguyen'] } },
  ];
  assert.deepEqual(S.peopleInHits(hits, metaOf).slice(0, 2), [{ name: 'Mia Tran', count: 2 }, { name: 'Notes', count: 1 }]);
  assert.deepEqual(S.projectsInHits(hits, metaOf), [{ name: 'Shop', count: 1 }]);
});

test('the changed words read the way the card and the toast say them', () => {
  const base = { turnId: 't', made: 0, changed: 0, moved: 0, paths: [] };
  assert.equal(S.changeWords({ ...base, made: 1, paths: ['Notes/A.md'] }), 'Made 1 note');
  assert.equal(S.changeWords({ ...base, made: 2, changed: 1, paths: ['Notes/A.md', 'Notes/B.md', 'Notes/C.md'] }), 'Made 2 notes, changed 1 note');
  assert.equal(S.changeWords({ ...base, made: 1, paths: ['Docs/Plan.md'] }), 'Made 1 doc');
  assert.equal(S.changeWords({ ...base, projectsMade: 1, projectsChanged: 2, changed: 1, moved: 1, filesMade: 1, filesChanged: 3, paths: ['Projects/A/A.md'] }), 'Set up 1 project, brought 2 projects up to date, changed 1 note, moved 1 note, made 1 file, changed 3 files');
  assert.equal(S.changeWords(base), 'Changed the notes');
});

test('a folder binned or restored says its name and how many notes went with it', () => {
  const base = { turnId: 't', made: 0, changed: 0, moved: 0, paths: [] };
  assert.equal(S.changeWords({ ...base, binnedFolders: [{ title: 'Receipts', notes: 5 }], paths: [] }), 'Moved the folder “Receipts” with 5 notes to Recently deleted');
  assert.equal(S.changeWords({ ...base, binnedFolders: [{ title: 'Receipts', notes: 1 }], paths: [] }), 'Moved the folder “Receipts” with 1 note to Recently deleted');
  assert.equal(S.changeWords({ ...base, binnedFolders: [{ title: 'Empty', notes: 0 }], paths: [] }), 'Moved the folder “Empty” to Recently deleted');
  assert.equal(S.changeWords({ ...base, changed: 1, paths: ['Notes/Kept.md'], restoredFolders: [{ title: 'Receipts', notes: 5 }] }), 'Changed 1 note, restored the folder “Receipts” with 5 notes');
  assert.equal(S.changeWords({ ...base, restoredFolders: [{ title: 'Receipts', notes: 5 }] }), 'Restored the folder “Receipts” with 5 notes');
  assert.equal(S.changeWords({ ...base, binned: 1, paths: [] }), 'Moved 1 note to Recently deleted', 'a note still reads as a note');
});

test('a changed list reads through the same core: the one change describer (seams O7)', () => {
  assert.equal(S.describeChangedList([]), 'Nothing changed');
  assert.equal(S.describeChangedList([{ path: 'Notes/A.md', before: null }]), 'Made 1 note');
  assert.equal(
    S.describeChangedList([
      { path: 'Notes/A.md', before: null },
      { path: 'Notes/B.md', before: null },
      { path: 'Notes/C.md', before: 'old words' },
    ]),
    'Made 2 notes, changed 1 note',
  );
  assert.equal(S.describeChangedList([{ path: 'Docs/Plan.md', before: 'old' }]), 'Changed 1 doc');
  assert.equal(S.describeChangedList([{ path: 'Notes/A.md', before: null }]), S.changeWords({ turnId: 't', made: 1, changed: 0, moved: 0, paths: ['Notes/A.md'] }), 'the list entry and the count path are one core');
});

test('titles-only leaves hits whose title holds the query’s plain words', () => {
  const now = Date.now();
  const a = hit('Notes/Cool-room service log.md', [], now);
  const b = hit('Notes/Random.md', [], now);
  const f = { kind: 'all', person: '', project: '', date: 'any', titlesOnly: true };
  assert.deepEqual(S.filterHits([a, b], metaOf, typeOf, f, now, 'cool room service').map((h) => h.path), ['Notes/Cool-room service log.md']);
  assert.deepEqual(S.queryWords('cool "room service" -x OR file:y /p/ match-case:yes'), ['cool', 'room', 'service']);
  assert.deepEqual(S.filterHits([a, b], metaOf, typeOf, S.NO_FILTERS, now, 'cool room').map((h) => h.path), ['Notes/Cool-room service log.md', 'Notes/Random.md'], 'off by default');
});

test('the suggestions read whole: short questions, never clipped mid-sentence', () => {
  assert.ok(S.suggestQuestions({ hasProjects: true }).every((s) => s.length <= 30), 'projects kept');
  assert.ok(S.suggestQuestions({ title: 'Sync', type: 'meeting', hasProjects: true }).slice(1).every((s) => s.length <= 25), 'a note');
  assert.ok(S.suggestQuestions({ title: 'Shop', type: 'project', hasProjects: true }).slice(1).every((s) => s.length <= 25), 'a project');
});

test('one search, one window: no caller docks the left panel beside the centred window', () => {
  const hits = [];
  const walk = (dir) => {
    for (const e of readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) walk(rel);
      else if (/\.tsx?$/.test(e.name)) {
        const lines = read(rel).split('\n');
        lines.forEach((ln, i) => {
          if (ln.includes('requestSearch(') && !ln.includes('export function') && !ln.includes('import ') && !ln.includes('requestSearch:')) {
            if (lines.slice(Math.max(0, i - 3), i + 1).join('\n').includes("showSide('left', 'search')")) hits.push(`${rel}:${i + 1}`);
          }
        });
      }
    }
  };
  walk('src/renderer/src');
  assert.deepEqual(hits, [], 'callers ask and open nothing else (the window is the one way in)');
});

test('the notebook keeps its strict ticked-sources asking inside the new rails', () => {
  const nb = ['Columns.tsx', 'Side.tsx', 'Make.tsx', 'thread.ts'].map((f) => read(`src/renderer/src/desk/sheets/notebook/${f}`)).join('\n');
  for (const kept of ['.state(', '.choose(', '.ask(', '.make(', 'Tick at least one source first.']) assert.ok(nb.includes(kept), kept);
  assert.ok(!/deepseek/i.test(nb), 'no DeepSeek model anywhere near the helper');
});
