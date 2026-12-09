// node tools/build-replace-worker.mjs [--to <folder>] — find and replace's worker as one file its thread runs:
// src/main/replace-worker.ts (the matching, bundled) with only Node's own modules beside it. Into out/main/ beside
// the built app normally; --to lays it elsewhere. Run by `npm run build` after electron-vite. Without it the matching
// runs on the main thread, which the app allows, but then a slow pattern can't be stopped (3.1 review, 9 Dec 2026).
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const toAt = process.argv.indexOf('--to');
const to = toAt > 0 ? path.resolve(process.argv[toAt + 1] || '') : null;
const out = to ? path.join(to, 'replace-worker.cjs') : path.join(root, 'out', 'main', 'replace-worker.cjs');
mkdirSync(path.dirname(out), { recursive: true });

const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
await build({
  input: path.join(root, 'src', 'main', 'replace-worker.ts'),
  platform: 'node',
  external: [/^node:/],
  // Minified with no comments, like the app's own bundle (electron.vite.config.ts).
  output: { file: out, format: 'cjs', exports: 'named', minify: true, comments: false },
  logLevel: 'warn',
});

const bundle = readFileSync(out, 'utf8');
const { builtinModules } = await import('node:module');
const stray = [...bundle.matchAll(/require\(["']([^"']+)["']\)/g)].map((m) => m[1]).filter((m) => !m.startsWith('node:') && !builtinModules.includes(m));
if (stray.length) throw new Error('build-replace-worker: the bundle needs ' + [...new Set(stray)].join(', '));
if (!existsSync(out)) throw new Error('build-replace-worker: no worker was written.');
console.log(`build-replace-worker: ${path.relative(root, out)}`);
