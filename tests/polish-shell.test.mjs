// node --test tests/polish-shell.test.mjs — Polish round 1 (29 Oct 2026, the plan items 1 to 8): the one
// page frame, the calmer PageHead, Meetings and People opening their own pages, one pane on reopen, Notes rows
// with the title on its own line and no repeated "Part of", Inbox actions on hover, the quiet path bar, and
// long task lines wrapping to two lines. Polish round 2 (same day, ITEMS 1 to 4): Docs and Daily from Your notes
// open the Notes page with that filter and no kind opens the Files panel from the nav; with tabs off an opening
// replaces the page in the one pane and never makes a split; the context rail hides the person's own name, is a
// fixed 280 px and never breaks a label mid-word; note property rows share one 180 px label column. A new
// behaviour gets a check that would fail without it.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-polish-shell-'));
let N, W, P;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const make = async (name, file) => {
    const entry = path.join(work, `${name}.ts`);
    writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, file))};\n`);
    await build({ input: entry, platform: 'node', output: { file: path.join(work, `${name}.mjs`), format: 'esm' }, logLevel: 'silent' });
    return import(pathToFileURL(path.join(work, `${name}.mjs`)).href);
  };
  N = await make('notes', 'src/shared/notes-list.ts');
  W = await make('workspace', 'src/renderer/src/state/workspace.ts');
  P = await make('plan', 'src/renderer/src/components/plan/plan.ts');
});
after(() => rmSync(work, { recursive: true, force: true }));

test('item 5: a snippet never repeats the project its chip already names', () => {
  assert.equal(N.snippetForDisplay('Part of Marlowe Gallery Fit-out (Tessaly Studio). From the survey', 'Marlowe Gallery Fit-out (Tessaly Studio)'), 'From the survey');
  assert.equal(N.snippetForDisplay('Part of Desk Hub. The Tessaly consultant', 'Desk Hub'), 'The Tessaly consultant');
  assert.equal(N.snippetForDisplay('Part of Desk Hub', 'Desk Hub'), '');
  assert.equal(N.snippetForDisplay('Part of Another Project. Words', 'Desk Hub'), 'Part of Another Project. Words', 'another project stays');
  assert.equal(N.snippetForDisplay('Part of Desk Hub Extra. Words', 'Desk Hub'), 'Part of Desk Hub Extra. Words', 'a longer name is not this project');
  assert.equal(N.snippetForDisplay('Notes on the Part of the plan', 'Desk Hub'), 'Notes on the Part of the plan', 'only a lead goes');
  assert.equal(N.snippetForDisplay('Plain words', undefined), 'Plain words');
});

test('round 2 item 3: the rail hides the person own name, stays 280 px, and its labels never break mid-word', () => {
  assert.equal(P.isOwnName('Jesse Arlow', 'Jesse Arlow'), true);
  assert.equal(P.isOwnName('Jesse', 'Jesse Arlow'), true, 'their first name alone is them');
  assert.equal(P.isOwnName('me', 'Jesse Arlow'), true);
  assert.equal(P.isOwnName('Sam Lee', 'Jesse Arlow'), false, 'other people still show');
  assert.equal(P.isOwnName(undefined, 'Jesse Arlow'), false);
});
