// node --test tests/window-send.test.mjs — a note sent and taken back in the real window: a page is made for somebody, the
// file that comes back is dropped on the note, its answers stand in pencil with the note untouched on the disk, and one is
// kept, taken back with Undo, and another rubbed out. The side that keeps files is the real one (src/main/parts/send.ts).
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { load } from './desk-load.mjs';
import { openWindow, wait } from './window-kit.mjs';

const NOTE = 'Your price for the tap: [ your price ]\n\nYou could start [ day: when you could start ]\n\n- [ ] The water can be off\n';
const CALLS = ['list', 'make', 'take', 'settle', 'stop', 'moved', 'bringBack', 'show', 'copy'];
const channel = (name) => `send:${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

let w;
let out;
before(async () => {
  w = await openWindow({ notes: (dir) => writeFileSync(path.join(dir, 'Kitchen tap.md'), NOTE) });
  await w.size(1440, 900);
  out = path.join(w.h.work, 'sent');
  mkdirSync(out);
  process.env.NV_TEST_EXPORT_DIR = out;
  const { registerSend } = await load('src/main/parts/send.ts', { electron: 'export const app = { isPackaged: false, getPath: () => "" }, clipboard = {}, shell = {}; export class ClipboardItem {}' });
  const kept = {};
  registerSend((name, fn) => (kept[name] = fn), {
    root: () => w.h.vaultDir, dataDir: path.join(w.h.work, 'data'), libraryKey: () => 'k', me: () => null,
    send: (_channel, record) => void w.ev(`window.__sendHeard?.(${JSON.stringify(record)})`),
    index: { has: (rel) => w.file(rel) !== null, resolve: () => null },
  });
  const { services } = w.h;
  const { invoke } = services;
  services.invoke = (name, args) => (kept[name] ? kept[name](...args) : invoke(name, args));
  // The made-up window hands over what src/preload/index.ts names; this part's calls are added to it here.
  await w.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    let nv;
    const ask = (channel) => async (...args) => {
      const r = await (await fetch('/rpc', { method: 'POST', body: JSON.stringify({ channel, args }) })).json();
      if (!r.ok) throw new Error(r.error);
      return r.result;
    };
    const send = { onChanged: (cb) => { window.__sendHeard = cb; return () => {}; }, ${CALLS.map((c) => `${c}: ask('${channel(c)}')`).join(', ')} };
    const files = new Proxy({}, { get: (_, k) => (k === 'pathOf' ? () => '' : nv.files[k]) });
    // The harness keeps no comments: what would be written is caught here.
    const comments = new Proxy({}, { get: (_, k) => (k === 'write' ? (path, said) => Promise.resolve(void (window.__comments = said)) : nv.comments[k]) });
    Object.defineProperty(window, 'nv', { set: (v) => { nv = v; }, get: () => nv && new Proxy(nv, { get: (_, k) => (k === 'send' ? send : k === 'files' ? files : k === 'comments' ? comments : nv[k]) }) });
  })()` });
  await w.send('Page.navigate', { url: `${w.h.origin}/harness.html` });
  await w.until(`typeof window.__sendHeard !== 'undefined' || !!document.querySelector('${w.FRONT}')`, 'the window opens again', 30000);
}, { timeout: 200000 });
after(() => w?.close());

const pencil = () => w.ev(`[...document.querySelectorAll('${w.FRONT} .x-send-said .cm-nv-sg-add')].map((e) => e.textContent)`);
const bar = () => w.ev(`[...document.querySelectorAll('${w.FRONT} .n-bar')].map((e) => e.innerText.replace(/\\s+/g, ' ')).join(' / ')`);
let page;

test('a page is made for somebody, and the note says who has it', { timeout: 60000 }, async () => {
  await w.go('Kitchen tap');
  await w.until(`document.querySelectorAll('${w.FRONT} .x-send-ask').length >= 2`, 'the places to fill in are marked');
  await w.go('Send it to be filled in');
  await w.until(`document.activeElement?.tagName === 'TEXTAREA' && document.activeElement.closest('.d-slip')`, 'the names can be typed');
  await w.type('Sam Whitlock');
  await w.until(`document.querySelector('.d-slip iframe')?.srcdoc.includes('For Sam Whitlock')`, 'the page is shown as Sam will have it');
  assert.deepEqual(await w.lint(), []);
  await w.press('.d-slip .d-btn', /^\s*Make the file/);
  await w.until(`/ready to send/.test(document.querySelector('.d-slip[open]')?.innerText)`, 'the file is made');
  await wait(500);
  assert.deepEqual(await w.lint(), []);
  assert.deepEqual(readdirSync(out), ['Kitchen tap (for Sam Whitlock).html']);
  page = readFileSync(path.join(out, 'Kitchen tap (for Sam Whitlock).html'), 'utf8');
  await w.key('Escape');
  await w.until(`!document.querySelector('.d-slip[open]')`, 'the slip goes');
  assert.match(await bar(), /^Sent to Sam on \w{3} \d+ \w{3}\. Not back yet\./);
  assert.equal(w.file('Kitchen tap.md'), NOTE, 'nothing is written in the note');
});

