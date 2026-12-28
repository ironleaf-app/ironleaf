// node --test tests/a1-notes-docs-daily.test.mjs — a1 (6 Nov 2026): Docs and Daily
// notes are the person's own notes, shown on the Notes page without asking for
// Show everything. Docs/ and Daily/ are store folders (fewer-folders.ts), hidden
// as machinery from the file tree, but the Notes page offers Docs and Daily tabs
// and folders: with docs and daily notes in the vault, those tabs show their
// counts and their lists, and All includes them. Before: rows excluded every
// machinery path, so Docs showed 0 and an empty "Nothing matches" despite docs
// on disk (seen with Harbour Lane Coffee Co. heavy data: 8 docs, Docs tab empty).
// Each check fails without the fix.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { startHarness } from './vault-controls-harness.mjs';

const root = path.join(import.meta.dirname, '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Static: the mechanism ────────────────────────────────────────────────────
// Notes rows keep docs and daily notes even though their folders are machinery
// (store folders, hidden from the tree). Templates, Assets and the rest stay
// behind Show everything; only the person's docs and dailies join the list.
test('notes rows keep docs and dailies out of the machinery hiding', () => {
  const shared = read('src/shared/notes-list.ts');
  const rule = shared.slice(shared.indexOf('export function notesPageKeepsPath'), shared.indexOf('export function countsOnNotes'));
  assert.ok(rule.includes('isMachineryPath'), 'machinery still hides the rest');
  assert.ok(rule.includes("'doc'") && rule.includes("'daily'"), 'rows keep the doc and daily kinds out of the hiding');
});

test('docs and daily are the person’s kinds, never records', () => {
  // notes-yours already proves doc/daily are not record types; this pins the
  // Notes page reading the same kinds (noteKindOf), so the fix cannot drift.
  const shared = read('src/shared/notes-list.ts');
  assert.ok(shared.includes("if (note.typeId === 'doc'") && shared.includes("return 'doc'"), 'docs by type');
  assert.ok(shared.includes("return 'daily'"), 'dailies by type or folder');
});

// ── Live: one doc and one daily note show without Show everything ────────────
let H = null;
async function harness() {
  if (!H) {
    H = await startHarness();
    await H.services.vault.createText('Docs/Harbour runbook.md', `---\ntype: doc\n---\n# Harbour runbook\n\nHow to close.\n`).catch(() => {});
    await H.services.vault.createText('Daily/2026-11-05.md', `# 5 November 2026\n\n- [ ] Water the plants\n`).catch(() => {});
    await H.services.rescan('Docs/Harbour runbook.md');
    await H.services.rescan('Daily/2026-11-05.md');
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
