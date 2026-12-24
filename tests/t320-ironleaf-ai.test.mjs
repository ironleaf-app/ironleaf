// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/t320-ironleaf-ai.test.mjs — Ironleaf AI in the real renderer (10 Dec 2026), on the made-up vault,
// with the window's `ironleafai:*` calls answered by the real service (src/main/ironleaf-ai/service.ts) talking to the
// stand-in cloud (tests/ironleaf-ai-standin.mjs: made-up answers, no AI, no key, nothing paid):
// - Settings › Account and plan: the meter in words ("3,100 of 4,000 credits used, resets 3 Jan"), what the rest
//   is worth, recent use, Top up and Change plan opening the cloud's pages;
// - the assistant: the slim meter from 75% only, the Talk button; a warning shown once (not again after a reload);
// - an error said in plain words, never its code (read aloud with the allowance used: the after-hours words and Top up);
// - without a plan: one quiet note of what the plans add, once per place, and nothing of the meter;
// - at 1375, 1920 and 3440 the meter and the slim line stay inside their cards, nothing cut short.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { startAiStandin } from './ironleaf-ai-standin.mjs';
import { clickWords, ctrlK, esc, sleep, waitFor } from './t152-lib.mjs';
import { SHELL, root, startHarness } from './vault-controls-harness.mjs';

const skip = !existsSync(SHELL) && 'no headless Chromium';
const SIZES = [
  { name: '1375', w: 1495, h: 1000 },
  { name: '1920', w: 1855, h: 1040 },
  { name: '3440', w: 2940, h: 1230 },
];

let H = null;
let cloud = null;
let M = null;
let work = null;
let svc = null;
const opened = [];
// The stand-in's meter at `n` credits used of 4,000.
const setUsed = (n) => Object.assign(cloud.state.usage, { used: n, remaining: 4000 - n });

// The window's account: signed in, its plan with (or without) Ironleaf AI.
const ACCOUNT = (ai) => `(() => {
  const view = { status: 'signed-in', persistent: true, online: true, licence: null, profile: { name: 'Ana Whitlock', email: 'ana@example.com' },
    me: { account: { id: 'a', name: 'Ana Whitlock', email: 'ana@example.com' }, plan: { id: ${JSON.stringify(ai ? 'standard' : 'personal-sync')}, name: ${JSON.stringify(ai ? 'Standard' : 'Sync')}, renews: Date.now() + 864e5 * 40 },
      entitlements: ${JSON.stringify(ai ? ['sync', 'ai'] : ['sync'])}, devices: [], teams: [] } };
  const done = () => Promise.resolve(view);
  window.nvAccount = { view: done, signIn: done, cancel: done, signOut: done, refresh: done, renameDevice: done, removeDevice: done, portal: done, checkout: done, onChange: () => () => {} };
})();`;

function service(hasAi, dataDir) {
  return new M.service.IronleafAiService({
    apiBase: () => cloud.apiBase,
    token: async () => 'made-up-token',
    deviceId: () => 'device-1',
    fetch: (u, i) => fetch(u, i),
    WebSocket: globalThis.WebSocket,
    account: { signedIn: () => true, hasAi: () => hasAi },
    dataDir,
  });
}

// The same answers src/main/ironleaf-ai/index.ts gives the window, without a browser to open.
async function route(channel, args) {
  const a = Array.isArray(args) ? args : [];
  switch (channel) {
    case 'ironleafai:view':
      return svc.refresh();
    case 'ironleafai:refresh':
      return svc.refresh({ force: true });
    case 'ironleafai:ack-warning':
      return svc.ackWarning(a[0]);
    case 'ironleafai:told':
      return svc.told(String(a[0] ?? ''));
    case 'ironleafai:read-aloud':
      return svc.setReadAloud(a[0]);
    case 'ironleafai:speak':
      return svc.speak(a[0], a[1]);
    case 'ironleafai:topup':
      opened.push(await svc.topup());
      return undefined;
    case 'ironleafai:site':
      opened.push(M.shared.siteUrl(cloud.apiBase, a[0] === 'billing' ? 'billing' : 'pricing', true));
      return undefined;
    default:
      return undefined;
  }
}

