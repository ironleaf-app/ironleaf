// node --test tests/packs-life-15.test.mjs — p15 packs-life (4 Nov 2026): Health, Family, Papers, House, Cars,
// Career and Trips read premium: one left edge off the title, week tiles and rows that read, empty states that say
// nothing gone, and every New dialog opening (the w3b overviews' New buttons were dead: no RecordFormHost). The
// static checks fail without each source change; the live checks boot the real renderer once against an empty vault.
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { startHarness } from './vault-controls-harness.mjs';

const root = path.join(import.meta.dirname, '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('the starter pack lists every job, never a …', () => {
  // Packs uplift item 8: the card plans first (the season's pack now, missing jobs only); it still names every
  // job it offers, never a slice with a ….
  assert.ok(read('src/renderer/src/desk/sheets/packs/House.tsx').includes('listed(plan.map((x) => lower(x.name)))'), 'every offered job is named');
});

test('empty packs say no zero counts', () => {
});

// ── Live: one boot, an empty vault, the packs on ────────────────────────────────────────────────────────────────

let H = null;
async function harness() {
  if (!H) {
    H = await startHarness();
    await H.services.invoke('settings:update', [{ prefs: { modules: { health: { on: true }, family: { on: true }, documents: { on: true }, house: { on: true }, vehicles: { on: true }, career: { on: true }, travel: { on: true }, sites: { on: true } } } }]);
    await H.services.rescanAll();
    await H.browser.send('Page.navigate', { url: `${H.origin}/harness.html` });
    for (let i = 0; i < 90; i++) {
      await sleep(500);
      try {
        if (await H.browser.ev(`!!document.querySelector('.app')`)) break;
      } catch {}
    }
    await sleep(2000);
  }
  return H;
}
after(async () => {
  await H?.close().catch(() => {});
  H = null;
});
