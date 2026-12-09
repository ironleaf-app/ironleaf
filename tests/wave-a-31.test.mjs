// node --test tests/wave-a-31.test.mjs — 3.1 wave A (9 Dec 2026): outline mode's line work (src/shared/outline.ts),
// comments kept beside notes and their anchors (src/shared/comments.ts), writing in place (src/shared/write-in-place.ts),
// the mind map's tree and layout (src/shared/mind-map.ts), media links and time stamps (src/shared/media-embed.ts) and
// citations (src/shared/citations.ts). Made-up garden notes and made-up works.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-wavea-'));
let O, C, W, M, E, B;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const src = (f) => JSON.stringify(path.join(root, 'src/shared', f));
  writeFileSync(entry, [`export * as O from ${src('outline.ts')};`, `export * as C from ${src('comments.ts')};`, `export * as W from ${src('write-in-place.ts')};`, `export * as M from ${src('mind-map.ts')};`, `export * as E from ${src('media-embed.ts')};`, `export * as B from ${src('citations.ts')};`].join('\n'));
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'a.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ O, C, W, M, E, B } = await import(pathToFileURL(path.join(work, 'a.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

const garden = ['## Beds', '- Bed one', '  - Tomatoes', '    - Cherry', '  - Basil', '- Bed two', '  - Beans', '- Tools'];

test('outline: a block is an item and every deeper line under it', () => {
  assert.equal(O.blockEnd(garden, 1), 4);
  assert.equal(O.blockEnd(garden, 2), 3);
  assert.equal(O.blockEnd(garden, 7), 7);
  assert.equal(O.hasChildren(garden, 5), true);
  assert.equal(O.parentOf(garden, 3), 2);
  assert.equal(O.itemOf(garden, 3), 3);
  assert.deepEqual(O.ancestry(garden, 3), [1, 2]);
});

test('outline: Alt+Up and Alt+Down move an item with its children among its siblings', () => {
  const up = O.moveBlock(garden, 5, -1);
  assert.deepEqual(up.lines, ['## Beds', '- Bed two', '  - Beans', '- Bed one', '  - Tomatoes', '    - Cherry', '  - Basil', '- Tools']);
  assert.equal(up.at, 1);
  const down = O.moveBlock(garden, 1, 1);
  assert.deepEqual(down.lines.slice(1, 4), ['- Bed two', '  - Beans', '- Bed one']);
  assert.equal(down.at, 3);
  assert.equal(O.moveBlock(garden, 2, -1), null, 'the first child has nothing above it to pass');
});

test('outline: Tab moves an item and its children one level in, in the note’s own indent', () => {
  assert.equal(O.listIndentUnit(garden), '  ');
  const inn = O.shiftBlock(garden, 4, false, '  ');
  assert.deepEqual(inn.lines.slice(2, 5), ['  - Tomatoes', '    - Cherry', '    - Basil']);
  assert.equal(O.shiftBlock(garden, 2, false, '  '), null, 'a first child has no sibling to go under');
  const out = O.shiftBlock(garden, 2, true, '  ');
  assert.deepEqual(out.lines.slice(2, 4), ['- Tomatoes', '  - Cherry']);
  assert.equal(O.listIndentUnit(['- a', '\t- b']), '\t');
});

test('outline: Ctrl+Enter makes an item a task, ticks it, and unticks it', () => {
  assert.equal(O.toggleTaskLine('  - Water'), '  - [ ] Water');
  assert.equal(O.toggleTaskLine('  - [ ] Water'), '  - [x] Water');
  assert.equal(O.toggleTaskLine('  - [x] Water'), '  - [ ] Water');
  assert.equal(O.toggleTaskLine('Water'), '- [ ] Water');
  assert.equal(O.itemWords('  - [ ] Water the beans'), 'Water the beans');
});

