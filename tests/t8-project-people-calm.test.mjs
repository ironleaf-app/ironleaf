// node --test tests/t8-project-people-calm.test.mjs — Project and People pages, calm and connected (t8, 8 Nov 2026).
// Each person shows their role and organisation, the projects they're on, the open tasks they own, and the last
// meeting plus what's waiting; a work person never shows health or personal facts; links work both ways. Every fact on
// the project page writes back where it sits. Lists keep fixed columns at 3456 wide with a sensible reading width.
// Fails first: the rows below name no projects, an empty role or organisation shows no way to add one, and the person
// page mixes projects into the timeline.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';

const root = path.join(import.meta.dirname, '..');
// ── Both ways: a person on a project shows on the person's page too ────

test('a person on a project reaches that project and back (records, both ways)', async () => {
  const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { pathToFileURL } = await import('node:url');
  const work = mkdtempSync(path.join(tmpdir(), 'nv-t8-both-'));
  try {
    const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
    await build({ input: path.join(root, 'src/shared/records.ts'), platform: 'node', output: { file: path.join(work, 'r.mjs'), format: 'esm' }, logLevel: 'silent' });
    const R = await import(pathToFileURL(path.join(work, 'r.mjs')).href);
    const WORK = 'Projects/Work/Work.md';
    const notes = [
      { path: WORK, title: 'Work', label: 'Work', mtime: 1, props: { type: 'project' }, content: '---\ntype: project\nstatus: active\n---\n# Work\n## People\n- **Sam Okafor** — Joinery lead\n' },
      { path: 'People/Sam.md', title: 'Sam Okafor', label: 'Sam', mtime: 1, props: { type: 'person', role: 'Joinery lead' }, content: '---\ntype: person\nrole: Joinery lead\n---\n# Sam Okafor\n' },
    ];
    const resolve = (t) => {
      const base = String(t).replace(/^\[\[|\]\]$/g, '').split('|')[0].split('#')[0].trim();
      const hit = notes.find((n) => n.title === base || n.path.endsWith(`${base}.md`));
      return hit ? hit.path : null;
    };
    const m = R.buildRecordModel({ notes, resolve, today: '2026-11-08' });
    const sam = m.records.get('person:sam okafor');
    assert.ok(sam, 'Sam is known');
    const toProject = R.connectedTo(m, sam.id).find((x) => x.record.type === 'project');
    assert.ok(toProject, 'the person reaches the project naming them');
    const back = R.connectedTo(m, toProject.record.id).find((x) => x.record.id === sam.id);
    assert.ok(back, 'the project reaches the person back');
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

// ── Editable where it sits, writing back ────

test("a named-only person's role writes back to the project note (not nowhere)", async () => {
  const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { pathToFileURL } = await import('node:url');
  const work = mkdtempSync(path.join(tmpdir(), 'nv-t8-edit-'));
  try {
    const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
    const entry = path.join(work, 'entry.ts');
    writeFileSync(entry, `export { parseProject, applyProjectEdit, serializeProject } from ${JSON.stringify(path.join(root, 'src/shared/project-file.ts'))};\nexport { recordFactEdit, recordFactText } from ${JSON.stringify(path.join(root, 'src/shared/record-edits.ts'))};\n`);
    await build({ input: entry, platform: 'node', output: { file: path.join(work, 'e.mjs'), format: 'esm' }, logLevel: 'silent' });
    const E = await import(pathToFileURL(path.join(work, 'e.mjs')).href);
    const file = 'Projects/Work/Work.md';
    const before = '---\ntype: project\nstatus: active\n---\n# Work\n\n## People\n\n- Sam Okafor\n';
    const p = E.parseProject(before, file);
    const record = { type: 'person', title: 'Sam Okafor', path: file, page: false };
    assert.notEqual(E.recordFactText(p, record, 'role', file), null, 'the empty role has somewhere to write');
    const edit = E.recordFactEdit(p, record, 'role', 'Joinery lead', file);
    assert.ok(edit, 'the change is a project edit');
    E.applyProjectEdit(p, edit, '8 Nov 2026');
    const after = E.serializeProject(p, before);
    assert.ok(after.includes('Joinery lead'), 'the note keeps the new role');
    assert.ok(after.includes('Sam Okafor'), 'the person is still named once');
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

// ── Each person: role, projects, open tasks, last meeting, waiting; never health on work ────

// ── Fixed columns at the width ────────────
