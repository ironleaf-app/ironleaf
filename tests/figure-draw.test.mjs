// Every kind of drawing, drawn from its own example at the widths a note, a page and a slide give it: nothing off the
// edge, nothing that is not a number, and a table that comes back as the table it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './desk-load.mjs';

const F = await load('src/shared/figure/index.ts');
const face = { css: 'Arial, sans-serif', key: 'arial', bold: 700 };
const skin = F.skinOf({ paper: '#f8f5ec', ink: '#1b1d23', accent: '#235b45', faces: { head: face, body: face, label: face, mono: face }, r: 2, sw: 0.75, fill: 'solid' });
const kinds = F.FIGURE_KINDS.map((k) => k.id);

for (const w of [150, 300, 480, 900]) {
  test(`all ${kinds.length} kinds at ${w} points: whole, in place and said in words`, () => {
    for (const kind of kinds) {
      const spec = F.readFigure(F.FIGURE_SAMPLES[kind], kind);
      assert.ok(spec, `${kind}: its example is read`);
      assert.ok(!F.missing(spec), `${kind}: its example has what it needs`);
      const d = F.drawFigure(spec, skin, w);
      const svg = F.toSvg(d, skin, { id: 't' });
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/, `${kind}: every place in it is a number`);
      assert.ok(d.h > 8 && d.h < 4000, `${kind}: a height that can be shown (${d.h})`);
      assert.ok(d.w <= w + 0.5, `${kind}: no wider than the room it was given (${d.w})`);
      assert.ok(d.alt.length > 10, `${kind}: it says itself to somebody who can’t see it`);
      if (w >= 300) {
        for (const i of d.ink) {
          if (i.k !== 'words') continue;
          assert.ok(i.x > -1 && i.x < w + 1 && i.y + i.h > 5 && i.y < d.h + 4, `${kind}: “${i.lines.join(' ')}” stands inside the drawing (${i.x}, ${i.y} in ${w} by ${d.h})`);
        }
      }
    }
  });
}

test('every example is written and read back as the same figure', () => {
  for (const kind of kinds) {
    const spec = F.readFigure(F.FIGURE_SAMPLES[kind], kind);
    const back = F.readFigure(F.writeFigure(spec).split('\n').slice(1, -1).join('\n'), kind);
    // The line for today is the day it is read, so it is not written down.
    for (const f of [spec, back]) delete f.today;
    assert.deepEqual(back, spec, kind);
  }
});

test('a table shown as a drawing comes back to the letter, however it was written', () => {
  const tables = [
    '| Branch | Hours lost |\n| --- | --- |\n| Orchard Lane | 62 |\n| Northfield | 44 |',
    '|Work|Start|End|\n|:--|--:|:-:|\n|Survey \\| check|1 Feb 2027|12 Feb 2027|\n|**Order**|8 Feb 2027|5 Mar 2027|',
    '| Risk | Likelihood | Impact |\n|---|---|---|\n| [[Late link]] | 4 | 4 |\n| `reset` fails | 2 | 5 |',
  ];
  for (const t of tables) {
    const ways = F.waysToShow(t);
    assert.ok(ways.length, t);
    for (const kind of ways) {
      const shown = F.shownAs(t, '', kind);
      assert.match(shown, new RegExp(`^\`\`\`figure ${kind}\\n`));
      assert.equal(F.bare(shown.split('\n').slice(1, -1).join('\n'), kind), t, kind);
    }
  }
});

test('words that are not a drawing are never drawn, and never throw', () => {
  const odd = ['', '\n\n', 'title: only a title', '| a |', '| a | b |\n|---|---|', '->', 'A ->', '-> B', 'A -> A', '| Risk | Likelihood | Impact |\n|---|---|---|\n| x | maybe | who knows |', '| n | v |\n|---|---|\n| a | -5 |\n| b | 0 |\n| c | 1e12 |', '| Work | Start | End |\n|---|---|---|\n| Backwards | 9 May 2027 | 1 May 2027 |', `| ${'x'.repeat(400)} | 1 |\n|---|---|\n| ${'long word '.repeat(60)} | 3 |`, '<script>alert(1)</script> -> "quoted" & done'];
  for (const text of odd) {
    for (const kind of [...kinds, '', 'nonsense']) {
      const spec = F.readFigure(text, kind);
      if (!spec) continue;
      const why = F.missing(spec);
      if (why) {
        assert.equal(typeof why, 'string');
        continue;
      }
      const svg = F.toSvg(F.drawFigure(spec, skin, 400), skin, { id: 'o' });
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/, `${kind || 'none'}: ${text.slice(0, 40)}`);
      assert.doesNotMatch(svg, /<script/i, 'words stay words');
    }
  }
});

test('a mermaid flow or plan is read as a drawing; one it does not know is left alone', () => {
  const flow = F.fromMermaid('flowchart LR\n  A[Ask] --> B{Free?}\n  B -->|Yes| C[Book]\n  B -->|No| A');
  assert.equal(flow?.kind === 'flow' || flow?.kind === 'network', true);
  const words = F.toSvg(F.drawFigure(flow, skin, 400), skin).replace(/<[^>]+>/g, ' ');
  for (const w of ['Ask', 'Free?', 'Book', 'Yes', 'No']) assert.ok(words.includes(w), w);
  assert.equal(F.fromMermaid('gitGraph\n  commit\n  branch dev'), null);
  assert.equal(F.fromMermaid('not a diagram at all'), null);
});

test('on a page away from the app: once for a light screen, once for a dark one, and its words can’t become code', () => {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const day = { paper: '#ffffff', ink: '#111111', accent: '#235b45' };
  const night = { paper: '#111111', ink: '#eeeeee', accent: '#82c4a0' };
  const html = F.figurePage('title: <b>Hours</b>\n\n| Branch | Hours |\n| --- | --- |\n| "Eastgate" & <5 others | 62 |\n| North | 44 |', 'bars', esc, day, night);
  assert.match(html, /class="by-day"[\s\S]*class="by-night"/);
  assert.doesNotMatch(html, /<img|<b>/);
  assert.equal(F.figurePage('nothing here', 'bars', esc, day, night), null);
});

test('who does what is read from letters and from whole words alike', () => {
  const marks = (cell) => {
    const d = F.drawFigure(F.readFigure(`| Task | Sam | Priya |\n|---|---|---|\n| Order | ${cell} | |\n| Fit | | |`, 'raci'), skin, 480);
    const all = d.ink.filter((i) => i.k === 'words').map((i) => i.lines.join('')).filter((w) => /^[RACI]$/.test(w));
    return ['R', 'A', 'C', 'I'].filter((l) => all.filter((x) => x === l).length > 1).join('');
  };
  assert.deepEqual(['Responsible', 'Informed', 'Accountable', 'A/R', 'RA', 'C, I', 'Consulted, informed'].map(marks), ['R', 'I', 'A', 'RA', 'RA', 'CI', 'CI']);
});
