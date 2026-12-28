// The thinking behind working numbers, built from the source for its tests.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export async function shared(...names) {
  const work = mkdtempSync(path.join(tmpdir(), 'nv-sums-'));
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, names.map((n) => `export * from ${JSON.stringify(path.join(root, 'src/shared', `${n}.ts`))};`).join('\n'));
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'out.mjs'), format: 'esm' }, logLevel: 'silent' });
  const all = await import(pathToFileURL(path.join(work, 'out.mjs')).href);
  rmSync(work, { recursive: true, force: true });
  return all;
}
