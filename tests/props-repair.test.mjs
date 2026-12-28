// node --test tests/props-repair.test.mjs — properties that can't be read, put right with one press: the words that got in
// go under them, every letter stays, and what isn't plain is left for the person.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ROOM } from './room.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-props-repair-'));
let repairProps; let propsBook; let keepPropsReadable; let propsReadable; let readProps; let mend;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const from = (f) => JSON.stringify(path.join(root, 'src', 'shared', f).replace(/\\/g, '/'));
  writeFileSync(entry, `export * from ${from('props-repair.ts')};\nexport { propsReadable, readProps } from ${from('frontmatter.ts')};\n`);
  await build({ input: entry, cwd: root, platform: 'node', logLevel: 'silent', output: { file: path.join(work, 'm.mjs'), format: 'esm' } });
  ({ repairProps, propsBook, keepPropsReadable, propsReadable, readProps } = await import(pathToFileURL(path.join(work, 'm.mjs')).href));
  // What the person's other notes have: names, values and the notes there are to link to.
  const others = [HEAD, LISTED, 'stage: open\ntitle: Kitchen\nwho: Tom'].map((h) => readProps(`---\n${h}\n---\n`));
  const book = propsBook(others, (t) => ['Harbour Street cafe', 'Priya Shah', 'Tom Bradley'].includes(t));
  mend = (text, earlier) => repairProps(text, book, earlier);
});
after(() => rmSync(work, { recursive: true, force: true }));

const HEAD = 'type: note\nproject: "[[Harbour Street cafe]]"\nsensitivity: normal';
const LISTED = 'type: meeting\nsensitivity: family\ndate: 2026-12-10\ntags: [clinic, forms]\npeople:\n  - "[[Priya Shah]]"\n  - "[[Tom Bradley]]"\nstatus: open';
const BODY = 'The roaster is booked for Friday.\n';
const ANSWERS = {
  plain: 'The burr is ordered and lands on Tuesday.',
  long: "I've checked the four suppliers and sorted their quotes. Here is where each one stands:\n\nMoved all 4 into one table:\n\n* **[[Bean and Co]]:** $18 a kilo, `minimum 20`.\n* **[[Harbour Roasters]]:** $21 a kilo.\n\nNothing was thrown away.",
  bullets: '- Ring the roaster\n- Pay the plumber',
  heading: '# What is left\n\nTwo jobs.\n\n## Today\n\nRing the roaster.',
  colon: 'Still to do: ring the roaster.\n\nEverything else is done.',
};
const letters = (s) => [...s.replace(/\s/g, '')].sort().join('');

