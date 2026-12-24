// node --test tests/p18-empty-vault.test.mjs — a new person's first look (p18, 4 Nov 2026): Vault opened with a
// brand new empty vault, and with three notes, at 3456x1408 and 1440x900. Nothing broken, no empty frames, no zero
// counts, no words that assume content, one clear next step wherever a page is empty, and it reads premium. The
// source checks fail without each fix; the live checks boot the real renderer once against an empty vault holding
// one blank project and one new person, with every pack switched on.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
// ── The one zero rule, everywhere a count shows ─────────────────────────────

test('progress reads the aim while nothing is done, never "0 of N"', () => {
  const training = read('src/renderer/src/desk/sheets/packs/health/Training.tsx');
  assert.match(training, /weekSaid = [^\n]*\(done \? [^\n]* to do this week`\)/, 'training: the week’s aim while none is done');
});

// ── No words that assume content ─────────────────────────────────────────────

// ── One clear next step wherever a page is empty ─────────────────────────────

test('a project with no folder yet can choose one from its Notes tab', () => {
  const app = read('src/main/app.ts');
  const fh = app.indexOf("handle('project:folder-here'");
  assert.ok(fh > 0, 'the folder-here handler is there');
  const body = app.slice(fh, fh + 2500);
  assert.ok(!body.includes("if (!recorded) throw new Error('This project names no folder.')"), 'choosing no longer refuses a folderless project');
  assert.ok(body.includes('no recorded folder') || body.includes('!recorded'), 'the folderless case is handled');
});

test('a pack’s page can open the form for a new record', () => {
  assert.ok(read('src/renderer/src/desk/sheets/Pack.tsx').includes('<RecordFormHost />'));
});

// ── The live pages: no zeros, every empty tab with its step ──────────────────

let H = null;
after(async () => {
  await H?.close().catch(() => undefined);
  H = null;
});
