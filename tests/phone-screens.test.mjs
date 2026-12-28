// SPDX-License-Identifier: AGPL-3.0-or-later
// The phone's pages in a real browser, under the policy they are served with, over made-up notes: everything fits the
// glass at every size, everything you press is big enough for a thumb, what is half typed survives a sync, a page is
// where you left it, the line at the foot does what it says, and someone who can only read is never offered a pen.
// node --test tests/phone-screens.test.mjs
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { startBrowser } from './vault-controls-harness.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-phone-screens-'));
const T = { timeout: 120000 };
let server;
let page;

/** A stand-in for the controller: the same snapshot, made from the notes below, and a list of what it was asked to do. */
const STAND = `
import ${JSON.stringify(path.join(root, 'phone/src/styles.css'))};
import { PhoneApp } from ${JSON.stringify(path.join(root, 'phone/src/app.ts'))};
import { dailyNoteFor, dueNow, isoToday, meetingsOn, phoneRecordingsOf, tasksOf, titleOf } from ${JSON.stringify(path.join(root, 'phone/src/model.ts'))};
import { readProps } from ${JSON.stringify(path.join(root, 'src/shared/frontmatter.ts'))};
const q = new URLSearchParams(location.search);
const role = q.get('role') ?? 'own';
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return isoToday(d); };
const today = day(0);
const long = 'Pneumonoultramicroscopicsilicovolcanoconiosis/and-one-unbroken-run-of-letters-that-goes-on-well-past-the-edge';
const files = [
  ['Daily/' + today + '.md', '# ' + today + '\\n\\nFirst coat on the back wall. See [[' + day(-365) + ']].\\n\\n- [ ] Ring the painter\\n'],
  ['Projects/Harbour Street.md', '---\\ntype: project\\n---\\n# Harbour Street\\n\\n- [ ] Book the water filter 📅 ' + day(-5) + '\\n- [ ] Paint the back wall 📅 ' + today + '\\n- [ ] Hang the menu boards 📅 ' + day(1) + '\\n- [ ] Order cups 📅 ' + day(40) + '\\n- [ ] Name the blend\\n- [x] Sign the lease\\n'],
  ['Meetings/' + today + ' Fit-out check-in.md', '---\\ntype: meeting\\ndate: ' + today + '\\ntime: "23:30"\\n---\\n# Fit-out check-in\\n'],
  ['Notes/Wide things.md', '# Wide things\\n\\n' + long + '\\n\\n| Lot | Weight | Where it came from | Who carried it | What it cost us |\\n| --- | ---: | --- | --- | ---: |\\n| Huila | 60 kg | A hillside in Colombia | Leo Marsh | $1,140.00 |\\n\\n\`\`\`\\n' + long + long + '\\n\`\`\`\\n\\n> [!warning] Mind the step\\n> It is wet.\\n\\n![[Files/shopfront.jpg]]\\n'],
  ['Notes/Cupping scores.md', '# Cupping scores\\n\\n## By lot\\n\\n| Lot | Score |\\n| --- | ---: |\\n| Huila | 87 |\\n\\nThe Huila won by a point, and it was the only one that still tasted of fruit once the cup had gone cold on the bench.\\n'],
  ...Array.from({ length: 30 }, (_, i) => ['Notes/Tasting ' + (i + 1) + '.md', '# Tasting ' + (i + 1) + '\\n\\nStone fruit, then a little cocoa as it cools. Cup ' + (i + 1) + ' of thirty.\\n']),
].map(([path, text], i) => { const props = readProps(text) ?? {}; return { path, text, props, title: titleOf(path, props), mtime: Date.now() - i * 3600e3, pending: i === 1 }; });
const msg = (id, senderName, body, more = {}) => ({ id, senderName, body, createdAt: new Date(Date.now() - (60 - id) * 60e3).toISOString(), reactions: [], replyCount: 0, ...more });
const mine = { id: 'own', name: 'Saltbush Roasters', kind: 'personal' };
const team = { id: 'team', name: 'Harbour Street', kind: 'team', team: { name: 'Saltbush Roasters', role: role === 'viewer' ? 'viewer' : 'member', wrap: 'x' } };
const subs = new Set();
const asked = [];
const s = {
  phase: 'open', status: 'idle', problem: '', notice: '', email: 'sam@saltbush.example', accountDeviceId: 'phone-0123456789abcdef0123456789abcdef', choices: [mine, team], choice: mine,
  activeVault: role === 'own' ? mine : team, readOnly: role === 'viewer', notes: files, dailyNote: dailyNoteFor(files, today), tasks: tasksOf(files), today, due: dueNow(tasksOf(files), today), meetings: meetingsOn(files, today), recordings: phoneRecordingsOf(files),
  channels: { channels: [{ id: 'c1', name: 'roastery', kind: 'channel', topic: 'What is in the drum', unreadCount: 0 }, { id: 'c2', name: 'Ana Whitlock', kind: 'dm', topic: '', unreadCount: 2 }], activeChannelId: null,
    messagesByChannel: { c1: [msg(1, 'Leo Marsh', 'The lot is on the water. ' + long, { replyCount: 1, reactions: [{ emoji: '👍', count: 2, mine: true }] }), msg(2, 'Ana Whitlock', 'Good.', { parentId: 1 }), ...Array.from({ length: 24 }, (_, i) => msg(3 + i, 'Leo Marsh', 'Batch ' + (i + 1) + ' is out of the drum.'))] },
    hasMoreByChannel: { c1: true }, wsState: 'connected', onlineCount: 2, offlineCache: false, loading: false, error: '' },
  channelsUnread: 2, push: { available: true, supported: true, enabled: false, busy: false, error: '' }, waiting: 1, lastSync: Date.now() - 60e3, online: true, unlocking: null,
};
const set = (p) => { Object.assign(s, p); for (const f of subs) f(); };
const c = new Proxy({ s, subscribe: (f) => (subs.add(f), () => subs.delete(f)), say: (notice) => set({ notice }), start: async () => set(q.get('phase') ? { phase: q.get('phase'), choice: mine } : {}), openChannel: async (id) => set({ channels: { ...s.channels, activeChannelId: id } }), resolveVaultImage: async () => null }, {
  get: (o, k) => (k in o ? o[k] : async (...a) => (asked.push([String(k), ...a.map((x) => (x && typeof x === 'object' ? x.path ?? x.id ?? x.title ?? x : x))]), k === 'captureNote' ? 'Notes/Tasting 1.md' : undefined)),
});
Object.assign(window, { asked, stand: { set, s } });
void new PhoneApp(document.getElementById('app'), c).mount();
`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (js) => page.ev(js);
const shows = async (js, what) => {
  for (let i = 0; i < 60; i++) {
    if (await ev(js)) return;
    await sleep(50);
  }
  assert.fail(what ?? js);
};
const size = (width, height, dark = false) =>
  Promise.all([
    page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true }),
    page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] }),
  ]);