async function boot(ai) {
  await H.browser.send('Page.addScriptToEvaluateOnNewDocument', { source: ACCOUNT(ai) });
  await H.browser.send('Page.navigate', { url: `${H.origin}/harness.html` });
  assert.ok(await waitFor(H, `!!document.querySelector('.d-app')`, 45000), 'the app boots');
  await sleep(2500);
}

before(
  async () => {
    if (skip) return;
    work = mkdtempSync(path.join(tmpdir(), 'nv-t320-'));
    const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
    const entry = path.join(work, 'entry.ts');
    writeFileSync(entry, [`export * as shared from ${JSON.stringify(path.join(root, 'src/shared/ironleaf-ai.ts'))};`, `export * as service from ${JSON.stringify(path.join(root, 'src/main/ironleaf-ai/service.ts'))};`].join('\n'));
    await build({ input: entry, platform: 'node', output: { file: path.join(work, 'a.mjs'), format: 'esm', codeSplitting: false }, logLevel: 'silent' });
    M = await import(pathToFileURL(path.join(work, 'a.mjs')).href);
    cloud = await startAiStandin();
    setUsed(3100);
    svc = service(true, mkdtempSync(path.join(work, 'plan-')));
    await svc.load();
    H = await startHarness();
    const services = H.services;
    const inner = services.invoke.bind(services);
    services.invoke = (channel, args) => (channel.startsWith('ironleafai:') ? route(channel, args) : inner(channel, args));
    await H.browser.send('Page.enable');
    await boot(true);
  },
  { timeout: 600000 },
);
after(async () => {
  await H?.close().catch(() => {});
  await cloud?.close();
  if (work) rmSync(work, { recursive: true, force: true });
});

const ev = (js) => H.browser.ev(js);
const text = () => ev(`document.body.innerText.replace(/\\s+/g, ' ')`);

async function openAccount() {
  await clickWords(H, 'Settings', '.d-contents');
  await waitFor(H, `!!document.querySelector('.set-list')`, 15000);
  await clickWords(H, 'Account and plan', '.set-list');
  return waitFor(H, `!!document.querySelector('[data-setting="Your plan"]')`, 15000);
}

async function openAssistant() {
  if (!(await ev(`!!document.querySelector('[data-front] .a-page')`))) for (const type of ['keyDown', 'keyUp']) await H.browser.send('Input.dispatchKeyEvent', { type, key: 'j', code: 'KeyJ', modifiers: 2, windowsVirtualKeyCode: 74 });
  return waitFor(H, `!!document.querySelector('[data-front] .a-page')`, 10000);
}
const TALK = `[data-front] button[aria-label="Talk out loud"]`;

test('a warning at 75%: shown once, with the meter’s words, and not again after a reload', { timeout: 120000, skip }, async () => {
  assert.ok(await waitFor(H, `document.body.innerText.includes('You’ve used 75% of this month’s Ironleaf AI allowance')`, 15000), 'the 75% warning shows');
  assert.match(await text(), /3,100 of 4,000 credits used, resets 3 Jan/);
  assert.ok(await waitFor(H, `JSON.stringify(window.__nvCalls).includes('ironleafAi.ackWarning')`, 15000), 'kept as shown');
  await boot(true);
  await sleep(1500);
  assert.ok(!(await text()).includes('You’ve used 75%'), 'once: not again after a reload');
});

const USAGE = '[data-setting="AI usage"]';

