// node --test tests/again-draft.test.mjs — the update written on the day: filled from the week, put the way the last ones were.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const A = await load('src/shared/again/index.ts');
const one = (day, done, next, extra = '') => ({ path: `Updates/Lane cafe update ${day}.md`, title: `Lane cafe update ${day}`, day, text: `# Lane cafe update ${day}\n\nHi all,\n\n## Done this week\n\n${done}\n\n## Next week\n\n${next}\n${extra}` });
const LAST = [
  one('2026-12-04', '- Painted the back wall.\n- Ordered the tiles.', '- Fit the sink.'),
  one('2026-12-11', '- Fitted the sink.\n- Sent the menus to the printer.', '- Hang the sign.\n- Choose the floor.'),
  one('2026-12-18', '- Hung the sign.', '- Choose the floor.', '\n## Risks\n\n- The floor is still not chosen.\n'),
];
const begun = () => A.beginNext({ next: '2026-12-24' }, LAST);
const week = (more) => ({ done: [], moved: [], next: [], risks: [], decided: [], ...more });

test('an update is known by its name or by its parts; a meeting is not one', () => {
  assert.equal(A.isUpdate('Lane cafe update', LAST[2].text), true);
  assert.equal(A.isUpdate('Friday note', LAST[2].text), true);
  assert.equal(A.isUpdate('Crew meeting', '# Crew\n\n## Agenda\n\n## Next steps\n'), false);
  assert.deepEqual(['Done this week', 'Next week', 'Blockers', 'What changed', 'Decisions', 'What’s next', '🚧 Risks', 'Weather'].map(A.kindOf), ['done', 'next', 'risks', 'moved', 'decided', 'next', 'risks', null]);
});

