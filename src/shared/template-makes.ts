// What a starting point comes to: the notes made from each template so far, and what a whole set holds before it is
// made, with the page it opens on worked out from the set's own examples. Pure: tests/template-makes.test.mjs.

import { planBizSetup, type BizSetup } from './biz-setups';
import { readProps } from './frontmatter';
import { linkWords } from './markdown';
import { sayOf, type PropBook } from './prop-book';
import { starterFiles, starterOpenPath, type StarterFile, type StarterTemplate } from './starter-templates';
import { readView, runView, viewName, type ViewDef, type ViewNote, type ViewRow } from './views';

export interface Made {
  path: string;
  mtime: number;
  /** When its file was made on this computer. */
  born?: number;
  props?: Record<string, unknown>;
}
const isNote = (path: string): boolean => /\.md$/i.test(path);
const bare = (path: string): string => path.replace(/\.md$/i, '');
const last = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** The notes made from each of these templates, the last changed first. A note names its template by where it is kept,
 *  or by its name alone. */
export function madeFromEach<N extends Made>(notes: readonly N[], templates: readonly string[]): Map<string, N[]> {
  const known = new Map<string, string[]>();
  for (const t of templates) {
    const path = bare(t).toLowerCase();
    for (const name of new Set([path, last(path)])) known.set(name, [...(known.get(name) ?? []), t]);
  }
  const out = new Map(templates.map((t) => [t, [] as N[]]));
  for (const n of notes) {
    const from = String(n.props?.made_from ?? '').replace(/^\[\[|\]\]$/g, '').split('|')[0].trim().toLowerCase();
    for (const t of known.get(from) ?? []) out.get(t)!.push(n);
  }
  for (const made of out.values()) made.sort((a, b) => b.mtime - a.mtime);
  return out;
}

/** When a template was last used: what this computer remembers, or the day of the newest note made from it. A file
 *  copied here says the day it was copied, so a last change earlier than that is nearer the truth. */
export const lastUsed = (made: readonly Made[], kept = 0): number => Math.max(kept, ...made.map((n) => Math.min(n.born ?? n.mtime, n.mtime)));

/** What a page says of itself at its top, as a person reads it: a link by its name, a list with commas. */
export const factLines = (lines: readonly string[]): [string, string][] =>
  lines.flatMap((l): [string, string][] => {
    const m = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(l);
    const said = m && linkWords(m[2]).replace(/^\[(.*)\]$/, '$1').replaceAll('"', '').trim();
    return said ? [[m[1], said]] : [];
  });

/** The page something opens on: a note's words, or a view with its rows. */
export type FirstPage = { name: string; text: string } | { name: string; def: ViewDef; rows: ViewRow[] };

export interface SetHolds {
  notes: number;
  views: string[];
  /** Its notes under the folder they go in, those in the set's own folder first and under no name. */
  folders: { name: string; notes: string[] }[];
  first: FirstPage;
  /** The colours its choices come in. */
  book: PropBook;
}

export function setHolds(set: StarterTemplate, today: string): SetHolds {
  const book = (set.props ?? []).reduce<PropBook>((b, p) => sayOf(b, p.key, p), {});
  return { ...holdsOf(set.folder, starterFiles(set.id, set.folder, today), starterOpenPath(set.id, set.folder)), book };
}
/** What a business setup makes, with its examples in, so its picture has something on it. */
export function bizHolds(set: BizSetup, today: string): SetHolds {
  const plan = planBizSetup(set.id, set.folder, today, [], true);
  return { ...holdsOf(set.folder, plan.files, plan.open), book: {} };
}
function holdsOf(at: string, files: StarterFile[], open: string): Omit<SetHolds, 'book'> {
  const notes = files.filter((f) => isNote(f.path));
  const folders = new Map<string, string[]>([['', []]]);
  for (const { path } of notes) {
    const inside = bare(path.slice(at.length + 1)).split('/');
    const folder = inside.length > 1 ? inside[0] : '';
    folders.set(folder, [...(folders.get(folder) ?? []), inside[inside.length - 1]]);
  }
  const text = files.find((f) => f.path === open)!.text;
  const rows = (def: ViewDef) => runView(def, notes.map((f): ViewNote => ({ path: f.path, title: last(bare(f.path)), mtime: 0, tags: [], props: readProps(f.text) })));
  const def = isNote(open) ? null : readView(text).def;
  return {
    notes: notes.length,
    views: files.filter((f) => !isNote(f.path)).map((f) => viewName(f.path)),
    folders: Array.from(folders, ([name, of]) => ({ name, notes: of })).filter((f) => f.notes.length),
    first: def ? { name: viewName(open), def, rows: rows(def) } : { name: last(bare(open)), text },
  };
}
