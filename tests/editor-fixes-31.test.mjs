// node --test tests/editor-fixes-31.test.mjs - 3.1 review round 3 (9 Dec 2026), the editor and renderer pieces: media
// links with a stray %, outline Tab and Ctrl+Enter at the edges, comment marks that outlive their words or their
// editor, query blocks that answer out of order, citation links, the bibliography after a reference edit, sketches
// after a save, and writing in place while its question is open. Each check fails without its fix.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => path.join(root, 'src', p);
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-edfix31-'));
const tick = () => new Promise((r) => setTimeout(r, 0));

// The app's stores and dialogs, stood in for: each name calls globalThis.__stub[module][name] so a test can steer it.
const STUBS = {
  'state/store': ['toast', 'getState', 'showError'],
  'state/actions': ['openAtLine', 'openPath', 'activePath'],
  'state/comments': ['loadComments', 'onComments', 'openCommentsPanel', 'placed', 'threadsMoved'],
  'state/docs': [],
  'lib/resolve': ['resolveFile', 'fileUrl'],
  'lib/links': ['linkTarget'],
  'lib/errors': ['errorMessage'],
  'components/Dialogs': ['prompt', 'confirm'],
};
const stubOf = (mod) => {
  const names = STUBS[mod].map((n) => `export const ${n} = (...a) => globalThis.__stub[${JSON.stringify(mod)}].${n}(...a);`);
  if (mod === 'state/docs') names.push(`export const docs = new Proxy({}, { get: (_, k) => (...a) => globalThis.__stub['state/docs'][k](...a) });`);
  return names.join('\n');
};
globalThis.__stub = {
  'state/store': { toast: () => {}, getState: () => ({ canEdit: true }), showError: () => {} },
  'state/actions': { openAtLine: () => {}, openPath: () => {}, activePath: () => null },
  'state/comments': { loadComments: () => new Promise(() => {}), onComments: () => () => {}, openCommentsPanel: () => {}, placed: () => [], threadsMoved: () => {} },
  'state/docs': { text: () => null, readThrough: async () => '', writeThrough: async () => {} },
  'lib/resolve': { resolveFile: (t) => t, fileUrl: (r) => `nv-file://${r}` },
  'lib/links': { linkTarget: (r) => r },
  'lib/errors': { errorMessage: (e) => String(e?.message ?? e) },
  'components/Dialogs': { prompt: async () => null, confirm: async () => true },
};

// A small stand-in for the page: enough for widgets and blocks that make elements and fill them.
class El {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.className = '';
    this.innerHTML = '';
    this.listeners = {};
    this.own = '';
    this.isConnected = true;
    const el = this;
    this.classList = { add: (c) => (el.className += ` ${c}`), remove: () => {}, contains: (c) => el.className.split(' ').includes(c) };
  }
  set textContent(t) {
    this.own = String(t);
    this.children = [];
  }
  get textContent() {
    return this.own + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('');
  }
  append(...c) {
    this.children.push(...c);
  }
  appendChild(c) {
    this.children.push(c);
    return c;
  }
  replaceChildren(...c) {
    this.children = c;
    this.own = '';
  }
  setAttribute(k, v) {
    this[`attr:${k}`] = v;
  }
  addEventListener(type, fn) {
    (this.listeners[type] ??= []).push(fn);
  }
  removeEventListener() {}
  remove() {}
  all() {
    return [this, ...this.children.flatMap((c) => (typeof c === 'string' ? [] : c.all()))];
  }
}
globalThis.document ??= { createElement: (t) => new El(t), createDocumentFragment: () => new El('#frag'), body: new El('body'), documentElement: new El('html'), addEventListener() {}, removeEventListener() {} };
globalThis.window ??= globalThis;
globalThis.location ??= { origin: 'app://ironleaf' };

