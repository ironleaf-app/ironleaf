// Every ask of a model goes through one of two places: the chat (src/main/ai.ts, src/main/agent.ts) and the one door for
// jobs (src/main/ai/jobs.ts). A file that asks one by itself goes round the privacy levels, the fence and the trail.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = readdirSync(path.join(root, 'src'), { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && /\.tsx?$/.test(e.name))
  .map((e) => path.relative(root, path.join(e.parentPath, e.name)).split(path.sep).join('/'));
/** A file's code, its comments left out. */
const code = (rel) => readFileSync(path.join(root, rel), 'utf8').replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm, '');
const using = (what, allowed) => files.filter((f) => !allowed.some((a) => f === a || (a.endsWith('/') && f.startsWith(a))) && what.test(code(f)));

const PROVIDERS = 'src/main/providers/';
const CHAT = ['src/main/ai.ts', 'src/main/agent.ts', 'src/main/ai/chat.ts'];
const DOOR = 'src/main/ai/jobs.ts';

test('only the chat and the door ask a one-shot question', () => {
  assert.ok(files.length > 300, 'the whole of the source was read');
  assert.deepEqual(using(/\bask(?:Json|Text|Turns)\b/, [CHAT[0], DOOR]), [], 'use jobs.job (src/main/ai/jobs.ts)');
});

test('only the chat calls the provider', () => {
  // `complete` and `stream` as the provider layer gives them out, and the library under it.
  assert.deepEqual(using(/from '@earendil-works\/pi-ai|import\('@earendil-works\/pi-ai/, [PROVIDERS, ...CHAT]), [], 'the library is the provider layer’s alone');
  assert.deepEqual(using(/\b(?:providers|models)\s*(?:!|\?)?\s*\.\s*(?:stream|complete|chat)\s*\(/, [PROVIDERS, 'src/main/ironleaf-ai/', ...CHAT]), [], 'use jobs.job (src/main/ai/jobs.ts)');
});

test('what goes to Ironleaf’s own AI service by itself goes through the door’s gate and fence', () => {
  // The live meeting helper sends words from a meeting to the service rather than to the chosen model.
  const live = code('src/main/ipc/live-copilot.ts');
  assert.match(live, /\.give\(\s*'live-meeting'/);
  assert.ok(live.indexOf(".give('live-meeting'") < live.indexOf('await doFetch('), 'before anything is sent');
});
