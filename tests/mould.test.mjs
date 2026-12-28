import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './desk-load.mjs';

const M = await load('src/shared/mould/index.ts');
const on = { today: '2026-12-28', taken: () => false, projects: 'Projects' };
const NOTE = `---
tags: [work]
---

# Moving the front desk

We move the front desk to the ground floor before the lease ends on 31 May.

## Actions

- Book the electrician — Priya — due 2027-01-12
- [x] Measure the doorway — Tom
- Tell the front desk staff

## Cost

| Item | Plan | Actual |
| --- | --- | --- |
| Joinery | $4,000 | $4,400 |
| Power | $2,500 | $2,100 |
| Paint | $600 | $580 |

It came to about what was planned. See [[#Actions]].

## Branches

- Orchard Lane: 62
- Northfield: 44
- Eastgate: 31

### What we saw

Old lines, mostly.

### What it means

- One replaces the other

\`\`\`md
## Not a heading
\`\`\`

## Odds and ends

Something nobody has a place for.
`;
const start = (text = NOTE) => M.startDraft('Work/Moving the front desk.md', text);
const go = (d, ...steps) => steps.reduce((x, s) => M.take(x, s, on) ?? assert.fail(`refused ${JSON.stringify(s)}`), d);

test('a page read and written back is the same page, to the letter', () => {
  for (const text of [NOTE, NOTE.replace(/\n/g, '\r\n'), '', 'Only words', 'Only words\n', '## One\n## Two\n\n\n', '\n\n# A\n\nb\n\n\n', '# A\n# B\n', '---\na: 1\n---\n## X\ny', '<!-- columns:2 -->\n## In\n<!-- column -->\nb\n<!-- end columns -->\n']) {
    const back = M.writePage(M.readPage(text));
    assert.equal(back.replace(/\s+$/, ''), text.replace(/\s+$/, ''));
    assert.equal(/\n$/.test(back), /\n$/.test(text));
  }
  assert.deepEqual(M.readPage(NOTE).parts.map((p) => p.id), ['actions', 'cost', 'branches', 'odds-and-ends']);
});

