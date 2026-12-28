// node --test tests/rule-clock.test.mjs — rules that run on a schedule or when a day comes (src/shared/rule-clock.ts,
// src/main/rules.ts). A made-up vault in memory and a clock moved by hand.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { load } from './desk-load.mjs';

const work = mkdtempSync(path.join(tmpdir(), 'nv-clock-'));
after(() => rmSync(work, { recursive: true, force: true }));
const M = await load('src/main/rules.ts');
const C = await load('src/shared/rule-clock.ts');
const { textVersion } = await load('src/shared/project-file.ts');
const { readProps } = await load('src/shared/frontmatter.ts');
const at = (iso) => new Date(iso).getTime();

function vault(notes, rules, start) {
  const disk = new Map(Object.entries(notes));
  const dir = mkdtempSync(path.join(work, 'v-'));
  const said = [];
  const binned = [];
  const v = { now: at(start), disk, said, binned, dir };
  const host = {
    root: () => dir,
    index: {
      content: (p) => disk.get(p),
      resolve: (n) => [...disk.keys()].find((k) => k.replace(/\.md$/i, '').toLowerCase() === n.replace(/\.md$/i, '').toLowerCase()) ?? null,
      allMeta: () => [...disk].map(([p, text]) => ({ path: p, title: p, props: readProps(text) })),
    },
    async write(rel, text, base) {
      const now = disk.get(rel);
      assert.equal(base, now === undefined ? null : textVersion(now), 'written against what was read');
      disk.set(rel, text);
    },
    openDaily: async () => 'Daily.md',
    fromTemplate: (t, title) => t.replaceAll('{{title}}', title),
    templatesFolder: () => 'Templates',
    remind: (n) => said.push(n),
    trash: async (rel) => (binned.push(rel), disk.delete(rel)),
    now: () => v.now,
  };
  v.make = () => (v.svc = new M.RulesService(host));
  v.make();
  v.to = async (iso) => ((v.now = at(iso)), v.svc.look());
  v.ready = v.svc.save({ on: true, rules }).then(() => v.svc.look());
  return v;
}

test('every Friday at 4 pm: once each Friday, never for a time before the rule was made', async () => {
  const v = vault({}, [{ id: 'w', when: 'schedule', every: 'friday', at: '16:00', then: 'make-note', noteName: 'Week ending {{date}}', noteFolder: 'Weeks' }], '2026-12-18T17:00');
  await v.ready;
  assert.equal(v.disk.size, 0, 'made at 5 pm on a Friday, so not for that one');
  assert.equal(await v.to('2026-12-25T15:59'), 0);
  assert.equal(await v.to('2026-12-25T16:00'), 1);
  assert.equal(await v.to('2026-12-25T16:01'), 0);
  assert.deepEqual([...v.disk.keys()], ['Weeks/Week ending 2026-12-25.md']);
  // The PC off for three weeks: made up once, for the last of them, with its own day.
  v.make();
  assert.equal(await v.to('2027-01-16T10:00'), 1);
  assert.deepEqual([...v.disk.keys()].at(-1), 'Weeks/Week ending 2027-01-15.md');
  const { log } = await v.svc.get();
  assert.equal(log.length, 2);
  const undone = await v.svc.undoRun(log.at(-1).id);
  assert.equal(undone.ok, true);
  assert.deepEqual(v.binned, ['Weeks/Week ending 2027-01-15.md']);
});

test('a task still open is not added again, one ticked is', async () => {
  const v = vault({ 'Jobs.md': '# Jobs\n' }, [{ id: 'd', when: 'schedule', every: 'weekday', at: '08:00', then: 'add-task', taskTarget: 'Jobs', taskText: 'Check the ovens' }], '2026-12-20T09:00');
  await v.ready;
  await v.to('2026-12-21T08:00');
  await v.to('2026-12-22T08:00');
  assert.equal(v.disk.get('Jobs.md'), '# Jobs\n- [ ] Check the ovens\n');
  v.disk.set('Jobs.md', '# Jobs\n- [x] Check the ovens ✅ 2026-12-22\n');
  await v.to('2026-12-23T08:00');
  assert.match(v.disk.get('Jobs.md'), /- \[ \] Check the ovens\n$/);
});

