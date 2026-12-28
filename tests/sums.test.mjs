// node --test tests/sums.test.mjs : working numbers in a note (src/shared/sums.ts): what is one and what isn't, the answers,
// working backwards, other notes, and what a hostile or endless line does.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { shared } from './sums-kit.mjs';
import { ROOM } from './room.mjs';

let S;
before(async () => (S = await shared('sums', 'sum-tables', 'number-look', 'number-names', 'expression')));

const PLAN = 'The van is $18,500<!-- van -->, the fit-out $4,200<!-- fit-out 2000..8000 -->, so we need **$22,700**<!-- need = van + fit-out --> by March.';
const bookOf = (notes) => new S.Book(new Map(Object.entries(notes).map(([p, t]) => [p, S.readSheet(t, p)])), (t) => (notes[`${t}.md`] !== undefined ? `${t}.md` : null));
const texts = (notes, path = Object.keys(notes)[0]) => {
  const b = bookOf(notes);
  return b.sheets.get(path).marks.map((_, i) => b.answer({ path, i }));
};
const bare = (t) => t.replace(/<!--.*?-->/g, '');

test('a name, a name with its least and most, and a sum', () => {
  const { marks } = S.readSheet(PLAN);
  assert.deepEqual(marks.map((m) => [m.written, m.name, m.min, m.max, m.sum]), [['$18,500', 'van', undefined, undefined, undefined], ['$4,200', 'fit-out', 2000, 8000, undefined], ['$22,700', 'need', undefined, undefined, 'van + fit-out']]);
  assert.equal(PLAN.slice(marks[2].from, marks[2].to), '$22,700');
  assert.equal(bare(PLAN), 'The van is $18,500, the fit-out $4,200, so we need **$22,700** by March.');
});

test('the comment goes out as it came in', () => {
  for (const s of ['van', 'fit-out 2000..8000', '= van + fit-out', 'need = van * 2', '= [[Van plan]].van * 12', 'heat -5..40', '= sum above'])
    assert.equal(S.writeNote(S.readNote(s)), `<!-- ${s} -->`);
});

test('other comments are left to what they are', () => {
  for (const t of ['12<!-- columns -->', '12<!-- column -->', '12<!-- end columns -->', '12 <!-- table: widths 1 2 -->', '12<!--nv:voice:spk1-->', '12<!-- TODO: ask Sam -->', '12<!-- is this right? -->', 'words<!-- van -->', '12 <!-- van -->', '10:30<!-- start -->', '2026-12-10<!-- due -->', 'A4<!-- size -->', '5-10<!-- range -->', '12<!-- of -->', '12<!-- a\nb -->', '`12<!-- code -->`', '```\n12<!-- code -->\n```', '---\na: 12<!-- van -->\n---\n'])
    assert.equal(S.readSheet(t).marks.length, 0, t);
  for (const t of ['12<!-- van -->', '**12**<!-- van -->', '(12<!-- van -->)', '- [ ] Pay 12<!-- van -->', '# 12%<!-- van -->', '| 12<!-- van --> |', 'Rent:12<!-- rent -->', '−12<!-- drop -->', 'NZ$4.5k<!-- kōwhai trees -->', '<span style="color:#b3261e">$12</span><!-- van -->', '🙂12<!-- van -->', '12<!-- van -->\r\n'])
    assert.equal(S.readSheet(t).marks.length, 1, t);
});

test('an answer is dressed like the number it stands in for', () => {
  const say = (t) => texts({ 'a.md': t }).at(-1).text;
  assert.equal(say(PLAN.replace('18,500', '20,000')), '$24,200');
  assert.equal(say('$10<!-- a --> $5<!-- = a / 3 -->'), '$3.33');
  assert.equal(say('$10<!-- a --> $5.00<!-- = a / 2 -->'), '$5.00');
  assert.equal(say('$1,000<!-- a --> $462<!-- = a / 3 -->'), '$333');
  assert.equal(say('$1,000<!-- a --> $462.10<!-- = a / 3 -->'), '$333.33');
  assert.equal(say('$18.5k<!-- a --> $1k<!-- = a * 2 -->'), '$37k');
  assert.equal(say('3<!-- a --> of 4<!-- b -->, 10%<!-- = a / b -->'), '75%');
  assert.equal(say('12<!-- a --> kg, so 1<!-- = a * 2 --> kg'), '24');
  assert.equal(say('500<!-- a --> g and 2<!-- b --> kg make 1<!-- = a + b --> kg'), '2.5');
  assert.equal(say('$5<!-- a --> $1<!-- = a - 20 -->'), '-$15');
  assert.equal(say('$1234<!-- a --> $1000<!-- = a * 2 -->'), '$2468');
});

