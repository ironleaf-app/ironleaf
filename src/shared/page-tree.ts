// Pages under other pages: a note's `parent:` names the one it sits under, by its title, a link or a path. Which notes
// are above one, and which sit straight under it. Names that go round in a circle stop where they started.

import { isPrivatePath } from './private';

export interface PageNote {
  path: string;
  title: string;
  props?: Record<string, unknown>;
}

const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));
const stemOf = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '');
const key = (s: string) => s.trim().toLowerCase();

/** A line that only says which page a note sits under: that is its place, not a mention. */
export const saysParent = (l: { context: string; prop?: string }): boolean => (l.prop ? /^parent$/i.test(l.prop) : /^\s*parent\s*:/i.test(l.context));

/** The note a `parent:` names, as written: "Roadmap", "[[Work/Roadmap|Roadmap]]", "Work/Roadmap.md", or the first of a list. */
export function parentNamed(raw: unknown): string | null {
  const one = Array.isArray(raw) ? raw.find((x) => typeof x === 'string' && x.trim()) : raw;
  if (typeof one !== 'string') return null;
  const link = /^\s*\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]\s*$/.exec(one);
  return (link ? link[1] : one).replace(/\\/g, '/').replace(/^[\s/]+|[\s/]+$/g, '').replace(/\.md$/i, '') || null;
}

/** Finds the note a page sits under: its path, then a name beside it, then a name anywhere. */
function finder(notes: readonly PageNote[]): (note: PageNote) => PageNote | null {
  const at = new Map<string, PageNote>();
  const named = new Map<string, PageNote>();
  const put = (k: string, n: PageNote) => void (named.has(k) || named.set(k, n));
  for (const n of notes) {
    if (isPrivatePath(n.path)) continue;
    at.set(key(n.path.replace(/\.md$/i, '')), n);
    for (const name of new Set([key(stemOf(n.path)), key(n.title)])) (put(`${key(folderOf(n.path))}\n${name}`, n), put(name, n));
  }
  return (note) => {
    const ref = parentNamed(note.props?.parent);
    if (!ref) return null;
    const folder = key(folderOf(note.path));
    const found = [at.get(key(ref)), at.get(`${folder}/${key(ref)}`), named.get(`${folder}\n${key(stemOf(ref))}`), named.get(key(stemOf(ref)))];
    return found.find((n) => n && n.path !== note.path) ?? null;
  };
}

/** The pages a note sits under, the topmost first. */
export function pagesAbove(path: string, notes: readonly PageNote[]): PageNote[] {
  let at = notes.find((n) => n.path === path) ?? null;
  if (!at || !parentNamed(at.props?.parent)) return [];
  const find = finder(notes);
  const seen = new Set([path]);
  const above: PageNote[] = [];
  while ((at = find(at)) && !seen.has(at.path)) {
    seen.add(at.path);
    above.unshift(at);
  }
  return above;
}

/** The pages straight under a note, in the order they were given, then by name. */
export function pagesUnder(path: string, notes: readonly PageNote[]): PageNote[] {
  const could = notes.filter((n) => n.path !== path && !isPrivatePath(n.path) && parentNamed(n.props?.parent));
  if (!could.length) return [];
  const find = finder(notes);
  const place = (n: PageNote) => (Number.isFinite(Number(n.props?.binder_order ?? NaN)) ? Number(n.props?.binder_order) : Infinity);
  return could.filter((n) => find(n)?.path === path).sort((a, b) => place(a) - place(b) || a.title.localeCompare(b.title, 'en-AU', { numeric: true }));
}
