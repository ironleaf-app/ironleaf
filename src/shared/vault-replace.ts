// Find and replace across the notes (3.1, 9 Dec 2026; features list item 14). The search (plain words or a pattern,
// match case, whole words, one folder), every change shown line by line with its own tick, applied together, and one
// Undo that puts every changed note back. Matches stay within a line, so the preview shows exactly what changes.
// Pure: the main process (src/main/app.ts, replace:*) reads and writes the notes; the panel is
// components/FindReplacePanel.tsx; tests in tests/vault-replace.test.mjs.

export interface ReplaceQuery {
  find: string;
  replace: string;
  /** The find words are a pattern (JavaScript regular expression); $1 and $& work in the replacement. */
  regex: boolean;
  matchCase: boolean;
  wholeWord: boolean;
  /** Only notes in this folder (and below); '' is every note. */
  folder: string;
}

export interface ReplaceMatch {
  /** Its number in the note (stable for the same words and query). */
  id: number;
  /** The line it is on (0-based). */
  line: number;
  /** The line as it is, and as it would be with just this change. */
  before: string;
  after: string;
  /** Where on the line the match starts and what it found (for the preview's highlight). */
  col: number;
  found: string;
  replacement: string;
}

export interface ReplaceFile {
  path: string;
  title: string;
  matches: ReplaceMatch[];
  /** The note's version as previewed (textVersion; set by the main process), sent back with the picks so the apply
   *  leaves alone a note changed since. */
  version?: string;
}

export interface ReplacePreview {
  files: ReplaceFile[];
  /** Every match found (more than shown when the caps were reached). */
  total: number;
  /** Notes left out: private notes, and notes past the cap. */
  skipped: number;
  /** Plain words when the find words cannot be searched (a pattern that does not read). */
  error?: string;
}

export const MAX_REPLACE_FILES = 400;
export const MAX_REPLACE_MATCHES = 5000;

/** A query tidied from whatever the window sent. */
export function cleanReplaceQuery(raw: unknown): ReplaceQuery {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
  const folder = str(r.folder, 300).trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  return { find: str(r.find, 500), replace: str(r.replace, 2000), regex: r.regex === true, matchCase: r.matchCase === true, wholeWord: r.wholeWord === true, folder: folder.split('/').includes('..') ? '' : folder };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const repeatAt = (source: string, i: number) => source[i] === '*' || source[i] === '+' || (source[i] === '{' && /^\{(?:\d*,\d*|\d*[2-9]\d*|\d{2,})\}/.test(source.slice(i, i + 24)));
/** Whether a pattern repeats something that itself repeats ("(a+)+", "(.*a){20}"): the shape that can take a
 *  pattern minutes on one line, which would hold up the whole app. */
export function repeatsARepeat(source: string): boolean {
  const open: boolean[] = [];
  let inner = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === '[') {
      for (i++; i < source.length && source[i] !== ']'; i++) if (source[i] === '\\') i++;
      continue;
    }
    if (ch === '(') {
      open.push(inner);
      inner = false;
      continue;
    }
    const many = repeatAt(source, i);
    if (ch === ')') {
      const was: boolean = inner;
      inner = open.pop() ?? false;
      const after = repeatAt(source, i + 1);
      if (was && after) return true;
      inner = inner || was || after;
      continue;
    }
    if (many) inner = true;
  }
  return false;
}

/** How long a preview may search before it stops and says so (ms). */
export const REPLACE_BUDGET_MS = 1500;
export const TOO_SLOW = 'That pattern takes too long to search. Write it more simply.';

/** The find words as a pattern, or plain words saying why not. */
export function compileFind(q: ReplaceQuery): RegExp | string {
  if (!q.find) return 'Type what to find.';
  // 3.1 review (9 Dec 2026): a repeat inside a repeat can run for minutes on one line and freeze the app.
  if (q.regex && repeatsARepeat(q.find)) return 'That pattern repeats a repeat, which can take minutes to search. Write it more simply.';
  let source = q.regex ? q.find : escapeRe(q.find);
  if (q.wholeWord) source = `(?<![\\p{L}\\p{N}_])(?:${source})(?![\\p{L}\\p{N}_])`;
  try {
    return new RegExp(source, `g${q.matchCase ? '' : 'i'}u`);
  } catch {
    return 'That pattern doesn’t read. Check its brackets, or turn off Pattern.';
  }
}

