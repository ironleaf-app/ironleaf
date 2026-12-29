// node --test tests/then-now.test.mjs — a project's plan as first agreed against the plan today.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { planOnly, thenAndNow } = await load('src/shared/then-now.ts');
const day = (iso, h = 10) => Date.parse(`${iso}T${String(h).padStart(2, '0')}:00:00`);
const plan = (steps, { due = '2026-12-04', dates = [] } = {}) => `---\ntype: project\nstatus: active\ndue: ${due}\n---\n# Lane cafe\n\n## What's next\n${steps.map((s) => `- [${s.startsWith('x ') ? 'x' : ' '}] ${s.replace(/^x /, '')}`).join('\n')}\n\n## Key dates\n${dates.map((d) => `- ${d}`).join('\n')}\n`;
const FIRST = ['Order the counter', 'Paint the front ⏱ 3h', 'Fit the sink 📅 2026-11-20', 'Print the menus'];
const copies = [
  { at: day('2026-11-01'), text: plan(['Order the counter']) },
  { at: day('2026-11-03', 9), text: plan(FIRST.slice(0, 3)) },
  { at: day('2026-11-03', 15), text: plan(FIRST) },
  { at: day('2026-11-12'), text: plan([...FIRST, 'Put a ramp at the door']) },
];
const NOW = plan(['x Order the counter', 'Paint the front ⏱ 6h', 'Fit the sink 📅 2026-12-02', 'Put a ramp at the door', 'Hang the sign outside'], { due: '2026-12-20' });
const MEETS = [
  { path: 'M/Site.md', title: 'Site meeting', day: '2026-11-11', lines: [{ line: 5, text: '- [ ] Put a ramp at the front door — Tom' }, { line: 9, text: 'We agreed the lane cafe finishes on 20 December.' }] },
  { path: 'M/Later.md', title: 'Later', day: '2026-12-10', lines: [{ line: 3, text: 'The ramp at the door looks good.' }] },
];
const of = (r) => r.changes.map((c) => [c.is, c.what, c.day, c.by?.title ?? null]);

test('the first day it was a plan is the one it is held against; each change has its day and the meeting that says it', () => {
  const r = thenAndNow(copies, NOW, MEETS, { today: '2026-11-25' });
  assert.equal(r.from, '2026-11-03');
  assert.deepEqual([r.then.steps, r.now.steps, r.kept, r.then.due, r.now.due, r.now.done], [4, 5, 3, '2026-12-04', '2026-12-20', 1]);
  assert.deepEqual(of(r), [
    ['moved', 'The last day', '2026-11-25', 'Site meeting'],
    ['moved', 'Fit the sink', '2026-11-25', null],
    ['added', 'Put a ramp at the door', '2026-11-12', 'Site meeting'],
    ['added', 'Hang the sign outside', '2026-11-25', null],
    ['grew', 'Paint the front', '2026-11-25', null],
    ['out', 'Print the menus', '2026-11-25', null],
  ]);
  assert.equal(r.changes[2].by.line, 5);
  assert.deepEqual([r.changes[4].was, r.changes[4].now], [180, 360]);
  assert.deepEqual(r.days, ['2026-11-03', '2026-11-12']);
});

test('any other day it changed can be looked from', () => {
  const r = thenAndNow(copies, NOW, MEETS, { today: '2026-11-25', from: '2026-11-12' });
  assert.equal(r.from, '2026-11-12');
  assert.ok(!r.changes.some((c) => /ramp/.test(c.what)));
});

test('a step put in other words is the same step, and one finished and cleared away was not taken out', () => {
  const r = thenAndNow([{ at: day('2026-11-03'), text: plan(['Order the counter top', 'Fit the sink', 'Book the plumber']) }, { at: day('2026-11-08'), text: plan(['Order the counter top', 'x Fit the sink', 'Book the plumber']) }], plan(['Order the big counter top', 'Book the plumber'], { due: '2026-12-05' }), [], { today: '2026-11-25' });
  assert.deepEqual(of(r).map((x) => x[1]), ['The last day']);
});

test('no plan, or none of it changed: nothing is said', () => {
  assert.equal(thenAndNow(copies.slice(0, 1), NOW, [], { today: '2026-11-25' }), null);
  assert.equal(thenAndNow([{ at: day('2026-11-03'), text: plan(FIRST) }], plan(FIRST), [], { today: '2026-11-25' }), null);
  assert.equal(thenAndNow([{ at: day('2026-11-25'), text: plan(FIRST) }], NOW, [], { today: '2026-11-25' }), null, 'made today');
});

test('what is kept of a day is the plan alone, and it is read back the same', () => {
  const full = plan([...FIRST, 'x Hang the sign', 'Send [[Tom Bradley|Tom]] the key ⏱ 90m'], { dates: ['2026-11-28: Counter comes', '3 Dec 2026 · Open the door'] }) + '\n## Notes\n\nNothing of this is kept.\n';
  const kept = planOnly(full);
  assert.doesNotMatch(kept, /Nothing of this/);
  assert.equal(planOnly(kept), kept);
  assert.match(kept, /- \[x\] Hang the sign\n- \[ \] Send Tom the key ⏱ 90m/);
  const at = [{ at: day('2026-11-03'), text: full }];
  const said = (of) => thenAndNow(of, NOW, [], { today: '2026-11-25' });
  assert.deepEqual(said([{ ...at[0], text: kept }]), said(at));
});