test('trouble is said and the last answer stays', () => {
  const [a] = texts({ 'a.md': '$22,700<!-- = van + boat -->' });
  assert.deepEqual([a.text, a.trouble], ['$22,700', 'Nothing in this note is called “van”.']);
  const loop = texts({ 'a.md': '1<!-- a = b + 1 --> 2<!-- b = a + 1 -->' });
  assert.match(loop[0].trouble, /goes round in a circle: a, then b, then a/);
  assert.equal(loop[0].text, '1');
  assert.match(texts({ 'a.md': '1<!-- a --> 2<!-- a --> 3<!-- = a -->' })[2].trouble, /2 numbers here are called “a”/);
  assert.match(texts({ 'a.md': '1<!-- = [[Gone]].a -->' })[0].trouble, /no note called “Gone”/);
  assert.match(texts({ 'a.md': '1<!-- = 3 + -->' })[0].trouble, /isn’t finished/);
});

test('numbers in other notes, and everything that stands on one', () => {
  const notes = { 'Van plan.md': PLAN, 'Budget.md': 'A year: $1<!-- year = [[Van plan]].van * 12 -->, half $2<!-- = year / 2 -->' };
  const b = bookOf(notes);
  assert.equal(b.answer({ path: 'Budget.md', i: 1 }).text, '$111,000');
  assert.deepEqual(b.reached([{ path: 'Van plan.md', i: 0 }]).map((r) => `${r.path}:${r.i}`), ['Van plan.md:2', 'Budget.md:0', 'Budget.md:1']);
  assert.deepEqual(b.roots({ path: 'Budget.md', i: 1 }), [{ path: 'Van plan.md', i: 0 }]);
  b.suppose([[{ path: 'Van plan.md', i: 0 }, 20000]]);
  assert.equal(b.answer({ path: 'Van plan.md', i: 0 }).text, '$20,000');
  assert.equal(b.answer({ path: 'Budget.md', i: 0 }).text, '$240,000');
});

test('worked backwards: what one number would have to be', () => {
  const b = bookOf({ 'a.md': PLAN });
  const at = (i) => ({ path: 'a.md', i });
  assert.deepEqual(b.give(at(2), 20000, at(0)), { value: 15800, text: '$15,800' });
  assert.deepEqual(b.give(at(2), 20000, at(1)), { no: 'Even at $2,000 it comes to $20,500.' });
  assert.equal(b.answer(at(2)).text, '$22,700');
  const c = bookOf({ 'a.md': '4<!-- side --> 16<!-- = side^2 --> 10%<!-- rate --> $5,000<!-- lent --> $5,500<!-- owed = lent * (1 + rate) ^ 2 --> 1<!-- lone -->' });
  assert.deepEqual(c.give(at(1), 81, at(0)), { value: 9, text: '9' });
  assert.equal(c.give(at(4), 6050, at(2)).text, '10%');
  assert.equal(c.give(at(4), 7200, at(2)).text, '20%');
  assert.match(c.give(at(4), 6050, at(5)).no, /no difference/);
  assert.match(c.give(at(1), -4, at(0)).no, /No number here/);
});

test('the numbers above a cell, another sum of them not counted twice', () => {
  const t = '| Job | Cost |\n| --- | ---: |\n| Wiring | $4,200<!-- wiring --> |\n| Tiles | $1,850 |\n| So far | $6,050<!-- = sum above --> |\n| Paint | $300 |\n| All | $1<!-- = sum above --> |\n| Each | $1<!-- = average above --> |';
  const a = texts({ 'a.md': t });
  assert.deepEqual(a.map((x) => x.text), ['$4,200', '$6,050', '$6,350', '$2,117']);
  assert.deepEqual(S.readSheet(t).marks[1].above[0], { mark: 0 });
});

test('a table’s own totals row follows a number in it', () => {
  const t = 'Before\n\n<!-- table: total 2 -->\n| Job | Cost |\n| --- | --- |\n| Wiring | $4,200<!-- wiring --> |\n| Tiles | $1,850 |\n| **Total** | **$6,050** |\n\nAfter $1<!-- = wiring -->';
  const s = S.readSheet(t);
  const c = S.changesFor(t, s, new Map([[0, { text: '$5,000' }], [1, { text: '$5,000' }]]));
  assert.equal(c.text, t.replace('$4,200', '$5,000').replace('$6,050', '$6,850').replace('$1<', '$5,000<'));
});

test('typing in a note brings only the answers that stand on it up to date', () => {
  const other = `${PLAN}\nAn old one: $9<!-- = 2 + 2 -->`;
  const next = other.replace('$18,500', '$20,000');
  const edits = S.followUp(S.readSheet(other, 'a.md'), next);
  assert.equal(S.withEdits(next, edits), next.replace('$22,700', '$24,200'));
  assert.deepEqual(S.followUp(S.readSheet(other, 'a.md'), `${other} more`), []);
  // A number half typed away: the answer waits as it was.
  const gone = other.replace('$18,500', '$');
  assert.deepEqual(S.followUp(S.readSheet(other, 'a.md'), gone), []);
});

