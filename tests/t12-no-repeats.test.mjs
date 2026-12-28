// node --test tests/t12-no-repeats.test.mjs — nothing said twice, nothing empty on show (t12, 8 Nov 2026; 4
// Nov: "everything earns a place"). A project page shows only sections with something in them, with one quiet
// Add line at the foot for the missing ones (Waiting and Activity are derived, so they hide silently and
// appear on their own); a brand-new empty project keeps a short helpful start instead. Nothing reads twice on
// one page: a person's open promises live only under You owe / Owes you (the Timeline keeps meetings, notes
// and finished promises), and a project's dates gone by are marked in Key dates with the top callout counting
// and jumping only.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// ── 2b. A person page: open promises once, finished ones in the Timeline ────

const work = mkdtempSync(path.join(tmpdir(), 'nv-t12-'));
let P;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/people.ts'))};\nexport { buildRecordModel, personOpenItems } from ${JSON.stringify(path.join(root, 'src/shared/records.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'p.mjs'), format: 'esm' }, logLevel: 'silent' });
  P = await import(pathToFileURL(path.join(work, 'p.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('finished promises come with the card, either way, newest work first', () => {
  const note = (p, title, props, content) => ({ path: p, title, props, content, mtime: 0 });
  const model = P.buildRecordModel({
    today: '2026-11-08',
    notes: [
      note('People/Ana Ruiz.md', 'Ana Ruiz', { type: 'person' }, '# Ana Ruiz\n'),
      note('Projects/Harbour.md', 'Harbour', { type: 'project' }, '# Harbour\n\n- [x] Send the plan — Ana Ruiz · by 2026-11-02\n- [ ] Price the extras — Ana Ruiz · by 2026-11-20\n'),
    ],
  });
  const card = P.personCards(model).find((c) => c.name === 'Ana Ruiz');
  assert.ok(card.doneItems.some((d) => d.title === 'Send the plan'), 'the finished promise rides along');
  assert.ok(!card.doneItems.some((d) => d.title === 'Price the extras'), 'open promises stay out of it');
  assert.ok(card.owesYouItems.some((d) => d.title === 'Price the extras'), 'open promises keep their own list');
  const items = P.personOpenItems(model, 'Ana Ruiz');
  assert.ok(items.doneTheirs.some((r) => r.title === 'Send the plan'), 'theirs finished, by owner');
  assert.deepEqual(items.doneAbout, [], 'nothing finished about them');
});

// ── Live: nothing twice on the project and person pages ─────────────────────
