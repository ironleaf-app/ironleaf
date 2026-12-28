// node --test tests/looks.test.mjs — the looks (src/shared/looks.ts): every one that comes with Ironleaf, and whatever a
// person makes of them, can be read by day and by night; a look keeps only what a look can be made of.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const root = path.join(import.meta.dirname, '..');
const L = await load('src/shared/looks.ts');
const P = await load('src/shared/prefs.ts');
const css = readFileSync(path.join(root, 'src/renderer/src/desk/css/tokens.css'), 'utf8');
const start = { look: L.HOUSE, lookChanges: {}, looks: [] };

/** Each kind of word, what it is written on, and how far it has to stand off it. */
const READ = [
  ['--ink', ['--sheet', '--sheet-2', '--sheet-3', '--wash', '--wash-2', '--red-wash'], 7],
  ['--ink', ['--pick'], 4.5],
  ['--ink-2', ['--sheet', '--sheet-2', '--sheet-3'], 4.5],
  ['--ink-3', ['--sheet', '--sheet-2', '--sheet-3', '--wash', '--wash-2'], 4.5],
  ['--ink-4', ['--sheet'], 3],
  ['--leaf', ['--sheet', '--sheet-2', '--sheet-3', '--wash', '--wash-2'], 4.5],
  ['--on-leaf', ['--leaf', '--leaf-2'], 4.5],
  ['--red', ['--sheet', '--sheet-2', '--red-wash'], 4.5],
  ['--sheet', ['--red'], 4.5],
  ['--amber', ['--sheet', '--sheet-2'], 4.5],
  ['--pencil', ['--sheet', '--pencil-wash'], 4.5],
  ['--ink', ['--hi', '--hi-green', '--hi-blue', '--hi-pink', '--hi-purple', '--hi-orange'], 5],
  ['--desk-ink', ['--desk'], 6.5],
  ['--desk-ink', ['--desk-hover'], 4.5],
  ['--desk-ink-2', ['--desk', '--desk-hover'], 4.5],
  ['--desk-ink-3', ['--desk'], 4.5],
  ['--desk-leaf', ['--desk', '--desk-wash'], 4.5],
  ['--desk-red', ['--desk'], 4.5],
];
function faint(tokens, name) {
  const out = [];
  for (const [ink, grounds, least] of READ) for (const g of grounds) {
    const got = L.contrast(tokens[ink], tokens[g]);
    if (got < least) out.push(`${name}: ${ink} ${tokens[ink]} on ${g} ${tokens[g]} is ${got.toFixed(2)}, needs ${least}`);
  }
  return out;
}

test('every look can be read, by day and by night', () => {
  const problems = L.LOOKS.flatMap((l) => [false, true].flatMap((dark) => faint(L.lookColours(l.parts, dark), `${l.name} ${dark ? 'night' : 'day'}`)));
  assert.deepEqual(problems, []);
});

test('any four colours a person picks can be read too', () => {
  // The same colours every run: a spread over the whole cube, the worst of them half way between light and dark.
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const hex = () => `#${[0, 0, 0].map(() => Math.floor(next() * 256).toString(16).padStart(2, '0')).join('')}`;
  const problems = [];
  for (let i = 0; i < 400; i++) {
    const parts = { ...L.LOOKS[0].parts, paper: hex(), desk: hex(), ink: hex(), accent: hex(), night: i % 3 ? {} : { paper: hex(), desk: hex(), ink: hex(), accent: hex() } };
    for (const dark of [false, true]) problems.push(...faint(L.lookColours(parts, dark), JSON.stringify([parts.paper, parts.desk, parts.ink, parts.accent, dark])));
  }
  assert.deepEqual(problems.slice(0, 12), [], `${problems.length} of them can't be read`);
});

test('a sheet always shows where it ends, and late never looks like something to press', () => {
  for (const l of L.LOOKS) for (const dark of [false, true]) {
    const t = L.lookColours(l.parts, dark);
    const [sheet, desk] = [L.toLch(t['--sheet']), L.toLch(t['--desk'])];
    assert.ok(sheet[0] - desk[0] >= 0.035, `${l.name}: the sheet stands off the desk`);
    const [leaf, red] = [L.toLch(t['--leaf']), L.toLch(t['--red'])];
    const turn = Math.abs(((leaf[2] - red[2] + 540) % 360) - 180);
    assert.ok(turn > 18 || Math.abs(leaf[0] - red[0]) > 0.12 || leaf[1] < 0.05, `${l.name}: ${t['--leaf']} and ${t['--red']}`);
  }
});

