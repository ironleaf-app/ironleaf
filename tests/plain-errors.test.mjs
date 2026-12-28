// node --test tests/plain-errors.test.mjs — raw errors never reach the person (p16 loose ends): dictation
// events reaching toast(), calendar sync words, record, file and saved-view failures and module EmptyState
// lines all read through the plain-error words (src/renderer/src/lib/errors.ts errorMessage), each at its own
// mechanism. The grep below fails on any toast(err.message) style call: every remaining `.message` read in
// the window must be one of the justified ones beside it.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src/renderer/src');

function files(dir) {
  const out = [];
  for (const e of readdirSync(dir)) {
    if (e === 'assets') continue;
    const p = path.join(dir, e);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (/\.tsx?$/.test(e)) out.push(p);
  }
  return out;
}

const bare = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.split('//')[0]);

// Every `.message` read left in the window, each justified where it stands: the cleaner itself, a byte
// offset parsed to resume an upload, detail for the console or a support message (the window shows fixed
// words), a regex test choosing fixed words, and dialog props (not errors at all).
const JUSTIFIED = [
  { file: 'lib/errors.ts', keep: /const raw = err instanceof Error/, why: 'the cleaner itself reads the raw message' },
  { file: 'lib/errors.ts', keep: /abort\|stopped/, why: 'a test for having been stopped on purpose; never shown' },
  { file: 'state/vaultFiles.ts', keep: /starts at byte/, why: 'parses the byte offset to resume an upload; never shown' },
  { file: 'lib/hydrate.ts', keep: /\.message\.split/, why: 'detail for the console; the page shows fixed words' },
  { file: 'lib/charts.ts', keep: /drawChart\(source\)\.catch/, why: 'detail for the console; the page shows fixed words' },
  { file: 'desk/sheets/packs/career/jobs.ts', keep: /console\.warn/, why: 'console.warn only' },
  { file: 'views/pdf/PdfView.tsx', keep: /const why = String\(\(err as \{ message\?: unknown \}/, why: 'read once, only to choose fixed plain words (t250: missing/empty/non-PDF; f10 rule 19: never shown itself)' },
  { file: 'desk/Guard.tsx', keep: /error\?\.message \|\| String\(error\)/, why: 'the error log and Copy details; the window shows fixed words' },
  // 5 Nov 2026 feel-motion: the render reads the held dialog (`show`, fading or live), not the live one.
  { file: 'components/Dialogs.tsx', keep: /\b(o|show)\.message/, why: 'dialog props, not errors' },
  { file: 'parts/sums/make.tsx', keep: /e instanceof Trouble \? e\.message/, why: 'Trouble only ever carries the app’s own plain words about a sum (shared/expression.ts)' },
  { file: 'parts/sums/slips.tsx', keep: /e instanceof Trouble \? e\.message/, why: 'the same: plain words about a sum' },
  { file: 'desk/sheets/note/Past.tsx', keep: /shown\.message/, why: 'what a backup was called, not an error' },
];

test('no toast(err.message) style call: every .message read left is a justified one', () => {
  const bad = [];
  for (const f of files(src)) {
    const rel = path.relative(src, f).replace(/\\/g, '/');
    bare(readFileSync(f, 'utf8')).forEach((line, i) => {
      if (!/\.message\b/.test(line)) return;
      if (JUSTIFIED.some((j) => j.file === rel && j.keep.test(line))) return;
      bad.push(`${rel}:${i + 1}: ${line.trim()}`);
    });
  }
  // Each justification must still hold its read, so the list cannot rot silently.
  for (const j of JUSTIFIED) {
    const text = readFileSync(path.join(src, j.file), 'utf8');
    assert.ok(j.keep.test(text), `${j.file} still holds its justified read (${j.why})`);
  }
  assert.deepEqual(bad, [], `raw .message reaching the window:\n${bad.join('\n')}`);
});

test('each loose end reads through the plain-error words', () => {
  const read = (f) => readFileSync(path.join(root, f), 'utf8');
  for (const [file, want, why] of [
    ['src/renderer/src/lib/dictation.ts', `kind === 'error' && words ? errorMessage(words) : words`, 'dictation error events'],
    ['src/renderer/src/state/recordModules.ts', 'error: errorMessage(e)', 'record failures'],
    ['src/renderer/src/desk/sheets/Records.tsx', 'setError(errorMessage(e))', 'records view failures'],
    ['src/renderer/src/desk/sheets/places/Ask.tsx', 'setWrong(errorMessage(err))', 'whatever goes wrong on a slip'],
    ['src/renderer/src/desk/sheets/view/useViewFile.ts', 'setFailed(errorMessage(err))', 'saved view, form and embedded view failures'],
    ['src/renderer/src/desk/sheets/packs/family/useFamily.ts', 'setFailed(errorMessage(err))', 'Family’s notes'],
    ['src/renderer/src/desk/sheets/packs/publications/pub.ts', 'setFailed(errorMessage(err))', 'publications page failures'],
    ['src/renderer/src/capture/CaptureBox.tsx', 'errorMessage(err)', 'capture undo words'],
    ['src/renderer/src/state/docs.ts', 'doc.error = errorMessage(err)', 'file save failures'],
  ]) assert.ok(read(file).includes(want), `${why} read through errorMessage (${file})`);
});