test('two days before the day in a note’s due: said once a note, one given its day later still counts, an old day never', async () => {
  const note = (d) => `---\ndue: ${d}\n---\n`;
  const v = vault(
    { 'Bills/Rent.md': note('2027-01-05'), 'Bills/Power.md': note('2026-12-01'), 'Other/Rego.md': note('2027-01-05'), 'Templates/Bill.md': note('2027-01-05') },
    [{ id: 'b', when: 'date-arrives', propKey: 'Due', before: 2, at: '09:00', folder: 'Bills', then: 'remind', says: '{{title}} is due {{date}}' }],
    '2026-12-27T12:00',
  );
  await v.ready;
  await v.to('2027-01-03T08:59');
  assert.equal(v.said.length, 0);
  await v.to('2027-01-03T09:00');
  await v.to('2027-01-03T09:01');
  assert.deepEqual(v.said.map((s) => [s.title, s.path]), [['Rent is due 2027-01-05', 'Bills/Rent.md']]);
  v.disk.set('Bills/Water.md', note('2027-01-05'));
  v.disk.set('Bills/Gas.md', note('2027-01-04'));
  await v.to('2027-01-03T15:00');
  assert.equal(v.said.at(-1).title, 'Water is due 2027-01-05');
  assert.equal(v.said.length, 2, 'the one whose time has gone by is left alone');
  // Off for a while: what came round is said when it is back, once.
  v.disk.set('Bills/Net.md', note('2027-01-12'));
  v.make();
  await v.to('2027-01-14T10:00');
  await v.to('2027-01-14T10:01');
  assert.equal(v.said.length, 3);
  assert.equal(v.said.at(-1).title, 'Net is due 2027-01-12');
});

test('a birthday comes round every year, the 29th of February too', () => {
  const r = { propKey: 'born', at: '09:00', yearly: true };
  const c = { from: 0, at: at('2027-05-03T09:01') };
  assert.deepEqual(C.arrivedOn(r, '1990-05-04', c, at('2027-05-04T09:00')), { day: '2027-05-04', on: '2027-05-04' });
  assert.equal(C.arrivedOn({ ...r, yearly: undefined }, '1990-05-04', c, at('2027-05-04T09:00')), null);
  assert.equal(C.arrivedOn(r, '2000-02-29', { from: 0, at: at('2027-02-27T10:00') }, at('2027-02-28T09:00'))?.day, '2027-02-28');
  assert.equal(C.arrivedOn({ ...r, before: 3 }, '1990-01-02', { from: 0, at: at('2026-12-29T10:00') }, at('2026-12-30T09:00'))?.day, '2027-01-02');
});

test('changed, switched off or read from another PC', async () => {
  const rule = { id: 'x', when: 'schedule', every: 'day', at: '07:00', then: 'remind', says: 'Open up' };
  const v = vault({}, [rule], '2026-12-27T12:00');
  await v.ready;
  await v.svc.save({ rules: [{ ...rule, at: '11:00' }] });
  assert.equal(await v.to('2026-12-27T12:01'), 0, 'moved to a time already gone by today');
  await v.svc.save({ rules: [{ ...rule, at: '11:00', enabled: false }] });
  assert.equal(await v.to('2026-12-28T12:00'), 0);
  await v.svc.save({ rules: [{ ...rule, at: '11:00' }] });
  assert.equal(await v.to('2026-12-28T12:01'), 0, 'switched on again: not for the times it was off');
  // Another PC did today's: the shared file says so.
  const file = path.join(v.dir, '.neuralvault', 'rules.json');
  const kept = JSON.parse(readFileSync(file, 'utf8'));
  kept.clock.x.at = at('2026-12-29T11:00:30');
  writeFileSync(file, JSON.stringify(kept, null, 1));
  assert.equal(await v.to('2026-12-29T11:01'), 0);
  assert.equal(await v.to('2026-12-30T11:00'), 1);
});

test('the words for a time', () => {
  assert.equal(C.everyWords({ every: 'month', on: 31, at: '' }), 'month on the last day');
  assert.equal(C.everyWords({ every: 'month', on: 22, at: '' }), 'month on the 22nd');
  assert.equal(C.timeWords('16:00'), '4 pm');
  assert.equal(C.timeWords('00:30'), '12:30 am');
  const month = { every: 'month', on: 31, at: '09:00' };
  assert.equal(C.nextTime(month, at('2027-02-01T00:00')), at('2027-02-28T09:00'));
  assert.equal(C.lastTime(month, at('2027-02-28T08:00')), at('2027-01-31T09:00'));
});

