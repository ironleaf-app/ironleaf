// What lies on the bare desk (the band along the top, the contents) is read against the desk, which is dark in some looks
// while the paper is pale. So every colour it is written in has to be one the desk sets for itself.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('../src/renderer/src/desk/css/frame.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const own = /:is\(\.d-band, \.d-contents[^{]*\{([^}]*)\}/.exec(css)[1];
const set = new Set([...own.matchAll(/(--[\w-]+):/g)].map((m) => m[1]));

test('the desk has a colour of its own for every ink and wash', () => {
  for (const t of ['--ink', '--ink-2', '--ink-3', '--ink-4', '--rule', '--leaf', '--red', '--pencil', '--pencil-wash', '--wash']) assert.ok(set.has(t), t);
});

test('nothing in the band or the contents is written in a colour of the page', () => {
  let seen = 0;
  for (const [, who, what] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/\.d-(?:band|new|vault|round|news|toc|leader|contents)\b/.test(who) || /over\b/.test(who)) continue;
    for (const [, token] of what.matchAll(/(?<![\w-])color:\s*var\((--[\w-]+)\)/g)) {
      seen++;
      assert.ok(set.has(token) || token.startsWith('--desk-') || token === '--on-leaf', `${who.trim()} uses ${token}`);
    }
  }
  assert.ok(seen > 10, 'the rules were read');
});