test('words put in after a property go under them, and the properties are as they were', () => {
  for (const [name, answer] of Object.entries(ANSWERS))
    for (const [a, b] of [['type: note\nproject: "[[Harbour Street cafe]]"\nsensitivity: ', 'normal'], [HEAD, ''], ['type: note\nproject: "[[Harbour Street cafe]]"', '\nsensitivity: normal'], ['type: note\nproject: "[[Harbour', ' Street cafe]]"\nsensitivity: normal']]) {
      const text = `---\n${a}\n${answer}\n${b}\n---\n${BODY}`;
      if (propsReadable(text)) continue;
      const r = mend(text);
      assert.ok(r, `${name}, after ${JSON.stringify(a.slice(-18))}: it is put right`);
      assert.equal(r.text, `---\n${HEAD}\n---\n${answer}\n\n${BODY}`, `${name}, after ${JSON.stringify(a.slice(-18))}`);
      assert.equal(r.moved, answer);
    }
});
const EVERY = { ...ANSWERS, short: 'Here is each quote:\n\n* **Bean and Co:** $18 a kilo.\n\nNothing was thrown away.', nostop: 'The roaster is booked\n\nTom is back at work', table: '| Who | What |\n| --- | --- |\n| Tom | keys |', words: 'milk\neggs\nbread' };
/** Words put at every place among the properties of two notes, on lines of their own or run straight in. */
const places = function* (wrap) {
  for (const head of [HEAD, LISTED])
    for (const answer of Object.values(EVERY))
      for (let at = 0; at <= head.length; at++) {
        const text = `---\n${head.slice(0, at)}${wrap}${answer}${wrap}${head.slice(at)}\n---\n${BODY}`;
        if (!propsReadable(text)) yield { head, answer, at, text };
      }
};
const flat = (t) => t.replace(/\s+/g, ' ').trim();
test('with an earlier copy, the properties come back just as they were wherever the words landed', () => {
  for (const wrap of ['\n', ''])
    for (const { head, answer, at, text } of places(wrap)) {
      const r = mend(text, [text, `---\n${head}\n---\n${BODY}`]);
      assert.ok(r?.text.startsWith(`---\n${head}\n---\n`), `cut at ${at}: ${JSON.stringify(r?.text.slice(0, 200))}`);
      assert.equal(letters(r.text), letters(text), `cut at ${at}`);
      if (wrap) assert.equal(flat(r.moved), flat(answer));
    }
});
test('without one, what is offered is right, and what isn’t sure is not offered', () => {
  const count = { '\n': [0, 0], '': [0, 0] };
  for (const wrap of ['\n', ''])
    for (const { head, answer, at, text } of places(wrap)) {
      const r = mend(text);
      count[wrap][r ? 0 : 1]++;
      if (r) assert.deepEqual([readProps(r.text), flat(r.moved)], [readProps(`---\n${head}\n---\n`), flat(answer)], `cut at ${at}`);
    }
  assert.ok(count['\n'][0] > count['\n'][1], `on lines of their own: ${count['\n']}`);
});
test('a property set since the copy was kept never goes with the words', () => {
  const was = `---\ntype: note\nstatus: open\n---\n${BODY}`;
  const r = mend(`---\ntype: note\nstatus: open\nsensitivity: family\n\n${ANSWERS.long}\n---\n${BODY}`, [was]);
  assert.equal(readProps(r?.text ?? '---\nsensitivity: family\n---\n').sensitivity, 'family');
});
test('a word or a name cut in two is one again', () => {
  for (const at of [0, 'type'.length, 'type: no'.length, 'type: note\nproject'.length, 'type: note\nproj'.length, HEAD.length - 2]) {
    const r = mend(`---\n${HEAD.slice(0, at)}\n${ANSWERS.long}\n${HEAD.slice(at)}\n---\n${BODY}`);
    assert.equal(r?.text, `---\n${HEAD}\n---\n${ANSWERS.long}\n\n${BODY}`, `cut at ${at}`);
  }
});
test('a value with a sign in it is put in quotes', () => {
  const r = mend(`---\ntitle: Kitchen: the plan\ntags: [cafe]\nwho: @Tom\n---\n${BODY}`);
  assert.equal(r.moved, '');
  assert.deepEqual(readProps(r.text), { title: 'Kitchen: the plan', tags: ['cafe'], who: '@Tom' });
  assert.ok(r.text.endsWith(`---\n${BODY}`));
});
test('Windows line ends, lists and remarks stay as they are', () => {
  const head = '# kept by hand\ntype: note\ntags:\n  - cafe\n  - fit out\npeople:\n- "[[Priya]]"\nstage: ';
  const r = mend(`---\r\n${`${head}\n${ANSWERS.long}\nopen`.replace(/\n/g, '\r\n')}\r\n---\r\n${BODY}`);
  assert.equal(r.text.replace(/\r\n/g, '\n').replace(/\n$/, ''), `---\n${head}open\n---\n${ANSWERS.long}\n\n${BODY}`.replace(/\n$/, ''));
  assert.ok(!/[^\r]\n/.test(r.text), 'every line ends as the others do');
});
test('nothing is offered for a note that is well, or isn’t plain', () => {
  for (const text of [BODY, `---\n${HEAD}\n---\n${BODY}`, '---\n---\n', '---\n\n---\nwords', `---\njust words\nand more\n---\n${BODY}`, '---\ntype: note\nno end']) assert.equal(mend(text), null, JSON.stringify(text));
});
test('a long one is quick', () => {
  const text = `---\n${HEAD}\n${'Some words that got in: and more **of them**.\n'.repeat(390)}\n---\n${BODY}`;
  const t = performance.now();
  mend(text);
  mend(`---\n${HEAD}\n${'a: [ '.repeat(9600)}\nwords\n---\n${BODY}`);
  mend(`---\n${HEAD}\n${'Words.\n'.repeat(12000)}---\n${BODY}`);
  assert.ok(performance.now() - t < 1500 * ROOM, `${Math.round(performance.now() - t)} ms`);
});
test('an assistant’s change that would put words among them is refused, and one that mends them is not', () => {
  const well = `---\n${HEAD}\n---\n${BODY}`;
  const broken = `---\n${HEAD}\nWords that got in.\n---\n${BODY}`;
  assert.throws(() => keepPropsReadable(well, broken), /nothing was changed/);
  assert.doesNotThrow(() => keepPropsReadable(broken, well));
  assert.doesNotThrow(() => keepPropsReadable(well, well.replace('normal', 'private')));
  assert.doesNotThrow(() => keepPropsReadable('', broken));
});
