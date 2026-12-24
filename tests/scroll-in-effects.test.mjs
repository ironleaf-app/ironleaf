// Scrolling answers with a promise in the Chromium the app runs on, while its types still say nothing. React calls
// whatever an effect returns, so an effect written as one scrolling expression brings the page down when it runs again.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'renderer', 'src');
const files = readdirSync(root, { recursive: true }).filter((f) => /\.tsx?$/.test(f));

test('no effect hands a scroll back to React', () => {
  const found = [];
  for (const f of files) {
    const text = readFileSync(path.join(root, f), 'utf8');
    for (const m of text.matchAll(/use(?:Layout)?Effect\(\(\) => (?!\{|void\b)[^\n]*?\.scroll(?:IntoView|To|By)?\(/g)) found.push(`${f}:${text.slice(0, m.index).split('\n').length}`);
  }
  assert.deepEqual(found, [], 'put “void” in front of the scroll');
});
