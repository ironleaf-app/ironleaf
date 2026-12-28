// The files a design saves as, opened and read again: Word, PowerPoint and Excel with real words, tables and figures in
// them, nothing that runs by itself, and the note's own words untouched. No window: pictures are drawn by a stand-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { load } from './desk-load.mjs';

const need = createRequire(import.meta.url);
const JSZip = need('jszip');
const ExcelJS = need('exceljs');
const P = await load('src/shared/press/index.ts');
const { brandContent } = await load('src/shared/brand-document.ts');
const { wordOf } = await load('src/main/press/docx.ts');
const { deckOf } = await load('src/main/press/pptx.ts');
const { bookOf } = await load('src/main/press/xlsx.ts');

const NOTE = `The money for the quarter, and what is still owed.

## Spend by month

| Month | Materials | Labour | Total |
|---|---:|---:|---:|
| October 2026 | $15,780 | $9,100 | $24,880 |
| November 2026 | $16,040 | $9,450 | $25,490 |
| December 2026 | $9,310 | $6,200 | $15,510 |
| Total | $41,130 | $24,750 | $65,880 |

## Open orders

| Order | Who | Due | State |
|---|---|---|---|
| =HYPERLINK("http://bad.example","press") | Tom | 12 Jan 2027 | At risk |
| +61 3 9000 0000 | Priya | 19 Jan 2027 | On track |
| @lights & "lamps" <b> | Sam | 26 Jan 2027 | Done |

## What happens next

- [ ] Tom to ring the supplier
- [x] Priya to book the van

A **bold** claim with a [link](https://example.com/a?b=1&c=2) and \`some code\`.
`;
const content = brandContent({ title: 'Money & "orders" <Q4>', text: NOTE, path: 'Notes/Money.md', kit: null, level: 'normal', drawings: {}, url: (r) => `file:///${r}`, resolve: () => 'note' });
const story = P.storyOf(content);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const wellFormed = (name, xml) => {
  const open = [];
  for (const m of xml.matchAll(/<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>|<[?!][^>]*>/g)) {
    if (!m[2]) continue;
    if (m[1]) assert.equal(open.pop(), m[2], `${name}: </${m[2]}> closes what was opened`);
    else if (!m[4]) open.push(m[2]);
  }
  assert.deepEqual(open, [], `${name}: every tag is closed`);
  assert.doesNotMatch(xml.replace(/<[^>]*>/g, ''), /&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[\da-f]+;)/i, `${name}: no loose &`);
  assert.doesNotMatch(xml, /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/, `${name}: no control characters`);
};
const opened = async (data) => {
  const zip = await JSZip.loadAsync(data);
  const parts = {};
  for (const [name, f] of Object.entries(zip.files)) {
    if (f.dir) continue;
    if (/\.(xml|rels)$/.test(name)) {
      parts[name] = await f.async('string');
      wellFormed(name, parts[name]);
    } else parts[name] = null;
  }
  const types = parts['[Content_Types].xml'];
  for (const m of types.matchAll(/PartName="\/([^"]+)"/g)) assert.ok(m[1] in parts, `it names ${m[1]}, which has to be there`);
  for (const [name, xml] of Object.entries(parts)) {
    if (!name.endsWith('.rels')) continue;
    const from = name.replace(/_rels\/[^/]+$/, '');
    for (const m of xml.matchAll(/<Relationship\b[^>]*>/g)) {
      if (/TargetMode="External"/.test(m[0])) continue;
      const target = /Target="([^"]+)"/.exec(m[0])[1];
      const at = new URL(target.startsWith('/') ? target.slice(1) : from + target, 'x://y/').pathname.slice(1);
      assert.ok(at in parts, `${name} points at ${at}, which has to be there`);
    }
  }
  assert.ok(!Object.keys(parts).some((n) => /vba|macro|activeX|externalLink/i.test(n)), 'nothing that runs, and no link to another file');
  return parts;
};
const text = (xml) => xml.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

