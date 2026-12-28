// node --test tests/design-templates.test.mjs — the Design studio's templates (12 Dec 2026, src/shared/design-templates.ts):
// the AI's JSON read, cleaned, clamped and checked against the note (never a number the note does not hold), the
// variant chosen from the content, the template-mode prompt kept short, the art directions neutral, and every kind's
// pages rendered with their slots escaped. The pages in Chromium are tests/design-golden.test.mjs.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';

const root = path.join(import.meta.dirname, '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-templates-'));
let D;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/design-doc.ts'))};\nexport * from ${JSON.stringify(path.join(root, 'src/shared/design-templates.ts'))};\nexport * from ${JSON.stringify(path.join(root, 'src/shared/design-fill.ts'))};\nexport { designExemplar, exampleOf } from ${JSON.stringify(path.join(root, 'src/shared/design-exemplars.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'dt.mjs'), format: 'esm' }, logLevel: 'silent' });
  D = await import(pathToFileURL(path.join(work, 'dt.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const content = {
  title: 'Tidewater Ferries winter timetable',
  label: 'Note',
  sub: ['June to August'],
  figures: [{ value: '14,200', label: 'Winter passengers' }],
  people: [],
  blocks: ['<h2>Where we are</h2>', '<p>Passengers fell to 14,200 last winter, from 16,900 the winter before. Fuel cost $88,000.</p>', '<table><thead><tr><th>Route</th><th>Trips</th></tr></thead><tbody><tr><td>North</td><td>42</td></tr></tbody></table>', '<p>The skipper said "we run empty after six most nights".</p>'],
  confidential: false,
  foot: '',
};

test('the AI’s JSON is read through a fence, cleaned, clamped and checked against the note', () => {
  const kind = D.kindInfo('report');
  const answer = 'Here you go:\n```json\n' + JSON.stringify({
    headline: 'Winter <b>timetable</b> **cuts** empty evening sailings and saves fuel across every single route we run',
    dek: 'Fewer late trips.',
    figures: [{ value: '14,200', label: 'Winter passengers', delta: 'down from 16,900' }, { value: '$95,000', label: 'Fuel' }, { value: 'many', label: 'No number' }],
    sections: [{ title: 'Where we are', lead: 'Passengers fell.', blocks: ['b2', 'b3', 'b3', 'b1', 'b9'], show: 'table' }],
    quote: { text: 'We run empty after six most nights', cite: 'The skipper' },
    next: [{ what: 'Publish the timetable' }],
  }) + '\n```\nThanks!';
  const read = D.readFill(answer, kind, content);
  assert.ok(read);
  const { fill, issues, invented } = read;
  assert.ok(!/[<*]/.test(fill.headline), 'no tags or Markdown marks');
  assert.ok(fill.headline.split(' ').length <= 11, 'a headline past its limit is cut');
  assert.ok(issues.some((i) => /headline is \d+ words/.test(i)), 'and that is worth a repair turn');
  assert.deepEqual(fill.figures.map((f) => f.value), ['14,200'], 'an invented figure and one with no number are left out');
  assert.equal(fill.figures[0].delta, 'down from 16,900');
  assert.ok(invented.some((i) => /\$95,000/.test(i)));
  assert.deepEqual(fill.sections[0].blocks, ['b2', 'b3'], 'each block once, never a heading-only block or one the note lacks');
  assert.ok(issues.some((i) => /b3 is placed more than once/.test(i)) && issues.some((i) => /does not have/.test(i)));
  assert.equal(fill.quote.cite, 'The skipper', 'a quote of the note’s own words stays');
  const made = D.readFill(JSON.stringify({ headline: 'Ferries', sections: [{ title: 'A' }], quote: { text: 'Our customers absolutely adore the brand new vessels', cite: 'Someone' } }), kind, content);
  assert.equal(made.fill.quote, undefined, 'a quote that is not the note’s words is dropped');
  assert.equal(D.readFill('I cannot do that.', kind, content), null);
  assert.ok(D.readFill('{"headline":"A","sections":[{"title":"B",}],}', kind, content), 'trailing commas are forgiven');
  assert.ok(D.readFill('{"headline":"Only a headline"}', kind, { ...content, blocks: content.blocks.slice(0, 2) }).issues.includes('there are no sections'));
  const lost = D.readFill('{"headline":"Ferries","sections":[{"title":"Fuel"}],"next":[{"what":"Publish it","who":"not specified","when":"TBC"}]}', kind, content).fill;
  assert.deepEqual(lost.sections.map((s) => [s.title, s.blocks]), [['Fuel', undefined], ['Where we are', ['b3']]], 'a table the AI left out comes in under its own heading');
  assert.deepEqual(lost.next, [{ what: 'Publish it', who: undefined, when: undefined }], 'placeholder owners and dates are left out');
  assert.ok(D.readFill('{"headline":"Ask","sections":[{"title":"B"}]}', D.kindInfo('proposal'), content).issues.some((i) => /decision/.test(i)));
});

test('numbers count as the note’s when they are its own, written another way', () => {
  const pool = D.noteNumbers({ ...content, blocks: ['<p>Revenue was $412,350 and 38 accounts.</p>'] });
  const kind = D.kindInfo('one-pager');
  const ok = D.readFill(JSON.stringify({ headline: 'A', figures: [{ value: '$412k', label: 'Revenue' }, { value: '38', label: 'Accounts' }], sections: [{ title: 'B' }] }), kind, { ...content, blocks: ['<p>Revenue was $412,350 and 38 accounts.</p>'] });
  assert.deepEqual(ok.fill.figures.map((f) => f.value), ['$412k', '38']);
  assert.ok(pool.includes(412350));
  assert.deepEqual(D.numbersIn('$1.2m and 18% and 3k'), [1200000, 18, 3000]);
  assert.equal(D.clampWords('One two three four, five six seven eight nine ten', 6), 'One two three four', 'cut at a clause break inside the limit');
  assert.ok(!D.clampWords('a b c d e f g h i j k', 4).endsWith('…'), 'never an ellipsis');
});

test('slides: a slide with nothing to show becomes one that does; too few slides is worth a repair', () => {
  const kind = D.kindInfo('slides');
  const read = D.readFill(JSON.stringify({ headline: 'Deck', slides: [{ type: 'chart', headline: 'Two bars', chart: { bars: [{ label: 'a', value: 42 }, { label: 'b', value: 14200 }] } }, { type: 'table', headline: 'The routes', blocks: ['b3'] }, { type: 'number', headline: 'No figure', points: ['p'] }, { type: 'warp', headline: 'Odd type' }] }), kind, content);
  assert.deepEqual(read.fill.slides.map((s) => s.type), ['statement', 'table', 'points', 'points']);
  assert.ok(D.readFill('{"headline":"D","slides":[{"type":"statement","headline":"x"}]}', kind, content).issues.some((i) => /slides/.test(i)));
});

test('the variant follows the content, and every kind renders with its slots escaped', () => {
  const one = D.kindInfo('one-pager');
  const base = { headline: 'H', figures: [], findings: [], sections: [{ title: 'S', lead: 'L' }], next: [] };
  assert.equal(D.chooseVariant(one, { ...base, decision: 'Approve it' }, content), 'decision');
  assert.equal(D.chooseVariant(one, { ...base, figures: [{ value: '1', label: 'a' }, { value: '2', label: 'b' }], sections: [{ title: 'T', blocks: ['b3'] }] }, content), 'numbers');
  assert.equal(D.chooseVariant(one, base, content), 'story');
  assert.equal(D.chooseVariant(D.kindInfo('poster'), { ...base, headline: 'Short and bold' }, content), 'colour');
  assert.equal(D.chooseVariant(one, { ...base, variant: 'numbers' }, content), 'numbers');
  assert.equal(D.nextVariant('poster', 'colour'), 'paper');
  assert.equal(D.nextVariant('report', 'editorial'), null);
});

test('a to-do has its box in place of a dot, and what is next is what is still to do', () => {
  const blocks = ['<h2>To finish</h2>', '<ul><li class="tick">☐ Cup it twice, Wed 16 Dec</li><li class="tick">☑ Print the card</li><li>A plain point</li></ul>', '<h2>Next steps</h2>', '<ul><li class="tick">☑ Ring the skipper</li><li class="tick">☐ Publish the timetable</li></ul>'];
  const note = { ...content, blocks }, kind = D.kindInfo('one-pager');
  const fill = D.fillFromNote(kind, note);
  assert.deepEqual(fill.next.map((n) => n.what), ['Publish the timetable']);
  const html = D.renderTemplate(fill, { kind, content: note, brandName: 'Ferries', cover: 'band' });
  assert.match(html, /<li class="tick">☐ Cup it twice, Wed 16 Dec<\/li>/);
  assert.match(html, /<li>A plain point<\/li>/);
});

test('template mode tells the AI little, and the facts rule first-hand', () => {
  for (const kind of D.DESIGN_KINDS) {
    const sys = D.templateSystem(kind);
    // About 1,200 tokens at most (roughly four characters a token).
    assert.ok(sys.length < 5600, `${kind.id}: ${sys.length} characters`);
    assert.match(sys, /Never invent a number/);
    assert.match(sys, /JSON only/);
  }
  // The note's words apart from the job, so they can go in the fence every job uses (src/main/ai/jobs.ts).
  const ask = D.templateAsk(D.kindInfo('report'), 'for the board', D.templateWords({ ...content, blocks: [...content.blocks, '<p><img src="file:///home/sam/a.png"></p>'] }));
  assert.match(ask, /What the person asked for: for the board/);
  assert.ok(!ask.includes('file:'), 'no file address');
  assert.match(ask, /ref="b3" note="a table"/);
  assert.match(ask, /ref="b1" note="a heading"/);
});

test('the art directions are four neutral ones; a retired id is simply the default', () => {
  assert.deepEqual(D.DESIGN_REFERENCES.map((r) => r.id), ['editorial', 'technical', 'display', 'quiet']);
  const json = readFileSync(path.join(root, 'src/shared/design-references.json'), 'utf8');
  assert.ok(!/brand|inc\b|ltd/i.test(json));
  assert.deepEqual(D.designTheme(null, 'some-retired-reference'), D.designTheme(null));
  assert.equal(D.designReference('editorial').pairing, 'editorial');
});

test('the reference designs follow the house rules and place no block the AI never sees', () => {
  for (const kind of D.DESIGN_KINDS) {
    const ex = D.designExemplar(kind);
    assert.ok(!/<nv-block/.test(ex), `${kind.id}: no block refs`);
    assert.ok(!/ · |\b0[1-9]\b|uppercase/.test(ex), `${kind.id}: no middle dots, numbered markers or capitals`);
    assert.ok(!/Harbour Pine/.test(ex));
  }
  assert.equal(D.kindInfo('report').shape, 'document');
  assert.equal(D.kindInfo('proposal').shape, 'document');
  assert.equal(D.kindInfo('poster').shape, 'poster');
});

test('a template is shown with words in place, before any AI, on a page that runs and fetches nothing', () => {
  for (const kind of D.DESIGN_KINDS) for (const style of [undefined, ...D.DESIGN_REFERENCES.map((r) => r.id)]) {
    const where = `${kind.id} in ${style ?? 'the house style'}`;
    const { fill, content: words, variant } = D.exampleOf(kind);
    const layout = D.renderTemplate(fill, { kind, content: words, brandName: 'Crumb and Co', cover: D.designReference(style)?.cover ?? 'band', variant });
    const html = D.designPreview({ kind, theme: D.designTheme(null, style), layout, blocks: words.blocks, logos: {}, brandName: 'Crumb and Co', title: words.title, foot: '', fonts: { sans: 'file:///fonts/sans.woff2', serif: 'file:///fonts/serif.woff2' } });
    assert.ok(!/<script|\son\w+=|<nv-|https?:\/\//i.test(html), `${where}: nothing runs, nothing is left to fill, nothing is fetched`);
    const pages = (html.match(/<section\b/g) ?? []).length;
    assert.ok(pages >= 1 && pages <= 2, `${where}: ${pages} pages`);
    assert.ok(html.includes(fill.headline), `${where}: it says what it is about`);
    assert.ok(!/data-sizes="[^"]*"(?![^>]*style="font-size)/.test(html), `${where}: every headline has its size`);
  }
});