test('Settings › Account and plan: what is left in words, what the rest is worth, Top up and Change plan', { timeout: 120000, skip }, async () => {
  assert.ok(await openAccount(), 'Account and plan opens');
  assert.ok(await waitFor(H, `!!document.querySelector('${USAGE} .d-meter')`, 15000), 'the meter is there');
  const m = await ev(`(() => {
    const s = document.querySelector('${USAGE}'), more = s.nextElementSibling;
    more.open = true;
    const words = (e) => e.innerText.replace(/\\s+/g, ' ');
    return { words: words(s), part: Number(s.querySelector('.d-meter i').style.getPropertyValue('--part')), more: words(more), rows: more.querySelectorAll('tbody tr').length, recent: more.querySelectorAll('li').length };
  })()`);
  assert.match(m.words, /3,100 of 4,000 credits used, resets 3 Jan/);
  assert.equal(Math.round(m.part * 100), 78);
  assert.equal(m.rows, 6, 'six ways to spend the rest');
  assert.match(m.more, /about 2 credits.*450 questions/);
  assert.ok(m.recent >= 3, 'recent use listed');
  assert.ok(!/ai_|_used|credits_/.test(m.words + m.more), 'no codes');
  assert.equal(await clickWords(H, 'Top up, A$5…', USAGE), 'CLICKED');
  await sleep(1100);
  assert.match(opened.at(-1) ?? '', /\/standin-checkout\?product=topup$/, 'Top up opens the cloud’s checkout');
  assert.equal(await clickWords(H, 'Change plan…', USAGE), 'CLICKED');
  await sleep(600);
  assert.match(opened.at(-1) ?? '', /\/account\/$/, 'Change plan opens the site’s account page');
});

test('Account and plan stays inside its page at 1375, 1920 and 3440, nothing cut short', { timeout: 200000, skip }, async () => {
  for (const s of SIZES) {
    await H.browser.send('Emulation.setDeviceMetricsOverride', { width: s.w, height: s.h, deviceScaleFactor: 1, mobile: false });
    await sleep(1000);
    assert.ok(await openAccount(), `${s.name}: Account and plan`);
    const fit = await ev(`(() => {
      const out = [], page = document.querySelector('[data-front] .d-scroll'), edge = page.getBoundingClientRect();
      if (page.scrollWidth > page.clientWidth + 1) out.push('the page scrolls sideways');
      document.querySelector('${USAGE}').nextElementSibling.open = true;
      for (const e of page.querySelectorAll('${USAGE}, ${USAGE} *, .set-more, .set-more *')) {
        const r = e.getBoundingClientRect(), c = getComputedStyle(e);
        if (r.width > 2 && (r.right > edge.right + 1 || r.left < edge.left - 1)) out.push(e.className + ' past the page');
        if (c.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1) out.push('cut short: ' + e.innerText);
      }
      return out;
    })()`);
    assert.deepEqual(fit, [], `${s.name}: inside, nothing cut short`);
  }
  await H.browser.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
});

test('the assistant: a slim meter from 75% only; the Talk button with a plan', { timeout: 120000, skip }, async () => {
  assert.ok(await openAssistant(), 'the assistant opens');
  assert.ok(await waitFor(H, `document.querySelector('.ila-slim')?.innerText.includes('3,100 of 4,000 credits used')`), 'the slim line at 78%');
  assert.ok(await ev(`!!document.querySelector('${TALK}')`), 'talking out loud is offered');
  setUsed(2140);
  await svc.refresh({ force: true });
  await boot(true);
  await openAssistant();
  await sleep(1500);
  assert.equal(await ev(`!!document.querySelector('.ila-slim')`), false, 'under 75%: no slim line');
  setUsed(3100);
  await svc.refresh({ force: true });
});

