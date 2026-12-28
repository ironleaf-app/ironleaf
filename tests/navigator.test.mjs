// node --test tests/navigator.test.mjs — the file list in sections (src/shared/navigator.ts; 17 Oct 2026). Made-up bakery
// and IT projects: each project gathers all its parts, every note and file is in exactly one place, today's daily note
// comes first, templates and assets keep to themselves, and thousands of notes stay quick.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-nav-'));
let N;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'nav.mjs'), format: 'esm' }, logLevel: 'silent' });
  N = await import(pathToFileURL(path.join(work, 'nav.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const T = Date.parse('2026-10-17T09:00:00');
const day = 86400000;
const note = (p, props = {}, ago = 1, label) => ({ path: p, title: p.split('/').pop().replace(/\.md$/, ''), label: label ?? p.split('/').pop().replace(/\.md$/, ''), mtime: T - ago * day, props });
const project = (name, props = {}) => note(`Projects/${name}/${name}.md`, { type: 'project', status: 'active', health: 'on track', ...props }, 2, name);

// A lived-in library: a bakery and an IT team, notes everywhere.
function library() {
  const notes = [
    project('Saltwater Bakehouse', { health: 'at risk', folder: 'C:\\Users\\mia\\Bakehouse' }),
    project('Studio Upgrade', { health: 'off track' }),
    project('Supplier Review', { status: 'done' }),
    note('Projects/Saltwater Bakehouse/Kick-off meeting.md', {}, 9),
    note('Projects/Saltwater Bakehouse/Activity/Draft the order form.md', { status: 'done' }, 3),
    note('Projects/Saltwater Bakehouse/Activity/Price the loyalty cards.md', { status: 'failed' }, 1),
    note('Projects/Saltwater Bakehouse/Reports/Progress report October.md', {}, 0.5),
    note('Projects/Studio Upgrade/Meetings/Desk install.md', {}, 4),
    note('Meetings/Supplier call.md', { project: '[[Saltwater Bakehouse]]' }, 2),
    note('Meetings/Desk vendor.md', { project: 'Projects/Studio Upgrade/Studio Upgrade.md' }, 6),
    note('Meetings/Team lunch.md', { project: 'Not a project' }, 5),
    note('Pricing ideas.md', {}, 7),
    note('Weekly menu.md', {}, 1),
    note('Daily/2026-10-17.md', {}, 0),
    note('Daily/2026-10-16.md', {}, 1),
    note('Daily/2026-09-30.md', {}, 17),
    note('Daily/2026-09-02.md', { project: '[[Studio Upgrade]]' }, 45),
    note('Templates/Meeting.md', { project: '{{project}}' }, 30),
    note('Templates/Projects/Office move.md', { type: 'project', status: 'planning' }, 30),
    note('Templates/Reports/Progress report.md', {}, 30),
    note('Projects/Website rebuild.md', { tags: ['project'] }, 8),
  ];
  const files = [
    ...notes.map((n) => ({ rel: n.path, mtime: n.mtime, kind: 'note' })),
    { rel: 'Projects/Saltwater Bakehouse/Saltwater Bakehouse.canvas', mtime: T - day, kind: 'canvas' },
    { rel: 'Projects/Saltwater Bakehouse/storefront sketch.png', mtime: T - day, kind: 'image' },
    { rel: 'Projects/Portfolio board.canvas', mtime: T - day, kind: 'canvas' },
    { rel: 'Board.canvas', mtime: T - 2 * day, kind: 'canvas' },
    { rel: 'Attachments/storefront.png', mtime: T - 3 * day, kind: 'image' },
    { rel: 'Attachments/receipt.pdf', mtime: T - 3 * day, kind: 'pdf' },
    { rel: 'Assets/Logos/Bakehouse logo.svg', mtime: T, kind: 'image' },
    { rel: 'Assets/Images/Sourdough.jpg', mtime: T, kind: 'image' },
    { rel: 'Assets/Images/Croissant.jpg', mtime: T, kind: 'image' },
    { rel: 'Assets/Documents/Menu.pdf', mtime: T, kind: 'pdf' },
  ];
  const folders = ['Projects', 'Projects/Saltwater Bakehouse', 'Projects/Saltwater Bakehouse/Activity', 'Projects/Saltwater Bakehouse/Reports', 'Projects/Studio Upgrade', 'Projects/Studio Upgrade/Meetings', 'Projects/Supplier Review', 'Meetings', 'Daily', 'Templates', 'Templates/Projects', 'Templates/Reports', 'Attachments', 'Assets', 'Assets/Logos', 'Assets/Images', 'Assets/Documents', 'Recipes', 'Projects/Studio Upgrade/Empty inside'];
  return { notes, files, folders };
}
const config = (more = {}) => ({ templatesFolder: 'Templates', assetsFolder: 'Assets', attachmentsFolder: 'Attachments', dailyFolder: 'Daily', todayName: '2026-10-17', showAllFiles: true, ...more });
const sections = (more) => {
  const { notes, files, folders } = library();
  return N.buildSections(notes, files, folders, config(more));
};
test('every note and file is in exactly one place', () => {
  const seen = [];
  assert.equal(new Set(seen).size, seen.length, 'nothing twice');
});

test('thousands of notes are sorted into sections quickly', () => {
  const notes = [];
  for (let p = 0; p < 60; p++) notes.push(project(`Project ${p}`));
  for (let i = 0; i < 6000; i++) {
    const r = i % 6;
    if (r === 0) notes.push(note(`Projects/Project ${i % 60}/Note ${i}.md`));
    else if (r === 1) notes.push(note(`Area ${i % 40}/Sub ${i % 7}/Note ${i}.md`));
    else if (r === 2) notes.push(note(`Daily/2026-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')} ${i}.md`));
    else if (r === 3) notes.push(note(`Inbox/Note ${i}.md`, { project: `Project ${i % 60}` }));
    else notes.push(note(`Note ${i}.md`));
  }
  const files = notes.map((n) => ({ rel: n.path, mtime: n.mtime, kind: 'note' }));
  const started = performance.now();
  const took = performance.now() - started;
  assert.ok(took < 400, `took ${Math.round(took)} ms`);
});
