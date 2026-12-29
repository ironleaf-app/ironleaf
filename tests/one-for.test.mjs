// node --test tests/one-for.test.mjs — one page made for one reader, and what its reader's page says once that one changes.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { load } from './desk-load.mjs';

const O = await load('src/shared/readers/one-for.ts');
const C = await load('src/shared/readers/changed.ts');
const DAY = '2026-12-29';
const known = ['Mia Tran', 'Tom Reid'];
const PAGE = `---
type: note
---
# Kitchen for the café

Agreed with [[People/Mia Tran|Mia]] on 2 December.[^1]

## Price

- $4,850 with the floor in it, half on the first day
- Our cost is $3,100, so the margin is thin

| Part | Days |
| --- | --- |
| Floor | 4 |

## The job

1. Cap the old 32 amp feed before the rip-out
2. The slab falls 14 mm to the door
3. The café is shut from 18 January to 29 January
- [ ] Mia to empty the cupboards 📅 2027-01-17
- We have not got the council's yes for the flue

## Colours

- Tiles in grey from Kiama

[^1]: On the terrace

## Back of the page

Mia is worried about the lease
`;
const items = O.itemsOf(PAGE, DAY);
const n = (re) => items.find((i) => re.test(i.words)).n;

test('a page in lines: links as names, a job with its day, a table whole, and never the back of it', () => {
  assert.equal(items[1].words, 'Agreed with Mia on 2 December.');
  assert.match(items.find((i) => i.is === 'whole').words, /^\| Part[\s\S]*Floor \| 4 \|$/);
  assert.match(items.find((i) => /cupboards/.test(i.words)).words, /^Mia to empty the cupboards, by \w+ 17 January 2027$/);
  assert.ok(!items.some((i) => /lease|terrace|type:/.test(i.words)));
});

test('what is the writer’s own side’s is not even asked about', () => {
  const ask = O.wordAsk(items, { name: 'Mia Tran', is: 'who owns the café', likes: ['The total first'] }, 'Kitchen');
  assert.doesNotMatch(ask, /3,100|margin|lease/);
  assert.match(ask, /It is for Mia Tran, who owns the café\.[\s\S]*The total first/);
  assert.equal(O.readChosen(`${n(/margin/)}| yes: It costs us $3,100`, items), null);
});

test('its words are held to the line: a figure of its own, a no turned round or somebody’s job lost, and the line stands', () => {
  const say = (re, words, who = 'Tom Reid') => O.readChosen(`${n(re)}| yes: ${words}`, items, who, known)[0].words;
  assert.equal(say(/shut from/, 'the café will be shut from 18 January to 29 January'), 'The café will be shut from 18 January to 29 January');
  assert.equal(say(/shut from/, 'The café is shut from 18 January to 29 January, so that is when you can work.'), 'The café is shut from 18 January to 29 January.');
  assert.equal(say(/shut from/, 'The café is shut from 18 January to 30 January'), undefined);
  assert.equal(say(/shut from/, 'The café is shut in January'), undefined, 'a day it lost');
  assert.equal(say(/council/, 'The council has said yes to the flue'), undefined);
  assert.equal(say(/cupboards/, 'Please empty the cupboards by Sunday 17 January 2027'), undefined, 'not Tom’s job');
  assert.equal(say(/cupboards/, 'Please empty the cupboards by Sunday 17 January 2027', 'Mia Tran'), 'Please empty the cupboards by Sunday 17 January 2027');
  assert.equal(O.readChosen(`${n(/slab/)}| no, for the tiler\nNothing else.`, items), null);
});

