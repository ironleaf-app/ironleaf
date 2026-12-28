// node --test tests/assistant-words.test.mjs — the assistant's voice and words (5 Nov 2026, v8-vault-assistant:
// the audit found the tools prompt 100% operating rules with no voice, "Done"-shaped stop words, move steps printing
// raw paths, and finished steps folding to a bare count). One voice block for both doors (tools + plain), short-message
// manners, softer stop words, moves in titles, and folded summaries derived from step kinds. Each check fails without
// its fix: the words are read from the built prompt and helpers, not copied beside them.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-assistant-words-'));
let M;
let S;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/main/agent.ts'))};\n`);
  await build({ input: entry, platform: 'node', external: ['yaml', 'electron'], output: { file: path.join(work, 'agent.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try { symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction'); } catch {}
  M = await import(pathToFileURL(path.join(work, 'agent.mjs')).href);
  const sentry = path.join(work, 'steps.ts');
  writeFileSync(sentry, `export * from ${JSON.stringify(path.join(root, 'src/shared/chat-steps.ts'))};\n`);
  await build({ input: sentry, platform: 'node', output: { file: path.join(work, 'steps.mjs'), format: 'esm' }, logLevel: 'silent' });
  S = await import(pathToFileURL(path.join(work, 'steps.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

// ── Folded steps summarise what was read (F9) ─────────────────────────────────

test('folded steps: a few read as one line, many as their kinds', () => {
  assert.equal(S.foldSteps([]), '', 'no steps, no line');
  assert.equal(S.foldSteps([{ kind: 'read', words: 'Read Harbourline Cart Fix' }]), 'Read Harbourline Cart Fix');
  assert.equal(
    S.foldSteps([
      { kind: 'read', words: 'Read this page' },
      { kind: 'read', words: 'Read 2 linked notes' },
    ]),
    'Read this page, then read 2 linked notes',
    'one or two keep their words',
  );
  assert.equal(
    S.foldSteps([
      { kind: 'read', words: 'Read a' },
      { kind: 'read', words: 'Read b' },
      { kind: 'read', words: 'Read c' },
    ]),
    'Read 3 notes',
    'three are counted',
  );
  assert.equal(
    S.foldSteps([
      { kind: 'read', words: 'Read a' },
      { kind: 'read', words: 'Read b' },
      { kind: 'read', words: 'Read c' },
      { kind: 'read', words: 'Read d' },
    ]),
    'Read 4 notes',
    'reads fold to what they are, never a bare count',
  );
  assert.equal(
    S.foldSteps([
      { kind: 'search', words: 'Searched x' },
      { kind: 'search', words: 'Searched y' },
      { kind: 'read', words: 'Read a' },
      { kind: 'read', words: 'Read b' },
    ]),
    'Searched twice and read 2 notes',
    'mixed kinds read as a sentence',
  );
  assert.equal(
    S.foldSteps([
      { kind: 'say', words: 'Let me check…' },
      { kind: 'read', words: 'Read a' },
      { kind: 'read', words: 'Read b' },
      { kind: 'read', words: 'Read c' },
      { kind: 'read', words: 'Read d' },
    ]),
    'Read 4 notes',
    'thinking aloud never counts in the finished line',
  );
});

test('folded steps: a long job reads as one plain sentence', () => {
  const steps = [
    { kind: 'search', words: 'Searched x' },
    { kind: 'search', words: 'Searched y' },
    { kind: 'read', words: 'Read a' },
    { kind: 'read', words: 'Read b' },
    { kind: 'read', words: 'Read c' },
    { kind: 'read', words: 'Read d' },
    { kind: 'read', words: 'Read e' },
    { kind: 'write', words: 'Wrote f' },
  ];
  assert.equal(S.foldSteps(steps), 'Searched twice, read 5 notes and made 1 change');
});

// ── Moves in titles (F6) ─────────────────────────────────────────────────────

test('a move reads as its title and its new folder, never raw paths', () => {
  assert.equal(S.moveWords('Inbox/Supplier quote harbour.md', 'Projects/Harbourline Cart Fix/Notes/Supplier quote harbour.md'), 'Moved Supplier quote harbour to Harbourline Cart Fix / Notes');
  assert.equal(S.moveWords('Inbox/Late shift idea.md', 'Projects/Museum Late Shift/Late shift idea.md'), 'Moved Late shift idea to Museum Late Shift');
  assert.equal(S.moveWords('Notes/Old name.md', 'Notes/New name.md'), 'Renamed Old name to New name', 'a move that stays put is a rename');
  assert.equal(S.moveWords('Inbox/Loose thought.md', 'Loose thought.md'), 'Moved Loose thought to the top of your notes');
});