// ── A rule that came with the notes (9.0's safety check) ──
/** The same folder on a PC that keeps what it has said yes to. */
function pc(v, kept = { value: null }) {
  const told = [];
  const svc = new M.RulesService({
    root: () => v.dir,
    index: { content: (p) => v.disk.get(p), resolve: () => null, allMeta: () => [...v.disk].map(([p, text]) => ({ path: p, title: p, props: readProps(text) })) },
    write: async (rel, text) => void v.disk.set(rel, text),
    openDaily: async () => 'Daily.md',
    fromTemplate: (t) => t,
    templatesFolder: () => 'Templates',
    remind: (n) => told.push(n),
    trust: { read: async () => kept.value, write: async (t) => void (kept.value = structuredClone(t)) },
    now: () => v.now,
  });
  return { svc, told, kept };
}

test('a rule on the clock that came with the notes does nothing until it is let work on this PC', async () => {
  const v = vault({}, [], '2026-12-18T17:00');
  await v.ready;
  const file = path.join(v.dir, '.neuralvault', 'rules.json');
  const theirs = { id: 'x', when: 'schedule', every: 'day', at: '09:00', then: 'remind', says: 'Ring this number now' };
  // Written by somebody else, with a clock that says it has been due for a month.
  writeFileSync(file, JSON.stringify({ on: true, rules: [theirs], log: [], clock: { x: { as: JSON.stringify(['day', '09:00', undefined]), from: at('2026-11-01T00:00'), at: at('2026-11-01T00:00') } } }));
  const a = pc(v);
  assert.equal(await a.svc.look(), 0);
  assert.equal(await a.svc.look(), 0);
  assert.equal(a.told.length, 1, 'said once');
  assert.match(a.told[0].title, /came with these notes/);
  assert.doesNotMatch(JSON.stringify(a.told), /Ring this number/, 'and not in its words');
  assert.deepEqual((await a.svc.shown()).held, ['x']);
  // Another rule written on the page here works; the one that came is still waiting, switched off and on or not.
  const mine = { id: 'm', when: 'schedule', every: 'day', at: '10:00', then: 'remind', says: 'Water the plants' };
  await a.svc.save({ rules: [theirs, mine] }, 'person');
  await a.svc.save({ rules: [{ ...theirs, enabled: false }, mine] }, 'person');
  await a.svc.save({ rules: [theirs, mine] }, 'person');
  assert.deepEqual((await a.svc.shown()).held, ['x']);
  await a.svc.look();
  v.now = at('2026-12-19T10:30');
  assert.equal(await a.svc.look(), 1);
  assert.equal(a.told.at(-1).title, 'Water the plants');
  // Let work: from now on, with nothing made up for before.
  assert.equal((await a.svc.allow('x')).held, undefined);
  assert.equal(await a.svc.look(), 0);
  v.now = at('2026-12-20T09:30');
  assert.equal(await a.svc.look(), 1);
  assert.equal(a.told.at(-1).title, 'Ring this number now');
  assert.doesNotMatch(readFileSync(file, 'utf8'), /held/, 'what this PC said is not in the notes');
  // Started again it is remembered; the same rule saying something else waits again.
  const again = pc(v, a.kept);
  assert.equal((await again.svc.shown()).held, undefined);
  writeFileSync(file, readFileSync(file, 'utf8').replace('Ring this number now', 'Ring that number'));
  assert.deepEqual((await pc(v, a.kept).svc.shown()).held, ['x']);
});

test('a rule let work goes on working when the app renames what it is about; one that waits goes on waiting', async () => {
  const v = vault({}, [], '2026-12-18T17:00');
  await v.ready;
  const a = pc(v);
  const due = (id, propKey) => ({ id, when: 'date-arrives', propKey, at: '09:00', then: 'remind', says: '{{title}}' });
  await a.svc.save({ rules: [due('a', 'due')] }, 'person');
  writeFileSync(path.join(v.dir, '.neuralvault', 'rules.json'), JSON.stringify({ on: true, rules: [due('a', 'due'), due('b', 'due')], log: [] }));
  assert.deepEqual((await a.svc.shown()).held, ['b']);
  await a.svc.save({ rules: [due('a', 'finish by'), due('b', 'finish by')] });
  assert.deepEqual((await a.svc.shown()).held, ['b']);
});
