// A copy given to somebody says what the page says: tables, pictures, folds and page breaks, and never a stray tag.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const share = await load('src/shared/share.ts');
const parts = await load('src/shared/given-parts.ts');
const doc = await load('src/shared/brand-document.ts');

const NOTE = [
  '# Harbour Street', '', '[TOC]', '', '## Costs', '',
  '<!-- table: widths 60 40; total 2 -->', '| Job | Cost |', '| --- | ---: |',
  '| <span style="background:#f5d2ab">Wiring</span> | $4,200 |', '| [x] Tiles<br>and grout | $1,850 |', '| **Total** | $6,050 |', '',
  '<!-- not for anyone else -->', '',
  '> [!toggle]- What they asked', '> A drawing.', '> - [ ] The fire plan', '',
  '<div style="page-break-after: always"></div>', '',
  '## The front', '', '![[front.png|The front in March|caption|center|240]]', '', '![[a.png]] ![[b.png]]', '',
  '<!-- columns:2 -->', 'Clean the windows', '', '<!-- column -->', '', 'Ice', '<!-- end columns -->', '',
  'The <span style="color:#b3261e">wiring is late</span>. ^k3x9', '', '```button', 'label: New job', '```',
].join('\n');
const o = { url: (rel) => `file:///v/${rel}`, resolve: (t) => t };
const STRAY = /&lt;|\[TOC\]|toggle|caption\||columns|\^k3x9|New job|not for anyone|page-break-after|table:/;

test('words copied with their formatting', () => {
  const html = share.shareHtml('Harbour Street', NOTE, o);
  assert.match(html, /<col style="width:60%"><col style="width:40%">/);
  assert.match(html, /<td style="background:[^"]+">Wiring<\/td><td style="text-align:right">\$4,200<\/td>/);
  assert.match(html, /<td>\u2611 Tiles<br>and grout<\/td>/);
  assert.match(html, /<td style="font-weight:600"><b>Total<\/b><\/td>/);
  assert.match(html, /<b>What they asked<\/b><\/p><p>A drawing\.<\/p><ul><li>\u2610 The fire plan/);
  assert.match(html, /<img src="file:\/\/\/v\/front\.png" alt="The front in March" width="240"><br><i>The front in March<\/i>/);
  assert.match(html, /<span style="color:[^"]+">wiring is late<\/span>/);
  assert.doesNotMatch(html, STRAY);
});

test('a branded document', () => {
  const { blocks } = doc.brandContent({ title: 'Harbour Street', text: NOTE, path: 'Harbour Street.md', now: new Date('2026-12-27T09:00:00'), ...o });
  const html = blocks.join('\n');
  assert.match(html, /<table class="blk" style="table-layout:fixed"><colgroup><col style="width:60%">/);
  assert.match(html, /<div class="blk toc"><ul><li[^>]*>Costs<\/li><li[^>]*>The front<\/li><\/ul><\/div>/);
  assert.match(html, /<figure class="blk at-center"><img [^>]*width="240"[^>]*><figcaption>The front in March<\/figcaption><\/figure>/);
  assert.match(html, /<div class="blk pics"><img [^>]*> <img [^>]*><\/div>/);
  assert.match(html, /What they asked/);
  assert.doesNotMatch(html, STRAY);
  assert.match(doc.brandDocument({ title: 'Harbour Street', text: NOTE, path: 'Harbour Street.md', ...o }), /<div class="blk brk"><\/div>/);
});

test('plain writing keeps the words and none of the tags', () => {
  const plain = parts.plainCopy(share.shareBody(NOTE, o));
  assert.doesNotMatch(plain, /<|\[TOC\]|toggle|k3x9|New job/);
  assert.match(plain, /The wiring is late\./);
  assert.match(plain, /\| \[x\] Tiles and grout \| \$1,850 \|/);
});

test('a shared page keeps what lays it out, and nothing else that was hidden', () => {
  const body = share.shareBody(NOTE, o);
  assert.match(body, /<!-- table: widths 60 40; total 2 -->\n\| Job/);
  assert.match(body, /<!-- columns:2 -->[\s\S]*<!-- column -->[\s\S]*<!-- end columns -->/);
  assert.doesNotMatch(body, /not for anyone/);
  assert.doesNotMatch(share.shareBody('Hello <!-- secret\nmore', o), /secret|more/);
});
