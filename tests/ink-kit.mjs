// The pen's thinking, built for the tests, and strokes made up the way a hand makes them: never straight, never closed.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The files of src/ asked for, as one module each. */
export async function built(...files) {
  const work = mkdtempSync(path.join(tmpdir(), 'nv-ink-'));
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const out = [];
  for (const [i, file] of files.entries()) {
    const to = path.join(work, `${i}.mjs`);
    await build({ input: path.join(root, file), platform: 'node', output: { file: to, format: 'esm' }, logLevel: 'silent' });
    out.push(await import(pathToFileURL(to).href));
  }
  rmSync(work, { recursive: true, force: true });
  return out;
}

/** The same "random" every run. */
export function chance(seed) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff), s / 0x7fffffff);
}

/** Through these points as a hand goes: a point every few pixels, each a little off, and a slow drift. */
export function wobbly(points, seed = 1, wobble = 1.2) {
  const r = chance(seed);
  const out = [];
  let [dx, dy] = [0, 0];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const steps = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
    for (let n = i === 1 ? 0 : 1; n <= steps; n++) {
      dx = dx * 0.85 + (r() - 0.5) * wobble;
      dy = dy * 0.85 + (r() - 0.5) * wobble;
      out.push([a[0] + ((b[0] - a[0]) * n) / steps + dx, a[1] + ((b[1] - a[1]) * n) / steps + dy]);
    }
  }
  return out;
}

/** Most of the way round, or a bit past where it began. */
export function ring(x, y, rx, ry, seed = 1, turns = 1.03, wobble = 1.2) {
  const around = Array.from({ length: 49 }, (_, i) => {
    const t = -1.9 + (i / 48) * Math.PI * 2 * turns;
    return [x + Math.cos(t) * rx, y + Math.sin(t) * ry];
  });
  return wobbly(around, seed, wobble);
}
