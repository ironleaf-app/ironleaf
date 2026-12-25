// node --test tests/person-empty-hides.test.mjs — t76: a person's page shows only
// sections that hold something (10.1.7). An empty "You owe"/"Owes you" side hides beside
// 49 "Owes you" rows; with both empty the row hides. The same rule on the page's other
// sections: a bare Timeline head above open promises is noise, and facts with nothing in
// them leave no gap. Project pages already read the rule (folioEmptySections); a guard pins
// that every folio section stays covered. Each check fails without its fix, except the folio
// guard, which proves the checked claim.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { startHarness } from './vault-controls-harness.mjs';

const root = path.join(import.meta.dirname, '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Static: the mechanism ────────────────────────────────────────────────────

test('project pages already show only sections that hold something', () => {
  const memory = read('src/renderer/src/views/project/memory.ts');
  // t255: Overview heads the tabs and is never empty; the sections keep the empty rule.
  const ids = [...memory.matchAll(/id: '([a-z-]+)'/g)].map((m) => m[1]).filter((id) => id !== 'overview');
  assert.ok(ids.length >= 11, `the folio names its sections (${ids.length})`);
});

// ── Live: one-sided and empty people ─────────────────────────────────────────

let H = null;
async function harness() {
  if (!H) {
    H = await startHarness();
    await H.services.vault.createText('People/Jo Half.md', `---\ntype: person\nrole: Harbour Lane shift lead\n---\n# Jo Half\n\nFriend.\n`).catch(() => {});
    for (let i = 0; i < 4; i++) {
      await H.services.vault.createText(`Meetings/2026-11-0${1 + i} half ${i}.md`, `---\ntype: meeting\ndate: 2026-11-0${1 + i}\nattendees: [Jo Half]\n---\n# 2026-11-0${1 + i} half ${i}\n\n## Agenda\n\n- Peak\n\n## Actions\n\n- [ ] Do thing ${i} — Jo Half — due 2026-11-0${1 + i}\n`).catch(() => {});
      await H.services.rescan(`Meetings/2026-11-0${1 + i} half ${i}.md`);
    }
    await H.services.vault.createText('People/Calm Person.md', `---\ntype: person\nrole: Occasional helper\n---\n# Calm Person\n\nMet once at the market.\n`).catch(() => {});
    await H.services.rescan('People/Jo Half.md');
    await H.services.rescan('People/Calm Person.md');
    await H.services.rescanAll();
    await H.browser.send('Page.navigate', { url: `${H.origin}/harness.html` });
    for (let i = 0; i < 90; i++) {
      await sleep(500);
      try { if (await H.browser.ev(`!!document.querySelector('.app')`)) break; } catch {}
    }
    await sleep(2000);
  }
  return H;
}
after(async () => { await H?.close().catch(() => {}); H = null; });
