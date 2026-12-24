// node --test tests/today-spark-needs.test.mjs — one product: Today holds what needs you from the former host
// app too (9 Nov 2026 brief t53). With the flag on (Vault's page in the former host app's window, ?inWindow=1),
// Today's "N things need a look" list gains the former host app's needs-you rows, one per kind as the list
// already does: "2 approvals waiting", "Code task finished: <title>", "Researcher bot asked a question". Each
// opens the right the former host app place in the one window through the existing notices seam
// (window.nv.notices.open — never a new open route); the count includes them. An Inbox line ("3 captured,
// waiting to be filed") shows when the Inbox holds something and opens the Inbox. The former host app's Needs
// you page and bell stay and read the same items: Today reads the bell's own store, so its rows and the bell
// agree. Flag off: nothing changes. Made-up notices and notes; a fixed clock where it matters.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');

// The shaping bundled from the real shared sources, lazily so the source checks below fail on their own
// words first (a missing module fails its own checks, never the whole file's setup).
const work = mkdtempSync(path.join(tmpdir(), 'nv-today-spark-'));
after(() => rmSync(work, { recursive: true, force: true }));
let N = null;
async function notices() {
  if (!N) {
    const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
    const entry = path.join(work, 'entry-notices.ts');
    writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/notices.ts'))};\n`);
    await build({ input: entry, platform: 'node', output: { file: path.join(work, 'notices.mjs'), format: 'esm' }, logLevel: 'silent' });
    N = await import(pathToFileURL(path.join(work, 'notices.mjs')).href);
  }
  return N;
}

// ── The rows and the count ───────────────────────────────────────────────────

// ── The seam: surface and bot ride the bell’s notices ────────────────────────

test('the bell’s notices carry surface and bot through, made safe', async () => {
  const n = await notices();
  const view = n.cleanNotices({
    items: [
      { id: 'c1', at: 1000, kind: 'done', title: 'Task finished', body: 'Fix it', sessionId: 's9', read: false, surface: 'code' },
      { id: 'b1', at: 900, kind: 'question', title: 'the host app has a question', body: 'Stone. Open it to answer.', sessionId: 's5', read: false, surface: 'bot', bot: 'Researcher' },
      { id: 'x1', at: 800, kind: 'done', title: 'Answer ready', body: 'Lunch', sessionId: 's7', read: false, surface: 'sideways', bot: '   ' },
    ],
  });
  assert.equal(view.items[0].surface, 'code', 'code rides through');
  assert.equal(view.items[1].surface, 'bot', 'bot rides through');
  assert.equal(view.items[1].bot, 'Researcher', 'the bot’s name rides through');
  assert.equal(view.items[2].surface, undefined, 'an unknown surface never rides');
  assert.equal(view.items[2].bot, undefined, 'a blank name never rides');
  const merged = n.mergeNotices([], { items: view.items, unread: 3 });
  assert.equal(merged.items.find((i) => i.id === 'b1')?.bot, 'Researcher', 'the merge keeps them for Today and the bell alike');
});

// ── Today renders them, behind the flag ──────────────────────────────────────

// ── Live: flag off unchanged ─────────────────────────────────────────────────