test('comments: an anchor finds its words again after edits before them and repeats elsewhere', () => {
  const text = 'Plant the beans. Water the beans daily. Pick the beans.';
  const from = text.indexOf('Water the beans');
  const anchor = C.anchorFor(text, from, from + 'Water the beans'.length);
  const edited = 'In spring: ' + text;
  const at = C.placeAnchor(edited, anchor);
  assert.equal(edited.slice(at.from, at.to), 'Water the beans');
  assert.equal(at.from, from + 'In spring: '.length);
  // The quote "the beans" repeats: the context either side picks the right one.
  const b = text.indexOf('the beans', from);
  const a2 = C.anchorFor(text, b, b + 9);
  const moved = 'Note. ' + text;
  assert.equal(C.placeAnchor(moved, a2).from, b + 6);
  assert.equal(C.placeAnchor('Something else entirely.', anchor), null);
});

// 3.1 (9 Dec 2026, polish 2): the panel said "Words removed" on threads whose words were still in the note when it was
// drawn before the note's editor opened. A thread is gone only when its words are truly missing from words we have.
test('comments: the panel calls a thread gone only when its words are truly missing', () => {
  const text = 'Notes from the weekend. The soil test came back slightly acid, so lime goes on first.\n\n## Beds\n- Beans on the trellis\n';
  const anchorOf = (q) => C.anchorFor(text, text.indexOf(q), text.indexOf(q) + q.length);
  const threads = [
    { id: 'b', anchor: anchorOf('Beans on the trellis'), resolved: false, messages: [] },
    { id: 'a', anchor: anchorOf('slightly acid'), resolved: false, messages: [] },
  ];
  const look = (t) => C.panelThreads(t, threads).map((p) => `${p.thread.id}:${p.gone ? 'gone' : t === undefined ? 'kept' : t.slice(p.at.from, p.at.to)}`);
  // Words not to hand yet (the editor still opening): nothing is gone, in note order.
  assert.deepEqual(look(undefined), ['a:kept', 'b:kept']);
  // Unchanged, and after edits before, after and between the anchors: every thread finds its words.
  assert.deepEqual(look(text), ['a:slightly acid', 'b:Beans on the trellis']);
  assert.deepEqual(look('Saturday. ' + text), ['a:slightly acid', 'b:Beans on the trellis']);
  assert.deepEqual(look(text + '- Lettuce in the shade\n'), ['a:slightly acid', 'b:Beans on the trellis']);
  assert.deepEqual(look(text.replace('## Beds', '## Raised beds')), ['a:slightly acid', 'b:Beans on the trellis']);
  // An edit inside the words: the editor's marks carry the new words to the anchor; until then the old words are missing.
  const inside = text.replace('slightly acid', 'slightly very acid');
  assert.deepEqual(look(inside), ['b:Beans on the trellis', 'a:gone']);
  const followed = [{ ...threads[1], anchor: C.anchorFor(inside, inside.indexOf('slightly very acid'), inside.indexOf('slightly very acid') + 18) }, threads[0]];
  assert.deepEqual(C.panelThreads(inside, followed).map((p) => p.gone), [false, false]);
  // Words deleted: that one thread is gone, the other stays.
  assert.deepEqual(look(text.replace('slightly acid', 'fine')), ['b:Beans on the trellis', 'a:gone']);
});

test('comments: @mentions name people, and the sidecar sits inside the notes folder', () => {
  assert.deepEqual(C.mentionsIn('Can @Ana Reyes check this? cc @[[Tom Wu]]'), ['Tom Wu', 'Ana Reyes']);
  assert.equal(C.mentionsPerson('ask @Ana about it', 'Ana Reyes'), true);
  assert.equal(C.mentionsPerson('ask @Bea about it', 'Ana Reyes'), false);
  assert.equal(C.commentsFileFor('Garden/Beds.md'), '.neuralvault/comments/Garden/Beds.md.json');
  assert.equal(C.commentsFileFor('../outside.md'), null);
  const healed = C.readComments({ threads: [{ id: 't1', anchor: { quote: 'x' }, messages: [{ id: 'm', text: 'hi' }] }, { bad: true }] });
  assert.equal(healed.threads.length, 1);
  assert.equal(healed.threads[0].messages[0].author, 'Someone');
});

