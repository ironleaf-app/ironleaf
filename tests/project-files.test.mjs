// node --test tests/project-files.test.mjs — what a file is by its ending and how it is shown
// (src/renderer/src/views/project/fileModel.ts): its kind in words, file addresses on Windows and elsewhere, CSV as cells.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-project-files-'));
let F;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  await build({ input: path.join(root, 'src/renderer/src/views/project/fileModel.ts'), platform: 'node', output: { file: path.join(work, 'f.mjs'), format: 'esm' }, logLevel: 'silent' });
  F = await import(pathToFileURL(path.join(work, 'f.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('how each file is shown, and its address on this PC', () => {
  assert.equal(F.viewerFor('JPG'), 'image');
  assert.equal(F.viewerFor('pdf'), 'pdf');
  assert.equal(F.viewerFor('md'), 'markdown');
  assert.equal(F.viewerFor('csv'), 'csv');
  assert.equal(F.viewerFor('xlsx'), 'office');
  assert.equal(F.viewerFor('zip'), 'none');
  assert.equal(F.relKey('Costs\\Soup costs.xlsx'), 'costs/soup costs.xlsx', 'Windows paths are the same file');
  assert.equal(F.folderFileUrl('C:\\Bakery\\Winter menu', 'Photos/Pumpkin soup #1.jpg'), 'file:///C:/Bakery/Winter%20menu/Photos/Pumpkin%20soup%20%231.jpg');
  assert.equal(F.folderFileUrl('/home/sam/Bakery/', 'RECORD.md'), 'file:///home/sam/Bakery/RECORD.md');
  assert.equal(F.folderFileUrl('\\\\server\\share\\Bakery', 'a b.pdf'), 'file://server/share/Bakery/a%20b.pdf');
});

test('what a kind of file is called', () => {
  for (const [ext, words] of [['docx', 'Word document'], ['XLSX', 'Excel workbook'], ['pptx', 'PowerPoint slides'], ['ods', 'Spreadsheet'], ['eml', 'Email'], ['md', 'Markdown note'], ['png', 'Picture'], ['mp4', 'Video'], ['mp3', 'Recording'], ['dwg', 'DWG file'], ['', 'File']]) assert.equal(F.kindWords(ext), words, ext);
});

test('a CSV preview reads quoted cells and stops at its row limit', () => {
  const rows = F.csvRows('Item,Price,Note\nPumpkin soup,9.50,"Warm, with bread"\n"Rye ""dark"" loaf",7,\n', 10);
  assert.deepEqual(rows, [['Item', 'Price', 'Note'], ['Pumpkin soup', '9.50', 'Warm, with bread'], ['Rye "dark" loaf', '7', '']]);
  assert.equal(F.csvRows('a\nb\nc\nd\n', 2).length, 2);
  assert.deepEqual(F.csvRows('a\tb\n1\t2'), [['a', 'b'], ['1', '2']], 'tab-separated too');
});
