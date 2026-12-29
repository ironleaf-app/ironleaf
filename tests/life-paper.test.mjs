// node --test tests/life-paper.test.mjs — a paper for each part of life: a project's own comes before its area's, the
// colours a page wears are the page's alone, every look stays easy to read on it, and the choice is kept in the areas file.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const [P, L, A] = await Promise.all(['src/shared/life-paper.ts', 'src/shared/looks.ts', 'src/shared/areas.ts'].map((f) => load(f)));
const project = (path, look) => ({ path, props: { type: 'project', ...(look ? { look } : {}) } });

test('a project wears its own, what lies in its folder too, and everything else its area’s', () => {
  const owners = P.ownedPapers([project('Projects/Boat/Boat.md', 'harbour'), project('Projects/Boat/Sails/Sails.md', 'dusk'), project('Projects/Shed/Shed.md'), { path: 'Notes/A.md', props: { look: 'dusk' } }]);
  assert.equal(P.lookAt('Projects/Boat/Boat.md', owners, { look: 'library' }), 'harbour');
  assert.equal(P.lookAt('Projects/Boat/Paint.md', owners, undefined), 'harbour');
  assert.equal(P.lookAt('Projects/Boat/Sails/Cloth.md', owners, undefined), 'dusk', 'the nearest project says');
  assert.equal(P.lookAt('Projects/Boathouse.md', owners, { look: 'library' }), 'library');
  assert.equal(P.lookAt('Projects/Shed/Shed.md', owners, undefined), undefined);
  assert.equal(P.lookAt('Notes/A.md', owners, undefined), undefined, 'only a project owns one');
});
test('the desk, the shadow a page throws and its grain are never the page’s to change', () => {
  for (const look of L.LOOKS) for (const dark of [false, true]) {
    const worn = P.pageColours(look.parts, dark);
    assert.ok(worn['--sheet'] && worn['--ink'] && worn['--leaf'], look.id);
    assert.deepEqual(Object.keys(worn).filter((k) => /^--(desk|lift|grain)/.test(k)), []);
  }
});
test('the choice is kept with the area, and something that is no look is left out', () => {
  const set = A.changeArea(A.defaultConfig(), 'home', { look: 'harbour' });
  const { config } = A.readAreas(A.writeAreas(set));
  assert.equal(config.areas.find((a) => a.id === 'home').look, 'harbour');
  const off = A.readAreas(A.writeAreas(A.changeArea(config, 'home', { look: undefined }))).config;
  assert.equal(off.areas.find((a) => a.id === 'home').look, undefined);
  assert.equal(A.cleanLook('../../etc'), undefined);
});
