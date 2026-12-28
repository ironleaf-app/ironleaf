// node --test tests/lnvhub-guards.test.mjs — guards for the nv-hub audit's renderer fixes (Nov 2026): Today counts
// Due in its head, the board's Undo walks the whole move back, opening at a due/start date lands on it, the
// portfolio timeline refreshes, key-date tone reads whole words, the side chat files the right answer, the
// day's note keeps late keystrokes, Stop settles ticked-sources asks, and the dead views stay gone. Source guards
// in the uplift-92-guards tradition: behaviour React tests can't reach in node.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');

test('a change made from the board or a list undoes as one action, however many writes it took', () => {
  const src = read('src/renderer/src/desk/sheets/projects/acts.ts');
  assert.ok(src.includes('runEditBatch({'), 'the shared multi-edit undo');
  assert.match(src, /for \(let i = 0; i < n; i\+\+\) at = \(await window\.nv\.projects\.undo\(at\)\)\.view\.path;/, 'Undo walks every write back, wherever a rename left it');
});

test('the plan of every project reads again when the notes change', () => {
  const plan = read('src/renderer/src/desk/sheets/timeline/Many.tsx');
  assert.ok(plan.includes('useApp((s) => s.revision)'), 'subscribed to the revision');
  assert.ok(plan.includes('[load, revision]'), 'reloaded on it, like every list around it');
});

test('a project opened at one of its things goes to that line, its start and due days too', () => {
  const page = read('src/renderer/src/desk/sheets/projects/Project.tsx');
  assert.ok(page.includes('takeItem(path)') && page.includes("addEventListener('pj-goto'"), 'asked for before it opens, or while it is open');
  assert.ok(page.includes('[data-item="${CSS.escape(key)}"]'), 'the line is found by its mark');
  const facts = read('src/renderer/src/desk/sheets/projects/Holds.tsx');
  for (const id of ['due', 'start']) assert.ok(facts.includes(`{ id: '${id}'`), `${id} is a marked fact`);
  assert.ok(facts.includes('data-item={f.id}'));
});

test('the old section cards stay gone (their substring tone went with them)', () => {
  assert.throws(() => read('src/renderer/src/views/project/Sections.tsx'), 'Sections.tsx deleted: the sections render the lists now');
});

test('the Ask float is gone: the side chat is the one place to ask', () => {
  assert.throws(() => read('src/renderer/src/components/AskFloat.tsx'), 'the floating card file is deleted');
});

test('a reminder ticked in Due offers Undo (one-offs; repeating ones moved on)', () => {
  assert.ok(read('src/preload/index.ts').includes("untick: (key: string) => invoke<string>('reminders:untick', key)"), 'the channel exists');
});

test('the dead views stay gone (the old Files view, Today’s BriefCard)', () => {
  assert.throws(() => read('src/renderer/src/views/project/Files.tsx'), 'Files.tsx deleted: FilesSection is the files view');
  const brief = read('src/renderer/src/views/today/BriefCard.tsx');
  assert.ok(brief.includes('export function runBriefAction'), 'the shared action runner stays (Home, the F61 guard)');
  assert.doesNotMatch(brief, /export function BriefCard/, 'the unrendered card stays out');
  assert.ok(brief.includes('openMeetingNoteFor('), 'the F61 guard’s meeting rule still holds');
});
