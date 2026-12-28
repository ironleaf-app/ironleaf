// node --test tests/vault-truth.test.mjs — v9-vault-truth (5 Nov 2026): what the project screens say must be
// true. A project page is about its own things — membership (its folder, a property, an explicit link in its
// file) — and other links show as see-also, never counted (P1); the project parser reads plain "date: what"
// leads everywhere instead of dropping them (P2). Made-up notes only. Fails first.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-vault-truth-'));
let R;
let T;
let P;
let H;
let TL;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  await build({ input: path.join(root, 'src/shared/records.ts'), platform: 'node', output: { file: path.join(work, 'r.mjs'), format: 'esm' }, logLevel: 'silent' });
  R = await import(pathToFileURL(path.join(work, 'r.mjs')).href);
  const mainEntry = path.join(work, 'main.ts');
  writeFileSync(
    mainEntry,
    `export { VaultIndex } from ${JSON.stringify(path.join(root, 'src/main/indexer.ts'))};\nexport { Projects } from ${JSON.stringify(path.join(root, 'src/main/projects.ts'))};\n`,
  );
  await build({ input: mainEntry, platform: 'node', external: ['yaml', 'electron'], output: { file: path.join(work, 'p.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try { symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml')); } catch { /* already there */ }
  T = await import(pathToFileURL(path.join(work, 'p.mjs')).href);
  const sharedEntry = path.join(work, 'shared.ts');
  writeFileSync(
    sharedEntry,
    `export * as P from ${JSON.stringify(path.join(root, 'src/shared/project-file.ts'))};\nexport * as H from ${JSON.stringify(path.join(root, 'src/shared/project-hub.ts'))};\nexport * as TL from ${JSON.stringify(path.join(root, 'src/shared/timeline.ts'))};\n`,
  );
  await build({ input: sharedEntry, platform: 'node', output: { file: path.join(work, 's.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ P, H, TL } = await import(pathToFileURL(path.join(work, 's.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

const PROJECT = 'Projects/Harbourline Cart Fix/Harbourline Cart Fix.md';
const OTHER = 'Projects/Website Refresh/Website Refresh.md';
const projectText = `---
type: project
status: active
health: on track
owner: Alex Chen
due: 2026-11-20
---

# Harbourline Cart Fix

The shop's cart drops about one order in forty at payment.

## What's next

- [ ] Chase the 2 carts that failed on Friday — Alex Chen — due 2026-11-05
- [ ] Retry the failed payment twice before showing an error — Priya Nair — due 2026-11-06
- [ ] Send the receipt v2 for review — Alex Chen — due 2026-11-04

## Key dates

- 2026-11-06: Retry fix live (milestone)
- 2026-11-20: Cart fix done (milestone)

## Decisions

- 2026-11-01: Retry twice, then fail loud (decided by Alex Chen)

## Risks

- Repeat failures on old Safari (owner: Priya Nair, level: medium)

## People

- Alex Chen (owner)
- Priya Nair

## Documents

- [[Receipts spec]] — what v2 shows
`;
const notes = [
  { path: PROJECT, title: 'Harbourline Cart Fix', label: 'Harbourline Cart Fix', mtime: 9, props: { type: 'project', status: 'active', health: 'on track', owner: 'Alex Chen', due: '2026-11-20' }, content: projectText },
  { path: OTHER, title: 'Website Refresh', label: 'Website Refresh', mtime: 1, props: { type: 'project', status: 'active' }, content: '---\ntype: project\nstatus: active\n---\n# Website Refresh\n' },
  { path: 'Projects/Harbourline Cart Fix/Notes/Till readings.md', title: 'Till readings', label: 'Till readings', mtime: 8, props: {}, content: '# Till readings\n\n- [ ] Book the room for the retro\n- [ ] Ask Priya about the Safari failures\n' },
  { path: 'Meetings/2026-11-03 Cart standup.md', title: '2026-11-03 Cart standup', label: '2026-11-03 Cart standup', mtime: 7, props: { type: 'meeting', date: '2026-11-03', project: '[[Harbourline Cart Fix]]' }, content: '---\ntype: meeting\ndate: 2026-11-03\nproject: "[[Harbourline Cart Fix]]"\n---\n# 2026-11-03 Cart standup\n\n## Actions\n\n- [ ] Check the retry logs — Priya Nair\n- [ ] Ring the payment provider — Alex Chen\n' },
  { path: 'Notes/Receipts spec.md', title: 'Receipts spec', label: 'Receipts spec', mtime: 6, props: {}, content: '# Receipts spec\n\nWhat v2 shows after payment.\n' },
  { path: 'Notes/Supplier chat.md', title: 'Supplier chat', label: 'Supplier chat', mtime: 5, props: {}, content: '# Supplier chat\n\nAbout the [[Harbourline Cart Fix]] terminals.\n\n- [ ] Ask about the dock cables\n- [ ] Get the spring catalogue\n- [ ] Book the forklift service\n' },
  { path: 'Notes/Roster gaps.md', title: 'Roster gaps', label: 'Roster gaps', mtime: 4, props: {}, content: '# Roster gaps\n\nThe [[Harbourline Cart Fix]] crew and the [[Website Refresh]] crew both want Friday nights.\n\n- [ ] Find two volunteers for Friday\n' },
];
const resolve = (t, from) => {
  const base = String(t).replace(/^\[\[|\]\]$/g, '').split('|')[0].split('#')[0].trim();
  const hit = notes.find((n) => n.title === base || n.path === base || n.path.endsWith(`/${base}.md`));
  return hit ? hit.path : null;
};
const model = () => R.buildRecordModel({ notes, resolve, today: '2026-11-04', me: 'Alex Chen' });

// ── P1: membership, not mere links ─────────────────────────────────────────────

test('P1 records: a note that merely links to one project is not adopted by it', () => {
  const m = model();
  const rec = (p) => m.records.get(`note:${p}`);
  assert.equal(rec('Projects/Harbourline Cart Fix/Notes/Till readings.md').project, PROJECT, 'its folder: a member');
  assert.equal(m.records.get('meeting:Meetings/2026-11-03 Cart standup.md').project, PROJECT, 'its property: a member');
  assert.equal(rec('Notes/Receipts spec.md').project, PROJECT, 'named in the project file: a member');
  assert.equal(rec('Notes/Supplier chat.md').project, undefined, 'a mere link: see-also, never a member');
  assert.equal(rec('Notes/Roster gaps.md').project, undefined, 'links to two: still no guess');
  const titles = R.connectedActions(m, PROJECT).map((a) => a.what);
  assert.ok(titles.includes('Book the room for the retro'), 'a folder note’s task counts');
  assert.ok(titles.includes('Check the retry logs'), 'a property meeting’s action counts');
  assert.ok(!titles.includes('Ask about the dock cables'), 'a mere linker’s tasks never count');
  assert.ok(!titles.includes('Find two volunteers for Friday'), 'an ambiguous linker’s tasks never count');
});

test('P1 records: the hub counts the project’s own actions, not the vault’s', () => {
  const m = model();
  const hub = R.projectNeeds(m, PROJECT);
  // 3 steps in the file, 2 in the folder note, 2 in the property meeting: 7. The linker’s 3 and the
  // ambiguous note’s 1 stay out.
  assert.equal(hub.counts.open, 7, `7 open, not the linker’s too (got ${hub.counts.open})`);
  assert.ok(!hub.actions.some((a) => /dock cables|forklist service|volunteers/.test(a.what)), 'no linker lines in the hub');
});

test('P1 view: members are notes, mere links are see-also, nothing vanishes', () => {
  const index = new T.VaultIndex();
  for (const n of notes) index.set(n.path, n.content, n.mtime, n.content.length);
  const view = new T.Projects(index).view(PROJECT);
  const inNotes = view.notes.map((n) => n.path);
  const seeAlso = view.linkedFrom.map((n) => n.path);
  assert.ok(inNotes.includes('Projects/Harbourline Cart Fix/Notes/Till readings.md'), 'folder note counts');
  assert.ok(inNotes.includes('Meetings/2026-11-03 Cart standup.md'), 'property meeting counts');
  assert.ok(inNotes.includes('Notes/Receipts spec.md'), 'project-linked note counts');
  assert.ok(seeAlso.includes('Notes/Supplier chat.md'), 'mere link moves to see-also');
  assert.ok(seeAlso.includes('Notes/Roster gaps.md'), 'ambiguous link moves to see-also');
  const union = [...inNotes, ...seeAlso];
  for (const p of ['Projects/Harbourline Cart Fix/Notes/Till readings.md', 'Meetings/2026-11-03 Cart standup.md', 'Notes/Receipts spec.md', 'Notes/Supplier chat.md', 'Notes/Roster gaps.md']) {
    assert.ok(union.includes(p), `${p} still shows somewhere`);
  }
});

// ── P2: plain "date: what" leads read everywhere ───────────────────────────────

test('P2 parser: Key dates and Decisions read a plain colon lead; bracket colons never split', () => {
  const p = P.parseProject(projectText, PROJECT);
  assert.deepEqual(
    p.dates.map((d) => [d.when, d.what]),
    [
      ['2026-11-06', 'Retry fix live (milestone)'],
      ['2026-11-20', 'Cart fix done (milestone)'],
    ],
  );
  assert.equal(p.decisions.length, 1);
  assert.equal(p.decisions[0].date, '2026-11-01');
  assert.equal(p.decisions[0].what, 'Retry twice, then fail loud (decided by Alex Chen)');
  assert.equal(p.risks.length, 1, 'the risk still reads');
  assert.equal(p.risks[0].what, 'Repeat failures on old Safari (owner: Priya Nair, level: medium)', 'a colon inside brackets is not a lead');
  assert.deepEqual(
    p.people.map((x) => [x.name, x.role ?? '']),
    [
      ['Alex Chen (owner)', ''],
      ['Priya Nair', ''],
    ],
  );
});

test('P2 save: colon lines keep their bytes when untouched; milestones read them', () => {
  const p = P.parseProject(projectText, PROJECT);
  const back = P.serializeProject(p, projectText);
  assert.ok(back.includes('- 2026-11-01: Retry twice, then fail loud (decided by Alex Chen)'), `an untouched decision keeps its line:\n${back}`);
  assert.ok(back.includes('- Repeat failures on old Safari (owner: Priya Nair, level: medium)'), `an untouched risk keeps its line:\n${back}`);
  const again = P.parseProject(back, PROJECT);
  assert.deepEqual(
    again.dates.map((d) => [d.when, d.what]),
    p.dates.map((d) => [d.when, d.what]),
    'key dates survive the save',
  );
  const hub = H.hubModel({ project: p, today: TL.readDay('2026-11-04'), me: 'Alex Chen', connected: [] });
  assert.ok(hub.milestones.some((m) => m.what === 'Retry fix live (milestone)'), 'the Timeline stops saying “No milestones yet”');
  assert.ok(hub.upcoming.some((m) => m.what === 'Retry fix live (milestone)'), 'Overview names the next one');
});
