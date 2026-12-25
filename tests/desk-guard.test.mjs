// What fails never takes the window with it (src/renderer/src/desk/Guard.tsx): a page says so in its own sheet, what
// hangs over the desk goes away, says so once at the foot and is tried again at the next press, and everything else
// stands.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { load } from './desk-load.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const { Guard, EachGuard } = await load('src/renderer/src/desk/Guard.tsx');

let heard;
let logged;
const quiet = console.error;
beforeEach(() => {
  heard = new Map();
  logged = [];
  globalThis.window = {
    addEventListener: (e, fn) => heard.set(e, fn),
    removeEventListener: (e) => heard.delete(e),
    nv: { errors: { report: (r) => (logged.push(r), Promise.resolve()) } },
  };
  console.error = () => {};
});
afterEach(() => {
  console.error = quiet;
  delete globalThis.window;
});

/** A guard standing in the window, as React would drive it. */
function standing(props) {
  const g = new Guard({ children: 'standing', name: 'a thing', ...props });
  g.setState = (next) => Object.assign(g.state, next);
  g.componentDidMount();
  return g;
}
function fail(g) {
  Object.assign(g.state, Guard.getDerivedStateFromError());
  g.componentDidCatch(new Error('boom'), { componentStack: '\n    at Choosing' });
}
const wordsOf = (el) => (typeof el === 'string' ? [el] : Array.isArray(el) ? el.flatMap(wordsOf) : el?.props ? wordsOf(el.props.children) : []);

test('a page that fails says so in its own sheet, with a way to try again', () => {
  const g = standing({ kind: 'page', name: 'note', place: 'note\na.md' });
  assert.equal(g.render(), 'standing');
  fail(g);
  const words = wordsOf(g.render());
  for (const w of ['This page couldn’t be shown.', 'Your notes are safe.', 'Try again', 'Copy details']) assert.ok(words.includes(w), w);
  assert.equal(heard.size, 0, 'and waits to be asked');
  assert.equal(logged[0].name, 'note');
  assert.match(logged[0].components, /Choosing/);
});

test('a failed page gives way when the person moves on in its sheet, not when it fails as it opens', () => {
  const g = standing({ kind: 'page', place: 'a' });
  fail(g);
  g.componentDidUpdate({ place: 'before' }, { failed: false });
  assert.equal(g.state.failed, true, 'it failed on the way in: its words stay');
  g.props = { ...g.props, place: 'b' };
  g.componentDidUpdate({ place: 'a' }, { failed: true });
  assert.equal(g.state.failed, false);
});

test('what hangs over the desk goes away, is put away, and is tried again at the next press', () => {
  const said = [];
  let away = 0;
  const g = standing({ kind: 'over', name: 'slip 1', say: (w) => said.push(w), onFail: () => away++ });
  fail(g);
  assert.equal(g.render(), null);
  assert.equal(away, 1);
  assert.deepEqual(said, ['That couldn’t be shown. Your notes are safe.']);
  heard.get('pointerdown')();
  assert.equal(g.render(), 'standing');
  assert.equal(heard.size, 0, 'nothing is left listening');
  fail(g);
  assert.equal(said.length, 1, 'failing at every press is said once');
  g.componentWillUnmount();
  assert.equal(heard.size, 0);
});

test('each thing is held on its own', () => {
  const el = (type) => ({ $$typeof: Symbol.for('react.transitional.element'), type, props: {}, key: null });
  const each = EachGuard({ name: 'over', children: [el('a'), false, el('b')] });
  assert.deepEqual(each.filter((c) => c?.type === Guard).map((c) => c.props.name), ['over 1', 'over 3']);
});

test('nothing in the window stands outside a guard', () => {
  const desk = read('src/renderer/src/desk/Desk.tsx');
  const drawn = desk.slice(desk.indexOf('<div className="d-app"'), desk.indexOf('const NoticesLate'));
  let depth = 0;
  const loose = [];
  for (const line of drawn.split('\n')) {
    const inside = depth > 0 || line.includes('<EachGuard');
    if (!inside) for (const m of line.matchAll(/<([A-Z]\w+)/g)) if (m[1] !== 'LockNotice') loose.push(m[1]);
    depth += (line.match(/<EachGuard/g) ?? []).length - (line.match(/<\/EachGuard>/g) ?? []).length;
  }
  assert.deepEqual(loose, []);
  assert.match(read('src/renderer/src/main.tsx'), /<Guard kind="app"/);
});