const pick = (...res) => res.map(([re, words]) => ({ n: n(re), ...(words && { words }) }));
const made = O.makeFor(PAGE, 'Kitchen for the café', '[[Kitchen for the café]]', 'Tom Reid', pick([/32 amp/, 'Please cap the old 32 amp feed before the rip-out'], [/shut from/], [/Part/]), DAY);
test('the page for them: headings with something under them, numbers from one, and where it came from', () => {
  assert.equal(made.name, 'Kitchen for the café, for Tom Reid');
  assert.equal(made.text, '---\nfrom_page: "[[Kitchen for the café]]"\nfor: Tom Reid\n---\n\n# Kitchen for the café, for Tom Reid\n\n## Price\n\n| Part | Days |\n| --- | --- |\n| Floor | 4 |\n\n## The job\n\n1. Please cap the old 32 amp feed before the rip-out\n2. The café is shut from 18 January to 29 January\n');
});

const sister = { path: 'x.md', from: 'k.md', page: C.linesAsWas(PAGE, DAY), left: [], lines: made.lines.map((l) => ({ of: C.markOf(l.of), mine: l.mine })) };
const see = (page, text = made.text, s = sister) => C.changesOf(s, page, text, DAY);
test('nothing changed, or only a line that isn’t theirs: nothing is said', () => {
  assert.deepEqual(see(PAGE), []);
  assert.deepEqual(see(PAGE.replace('14 mm', '16 mm').replace('lease', 'rent').replace('$3,100', '$3,300')), []);
});
test('a figure that changed goes into their wording and nothing else moves', () => {
  const now = PAGE.replace('32 amp', '40 amp');
  const [c] = see(now);
  assert.deepEqual([c.is, c.was, c.now, c.mine, c.next], ['changed', 'Cap the old 32 amp feed before the rip-out', 'Cap the old 40 amp feed before the rip-out', 'Please cap the old 32 amp feed before the rip-out', 'Please cap the old 40 amp feed before the rip-out']);
  const text = C.taken(made.text, c, DAY);
  assert.equal(text, made.text.replace('32 amp', '40 amp'));
  assert.deepEqual(see(now, text, C.settled(sister, c, 'taken')), []);
  assert.deepEqual(see(now, made.text, C.settled(sister, c, 'left')), [], 'left as it is, it isn’t said again');
  const later = now.replace('40 amp', '50 amp');
  assert.equal(see(later, text, C.settled(sister, c, 'taken'))[0].next, 'Please cap the old 50 amp feed before the rip-out');
});
test('reworded, gone, new, and a table: each its own, and put where it belongs', () => {
  const now = PAGE.replace('3. The café is shut from 18 January to 29 January\n', '').replace('| Floor | 4 |', '| Floor | 5 |').replace('2. The slab falls 14 mm to the door', '2. The slab falls 14 mm to the door\n3. The new board goes on the north wall by the sink').replace('Cap the old 32 amp feed before the rip-out', 'Cap the old 32 amp feed after the rip-out');
  const got = see(now);
  assert.deepEqual(got.map((c) => c.is), ['changed', 'changed', 'gone', 'new']);
  let text = made.text;
  let s = sister;
  for (let i = 0; i < 4; i++) { const [c] = see(now, text, s); text = C.taken(text, c, DAY); s = C.settled(s, c, 'taken'); }
  assert.equal(text.slice(text.indexOf('## Price')), '## Price\n\n| Part | Days |\n| --- | --- |\n| Floor | 5 |\n\n## The job\n\n1. Cap the old 32 amp feed after the rip-out\n2. The new board goes on the north wall by the sink\n');
  assert.deepEqual(see(now, text, s), []);
});
test('new lines you don’t want aren’t said again, and one of yours changed by hand is left to you', () => {
  const now = PAGE.replace('## Colours', '- The skip comes on the first morning\n\n## Colours');
  const [c] = see(now);
  assert.equal(c.is, 'new');
  assert.deepEqual(see(now, made.text, C.settled(sister, c, 'left')), []);
});
test('a line of theirs you reworded is followed; one you took out is let go', () => {
  const now = PAGE.replace('32 amp', '40 amp');
  const by = made.text.replace('Please cap the old 32 amp feed before', 'Tom, please cap the old 32 amp feed well before');
  assert.equal(see(now, by)[0].next, 'Tom, please cap the old 40 amp feed well before the rip-out');
  const reworded = PAGE.replace('Cap the old 32 amp feed before the rip-out', 'Cap the old 32 amp feed after the rip-out');
  assert.deepEqual([see(reworded, by)[0].mine, see(reworded, by)[0].next], ['Tom, please cap the old 32 amp feed well before the rip-out', null], 'yours says it another way: it is left to you');
  assert.deepEqual(see(now, made.text.replace('1. Please cap the old 32 amp feed before the rip-out\n', '')), []);
  assert.ok(C.asNow(sister, by, DAY).some((l) => l.mine === 'Tom, please cap the old 32 amp feed well before the rip-out'));
});
test('the writer’s own side’s line, new or changed to it, is never offered', () => {
  assert.deepEqual(see(PAGE.replace('## Colours', '- Our margin on the floor is nine per cent\n\n## Colours')), []);
});

