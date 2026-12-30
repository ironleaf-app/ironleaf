// The folders as the contents list them: a pure reading of the vault's files.

import { isMachineryPath, type MachineryCtx } from '../../../shared/fewer-folders';
import { runName, runsOf } from '../../../shared/note-runs';

export interface Leaf {
  path: string;
  name: string;
  /** '' for a note, else its extension ('canvas', 'pdf'…). */
  ext: string;
  mtime: number;
}
export interface Branch {
  path: string;
  name: string;
  folders: Branch[];
  files: Leaf[];
  /** Notes in it, however deep. */
  notes: number;
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
const parentOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');

export function readTree(files: readonly { rel: string; kind: string; mtime: number }[], folders: readonly string[], o: { all: boolean; hide?: MachineryCtx; books?: readonly string[] }): Branch {
  const root: Branch = { path: '', name: '', folders: [], files: [], notes: 0 };
  const at = new Map<string, Branch>([['', root]]);
  const ensure = (path: string): Branch => {
    const found = at.get(path);
    if (found) return found;
    const made: Branch = { path, name: path.split('/').pop()!, folders: [], files: [], notes: 0 };
    at.set(path, made);
    ensure(parentOf(path)).folders.push(made);
    return made;
  };
  // A folder says how many notes it opens on: what is kept out of the list, a pack's own folder, is still in it.
  const within = new Map<string, number>();
  for (const f of files) if (f.kind === 'note') for (let up = parentOf(f.rel); up; up = parentOf(up)) within.set(up, (within.get(up) ?? 0) + 1);
  // A notebook is opened from Notebooks, and stands in one place only.
  const inBook = (p: string): boolean => !!o.books?.some((b) => p === b || p.startsWith(`${b}/`));
  for (const f of folders) if (!inBook(f) && (!o.hide || !isMachineryPath(f, o.hide))) ensure(f);
  for (const f of files) {
    if (!o.all && f.kind !== 'note' && f.kind !== 'canvas' && f.kind !== 'view') continue;
    if (inBook(f.rel) || (o.hide && isMachineryPath(f.rel, o.hide))) continue;
    const file = f.rel.split('/').pop()!;
    const dot = file.lastIndexOf('.');
    const name = f.kind === 'view' ? file.replace(/\.(?:view\.json|base)$/i, '') : dot > 0 ? file.slice(0, dot) : file;
    ensure(parentOf(f.rel)).files.push({ path: f.rel, name, ext: f.kind === 'note' ? '' : f.kind === 'view' ? 'view' : file.slice(dot + 1).toLowerCase(), mtime: f.mtime });
  }
  const settle = (b: Branch): number => {
    // A folder holding only a note of its own name reads as that note.
    for (let i = b.folders.length - 1; i >= 0; i--) {
      settle(b.folders[i]);
      const f = b.folders[i];
      if (!f.folders.length && f.files.length === 1 && !f.files[0].ext && f.files[0].name.toLowerCase() === f.name.toLowerCase()) {
        b.folders.splice(i, 1);
        b.files.push(f.files[0]);
      } else if (!f.folders.length && !f.files.length && o.books?.some((k) => k.startsWith(`${f.path}/`))) b.folders.splice(i, 1);
    }
    b.folders.sort(byName);
    b.files.sort(byName);
    return (b.notes = within.get(b.path) ?? b.files.filter((f) => !f.ext).length + b.folders.reduce((n, f) => n + f.notes, 0));
  };
  settle(root);
  return root;
}

/** One row of the tree as drawn, with how deep it sits. */
/** A report left every morning is one row, which opens into all of them like a folder but is none. */
export interface RunLeaf {
  /** Never a path of the vault's: only what this row is known by. */
  path: string;
  name: string;
  files: Leaf[];
}
export type TreeRow = { kind: 'folder'; at: Branch; deep: number; open: boolean } | { kind: 'run'; at: RunLeaf; deep: number; open: boolean } | { kind: 'file'; at: Leaf; deep: number } | { kind: 'more'; folder: string; left: number; deep: number };

/** Folders longer than this show their first notes, and the rest on a sheet of their own. */
export const MANY = 60;

export function treeRows(root: Branch, open: ReadonlySet<string>, top = true): TreeRow[] {
  const out: TreeRow[] = [];
  const walk = (b: Branch, deep: number) => {
    for (const f of b.folders) {
      const isOpen = open.has(f.path);
      out.push({ kind: 'folder', at: f, deep, open: isOpen });
      if (isOpen) walk(f, deep + 1);
    }
    const runs = runsOf(b.files.map((f) => f.path));
    const first = new Map<string, RunLeaf>();
    for (const f of b.files) {
      const run = runs.get(f.path);
      if (run) (first.get(run) ?? first.set(run, { path: `run:${run}`, name: runName(f.path)!, files: [] }).get(run)!).files.push(f);
    }
    for (const r of [...first.values()].sort(byName)) {
      const isOpen = open.has(r.path);
      out.push({ kind: 'run', at: r, deep, open: isOpen });
      if (isOpen) for (const f of r.files.toReversed().slice(0, MANY)) out.push({ kind: 'file', at: f, deep: deep + 1 });
      if (isOpen && r.files.length > MANY) out.push({ kind: 'more', folder: b.path, left: r.files.length - MANY, deep: deep + 1 });
    }
    const files = runs.size ? b.files.filter((f) => !runs.has(f.path)) : b.files;
    for (const f of files.slice(0, MANY)) out.push({ kind: 'file', at: f, deep });
    if (files.length > MANY) out.push({ kind: 'more', folder: b.path, left: files.length - MANY, deep });
  };
  if (top) walk(root, 0);
  return out;
}
