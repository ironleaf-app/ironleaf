// A picture's side, caption and width, kept after the bar in ordinary Markdown (src/shared/picture.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from '../node_modules/rolldown/dist/index.mjs';

const out = path.join(mkdtempSync(path.join(tmpdir(), 'picture-')), 'p.mjs');
await build({ input: path.resolve('src/shared/picture.ts'), output: { file: out, format: 'esm' }, logLevel: 'silent' });
const P = await import(pathToFileURL(out));

test('every look is written after the bar and read back the same', () => {
  for (const [text, want] of [
    ['', {}], ['320', { width: 320 }], ['320x200', { width: 320, height: 200 }], ['The roaster', { words: 'The roaster' }],
    ['The roaster|320', { words: 'The roaster', width: 320 }], ['The roaster|caption|center|320', { words: 'The roaster', caption: true, place: 'center', width: 320 }],
    ['|beside-left|260', { place: 'beside-left', width: 260 }],
  ]) {
    const look = P.readPicture(text);
    assert.deepEqual(look, { words: '', caption: false, place: null, width: null, height: null, ...want }, text);
    assert.equal(P.writePicture(look), text);
  }
});
test('a picture whose words are one of ours keeps its words', () => {
  assert.equal(P.readPicture('left').words, 'left');
  assert.equal(P.readPicture('caption').words, 'caption');
  assert.equal(P.readPicture('left|left').place, 'left');
  assert.equal(P.writePicture({ words: 'a | b]]', caption: false, place: null, width: null, height: null }), 'a b');
});
test('pictures are found on a line however they are written', () => {
  const line = '![[Assets/a b.jpg|One|caption]] ![two|center|90](<c d.png>) and ![](https://x.example/p_(1).png "T")';
  const all = P.picturesIn(line);
  assert.deepEqual(all.map((p) => [p.target, p.wiki, p.look.words, p.look.width]), [['Assets/a b.jpg', true, 'One', null], ['c d.png', false, 'two', 90], ['https://x.example/p_(1).png', false, '', null]]);
  assert.equal(P.pictureText(all[0]), '![[Assets/a b.jpg|One|caption]]');
  assert.equal(P.pictureText(all[1]), '![two|center|90](<c d.png>)');
  assert.equal(P.onlyPictures(line, () => true), null);
  assert.equal(P.onlyPictures('![[a.png]]  ![[b.png|40]] ', () => true).length, 2);
  assert.equal(P.onlyPictures('![[a.png]] ![[Note]]', (t) => t.endsWith('.png')), null);
});
test('a changed picture is named after the first, which can be found again', () => {
  assert.equal(P.madeName('Roaster.jpg', 'cropped', '.jpg'), 'Roaster (cropped).jpg');
  assert.equal(P.madeName('Roaster (cropped).jpg', 'marked', '.jpg'), 'Roaster (cropped) (marked).jpg');
  assert.equal(P.madeName('Roaster (cropped).jpg', 'cropped', '.jpg'), 'Roaster (cropped).jpg');
  assert.equal(P.madeName('Photo 12.png', 'cropped', '.png'), 'Photo 12 (cropped).png');
  assert.equal(P.madeFrom('Roaster (cropped).jpg'), 'Roaster.jpg');
  assert.equal(P.madeFrom('Roaster (cropped) (marked) 2.jpg'), 'Roaster.jpg');
  assert.equal(P.madeFrom('Roaster.jpg'), null);
});
