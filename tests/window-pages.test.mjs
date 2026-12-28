// node --test tests/window-pages.test.mjs — every page of the app opened by its name in the line, in a small, a middling
// and a wide window, by day and by night, and read the way a person would: nothing past its edge, cut off, too faint, on
// top of something else, without a name or too small to press, no raw data shown as words, one title, and nothing gone
// wrong underneath.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { load } from './desk-load.mjs';
import { openWindow, wait } from './window-kit.mjs';

const SIZES = [[1000, 760, false], [1440, 900, true], [2560, 1440, false]];
let w;
let places;
before(async () => {
  ({ PLACES: places } = await load('src/renderer/src/desk/line/places.ts'));
  w = await openWindow();
}, { timeout: 200000 });
after(() => w?.close());

/** Every size and both lights: what is wrong, said with where. */
async function look(name) {
  const wrong = [];
  for (const [width, height, night] of SIZES) {
    await w.size(width, height);
    await w.dark(night);
    await wait(120);
    for (const fault of await w.lint()) wrong.push(`${name} at ${width}${night ? ' by night' : ''}: ${fault}`);
  }
  return wrong;
}

test('every page opens from the line by its own name, with nothing wrong on it', { timeout: 280000 }, async () => {
  const wrong = [];
  for (const [id, name] of places) {
    const before = await w.title();
    await w.go(name, 700);
    const errors = await w.errors();
    if (errors.length) wrong.push(`${name}: ${errors[0].slice(0, 300)}`);
    // What is in front is that page: its own title, or a slip of its own (Find asks what to look for).
    const said = `${await w.title()} ${await w.ev(`document.querySelector('.d-slip, [role=dialog]')?.innerText?.slice(0, 80) ?? ''`)}`;
    if (!said.trim()) wrong.push(`${name} (${id}): opened with no title`);
    const slip = await w.ev(`!!document.querySelector('.d-slip, [role=dialog]')`);
    if (!slip && (await w.title()) === before && !said.includes(name)) wrong.push(`${name} (${id}): never opened, ${before} is still in front`);
    wrong.push(...(await look(name)));
    await w.key('Escape');
    // With the assistant in front the line asks it, so it is put away before the next page is asked for.
    if (id === 'ask') await w.key('Control+w');
  }
  assert.deepEqual(wrong, []);
});

test('a note, a project, a person, a canvas and a table of notes are drawn right too', { timeout: 120000 }, async () => {
  const wrong = [];
  const some = [...new Set(w.files().filter((f) => /\.(md|canvas|view)$/.test(f) && !/^\./.test(f)))];
  const pick = (re) => some.find((f) => re.test(f));
  for (const rel of [pick(/Harbourline Cart Fix\.md$/), pick(/^People\/.*\.md$/), pick(/Kickoff\.md$/), pick(/\.canvas$/), pick(/\.view$/)].filter(Boolean)) {
    const name = rel.split('/').pop().replace(/\.(md|canvas|view)$/, '');
    await w.go(name, 900);
    const errors = await w.errors();
    if (errors.length) wrong.push(`${name}: ${errors[0].slice(0, 300)}`);
    wrong.push(...(await look(name)));
  }
  assert.deepEqual(wrong, []);
});
