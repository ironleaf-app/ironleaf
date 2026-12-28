// node --test tests/ai-tool-args.test.mjs — a tool call is checked against the tool's own schema before it runs: what is
// missing or wrong comes back as a sentence the model can act on, and slips whose meaning is plain are put right.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chat, library } from './ask-kit.mjs';
import { load } from './desk-load.mjs';

const { checkArguments } = await load('src/main/providers/tool-args.ts');
const spec = (name, properties, required = [], more = {}) => ({ name, description: '', parameters: { type: 'object', properties, required, additionalProperties: false, ...more } });
const READ = spec('read_note', { path: { type: 'string', description: "A note's path. From list_notes or search_notes." }, part: { type: 'number' }, structured: { type: 'boolean' } }, ['path']);
const EDIT = spec('edit_note', { path: { type: 'string' }, action: { type: 'string', enum: ['append', 'prepend', 'replace'] }, text: { type: 'string' }, find: { type: 'string', description: 'For replace: the exact text to replace.' } }, ['path', 'action', 'text']);
const TICK = spec('tick_task', { tasks: { type: 'array', maxItems: 3, items: { type: 'object', properties: { task: { type: 'string', description: 'The task’s words.' }, note: { type: 'string' }, done: { type: 'boolean' } }, required: ['task'] } } }, ['tasks']);
const TAGS = spec('set_properties', { path: { type: 'string' }, properties: { type: 'object' }, remove_tags: { type: 'array', items: { type: 'string' } } }, ['path']);
const says = (s, args) => checkArguments(s, typeof args === 'string' ? args : JSON.stringify(args)).problem;
const gives = (s, args) => {
  const r = checkArguments(s, typeof args === 'string' ? args : JSON.stringify(args));
  assert.equal(r.problem, undefined);
  return r.args;
};

test('what is missing is named, with what it is for and what was sent instead', () => {
  assert.equal(says(READ, { note: 'Kitchen' }), "read_note needs `path`, a note's path. You sent `note`.");
  assert.equal(says(READ, {}), "read_note needs `path`, a note's path. You sent nothing.");
  assert.equal(says(EDIT, { title: 'Kitchen' }), 'edit_note needs `path` (text), `action` (one of "append", "prepend" or "replace") and `text` (text). You sent `title`.');
  assert.equal(says(TICK, { tasks: [{ task: 'Order flour' }, { note: 'Bakery.md' }] }), 'tick_task needs `task` in item 2 of `tasks`, the task’s words. You sent `note` there.');
});

test('what is wrong is named, with what it should be', () => {
  assert.equal(says(EDIT, { path: 'A.md', action: 'add', text: 'x' }), 'edit_note takes `action` as one of "append", "prepend" or "replace". You sent "add".');
  assert.equal(says(READ, { path: 'A.md', part: 'second' }), 'read_note takes `part` as a number. You sent "second".');
  assert.equal(says(READ, { path: ['A.md'] }), 'read_note takes `path` as text. You sent a list.');
  assert.equal(says(TICK, { tasks: [{ task: 'a', done: 'maybe' }] }), 'tick_task takes `done` in item 1 of `tasks` as true or false. You sent "maybe".');
  assert.equal(says(TICK, { tasks: ['a', 'b', 'c', 'd'].map((task) => ({ task })) }), 'tick_task takes at most 3 in `tasks`. You sent 4: send the rest in another call.');
  assert.equal(says(READ, { path: 'A.md', section: 'Costs' }), "read_note doesn't take `section`. It takes `path`, `part` and `structured`.");
});

test('a call that isn’t whole, or isn’t named arguments, is never run', () => {
  assert.match(says(EDIT, '{"path":"A.md","action":"append","text":"a balance of $1,1'), /^The arguments for edit_note were not complete JSON, so nothing was done\./);
  assert.equal(says(READ, '["A.md"]'), 'read_note takes its arguments by name, in one JSON object. You sent a list.');
  assert.equal(says(READ, 'null'), 'read_note takes its arguments by name, in one JSON object. You sent null.');
});