/** A replacement's $1, $&, $<name> and $$ filled from one match (as String.replace does), for patterns only. */
function expand(replace: string, regex: boolean, args: unknown[]): string {
  if (!regex) return replace;
  const found = String(args[0]);
  const last = args[args.length - 1];
  const named = last && typeof last === 'object' ? (last as Record<string, string | undefined>) : null;
  const groups = args.slice(1, named ? -3 : -2) as (string | undefined)[];
  return replace.replace(/\$(\$|&|\d{1,2}|<([^>]+)>)/g, (whole, what: string, name: string | undefined) => {
    if (what === '$') return '$';
    if (what === '&') return found;
    if (name !== undefined) return named?.[name] ?? '';
    const n = Number(what);
    if (n >= 1 && n <= groups.length) return groups[n - 1] ?? '';
    // As String.replace: "$10" with fewer than ten groups is group 1 then a "0".
    const one = Number(what[0]);
    if (what.length === 2 && one >= 1 && one <= groups.length) return (groups[one - 1] ?? '') + what[1];
    return whole;
  });
}

/** Runs the query over one note's lines: every match (as a preview), and the note with the chosen ones changed. */
function walk(text: string, re: RegExp, q: ReplaceQuery, chosen: ReadonlySet<number> | null): { matches: ReplaceMatch[]; text: string } {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const matches: ReplaceMatch[] = [];
  let id = 0;
  const out = lines.map((line, n) => {
    const local = new RegExp(re.source, re.flags);
    return line.replace(local, (...args: unknown[]) => {
      const found = String(args[0]);
      if (!found) return found;
      const at = args.find((a, i) => i > 0 && typeof a === 'number') as number;
      const replacement = expand(q.replace, q.regex, args);
      const mine = id++;
      if (!chosen) matches.push({ id: mine, line: n, before: line, after: line.slice(0, at) + replacement + line.slice(at + found.length), col: at, found, replacement });
      return chosen?.has(mine) ? replacement : found;
    });
  });
  return { matches, text: out.join(eol) };
}

/** Every match in a note. */
export function findInNote(text: string, q: ReplaceQuery): ReplaceMatch[] {
  const re = compileFind(q);
  return typeof re === 'string' ? [] : walk(text, re, q, null).matches;
}

/** The note with the chosen matches changed (by their ids from findInNote over the same words); the rest left. */
export function replaceInNote(text: string, q: ReplaceQuery, chosen: Iterable<number> | 'all'): string {
  const re = compileFind(q);
  if (typeof re === 'string') return text;
  const ids = chosen === 'all' ? new Set(walk(text, re, q, null).matches.map((m) => m.id)) : new Set(chosen);
  return walk(text, re, q, ids).text;
}

/** Whether a note is in the folder asked for ('' is every note). */
export function inReplaceFolder(path: string, folder: string): boolean {
  if (!folder) return true;
  return path.toLowerCase().startsWith(`${folder.toLowerCase()}/`);
}

/** The preview across notes: each note with its matches, most first by path order, within the caps. `skip` leaves a
 *  note out (private notes, templates the caller keeps out). */
export function previewReplace(notes: readonly { path: string; title: string; text: string }[], q: ReplaceQuery, skip: (path: string) => boolean = () => false, budgetMs = REPLACE_BUDGET_MS): ReplacePreview {
  const re = compileFind(q);
  if (typeof re === 'string') return { files: [], total: 0, skipped: 0, error: re };
  const until = Date.now() + budgetMs;
  const files: ReplaceFile[] = [];
  let total = 0;
  let skipped = 0;
  let shown = 0;
  for (const n of [...notes].sort((a, b) => a.path.localeCompare(b.path))) {
    if (!inReplaceFolder(n.path, q.folder)) continue;
    // A slow pattern stops here and says so, rather than holding up the app across the whole vault.
    if (Date.now() > until) return { files: [], total: 0, skipped: 0, error: TOO_SLOW };
    if (skip(n.path)) {
      if (re.test(n.text)) skipped++;
      re.lastIndex = 0;
      continue;
    }
    const matches = walk(n.text, re, q, null).matches;
    if (!matches.length) continue;
    total += matches.length;
    if (files.length >= MAX_REPLACE_FILES || shown >= MAX_REPLACE_MATCHES) {
      skipped++;
      continue;
    }
    shown += matches.length;
    files.push({ path: n.path, title: n.title, matches });
  }
  return { files, total, skipped };
}

/** What an apply or an Undo says, in plain words. */
export function replaceWords(changes: number, notes: number, missed: number): string {
  const said = changes === 0 ? 'Nothing was changed.' : `Changed ${changes} ${changes === 1 ? 'place' : 'places'} in ${notes} ${notes === 1 ? 'note' : 'notes'}.`;
  return missed ? `${said} ${missed} ${missed === 1 ? 'note' : 'notes'} changed meanwhile, so ${missed === 1 ? 'it was' : 'they were'} left alone.` : said;
}
