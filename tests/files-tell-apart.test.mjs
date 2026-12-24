// Windows and macOS read Jobs and jobs as one name: an import of one can bring in the other there. No two modules of a
// folder may differ only by their capitals, nor a module and a folder that is imported by its name.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const twins = [];
const look = (dir) => {
  const seen = new Map();
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const at = path.join(dir, e.name);
    const module = e.isDirectory() ? (['index.ts', 'index.tsx'].some((f) => fs.existsSync(path.join(at, f))) ? e.name : '') : /\.(tsx?|mjs)$/.test(e.name) && !e.name.endsWith('.d.ts') ? e.name.replace(/\.\w+$/, '') : '';
    if (module) {
      const key = module.toLowerCase();
      if (seen.has(key)) twins.push(`${dir}: ${seen.get(key)} and ${e.name}`);
      seen.set(key, e.name);
    }
    if (e.isDirectory()) look(at);
  }
};

test('no two modules in a folder differ only by their capitals', () => {
  look(path.join(import.meta.dirname, '..', 'src'));
  assert.deepEqual(twins, []);
});