for (const style of ['blueprint', 'boardroom', 'terminal']) {
  test(`Word in ${style}: headings, lists and tables that can be changed`, async () => {
    for (const kind of P.KINDS.filter((k) => P.savesAs(k, story).includes('docx'))) {
      const parts = await opened(await wordOf({ story, recipe: { kind: kind.id, style } }, { raster: async () => PNG }));
      const doc = parts['word/document.xml'];
      const words = text(doc);
      for (const w of ['Spend by month', 'Open orders', '$15,780', 'Ring the supplier', '@lights & "lamps" <b>']) assert.ok(words.includes(w), `${kind.id} says ${w}`);
      assert.match(doc, /<w:pStyle w:val="Heading1"\/>/, `${kind.id}: real headings`);
      assert.match(doc, /<w:tbl>/, `${kind.id}: a real table`);
      assert.ok(Object.values(parts).some((x) => x?.includes('https://example.com/a?b=1&amp;c=2')), `${kind.id}: its link goes where it went`);
    }
  });

  test(`PowerPoint in ${style}: real words, and what isn’t on a slide is under it`, async () => {
    for (const kind of P.KINDS.filter((k) => P.savesAs(k, story).includes('pptx'))) {
      const m = P.makePages(story, { kind: kind.id, style }, { office: true });
      const parts = await opened(await deckOf(m, {}));
      const slides = Object.keys(parts).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
      assert.equal(slides.length, m.pages.length, kind.id);
      const all = Object.entries(parts).filter(([n]) => /^ppt\/(slides|notesSlides|charts)\/[^/]+\.xml$/.test(n)).map(([, x]) => text(x)).join(' ');
      if (kind.id === 'slides') for (const w of ['Spend by month', 'Open orders', 'Ring the supplier']) assert.ok(all.includes(w), `${kind.id} says ${w}`);
      assert.ok(all.includes('Money'), kind.id);
    }
  });
}

test('Word: somewhere to sign never stands alone on a page', async () => {
  for (const kind of P.KINDS.filter((k) => k.sign && P.savesAs(k, story).includes('docx'))) {
    const doc = (await opened(await wordOf({ story, recipe: { kind: kind.id, style: 'quiet' } }, { raster: async () => PNG })))['word/document.xml'];
    const at = doc.indexOf(kind.sign[0], doc.lastIndexOf('<w:tbl>'));
    assert.ok(at > 0, `${kind.id}: the box is there`);
    const before = doc.slice(0, doc.lastIndexOf('<w:tbl>', at)).split('<w:p>').at(-1);
    assert.match(before, /<w:keepNext\/>/, `${kind.id}: what comes before it stays with it`);
  }
});

test('Excel: numbers are numbers, days are days, the total adds itself up', async () => {
  const data = await bookOf({ story, recipe: { kind: 'workbook', style: 'quiet' } }, {});
  await opened(data);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(data);
  const cells = [];
  for (const ws of book.worksheets) ws.eachRow((row) => row.eachCell((c) => cells.push({ ws: ws.name, at: c.address, v: c.value, f: c.numFmt })));
  assert.ok(cells.some((c) => c.v === 15780 && /\$/.test(c.f)), 'money is a number in its own format');
  assert.ok(cells.some((c) => c.v instanceof Date), 'a day is a day');
  const total = cells.find((c) => c.v?.formula && /\b(?:SUM|SUBTOTAL)\(/.test(c.v.formula));
  assert.ok(total, 'a total is worked out by Excel');
  assert.ok([41130, 24750, 65880].includes(total.v.result), `and what stands there is the note’s own (${total.v.result})`);
});

test('Excel: words that look like a formula stay words', async () => {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await bookOf({ story, recipe: { kind: 'workbook', style: 'swiss' } }, {}));
  let seen = 0;
  for (const ws of book.worksheets) ws.eachRow((row) => row.eachCell((c) => {
    const f = c.value?.formula;
    if (f) assert.ok(!/bad\.example/.test(f), `${ws.name} ${c.address} would run ${f}`);
    if (typeof c.value === 'string' && c.value.includes('bad.example')) seen++;
  }));
  assert.ok(seen > 0, 'they are there, as they were written');
});

test('Excel: a note with no table and no number has nothing to put in a workbook', async () => {
  const plain = P.storyOf(brandContent({ title: 'Plain', text: 'Only some words here.\n', path: 'Notes/Plain.md', kit: null, level: 'normal', drawings: {}, url: (r) => r, resolve: () => 'note' }));
  assert.equal(await bookOf({ story: plain, recipe: { kind: 'workbook', style: 'quiet' } }, {}), null);
  assert.ok(!P.savesAs(P.kindOf('report'), plain).includes('xlsx'));
});