test('slips whose meaning is plain are put right', () => {
  assert.deepEqual(gives(READ, { path: 'A.md', part: '2', structured: 'True' }), { path: 'A.md', part: 2, structured: true });
  assert.deepEqual(gives(READ, { path: 2026, part: null, structured: '' }), { path: '2026' });
  assert.deepEqual(gives(EDIT, { path: 'A.md', action: 'Append', text: 'x', find: null }), { path: 'A.md', action: 'append', text: 'x' });
  assert.deepEqual(gives(TICK, { tasks: '[{"task":"Order flour"}]' }), { tasks: [{ task: 'Order flour' }] });
  assert.deepEqual(gives(TICK, { tasks: { task: 'Order flour' } }), { tasks: [{ task: 'Order flour' }] });
  assert.deepEqual(gives(TAGS, { path: 'A.md', remove_tags: 'old' }), { path: 'A.md', remove_tags: ['old'] });
  assert.deepEqual(gives(READ, JSON.stringify(JSON.stringify({ path: 'A.md' }))), { path: 'A.md' });
  // Several in one piece of text might be one tag or two, so it is asked for again.
  assert.equal(says(TAGS, { path: 'A.md', remove_tags: 'old, spare' }), 'set_properties takes `remove_tags` as a list of text. You sent "old, spare".');
});

test('what means something is left alone', () => {
  // null takes a property off, and "" is the top folder.
  assert.deepEqual(gives(TAGS, { path: 'A.md', properties: { due: null, tags: ['a'] } }), { path: 'A.md', properties: { due: null, tags: ['a'] } });
  assert.deepEqual(gives(spec('list_notes', { folder: { type: 'string' } }), { folder: '' }), { folder: '' });
  assert.deepEqual(gives(spec('project_set_field', { value: { type: ['string', 'number', 'null'] } }, ['value']), { value: null }), { value: null });
  assert.deepEqual(gives(spec('project_set_field', { value: { type: ['string', 'number', 'null'] } }, ['value']), { value: 5 }), { value: 5 });
  assert.deepEqual(gives(spec('pick', { value: { anyOf: [{ type: 'string' }, { type: 'number' }] } }), { value: 5 }), { value: 5 });
  // A tool that takes nothing does the same whatever comes with it.
  assert.deepEqual(gives(spec('notes_overview', {}), { reason: 'looking' }), {});
  assert.deepEqual(gives(READ, '{"path":"A.md","__proto__":{}}'), { path: 'A.md' });
  // A name every object has isn't an argument that was sent.
  assert.equal(says(spec('odd', { constructor: { type: 'string' } }, ['constructor']), {}), 'odd needs `constructor` (text). You sent nothing.');
});

test('many things wrong are said a few at a time', () => {
  const said = says({ ...TICK, parameters: { ...TICK.parameters, properties: { tasks: { ...TICK.parameters.properties.tasks, maxItems: 50 } } } }, { tasks: Array.from({ length: 10 }, () => ({ note: 'A.md' })) });
  assert.equal(said.match(/needs `task`/g).length, 4);
  assert.match(said, /6 more things are wrong after that\.$/);
});

test('every tool the assistant has takes a call made from its own schema, and says what a bare one lacks', async () => {
  const { VAULT_TOOLS } = await load('src/shared/vault-tools.ts');
  const { TOOLS } = await load('src/main/agent.ts');
  const c = chat(library(), ['Two things.']);
  await c.ask('What is on today?');
  const own = c.sent[0].tool;
  assert.ok(own.length > 15, 'the chat’s own tools');
  const all = [...TOOLS, ...own, ...VAULT_TOOLS.map((t) => ({ name: t.name, description: t.description, parameters: { type: 'object', properties: t.input, required: t.required ?? [], additionalProperties: false } }))];
  assert.ok(all.length > 100);
  const sample = (s) => {
    if (s.enum) return s.enum[0];
    const type = Array.isArray(s.type) ? s.type[0] : s.type;
    if (type === 'number' || type === 'integer') return 3;
    if (type === 'boolean') return true;
    if (type === 'array') return Array.from({ length: s.minItems ?? 1 }, () => sample(s.items ?? { type: 'string' }));
    if (type === 'object') return Object.fromEntries(Object.entries(s.properties ?? {}).map(([k, v]) => [k, sample(v)]));
    return 'words';
  };
  for (const t of all) {
    const whole = sample(t.parameters);
    assert.deepEqual(gives(t, whole), whole, t.name);
    const { required = [], properties } = t.parameters;
    assert.deepEqual(gives(t, Object.fromEntries(required.map((k) => [k, whole[k]]))), Object.fromEntries(required.map((k) => [k, whole[k]])), t.name);
    if (required.length) for (const k of required) assert.ok(says(t, {}).includes(`\`${k}\``), `${t.name} doesn't name ${k}`);
    else assert.deepEqual(gives(t, {}), {}, t.name);
    assert.ok(Object.keys(properties).length || !required.length);
  }
});
