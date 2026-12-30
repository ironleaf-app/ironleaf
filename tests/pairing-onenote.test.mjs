// node --test tests/pairing-onenote.test.mjs — OneNote's sections as it saves them on Windows (.mht): every page becomes a
// note with its title, day, ticks, lists, tables, colours, pictures and links, in the order it had; what an export leaves
// out is said by name; nothing in the chosen folder is changed; bringing it in twice makes no copies.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beside, blank, bold, heading, item, line, link, list, page, picture, placed, png, quote, saved, SIGNS, table, tag, tagged, todo, toPage, words } from './onenote-made.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-onenote-'));
let E, FM, D, S, FP, B, N;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const from = { E: 'main/pairing/engine', FM: 'shared/frontmatter', D: 'main/pairing/onenote/day', S: 'main/pairing/onenote/signs', FP: 'shared/free-page', B: 'shared/binder', N: 'shared/notebooks' };
  writeFileSync(entry, Object.entries(from).map(([k, f]) => `export * as ${k} from ${JSON.stringify(path.join(root, 'src', `${f}.ts`))};`).join('\n'));
  await build({ input: entry, platform: 'node', external: [/^node:/], output: { file: path.join(work, 'built.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ E, FM, D, S, FP, B, N } = await import(pathToFileURL(path.join(work, 'built.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

let n = 0;
/** A folder with these files in it. */
const folder = (name, files = {}) => {
  const at = path.join(work, `${++n}`, name);
  mkdirSync(at, { recursive: true });
  for (const [rel, body] of Object.entries(files)) {
    const f = path.join(at, ...rel.split('/'));
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(f, body);
  }
  return at;
};
const read = (v, rel) => readFileSync(path.join(v, ...rel.split('/')), 'utf8');
const bring = (v, from, o = {}) => {
  const tempDir = path.join(work, 'temp');
  mkdirSync(tempDir, { recursive: true });
  return E.importPath(v, from, { tempDir, now: new Date(2026, 11, 30, 9, 0), kind: 'onenote', ...o }).then((r) => r.summary);
};
const body = (text) => (text.startsWith('---\n') ? text.slice(text.indexOf('\n---', 3) + 5) : text).trim();
const files = (dir) => readdirSync(dir, { recursive: true }).sort().map((r) => path.join(dir, r)).filter((f) => statSync(f).isFile());
const everything = (dir) => files(dir).map((f) => `${path.relative(dir, f)} ${createHash('sha1').update(readFileSync(f)).digest('hex')} ${statSync(f).mtimeMs}`);
const seen = (v) => files(v).map((f) => path.relative(v, f).split(path.sep).join('/')).filter((f) => !f.startsWith('.')).sort();

const DAY = ['Monday, 7 December 2026', '9:15 AM'];
/** What a page with this on it becomes. */
const note = async (...of) => {
  const v = folder('vault');
  await bring(v, folder('Move', { 'Meetings.mht': saved([page('Weekly catch-up', ...DAY, ...of), page('Another', ...DAY, line('Words'))]) }));
  return body(read(v, 'From OneNote/Move/Meetings/Weekly catch-up.md'));
};

test('a section becomes a folder: every page a note with its title, its day and its time', async () => {
  const v = folder('vault');
  const from = folder('Bakery move', { 'Meetings.mht': saved([page('Weekly catch-up', ...DAY, line('Lease is signed.')), page('Oven: gas or electric?', 'Friday, 4 December 2026', '16:40', line('Gas needs a new line.'))]) });
  const done = await bring(v, from);
  assert.deepEqual([done.kind, done.added], ['onenote', 2]);
  assert.deepEqual(seen(v), ['From OneNote/Bakery move/.section.json', 'From OneNote/Bakery move/Meetings/.section.json', 'From OneNote/Bakery move/Meetings/Oven gas or electric.md', 'From OneNote/Bakery move/Meetings/Weekly catch-up.md']);
  const first = FM.readProps(read(v, 'From OneNote/Bakery move/Meetings/Weekly catch-up.md'));
  assert.equal(first.created, '2026-12-07T09:15');
  assert.equal(first.date, '2026-12-07', 'notes from a meeting have the day it was on');
  const second = read(v, 'From OneNote/Bakery move/Meetings/Oven gas or electric.md');
  assert.equal(FM.readProps(second).created, '2026-12-04T16:40');
  assert.deepEqual(FM.readProps(second).aliases, ['Oven: gas or electric?'], 'the title a file can’t have is kept');
  assert.equal(body(second), 'Gas needs a new line.', 'no “Created with OneNote”, no title or day twice');
});

test('to-dos keep their ticks, whichever look OneNote gave them; other tags become tags', async () => {
  const said = await note(
    todo('Sign the lease', true), todo('Ring the electrician'),
    tagged('To Do', 'boxDone', 'Measure the doorway'), tagged('To Do', 'box', 'Order the sign'),
    tagged('To Do priority 1', 'ring', 'Book the movers'), tagged('Discuss with &lt;Person A&gt;', 'ringDone', 'Opening hours'),
    tagged('Important', 'star', 'Keys come on the 14th'), tagged('Project A', 'square', 'Paint'), tagged('Movie to see', 'film', 'The one about bread'),
  );
  assert.deepEqual(said.split('\n'), [
    '- [x] Sign the lease', '- [ ] Ring the electrician', '- [x] Measure the doorway', '- [ ] Order the sign', '- [ ] Book the movers ⏫',
    '- [x] Opening hours #discuss-with-person-a', '', 'Keys come on the 14th #important', 'Paint #project-a', 'The one about bread #movie-to-see',
  ]);
});

test('what a tag’s picture shows is read from the picture, never guessed from colour alone', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(SIGNS).map(([k, b]) => [k, S.signIn(b)])), { ring: 'open', ringDone: 'done', box: 'open', boxDone: 'done', star: 'sign', square: 'sign', film: 'sign' });
  assert.equal(S.signIn(Buffer.from('not a picture')), 'sign');
  assert.equal(S.signIn(SIGNS.ring.subarray(0, 40)), 'sign', 'half a picture is only a sign');
});

test('lists keep their depth, their numbers and what is ticked in them', async () => {
  const said = await note(
    list('disc', item('Flour'), list('circle', item('Rye'), item('Spelt'), list('disc', item('From the mill'))), item('Salt')),
    blank(),
    list('1', item('Turn off the gas', 1), list('a', item('Behind the oven', 1)), item('Unplug the mixer', 2)),
    blank(),
    todo('Pack the shelves'), todo('Label the boxes', false, { in: 1 }), line('White tape', { in: 2 }),
    blank(),
    list('disc', item(`${tag('To Do', 'ringDone')}&nbsp;${words('font-family:Calibri;font-size:11.0pt', 'Tins')}`), item('Trays')),
    line('The deep ones', { in: 1 }), blank({ in: 1 }), line('Not the bent ones', { in: 1 }), list('circle', item('Ask Tom')), line('That is all.'),
  );
  assert.equal(said, [
    '- Flour', '  - Rye', '  - Spelt', '    - From the mill', '- Salt', '',
    '1. Turn off the gas', '   1. Behind the oven', '2. Unplug the mixer', '',
    '- [ ] Pack the shelves', '  - [ ] Label the boxes', '    White tape', '',
    '- [x] Tins', '- Trays', '  The deep ones', '', '  Not the bent ones', '  - Ask Tom', '', 'That is all.',
  ].join('\n'));
});

test('bold, slanted, struck, underlined, coloured and highlighted words stay as they were; links work', async () => {
  const said = await note(
    line(`Ring ${bold('Priya')} and ${words('font-style:italic', 'not')} ${words('text-decoration:line-through', 'Tom')} by ${words('text-decoration:underline', 'Friday')}`),
    line(`${words('color:#C00000', 'Late')}, ${words('background:yellow;mso-highlight:yellow', 'ask again')}`),
    line(`See ${link('https://example.com/ovens?size=60%20cm', 'the oven list')}.`),
    line(`2 * 3 * 4 and a_b_c and [not a link]`),
    // One word in two pieces, for a change of language, is one word.
    line(`${words('font-weight:bold', 'Bak')}${words('font-weight:bold', 'ery')} plan`),
  );
  const lines = said.split('\n');
  assert.equal(lines[0], 'Ring **Priya** and *not* ~~Tom~~ by <u>Friday</u>');
  assert.match(lines[1], /^<span style="color:#c00000">Late<\/span>, ==ask again==$/i);
  assert.equal(lines[2], 'See [the oven list](https://example.com/ovens?size=60%20cm).');
  assert.equal(lines[4], '**Bakery** plan');
  assert.ok(!/<em>|\[\[/.test(lines[3]));
});

test('headings, quotes and code are what they looked like; a heading made by hand counts too', async () => {
  const said = await note(
    heading(1, 'Costs'), line('About $40,000.'), heading(2, 'Fit-out'), quote('Never move an oven twice.'),
    line('width: 90cm', { style: 'font-family:Consolas;font-size:11.0pt' }), line('depth: 80cm', { style: 'font-family:Consolas;font-size:11.0pt' }),
    line(bold('Next steps'), { style: 'font-family:Calibri;font-size:16.0pt' }), line('Ask the landlord.'),
  );
  assert.equal(said, '## Costs\n\nAbout $40,000.\n\n### Fit-out\n\n> Never move an oven twice.\n\n```\nwidth: 90cm\ndepth: 80cm\n```\n\n## Next steps\n\nAsk the landlord.');
});

test('tables stay tables, with their colours and ticks; the tables OneNote only lays a page out with do not', async () => {
  const said = await note(
    table([bold('What'), bold('Cost')], ['Oven', ['$12,000', 'background:#FFE699;']], ['Bench | sink', `${line('$2,400')}${line('delivered')}`], [todo('Paid', true), '']),
    beside(line('On the left.'), `${line('On the right.')}${table(['a', 'b'])}`),
  );
  assert.equal(said.replace(/^<!-- box .*\n/gm, ''), [
    '| What | Cost |', '| --- | --- |', '| Oven | <span style="background:#ffe699">$12,000</span> |', '| Bench \\| sink | $2,400<br>delivered |', '| [x] Paid |  |', '',
    'On the left.', '', 'On the right.', '', '|  |  |', '| --- | --- |', '| a | b |',
  ].join('\n'));
});

test('a page with parts put beside each other comes in as a free page, each where it stood; the rest stay as they were', async () => {
  const v = folder('vault');
  const plan = png(40, 30, (x) => [x * 6, 90, 60, 255]);
  const spots = placed(
    [0, 0, 3.6, 1.2, `${line(bold('To measure'))}${todo('Front door', true)}${todo('Window ledge')}`],
    [4.5, 0.4, 4.5, 2.2, `<p style='margin:0in'>${picture('image001.png', 430, 210, 'The plan')}</p>`],
    [0, 1.5, 3, 0.5, line('Ring about the sign.')],
    [4.5, 3, 2, 0.3, line('Door is 90 cm.')],
  );
  const from = folder('Bakery move', { 'The new shop.mht': saved([page('Shop front', ...DAY, spots), page('Set in a little', ...DAY, placed([0, 0, 3, 0.5, line('First.')], [0.4, 0.6, 3, 0.5, line('Second.')]))], { 'image001.png': plan }) });
  await bring(v, from);
  const text = read(v, 'From OneNote/Bakery move/The new shop/Shop front.md');
  assert.equal(FM.readProps(text).page, 'free');
  const boxes = FP.openFree(text).boxes;
  assert.deepEqual(boxes.map((b) => b.text.split('\n')[0].replace(/\[\[.*/, '')), ['**To measure**', '!', 'Ring about the sign.', 'Door is 90 cm.'], 'read as a person would');
  const [measure, picture1, ring, door] = boxes;
  assert.equal(measure.left, ring.left);
  assert.equal(picture1.left, door.left);
  assert.ok(picture1.left > measure.left + measure.width, 'side by side, nothing over anything');
  assert.ok(picture1.top > measure.top && picture1.top < ring.top, 'as far down as it was');
  assert.ok(ring.top > measure.top + 80 && door.top > picture1.top + 200, 'and what was under a part is under it');
  assert.match(measure.text, /^- \[x\] Front door$/m);
  const plain = read(v, 'From OneNote/Bakery move/The new shop/Set in a little.md');
  assert.equal(FM.readProps(plain).page, undefined);
  assert.equal(body(plain), 'First.\n\nSecond.');
});

test('a page laid out freely, brought in again: untouched it follows OneNote, changed it is left alone', async () => {
  const v = folder('vault');
  const made = (...more) => saved([page('Shop front', ...DAY, placed([0, 0, 3, 1, line('On the left.')], [4, 0, 3, 1, `${line('On the right.')}${more.join('')}`])), page('Other', ...DAY, line('Words'))]);
  const from = folder('Move', { 'Shop.mht': made() });
  await bring(v, from);
  const at = 'From OneNote/Move/Shop/Shop front.md';
  const first = read(v, at);
  assert.equal((await bring(v, from)).same, 2);
  assert.equal(read(v, at), first);
  writeFileSync(path.join(from, 'Shop.mht'), made(line('One more.')));
  assert.equal((await bring(v, from)).updated, 1);
  assert.match(read(v, at), /^<!-- box \d+ \d+ \d+ -->\nOn the right\.\nOne more\.$/m);
  assert.equal(FM.readProps(read(v, at)).page, 'free');
  // A box moved in the app is the person's change.
  const moved = read(v, at).replace(/<!-- box (\d+) (\d+)/, (_, l, t) => `<!-- box ${Number(l) + 40} ${t}`);
  writeFileSync(path.join(v, ...at.split('/')), moved);
  assert.equal((await bring(v, from)).keptYours, 1);
  assert.equal(read(v, at), moved);
});

test('what was brought in is a notebook, or one for each folder of sections; an Undo takes the marks away too', async () => {
  const mark = (v, at) => B.parseSectionMeta(JSON.parse(read(v, `${at}/.section.json`)));
  const v = folder('vault');
  await bring(v, folder('Bakery move', { 'Meetings.mht': saved([page('One', ...DAY, line('A')), page('Two', ...DAY, line('B'))]), 'Kitchen/Ovens.mht': saved([page('Three', ...DAY, line('C')), page('Four', ...DAY, line('D'))]) }));
  assert.equal(mark(v, 'From OneNote/Bakery move').notebook, true);
  assert.deepEqual(mark(v, 'From OneNote/Bakery move/Meetings').order, ['One.md', 'Two.md']);
  assert.equal(mark(v, 'From OneNote/Bakery move/Meetings').notebook, undefined);

  const two = folder('vault');
  await bring(two, folder('Saved from OneNote', { 'Work/Meetings.mht': saved([page('One', ...DAY, line('A'))]), 'Home/Garden.mht': saved([page('Two', ...DAY, line('B'))]) }));
  const top = 'From OneNote/Saved from OneNote';
  assert.deepEqual([top, `${top}/Work`, `${top}/Home`].map((f) => mark(two, f).notebook), [false, true, true]);
  const folders = [top, `${top}/Work`, `${top}/Work/Meetings`, `${top}/Home`, `${top}/Home/Garden`, 'From OneNote'];
  assert.deepEqual(N.notebookFolders(folders, Object.fromEntries([top, `${top}/Work`, `${top}/Home`].map((f) => [f, mark(two, f)]))), [`${top}/Home`, `${top}/Work`], 'each its own, never one book of everything');

  const pairs = readdirSync(path.join(two, '.neuralvault', 'pairs'));
  await E.undoImport(two, pairs[0].replace(/\.json$/, ''), { trash: async (rel) => rmSync(path.join(two, ...rel.split('/')), { recursive: true }) });
  assert.deepEqual(files(two).filter((f) => f.includes('From OneNote')), []);
});

test('pictures come in with a name that says which page they were on, once each, at the size they had', async () => {
  const v = folder('vault');
  const plan = png(40, 30, (x) => [x * 6, 90, 60, 255]);
  const from = folder('Move', { 'Shop.mht': saved([page('Floor plan', ...DAY, `<p style='margin:0in'>${picture('image003.png', 480, 360, 'Front of the shop')}</p>`, line('Same again:'), `<p style='margin:0in'>${picture('image004.png', 240, 180)}</p>`), page('Lost', ...DAY, `<p style='margin:0in'>${picture('gone.png', 100, 100)}</p>`)], { 'image003.png': plan, 'image004.png': plan }) });
  const done = await bring(v, from);
  const said = read(v, 'From OneNote/Move/Shop/Floor plan.md');
  const kept = seen(v).filter((f) => f.endsWith('.png'));
  assert.deepEqual(kept.map((f) => path.posix.basename(f)), ['Floor plan 1.png']);
  assert.deepEqual(readFileSync(path.join(v, kept[0])), plan);
  assert.match(said, /!\[\[[^\]]*Floor plan 1\.png\|[^\]]*480\]\]/);
  assert.match(said, /!\[\[[^\]]*Floor plan 1\.png\|240\]\]/);
  assert.match(read(v, 'From OneNote/Move/Shop/Lost.md'), /a picture that wasn’t in the export/);
  assert.ok(done.skipped.some((s) => s.what === '1 picture' && s.why === 'not in the export'), JSON.stringify(done.skipped));
});

test('links between pages find their page, in this section or another; one to a page that isn’t there keeps its words', async () => {
  const v = folder('vault');
  const from = folder('Move', {
    'Meetings.mht': saved([page('Weekly catch-up', ...DAY, line(`Read ${link(toPage('Floor plan', 'Shop'), 'Floor plan')} and ${link(toPage('Old lease', 'Archive'), 'the old lease')}.`)), page('Floor plan', ...DAY, line('A page of the same name, here.'))]),
    'Shop.mht': saved([page('Floor plan', ...DAY, line(`From ${link(`https://example.sharepoint.com/x?wd=target%28Meetings.one%7C11111111-2222-4333-8444-555555555555%2FWeekly%20catch-up%7C66666666-7777-4888-9999-000000000000%2F%29`, 'the meeting')}.`)), page('Paint', ...DAY, line('White.'))]),
  });
  const done = await bring(v, from);
  assert.equal(body(read(v, 'From OneNote/Move/Meetings/Weekly catch-up.md')), 'Read [[From OneNote/Move/Shop/Floor plan]] and the old lease.');
  assert.match(body(read(v, 'From OneNote/Move/Shop/Floor plan.md')), /^From \[\[(From OneNote\/Move\/Meetings\/)?Weekly catch-up\|the meeting\]\]\.$/);
  assert.ok(done.skipped.some((s) => s.what === '1 link to a page' && /isn’t in what you chose/.test(s.why)));
});

test('attached files, empty pages and OneNote’s own files are said by name, not left to be noticed', async () => {
  const v = folder('vault');
  const from = folder('Move', { 'Shop.mht': saved([page('Quotes', ...DAY, line('&lt;&lt;Oven quote.pdf&gt;&gt;')), page('', '', ''), page('Paint', ...DAY, line('White.'))]), 'Suppliers.one': Buffer.from('x') });
  const done = await bring(v, from);
  assert.equal(body(read(v, 'From OneNote/Move/Shop/Quotes.md')), 'Oven quote.pdf (attached in OneNote)');
  const said = Object.fromEntries(done.skipped.map((s) => [s.what, s.why]));
  assert.match(said['Oven quote.pdf'], /only its name.*“Quotes”/);
  assert.match(said['1 empty page'], /nothing was written/);
  assert.match(said['Suppliers.one'], /Single File Web Page/);
  assert.equal(seen(v).filter((f) => f.endsWith('.md')).length, 2);
});

test('pages stand in the Binder in the order they had; one Undo takes the order away with them', async () => {
  const v = folder('vault', { 'Mine.md': '# Mine\n' });
  const from = folder('Move', { 'Shop.mht': saved(['Zinc bench', 'Awning', 'Moving day'].map((t) => page(t, ...DAY, line(t)))) });
  const was = everything(from);
  const done = await bring(v, from);
  const order = JSON.parse(read(v, 'From OneNote/Move/Shop/.section.json')).order;
  assert.deepEqual(order.map((f) => path.posix.basename(f)), ['Zinc bench.md', 'Awning.md', 'Moving day.md']);
  assert.deepEqual(everything(from), was, 'nothing in the folder was touched');
  const trash = [];
  const back = await E.undoImport(v, done.pairId, { trash: async (rel) => { trash.push(rel); rmSync(path.join(v, ...rel.split('/')), { force: true }); } });
  assert.deepEqual([back.notes, back.files], [3, 0], 'the order isn’t counted as a file of theirs');
  assert.equal(back.words, 'Took back 3 notes, now in Recently deleted.');
  assert.deepEqual(seen(v), ['Mine.md']);
  assert.ok(trash.every((rel) => !path.posix.basename(rel).startsWith('.')), 'the Bin is never asked for a file it can’t see');
  assert.ok(!existsSync(path.join(v, 'From OneNote')), 'the folders it made go once they are empty');
  const again = await bring(v, from);
  assert.equal(again.added, 3, 'and it can come in again');
});

test('after an Undo the pictures come in again with their notes, though they went to the Bin together', async () => {
  const v = folder('vault', {});
  const from = folder('Move', { 'Shop.mht': saved([page('Plan', ...DAY, picture('image001.png', 40, 30))], { 'image001.png': png(4, 3, () => [10, 90, 60, 255]) }) });
  const first = await bring(v, from);
  assert.deepEqual([first.added, first.files], [1, 1]);
  const was = seen(v);
  // The app's Bin takes a note's own files with it.
  const back = await E.undoImport(v, first.pairId, { trash: async (rel) => { rmSync(path.join(v, ...rel.split('/')), { force: true }); rmSync(path.join(v, 'From OneNote/Move/Shop/Files'), { recursive: true, force: true }); } });
  assert.equal(back.words, 'Took back 1 note and 1 file, now in Recently deleted.');
  assert.deepEqual(seen(v), []);
  const again = await bring(v, from);
  assert.deepEqual([again.added, again.files], [1, 1]);
  assert.deepEqual(seen(v), was);
});

test('an Undo leaves a folder with something else in it, and an order changed since', async () => {
  const v = folder('vault', {});
  const from = folder('Move', { 'Shop.mht': saved(['Zinc bench', 'Awning'].map((t) => page(t, ...DAY, line(t)))) });
  const done = await bring(v, from);
  const order = path.join(v, 'From OneNote/Move/Shop/.section.json');
  writeFileSync(order, JSON.stringify({ ...JSON.parse(readFileSync(order, 'utf8')), color: 'teal' }));
  writeFileSync(path.join(v, 'From OneNote/Move/Mine.md'), 'Kept');
  await E.undoImport(v, done.pairId, { trash: async (rel) => rmSync(path.join(v, ...rel.split('/')), { force: true }) });
  assert.ok(existsSync(order) && existsSync(path.join(v, 'From OneNote/Move/Mine.md')));
});

test('bringing it in again makes no copies, keeps what was written here, and takes what changed there', async () => {
  const v = folder('vault');
  const from = folder('Move', { 'Shop.mht': saved([page('Paint', ...DAY, line('White.')), page('Awning', 'Tuesday, 8 December 2026', '2:05 PM', line('Green.'))]) });
  await bring(v, from);
  const mine = path.join(v, 'From OneNote/Move/Shop/Paint.md');
  writeFileSync(mine, `${readFileSync(mine, 'utf8').trimEnd()}\nTwo coats, my own words.\n`);
  writeFileSync(path.join(from, 'Shop.mht'), saved([page('Paint', ...DAY, line('White.')), page('Awning', 'Tuesday, 8 December 2026', '2:05 PM', line('Green and white.')), page('Lights', 'Wednesday, 9 December 2026', '8:00 AM', line('Four.'))]));
  await bring(v, from);
  assert.deepEqual(seen(v).filter((f) => f.endsWith('.md')).map((f) => path.posix.basename(f)), ['Awning.md', 'Lights.md', 'Paint.md']);
  assert.match(readFileSync(mine, 'utf8'), /my own words/);
  assert.equal(body(read(v, 'From OneNote/Move/Shop/Awning.md')), 'Green and white.');
});

test('a page that isn’t from a meeting has no day of its own', async () => {
  const v = folder('vault');
  await bring(v, folder('Move', { 'Shop.mht': saved([page('Paint', ...DAY, line('White.')), page('Awning', ...DAY, line('Green.'))]) }));
  assert.deepEqual([FM.readProps(read(v, 'From OneNote/Move/Shop/Paint.md')).created, FM.readProps(read(v, 'From OneNote/Move/Shop/Paint.md')).date], ['2026-12-07T09:15', undefined]);
});

test('one page saved on its own is one note; a page with no pictures has no parts, and is read all the same', async () => {
  const v = folder('vault');
  const plain = saved([page('Paint', ...DAY, line('White.'))]);
  assert.ok(!/multipart/.test(plain.toString('latin1')));
  await bring(v, path.join(folder('Move', { 'Paint.mht': plain }), 'Paint.mht'));
  const made = seen(v).filter((f) => f.endsWith('.md'));
  assert.equal(made.length, 1);
  assert.match(made[0], /Paint\.md$/);
  assert.equal(body(read(v, made[0])), 'White.');
});

test('the day a page was made is read in the words of the computer that saved it', () => {
  for (const [text, lang, day] of [
    ['Monday, 7 December 2026', 'en-AU', '2026-12-07'], ['Monday, December 7, 2026', 'en-US', '2026-12-07'], ['Montag, 7. Dezember 2026', 'de-DE', '2026-12-07'],
    ['lundi 7 décembre 2026', 'fr-FR', '2026-12-07'], ['lunes, 7 de diciembre de 2026', 'es-ES', '2026-12-07'], ['maandag 7 december 2026', 'nl-NL', '2026-12-07'],
    ['понедельник, 7 декабря 2026 г.', 'ru-RU', '2026-12-07'], ['2026年12月7日', 'ja-JP', '2026-12-07'], ['Not a day', 'en-AU', null], ['Monday, 31 February 2026', 'en-AU', null],
  ]) assert.equal(D.dayIn(text, lang), day, text);
  for (const [text, time] of [['9:15 AM', '09:15'], ['12:05 am', '00:05'], ['4:40 PM', '16:40'], ['16:40', '16:40'], ['25:00', null], ['soon', null]]) assert.equal(D.timeIn(text), time, text);
});

test('OneNote’s own file is refused with what to do instead, and nothing is written', async () => {
  const v = folder('vault');
  const at = folder('Move', { 'Shop.one': Buffer.from('x') });
  await assert.rejects(bring(v, at), /Single File Web Page/);
  await assert.rejects(bring(v, path.join(at, 'Shop.one')), /Single File Web Page/);
  await assert.rejects(bring(v, at, { kind: undefined }), /Single File Web Page/);
  assert.deepEqual(seen(v), []);
});

test('a page saved as .html shows its pictures from the chosen folder and nowhere else', async () => {
  const v = folder('vault');
  const dot = png(30, 30, () => [10, 90, 60, 255]);
  const from = folder('Move', { 'Paint.html': '<html><head><title>Paint</title><meta name="created" content="2026-12-07T09:15:00"></head><body><p>White.</p><p><img src="Paint_files/a.png" width="30" height="30"></p><p><img src="../secret.png" width="30" height="30"></p><p><img src="Paint_files/out.png" width="30" height="30"></p><p data-tag="to-do:completed">Sand it</p></body></html>', 'Paint_files/a.png': dot });
  writeFileSync(path.join(from, '..', 'secret.png'), png(31, 31, () => [1, 2, 3, 255]));
  symlinkSync(path.join(from, '..', 'secret.png'), path.join(from, 'Paint_files', 'out.png'));
  await bring(v, from);
  assert.equal(seen(v).filter((f) => f.endsWith('.png')).length, 1, 'only the one inside');
  const made = seen(v).find((f) => f.endsWith('.md'));
  assert.match(read(v, made), /- \[x\] Sand it/);
  assert.equal(FM.readProps(read(v, made)).created, '2026-12-07T09:15');
  assert.ok(!existsSync(path.join(v, 'secret.png')));
});