test('moving, naming and taking off say what they do and lose nothing', () => {
  let d = go(start(), { op: 'move', id: 'cost', before: 'actions' }, { op: 'rename', id: 'actions', title: 'To do' }, { op: 'move', id: 'actions', before: null });
  assert.deepEqual(d.page.parts.map((p) => p.title), ['Cost', 'Branches', 'Odds and ends', 'To do']);
  const text = M.draftText(d);
  assert.match(text, /See \[\[#To do\]\]/);
  assert.ok(!/\n\n\n\n/.test(text));
  assert.match(text, /staff\n$/);
  assert.deepEqual(M.lostFrom(d), []);
  d = go(d, { op: 'drop', id: 'branches' });
  assert.deepEqual(M.lostFrom(d), []);
  assert.equal(M.jobOf(d).bin.length, 1);
  assert.equal(M.take(d, { op: 'rename', id: 'gone', title: 'x' }, on), null);
});

test('a list, a table, things to do and a drawing are the same words', () => {
  const branches = M.readPage(NOTE).parts[2].body;
  const list = branches.slice(0, 5);
  const table = M.turn(list, 'table');
  assert.match(table.join('\n'), /\| What \| Notes \|\n\| --- \| --- \|\n\| Orchard Lane \| 62 \|/);
  const bars = M.turn(list, 'drawing:bars');
  assert.match(bars.join('\n'), /```figure bars\n\| What/);
  assert.equal(M.turn(bars, 'table').join('\n'), table.join('\n'));
  const cost = M.readPage(NOTE).parts[1].body;
  const said = M.turn(cost, 'bullets').join('\n');
  assert.match(said, /- \*\*Joinery\*\*: Plan \$4,000; Actual \$4,400/);
  assert.match(M.turn(said.split('\n'), 'table').join('\n'), /\| What \| Plan \| Actual \|\n.*\n\| Joinery \| \$4,000 \| \$4,400 \|/);
  assert.match(said, /It came to about/);
  assert.ok(M.turnsOf(cost).some((t) => t.to === 'drawing:variance'));
  const todo = M.readPage(NOTE).parts[0].body;
  const t = M.turn(todo, 'table').join('\n');
  assert.match(t, /\| What \| Who \| Due \| Done \|/);
  assert.match(t, /\| Book the electrician \| Priya \| 2027-01-12 \|\s+\|/);
  const back = M.turn(t.split('\n'), 'tasks').join('\n');
  assert.match(back, /- \[ \] Book the electrician — Priya — due 2027-01-12/);
  assert.match(back, /- \[x\] Measure the doorway — Tom/);
  for (const part of M.readPage(NOTE).parts) for (const { to } of M.turnsOf(part.body)) {
    const made = M.turn(part.body, to);
    assert.ok(made, `${part.title} as ${to}`);
    if (!['table', 'tasks', 'bullets', 'steps'].includes(to) && !to.startsWith('drawing')) assert.deepEqual(M.lostLines(part.body.join('\n'), [made.join('\n')]).filter((l) => !/^\|/.test(l)), [], `${part.title} as ${to}`);
  }
});

test('a page made into a project keeps every word and gains what is missing', () => {
  const d = go(start(), { op: 'whole', to: 'project' });
  const text = M.draftText(d);
  assert.match(text, /^---\ntype: project\ntags: \[work\]\nstatus: planning\n---/);
  assert.deepEqual(d.page.parts.map((p) => p.title), ['Summary', 'What’s next', 'Key dates', 'People', 'Risks and issues', 'Budget', 'Decisions', 'Branches', 'Odds and ends', 'Updates']);
  assert.match(text, /## Summary\n\nWe move the front desk/);
  assert.match(text, /- \[ \] Tell the front desk staff/);
  assert.match(text, /See \[\[#What’s next\]\]/);
  assert.ok(!/What might happen|Work starts/.test(text), 'nothing made up goes into somebody’s project');
  assert.deepEqual(M.lostFrom(d).filter((l) => !/^## /.test(l)), []);
  for (const w of M.WHOLES) assert.deepEqual(M.lostFrom(go(start(), { op: 'whole', to: w.id })).filter((l) => !/^## /.test(l)), [], w.id);
});

test('every ready part is found again by its own name, and every one holds something', () => {
  for (const p of M.READY_PARTS) {
    assert.equal(M.partNamed(p.title)?.id, p.id, p.title);
    const body = p.body('2026-12-28');
    assert.ok(body.trim(), p.id);
    assert.ok(!/undefined|NaN/.test(body), p.id);
    assert.ok(!/—/.test(p.say), p.id);
  }
});

test('parts go to notes of their own, to other notes, and come in from them', () => {
  let d = go(start(), { op: 'own', id: 'branches' }, { op: 'send', id: 'cost', to: 'Work/Money.md', text: '# Money\n\n## Cost\n\nLast year it was less.\n' });
  const job = M.jobOf(d);
  assert.deepEqual(job.files.map((f) => f.path).sort(), ['Work/Branches.md', 'Work/Money.md', 'Work/Moving the front desk.md']);
  assert.match(d.others['Work/Money.md'].text, /Last year it was less\.\n\n\| Item \| Plan/);
  assert.match(d.others['Work/Branches.md'].text, /^# Branches\n\n- Orchard Lane: 62/);
  assert.match(d.others['Work/Branches.md'].text, /\n## What we saw\n/);
  assert.match(M.draftText(d), /\[\[Branches\]\]/);
  assert.deepEqual(M.lostFrom(d), []);
  assert.equal(M.jobSays(job), '1 note made, 1 other note added to');
  d = go(start(), { op: 'bring', from: 'Work/Money.md', title: 'Money', text: '---\na: 1\n---\n# Money\n\nLead.\n\n## Cost\n\nLess.\n', before: 'actions' });
  assert.match(M.draftText(d), /## Money\n\nLead\.\n\n### Cost\n\nLess\.\n\nFrom \[\[Money\]\]\.\n\n## Actions/);
  d = go(start(), { op: 'own', id: 'odds-and-ends', project: true });
  assert.match(d.others['Projects/Odds and ends/Odds and ends.md'].text, /^---\ntype: project\nstatus: planning\n---\n\n## Summary\n\nSomething nobody/);
  d = go(start(), { op: 'scatter' });
  assert.equal(M.jobOf(d).files.length, 5);
  assert.deepEqual(M.lostFrom(d).filter((l) => !/\[\[#/.test(l)), []);
});

test('smaller sections stand up as parts and go back under', () => {
  let d = go(start(), { op: 'apart', id: 'branches' });
  assert.deepEqual(d.page.parts.map((p) => p.title), ['Actions', 'Cost', 'Branches', 'What we saw', 'What it means', 'Odds and ends']);
  assert.match(M.draftText(d), /```md\n## Not a heading\n```/);
  d = go(d, { op: 'under', id: 'what-we-saw' }, { op: 'under', id: 'what-it-means' });
  assert.equal(M.draftText(d).replace(/\n+/g, '\n'), NOTE.replace(/\n+/g, '\n'));
});

test('set out like another page: its headings and columns, none of its words', () => {
  const model = '# Theirs\n\n## Cost\n\nSecret words\n\n## Risks\n\n| Risk | Owner |\n| --- | --- |\n| Private | Nobody |\n\n## To do\n\n- [ ] Private too\n';
  const d = go(start(), { op: 'like', text: model });
  assert.deepEqual(d.page.parts.map((p) => p.title), ['Cost', 'Risks', 'To do', 'Branches', 'Odds and ends']);
  const text = M.draftText(d);
  assert.ok(!/Private|Secret/.test(text));
  assert.match(text, /\| Risk \| Owner \|\n\| --- \| --- \|\n\|  \|  \|/);
});

test('an AI answers with steps; what the page does not say is left out', () => {
  const ask = M.pageOutline(start());
  assert.match(ask, /\[id cost\] Cost \(table of 3 rows; can be turned into: /);
  const told = M.readSteps('Here you go:\n```json\n{"say":"Cost first — as asked","steps":[{"op":"move","id":"cost","before":"actions"},{"op":"new","title":"Savings","text":"We save $90,000","before":null},{"op":"turn","id":"Branches","to":"drawing:bars"},{"op":"turn","id":"actions","to":"drawing:rack"},{"op":"write","id":"odds-and-ends","text":"## Odds and ends\\nSomething with no place yet."},{"op":"explode"}]}\n```', start(), on);
  assert.equal(told.steps.length, 3);
  assert.equal(told.dropped, 3);
  // Some of it couldn't be done, so it is told what was, not what the AI says it did.
  assert.equal(told.say, 'Cost moved; Branches as bars; Odds and ends written again.');
  assert.equal(told.why.length, 3);
  assert.match(told.why.join('\n'), /doesn’t hold 90000/);
  assert.equal(M.readSteps('{"say":"Cost first \u2014 as asked","steps":[{"op":"move","id":"cost","before":"actions"}]}', start(), on).say, 'Cost first, as asked');
  assert.equal(told.draft.page.parts[0].title, 'Cost');
  assert.match(M.draftText(told.draft), /## Odds and ends\n\nSomething with no place yet\./);
  assert.ok(M.lostFrom(told.draft).includes('Something nobody has a place for.'));
  assert.equal(M.readSteps('no idea', start(), on), null);
});

test('a look over a page says what is plainly so, and one press puts each right without losing a word', () => {
  const text = `**Why**

The lease ends in May.

**What it costs**

About a week of work.

## Next steps

- Ring the supplier
- Book the van

## Risks

## Summary

One network for every branch.

## Next steps

- Order the parts
- 
`;
  const draft = M.startDraft('Notes/Move.md', text);
  const finds = M.lookOver(draft.page);
  const says = finds.map((f) => f.say);
  for (const s of ['2 bold lines stand in for headings', '“Risks” has nothing in it', 'Nothing in “Next steps” can be ticked off', '“Summary” comes third', 'Two parts are called “Next steps”']) assert.ok(says.includes(s), `${s}: ${says}`);
  const on = { today: '2026-12-28', taken: () => false, projects: 'Projects' };
  // Each on its own, from the page as it stands.
  for (const f of finds) {
    const after = f.steps.reduce((d, s) => d && M.take(d, s, on), draft);
    assert.ok(after, `${f.say}: it can be done`);
    assert.deepEqual(M.lostFrom(after), [], `${f.say}: no word is lost`);
  }
  // And all of them, one after another, until there is nothing left to say.
  let d = draft;
  for (let n = 0; n < 20 && M.lookOver(d.page).length; n++) d = M.lookOver(d.page)[0].steps.reduce((x, s) => M.take(x, s, on), d);
  assert.deepEqual(M.lookOver(d.page).map((f) => f.say), []);
  assert.deepEqual(M.lostFrom(d), []);
  const out = M.draftText(d);
  assert.match(out, /^## Summary[\s\S]*## Why[\s\S]*## What it costs/);
  assert.equal(out.match(/## Next steps/g).length, 1);
  assert.ok(out.includes('- [ ] Order the parts'));
});

test('a page that is in good order is left alone', () => {
  const page = M.readPage('---\ntype: note\n---\n\nA short opening.\n\n## Plan\n\nTwo lines of it.\n\n## Next\n\n- [ ] Ring the supplier\n');
  assert.deepEqual(M.lookOver(page), []);
  assert.deepEqual(M.lookOver(M.readPage('')), []);
  assert.deepEqual(M.lookOver(M.readPage('```\n**Not a heading**\n\n**Nor this**\n\nwords\n```\n')), []);
});

test('what is written elsewhere while a page is being arranged is still there when it is kept', () => {
  const on = { today: '2026-12-28', taken: () => false, projects: 'Projects' };
  const was = '## Plan\n\nOne.\nTwo.\nThree.\n\n## Next\n\n- [ ] Ring\n';
  const wrote = M.based(M.startDraft('Notes/A.md', was), { op: 'write', id: 'plan', text: 'One, and more.\nTwo.\nThree.' });
  assert.equal(wrote.over, 'One.\nTwo.\nThree.');
  const far = M.draftText(M.take(M.startDraft('Notes/A.md', was.replace('Three.', 'Three.\nFour, from the other computer.')), wrote, on));
  assert.ok(far.includes('One, and more.') && far.includes('Four, from the other computer.'));
  // The same line changed in both places: neither is thrown away.
  const same = M.draftText(M.take(M.startDraft('Notes/A.md', was.replace('One.', 'One, said otherwise.')), wrote, on));
  assert.ok(same.includes('One, said otherwise.') && same.includes('One, and more.'));
});

test('a long paragraph is broken up with not a word changed, and a list, a table and code are left as they are', () => {
  const s = 'A sentence that has a few more words in it than it needs to have. ';
  const text = `## Walk round\n\n${s.repeat(12).trim()}\n\n- ${s.repeat(12).trim()}\n\n\`\`\`\n${s.repeat(12)}\n\`\`\`\n`;
  const d = M.startDraft('Notes/A.md', text);
  const [find] = M.lookOver(d.page);
  assert.match(find.say, /runs to \d+ words/);
  const out = M.draftText(M.take(d, find.steps[0], { today: '2026-12-28', taken: () => false, projects: 'Projects' }));
  assert.equal(out.replace(/\s+/g, ' '), text.replace(/\s+/g, ' '));
  assert.ok(out.split('\n').filter((l) => l.startsWith('A sentence')).length > 4);
  assert.deepEqual(M.lookOver(M.readPage(out)), []);
});