test('every colour the stylesheet has, a look gives, and by the same names', () => {
  const named = new Set([...css.matchAll(/^ {2}(--[\w-]+):/gm)].map((m) => m[1]));
  const given = Object.keys({ ...L.lookColours(L.LOOKS[1].parts, false), ...L.lookShape(L.LOOKS[1].parts) });
  assert.deepEqual(given.filter((n) => !named.has(n)), [], 'names the stylesheet does not have');
  const colours = [...css.slice(css.indexOf(':root {'), css.indexOf(":root[data-theme='dark']")).matchAll(/^ {2}(--[\w-]+): (#[0-9a-f]{6}|rgb)/gm)].map((m) => m[1]);
  // A file from another program is black on white whatever the look, so its colours are nobody's to change.
  assert.deepEqual(colours.filter((n) => !given.includes(n) && !n.startsWith('--file-')), [], 'colours a look forgets');
});

test('the house look is left as it was drawn, until its colours are changed', () => {
  assert.equal(L.lookTokens(start, false), null);
  const shape = L.lookTokens({ ...start, lookChanges: { corners: 'round' } }, false);
  assert.equal(shape['--r'], '11px');
  assert.ok(!('--sheet' in shape), 'its colours stay the ones drawn by hand');
  assert.match(L.lookTokens({ ...start, lookChanges: { accent: '#743a83' } }, false)['--leaf'], /^#[0-9a-f]{6}$/);
});

test('a colour changed by day changes the night with it', () => {
  const night = (changes) => L.toLch(L.lookTokens({ ...start, look: 'harbour', lookChanges: changes }, true)['--leaf']);
  assert.ok(Math.abs(night({ accent: '#743a83' })[2] - L.toLch('#743a83')[2]) < 8, 'the same plum after dark');
  assert.ok(night({ accent: '#743a83' })[0] > 0.7, 'and light enough to read');
  assert.ok(Math.abs(night({ accent: '#743a83', night: { accent: '#ffd84d' } })[2] - L.toLch('#ffd84d')[2]) < 8, 'its own night wins');
});

test('what is changed back is forgotten', () => {
  const p = { ...start, look: 'dusk', lookChanges: { corners: 'square', accent: '#0b5d66' } };
  assert.deepEqual(L.withChange(p, { corners: 'round' }), { accent: '#0b5d66' });
  assert.deepEqual(L.withChange(p, { corners: 'soft' }), { corners: 'soft', accent: '#0b5d66' });
});

test('a look is only ever what a look can be made of', () => {
  const bad = { kind: 'ironleaf-look', name: 'Nice\u0000 <b>one</b>', parts: { paper: '#FFF0F0', accent: '#123456', desk: 'url(http://a.example/x)', ink: 'red;}body{display:none', letters: "x', serif;", corners: 'round', cover: 'javascript:1', night: { paper: '#101010', ink: 'expression(1)' } } };
  const read = L.readLookFile(JSON.stringify(bad));
  assert.equal(read.name, 'Nice b one /b');
  assert.deepEqual([read.parts.paper, read.parts.desk, read.parts.ink, read.parts.letters, read.parts.corners, read.parts.cover], ['#fff0f0', L.LOOKS[0].parts.desk, L.LOOKS[0].parts.ink, 'ironleaf', 'round', 'linen']);
  assert.deepEqual(read.parts.night, { paper: '#101010' });
  for (const no of ['', '{}', '[]', 'null', '{"kind":"ironleaf-look"}', '{"parts":{"paper":"#ffffff","accent":"#000000"}}', 'x'.repeat(30_000)]) assert.equal(L.readLookFile(no), null);
  const all = Object.values({ ...L.lookColours(read.parts, false), ...L.lookShape(read.parts) }).join(' ');
  assert.doesNotMatch(all, /a\.example|expression|javascript|display/);
});

test('a look given to someone comes out as it went in', () => {
  for (const l of L.LOOKS) assert.deepEqual(L.readLookFile(L.lookFile(l)), { name: l.name, parts: l.parts });
});

test('the preferences keep a look, its changes and the ones a person made', () => {
  const own = { id: 'own-abcd12', name: 'Shop', from: 'harbour', parts: { ...L.LOOKS[3].parts, accent: '#7c2742' } };
  let p = P.loadPrefs({ look: 'own-abcd12', looks: [own, own, { id: 'own-x', name: 'Bad id' }, { id: 'own-zzzz', name: '' }, 7], lookChanges: { corners: 'soft', wild: 1 } });
  assert.deepEqual([p.look, p.looks.length, p.looks[0].say, p.lookChanges], ['own-abcd12', 1, 'Made from Harbour.', { corners: 'soft' }]);
  p = P.mergePrefs(p, { look: 'dusk' });
  assert.deepEqual([p.look, p.lookChanges], ['dusk', {}], 'another look starts clean');
  p = P.mergePrefs(P.mergePrefs(p, { look: 'own-abcd12' }), { looks: [] });
  assert.equal(p.look, L.HOUSE, 'one that is taken away is not worn');
  assert.equal(P.mergePrefs(p, { look: 'nothing-like-it' }).look, L.HOUSE);
});

test('a look chosen before is worn again', () => {
  for (const [was, now] of [['forest', 'bushland'], ['paper', 'broadsheet'], ['studio', 'manuscript'], ['lagoon', 'harbour'], ['harbour', 'harbour'], ['dusk', 'dusk'], ['library', 'library'], ['ironleaf', 'ironleaf']]) assert.equal(P.loadPrefs({ look: was }).look, now);
});