const { registerReaders } = await load('src/main/parts/readers.ts');
const { VaultIndex } = await load('src/main/indexer.ts');
const dir = mkdtempSync(path.join(tmpdir(), 'nv-for-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const KITCHEN = 'Notes/Kitchen for the café.md';
function app({ may = () => true, says = () => '' } = {}) {
  const index = new VaultIndex();
  const put = (rel, text) => index.set(rel, text, Date.now(), text.length);
  put(KITCHEN, PAGE);
  put('People/Mia Tran.md', '---\ntype: person\nrole: Owner\n---\n# Mia Tran\n\n## How they like it\n\n- The total first\n\n## Back of the page\n\n- Pays late\n');
  put('People/Tom Reid.md', '---\ntype: person\n---\n# Tom Reid\n');
  put('Private notes/Lease.md', '# Lease\n\nMia owes two months.\n');
  const asked = [];
  const on = {};
  const host = {
    index, dataDir: mkdtempSync(path.join(dir, 'a-')), libraryKey: () => 'k', isTemplate: () => false, me: () => 'Sam Rivers', recovery: {}, log: () => {},
    aiMayRead: (paths) => paths.filter(may), askAi: async (o) => (asked.push(o), says(o)), mayWrite: async () => {},
    freePath: async (folder, name) => `${folder}/${name}.md`, write: async (rel, text) => put(rel, text),
  };
  registerReaders((name, fn) => (on[name] = fn), host);
  return { on, asked, put, index, host };
}
const yes = (o) => [...o.words.matchAll(/^(\d+)\| (.*)$/gm)].map(([, i, l]) => (/32 amp|shut from/.test(l) ? `${i}| yes: ${l}` : `${i}| no, ours`)).join('\n');

test('made beside the page, of the lines chosen; the back of any page and private notes are never sent', async () => {
  const { on, asked, index } = app({ says: yes });
  assert.deepEqual((await on['readers:who'](KITCHEN)).map((w) => [w.name, w.is]), [['Mia Tran', 'the owner'], ['Tom Reid', undefined]]);
  const got = await on['readers:make'](KITCHEN, 'Mia Tran', true);
  assert.deepEqual([got.path, got.put, got.ours], ['Notes/Kitchen for the café, for Mia Tran.md', 2, 1]);
  assert.match(asked[0].words, /The total first/);
  assert.doesNotMatch(asked[0].words, /lease|Pays late|owes|3,100/);
  assert.deepEqual(asked[0].of, [KITCHEN, 'People/Mia Tran.md']);
  assert.match(index.content(got.path), /^---\nfrom_page: "\[\[Notes\/Kitchen for the café\|Kitchen for the café\]\]"\nfor: Mia Tran\n---/);
  assert.equal((await on['readers:who'](KITCHEN))[0].made, got.path, 'and it is known that there is one');
});
test('with no AI every line goes over but your own side’s; a note kept from the AI is not read', async () => {
  const { on, asked, index } = app({ may: (p) => p !== KITCHEN });
  await assert.rejects(() => on['readers:make'](KITCHEN, 'Tom Reid', true), /kept from the AI/);
  const got = await on['readers:make'](KITCHEN, 'the neighbours', false);
  assert.equal(asked.length, 0);
  assert.equal(got.whole, true);
  assert.match(index.content(got.path), /14 mm[\s\S]*Tiles in grey/);
  assert.doesNotMatch(index.content(got.path), /3,100|lease/);
  await assert.rejects(() => on['readers:make']('Private notes/Lease.md', 'Tom Reid', false), /isn’t there/);
});
test('a long page the AI stops short on is asked about to the end, and what it never got to is counted', async () => {
  let turns = 0;
  const long = `# Long\n\n${Array.from({ length: 90 }, (_, i) => `- Shelf ${i + 1} goes on the north wall by the sink`).join('\n')}\n`;
  const { on, put, index } = app({ says: (o) => (turns++, [...o.words.matchAll(/^(\d+)\| (.*)$/gm)].slice(0, 30).map(([, i, l]) => `${i}| yes: ${l}`).join('\n')) });
  put('Notes/Long.md', long);
  const got = await on['readers:make']('Notes/Long.md', 'Tom Reid', true);
  assert.deepEqual([turns, got.put, got.missed], [3, 90, undefined]);
  assert.match(index.content(got.path), /Shelf 90 goes/);
  const short = app({ says: (o) => `${/^(\d+)\|/m.exec(o.words)[1]}| yes: Shelf` });
  short.put('Notes/Long.md', long);
  assert.equal((await short.on['readers:make']('Notes/Long.md', 'Tom Reid', true)).missed, 86);
});
test('the page changes, and theirs is told: taken, put back, and after both were renamed', async () => {
  const { on, put, index, host } = app({ says: yes });
  const { path: to } = await on['readers:make'](KITCHEN, 'Tom Reid', true);
  const words = () => index.content(to);
  assert.equal(await on['readers:moved'](to, words()), null);
  put(KITCHEN, PAGE.replace('32 amp', '40 amp').replace('lease', 'rent'));
  const [c, ...rest] = (await on['readers:moved'](to, words())).changes;
  assert.equal(rest.length, 0);
  const was = await on['readers:settle'](to, c, 'taken', words());
  const next = C.taken(words(), c, DAY);
  assert.equal(await on['readers:moved'](to, next), null);
  await on['readers:put-back'](was);
  assert.equal((await on['readers:moved'](to, words())).changes.length, 1);
  put('Jobs/Kitchen.md', index.content(KITCHEN)); index.delete(KITCHEN);
  assert.equal(await on['readers:moved'](to, words()), null, 'gone, there is nothing to say');
  host.recovery.onRenamed(KITCHEN, 'Jobs/Kitchen.md');
  for (let i = 0; i < 50 && !(await on['readers:moved'](to, words())); i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal((await on['readers:moved'](to, words())).path, 'Jobs/Kitchen.md');
  assert.doesNotMatch(readFileSync(path.join(host.dataDir, 'readers', 'k.json'), 'utf8'), /worried|lease|rent/, 'the back isn’t kept there');
});
test('a page made for a reader, and a message not sent yet, say nothing of their own to the rest of the app', async () => {
  const { nothingOfItsOwn } = await load('src/shared/readers/own.ts');
  const { keptMessage, messageSent } = await load('src/shared/theirs/message.ts');
  assert.equal(nothingOfItsOwn({ from_page: '[[Kitchen]]' }, made.text), true);
  assert.equal(nothingOfItsOwn({ type: 'note' }, PAGE), false);
  const { text } = keptMessage({ who: 'Mia Tran', subject: 'Tiles', words: 'Hi Mia,\n\nI’ll send the tiles tomorrow.' }, Date.now() + 864e5);
  assert.equal(nothingOfItsOwn({ message_to: 'Mia Tran' }, text), true);
  assert.equal(nothingOfItsOwn({ message_to: 'Mia Tran' }, messageSent(text)), false, 'once it has gone it was said');
});