const open = async (query = '') => {
  await page.send('Page.navigate', { url: `${server.origin}/harness.html${query}` });
  await shows(`document.readyState === 'complete' && !!document.querySelector('.sheet')`, 'the page is drawn');
  await ev('document.fonts.ready.then(() => true)');
};
const press = (word) => ev(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.startsWith(${JSON.stringify(word)})); b?.click(); return !!b; })()`);
const type = (words) => ev(`(() => { const i = document.querySelector('.line input'); i.focus(); i.value = ${JSON.stringify(words)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const enter = () => ev(`document.querySelector('form.line').requestSubmit()`);
const asked = () => ev('JSON.stringify(window.asked)').then(JSON.parse);

before(async () => {
  mkdirSync(path.join(work, 'src'), { recursive: true });
  writeFileSync(path.join(work, 'src/main.ts'), `// @ts-nocheck\n${STAND}`);
  const shell = readFileSync(path.join(root, 'phone/index.html'), 'utf8');
  writeFileSync(path.join(work, 'src/harness.html'), shell.replace('./src/main.ts', './main.ts').replace(/<link rel="(manifest|icon)"[^>]*>/g, ''));
  await build({
    configFile: false,
    root: path.join(work, 'src'),
    base: './',
    publicDir: path.join(root, 'phone/public'),
    logLevel: 'error',
    build: { outDir: path.join(work, 'dist'), target: 'es2022', rollupOptions: { input: path.join(work, 'src/harness.html') } },
  });
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png' };
  const http1 = http.createServer((req, res) => {
    const file = path.join(work, 'dist', path.normalize(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(path.join(work, 'dist')) || !existsSync(file) || !path.extname(file)) return void res.writeHead(404).end();
    // The policy the phone's pages are served with: nothing written into the page may draw or run.
    res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream', 'content-security-policy': "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'self'" });
    res.end(readFileSync(file));
  });
  await new Promise((r) => http1.listen(0, '127.0.0.1', r));
  server = { origin: `http://127.0.0.1:${http1.address().port}`, close: () => (http1.closeAllConnections(), http1.close()) };
  page = await startBrowser(server.origin);
}, T);

after(() => {
  page?.close();
  server?.close();
  rmSync(work, { recursive: true, force: true });
});

/** What runs off the side of the glass, and what is too small for a thumb. */
const FAULTS = `(() => {
  const wide = document.documentElement.clientWidth;
  const out = [];
  if (document.documentElement.scrollWidth > wide) out.push('the page scrolls sideways');
  for (const e of document.querySelectorAll('body *')) {
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height || e.closest('.vh, .md-table-wrap, .md-codeblock pre')) continue;
    if (r.right > wide + 1 || r.left < -1) out.push('off the side: ' + e.tagName + '.' + e.className);
  }
  const foot = document.querySelector('.foot')?.getBoundingClientRect().top ?? innerHeight;
  const head = document.querySelector('.band')?.getBoundingClientRect().bottom ?? 0;
  for (const b of document.querySelectorAll('button, input, textarea, summary')) {
    if (b.closest('p, .md-list, .md-check-text')) continue; // links inside a line of words
    const r = b.getBoundingClientRect();
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
    const box = b.closest('.picks')?.getBoundingClientRect();
    const [from, to] = box ? [box.top, box.bottom] : b.closest('.main') ? [head, foot] : [0, innerHeight];
    if (y - 21 < from || y + 21 > to) continue; // scrolled part way off
    for (const dy of [-21, 21]) { const hit = document.elementFromPoint(x, y + dy); if (!b.contains(hit)) out.push('too small to press: ' + (b.textContent || b.getAttribute('aria-label') || b.tagName).slice(0, 40)); }
  }
  return [...new Set(out)].slice(0, 6);
})()`;

test('every page fits a phone and a tablet, by day and by night, at the size the text is set to', T, async () => {
  const errors = [];
  for (const [w, h, dark, big] of [[360, 740, false], [390, 844, true], [430, 932, false], [820, 1180, true], [360, 740, true, true], [844, 390, false]]) {
    await size(w, h, dark);
    const check = async (name) => {
      if (big) await ev(`document.documentElement.style.fontSize = '30px'`);
      for (const down of [0, 1e6]) {
        await ev(`(document.querySelector('.main') ?? document.querySelector('.door')).scrollTop = ${down}`);
        for (const f of await ev(FAULTS)) errors.push(`${name} at ${w}x${h}${big ? ', big text' : ''}: ${f}`);
      }
    };
    for (const phase of ['signin', 'pick', 'locked', 'upgrade']) {
      await open(`?phase=${phase}`);
      await check(phase);
    }
    await open('?role=member');
    for (const place of ['Today', 'Tasks', 'Notes', 'Channels', 'Record', 'Vault']) {
      assert.ok(await press(place), `${place} is there to go to`);
      await check(place);
    }
    await press('Channels');
    await press('#roastery');
    await shows(`!!document.querySelector('.msg')`);
    await check('a channel');
    await press('React');
    await check('choosing a reaction');
    await press('Tasks');
    await type('Paint the shelf by the door');
    await check('the line, typed in');
    await press('Notes');
    await type('wide things');
    await enter();
    await shows(`document.querySelector('h1').textContent === 'Wide things'`);
    await check('a note');
    await press('Edit');
    await check('a note being written');
  }
  assert.deepEqual([...new Set(errors)], []);
  const faces = await ev(`[...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replaceAll('"', ''))`);
  for (const family of ['Besley', 'Source Serif', 'iA Quattro']) assert.ok(faces.includes(family), `${family} came with the page`);
});

test('what is half typed stays when a sync lands, and a page is where you left it', T, async () => {
  await size(390, 844);
  await open();
  await type('Ring the painter abo');
  await ev(`document.activeElement.setSelectionRange(4, 7); window.stand.set({ lastSync: Date.now(), status: 'syncing' }); window.stand.set({ status: 'idle' })`);
  assert.deepEqual(await ev(`(() => { const i = document.querySelector('.line input'); return [i.value, document.activeElement === i, i.selectionStart, i.selectionEnd]; })()`), ['Ring the painter abo', true, 4, 7]);

  await press('Notes');
  await press('New note');
  await ev(`(() => { for (const [id, v] of [['start-name', 'Back wall'], ['start-body', 'Two coats.']]) { const i = document.querySelector('[data-focus-id=' + id + ']'); i.value = v; i.dispatchEvent(new Event('input')); } window.stand.set({ lastSync: 1 }); })()`);
  assert.deepEqual(await ev(`[...document.querySelectorAll('.write-name, .write')].map((x) => x.value)`), ['Back wall', 'Two coats.']);
  await press('Save');
  await shows(`window.asked.some((a) => a[0] === 'captureNote')`);

  await press('Notes');
  await ev(`document.querySelector('.main').scrollTop = 900`);
  await ev(`window.stand.set({ lastSync: Date.now() })`);
  assert.equal(await ev(`document.querySelector('.main').scrollTop`), 900, 'a sync leaves the list where it was');
  await press('Tasting 20');
  await shows(`document.querySelector('h1').textContent === 'Tasting 20'`);
  assert.equal(await ev(`document.querySelector('.main').scrollTop`), 0, 'a note opens at its top');
  await press('Back');
  assert.equal(await ev(`document.querySelector('.main').scrollTop`), 900, 'and Back is back to the same line');
});

test('a channel opens at its newest message, and older ones loaded in leave you where you were', T, async () => {
  await size(390, 844);
  await open('?role=member');
  await press('Channels');
  await press('#roastery');
  await shows(`!!document.querySelector('.msg')`);
  const end = `(() => { const m = document.querySelector('.main'); return m.scrollHeight - m.scrollTop - m.clientHeight; })()`;
  assert.ok((await ev(end)) < 2);
  assert.equal(await ev(`document.querySelector('.msg-to').textContent`), 'answering Leo Marsh: The lot is on the water.', 'a quote stops where a sentence does');
  const seen = `[...document.querySelectorAll('.msg')].find((m) => m.textContent.includes('Batch 3 ')).getBoundingClientRect().top`;
  await ev(`document.querySelector('.main').scrollTop = 40`);
  const at = await ev(seen);
  await ev(`(() => { const ch = window.stand.s.channels; const old = Array.from({ length: 8 }, (_, i) => ({ ...ch.messagesByChannel.c1[1], id: -8 + i, parentId: null, body: 'Earlier ' + i })); window.stand.set({ channels: { ...ch, messagesByChannel: { c1: [...old, ...ch.messagesByChannel.c1] } } }); })()`);
  assert.ok(Math.abs((await ev(seen)) - at) < 2, 'the message being read has not moved');
});

test('the line at the foot does what it says it will', T, async () => {
  await size(390, 844);
  await open();
  const first = () => ev(`document.querySelector('.pick b')?.textContent`);
  const last = async () => (await asked()).at(-1);

  await type('Second coat tomorrow at nine');
  assert.equal(await first(), 'Add to today’s note');
  await enter();
  const [verb, note, [line]] = await last();
  assert.deepEqual([verb, /^Daily\/\d{4}-\d{2}-\d{2}\.md$/.test(note)], ['append', true]);
  assert.match(line, /^- \d{2}:\d{2} Second coat tomorrow at nine$/);
  assert.equal(await ev(`document.querySelector('.line input').value`), '');

  await type('Harb');
  assert.equal(await first(), 'Harbour Street', 'the start of a note’s name finds it');

  await press('Tasks');
  await type('Order the lids');
  await enter();
  assert.deepEqual((await last()).slice(0, 2), ['addTask', 'Order the lids']);
  await type('Order the lids');
  await press('New task for tomorrow');
  const [, words, due] = await last();
  assert.equal(words, 'Order the lids');
  assert.equal(due, await ev(`(() => { const d = new Date(); d.setDate(d.getDate() + 1); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); })()`));
  await type('Order the lids by tomorrow');
  assert.equal(await first(), 'New task: Order the lids', 'a day said in the words is its day');
  await enter();
  assert.deepEqual(await last(), ['addTask', 'Order the lids', due]);

  await press('Notes');
  assert.equal(await ev(`[...document.querySelectorAll('.row')].find((r) => r.textContent.startsWith('Cupping scores')).querySelector('p').textContent`), 'The Huila won by a point', 'a row says the note’s first words, not its table');
  await type('tasting 7');
  await enter();
  await shows(`document.querySelector('h1').textContent === 'Tasting 7'`);
  await type('A second cup says the same');
  await enter();
  assert.deepEqual(await last(), ['append', 'Notes/Tasting 7.md', ['- A second cup says the same']]);
});

test('someone who can only read a space is never offered a pen', T, async () => {
  await size(390, 844);
  await open('?role=viewer');
  assert.match(await ev(`document.querySelector('.band').textContent`), /read only/);
  assert.equal(await ev(`[...document.querySelectorAll('[role=checkbox]')].every((b) => b.disabled)`), true);
  await type('A line I may not write');
  await enter();
  await press('Tasks');
  await type('A task I may not add');
  assert.equal(await ev(`document.querySelectorAll('button.pick').length`), 0);
  await enter();
  await press('Notes');
  assert.equal(await press('New note'), false);
  await press('Tasting 1');
  assert.equal(await press('Edit'), false);
  await press('Channels');
  await press('#roastery');
  await shows(`!!document.querySelector('.msg')`);
  assert.equal(await ev(`document.querySelectorAll('.foot input, .msg button').length`), 0);
  await press('Record');
  assert.equal(await ev(`document.querySelector('.rec-acts button').disabled`), true);
  assert.deepEqual(await asked(), [], 'and nothing was asked of the vault');

  await open();
  assert.equal(await press('Channels'), false, 'your own vault has no channels');
});
