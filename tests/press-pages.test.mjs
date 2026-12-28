// A note laid out as every kind of document in every style: the words all there, nothing off the sheet, the same from the
// same note, and an AI's answer taken only as far as the note backs it. No window and no AI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './desk-load.mjs';

const P = await load('src/shared/press/index.ts');
const { brandContent } = await load('src/shared/brand-document.ts');

const NOTE = `Six branches move to one network before the lease ends in May.

## Summary

Every branch loses its link twice a month. One network with a spare ends that.

- **Fewer lost days:** two links into every branch
- **Room to grow:** the cabinet is half empty

## What we have now

The branches grew one at a time. Orchard Lane has a home router under the desk.

> [!warning] The lease ends on 31 May
> The old equipment is switched off after that.

| Branch | Hours lost |
|---|---:|
| Harbour Street | 12 |
| Eastgate | 31 |
| Orchard Lane | 62 |

## Plan

| Work | Start | End | Who |
|---|---|---|---|
| Survey the cabling | 1 Feb 2027 | 12 Feb 2027 | Priya |
| Move the branches | 8 Mar 2027 | 30 Apr 2027 | Sam |
| Old network off | 7 May 2027 |  | Tom |

## Risks

| Risk | Likelihood | Impact | What we do |
|---|---|---|---|
| The new link is late | Likely | High | Mobile router ready |
| Staff are not ready | Possible | Medium | Two short sessions |

## How a branch is moved

1. Photograph the cabinet.
2. Fit the new switch beside the old one.

\`\`\`bash
show interface status
\`\`\`

## Next steps

- [ ] Priya to book the survey
- [x] Tom to place the order
`;
const content = (text, title = 'One network') => brandContent({ title, text, path: 'Notes/One network.md', kit: null, level: 'normal', drawings: {}, url: (r) => `file:///${r}`, resolve: () => 'note' });
const story = P.storyOf(content(NOTE));
const words = (svg) => svg.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, '’').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
const said = (m) => m.pages.map((p, i) => words(P.pageSvg(m, p, `p${i}`))).join(' ');
const flat = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

test('a note is read into its parts, with what each part is for', () => {
  assert.deepEqual(story.parts.map((p) => p.title).filter(Boolean), ['Summary', 'What we have now', 'Plan', 'Risks', 'How a branch is moved', 'Next steps']);
  const kinds = P.figuresIn(story).map((f) => f.figure.spec.kind);
  assert.ok(kinds.includes('gantt') && kinds.includes('risks') && kinds.includes('bars'), `its tables are drawn: ${kinds}`);
});

test('every kind in every style: pages, whole numbers, and nothing standing off the sheet', () => {
  for (const kind of P.KINDS) {
    for (const style of P.STYLES) {
      const at = `${kind.id} in ${style.id}`;
      const m = P.makePages(story, { kind: kind.id, style: style.id }, { today: '28 December 2026' });
      assert.ok(m.pages.length > 0 && m.pages.length < 30, `${at}: ${m.pages.length} pages`);
      for (const [i, p] of m.pages.entries()) {
        const svg = P.pageSvg(m, p, 'x');
        assert.doesNotMatch(svg, /NaN|undefined|Infinity/, `${at}, page ${i + 1}`);
        for (const k of p.ink) {
          if ((k.k !== 'words' && k.k !== 'rich') || k.turn) continue;
          assert.ok(k.x >= -1 && k.x <= p.w && k.y >= -4 && k.y <= p.h, `${at}, page ${i + 1}: words at ${k.x}, ${k.y} on ${p.w} by ${p.h}`);
        }
      }
    }
  }
});

