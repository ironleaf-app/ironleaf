// node --test tests/settings-words.test.mjs — every "Settings › …" the app says, in words, notes for developers and the
// docs, names a page Settings has today. Another program's own settings are named with that program in front.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const pages = [...read('src/renderer/src/lib/settingsSearch.ts').split('export const SETTINGS_GROUPS')[1].split('];')[0].matchAll(/label: '([^']+)'/g)].map((m) => m[1]);
// Not Ironleaf's own: what comes just before the word, or the first step of the way there.
const OTHERS = /(System|Windows,?|GitHub’s|Publications ›|In Notion:|In Windows, open|speaker \()\s*$|former host app[^.]{0,90}$/;
const THEIRS = ['Developer › Edit Config'];

function* files(dir) {
  for (const e of readdirSync(path.join(root, dir), { withFileTypes: true })) {
    if (e.isDirectory()) yield* files(`${dir}/${e.name}`);
    else if (/\.(tsx?|md)$/.test(e.name)) yield `${dir}/${e.name}`;
  }
}

test('every way into Settings names a page that is there', () => {
  assert.ok(pages.length > 8, 'the pages were found');
  const wrong = [];
  for (const file of [...files('src'), ...files('docs'), 'README.md']) {
    const text = read(file);
    for (const m of text.matchAll(/Settings ›\s+((?:[^\n]*\n?){2})/g)) {
      const to = m[1].replace(/\s*\n\s*(?:\/\/|\*)?\s*/g, ' ').replace(/^(?:\/\/|\*)\s*/, '').slice(0, 60);
      if (pages.some((p) => to.startsWith(p) && !/^\w/.test(to.slice(p.length)))) continue;
      if (THEIRS.some((t) => to.startsWith(t)) || OTHERS.test(text.slice(Math.max(0, m.index - 160), m.index))) continue;
      wrong.push(`${file}:${text.slice(0, m.index).split('\n').length} Settings › ${to}`);
    }
  }
  assert.deepEqual(wrong, []);
});