test('what comes back stands in pencil, and is written only when it is kept', { timeout: 60000 }, async () => {
  const answers = { name: 'Sam', at: '2026-12-10T09:00:00Z', gaps: { g1: '$240 [[Diary]]', g2: '2026-12-17' }, ticks: { t4: true }, words: {}, remarks: { l2: 'After 10 is best' } };
  const back = page.replace('"answers":null', () => `"answers":${JSON.stringify(answers)}`);
  await w.ev(`(() => {
    const data = new DataTransfer();
    data.items.add(new File([${JSON.stringify(back).replaceAll('<', '\\u003c')}], 'Kitchen tap (from Sam).html', { type: 'text/html' }));
    document.querySelector('${w.FRONT} .cm-content').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
  })()`);
  await w.until(`document.querySelectorAll('${w.FRONT} .x-send-said').length === 3`, 'the answers are in pencil');
  assert.deepEqual(await pencil(), ['$240 [[Diary]]', 'Thu 17 Dec 2026', 'Ticked']);
  assert.match(await bar(), /^4 answers from Sam Whitlock \(by file\), in pencil\./, 'nobody is waited for any more');
  assert.match(await w.ev(`document.querySelector('${w.FRONT} .x-send-under').innerText`), /After 10 is best/);
  assert.equal(w.file('Kitchen tap.md'), NOTE, 'opening an answer writes nothing');
  assert.deepEqual((await w.lint()).filter((f) => !/cm-nv-block/.test(f)), []);

  await w.press(`${w.FRONT} .x-send-said .cm-nv-sg-keep`, /240/);
  const kept = await w.saved('Kitchen tap.md', (t) => t.includes('$240'), 'the price is written');
  assert.ok(kept.startsWith('Your price for the tap: $240 \\[\\[Diary]]\n'), kept.slice(0, 80));
  assert.equal((await pencil()).length, 2);

  await w.press(`${w.FRONT} .cm-content`);
  await w.key('Control+z');
  await w.saved('Kitchen tap.md', (t) => t === NOTE, 'Undo takes it out');
  await w.until(`document.querySelectorAll('${w.FRONT} .x-send-said').length === 3`, 'and the answer is in pencil again');

  await w.press(`${w.FRONT} .x-send-said .cm-nv-sg-discard`, /17 Dec/);
  await w.until(`document.querySelectorAll('${w.FRONT} .x-send-said').length === 2`, 'one rubbed out goes');
  await w.press(`${w.FRONT} .n-bar .d-btn`, /^\s*Keep all/);
  const all = await w.saved('Kitchen tap.md', (t) => t.includes('- [x]'), 'the rest is written');
  assert.match(all, /You could start \[ day: when you could start \]/, 'what was rubbed out stays a gap');
  await w.until(`window.__comments?.threads.length === 1`, 'the remark is a comment');
  const [thread] = await w.ev('window.__comments.threads');
  assert.match(thread.anchor.quote, /^You could start/, 'and it is on the line it was about, though a longer line went in above');
  assert.equal(thread.messages[0].author, 'Sam Whitlock (by file)');
  assert.deepEqual(await w.errors(), []);
});

test('it can be looked at first, from there, and that comes back to it', { timeout: 60000 }, async () => {
  await w.go('Send it to be filled in');
  await w.until(`document.querySelector('.x-send-slip[open]')`, 'the slip');
  await wait(500);
  await w.press('.x-send-slip .d-btn', /^Before it goes$/);
  await w.until(`document.querySelector('.x-bf-slip[open]')?.innerText.includes('Kitchen tap') || document.querySelector('.x-bf-slip[open] .x-bf-page')`, 'what is worth a look');
  await wait(500);
  await w.press('.x-bf-slip .d-btn', /^Close$/);
  await w.until(`!document.querySelector('.x-bf-slip[open]') && document.querySelector('.x-send-slip[open]')`, 'and back');
  await w.key('Escape');
});
