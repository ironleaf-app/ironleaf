// SPDX-License-Identifier: AGPL-3.0-or-later
// Design on the notes people really have: hurried, empty, enormous, in other languages, with tables that don't add up.
// Every kind in every style, each looked over by the same check the app shows a person before they save it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './desk-load.mjs';

const P = await load('src/shared/press/index.ts');
const { brandContent } = await load('src/shared/brand-document.ts');
const story = (text, title = 'The hall this winter') => P.storyOf(brandContent({ title, text, path: 'Notes/Hall.md', kit: null, level: 'normal', drawings: {}, url: (r) => r, resolve: () => 'note' }));

const talk = (n) => Array.from({ length: n }, (_, i) => ['It rained in for an hour before anyone noticed the gutter.', 'The caretaker has the only key to the store room, which is a problem on Sundays.', 'We said we would ask two more suppliers before choosing.', 'The kettle trips the power if the heater is on as well.'][i % 4]).join(' ');
const NOTES = {
  hurried: `**Background**\n\n${talk(4)}\n\n**What people asked for**\n\n- More evenings in winter\n- \n- A ramp at the side door that is wide enough for a pram and a wheelchair to pass each other without anybody having to step onto the grass\n\n## Dates we know about\n\n| What | Start | End | Who |\n|--|--|--|--|\n| Roof looked at | 11 Jan 2027 | 15 Jan 2027 | Tom |\n| New lamps ordered and delivered to the side door, not the front | 18 Jan 2027 | 29 Jan 2027 | Priya |\n| Hall closed | 1 Feb 2027 | 26 Feb 2027 | Everyone |\n| Open evening | 6 Mar 2027 | 6 Mar 2027 | Aroha |\n\n## notes from the walk round\n\n${talk(6)}\n\n### Kitchen\n\n${talk(40)}\n\n### Side door\n\n${talk(34)}\n\n## Next steps\n\n- Ring the roofer\n\n## Costs\n\n| Thing | Low | High |\n|---|---|---|\n| Lamps | $420 | $610 |\n| Ramp | $2,300 | $3,900 |\n| Roof | $1,150 | $1,800 |\n\n## Risks\n\n## next steps\n\n1. Print the leaflet\n2. \n`,
  empty: '',
  word: 'Soon.',
  headings: '# One\n\n## Two\n\n## Three\n\n### Four\n',
  long: Array.from({ length: 24 }, (_, i) => `## Part ${i + 1} of the whole story, told slowly\n\n${talk(14)}\n\n- ${talk(1)}\n- ${talk(1)}\n`).join('\n'),
  wide: `## Figures\n\n| Branch | Jan | Feb | Mar | Apr | May | Jun | Jul | Aug | Sep | Oct | Nov |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n${['Harbour Street', 'Millbrook', 'Eastgate'].map((b, i) => `| ${b} | ${Array.from({ length: 11 }, (_, m) => (1200 + 137 * m * (i + 1)).toLocaleString('en-AU')).join(' | ')} |`).join('\n')}\n`,
  uneven: '## Table\n\n| A | B | C |\n|---|---|---|\n| only one |\n| 1 | 2 | 3 | 4 | 5 |\n|  |  |  |\n\nWords after it.\n',
  unbroken: `## Link\n\n${'averylongwordwithoutanyspacesinit'.repeat(9)}\n\nhttps://example.org/${'a/very/long/path/'.repeat(12)}\n\n| Name | Where |\n|---|---|\n| ${'unbroken'.repeat(16)} | here |\n`,
  tongues: '## 会议记录\n\n我们决定在冬天之前修理屋顶。费用由社区中心承担,工程由当地公司完成。\n\n## التكاليف\n\nسيتم إصلاح السقف قبل الشتاء.\n\n## Ngā mahi\n\n- Whakatikahia te tuanui\n- Tīkina ngā rama hou\n',
  marks: '## Mixed\n\n> [!warning] The lease ends on 31 May\n> After that the old equipment is switched off.\n\n```js\nconst area = (w, h) => w * h; // a line of code that goes on for rather longer than the page is wide, as they do\n```\n\n$$\nE = mc^2\n$$\n\n![[plan.png]]\n\n- [ ] Ring the roofer 📅 2027-01-12\n- [x] Ask about the key\n\n---\n\n~~Gone~~ and ==kept== and `code`.[^1]\n\n[^1]: A footnote.\n',
};

for (const [name, text] of Object.entries(NOTES)) {
  test(`${name}: every kind in every style comes out whole`, () => {
    const s = story(text);
    const bad = [];
    for (const kind of P.KINDS) for (const style of P.STYLES) {
      let m;
      try { m = P.makePages(s, { kind: kind.id, style: style.id }, {}); } catch (e) { bad.push(`${kind.id} ${style.id}: ${e.message}`); continue; }
      if (!m.pages.length) bad.push(`${kind.id} ${style.id}: no pages`);
      if (JSON.stringify(m.pages.map((p) => p.ink)).includes('NaN') || m.pages.some((p) => p.ink.some((i) => Number.isNaN(i.x) || Number.isNaN(i.y)))) bad.push(`${kind.id} ${style.id}: a place that is not a number`);
      for (const c of m.checks) if (!c.ok) bad.push(`${kind.id} ${style.id}: ${c.say}`);
    }
    assert.deepEqual(bad.slice(0, 12), [], `${bad.length} not right`);
  });
}

