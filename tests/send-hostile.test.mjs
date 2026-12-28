// A file that came back is somebody else's until shown otherwise. Everything a person could put in one is tried here:
// nothing in it may run, link, hide, hang the app, or pass as somebody it isn't.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './desk-load.mjs';

const { readNote } = await load('src/shared/send-note.ts');
const { lay, kept } = await load('src/shared/send-lay.ts');
const { readAnswers } = await load('src/shared/send-answers.ts');
const { wordsForNote, cleanName } = await load('src/shared/send-safe.ts');
const { sendPage, jsonIn } = await load('src/shared/send-page.ts');
const { marksIn, blanksIn } = await load('src/shared/send-gaps.ts');
const { piecesOf } = await load('src/shared/send-pieces.ts');

const ID = 'k'.repeat(24);
const file = (answers, more = {}) => `<!doctype html><script>alert(1)</script><script type="application/json" id="ironleaf-sent">${jsonIn({ ironleaf: 'sent', v: 1, id: ID, title: 'Quote', to: '', ask: [], ticks: [], answers, ...more })}</script></html>`;
const read = (answers) => {
  const r = readAnswers(file({ name: 'Sam', at: '2026-12-10T09:00:00Z', gaps: {}, ticks: {}, words: {}, remarks: {}, ...answers }));
  assert.ok(r.ok);
  return r.answers;
};
const quick = (what, ms, fn) => {
  const at = performance.now();
  const out = fn();
  const took = performance.now() - at;
  assert.ok(took < ms, `${what} took ${Math.round(took)} ms`);
  return out;
};

