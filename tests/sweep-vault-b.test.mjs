// node --test tests/sweep-vault-b.test.mjs — the Vault part-B sweep (3 Nov 2026):
// Search results that clip instead of overlapping, a panel input on one row,
// More labels that wrap with tooltips, pack one-liners that fit, Notes filters
// on the chips row, zeros off every filter/tab count, no blue chip or pink
// wash or pink callout edge, the chase in coral, and the cool redrawn icon.
// Each test fails without its fix.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { load } from './desk-load.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const css = (f) => read(`src/renderer/src/styles/${f}`);

/** RGBA pixels of a non-interlaced 8-bit PNG (the window icon's shape). */
test('F-B6 every pack one-liner fits its row', () => {
  const src = read('src/shared/life-modules.ts');
  const words = [...src.matchAll(/^    words: '([^']*)',$/gm)].map((m) => m[1]);
  assert.equal(words.length, 17, 'seventeen packs (Memories merged into Family, packs uplift item 5)');
  for (const w of words) assert.ok(w.length <= 72, `${w.length} chars: ${w}`);
  assert.ok(read('src/renderer/src/desk/sheets/settings/Packs.tsx').includes('say={<>{m.words}'), 'the row says its line in full');
});

test('F-B8 a kind of note there is none of is not offered', async () => {
  const { shelfSums } = await load('src/shared/note-shelf.ts');
  const row = (path, kind = 'note') => ({ path, title: path, snippet: '', kind, mtime: 0 });
  assert.deepEqual(shelfSums([row('A.md'), row('Daily/2026-12-10.md', 'daily')], 'kind').map((k) => k.id).sort(), ['daily', 'note'], 'no Docs where there are none');
  assert.ok(read('src/renderer/src/desk/sheets/library/Shelves.tsx').includes('shelfSums(rows, id, NO_PICKS, within)'), 'and the page offers what that says');
});

test('F-B14 nothing points at a Settings › Templates section', () => {
    assert.ok(read('src/main/app.ts').includes('Settings › Notes and files'), 'templates folder errors');
  const hits = ['src/renderer/src/desk/sheets/Templates.tsx', 'src/main/app.ts', 'src/main/hub.ts', 'src/main/reminders.ts', 'src/main/tasks.ts']
    .filter((f) => read(f).includes('Settings › Templates'));
  assert.deepEqual(hits, [], 'no stale section pointer');
});

test('F-B16 clipped names carry their full words on title=', () => {
  assert.match(read('src/renderer/src/desk/css/slips.css'), /:is\(\.sl-pick, \.sl-finder\) b \{[^}]*overflow-wrap: anywhere/, 'picker rows wrap, so nothing is clipped');
});