let CM, OL, ME, CMT, QB, CIT, SK, WIP, SC, LP, TC;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const renderer = src('renderer/src');
  const stubs = {
    name: 'nv-stubs',
    resolveId(id, importer) {
      if (!importer || !id.startsWith('.')) return null;
      const abs = path.resolve(path.dirname(importer), id).replace(/\.tsx?$/, '');
      const rel = path.relative(renderer, abs).split(path.sep).join('/');
      return STUBS[rel] ? `\0stub:${rel}` : null;
    },
    load(id) {
      return id.startsWith('\0stub:') ? stubOf(id.slice(6)) : null;
    },
  };
  const entries = {
    cm: `export { EditorState, EditorSelection, Transaction } from ${JSON.stringify(path.join(root, 'node_modules/@codemirror/state/dist/index.js'))};\nexport { EditorView, keymap } from ${JSON.stringify(path.join(root, 'node_modules/@codemirror/view/dist/index.js'))};`,
    ol: `export * from ${JSON.stringify(src('renderer/src/editor/outliner.ts'))};`,
    me: `export * from ${JSON.stringify(src('renderer/src/editor/mediaEmbed.ts'))};`,
    cmt: `export * from ${JSON.stringify(src('renderer/src/editor/commentMarks.ts'))};`,
    qb: `export * from ${JSON.stringify(src('renderer/src/lib/queryBlock.ts'))};`,
    cit: `export * from ${JSON.stringify(src('renderer/src/editor/citations.ts'))};`,
    sk: `export * from ${JSON.stringify(src('renderer/src/editor/sketchBlock.ts'))};`,
    wip: `export * from ${JSON.stringify(src('renderer/src/editor/writeInPlace.ts'))};`,
    sc: `export * from ${JSON.stringify(src('shared/citations.ts'))};\nexport { newDrawingText } from ${JSON.stringify(src('shared/drawing.ts'))};`,
    lp: `export { repeatTitleRange } from ${JSON.stringify(src('renderer/src/editor/repeatTitle.ts'))};`,
    tc: `export { offerParent } from ${JSON.stringify(src('renderer/src/editor/taskChips.ts'))};`,
  };
  const input = {};
  for (const [n, code] of Object.entries(entries)) {
    const e = path.join(work, `${n}.ts`);
    writeFileSync(e, code);
    input[n] = e;
  }
  await build({ input, platform: 'node', plugins: [stubs], output: { dir: path.join(work, 'out'), format: 'esm', entryFileNames: '[name].mjs' }, logLevel: 'silent' });
  [CM, OL, ME, CMT, QB, CIT, SK, WIP, SC, LP, TC] = await Promise.all(Object.keys(entries).map((n) => import(pathToFileURL(path.join(work, 'out', `${n}.mjs`)).href)));
});
after(() => rmSync(work, { recursive: true, force: true }));

/** An editor stand-in: a real state, and dispatch that moves it on (as the editor does). */
function fakeView(state, extra = {}) {
  const v = {
    state,
    dispatched: [],
    dom: { isConnected: true, classList: { add() {}, remove() {} } },
    visibleRanges: [],
    dispatch(...specs) {
      const tr = specs.length === 1 && specs[0] instanceof CM.Transaction ? specs[0] : v.state.update(...specs);
      v.dispatched.push(tr);
      v.state = tr.state;
    },
    ...extra,
  };
  return v;
}

// ── #11 media links ───────────────────────────────────────────────────────────────────────────────────────────────
test('#11 a link with a stray % never stops the editor; a media file named with one still plays', () => {
  assert.doesNotThrow(() => ME.mediaForLink('50%_off.pdf', 'Notes/a.md'));
  assert.equal(ME.mediaForLink('50%_off.pdf', 'Notes/a.md'), null, 'not media: no player');
  const m = ME.mediaForLink('100%.mp3', 'Notes/a.md');
  assert.equal(m?.kind, 'audio', 'the file is still found under its own name');
  assert.equal(ME.mediaForLink('My%20song.mp3')?.kind, 'audio', 'a well-formed escape still reads');
});

// ── #13, #14 outline keys ─────────────────────────────────────────────────────────────────────────────────────────
function outlineView(doc, selection) {
  const v = fakeView(CM.EditorState.create({ doc, selection, extensions: OL.outliner('x.md', () => 'X') }));
  OL.toggleOutline(v, 'x.md');
  const key = (k) => v.state.facet(CM.keymap).flat().find((b) => b.key === k);
  return { v, key };
}

