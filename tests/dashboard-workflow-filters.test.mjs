import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { clickExact, waitFor } from './t152-lib.mjs';
import { startHarness } from './vault-controls-harness.mjs';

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
  await h.browser.send('Page.reload');
  assert.ok(await waitFor(h, `!!document.querySelector('.sidebar.left')`), 'workspace opened');
  assert.equal(await clickExact(h, 'Dashboards', '.sidebar.left'), 'CLICKED');
  assert.equal(await clickExact(h, 'Open dashboard', 'main'), 'CLICKED');

  const dateInputs = `[...document.querySelectorAll('.dashboard-reader input[type=date]')]`;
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
  assert.ok(await waitFor(h, `[...document.querySelectorAll('.dashboard-reader .dash-workflow')]
    .filter(card => card.innerText.includes('Panels arrived at the workshop.')).length === 2`), 'both cards load the selected week’s source');

  assert.equal(await clickExact(h, 'Open canvas', '.dashboard-heading'), 'CLICKED');
  assert.ok(await waitFor(h, `!!document.querySelector('.canvas-view')`), 'the canvas opened');
  assert.equal(await clickExact(h, 'View dashboard', '.canvas-view'), 'CLICKED');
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
  await h.browser.send('Page.reload');
  assert.ok(await waitFor(h, `!!document.querySelector('.sidebar.left')`), 'workspace opened');
  assert.equal(await clickExact(h, 'Dashboards', '.sidebar.left'), 'CLICKED');
  assert.equal(await clickExact(h, 'Open dashboard', 'main'), 'CLICKED');
  const action = `document.querySelector('.dashboard-reader .dash-project-items')`;
  const count = (n) => `[...document.querySelectorAll('.dashboard-metric')].some(e => e.innerText.includes('Open project actions') && e.querySelector('strong')?.textContent === '${n}')`;
  assert.ok(await waitFor(h, `${action}?.innerText.includes('Order the timber') && ${count(2)}`), 'both project and meeting actions are counted');
  const linked = await h.services.invoke('records:attention', [project]);
  const source = [...linked.mine, ...linked.waiting, ...linked.unassigned].find((row) => row.path === meeting);
  assert.ok(source?.task, 'the linked action is still owned by the meeting');
  await h.browser.ev(`window.nv.tasks.tick(${JSON.stringify(meeting)},${source.line},${JSON.stringify(source.task)},true)`);
  await h.browser.ev(`window.__nvVaultChanged([${JSON.stringify(meeting)}])`);
  assert.ok(await waitFor(h, `${count(1)} && !${action}?.innerText.includes('Order the timber')`), 'both dashboard surfaces react to the same completed meeting action');
});
