// node --test tests/buttons.test.mjs — a button's steps read from a note, written back, and changed in place
// (src/shared/buttons.ts). Made-up notes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const B = await load('src/shared/buttons.ts');

const block = `label: Log a call
line: - {{date}} rang them
to: [[Call log]]
set: last call = {{date}}
set: status =
task: Ring back
open: [[Call log]]`;

test('several steps in turn, each with its own place to write', () => {
  const [b] = B.parseButtons(block);
  assert.equal(b.label, 'Log a call');
  assert.deepEqual(b.steps, [
    { kind: 'line', words: '- {{date}} rang them', to: 'Call log' },
    { kind: 'set', key: 'last call', value: '{{date}}' },
    { kind: 'set', key: 'status', value: '' },
    { kind: 'task', words: 'Ring back', to: null },
    { kind: 'open', target: 'Call log' },
  ]);
  assert.deepEqual(b.unread, []);
  assert.equal(B.buttonWords(b), 'Adds a line to Call log, then sets last call, then takes status off, then adds a task, then opens Call log');
});

test('what is read is written back the same, words not understood too', () => {
  const src = `${block}\nhello there\n\nlabel: Plan\ntemplate: Weekly review`;
  const read = B.parseButtons(src);
  assert.equal(read.length, 2);
  assert.deepEqual(B.parseButtons(B.writeButtons(read)), read);
  assert.deepEqual(read[0].unread, ['hello there']);
});

test('a block is changed where it stands, the right one of two the same', () => {
  const one = 'label: Go\nopen: [[A]]';
  const note = `# Note\n\n\`\`\`button\n${one}\n\`\`\`\n\nwords\n\n\`\`\`button\n${one}\n\`\`\`\n`;
  const next = B.withButtonBlock(note, 8, one, 'label: Went\nopen: [[B]]');
  assert.equal(next.split('\n').indexOf('label: Go'), 3);
  assert.equal(next.split('\n').indexOf('label: Went'), 10);
  assert.equal(B.withButtonBlock(note, 2, 'label: Other', 'x'), null, 'changed since: left alone');
});