test('writing in place: the answer is cleaned and placed over the selection, or after it to continue', () => {
  assert.equal(W.cleanAnswer('Here is the rewritten passage:\n\n```\nShorter words.\n```'), 'Shorter words.');
  assert.equal(W.cleanAnswer('“Quoted.”'), 'Quoted.');
  const note = 'Intro.\n\nThe beds was watered daly.\n';
  const from = note.indexOf('The');
  const to = note.indexOf('\n', from);
  assert.equal(W.placeAnswer(note, from, to, 'spelling', 'The beds were watered daily.'), 'Intro.\n\nThe beds were watered daily.\n');
  assert.equal(W.placeAnswer('- one', 0, 5, 'continue', '- two'), '- one\n- two');
  assert.match(W.writeAsk('translate', 'Kia ora', 'French'), /into French/);
  assert.equal(W.isWriteAction('rewrite'), true);
  assert.equal(W.isWriteAction('delete-everything'), false);
});

test('writing in place: requests go through the app’s chosen model and land as suggested changes', () => {
  const main = readFileSync(path.join(root, 'src/main/waveA.ts'), 'utf8');
  assert.match(main, /deps\.askText\(WRITE_SYSTEM/);
  assert.match(main, /deps\.offer\(r, text, after\)/, 'never written over: offered as suggested changes');
  assert.match(main, /isPrivatePath\(r\)/, 'private notes never go to the model');
});

test('mind map: headings and list items become branches, tasks are marked, folds hide children', () => {
  const tree = M.mindTree('# Backyard\n\nWords.\n\n## Beds\n- Bed one\n  - [ ] Tomatoes\n## Tools\n- [x] Spade\n', 'Backyard');
  assert.equal(tree.label, 'Backyard');
  assert.deepEqual(tree.children.map((c) => c.label), ['Beds', 'Tools']);
  assert.equal(tree.children[0].children[0].children[0].kind, 'task');
  assert.equal(tree.children[1].children[0].kind, 'done');
  assert.equal(tree.children[0].children[0].line, 5);
  const open = M.layoutMap(tree, new Set());
  assert.equal(open.length, 6);
  assert.ok(open.some((p) => p.side > 0) && open.some((p) => p.side < 0), 'branches on both sides');
  const folded = M.layoutMap(tree, new Set([4]));
  assert.equal(folded.length, 4);
  assert.equal(folded.find((p) => p.node.line === 4).hidden, 2);
  assert.equal(M.plainLabel('**Bold** [[Notes/Plan|the plan]] and [site](https://x.test)'), 'Bold the plan and site');
});

test('media: video, audio and file links are players; time stamps read both ways', () => {
  assert.deepEqual(E.mediaOf('https://www.youtube.com/watch?v=abcDEF12345&t=1m5s'), { kind: 'youtube', url: 'https://www.youtube.com/watch?v=abcDEF12345&t=1m5s', id: 'abcDEF12345', start: 65 });
  assert.equal(E.mediaOf('https://youtu.be/abcDEF12345').id, 'abcDEF12345');
  assert.equal(E.mediaOf('https://vimeo.com/123456789').kind, 'vimeo');
  assert.equal(E.mediaOf('https://example.test/talk.mp3').kind, 'audio');
  assert.equal(E.mediaOf('https://example.test/page'), null);
  assert.match(E.playerUrl(E.mediaOf('https://youtu.be/abcDEF12345'), 90), /youtube-nocookie\.com\/embed\/abcDEF12345\?enablejsapi=1.*start=90/);
  assert.equal(E.lineLink('[Talk](https://example.test/a.mp4)'), 'https://example.test/a.mp4');
  assert.equal(E.lineLink('see https://example.test'), null);
  assert.equal(E.stampSeconds('[12:34]'), 754);
  assert.equal(E.stampSeconds('1:02:03'), 3723);
  assert.equal(E.stampSeconds('1:75'), null);
  assert.equal(E.formatStamp(75), '1:15');
  assert.equal(E.formatStamp(3723), '1:02:03');
  assert.deepEqual([...'at [1:15] and [2:00](x) and [0:05]'.matchAll(E.STAMP)].map((m) => m[1]), ['1:15', '0:05']);
});

const bib = `@article{smith2020,
  author = {Smith, Jane and Lee, Kim},
  title = {Composting at {Home}},
  journal = {Soil Notes},
  year = 2020,
  volume = {4},
  pages = {10--20},
  doi = {10.1000/soil.4}
}
@comment{skip me}
@book{lee2019, author = "Kim Lee", title = "The Soil Guide", publisher = "Garden Press", year = "2019"}`;

test('citations: BibTeX and CSL JSON read into works by key', () => {
  const refs = B.parseBibtex(bib, 'refs.bib');
  assert.deepEqual(refs.map((r) => r.key), ['smith2020', 'lee2019']);
  assert.deepEqual(refs[0].authors, ['Smith, Jane', 'Lee, Kim']);
  assert.equal(refs[0].title, 'Composting at Home');
  assert.equal(refs[0].pages, '10–20');
  assert.deepEqual(refs[1].authors, ['Lee, Kim']);
  const csl = B.parseCslJson(JSON.stringify([{ id: 'brown2021', type: 'article-journal', author: [{ family: 'Brown', given: 'Al' }], title: 'Worms', issued: { 'date-parts': [[2021, 3]] }, 'container-title': 'Dirt' }]));
  assert.equal(csl[0].year, '2021');
  assert.equal(csl[0].container, 'Dirt');
  const lib = B.libraryFrom([{ rel: 'refs.bib', text: bib }, { rel: 'more.csl.json', text: '[{"id":"smith2020","title":"Duplicate"}]' }]);
  assert.equal(lib.get('smith2020').title, 'Composting at Home', 'the first file to name a key wins');
});

test('citations: [@key] citations, short forms and the bibliography', () => {
  assert.deepEqual(B.parseCitation('@smith2020, p. 12; @lee2019'), [{ key: 'smith2020', locator: 'p. 12' }, { key: 'lee2019', locator: '' }]);
  assert.deepEqual(B.parseCitation('not a cite'), []);
  const lib = B.libraryFrom([{ rel: 'refs.bib', text: bib }]);
  assert.equal(B.shortCite(lib.get('smith2020'), 'smith2020'), 'Smith and Lee 2020');
  assert.equal(B.shortCite(lib.get('lee2019'), 'lee2019', 'ch. 2'), 'Lee 2019, ch. 2');
  const text = 'Compost [@smith2020] and soil [@lee2019; @ghost].\n\n```bibliography\n```\n';
  assert.deepEqual(B.citedKeys(text), ['smith2020', 'lee2019', 'ghost']);
  const out = B.bibliography(text, lib);
  assert.deepEqual(out.refs.map((r) => r.key), ['lee2019', 'smith2020']);
  assert.deepEqual(out.missing, ['ghost']);
  assert.equal(B.bibEntry(lib.get('smith2020')), 'Smith, J. and Lee, K. (2020). Composting at Home. Soil Notes, vol. 4, pp. 10–20. https://doi.org/10.1000/soil.4');
});

test('wave A is joined into the shared registries in marked blocks', () => {
  const read = (f) => readFileSync(path.join(root, f), 'utf8');
  assert.match(read('src/renderer/src/state/commands.ts'), /\/\* wave A \*\/ \.\.\.WAVE_A_COMMANDS/);
  assert.match(read('src/renderer/src/editor/setup.ts'), /\/\* wave A \*\/ waveAExtensions\(host\.path\)/);
  assert.match(read('src/main/app.ts'), /\/\* wave A \*\/ registerWaveA\(handle/);
  assert.match(read('src/preload/index.ts'), /\/\* wave A \*\/\n\s+\/\*\* Comments kept beside notes/);
  const main = read('src/renderer/src/main.tsx');
  assert.ok(main.indexOf('premium-31-waveA.css') < main.indexOf("'./styles/kit.css'"), 'kit.css still loads last');
});