test('#13 Tab with a backwards selection ending on an item that can’t go deeper keeps the cursor where it was', () => {
  const doc = '- First item with a long title here\n- B';
  const { v, key } = outlineView(doc, { anchor: doc.length, head: 35 });
  assert.doesNotThrow(() => key('Tab').run(v));
  assert.equal(v.state.doc.toString(), '- First item with a long title here\n  - B');
  assert.equal(v.state.selection.main.head, 35, 'the cursor stays on its words');
});

test('#13 Alt+Down still lands the cursor on the moved item', () => {
  const doc = '- one\n- two\n- three';
  const { v } = outlineView(doc, { anchor: 3 });
  OL.outlineMove(v, 1);
  assert.equal(v.state.doc.toString(), '- two\n- one\n- three');
  assert.equal(v.state.selection.main.head, 6 + 3, 'same place in "one", now the second line');
});

test('#14 Ctrl+Enter on a task with two spaces after its box never puts the cursor before the line', () => {
  const first = outlineView('- [ ]  hello', { anchor: 0 });
  assert.doesNotThrow(() => first.key('Mod-Enter').run(first.v));
  assert.equal(first.v.state.doc.toString(), '- [x] hello');
  assert.equal(first.v.state.selection.main.head, 0);
  const second = outlineView('intro\n- [ ]  hello', { anchor: 6 });
  second.key('Mod-Enter').run(second.v);
  assert.equal(second.v.state.selection.main.head, 6, 'stays on its own line, not the one above');
});

// ── #15, #35 comment marks ────────────────────────────────────────────────────────────────────────────────────────
function commentSetup(doc) {
  globalThis.__stub['state/comments'].placed = (_p, text) => {
    const at = text.indexOf('target');
    return [{ at: at < 0 ? null : { from: at, to: at + 6 }, thread: { id: 't1', resolved: false, messages: [{}] } }];
  };
  const ext = CMT.commentMarks('a.md');
  const v = fakeView(CM.EditorState.create({ doc, extensions: ext[0] }));
  const inst = ext[1].create(v);
  const ranges = () => {
    const out = [];
    for (const d of v.state.facet(CM.EditorView.decorations)) {
      const set = typeof d === 'function' ? d(v) : d;
      set.between(0, v.state.doc.length, (from, to) => void out.push([from, to]));
    }
    return out;
  };
  const step = (spec) => {
    const startState = v.state;
    v.dispatch(spec);
    inst.update({ docChanged: true, view: v, state: v.state, startState, transactions: v.dispatched.slice(-1) });
  };
  return { v, inst, ranges, step };
}

test('#15 marks worked out before an edit are worked out again on the edited words', async () => {
  const doc = `${'x'.repeat(90)} target`;
  const { v, inst } = commentSetup(doc);
  inst.draw();
  // The note shrinks before the marks land.
  v.dispatch({ changes: { from: 0, to: 60 } });
  for (let i = 0; i < 4; i++) await tick();
  const sent = v.dispatched.flatMap((tr) => tr.effects).flatMap((e) => (Array.isArray(e.value) ? e.value : []));
  assert.ok(sent.length, 'the marks are drawn');
  for (const m of sent) assert.ok(m.to <= v.state.doc.length && v.state.sliceDoc(m.from, m.to) === 'target', `mark ${m.from}-${m.to} sits on its words`);
});

test('#15 an editor closed before its comments arrive is left alone', async () => {
  const { v, inst } = commentSetup('a target here');
  inst.draw();
  inst.destroy();
  for (let i = 0; i < 4; i++) await tick();
  assert.equal(v.dispatched.length, 0, 'nothing sent to a closed editor');
});

test('#35 deleting the words drops the badge too, and Undo brings the mark back', async () => {
  const { v, inst, ranges, step } = commentSetup('a target here');
  inst.draw();
  for (let i = 0; i < 4; i++) await tick();
  assert.equal(ranges().length, 2, 'underline and badge');
  step({ changes: { from: 2, to: 8 } });
  for (let i = 0; i < 4; i++) await tick();
  assert.deepEqual(ranges(), [], 'no badge left behind');
  step({ changes: { from: 2, insert: 'target' }, userEvent: 'undo' });
  for (let i = 0; i < 4; i++) await tick();
  assert.equal(ranges().length, 2, 'the mark is back with its words');
});

