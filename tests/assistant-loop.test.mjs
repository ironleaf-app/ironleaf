// node --test tests/assistant-loop.test.mjs — the chat's assistant on a long job, as the request of 18 Oct 2026 went in
// the real app (Muse Spark 1.3). The project's folder had Project files/checklist/ with Cafe_Opening_Checklist_MASTER.xlsx
// and Cafe_Opening_Checklist_WexleySt.xlsx (many sheets), a README, a CHANGELOG and structure_baseline.json. The model
// looked for "checklist" at the top of the folder (a failure whose words for the model showed in the step list), then read
// the two workbooks cell range by cell range 32 times, never wrote, and the answer ended with no words at all. Proven
// here, with scripted models that behave like that one and like one following the instructions: the whole workbook in one
// look; the same read again refused; a file looked at too often refused; a nudge well before the end; at the end, plain
// last words (by one more model turn with no tools, or written here when that brings nothing); a template made in one
// call from the project's own copy (its master mentioned), with the file card and link, in a few steps; a sub-folder
// found by its name; the step list short (the same file counted on one line) and never showing words meant for the model.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { bigChecklist } from '../tools/office-fixtures.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-assistant-loop-'));
let M;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const from = (f) => JSON.stringify(path.join(root, f));
  writeFileSync(
    entry,
    [
      `export * from ${from('src/main/office-edit.ts')};`,
      `export { AgentTools, forPerson, withoutModelNotes, MODEL_DIRECTED, undoChanges, TOOLS} from ${from('src/main/agent.ts')};`,
      `export { addStep, stepWords } from ${from('src/shared/chat-steps.ts')};`,
      `export { VaultIndex } from ${from('src/main/indexer.ts')};`,
      `export { FileIndex } from ${from('src/main/file-index.ts')};`,
      `export { ProjectFolders, RemoteFolders } from ${from('src/main/project-folders.ts')};`,
      `export { parseProject } from ${from('src/shared/project-file.ts')};`,
      `export { parseProjectFileHref } from ${from('src/shared/file-index.ts')};`,
    ].join('\n'),
  );
  await build({ input: entry, platform: 'node', external: ['yaml', 'electron'], output: { file: path.join(work, 'm.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try { symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction'); } catch {}
  M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const Launch = 'Projects/Wexley St Bakery (Launch)/Wexley St Bakery (Launch).md';
const NAME = 'Wexley St Bakery (Launch)';
const RID = '0b6a9d2e-1c1f-4c8e-9a51-6f5c2d7e8a90';
const MASTER = 'Project files/checklist/Cafe_Opening_Checklist_MASTER.xlsx';
const WEXLEY = 'Project files/checklist/Cafe_Opening_Checklist_WexleySt.xlsx';

/** The project as it was: the checklist two folders down, the master and the cafe's working copy side by side. */
async function setUp(name) {
  const base = path.join(work, name);
  const folder = path.join(base, 'pc', NAME);
  const book = path.join(folder, 'Project files', 'checklist');
  mkdirSync(book, { recursive: true });
  writeFileSync(path.join(folder, MASTER), bigChecklist());
  writeFileSync(path.join(folder, WEXLEY), bigChecklist({ venue: 'Wexley St' }));
  writeFileSync(path.join(book, 'README.md'), '# Cafe opening checklist\n\nThe MASTER is the blank one; the filled-in copy is named for the shop (Cafe_Opening_Checklist_<Shop>.xlsx).\n');
  writeFileSync(path.join(book, 'CHANGELOG.md'), '# Changes\n\n- v3: Opening week sheet added.\n- v2: Equipment & supplies split from Kitchen.\n');
  writeFileSync(path.join(book, 'structure_baseline.json'), JSON.stringify({ sheets: ['Overview', 'Before opening', 'Kitchen', 'Equipment & supplies', 'Staff', 'Getting the word out', 'Opening week', 'Contacts', 'Lists'] }));
  const notes = {
    [Launch]: `---\ntype: project\nstatus: active\nfolder: ${folder}\n---\n# ${NAME}\n\n## Summary\nThe new cafe on Wexley St.\n`,
    'Projects/fileserver-01 · Site/fileserver-01 · Site.md': `---\ntype: project\nneuralspark-project: "remote:${RID}:/home/deploy/site"\n---\n# fileserver-01 · Site\n`,
  };
  const index = new M.VaultIndex();
  for (const [rel, text] of Object.entries(notes)) index.set(rel, text, Date.now(), text.length);
  const projects = () => Object.entries(notes).map(([rel, text]) => ({ path: rel, project: M.parseProject(text, rel) }));
  const refs = () => projects().filter((x) => x.project.folder).map((x) => ({ path: x.path, name: x.project.name, folder: x.project.folder }));
  const files = new M.FileIndex({ dir: path.join(base, 'index'), pdf: null, projects: refs, prefs: () => ({ on: true, off: [] }), watch: false });
  await files.sync();
  await files.idle();
  // The remote computer is off (its failure's words are the person's).
  const ask = async () => {
    throw Object.assign(new Error('offline'), { kind: 'offline' });
  };
  const access = new M.ProjectFolders(new M.RemoteFolders(ask), (project, rel) => files.read(project, rel));
  const trashed = [];
  const host = {
    index,
    listing: async () => ({ files: Object.keys(notes).map((rel) => ({ rel, kind: 'note' })), folders: ['Projects'] }),
    exists: async (rel) => rel in notes,
    read: async (rel) => notes[rel],
    write: async () => {
      throw new Error('no notes are written in these tests');
    },
    makeFolder: async () => {},
    move: async () => ({ path: '', linksUpdated: 0 }),
    trash: async () => {},
    clean: (rel) => (typeof rel === 'string' && rel && !rel.split('/').includes('..') ? rel.replace(/^\/+/, '') : ''),
    today: () => 'Sunday 18 October 2026 (2026-10-18)',
    projectFiles: {
      search: (q, p, l) => files.search(q, { ...(p ? { project: p } : {}), limit: l ?? 12, snippets: 3 }),
      read: (p, r) => files.read(p, r),
      projects: refs,
      status: () => files.status(),
    },
    folders: { access, projects },
    fileWrites: {
      write: async (abs, data, mode) => M.writeFileSafely(abs, data, mode),
      trash: async (abs) => {
        trashed.push(abs);
        rmSync(abs);
      },
    },
  };
  return { folder, host, files, trashed, hashes: { master: sha(readFileSync(path.join(folder, MASTER))), wexley: sha(readFileSync(path.join(folder, WEXLEY))) } };
}
const call = (tools, name, args) => tools.run({ id: 'c', name, arguments: JSON.stringify(args) });
const toolCall = (id, name, args) => ({ id: String(id), name, arguments: JSON.stringify(args) });
/** A step list's words must never be the model's: instructions, "the person", tool names, Ironleaf's nudges. */
const TOOL_NAMES = () => new RegExp(`\\b(${M.TOOLS.map((t) => t.name).join('|')}|save_as|to_project)\\b`);
const modelWords = (words) => M.MODEL_DIRECTED.test(words) || TOOL_NAMES().test(words);

test('the whole workbook in one look: every sheet, its headings, what a reset clears and keeps, its first rows — short', async () => {
  const wb = await M.readWorkbook(bigChecklist({ venue: 'Wexley St' }));
  assert.equal(wb.sheets.length, 9);
  const text = M.workbookOverview(wb);
  assert.ok(text.length < 9_500, `short: ${text.length} characters`);
  for (const s of ['Overview', 'Before opening', 'Kitchen', 'Equipment & supplies', 'Staff', 'Getting the word out', 'Opening week', 'Contacts', 'Lists']) assert.match(text, new RegExp(`Sheet “${s.replace(/[&]/g, '\\$&')}” \\(A1:`), `${s} is in it`);
  assert.match(text, /Sheet “Kitchen” \(A1:H\d+, \d+ formulas\)\n  Above the headings: A1 Kitchen — tasks\n  Headings in row 3: A Ref · B Task · C Owner · D Due · E Status · F Notes · G Days before opening · H Days to go\n  \d+ rows under the headings/);
  assert.match(text, /Sheet “Kitchen”[\s\S]*?A reset clears \(filled in\): C Owner \(\d+ cells\) · D Due \(\d+ cells\) · E Status \(\d+ cells\) · F Notes \(\d+ cells\)/);
  assert.match(text, /Sheet “Kitchen”[\s\S]*?A reset keeps: the headings and titles; A Ref, B Task, G Days before opening, H Days to go \(formulas\)/);
  assert.match(text, /Filled-in fields: B3 beside “Venue” = Wexley St · B4 beside “Opening date” = 2026-11-04 · B5 beside “Cafe manager” = Ana Ruiz · B6 beside “Prepared by” = Sam Taylor/);
  assert.match(text, /First rows: 4: A4 2\.1 \| B4 Strip out \| C4 Priya Shah/);
  const blank = M.workbookOverview(await M.readWorkbook(bigChecklist()));
  assert.match(blank, /Sheet “Kitchen”[\s\S]*?A reset clears nothing here\./, 'the master is blank already');
  // A tiny budget: the sheets that don't fit are a line each, never left out.
  const tight = M.workbookOverview(wb, { maxChars: 2_000 });
  assert.match(tight, /More sheets, in a line each: .*“Lists”/);
});

test('names: a file in plain words without the one job’s details; the project’s own copy and the master told apart', () => {
  assert.equal(M.plainName('Cafe_Opening_Checklist_WexleySt.xlsx', NAME), 'Cafe Opening Checklist');
  assert.equal(M.plainName('Cafe_Opening_Checklist_MASTER.xlsx', NAME), 'Cafe Opening Checklist');
  assert.equal(M.plainName('Opening checklist v3 2026-10-12.docx'), 'Opening checklist');
  assert.equal(M.plainName('New Cafe Opening.xlsx'), 'New Cafe Opening', 'words that are the thing’s own stay');
  assert.equal(M.templateName('Cafe_Opening_Checklist_WexleySt.xlsx', NAME, 'Launch'), 'Launch template – Cafe Opening Checklist.xlsx');
  assert.equal(M.templateName('Cafe_Opening_Checklist_WexleySt.xlsx', NAME), 'Cafe Opening Checklist – template.xlsx');
  assert.ok(M.isOwnCopy('Cafe_Opening_Checklist_WexleySt.xlsx', NAME) && !M.isOwnCopy('Cafe_Opening_Checklist_MASTER.xlsx', NAME) && !M.isOwnCopy('Cafe_Opening_Checklist_CallowayRd.xlsx', NAME));
  assert.ok(M.isMasterCopy('Cafe_Opening_Checklist_MASTER.xlsx') && !M.isMasterCopy('Cafe_Opening_Checklist_WexleySt.xlsx'));
});

test('the step list: the same file again counts on one line; a write starts afresh; the model’s words never merge', () => {
  let list = [];
  const read = (file) => ({ kind: 'read', words: `Looked at the cells of ${file} in ${NAME}`, about: `workbook:${file}` });
  for (let i = 0; i < 12; i++) list = M.addStep(list, read(i % 2 ? 'Cafe_Opening_Checklist_WexleySt.xlsx' : 'Cafe_Opening_Checklist_MASTER.xlsx'));
  assert.equal(list.length, 2, 'two workbooks read by turns: two lines');
  assert.deepEqual(list.map(M.stepWords), [`Looked at the cells of Cafe_Opening_Checklist_MASTER.xlsx in ${NAME}, 6 times`, `Looked at the cells of Cafe_Opening_Checklist_WexleySt.xlsx in ${NAME}, 6 times`]);
  list = M.addStep(list, { kind: 'say', words: 'Let me look again.' });
  list = M.addStep(list, read('Cafe_Opening_Checklist_MASTER.xlsx'));
  assert.equal(list.at(-1).times, 7, 'the model’s words in between are passed over');
  list = M.addStep(list, { kind: 'write', words: 'Made the template Launch template – Cafe Opening Checklist.xlsx' });
  list = M.addStep(list, read('Cafe_Opening_Checklist_MASTER.xlsx'));
  assert.equal(list.at(-1).times, undefined, 'after something was made, a look is a new line');
  // Identical lines without a key count too.
  let same = [];
  for (let i = 0; i < 3; i++) same = M.addStep(same, { kind: 'search', words: 'Searched the project files for “launch checklist”' });
  assert.deepEqual(same.map(M.stepWords), ['Searched the project files for “launch checklist”, 3 times']);
});

test('a tool’s words for the person: notes to the model never reach the step list', () => {
  assert.equal(M.forPerson("There is no checklist in the project’s folder. (Tell the person this plainly; don't ask them for the folder's path.)"), 'There is no checklist in the project’s folder.');
  assert.equal(M.forPerson('There is no Checklist/Nope.xlsx in X’s folder. List the folder (list_project_folder) or search (search_project_files) to find its name.'), 'There is no Checklist/Nope.xlsx in X’s folder.');
  assert.equal(M.forPerson('Cafe_Opening_Checklist_WexleySt.xlsx is the person’s own file, so it is never changed in place. Give save_as with a new name.'), 'Cafe_Opening_Checklist_WexleySt.xlsx is your own file, so it is never changed in place.');
  assert.equal(M.forPerson('Give the project a name and a summary.'), '', 'nothing for the person: no step');
  assert.equal(M.withoutModelNotes('Looked in checklist (Tell the person plainly)'), 'Looked in checklist');
});

/** The real failure, scripted: a model that looks and looks (new ranges, the two workbooks by turns, the same range now and
 *  then, the README and friends) and never writes. `last` answers the last turn (tools off). */
function lookingModel(last) {
  const seen = [];
  let k = 0;
  const opening = [
    ['notes_overview', {}],
    ['search_notes', { query: 'launch checklist' }],
    ['search_project_files', { query: 'launch checklist' }],
    ['search_project_files', { query: 'Cafe Opening Checklist' }],
    ['list_project_folder', { project: NAME, path: 'checklist' }],
    ['read_project_file', { project: NAME, path: 'Project files/checklist/README.md' }],
    ['read_project_file', { project: NAME, path: 'Project files/checklist/CHANGELOG.md' }],
    ['read_project_file', { project: NAME, path: 'Project files/checklist/structure_baseline.json' }],
  ];
  const stream = async (messages, onText, o) => {
    seen.push({ messages, tools: o?.tools !== false });
    if (o?.tools === false) return last(messages, onText);
    if (k < opening.length) {
      const [name, args] = opening[k++];
      return { text: '', stopReason: 'stop', toolCalls: [toolCall(`o${k}`, name, args)] };
    }
    // The cells, a window at a time, the two workbooks by turns; every third time a window it has read already.
    const i = k++ - opening.length;
    const file = i % 2 ? WEXLEY : MASTER;
    const row = i % 3 === 2 ? 4 : 4 + i * 6;
    return { text: '', stopReason: 'stop', toolCalls: [toolCall(`r${k}`, 'read_spreadsheet', { project: NAME, path: file, range: `Kitchen!A${row}:H${row + 5}` })] };
  };
  return { stream, seen };
}