test('each part is filled from the week the way the last ones were put, and the greeting is kept', () => {
  const d = A.fillUpdate(begun(), LAST, week({ done: [{ words: 'Choose the floor' }, { words: 'Pay the deposit' }, { words: 'Plan the opening' }], next: [{ words: 'Print the price list' }] }));
  assert.match(d.text, /^# Lane cafe update 2026-12-24\n[\s\S]*Hi all,\n\n## Done this week\n\n- Chose the floor\.\n- Paid the deposit\.\n- Planned the opening\.\n\n## Next week\n\n- Print the price list\.\n/);
  assert.deepEqual(d.put, { done: 3, moved: 0, next: 1, risks: 0, decided: 0 });
});

test('somebody who writes "We have hung the sign" is told what was done, not told to do it', () => {
  const all = [one('2026-12-11', '- We have fitted the sink.\n- We have sent the menus out.', '- We will hang the sign.'), one('2026-12-18', '- We have hung the sign.', '- We will choose the floor.')];
  const d = A.fillUpdate(A.beginNext({ next: '2026-12-24' }, all), all, week({ done: [{ words: 'Choose the floor' }] }));
  assert.match(d.text, /## Done this week\n\n- Chose the floor\.\n/);
});

test('what it has no part for goes to the nearest one, and a week with more than they ever tell says how many more', () => {
  const risky = [...LAST.slice(0, 2).map((n) => ({ ...n, text: `${n.text}\n## Risks\n\n- None.\n` })), LAST[2]];
  const d = A.fillUpdate(A.beginNext({ next: '2026-12-24' }, risky), risky, week({ moved: [{ words: 'The last day moved from 20 Jan to 3 Feb' }], done: Array.from({ length: 9 }, (_, i) => ({ words: `Label shelf ${i + 1}` })) }));
  assert.match(d.text, /## Risks\n\n- The last day moved from 20 Jan to 3 Feb\.\n/);
  assert.match(d.text, /- Labelled shelf 4\.\n- And 5 more\.\n/);
});

test('more than one project: each line says which, the way they always have', () => {
  const by = (d, x) => one(d, x, '- **Yard:** Sweep it');
  const all = [by('2026-12-04', '- **Lane cafe:** Paint is on\n- **Yard:** Swept'), by('2026-12-11', '* **Lane cafe:** Sink is in'), by('2026-12-18', '* **Yard:** Gate is up')];
  const d = A.fillUpdate(A.beginNext({ next: '2026-12-24' }, all), all, week({ done: [{ words: 'Fit the lamp', project: 'Lane cafe' }, { words: 'Mend the gate', project: 'Yard' }] }));
  assert.match(d.text, /\n\* \*\*Lane cafe:\*\* Fit the lamp\n\* \*\*Yard:\*\* Mend the gate\n/);
});

test('the AI puts it line by line: a line that changes a fact stays as drafted, and the rest still go in', () => {
  const draft = '---\ntype: note\n---\n\n# Lane cafe update 24 Dec\n\nHi all,\n\n## Done this week\n\n- Fitted 3 lamps.\n- **Yard:** Swept it.\n- And 4 more.\n\n## Next week\n\n- [ ] Hang the sign with Dana.\n';
  const ask = A.voiceAsk(draft, LAST);
  assert.match(ask, /\n## Done this week\n\n1\| Fitted 3 lamps\.\n2\| Swept it\.\n- And 4 more\.\n\n## Next week\n\n3\| Hang the sign with Dana\.$/, 'only the lines that are its to put');
  assert.doesNotMatch(ask, /type: note|\| Hi all/);
  const put = (n, words) => A.readVoice(`${n}| ${words}`, draft, LAST, ['Dana', 'Ola']);
  const all = A.readVoice('1| All 3 lamps fitted.\n2| Swept it.\n3| - Hanging the sign with Dana.', draft, LAST, ['Dana', 'Ola']);
  assert.deepEqual(all, { put: 2, kept: 0, text: draft.replace('Fitted 3 lamps.', 'All 3 lamps fitted.').replace('Hang the sign', 'Hanging the sign') });
  assert.deepEqual(A.readVoice('1| All 3 lamps fitted.\n3| Hang the sign with Ola.', draft, LAST, ['Dana', 'Ola']), { put: 1, kept: 1, text: draft.replace('Fitted 3 lamps.', 'All 3 lamps fitted.') });
  for (const [n, words, why] of [
    [1, 'Fitted 4 lamps.', 'a number changed'],
    [1, 'Fitted 3 lamps on Friday.', 'a day it was never given'],
    [1, 'Fitted two of the 3 lamps.', 'a count it was never given'],
    [1, 'Not fitted the 3 lamps.', 'done turned to not done'],
    [1, 'Fitted 3 lamps because the shop was dark.', 'a reason'],
    [1, 'Fitted 3 lamps, great progress.', 'an opinion'],
    [1, 'Fitted 3 lamps over the counter and the window.', 'things it never said'],
    [1, 'Fitted 3 lamps for Marlow.', 'a name nobody is known by'],
    [3, 'Hang the sign.', 'somebody left out'],
    [3, 'Hang the sign with Dana and Ola.', 'somebody the line does not name'],
  ]) assert.deepEqual(put(n, words), { put: 0, kept: 1, text: draft }, why);
  assert.equal(put(1, 'Fitted 3 lamps.').text, draft);
  const due = draft.replace('Hang the sign with Dana.', 'Hang the sign with Dana, which was due Fri 4 Dec.');
  assert.equal(A.readVoice('3| We will hang the sign with Dana, which was due Friday 4 December.', due, LAST, ['Dana']).put, 1, 'the same day, written out');
  assert.equal(A.readVoice('Good week. Here is your update.', draft, LAST), null, 'it never answered');
  assert.equal(A.readVoice('1| All 3 lamps fitted.\n9| Something else.\nGood week.', draft, LAST).text, draft.replace('Fitted 3 lamps.', 'All 3 lamps fitted.'), 'nothing is added');
});

test('nothing is asked of the AI when every line is theirs already', () => {
  assert.equal(A.voiceAsk('# Lane cafe update\n\nHi all,\n\n## Done this week\n\n- Hung the sign.\n\n## Next week\n', LAST), null);
});

test('a line of the last ones is never told again as this week’s, however often it was said; the words around the list stay', () => {
  const all = ['2026-12-04', '2026-12-11', '2026-12-18'].map((d) => one(d, 'What got finished:\n\n1. Swept the floor.\n2. Wiped the bench.', '- Order more paint.'));
  const d = A.fillUpdate(A.beginNext({ next: '2026-12-24' }, all), all, week({ done: [{ words: 'Hang the lamp' }, { words: 'Seal the bench' }] }));
  assert.match(d.text, /## Done this week\n\nWhat got finished:\n\n1\. Hung the lamp\.\n2\. Sealed the bench\.\n\n## Next week\n$/);
  assert.doesNotMatch(d.text, /Swept|Wiped|more paint/);
});

test('what was settled, told under Done, is counted as settled and put as it was said', () => {
  const d = A.fillUpdate(begun(), LAST, week({ done: [{ words: 'Pay the deposit' }], decided: [{ words: 'Open on a Saturday' }] }));
  assert.match(d.text, /- Paid the deposit\.\n- Open on a Saturday\.\n/);
  assert.deepEqual([d.put.done, d.put.decided], [1, 1]);
});

test('what is signed under the last list stays under it, and one or two over their usual length are told in full', () => {
  const all = ['2026-12-04', '2026-12-11', '2026-12-18'].map((d) => one(d, 'What got finished:\n\n- Swept.', `- Paint part ${d.slice(-2)}.\n\nThanks,`));
  const d = A.fillUpdate(A.beginNext({ next: '2026-12-24' }, all), all, week({ next: ['Fit the lamp', 'Seal the bench', 'Print the list', 'Buy the cups', 'Ring the joiner'].map((words) => ({ words })) }));
  assert.match(d.text, /What got finished:\n\n## Next week\n\n- Fit the lamp\.\n- Seal the bench\.\n- Print the list\.\n- Buy the cups\.\n- Ring the joiner\.\n\nThanks,\n$/);
});
