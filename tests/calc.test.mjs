// node --test tests/calc.test.mjs — calculations in notes (3.1, 9 Dec 2026; src/shared/calc.ts): a ```calc block's
// lines worked out in order — precedence, right-associative powers, percentages, variables, the running answers as
// sum/total, money carried through — and anything that isn't a calculation reading as null, never throwing. Drawn in
// Live Preview with each answer beside its line (editor/widgets.ts CalcBlockWidget, lib/calcBlock.ts).
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-calc-'));
let C;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * as C from ${JSON.stringify(path.join(root, 'src/shared/calc.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'c.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ C } = await import(pathToFileURL(path.join(work, 'c.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));
const read = (p) => readFileSync(path.join(root, p), 'utf8');

const val = (line, scope) => C.evaluateCalcLine(line, scope ?? C.createCalcScope())?.value ?? null;
const text = (line, scope) => C.evaluateCalcLine(line, scope ?? C.createCalcScope())?.text ?? null;
const block = (source) => C.runCalcBlock(source).map((r) => (r.result ? r.result.value : null));
const words = (source) => C.runCalcBlock(source).map((r) => (r.result ? r.result.text : null));

test('precedence and brackets: × ÷ before + −, brackets first, unary minus outside a power', () => {
  assert.equal(val('2 + 3 * 4'), 14);
  assert.equal(val('(2 + 3) * 4'), 20);
  assert.equal(val('10 - 2 * 3'), 4);
  assert.equal(val('100 / 10 / 2'), 5);
  assert.equal(val('2 * 3 + 4 * 5'), 26);
  assert.equal(val('-2^2'), -4);
  assert.equal(val('-(2 + 3)'), -5);
});

test('^ reads to the right: 2^3^2 is 2^(3^2)', () => {
  assert.equal(val('2^3^2'), 512);
  assert.equal(val('(2^3)^2'), 64);
  assert.equal(val('2^3 * 2'), 16);
  assert.equal(val('2^-3'), 0.125);
});

test('percentages: a share of, added, taken off, or alone', () => {
  assert.equal(val('15% of 200'), 30);
  assert.equal(val('200 + 10%'), 220);
  assert.equal(val('200 - 10%'), 180);
  assert.equal(val('200 * 10%'), 20);
  assert.equal(val('10%'), 0.1);
  assert.equal(val('50% of 50'), 25);
});

test('thousands separators and decimals, without binary noise', () => {
  assert.equal(val('1,000 + 2,500'), 3500);
  assert.equal(text('1,000 + 2,500'), '3,500');
  assert.equal(val('1,234,567.5 + 1'), 1234568.5);
  assert.equal(text('1,234,567.5 + 1'), '1,234,568.5');
  assert.equal(val('0.1 + 0.2'), 0.3);
  assert.equal(val('1 / 3'), 0.333333333);
  assert.equal(val('10 % 3'), 1, 'a remainder between two numbers');
});

test('variables carry down the block: rent = 1450, then rent * 12', () => {
  const rows = C.runCalcBlock('rent = 1450\nrent * 12\nrent + 50');
  assert.deepEqual(rows.map((r) => r.line), ['rent = 1450', 'rent * 12', 'rent + 50']);
  assert.deepEqual(rows.map((r) => (r.result ? r.result.value : null)), [1450, 17400, 1500]);
  assert.deepEqual(rows.map((r) => (r.result ? r.result.text : null)), ['1,450', '17,400', '1,500']);
});

test('sum and total add the numeric lines above them in the same block', () => {
  assert.deepEqual(block('10\n20\nsum'), [10, 20, 30]);
  assert.deepEqual(block('5\ntotal'), [5, 5]);
  assert.deepEqual(block('2 + 3\nsum * 2'), [5, 10]);
});

test('money is carried through: $ € £ USD AUD', () => {
  assert.equal(text('$1,200 + 300'), '$1,500');
  assert.equal(val('$1,200 + 300'), 1500);
  assert.equal(text('€50 * 3'), '€150');
  assert.equal(text('200 USD + 100'), '300 USD');
  assert.equal(text('AUD 100 + 50'), '150 AUD');
  assert.equal(val('$100 + €50'), null, 'two kinds of money never mix');
});

test('fences are left out, notes to self keep a null answer', () => {
  const rows = C.runCalcBlock('```calc\n2 + 2\n# a note\n\n// aside\n```');
  assert.deepEqual(rows.map((r) => r.line), ['2 + 2', '# a note', '', '// aside']);
  assert.deepEqual(rows.map((r) => (r.result ? r.result.value : null)), [4, null, null, null]);
  assert.deepEqual(words('2 + 2'), ['4']);
});

test('what is not a calculation reads as null, never throws', () => {
  assert.equal(val('hello'), null);
  assert.equal(val('2 +'), null, 'left unfinished');
  assert.equal(val('(3'), null, 'unclosed');
  assert.equal(val(''), null);
  assert.equal(val('# a note'), null);
  assert.equal(val('// a note'), null);
  assert.equal(val('rent + 1'), null, 'a name with nothing put in it');
  assert.equal(val('sum = 5'), null, 'sum already means something');
  assert.equal(val('2 + 2 = 4'), null, 'an equation is not a line to work out');
  assert.equal(val('1,2,3'), null, 'commas in the wrong places');
  assert.equal(val('3 + * 4'), null);
});

test('a very long line reads as null, never hangs', () => {
  assert.equal(val('9'.repeat(2000)), null);
  assert.equal(val('1+'.repeat(2000)), null);
  assert.equal(val(`1 + ${'1 + '.repeat(500)}1`), null);
});

test('dividing by zero reads as null', () => {
  assert.equal(val('1 / 0'), null);
  assert.equal(val('10 % 0'), null);
  assert.equal(val('0 / 0'), null);
});

test('wired: Live Preview draws each answer beside its line', () => {
  assert.ok(read('src/renderer/src/editor/live-preview.ts').includes('new CalcBlockWidget(source)'));
  assert.ok(read('src/renderer/src/editor/widgets.ts').includes('class CalcBlockWidget'));
  assert.ok(read('src/renderer/src/lib/calcBlock.ts').includes('runCalcBlock'));
});
