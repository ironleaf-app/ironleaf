// How words look when Markdown has no mark for it (src/shared/text-style.ts): put on, changed, taken off, never across a
// mark that would break, and read the same by other Markdown apps.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-text-style-'));
let S;
let md;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 's.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/text-style.ts'))};\nexport { default as mdit } from ${JSON.stringify(path.join(root, 'node_modules/markdown-it/dist/index.mjs'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 's.mjs'), format: 'esm' }, logLevel: 'silent' }).catch(async () => {
    writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/text-style.ts'))};\nexport { default as mdit } from 'markdown-it';\n`);
    await build({ input: entry, platform: 'node', resolve: { modules: [path.join(root, 'node_modules')] }, output: { file: path.join(work, 's.mjs'), format: 'esm' }, logLevel: 'silent' });
  });
  S = await import(pathToFileURL(path.join(work, 's.mjs')).href);
  md = S.mdit({ html: true });
});
after(() => rmSync(work, { recursive: true, force: true }));

/** «» stand round the words chosen. */
const on = (marked, look) => {
  const from = marked.indexOf('«');
  const to = marked.indexOf('»') - 1;
  const r = S.styleLine(marked.replace(/[«»]/g, ''), from, to, look);
  return { text: r.text, words: r.text.slice(r.from, r.to), shown: `${r.text.slice(0, r.from)}«${r.text.slice(r.from, r.to)}»${r.text.slice(r.to)}` };
};
const RED = 'color:#b3261e';

test('a colour goes round the words, and comes off again', () => {
  const a = on('The date is «Friday» now', { color: '#b3261e' });
  assert.equal(a.text, `The date is <span style="${RED}">Friday</span> now`);
  assert.equal(a.words, 'Friday');
  assert.equal(on(a.shown, { color: undefined }).text, 'The date is Friday now');
  assert.equal(on(a.shown, { color: '#1f5a94' }).text, 'The date is <span style="color:#1f5a94">Friday</span> now');
});

test('part of a colour can change, and like looks side by side join', () => {
  const a = on('«one two three»', { color: '#b3261e' });
  const b = on(a.text.replace('two', '«two»'), { size: 24 });
  assert.equal(b.text, `<span style="${RED}">one </span><span style="${RED};font-size:24px">two</span><span style="${RED}"> three</span>`);
  assert.equal(on(b.text.replace('two', '«two»'), { size: undefined }).text, `<span style="${RED}">one two three</span>`);
});

test('a look never crosses a mark that opens on one side of it only', () => {
  assert.equal(on('a **b«old wo»rds** z', { color: '#b3261e' }).text, `a **b<span style="${RED}">old wo</span>rds** z`);
  assert.equal(on('so« a **bo»ld** z', { color: '#b3261e' }).text, `so<span style="${RED}"> a </span>**<span style="${RED}">bo</span>ld** z`);
  assert.equal(on('a **«bold»** z', { color: '#b3261e' }).text, `a <span style="${RED}">**bold**</span> z`);
  assert.equal(on('see «[the site](https://a.example/x_y_z)» now', { color: '#b3261e' }).text, `see <span style="${RED}">[the site](https://a.example/x_y_z)</span> now`);
  assert.equal(on('see [[Harbour «Street|the» street]] now', { color: '#b3261e' }).text, `see <span style="${RED}">[[Harbour Street|the street]]</span> now`);
});

test('where a line stands goes round its words, after what opens it', () => {
  assert.equal(on('## «»Winter **menu**', { align: 'center' }).text, '## <span style="display:block;text-align:center">Winter **menu**</span>');
  assert.equal(on('- [ ] «»Ring them ^b-1', { align: 'right' }).text, '- [ ] <span style="display:block;text-align:right">Ring them</span> ^b-1');
  const c = on('«»words', { align: 'center', lead: 2 });
  assert.equal(c.text, '<span style="display:block;text-align:center;line-height:2">words</span>');
  assert.equal(S.styleLine(c.text, 60, 60, { align: 'left' }).text, '<span style="display:block;line-height:2">words</span>');
  const e = S.styleLine('', 0, 0, { align: 'center' });
  assert.equal(e.text, '<span style="display:block;text-align:center"></span>');
  assert.equal(e.from, e.text.indexOf('</span>'));
});

test('underline sits with the others', () => {
  assert.equal(on('«six» drinks', { under: true }).text, '<u>six</u> drinks');
  assert.equal(on('<u>«six»</u> drinks', { color: '#b3261e' }).text, `<span style="${RED}"><u>six</u></span> drinks`);
  assert.equal(on('<u>«six»</u> drinks', { under: undefined }).text, 'six drinks');
});

test('two lines joined are one look, and stray tags are left as words', () => {
  const c = '<span style="display:block;text-align:center">';
  assert.equal(S.tidyStyles(`${c}one</span>${c}two</span>`), `${c}onetwo</span>`);
  assert.equal(S.tidyStyles('a </span> b <span style="position:fixed">c'), 'a </span> b <span style="position:fixed">c');
  assert.equal(S.unstyled(`${c}one **two**</span> <u>x</u> \`<u>\``), 'one **two** x `<u>`');
});

test('only looks we draw are read, each checked', () => {
  assert.deepEqual(S.readStyle('color:RED; font-size: 12pt; font-family:"x"'), { color: 'red', size: 16 });
  for (const bad of ['position:fixed', 'color:url(x)', 'background:url(http://a.example)', 'color:expression(1)', 'font-size:9999px', 'color:inherit']) assert.equal(S.readStyle(bad), null, bad);
  assert.equal(S.stylesToHtml('&lt;span style=&quot;color:#b3261e;position:fixed&quot;&gt;hi <b>you</b>&lt;/span&gt; &lt;u&gt;x&lt;/u&gt; &lt;/span&gt;'), `<span style="${RED}">hi <b>you</b></span> <u>x</u> &lt;/span&gt;`);
});

test('what stands at the caret', () => {
  const t = `a <span style="${RED}">red</span> z`;
  assert.deepEqual(S.lookAt(t, t.indexOf('</span>')), { color: '#b3261e' });
  assert.deepEqual(S.lookAt(t, 1), {});
  assert.deepEqual(S.lookAt(t, 0, t.length), {});
});

test('another Markdown app keeps the words, and the marks inside go on working', () => {
  const lines = ['## «Winter **menu** plan»', '«See **bold**, *slant*, `code` and [a link](https://a.example)»', '- [ ] «Ring **them**»', 'a **b«old wo»rds** z', 'half**«way»** there'];
  for (const l of lines)
    for (const look of [{ color: '#b3261e' }, { align: 'center' }, { size: 24, font: 'Source Serif', under: true }]) {
      const bare = (h) => h.replace(/<\/?(?:span|u)\b[^>]*>/g, '');
      const { text } = on(l, look);
      assert.equal(bare(md.render(text)), bare(md.render(l.replace(/[«»]/g, ''))), text);
    }
});