const NOTE = `# Quote

Your price: ____
[ anything else… ]

| Job | Cost |
| --- | --- |
| Sink |  |

- [ ] Ready
`;
const EVIL = {
  'a script': '<script>fetch("https://x.example")</script>',
  'a picture that runs': '<img src=x onerror=alert(1)>',
  'a frame': '<iframe src="https://x.example"></iframe>',
  'a link to a note': '[[Private notes/Bank]]',
  'a note shown inside': '![[Private notes/Bank]]',
  'a web link': '[Click here](javascript:alert(1))',
  'a picture from the web': '![x](https://x.example/track.png)',
  'an address between angles': '<javascript:alert(1)>',
  'a reference': '[a]: https://x.example',
  'a hidden remark': '%%hidden%% <!-- hidden -->',
  'a gap of its own': '[ your password ]',
  'a value': '{{name}} {{=1+1}}',
  'a field': 'price:: 4',
  'a tag': '#urgent and ^anchor',
  'sums': '$$\\frac{1}{2}$$ and $x$',
  'marks': '**bold** __bold__ ~~gone~~ ==lit== `code`',
};
const LIVE = /<[a-z/!?]|(?<!\\)\[\[|(?<!\\)!?\[[^\]]*(?<!\\)\]\(|(?<!\\)\[ |%%|\{\{|::|(?<![\\\w&])#[a-z]|(?<!\\)\*\*|(?<!\\)`|==|~~|\$\$/i;

test('nothing in an answer can be anything but words, in a line, a cell or many lines', () => {
  const n = readNote(NOTE);
  for (const [what, said] of Object.entries(EVIL)) {
    const a = read({ gaps: { g1: said, g2: `First\n${said}\n\n${said}`, g3: said }, words: { l0: said } });
    const after = kept(NOTE, lay(n, a, NOTE).pencils);
    assert.notEqual(after, NOTE);
    const added = after.replace('[ ] Ready', '').replace(/^# /, '');
    assert.doesNotMatch(added, LIVE, `${what}: ${JSON.stringify(after)}`);
    assert.equal(after.split('\n').filter((l) => l.startsWith('|')).length, 3, `${what} stays in its row`);
  }
});

test('blocks that do things are only lines of words', () => {
  const n = readNote(NOTE);
  for (const said of ['```tasks\nnot done\n```', '~~~button\nname: Pay\n~~~', '---\nstatus: Done\n---', '# Heading', '> [!warning] Mind', '- [x] done', '1. one', '| a | b |\n| - | - |', '***', 'Title\n===', '    code', '+ a', '<details>\n<summary>x</summary>']) {
    const after = kept(NOTE, lay(n, read({ gaps: { g2: said } }), NOTE).pencils);
    const lines = after.split('\n').slice(3, after.split('\n').indexOf('| Job | Cost |') - 1);
    for (const l of lines) assert.doesNotMatch(l, /^(?:\s*(?:```|~~~|---|#|>|[-+*] |\d+[.)] |\||\*\*\*|===)| {4})|<[a-z/]/, JSON.stringify(after));
  }
});

test('what somebody honest types reads as they typed it', () => {
  for (const said of ['$4,200 + GST', '3 * 4 = 12', 'under < 5 m', '+61 400 000 111', 'Unit #2, 14/7 High St', "Tūī & Māui's café 👩‍👩‍👧", 'a_b_c.pdf', 'Yes! (after 10 am)', '50% off', 'me@example.org']) {
    assert.equal(wordsForNote(said), said);
    assert.equal(wordsForNote(said, { cell: true }), said);
  }
});

test('a name can’t pass as you or the app, hide letters or turn the line round', () => {
  assert.equal(cleanName('You'), 'Someone calling themselves “You”');
  assert.equal(cleanName(' ironleaf '), 'Someone calling themselves “ironleaf”');
  assert.equal(cleanName('Rae Coulter', 'rae coulter'), 'Someone calling themselves “Rae Coulter”');
  assert.equal(cleanName('Y\u200bou'), 'Someone calling themselves “You”');
  assert.equal(cleanName('Sam\u202egnp.exe'), 'Samgnp.exe');
  assert.equal(cleanName('\u200b\u2066'), 'Someone');
  assert.equal(cleanName('<b>[[Sam]]</b>'), 'bSam/b');
  assert.equal(cleanName({ toString: 1 }), 'Someone');
  assert.ok(cleanName('Sam '.repeat(50_000)).length <= 60);
});

test('a file that isn’t whole, isn’t ours or is too much is turned away in words', () => {
  const why = (text) => readAnswers(text).why;
  assert.equal(why('<html>hello</html>'), 'not-ours');
  assert.equal(why(''), 'not-ours');
  assert.equal(why(file(null)), 'empty');
  assert.equal(why(file({}, { v: 2 })), 'newer');
  assert.equal(why(file({}, { v: 'x' })), 'broken');
  assert.equal(why(file({}, { id: '../../secrets' })), 'broken');
  assert.equal(why(file({}, { ironleaf: 'other' })), 'broken');
  assert.equal(why(file({}) + file({})), 'broken', 'two parts is one too many');
  assert.equal(why(file({}).slice(0, 200)), 'broken');
  assert.equal(why('<script type="application/json" id="ironleaf-sent">{"a":</script>'), 'broken');
  assert.equal(why('<script type="application/json" id="ironleaf-sent">[1]</script>'), 'broken');
  assert.equal(why(file({ gaps: { g1: 'x'.repeat(1_100_000) } })), 'big');
  assert.equal(why('x'.repeat(31 * 1024 * 1024)), 'big');
});

test('answers in shapes they can’t have are dropped, and none reach where they shouldn’t', () => {
  const a = read(JSON.parse('{"name":["Sam"],"at":"yesterday","gaps":{"__proto__":{"x":1},"constructor":"y","g1":{"a":1},"g2":7,"g3":["a",2,{"b":1}],"g99999999":"x","g4":"  ok  "},"ticks":{"t1":"yes","t2":true,"l1":true},"words":{"l0":4,"l1c2":"x"},"remarks":[1,2]}'));
  assert.deepEqual([a.name, a.at, a.gaps, a.ticks, a.words, a.remarks], ['Someone', '', { g3: ['a'], g4: 'ok' }, { t2: true }, { l1c2: 'x' }, {}]);
  assert.equal({}.x, undefined);
  for (const odd of [null, 4, 'x', [], { gaps: 'x', ticks: null }]) readAnswers(file(odd));
});

test('answers to things that were never asked are counted and left out', () => {
  const n = readNote(NOTE);
  const l = lay(n, read({ gaps: { g900: 'x' }, ticks: { t5: true, t9: true }, words: { l999: 'x' }, remarks: { l1: 'on an empty line', l0: 'fine' } }), NOTE);
  assert.deepEqual(l.pencils.map((p) => p.key), ['t9']);
  assert.equal(l.remarks.length, 1);
  assert.equal(l.strange, 4);
});

test('a million lines, and lines of 48,000 letters, are over quickly', () => {
  const n = readNote(NOTE);
  const lines = '\n'.repeat(400_000);
  quick('a million lines', 500, () => lay(n, read({ gaps: { g2: `a${lines}b` } }), NOTE));
  const many = Object.fromEntries(Array.from({ length: 20_000 }, (_, i) => [`g${i}`, 'x']));
  quick('twenty thousand answers', 500, () => lay(n, read({ gaps: many }), NOTE));
  for (const one of ['[ ', '_', '[ a ', '[[', '%%', '<!--', '|', '*', '`', ' ', '\\', '<span style="', '![](', '&amp;', '[ a / b ]', '____ ', 'a\u0301', '<br>', 'x:: ', '$', '==']) {
    const long = one.repeat(Math.ceil(48_000 / one.length)).slice(0, 48_000);
    quick(`marks in ${one}`, 400, () => (marksIn(long), blanksIn(long)));
    quick(`pieces of ${one}`, 400, () => piecesOf(long, 0, long.length));
    quick(`safe words of ${one}`, 400, () => wordsForNote(long, { start: true }));
    const note = quick(`a note of ${one}`, 800, () => readNote(`Name: ____\n\n${long}\n`));
        quick(`laid on ${one}`, 1500, () => lay(note, read({ gaps: { g1: long.slice(0, 9000) }, words: { l2: long.slice(0, 15_000) } }), `My name: ____\n\n${long}x\n`));
  }
});

test('the page that is sent holds nothing that was to stay, and nothing it could reach', async () => {
  const secret = `---
status: SECRET-front
---
# Hello

See [[SECRET-folder/Plans|the plans]] and [the site](https://x.example/SECRET-path?a=1). %%SECRET-remark%% Shown.
<!-- SECRET-comment -->
![[SECRET-other]]
Also [[Private notes/SECRET-diary]].

\`\`\`tasks
SECRET-query
\`\`\`

"><script>alert(1)</script> <img src=x onerror=alert(1)> [ <b onclick=alert(1)>name</b> ]

| "><svg onload=alert(1)> | b |
| --- | --- |
|  | </script><script>alert(2)</script> |
`;
  const page = await sendPage({ id: ID, note: readNote(secret), title: '</title><script>alert(3)</script>', file: 'x', from: '"><i>', to: '', says: '</p><script>4</script>', by: '', may: { ticks: true, words: true, remarks: true }, isPrivate: (t) => t.startsWith('Private') });
  assert.doesNotMatch(page, /SECRET/);
  const body = page.replace(/<script id="ironleaf-run">[\s\S]*?<\/script>/, '').replace(/<style[\s\S]*?<\/style>/, '').replace(/="[^"<>]*"/g, '=""');
  assert.equal(body.match(/<script/g).length, 1, 'only the part with the questions');
  assert.doesNotMatch(body, /<[^>]*\son\w+\s*=/i);
  assert.doesNotMatch(body, /<(?:img|svg|iframe|link|a|form|base|object)\b/i);
  assert.doesNotMatch(page, /https?:\/\//, 'no address in it at all');
  assert.doesNotMatch(page, /<[^>]*\sstyle=/i);
  assert.match(page, /default-src 'none'; script-src 'sha256-/);
  assert.match(page, /See <\/?[^>]*>?the plans|See the plans/);
});
