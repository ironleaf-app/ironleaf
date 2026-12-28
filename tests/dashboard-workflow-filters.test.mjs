import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { clickExact, waitFor } from './t152-lib.mjs';
import { startHarness } from './vault-controls-harness.mjs';

/** Opened by its name, from the line. */
async function open(h, name) {
  assert.ok(await waitFor(h, `!!document.querySelector('.d-app')`), 'the desk opened');
  for (const type of ['keyDown', 'keyUp']) await h.browser.send('Input.dispatchKeyEvent', { type, key: 'k', code: 'KeyK', modifiers: 2, windowsVirtualKeyCode: 75 });
  await h.browser.send('Input.insertText', { text: name });
  assert.ok(await waitFor(h, `!![...document.querySelectorAll('[role=option]')].find((o) => o.innerText.includes(${JSON.stringify(name)}))`), 'the line finds it');
  await h.browser.ev(`[...document.querySelectorAll('[role=option]')].find((o) => o.innerText.includes(${JSON.stringify(name)})).click()`);
  assert.ok(await waitFor(h, `document.querySelector('[data-front] h1')?.innerText === ${JSON.stringify(name)}`), 'its page opened');
}

/** Starts the window again, and waits for the new one. */
async function again(h) {
  await h.browser.ev(`void (window.__before = true)`);
  await h.browser.send('Page.reload');
  assert.ok(await waitFor(h, `!window.__before && !!document.querySelector('.d-sheet[data-front]')`, 30000), 'the window started again');
}

test('dashboard cards share their week and canvas keeps the selection', { timeout: 90000 }, async (t) => {
  const h = await startHarness();
  t.after(() => h.close());
  const put = (name, text) => {
    const file = path.join(h.vaultDir, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  };
  const nodes = ['Weekly progress', 'Weekly review'].map((title, i) => ({
    id: `weekly-${i}`,
    type: 'text',
    text: title,
    x: i * 700,
    y: 0,
    width: 600,
    height: 390,
    dashboardTitle: title,
    dashboardGroupTitle: title,
    dashboardSource: { kind: 'pack', value: 'weekly' },
  }));
  put('Dashboards/Workshop dashboard.canvas', JSON.stringify({ nodes, edges: [], dashboardLayout: 'comparison' }));
  put('Weekly Updates/Weekly update 2026-01-19.md', `---
type: weekly-update
week: 2026-01-19
---
# Workshop update

## Acoustic panels
Flag: On track

### Progress
- Panels arrived at the workshop.
`);
  await h.services.rescanAll();
  await h.services.invoke('settings:update', [{ prefs: { modules: { weekly: { on: true } } } }]);
  await again(h);
  await open(h, 'Workshop dashboard');

  const dateInputs = `[...document.querySelectorAll('[data-front] article input[type=date]')]`;
  assert.ok(await waitFor(h, `${dateInputs}.length === 2`), 'both live Weekly cards opened');
  const date = '2026-01-19';
  await h.browser.ev(`(() => {
    const input = ${dateInputs}[0];
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(date)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  const selectedWeek = `${dateInputs}.length === 2 && ${dateInputs}.every(input => input.value === ${JSON.stringify(date)})`;
  assert.ok(await waitFor(h, selectedWeek), 'the second card uses the selected week');
  assert.ok(await waitFor(h, `[...document.querySelectorAll('[data-front] article')]
    .filter(card => card.innerText.includes('Panels arrived at the workshop.')).length === 2`), 'both cards load the selected week’s source');

  await h.browser.ev(`document.querySelector('[data-front] button[aria-label="More"]').click()`);
  assert.ok(await waitFor(h, `!!document.querySelector('[role=menuitem]')`), 'its menu opened');
  await h.browser.ev(`[...document.querySelectorAll('[role=menuitem]')].find((m) => m.innerText.includes('Open as a canvas')).click()`);
  assert.ok(await waitFor(h, `document.querySelectorAll('[data-front] .cv-board input[type=date]').length === 2`), 'the canvas draws the same cards');
  assert.ok(await waitFor(h, `[...document.querySelectorAll('[data-front] .cv-board input[type=date]')].every((d) => d.value === ${JSON.stringify(date)})`), 'and at the same week');
  assert.equal(await clickExact(h, 'Dashboard view', '[data-front]'), 'CLICKED');
  assert.ok(await waitFor(h, selectedWeek), 'the selected week survives the round trip');
});

test('the dashboard count and action card follow a meeting linked to the project', { timeout: 90000 }, async (t) => {
  const h = await startHarness();
  t.after(() => h.close());
  const project = 'Projects/Joinery/Joinery.md';
  const meeting = 'Meetings/Bench materials.md';
  const put = (rel, text) => {
    const file = path.join(h.vaultDir, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  };
  put(project, '---\ntype: project\n---\n# Joinery\n\n## What’s next\n\n- [ ] Check the plans — Ana Lee\n');
  put(meeting, '---\ntype: meeting\nproject: "[[Projects/Joinery/Joinery]]"\n---\n# Bench materials\n\n## Actions\n\n- [ ] Order the timber — Bo Osei\n');
  put('Dashboards/Joinery dashboard.canvas', JSON.stringify({ dashboardLayout: 'briefing', edges: [], nodes: [{
    id: 'actions', type: 'file', file: project, x: 0, y: 0, width: 450, height: 390,
    dashboardPanel: 'Next actions', dashboardTitle: 'Next actions', dashboardGroupTitle: 'Joinery', dashboardSource: { kind: 'project', value: project },
  }] }));
  await h.services.rescanAll();
  await again(h);
  await open(h, 'Joinery dashboard');
  const action = `document.querySelector('[data-front] article[aria-label="Next actions"]')`;
  const count = (n) => `document.querySelector('[data-front]').innerText.includes('${n} in Joinery')`;
  assert.ok(await waitFor(h, `${action}?.innerText.includes('Order the timber') && ${count('Two open tasks')}`), 'both project and meeting actions are counted');
  const linked = await h.services.invoke('records:attention', [project]);
  const source = [...linked.mine, ...linked.waiting, ...linked.unassigned].find((row) => row.path === meeting);
  assert.ok(source?.task, 'the linked action is still owned by the meeting');
  await h.browser.ev(`window.nv.tasks.tick(${JSON.stringify(meeting)},${source.line},${JSON.stringify(source.task)},true)`);
  await h.browser.ev(`window.__nvVaultChanged([${JSON.stringify(meeting)}])`);
  assert.ok(await waitFor(h, `${count('One open task')} && !${action}?.innerText.includes('Order the timber')`), 'both dashboard surfaces react to the same completed meeting action');
});
