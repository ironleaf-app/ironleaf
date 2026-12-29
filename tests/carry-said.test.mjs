// node --test tests/carry-said.test.mjs — a message is only joined to the change it is about: each note's change is timed on
// its own, so a task added a moment before a price was changed elsewhere is never said as one thing with it.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { load } from './desk-load.mjs';

const [{ VaultIndex }, { registerCarry }] = await Promise.all([load('src/main/indexer.ts'), load('src/main/parts/carry.ts')]);
const dir = mkdtempSync(path.join(tmpdir(), 'carry-'));
after(() => rmSync(dir, { recursive: true, force: true }));

test('the time given is when the note that moved was written, not whatever was written just before it', async () => {
  const index = new VaultIndex();
  const put = (rel, text) => index.set(rel, text, Date.now(), text.length);
  const table = (rate, sum) => `# Paint\n\n| What | Litres | Rate | Sum |\n| --- | --- | --- | --- |\n| Deck paint | 40 | ${rate} | ${sum} |\n| Total | | | ${sum} |\n`;
  const [was, now] = [table('$12', '$480'), table('$14', '$480')];
  put('Paint.md', was);
  put('Day.md', '# Day\n');
  let heard;
  const found = new Promise((done) => (heard = done));
  const part = registerCarry(() => {}, {
    index, dataDir: dir, libraryKey: () => 'a', root: () => dir, isTemplate: () => false, log: (m) => heard(m),
    send: (name, at) => name === 'carry:found' && heard(at),
  });
  part.wrote('Day.md', '# Day\n', '# Day\n\n- [ ] Ring the plumber\n', 'you');
  await new Promise((r) => setTimeout(r, 200));
  const before = Date.now();
  put('Paint.md', now);
  part.wrote('Paint.md', was, now, 'you');
  // Written again before it is looked at: still the first time it changed.
  await new Promise((r) => setTimeout(r, 60));
  part.wrote('Paint.md', now, now + '\nTwo coats.\n', 'you');
  // The app's own timer never keeps a process open, so this waits beside it.
  const at = await Promise.race([found, new Promise((r) => setTimeout(r, 5000, 'nothing was found in 5 s'))]);
  assert.equal(typeof at, 'number', String(at));
  assert.ok(at >= before, `${before - at} ms before the price was changed`);
  assert.ok(at < before + 50, 'the first change, not the last');
});
