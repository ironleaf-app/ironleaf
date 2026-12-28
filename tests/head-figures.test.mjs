// node --test tests/head-figures.test.mjs — the heading face draws its fixed-width nought thin, so a big "10" set that way
// looks broken. No rule asks it for one: figures in it are lining ones, and a column of them is set in the fact face.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const DIR = new URL('../src/renderer/src/desk/css/', import.meta.url);

test('no rule sets the heading face in fixed-width figures', () => {
  const wrong = readdirSync(DIR).filter((f) => f.endsWith('.css')).flatMap((f) =>
    [...readFileSync(new URL(f, DIR), 'utf8').matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , body]) => /var\(--head\)/.test(body) && /tabular-nums/.test(body)).map(([, name]) => `${f}: ${name.trim().slice(0, 80)}`));
  assert.deepEqual(wrong, []);
});