test('an error in plain words: read aloud with the allowance used says so, with Top up, never the code', { timeout: 120000, skip }, async () => {
  await boot(true);
  cloud.state.fail.speak = { code: 'ai_allowance_used', lane: 'after-hours' };
  await H.browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'o', code: 'KeyO', modifiers: 2, windowsVirtualKeyCode: 79 });
  await H.browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'o', code: 'KeyO', modifiers: 2, windowsVirtualKeyCode: 79 });
  await sleep(1000);
  await H.browser.send('Input.insertText', { text: 'Receipts spec' });
  await sleep(1200);
  await H.browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await H.browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  assert.ok(await waitFor(H, `!!document.querySelector('[data-front] .n-page')`, 15000), 'a note opens');
  await sleep(1500);
  await ctrlK(H);
  await H.browser.send('Input.insertText', { text: 'Read aloud' });
  await sleep(900);
  await H.browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await H.browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  assert.ok(await waitFor(H, `document.body.innerText.includes('read aloud')  && document.body.innerText.includes('until 3 Jan')`, 15000), `the words: ${(await text()).slice(-400)}`);
  const t = await text();
  assert.ok(!/ai_allowance_used|\b402\b/.test(t), 'never the code');
  assert.ok(await ev(`[...document.querySelectorAll('button')].some((b) => b.innerText.trim() === 'Top up')`), 'with Top up');
  cloud.state.fail = {};
  await esc(H);
});

test('the slim line stays inside its card at 1375, 1920 and 3440, nothing cut short', { timeout: 200000, skip }, async () => {
  await boot(true);
  for (const s of SIZES) {
    await H.browser.send('Emulation.setDeviceMetricsOverride', { width: s.w, height: s.h, deviceScaleFactor: 1, mobile: false });
    await sleep(1000);
    assert.ok(await openAssistant(), `${s.name}: the assistant opens`);
    await sleep(800);
    const fit = await ev(`(() => {
      const out = [];
      const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2; };
      for (const sel of ['.ila-slim']) for (const e of document.querySelectorAll(sel)) {
        if (!vis(e)) continue;
        const p = e.parentElement.getBoundingClientRect(), r = e.getBoundingClientRect();
        if (r.right > p.right + 1 || r.left < p.left - 1) out.push(sel + ' past its card');
        if (e.scrollWidth > e.clientWidth + 1) out.push(sel + ' scrolls sideways');
      }
      for (const e of document.querySelectorAll('.ila-slim *')) {
        const c = getComputedStyle(e);
        if (c.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1) out.push('cut short: ' + e.className);
      }
      return out;
    })()`);
    assert.deepEqual(fit, [], `${s.name}: inside, nothing cut short`);
  }
  await H.browser.send('Emulation.clearDeviceMetricsOverride');
});

test('without a plan: Account says what the plans add and shows no meter, and the cloud is never asked', { timeout: 120000, skip }, async () => {
  svc = service(false, mkdtempSync(path.join(work, 'none-')));
  await svc.load();
  const calls = cloud.state.calls.length;
  await boot(false);
  assert.ok(await openAccount(), 'Account and plan opens');
  assert.ok(await waitFor(H, `!!document.querySelector('[data-setting="Upgrade"]')`, 10000), 'the plans are there to choose');
  assert.match(await ev(`document.querySelector('[data-setting="Upgrade"]').innerText.replace(/\\s+/g, ' ')`), /Standard.*Plus.*Pro/);
  assert.equal(await ev(`!!document.querySelector('${USAGE}')`), false, 'no meter');
  assert.equal(cloud.state.calls.length, calls, 'no plan: the cloud is never asked');
});

test('without a plan: one quiet note in the assistant of what the plans add, once', { timeout: 120000, skip }, async () => {
  svc = service(false, mkdtempSync(path.join(work, 'never-told-')));
  await svc.load();
  await boot(false);
  await openAssistant();
  assert.ok(await waitFor(H, `!!document.querySelector('.ila-plans')`, 10000), 'the assistant says it once');
  assert.match(await ev(`document.querySelector('.ila-plans').innerText`), /plans add built-in AI and voice/);
  assert.equal(await ev(`!!document.querySelector('.ila-slim, ${TALK}')`), false, 'no meter, no talking out loud');
  await ev(`void document.querySelector('.ila-plans').scrollIntoView()`);
  await sleep(500);
  await boot(false);
  await openAssistant();
  await sleep(1500);
  assert.equal(await ev(`!!document.querySelector('.ila-plans')`), false, 'never again: no nagging');
});
