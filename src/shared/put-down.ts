// Put it down: work left for now. The desk as it lay, one line on what was next, and a print of what each note said, all
// in Ironleaf's own folder on this PC. Read back with care: a file can be half written or changed by hand. Pure.

import { isPrivatePath } from './private';

export interface KeptSheet {
  id: string;
  type: string;
  title: string;
  path?: string;
  mode?: string;
  section?: string;
  pinned?: boolean;
  kept?: boolean;
  from?: string;
  /** How far down it was, and where the caret stood. */
  top?: number;
  caret?: number;
}
export interface PutDown {
  id: string;
  name: string;
  /** What was next, in the person's words (or a line of their notes they let stand). */
  line: string;
  /** When, as an instant. */
  at: string;
  /** The sheet that was in front. */
  front: string;
  sheets: KeptSheet[];
}
/** What each note said then, by path. */
export type Prints = Record<string, string>;

export const MOST_DOWN = 200;
const MOST_SHEETS = 60;
/** A note past this is kept by its sheet alone: that it changed can't be told, and the page says so. */
export const MOST_PRINT = 400_000;

const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const words = (v: unknown, most: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, most) : '');
const size = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e9 ? Math.round(v) : undefined);
/** A sheet's path can hold a line break of its own ("project\nfile"), so only its length is held to. */
const place = (v: unknown) => (typeof v === 'string' && v && v.length < 2000 && !v.includes('\u0000') ? v : undefined);

export function cleanSheet(v: unknown): KeptSheet | null {
  const s = record(v);
  const [id, type, path] = [words(s.id, 60), words(s.type, 40), place(s.path)];
  if (!/^[\w-]+$/.test(id) || !/^[a-z-]+$/.test(type) || isPrivatePath(path)) return null;
  const [mode, section, from] = [words(s.mode, 20), words(s.section, 200), words(s.from, 60)];
  const [top, caret] = [size(s.top), size(s.caret)];
  return {
    id, type, title: words(s.title, 300) || 'A page',
    ...(path ? { path } : {}), ...(mode ? { mode } : {}), ...(section ? { section } : {}), ...(from ? { from } : {}),
    ...(s.pinned === true ? { pinned: true } : {}), ...(s.kept === true ? { kept: true } : {}),
    ...(top ? { top } : {}), ...(caret ? { caret } : {}),
  };
}

export function cleanPutDown(v: unknown): PutDown | null {
  const d = record(v);
  const id = words(d.id, 40);
  const at = words(d.at, 40);
  if (!/^[\w-]+$/.test(id) || !Number.isFinite(Date.parse(at))) return null;
  const seen = new Set<string>();
  const sheets = (Array.isArray(d.sheets) ? d.sheets : []).slice(0, MOST_SHEETS).map(cleanSheet).filter((s): s is KeptSheet => !!s && !seen.has(s.id) && !!seen.add(s.id));
  return { id, name: words(d.name, 120) || 'What you were doing', line: words(d.line, 400), at, front: words(d.front, 60), sheets };
}

/** Newest first. */
export function cleanAllDown(v: unknown): PutDown[] {
  const seen = new Set<string>();
  return (Array.isArray(v) ? v : [])
    .map(cleanPutDown)
    .filter((d): d is PutDown => !!d && !seen.has(d.id) && !!seen.add(d.id))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, MOST_DOWN);
}

export function cleanPrints(v: unknown): Prints {
  const out: Prints = Object.create(null) as Prints;
  for (const [path, text] of Object.entries(record(v)).slice(0, MOST_SHEETS)) if (typeof text === 'string' && text.length <= MOST_PRINT && !isPrivatePath(path)) out[path] = text;
  return out;
}

/** Every path that was `from`, or lay in it, at its new place. */
export const followed = (path: string, from: string, to: string): string => (path === from ? to : path.startsWith(`${from}/`) ? to + path.slice(from.length) : path.startsWith(`${from}\n`) ? to + path.slice(from.length) : path);
export const followedDown = (d: PutDown, from: string, to: string): PutDown => ({ ...d, sheets: d.sheets.map((s) => (s.path ? { ...s, path: followed(s.path, from, to) } : s)) });