const F = await load('src/shared/figure/index.ts');
const rows = (n, f) => Array.from({ length: n }, (_, i) => `| ${f(i).join(' | ')} |`).join('\n');
const LONG = {
  bars: `| Branch | Visits |\n|---|---|\n${rows(25, (i) => [`Branch ${i + 1}`, 100 + i * 7])}`,
  timeline: `| What | Date |\n|---|---|\n${rows(20, (i) => [`Thing ${i + 1}`, `${20 - i} Mar 2027`])}`,
  risks: `| Risk | Likelihood | Impact | Owner |\n|---|---|---|---|\n${rows(22, (i) => [`Risk ${i + 1}`, ['Low', 'Medium', 'High'][i % 3], ['High', 'Low', 'Medium'][i % 3], 'Tom'])}`,
  gantt: `| Work | Start | End |\n|---|---|---|\n${rows(50, (i) => [`Work ${i + 1}`, `${(i % 27) + 1} Mar 2027`, `${(i % 27) + 2} Apr 2027`])}`,
  variance: `| Thing | Plan | Actual |\n|---|---|---|\n${rows(24, (i) => [`Item ${i + 1}`, 100 + i, 90 + i * 2])}`,
  raci: `| Job | Tom | Priya | Aroha |\n|---|---|---|---|\n${rows(24, () => ['', 'R', 'A', 'C']).split('\n').map((l, i) => l.replace('|  |', `| Job ${i + 1} |`)).join('\n')}`,
};
for (const [name, table] of Object.entries(LONG)) {
  test(`a long table drawn as ${name} loses none of its rows, or says which page it is short of`, () => {
    const s = story(`## All of it\n\n${table}\n`);
    const names = table.split('\n').slice(2).map((r) => r.split('|')[1].trim());
    for (const kind of P.KINDS) {
      const m = P.makePages(s, { kind: kind.id, style: 'quiet' }, {});
      const words = new Set(m.pages.flatMap((p) => p.ink.filter((i) => i.lines).map((i) => i.lines.map((l) => (typeof l === 'string' ? l : l.runs.map((r) => r.t).join(''))).join(' ').trim())));
      const gone = names.filter((n) => ![...words].some((w) => w === n || w.startsWith(`${n} `) || w.includes(` ${n}`)));
      assert.ok(!gone.length || m.left.length, `${kind.id}: ${gone.length} gone and nothing said, ${gone.slice(0, 3)}`);
    }
  });
}

test('dates are drawn in the order they come, and what has no place on a drawing is named under it', () => {
  const f = F.fromGrid('timeline', { head: ['What', 'Date'], rows: [['Second', '11 Mar 2027'], ['First', '2 Mar 2027'], ['Third', '30 Mar 2027']] });
  const d = F.drawFigure(f, F.skinFor?.('quiet') ?? P.sampleSkin?.() ?? P.makePages(story('## A\n\nb'), { kind: 'report', style: 'quiet' }, {}).skin, 500);
  const order = d.ink.filter((i) => i.k === 'words' && ['First', 'Second', 'Third'].includes(i.lines.join(''))).sort((a, b) => a.x - b.x || a.y - b.y).map((i) => i.lines.join(''));
  assert.deepEqual(order, ['First', 'Second', 'Third']);
  const g = { kind: 'gantt', items: [{ label: 'Roof', start: 100, end: 110 }, { label: 'Lamps', start: 112, end: 120 }, { label: 'Paint' }] };
  const t = F.drawFigure(g, P.makePages(story('## A\n\nb'), { kind: 'report', style: 'quiet' }, {}).skin, 500);
  assert.match(t.alt, /Not on the drawing: Paint\./);
  assert.ok(t.ink.some((i) => i.k === 'words' && i.lines.join(' ') === 'Not on the drawing: Paint.'));
});

test('figures are numbered one after the other, whatever width they end up', () => {
  const two = (n) => `## Part ${n}\n\n| Kind | Share |\n|---|---|\n| Repairs | 44% |\n| New work | 31% |\n| Calls | 25% |\n`;
  const plan = '## Plan\n\n| Work | Start | End |\n|---|---|---|\n| Roof | 1 Mar 2027 | 9 Mar 2027 |\n| Lamps | 11 Mar 2027 | 20 Mar 2027 |\n';
  for (const kind of ['newsletter', 'handout', 'data-sheet', 'report']) {
    const m = P.makePages(story([two(1), plan, two(2), plan.replace('Plan', 'After'), two(3)].join('\n')), { kind, style: 'swiss' }, {});
    const said = m.pages.flatMap((p) => p.ink.filter((i) => i.k === 'rich').flatMap((i) => i.lines.map((l) => l.runs.map((r) => r.t).join('')))).map((l) => /^Figure (\d+)/.exec(l)?.[1]).filter(Boolean).map(Number);
    assert.deepEqual(said, [1, 2, 3, 4, 5], kind);
  }
});