// ── #16, #34 query blocks ─────────────────────────────────────────────────────────────────────────────────────────
const answer = (total, extra = {}) => ({ from: ['notes'], total, rows: [], columns: [], groups: null, dateField: null, ai: [], view: 'table', unread: [], today: '2026-12-09', ...extra });
const countOf = (box) => box.all().find((e) => e.className === 'qb-count')?.textContent;
function deferred() {
  let resolve;
  const p = new Promise((r) => (resolve = r));
  return { p, resolve };
}

test('#16 a fresh answer replaces the kept one, so the next draw never goes back to the old rows', async () => {
  const answers = [answer(1), answer(2)];
  window.nv = { waveB: { query: async () => answers.shift() ?? answer(99) } };
  const box = new El('div');
  await QB.fillQueryBlock(box, 'from notes #16');
  assert.equal(countOf(box), '1');
  await QB.fillQueryBlock(box, 'from notes #16', true);
  assert.equal(countOf(box), '2');
  await QB.fillQueryBlock(box, 'from notes #16');
  assert.equal(countOf(box), '2', 'kept answer is the fresh one');
});

test('#34 two refreshes answering out of order: the later one stays drawn', async () => {
  const a = deferred();
  const b = deferred();
  const queue = [a.p, b.p];
  window.nv = { waveB: { query: () => queue.shift() } };
  const box = new El('div');
  const first = QB.fillQueryBlock(box, 'from notes #34', true);
  const second = QB.fillQueryBlock(box, 'from notes #34', true);
  b.resolve(answer(2));
  await second;
  a.resolve(answer(1));
  await first;
  assert.equal(countOf(box), '2', 'the older answer doesn’t draw over the newer one');
});

test('#34 Fill all pressed twice asks once and runs once', async () => {
  let asked = 0;
  let fills = 0;
  globalThis.__stub['components/Dialogs'].confirm = async () => {
    asked++;
    return true;
  };
  const res = answer(1, { rows: [{ kind: 'note', path: 'a.md', title: 'A', fields: {} }], ai: [{ field: 'summary', instruction: 'in 5 words' }] });
  window.nv = {
    waveB: { query: async () => res },
    waveB2: {
      aiModel: async () => ({ name: 'm', ready: true }),
      aiFill: async () => {
        fills++;
        return { ok: false, words: 'not now' };
      },
    },
  };
  const box = new El('div');
  await QB.fillQueryBlock(box, 'from notes\nai summary: in 5 words', true);
  const all = box.all().find((e) => e.className === 'qb-ai-all');
  assert.ok(all, 'the Fill all button');
  const ev = { stopPropagation() {}, preventDefault() {} };
  all.listeners.click[0](ev);
  all.listeners.click[0](ev);
  for (let i = 0; i < 20; i++) await tick();
  assert.equal(asked, 1, 'one question');
  assert.equal(fills, 1, 'one run');
  globalThis.__stub['components/Dialogs'].confirm = async () => true;
});

