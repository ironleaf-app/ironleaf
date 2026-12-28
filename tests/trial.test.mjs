// node --test tests/trial.test.mjs — a project tried in pencil (src/shared/trial*.ts): the plan it reads, what follows
// what, what a change does, and that keeping it writes exactly that into the project's file.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ROOM } from './room.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-trial-'));
let T;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const from = ['trial', 'trial-effects', 'trial-say', 'trial-keep', 'trial-file', 'trial-money', 'holidays', 'project-file', 'timeline'];
  writeFileSync(entry, from.map((f) => (f === 'trial-say' ? `export { amountWords, changeWords, findings, fullBy, missedWords, newlyOff, runsOf, tryName } from` : f === 'timeline' ? 'export { isoDay, readDay } from' : 'export * from') + ` ${JSON.stringify(path.join(root, `src/shared/${f}.ts`))};`).join('\n'));
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 't.mjs'), format: 'esm' }, logLevel: 'silent' });
  T = await import(pathToFileURL(path.join(work, 't.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const FILE = `---
type: project
status: active
owner: Tom Bradley
due: 2027-01-22
---
# Bellbird Lane fit-out

## What's next

- [x] Clear the storeroom — Tom Bradley ✅ 2026-12-02
- [ ] Rough in the wiring 🆔 wiring 🛫 2026-12-14 ⏱ 24h — Dev Nair · by 2026-12-16
- [ ] Sheet the walls 🆔 walls ⛔ wiring 🛫 2026-12-17 — Tom Bradley · by 2026-12-18
- [ ] Waterproof the floor ⛔ walls — Rosa Lim 🛫 2026-12-21 📅 2026-12-22
- [ ] Hand over the keys — Sam Okafor · by Wed 20 Jan
- [ ] Choose the tap — Priya Shah

## Budget

| Item | Budget | Spent | Left |
|---|---|---|---|
| Electrician | $4,800 | $1,200 | $3,600 |
| Tiles | $5,200 | $2,150 | my guess: plenty |
| **Total** | **$10,000** | **$3,350** | **$6,650** |

## Run sheet

### Last day

- [ ] Sweep out — Sam Okafor · by 21 Jan
- [ ] Turn the power on — Dev Nair · by 21 Jan

## Key dates

| When | What | Status |
|---|---|---|
| 23 Dec 2026 | Building inspection (after: Waterproof the floor) | booked |
| 22 Jan 2027 | First class | planned |
`;
const day = (iso) => T.readDay(iso);
const TODAY = '2026-12-10';
const plan = (text = FILE, props = {}) => T.readTrialPlan(T.parseProject(text, 'Bellbird Lane fit-out.md'), day(TODAY), '', [], props);
const of = (p, what) => p.things.find((t) => t.what.startsWith(what));
const days = (p, what) => ((t) => [t.start && T.isoDay(t.start), t.day && T.isoDay(t.day)])(of(p, what));
const kept = (changes, text = FILE) => {
  const p = T.parseProject(text, 'x.md');
  const { edits, left } = T.keepEdits(p, plan(text), changes);
  const next = T.parseProject(text, 'x.md');
  for (const e of edits) T.applyProjectEdit(next, e, '10 Dec 2026');
  return { text: T.serializeProject(next, text), left, edits };
};

test('the plan is read as the project’s page reads it: bars, days, who, and what waits on what', () => {
  const p = plan();
  assert.deepEqual(days(p, 'Rough in'), ['2026-12-14', '2026-12-16']);
  assert.deepEqual(days(p, 'Waterproof'), ['2026-12-21', '2026-12-22'], 'marks after the dash count too');
  assert.equal(of(p, 'Rough in').what, 'Rough in the wiring', 'its marks are no part of its words');
  assert.equal(of(p, 'Rough in').person, 'Dev Nair');
  assert.equal(of(p, 'Rough in').minutes, 24 * 60);
  assert.deepEqual(of(p, 'Sheet').after, [of(p, 'Rough in').key]);
  assert.deepEqual(of(p, 'Building inspection').after, [of(p, 'Waterproof').key]);
  assert.equal(of(p, 'Choose the tap').day, null);
  assert.equal(of(p, 'The day it is due').day, day('2027-01-22'));
});

test('what comes after it moves with it when asked to, by the same days, and nothing else does', () => {
  const p = plan();
  const wiring = of(p, 'Rough in');
  const to = { start: wiring.start + 7, day: wiring.day + 7 };
  const alone = T.pencilled(p, T.move(p, [], wiring.key, to, 'just'));
  assert.deepEqual(days(alone, 'Sheet'), ['2026-12-17', '2026-12-18']);
  const all = T.pencilled(p, T.move(p, [], wiring.key, to, 'waits'));
  assert.deepEqual(days(all, 'Sheet'), ['2026-12-24', '2026-12-25']);
  assert.deepEqual(days(all, 'Waterproof'), ['2026-12-28', '2026-12-29'], 'and what waits on that');
  assert.deepEqual(days(all, 'Hand over'), [null, '2027-01-20'], 'nothing says this one waits');
  assert.deepEqual(days(T.pencilled(p, T.move(p, [], wiring.key, to, 'later')), 'Hand over'), [null, '2027-01-27'], 'everything later does take it');
  const back = T.move(p, T.move(p, [], wiring.key, to, 'waits'), wiring.key, { start: wiring.start, day: wiring.day }, 'waits');
  assert.deepEqual(back, [], 'put back where they were, nothing is pencilled');
});

test('losing a week moves what starts after it and lengthens what is under way', () => {
  const p = plan();
  const out = T.pencilled(p, T.slip(p, [], day('2026-12-15'), 7, false));
  assert.deepEqual(days(out, 'Rough in'), ['2026-12-14', '2026-12-23']);
  assert.deepEqual(days(out, 'Sheet'), ['2026-12-24', '2026-12-25']);
  assert.deepEqual(days(out, 'Building inspection'), [null, '2026-12-23']);
  assert.deepEqual(days(T.pencilled(p, T.slip(p, [], day('2026-12-15'), 7, true)), 'Building inspection'), [null, '2026-12-30']);
  assert.deepEqual(days(out, 'The day it is due'), [null, '2027-01-22'], 'the promise itself stays');
});

test('what it does: the finish, the money, the full days in every project, and the dates it misses', () => {
  const p = plan();
  const wiring = of(p, 'Rough in');
  let c = T.move(p, [], wiring.key, { start: wiring.start + 7, day: wiring.day + 7 }, 'waits');
  c = T.changeMoney(p, c, 'electrician', 'spent', 3200);
  const other = T.parseProject('---\ntype: project\nstatus: active\n---\n# Cold room\n\n## What\'s next\n\n- [ ] Wire the compressor 🛫 2026-12-21 — Dev · by 2026-12-23\n', 'Cold room.md');
  const shelved = T.parseProject('---\ntype: project\nstatus: on hold\n---\n# Old\n\n## What\'s next\n\n- [ ] Wire it 🛫 2026-12-14 — Dev Nair · by 2026-12-16\n', 'Old.md');
  const jobs = T.jobsElsewhere([{ path: 'c.md', project: other }, { path: 'o.md', project: shelved }], 'x.md', '', p.today);
  const e = T.effects(p, T.pencilled(p, c), jobs);
  assert.deepEqual([e.finish.was, e.finish.now].map(T.isoDay), ['2027-01-21', '2027-01-21']);
  assert.deepEqual([e.money.was, e.money.now], [6650, 4650]);
  assert.equal(e.full.was.length, 0);
  assert.deepEqual(e.full.now.map((d) => [d.person, T.isoDay(d.day)]), [['Dev Nair', '2026-12-21'], ['Dev Nair', '2026-12-22'], ['Dev Nair', '2026-12-23']], 'a first name alone is the one person with it');
  assert.equal(e.missed.now.length, 0, 'the inspection waits on the floor, so it moved too');
  const said = T.findings(e, T.pencilled(p, c));
  const alone = T.pencilled(p, T.move(p, [], of(p, 'Waterproof').key, { start: null, day: day('2026-12-24') }, 'just'));
  assert.match(T.findings(T.effects(p, alone, jobs), alone).find((f) => f.id === 'missed').words, /‘Building inspection’ is Wed 23 Dec, and ‘Waterproof the floor’, which it waits on, ends after that/);
  const past = T.pencilled(p, T.move(p, [], of(p, 'Hand over').key, { start: null, day: day('2027-01-25') }, 'just'));
  assert.match(T.findings(T.effects(p, past, jobs), past).find((f) => f.id === 'missed').words, /^‘Hand over the keys’ would no longer be done by ‘First class’, Fri 22 Jan\.$/, 'nothing says it waits, so only what changed is said');
  assert.equal(said.find((f) => f.id === 'money').now, '$4,650');
  assert.match(said.find((f) => f.id === 'off').words, /‘Sheet the walls’ ends Fri 25 Dec, Christmas Day/);
  assert.match(T.fullBy(e.full.now, p.today)[0].words, /^Mon 21 Dec to Wed 23 Dec: ‘Rough in the wiring’ against ‘Wire the compressor’ in Cold room\.$/);
});

test('kept: each day, name, length and amount is written where the project has it, and every other line is left', () => {
  const p = plan();
  let c = T.move(p, [], of(p, 'Rough in').key, { start: day('2026-12-21'), day: day('2026-12-23') }, 'waits');
  c = T.change(p, c, of(p, 'Hand over').key, { days: { start: null, day: day('2027-01-27') } });
  c = T.change(p, c, of(p, 'Hand over').key, { who: 'June Park' });
  c = T.change(p, c, of(p, 'Rough in').key, { minutes: 1200 });
  c = T.change(p, c, of(p, 'Sweep out').key, { drop: true });
  c = T.change(p, c, of(p, 'Turn the power').key, { days: { start: null, day: day('2027-01-28') } });
  c = T.change(p, c, 'due', { days: { start: null, day: day('2027-01-29') } });
  c = T.changeMoney(p, c, 'electrician', 'spent', 3200);
  c = T.changeMoney(p, c, 'tiles', 'plan', 5500);
  c = [...c, { kind: 'add', key: 'new:1', what: 'Second coat', is: 'task', who: 'Rosa Lim', start: '2027-01-04', day: '2027-01-05', minutes: null }];
  const { text, left } = kept(c);
  assert.deepEqual(left, []);
  assert.match(text, /- \[ \] Rough in the wiring 🆔 wiring 🛫 2026-12-21 ⏱ 20h — Dev Nair · by 23 Dec 2026\n/u, 'a day the file has already is written as it is there');
  assert.match(text, /Waterproof the floor ⛔ walls — Rosa Lim · by 2026-12-29 🛫 2026-12-28\n/u, 'a start written after the dash is changed there, once');
  assert.match(text, /- \[ \] Hand over the keys — June Park · by Wed 27 Jan 2027\n/, 'a day is written the way it was');
  assert.match(text, /- \[ \] Second coat 🛫 2027-01-04 — Rosa Lim · by 2027-01-05/u);
  assert.match(text, /- \[ \] Turn the power on — Dev Nair · by 28 Jan 2027\n/);
  assert.doesNotMatch(text, /Sweep out/);
  assert.match(text, /^due: "?2027-01-29"?$/m);
  assert.match(text, /\| Electrician \| \$4,800 \| \$3,200 \| \$1,600 \|/);
  assert.match(text, /\| Tiles \| \$5,500 \| \$2,150 \| my guess: plenty \|/, 'a cell that never added up is left alone');
  assert.match(text, /\| \*\*Total\*\* \| \*\*\$10,300\*\* \| \*\*\$5,350\*\* \|/);
  assert.match(text, /- \[ \] Choose the tap — Priya Shah\n/);
  // Read again, the real plan is the pencilled one.
  const want = T.pencilled(p, c).things.filter((t) => !t.isNew).map((t) => [t.what, t.start, t.day, t.who, t.minutes]);
  assert.deepEqual(plan(text).things.filter((t) => t.what !== 'Second coat').map((t) => [t.what, t.start, t.day, t.who, t.minutes]), want);
});

test('a plan that has moved on since: the pencil moves with it and says so', () => {
  const p = plan();
  const c = T.change(p, T.move(p, [], of(p, 'Rough in').key, { start: day('2026-12-21'), day: day('2026-12-23') }, 'just'), of(p, 'Sheet').key, { who: 'Ana' });
  const later = plan(FILE.replace('🛫 2026-12-14 ⏱ 24h — Dev Nair · by 2026-12-16', '🛫 2026-12-15 ⏱ 24h — Dev Nair · by 2026-12-17').replace('- [ ] Sheet', '- [x] Sheet'));
  const { changes, misfits } = T.fit(later, c);
  assert.deepEqual(changes, [{ kind: 'move', key: 'id:wiring', what: 'Rough in the wiring', was: { start: '2026-12-15', day: '2026-12-17' }, to: { start: '2026-12-22', day: '2026-12-24' } }]);
  assert.deepEqual(misfits.map((m) => m.words), ['‘Rough in the wiring’ has moved from Wed 16 Dec to Thu 17 Dec since, so its pencil moved with it, to Thu 24 Dec.', '‘Sheet the walls’ is done now.']);
  assert.deepEqual(T.fit(p, c), { changes: c, misfits: [] }, 'nothing to say while the plan is as it was');
});

test('money: a budget of its own for a table of costs, cents only where cents are written, and no table no money', () => {
  const text = '---\ntype: project\nbudget: $9,500\n---\n# Shed\n\n## money (roughly)\n\n| what | cost |\n| --- | ---: |\n| slab | about 3 grand |\n| iron | $2,140.50 |\n| timber | $1,985 |\n| bits | |\n';
  const p = plan(text, { budget: '$9,500' });
  assert.deepEqual(p.money.lines.map((l) => [l.what, l.spent]), [['iron', 2140.5], ['timber', 1985]]);
  assert.equal(T.leftOf(p.money), 9500 - 4125.5);
  assert.match(kept(T.changeMoney(p, [], 'timber', 'spent', 2400), text).text, /\| timber \| \$2,400 \|/);
  assert.equal(plan('---\ntype: project\n---\n# X\n\n## What\'s next\n\n- [ ] One\n').money, null);
});

test('money that isn’t written as an amount is said, not counted', () => {
  const m = T.readMoney(T.parseProject(FILE.replace('$2,150', 'about 2 grand').replace('$5,200', 'tba'), 'x.md'));
  assert.deepEqual(m.unread, ['Tiles']);
  assert.deepEqual(m.lines.map((l) => l.what), ['Electrician']);
});

test('a try with no name goes by its first change, and a long line by how it begins', () => {
  const p = plan(FILE.replace('Choose the tap', 'Ring Benoît Lefèvre about the slab, he said after the long weekend but which one'));
  const name = (changes) => T.tryName({ name: '', changes });
  assert.equal(name([]), 'A new try');
  assert.equal(name(T.move(p, [], of(p, 'Rough in').key, { start: day('2026-12-21'), day: day('2026-12-23') }, 'just')), 'Rough in the wiring, 7 days later');
  assert.equal(name(T.change(p, [], of(p, 'Ring').key, { who: 'Ana' })), 'Ring Benoît Lefèvre… with Ana');
  assert.equal(name(T.changeMoney(p, [], 'tiles', 'spent', 2400)), 'Tiles at 2,400');
});

test('days off: weekends, Easter and the holiday kept for one that falls on a weekend', () => {
  assert.equal(T.holidayOn(day('2027-03-26')), 'Good Friday');
  assert.equal(T.holidayOn(day('2027-03-29')), 'Easter Monday');
  assert.equal(T.holidayOn(day('2026-12-28')), 'the Boxing Day holiday');
  assert.deepEqual(['2027-12-27', '2027-12-28'].map((d) => T.holidayOn(day(d))), ['the Christmas Day holiday', 'the Boxing Day holiday']);
  assert.equal(T.isoDay(T.workingDay(day('2026-12-25'))), '2026-12-29');
});

test('what is kept on this PC is read back with care', () => {
  const c = T.move(plan(), [], 'id:wiring', { start: day('2026-12-21'), day: day('2026-12-23') }, 'waits');
  const all = { version: 1, projects: { 'Projects/X.md': [{ id: 'a1', name: 'If the electrician is late', made: '2026-12-10', changes: c }] } };
  assert.deepEqual({ ...T.cleanAllTries(JSON.parse(JSON.stringify(all))) }, all.projects, 'the same back');
  for (const bad of [null, 3, 'x', [], {}, { projects: 7 }, { projects: { a: { b: 1 } } }]) assert.deepEqual({ ...T.cleanAllTries(bad) }, {});
  const mean = T.cleanTries([{ id: '../x', changes: [] }, { id: 'ok', name: 'a\u0000b'.repeat(200), changes: [{ kind: 'move', key: 'k', what: 'w', was: { day: '2026-13-40' }, to: { day: 'javascript:1', start: 5 } }, { kind: 'money', key: 'k', what: 'w', to: Infinity }, { kind: 'eval', key: 'k', what: 'w' }, 9] }]);
  assert.equal(mean.length, 1);
  assert.equal(mean[0].name.length, 80);
  assert.deepEqual(mean[0].changes, [{ kind: 'move', key: 'k', what: 'w', was: { start: null, day: null }, to: { start: null, day: null } }]);
  assert.equal({}.polluted, undefined);
  T.cleanAllTries(JSON.parse('{"projects":{"__proto__":[{"id":"a","changes":[]}]}}'));
  assert.equal({}[0], undefined);

  // A long line's name is cut, wherever the cut falls: it is still that line after a trip through the file.
  for (let n = 150; n < 170; n++) {
    const p = plan(FILE.replace('Choose the tap', `${'x'.repeat(n)} ${'ring him again '.repeat(20)}`));
    const t = p.things.find((x) => x.what.startsWith('xxx'));
    const [kept] = T.cleanTries(JSON.parse(JSON.stringify([{ id: 'a', name: '', made: TODAY, changes: T.change(p, [], t.key, { who: 'Ana' }) }])));
    assert.deepEqual(T.fit(p, kept.changes).misfits, [], `cut near ${n}`);
  }
});

test('a line of 48,000 letters, and words meant as more than words, are read as fast and as plainly as any', () => {
  const long = 'the tiler said '.repeat(3200);
  const text = `${FILE.replace('- [ ] Choose the tap', `- [ ] ${long}\n- [ ] <img src=x onerror=alert(1)> ring ${'—'.repeat(4000)} · by 21 Dec\n- [ ] Choose the tap`)}`;
  const at = performance.now();
  const p = plan(text);
  const c = T.slip(p, [], p.today, 7, true);
  T.findings(T.effects(p, T.pencilled(p, c), []), T.pencilled(p, c));
  kept(c, text);
  assert.ok(performance.now() - at < 1500 * ROOM, `took ${Math.round(performance.now() - at)} ms`);
  assert.ok(!p.things.some((t) => /<img/.test(t.what)));
});