test('a document that runs on says every line of the note', () => {
  const lines = ['Every branch loses its link twice a month', 'two links into every branch', 'Orchard Lane has a home router under the desk', 'The old equipment is switched off after that', 'Harbour Street', 'Survey the cabling', 'Old network off', 'The new link is late', 'Mobile router ready', 'Two short sessions', 'Photograph the cabinet', 'Fit the new switch beside the old one', 'show interface status', 'book the survey', 'place the order', 'Priya', 'Tom'];
  for (const kind of P.KINDS.filter((k) => k.family === 'flow')) {
    for (const style of ['blueprint', 'quiet', 'broadsheet']) {
      const all = flat(said(P.makePages(story, { kind: kind.id, style }, {})));
      for (const l of lines) assert.ok(all.includes(flat(l)), `${kind.id} in ${style} says “${l}”`);
    }
  }
});

test('one that has no room says what it left out, and slides keep the full words with them', () => {
  const long = P.storyOf(content(`${NOTE}\n${Array.from({ length: 14 }, (_, i) => `## Part ${i + 1}\n\n${'A sentence with something to say about it. '.repeat(14)}\n`).join('\n')}`));
  const one = P.makePages(long, { kind: 'one-pager', style: 'swiss' }, {});
  assert.equal(one.pages.length, 1);
  assert.ok(one.left.length > 0, 'it names what is not on it');
  const deck = P.makePages(long, { kind: 'slides', style: 'boardroom' }, {});
  const kept = flat(deck.pages.map((p) => p.notes ?? '').join(' ') + said(deck));
  assert.ok(kept.includes(flat('A sentence with something to say about it')));
});

test('the same note and the same choices make the same pages', () => {
  const make = () => JSON.stringify(P.makePages(P.storyOf(content(NOTE)), { kind: 'report', style: 'annual' }, { today: '28 December 2026' }).pages);
  assert.equal(make(), make());
});

test('order, hidden parts, other drawings and a new heading are all followed', () => {
  const ids = story.parts.map((p) => p.id);
  const plan = story.parts.find((p) => p.title === 'Plan').id;
  const risks = story.parts.find((p) => p.title === 'Risks').id;
  const m = P.makePages(story, { kind: 'handout', style: 'quiet', order: [risks, ...ids.filter((i) => i !== risks)], hide: [plan], heads: { [risks]: 'What could go wrong' } }, {});
  const all = said(m);
  assert.ok(all.includes('What could go wrong'));
  assert.ok(!flat(all).includes(flat('Survey the cabling')), 'the hidden part is not in it');
  assert.ok(all.indexOf('What could go wrong') < all.indexOf('What we have now'), 'and the order is the one that was asked for');
});

test('a note of nothing, one line, one huge word and one huge table still make pages', () => {
  const odd = ['', 'One line.', `${'unbroken'.repeat(80)}`, `| ${Array.from({ length: 14 }, (_, i) => `Column ${i}`).join(' | ')} |\n|${'---|'.repeat(14)}\n${Array.from({ length: 90 }, (_, r) => `| ${Array.from({ length: 14 }, (_, i) => `cell ${r} ${i}`).join(' | ')} |`).join('\n')}`, '# \n\n## \n\n- \n- \n', '## <script>alert(1)</script>\n\n<img src=x onerror=alert(1)> & "quotes"'];
  for (const text of odd) {
    const s = P.storyOf(content(text));
    for (const kind of P.KINDS) {
      const m = P.makePages(s, { kind: kind.id, style: 'technical' }, {});
      assert.ok(m.pages.length > 0, kind.id);
      for (const p of m.pages) {
        const svg = P.pageSvg(m, p, 'o');
        assert.doesNotMatch(svg, /NaN|undefined|Infinity/, kind.id);
        assert.doesNotMatch(svg.replace(/"[^"]*"/g, '""'), /<script|<[^>]*onerror/i, 'words stay words');
      }
    }
  }
});

test('a recipe from outside is taken only as far as it makes sense', () => {
  const r = P.cleanRecipe({ kind: 'nonsense', style: 7, order: ['a', 3, null], hide: 'x', heads: { a: 5, b: 'Fine' }, title: 'x'.repeat(9000), evil: true });
  assert.equal(r.kind, 'report');
  assert.ok(P.STYLES.some((s) => s.id === r.style));
  assert.ok(!('evil' in r));
  assert.ok((r.title ?? '').length < 1000);
  assert.doesNotThrow(() => P.makePages(story, r, {}));
});

test('an AI’s answer: choices and words are taken, numbers the note never said are not', () => {
  const was = { kind: 'report', style: 'quiet' };
  const id = story.parts.find((p) => p.title === 'Risks').id;
  const got = P.readSuggestion(`Sure.\n\`\`\`json\n${JSON.stringify({ title: 'One network before the lease ends', dek: 'It saves $900,000 in the first year.', short: ['Orchard Lane lost 62 hours', 'We will save 4,711 hours'], order: [id], heads: { [id]: 'What could go wrong' } })}\n\`\`\``, story, was);
  assert.ok(got);
  assert.equal(got.recipe.title, 'One network before the lease ends');
  assert.ok(!JSON.stringify(got.recipe).includes('900,000') && !JSON.stringify(got.recipe).includes('4,711'));
  assert.ok(JSON.stringify(got.recipe).includes('62 hours'));
  assert.ok(got.dropped >= 2, `it says ${got.dropped} were left out`);
  assert.equal(P.readSuggestion('I can’t do that.', story, was), null);
  assert.equal(P.readSuggestion('```json\n[1,2,3]\n```', story, was), null);
});

test('secrets and private paths never reach a page', () => {
  const s = P.storyOf(content('## Router\n\nThe box is in the hall.\n\n%%locked:abc123 my-secret-words%%\n\n<!-- hidden remark -->\n'));
  const all = said(P.makePages(s, { kind: 'report', style: 'quiet' }, {}));
  assert.ok(all.includes('The box is in the hall'));
  assert.ok(!all.includes('my-secret-words') && !all.includes('hidden remark'));
});

test('a page typed in a hurry: bold lines are its headings, empty points are not printed, an empty part is not missed', () => {
  const text = `**Background**\n\nThe hall is cold.\n\n**What people asked for**\n\n- A ramp\n- \n\n## Costs\n\n| Thing | Low | High |\n|---|---|---|\n| Lamps | $420 | $610 |\n| Ramp | $2,300 | $3,900 |\n\n## Risks\n\n## Next\n\n1. Ring the roofer\n2. \n`;
  const s = P.storyOf(content(text, 'The hall'));
  assert.equal(s.dek, '');
  assert.deepEqual(s.parts[0].blocks.filter((b) => b.k === 'head').map((b) => b.runs[0].t), ['Background', 'What people asked for']);
  for (const kind of ['report', 'one-pager', 'dashboard']) {
    const m = P.makePages(s, { kind, style: 'quiet' }, {});
    assert.deepEqual(m.left, [], kind);
    const lines = m.pages.flatMap((p) => p.ink.filter((i) => i.k === 'words').flatMap((i) => i.lines)).concat(m.pages.flatMap((p) => p.ink.filter((i) => i.k === 'rich').map((i) => JSON.stringify(i))));
    assert.ok(!lines.some((l) => /^(?:-|2\.)$/.test(l.trim())), `${kind}: no point with nothing in it`);
    assert.match(said(m), /Ramp is highest, \$2,300 to \$3,900/, kind);
  }
});

test('one page uses the room it has: nothing is shortened while there is a space it would go in', () => {
  const part = (n, words) => `## Part ${n}\n\n${`Sentence ${n} has a few words in it. `.repeat(words)}\n`;
  const short = P.storyOf(content([part(1, 3), part(2, 3), part(3, 4)].join('\n')));
  assert.deepEqual(P.makePages(short, { kind: 'one-pager', style: 'swiss' }, {}).left, []);
  const mixed = P.storyOf(content([part(1, 60), part(2, 4), part(3, 4), part(4, 4)].join('\n')));
  const left = P.makePages(mixed, { kind: 'one-pager', style: 'swiss' }, {}).left;
  assert.ok(left.length <= 1, `only the long one is shortened: ${left}`);
});

test('a part with small headings of its own is told under them on its slide, not as loose sentences', () => {
  const s = P.storyOf(content('## Walk round\n\nIt rained in.\n\n### Kitchen\n\nThe kettle trips the power. It is old.\n\n### Side door\n\n- It sticks\n- It lets the rain in\n\n### Roof\n\nThree tiles are loose.\n'));
  const m = P.makePages(s, { kind: 'slides', style: 'display' }, {});
  const page = m.pages.find((p) => p.parts.includes('walk-round') || JSON.stringify(p.ink).includes('Kitchen'));
  const words = page.ink.filter((i) => i.lines).map((i) => i.lines.map((l) => (typeof l === 'string' ? l : l.runs.map((r) => r.t).join(''))).join(' ')).join(' | ').replace(/ +/g, ' ');
  for (const w of ['Kitchen', 'Side door', 'Roof', 'It rained in.', 'The kettle trips the power.']) assert.ok(words.includes(w), w);
});

test('points with no order to them are marked, not numbered', () => {
  const said = (text) => P.makePages(P.storyOf(content(text)), { kind: 'slides', style: 'quiet' }, {}).pages.at(-1).ink.filter((i) => i.k === 'words').map((i) => i.lines.join(' '));
  assert.ok(!said('## Next\n\n- Ring the roofer\n- Ask about the key\n- Send the leaflet\n').includes('1'));
  assert.ok(said('## How\n\n1. Ring the roofer today and ask for a day in the week that suits everybody\n2. Ask about the key and who else ought to have one, now that there is only one\n3. Send the leaflet to the printer with the new telephone number on it, not the old\n').some((w) => w === '1'));
});

test('a logo with only a light version is put on a white plate on dark ground, and never on light', () => {
  const s = P.storyOf(content('## Costs\n\nIt costs 40.\n\n## Risks\n\nIt may be late.\n'));
  const at = (style, kind, dark) => P.makePages(s, { kind, style, brand: true }, { accent: '#7a1f5c', brandName: 'Millbrook', logo: { src: 'mark.svg', ratio: 4, ...(dark ? { dark: 'white.svg' } : {}) } }).pages.flatMap((p) => p.ink.flatMap((x, i) => (x.k === 'picture' ? [{ src: x.src, plate: p.ink[i - 1]?.k === 'box' && p.ink[i - 1].fill === '#ffffff' }] : [])));
  for (const [style, kind] of [['boardroom', 'report'], ['blueprint', 'report'], ['display', 'slides'], ['swiss', 'one-pager'], ['terminal', 'newsletter']]) {
    const [mark] = at(style, kind);
    assert.ok(mark, `${kind} in ${style} has the logo`);
    if (style !== 'terminal' || mark.plate) assert.ok(mark.plate, `${kind} in ${style}`);
    const [own] = at(style, kind, true);
    assert.deepEqual(own, { src: 'white.svg', plate: false });
  }
  assert.equal(at('quiet', 'proposal')[0].plate, false);
});

test('who and when in brackets at the end of an action stand in their own columns', () => {
  const s = P.storyOf(content('## Actions\n\n- [ ] Finish the survey (Priya, by 26 Jan 2027)\n- [ ] Move the desk (Tom Reyes, before opening)\n- [ ] Print the notice (two copies, by Friday)\n- [ ] Order the van (Friday, by noon)\n'));
  const t = s.parts.flatMap((p) => p.blocks).find((b) => b.k === 'table');
  const rows = t.rows.map((r) => r.map((c) => (c.runs ?? c).map((x) => x.t).join('')));
  assert.ok(rows[0].includes('Finish the survey') && rows[0].includes('Priya') && rows[0].some((c) => /26 Jan/.test(c)), JSON.stringify(rows));
  assert.ok(rows[1].includes('Move the desk') && rows[1].includes('Tom Reyes') && rows[1].includes('Before opening'), JSON.stringify(rows));
  assert.ok(rows[2].some((c) => c.includes('two copies')), JSON.stringify(rows));
});