// ── #12, #40, #41 citations ───────────────────────────────────────────────────────────────────────────────────────
test('#12 a reference’s link is only ever a web, mail or DOI address', () => {
  const ref = (url, doi = '') => ({ key: 'k', type: 'article', authors: [], title: 'T', year: '2020', container: '', publisher: '', volume: '', pages: '', doi, url });
  for (const bad of ['javascript:alert(1)', ' javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'file:///etc/passwd', 'data:text/html,<script>1</script>', 'vbscript:x', '\u0001javascript:x', '//evil.example/x', 'ftp://x.example/a']) {
    assert.equal(SC.bibParts(ref(bad)).link, '', `${JSON.stringify(bad)} is not linked`);
    assert.ok(!SC.bibEntry(ref(bad)).includes(bad.trim()), `${JSON.stringify(bad)} not in the words either`);
  }
  assert.equal(SC.bibParts(ref('https://example.org/a')).link, 'https://example.org/a');
  assert.equal(SC.bibParts(ref('http://example.org/a')).link, 'http://example.org/a');
  assert.equal(SC.bibParts(ref('mailto:a@example.org')).link, 'mailto:a@example.org');
  assert.equal(SC.bibParts(ref('doi:10.1000/xyz')).link, 'https://doi.org/10.1000/xyz');
  assert.equal(SC.bibParts(ref('javascript:x', '10.1000/abc')).link, 'https://doi.org/10.1000/abc', 'a DOI wins and is always https');
});

test('#40 editing a work’s title redraws the bibliography and the chips', async () => {
  const bib = (title) => [{ rel: 'refs.bib', text: `@article{smith2020, title = {${title}}, author = {Smith, Ann}, year = {2020}}` }];
  let files = bib('First title');
  window.nv = { citationFiles: async () => files };
  await CIT.loadLibrary(true);
  const ext = CIT.citations();
  const doc = 'See [@smith2020].\n\n```bibliography\n```\n';
  const v = fakeView(CM.EditorState.create({ doc, selection: { anchor: 0 }, extensions: [ext, CM.EditorView.editorAttributes.of({ class: 'cm-nv-live' })] }));
  const widgets = () => {
    const out = [];
    for (const d of v.state.facet(CM.EditorView.decorations)) {
      if (typeof d === 'function') continue;
      d.between(0, v.state.doc.length, (_f, _t, deco) => void (deco.spec.widget && out.push(deco.spec.widget)));
    }
    return out;
  };
  const before = widgets().find((w) => 'titled' in w);
  assert.ok(before, 'the bibliography is drawn');
  const chips = ext[1].create(v);
  files = bib('Second title');
  await CIT.loadLibrary(true);
  for (let i = 0; i < 4; i++) await tick();
  assert.ok(v.dispatched.length, 'the open note is told the works changed');
  const now = widgets().find((w) => 'titled' in w);
  assert.ok(now && !now.eq(before), 'the bibliography is drawn again with the new title');
  chips.destroy();
});

test('#41 a hover card in Reading never stays on screen after its chip is gone', () => {
  const s = read('src/renderer/src/editor/citations.ts');
  const body = s.slice(s.indexOf('export async function hydrateCitations'));
  assert.match(body, /\.nv-cite-card\.is-floating/, 'a fresh Reading draw clears cards left from the last one');
  assert.match(body, /isConnected/, 'a card whose chip has left the page goes on the next move or key');
});

// ── #36 media frames ──────────────────────────────────────────────────────────────────────────────────────────────
test('#36 video players are remembered weakly, so closed notes let their frames go', () => {
  const s = read('src/renderer/src/editor/mediaEmbed.ts');
  assert.match(s, /const frames = new WeakMap<Window,/);
});

// ── #42, #43 sketches ─────────────────────────────────────────────────────────────────────────────────────────────
const drawingWith = (n) => JSON.stringify({ type: 'ironleaf-drawing', version: 1, elements: Array.from({ length: n }, (_, i) => ({ id: `e${i}`, type: 'rect', x: i * 10, y: 0, w: 5, h: 5 })) });

test('#42 a sketch file that can’t be read says so and never leaves a promise failing unheard', async () => {
  const unheard = [];
  const onRej = (e) => unheard.push(e);
  process.on('unhandledRejection', onRej);
  window.nv = { files: { readText: async () => 'not a drawing {' } };
  const box = new SK.SketchWidget('Sketches/broken.nvdraw', 1).toDOM();
  for (let i = 0; i < 6; i++) await tick();
  process.off('unhandledRejection', onRej);
  assert.equal(unheard.length, 0, 'no unhandled rejection');
  const art = box.children[0];
  assert.match(art.innerHTML, /can’t be read/, 'says the sketch can’t be read');
});

test('#43 a saved sketch is read again at once, not shown from the short cache', async () => {
  let text = SC.newDrawingText();
  let reads = 0;
  window.nv = {
    files: {
      readText: async () => {
        reads++;
        return text;
      },
    },
  };
  new SK.SketchWidget('Sketches/k.nvdraw', 1).toDOM();
  for (let i = 0; i < 6; i++) await tick();
  new SK.SketchWidget('Sketches/k.nvdraw', 1).toDOM();
  for (let i = 0; i < 6; i++) await tick();
  assert.equal(reads, 1, 'typing in the note reads the file once');
  text = drawingWith(2);
  new SK.SketchWidget('Sketches/k.nvdraw', 2).toDOM();
  for (let i = 0; i < 6; i++) await tick();
  assert.equal(reads, 2, 'a new version reads the file again');
});

// ── #53 writing in place ──────────────────────────────────────────────────────────────────────────────────────────
test('#53 a second write while the language question is open waits, and a note changed meanwhile isn’t sent', async () => {
  const toasts = [];
  globalThis.__stub['state/store'].toast = (t) => toasts.push(t);
  const asked = deferred();
  globalThis.__stub['components/Dialogs'].prompt = () => asked.p;
  const sent = [];
  window.nv = { writeInPlace: async (...a) => (sent.push(a), { count: 1 }) };
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
  const v = fakeView(CM.EditorState.create({ doc: 'Hello there friend', selection: { anchor: 6, head: 11 } }));
  const one = WIP.writeInPlace(v, 'a.md', 'translate');
  await tick();
  await WIP.writeInPlace(v, 'a.md', 'translate');
  assert.ok(toasts.some((t) => /Still writing/.test(t)), 'the second is told to wait');
  // The words change while the question is open.
  v.dispatch({ changes: { from: 0, to: 6 } });
  asked.resolve('French');
  await one;
  assert.equal(sent.length, 0, 'nothing sent with words that moved');
  assert.ok(toasts.some((t) => /changed/.test(t)), 'says why');
  // And it is free again afterwards.
  globalThis.__stub['components/Dialogs'].prompt = async () => 'French';
  await WIP.writeInPlace(v, 'a.md', 'translate');
  assert.equal(sent.length, 1, 'the next one goes');
  globalThis.__stub['state/store'].toast = () => {};
});

// ── Review M15: a note that is only its title ───────────────────────────────────────────────────────────────────────
test('M15 a note that is only its repeated title shows it, so typing never goes into a hidden line', () => {
  const doc = (t) => CM.EditorState.create({ doc: t }).doc;
  assert.equal(LP.repeatTitleRange(doc('# Shopping'), 'Lists/Shopping.md'), null, 'nothing after it: the title shows');
  assert.deepEqual(LP.repeatTitleRange(doc('# Shopping\n'), 'Lists/Shopping.md'), { from: 0, to: 10 }, 'the blank last line stays to type on');
  assert.deepEqual(LP.repeatTitleRange(doc('# Shopping\n\nMilk'), 'Lists/Shopping.md'), { from: 0, to: 11 }, 'with words after it, hidden as before');
});

// ── Review M19: "Tick the parent too" after a step that also adds lines ─────────────────────────────────────────────
test('M19 a tick in the same step as lines added above still offers to tick the parent', () => {
  const said = [];
  globalThis.__stub['state/store'].toast = (t) => said.push(t);
  const start = CM.EditorState.create({ doc: '- [ ] Parent\n  - [ ] b\n- [x] other' });
  const b = start.doc.line(2).from + '  - ['.length;
  const tr = start.update({ changes: [{ from: 0, insert: 'intro\n' }, { from: b, to: b + 1, insert: 'x' }], userEvent: 'input' });
  TC.offerParent({ changes: tr.changes, state: tr.state, startState: start, view: fakeView(tr.state) });
  assert.ok(said.some((t) => /Tick “Parent” too/.test(t)), 'offered for the line that was open');
  said.length = 0;
  // A line already ticked, with lines added above it, is not offered again.
  const s2 = CM.EditorState.create({ doc: 'top\n- [ ] Parent\n  - [x] a\n  - [ ] b' });
  const t2 = s2.update({ changes: [{ from: 0, insert: 'one\ntwo\n' }, { from: s2.doc.line(3).to, insert: ' more' }], userEvent: 'input' });
  TC.offerParent({ changes: t2.changes, state: t2.state, startState: s2, view: fakeView(t2.state) });
  assert.equal(said.length, 0, 'nothing offered');
  globalThis.__stub['state/store'].toast = () => {};
});
