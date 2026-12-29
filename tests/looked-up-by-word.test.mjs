// node --test tests/looked-up-by-word.test.mjs — tasks that are one, and notes that name a project, are looked up by their
// words and not by comparing everything with everything. The answers are the ones comparing everything gives.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const [{ mergeGroups }, { lineKeyOf, stepKeyOf, isSameKey, isNearKey }, { computeRelations }] = await Promise.all(['src/shared/unified-tasks.ts', 'src/shared/one-task.ts', 'src/shared/relations.ts'].map((f) => load(f)));
/** The same numbers every time. */
const dice = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

test('tasks that are one are found the same as by comparing every pair', () => {
  const starts = ['Ring the plumber', 'Ring the plumber about the tap', 'Ring the plumber about the tap in March', 'Order the tiles', 'Order the tiles for the hall', 'Paint', 'Paint the fence', 'Paint the', 'Book a van', 'Order', ''];
  for (let seed = 1; seed <= 60; seed++) {
    const d = dice(seed); const pick = (of) => of[Math.floor(d() * of.length)];
    const rows = Array.from({ length: 40 }, (_, n) => {
      const project = pick([null, null, 'Shed.md', 'Hall.md']);
      const words = `${pick(starts)}${pick(['', '', ' today', ' and wait'])}`;
      return { n, words, text: words, owner: pick(['', '', '', 'Mia Tran', 'Mia']), due: null, done: d() < 0.15, ...(d() < 0.1 && { reminder: true }), project, projectName: project, home: null, source: { kind: project && d() < 0.6 ? 'project' : 'line' } };
    });
    const keys = rows.map((r) => ({ line: lineKeyOf(r.words), step: stepKeyOf({ what: r.words, ...(r.owner && { who: r.owner }) }) }));
    const one = (a, b) => {
      const [x, y] = [keys[a.n], keys[b.n]];
      if (!x.line || !y.line || a.done || b.done || a.reminder || b.reminder) return false;
      if (a.project && b.project ? a.project !== b.project : !!a.project === !!b.project || (a.project ? a : b).source.kind !== 'project') return false;
      return isSameKey(x.step, y.line) || isSameKey(y.step, x.line) || isNearKey(x.step, y.line) || isNearKey(y.step, x.line);
    };
    const used = new Set(); const want = [];
    for (const a of rows) {
      if (used.has(a.n)) continue;
      used.add(a.n); const group = [a];
      for (const b of rows) if (b.n > a.n && !used.has(b.n) && group.some((g) => one(g, b))) { used.add(b.n); group.push(b); }
      want.push(group.map((r) => r.n));
    }
    assert.deepEqual(mergeGroups(rows).map((g) => g.map((r) => r.n)), want, `with numbers ${seed}`);
  }
});

test('a project is found in a note by its name, its short name and its folder’s name, among many alike', () => {
  const project = (n, aliases) => ({ path: `Projects/New kettle ${n}.md`, label: `New kettle ${n}`, title: `New kettle ${n}`, content: `# New kettle ${n}\n`, props: { type: 'project' }, tags: [], links: [], ...(aliases && { aliases }) });
  const note = (n, content) => ({ path: `Notes/${n}.md`, label: n, title: n, content, props: {}, tags: [], links: [] });
  const notes = [...Array.from({ length: 40 }, (_, i) => project(i + 1)), project(99, ['The Tessaly job']), note('One', 'We looked at New kettle 7 again.'), note('Two', 'Nothing about any kettle, new or old.'), note('Three', 'The Tessaly job comes first, then New kettle 12.')];
  const got = computeRelations(notes).relations.filter((r) => r.kinds.includes('mentions')).map((r) => `${r.source.slice(6, -3)} > ${r.target.slice(9, -3)}`);
  assert.deepEqual(got, ['One > New kettle 7', 'Three > New kettle 12', 'Three > New kettle 99']);
});
