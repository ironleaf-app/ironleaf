// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/window-first-words.test.mjs — a new page is named and written on without stopping: its file takes its
// name while the first words go in, and every letter of them is kept, however fast they are typed.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

let w;
before(async () => {
  w = await openWindow({
    clock: '09:15',
    notes: (dir) => {
      const put = (rel, text) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
      put('Bakery move/.section.json', '{"version":1,"notebook":true}\n');
      put('Bakery move/Planning/.section.json', '{"version":1,"color":"blue"}\n');
      put('Bakery move/Planning/First.md', '# First\n\nWords.\n');
    },
  });
}, { timeout: 90000 });
after(() => w?.close());

const find = (name, dir = w.h.vaultDir) => readdirSync(dir, { withFileTypes: true, recursive: true }).find((e) => e.name === `${name}.md`);
for (const [what, asked] of [['a free page', 'New free page'], ['a page of a notebook', 'New page'], ['a note', 'New note']])
  test(`${what}: named, then written on without a stop`, { timeout: 90000 }, async () => {
    for (const [n, gap] of [0, 45, 0, 90].entries()) {
      // Not a name the line would find in place of what is asked for.
      const name = `${{ 'New free page': 'Shelf', 'New page': 'Window', 'New note': 'Counter' }[asked]} ${n + 1}`;
      await w.go('First', 500);
      await w.go(asked, 700);
      await w.until(`document.activeElement?.matches('.n-title')`, 'its name first');
      await w.type(name);
      await w.key('Enter');
      await w.type('Bread at eye height.', gap);
      let text = '';
      for (let i = 0; i < 80 && !/Bread at eye height\./.test(text); i++) {
        await wait(75);
        const at = find(name);
        const file = at && path.join(at.parentPath, at.name);
        text = file && existsSync(file) ? readFileSync(file, 'utf8') : '';
      }
      assert.match(text, /Bread at eye height\./, `${name}, a letter every ${gap} ms`);
    }
    assert.deepEqual(await w.errors(), []);
  });
