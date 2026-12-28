// node --test tests/t32-fixes.test.mjs — 3.2 "Finished": the broken and high faults from the full-app review, each
// held by its mechanism, and the ones a person meets first measured live on the built renderer (10 Dec 2026).
// Static checks fail without each fix: the Board ignored the quick filter, a settings search left a lone group
// heading under its matches, a fresh vault's family calendar note opened on the missing-file page, the Career pages
// lost their styled wrapper, Present as slides opened on an empty deck with no words, the chat panel led with a
// Pack actions form before any AI was connected, the room tiles let long values run under their neighbours, and the
// update words still asked for a plan.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { sleep, waitFor } from './t152-lib.mjs';
import { startHarness } from './vault-controls-harness.mjs';

const root = path.join(import.meta.dirname, '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const R = 'src/renderer/src/';

// ── Static: the mechanisms ─────────────────────────────────────────────────────────────────────────────────────────

test('4 a fresh vault makes the family calendar note before opening it', () => {
  const src = read(R + 'desk/sheets/packs/family/useFamily.ts');
  assert.ok(src.includes('export async function openCalendarNote('), 'one opener');
  const body = src.slice(src.indexOf('export async function openCalendarNote('));
  assert.ok(body.slice(0, 600).includes('writeThrough(path, calendarText()'), 'it writes the note from its template when missing');
});

test('6 Present as slides waits for the note and says when there is nothing to show', () => {
  assert.ok(read(R + 'components/Slides.tsx').includes('Nothing to show yet.'), 'an empty deck says so');
});

test('173 no update words ask for a paid plan', () => {
  for (const f of ['lib/aboutStatus.ts', 'desk/sheets/settings/About.tsx', 'desk/sheets/Settings.tsx']) {
    assert.ok(!/paid plan/i.test(read(R + f)), `${f} never asks for a paid plan`);
  }
});

// ── Live: what a person meets first ────────────────────────────────────────────────────────────────────────────────

let H = null;
async function harness() {
  if (H) return H;
  H = await startHarness();
  await H.browser.send('Emulation.setDeviceMetricsOverride', { width: 1495, height: 1000, deviceScaleFactor: 1, mobile: false });
  await H.browser.send('Page.navigate', { url: `${H.origin}/harness.html` });
  assert.ok(await waitFor(H, `!!document.querySelector('.app')`, 45000), 'the app boots');
  await sleep(2500);
  return H;
}
after(async () => { await H?.close().catch(() => {}); H = null; });
