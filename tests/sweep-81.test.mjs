// node --test tests/sweep-81.test.mjs — the 8.1 sweep fixes that live in the window (src/renderer/src): a
// picker cancelled when its page goes, record values in plain words, the person's own name kept off
// Meetings, one late count for the badge and the Tasks page, and honest project health. The pure readings
// behind them are checked in notes-list, plan and vault-files; these checks keep the wiring that uses them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

test('a pending pick is cancelled when the page changes (sweep 058 on)', () => {
  assert.match(read('src/renderer/src/components/Pickers.tsx'), /export function cancelPick/);
});

test('record values are shown in plain words, never link marks (sweep 076/086)', () => {
  const parts = read('src/renderer/src/views/workspace/recordBook.tsx');
  assert.match(parts, /plainText\(String\(v\)\)/);
});

test('project health weighs late work, and finished cards ask for nothing (sweep 022-024)', () => {
  assert.match(read('src/renderer/src/lib/projectLook.ts'), /export function effectiveHealth/);
});

test('Due soon is still to come; overdue projects need attention (29 Oct sweep 022)', () => {
  // One standing, 8 Nov 2026: the overdue rule lives in src/shared/project-standing.ts now, read by every page.
  const standing = readFileSync(new URL('../src/shared/project-standing.ts', import.meta.url), 'utf8')
  assert.match(standing, /c\.overdue && healthTone\(c\.health\) !== 'bad'\) return 'Late'/)
  assert.match(standing, /blocked\|overdue/)
  const look = readFileSync(new URL('../src/renderer/src/lib/projectLook.ts', import.meta.url), 'utf8')
  assert.match(look, /effectiveHealthOf\(\{ health: c\.health, lateMine: c\.lateMine, overdue:/, 'projectLook weighs through the one standing')
})

test('sweep 3: Assets has one card per file', () => {
  assert.match(read('src/main/assets.ts'), /One file, one card/);
});

test('sweep 3: record cells cap people, read times one way, and keep the project to one line', () => {
  const parts = read('src/renderer/src/views/workspace/recordBook.tsx');
  // 3.1.2 (10 Dec 2026): a list row's cell folds after two names (three ran past the card's edge); other cells keep three.
  assert.match(parts, /all\.slice\(0, near \? 2 : 3\)/);
  assert.match(parts, /meetingTimeWords/);
  assert.match(parts, /visibleWho/);
});