test('names guessed from the words round a number', () => {
  const guess = (line, num, before = '') => S.guessName(before + line, before.length + line.indexOf(num), before.length + line.indexOf(num) + num.length);
  assert.equal(guess('The van is $18,500, the fit-out $4,200', '$18,500'), 'van');
  assert.equal(guess('The van is $18,500, the fit-out $4,200', '$4,200'), 'fit-out');
  assert.equal(guess('Rent: 450', '450'), 'rent');
  assert.equal(guess('- **Rent:** 450', '450'), 'rent');
  assert.equal(guess('We expect 40 people', '40'), 'people');
  assert.equal(guess('12 kg of flour', '12'), 'flour');
  assert.equal(guess('We paid Sam for the second fridge $900', '$900'), 'second fridge');
  assert.equal(guess('| Tiles | $1,850 |', '$1,850', '| Job | Cost |\n| --- | --- |\n'), 'tiles');
  assert.equal(guess('| Tiles | $1,850 | 3 |', '3', '| Job | Cost | Days |\n| --- | --- | --- |\n'), 'tiles days');
  assert.equal(guess('| Chalk menu boards | $310 |', '$310', '| Item | Unit price |\n| --- | --- |\n'), 'chalk menu boards unit price');
  assert.equal(guess('Kōwhai: 12', '12'), 'kōwhai');
  assert.equal(guess('18', '18'), 'number');
  assert.equal(guess('The van is $5', '$5', 'x 1<!-- van --> y\n'), 'van 2');
  for (const w of ['2nd fridge', '', 'a: b', 'x'.repeat(60), 'sum above', '12', 'van  ', 'a-']) assert.equal(S.isName(w), w === 'van  ', w);
});

test('a name changed is changed in the sums that use it', () => {
  assert.equal(S.renameIn('van + van hire * 2 + [[Plan]].van', 'van', 'truck'), 'truck + truck hire * 2 + [[Plan]].van');
  assert.equal(S.renameIn('[[Plan]].van + van', 'van', 'big van', (t) => t === 'Plan'), '[[Plan]].big van + van');
});

test('copies and searches get the number alone', () => {
  assert.equal(S.withoutNotes(PLAN), 'The van is $18,500, the fit-out $4,200, so we need **$22,700** by March.');
  assert.equal(S.withoutNotes('words<!-- mine --> 12<!-- van -->'), 'words<!-- mine --> 12');
});

test('steps follow the size of the number', () => {
  const step = (t, r) => S.stepFor(S.readNumber(t).a.v, S.readNumber(t).dress, r);
  assert.equal(step('$18,500'), 100);
  assert.equal(step('$4,200'), 10);
  assert.equal(step('42'), 1);
  assert.equal(step('4.5'), 0.1);
  assert.ok(Math.abs(step('15%') - 0.01) < 1e-12);
  assert.equal(step('$18.5k'), 100);
});

test('200 numbers, 3,000 notes and an endless line take no time', () => {
  const lines = Array.from({ length: 100 }, (_, i) => `Item ${i} is $${i + 100}<!-- item ${i} --> and twice is $1<!-- t${i} = item ${i} * 2 ${i ? `+ t${i - 1}` : ''} -->`).join('\n');
  const frames = [];
  const b = new S.Book(new Map([['a.md', S.readSheet(lines, 'a.md')]]));
  for (let n = 0; n < 60; n++) {
    const t = performance.now();
    b.suppose([[{ path: 'a.md', i: 0 }, n]]);
    for (const r of b.reached([{ path: 'a.md', i: 0 }])) assert.equal(b.answer(r).trouble, undefined);
    frames.push(performance.now() - t);
  }
  // The middle one: another job on the machine can hold up a few.
  const frame = frames.sort((x, y) => x - y)[30];
  assert.ok(frame < 8 * ROOM, `a frame took ${frame.toFixed(1)} ms`);
  for (const bad of ['<!--'.repeat(12000), '1<!-- '.repeat(8000), '9'.repeat(48000) + '<!-- a -->', '1<!-- a -->'.repeat(4400), `${'a '.repeat(24000)}1<!-- a -->`, `1${'*'.repeat(48000)}<!-- a -->`, `<!--${'='.repeat(48000)}-->`, `| ${'1<!-- = sum above --> |'.repeat(2000)}`, `1<!-- ${'a '.repeat(140)}-->`, `${'<!-- '.repeat(9600)}-->`, `${'$'.repeat(48000)}1<!-- a -->`, `${'1,'.repeat(24000)}<!-- a -->`]) {
    // Its own time: the machine may be busy with other things.
    const t = process.cpuUsage();
    S.readSheet(bad);
    S.guessName(bad, 0, 1);
    S.withoutNotes(bad);
    const spent = process.cpuUsage(t);
    const took = (spent.user + spent.system) / 1000;
    assert.ok(took < 700 * ROOM, `${bad.slice(0, 20)} took ${took.toFixed(0)} ms`);
  }
});
