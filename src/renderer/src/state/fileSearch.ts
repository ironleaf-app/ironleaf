// Searching inside project files, as the window uses it (src/main/file-index.ts): hits for words typed, the files
// index's progress, and the file opened from a hit, on its own sheet (desk/sheets/FolderFile.tsx).

import { useEffect, useState, useSyncExternalStore } from 'react';
import { parseProjectFileHref, type FileHit, type FileIndexStatus } from '../../../shared/file-index';
import { parseQuery, type QueryNode } from '../../../shared/query';
import * as A from './actions';
import { showError } from './store';

// ── The index's progress ──────────────────────────────────────────────────────────────────────────────────────────

let status: FileIndexStatus | null = null;
let asked = false;
const statusListeners = new Set<() => void>();
let unsubscribe: (() => void) | null = null;
const setStatus = (s: FileIndexStatus) => {
  status = s;
  statusListeners.forEach((fn) => fn());
};

function watchStatus(fn: () => void): () => void {
  statusListeners.add(fn);
  if (!unsubscribe) unsubscribe = window.nv.on.fileIndexStatus(setStatus);
  if (!asked) {
    asked = true;
    void window.nv.fileIndex.status().then(setStatus, () => (asked = false));
  }
  return () => statusListeners.delete(fn);
}

/** The files index now: on or off, reading or not, how much it holds. */
export function useFileIndexStatus(): FileIndexStatus | null {
  return useSyncExternalStore(watchStatus, () => status);
}

/** "Reading project files, 34 of 79: Studio Upgrade" while it reads; '' when it doesn't. */
export function progressWords(s: FileIndexStatus | null): string {
  if (!s?.on || !s.busy || !s.todo) return '';
  return `Reading project files, ${Math.min(s.done, s.todo)} of ${s.todo}${s.current ? `: ${s.current}` : ''}`;
}

// ── Hits for words typed ──────────────────────────────────────────────────────────────────────────────────────────

/**
 * Project files matching the words typed (at least `min` characters), asked a moment after typing stops, and again
 * when the index finishes reading (more may match). `project` keeps to one project.
 */
export function useFileHits(query: string, { project, enabled = true, min = 2, limit = 60 }: { project?: string; enabled?: boolean; min?: number; limit?: number } = {}): { hits: FileHit[]; busy: boolean } {
  const s = useFileIndexStatus();
  const [hits, setHits] = useState<FileHit[]>([]);
  const [busy, setBusy] = useState(false);
  const q = query.trim();
  const ready = enabled && q.length >= min && s?.on !== false;
  // Asked again when reading finishes, and every so often while it reads (files keep coming in).
  const round = s ? `${s.busy}:${s.busy ? Math.floor(s.done / 25) : s.files}:${s.withText}` : '';
  useEffect(() => {
    if (!ready) {
      setHits([]);
      setBusy(false);
      return;
    }
    let live = true;
    setBusy(true);
    const timer = setTimeout(() => {
      window.nv.fileIndex
        .search(q, { ...(project ? { project } : {}), limit })
        .then((r) => live && setHits(r), () => live && setHits([]))
        .finally(() => live && setBusy(false));
    }, 170);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q, ready, project, limit, round]);
  return { hits: ready ? hits : [], busy: ready && busy };
}

// ── The file opened from a hit ────────────────────────────────────────────────────────────────────────────────────

/** The words a file was found by, and the page of it they are on. */
export interface FoundBy {
  words: string;
  page?: string;
}
const foundBy = new Map<string, FoundBy>();
/** Taken once, by the sheet that opens for the hit. */
export function takeFoundBy(project: string, rel: string): FoundBy {
  const key = `${project}\n${rel}`;
  const by = foundBy.get(key) ?? { words: '' };
  foundBy.delete(key);
  return by;
}

/** Opens a project file found by a search: the file itself, at the words looked for where it can show them. */
export function showFileHit(hit: Pick<FileHit, 'project' | 'rel' | 'snippets'>, words = '', where: 'current' | 'beside' = 'current'): void {
  if (words.trim()) {
    if (foundBy.size > 20) foundBy.delete(foundBy.keys().next().value!);
    foundBy.set(`${hit.project}\n${hit.rel}`, { words, page: /^page (\d+)$/.exec(hit.snippets[0]?.where ?? '')?.[1] });
  }
  A.openFolderFile(hit.project, hit.rel, where);
}

export const openHitInProgram = (hit: Pick<FileHit, 'project' | 'rel'>) => void window.nv.projects.openFile(hit.project, hit.rel).catch(showError);
export const showHitInFolder = (hit: Pick<FileHit, 'project' | 'rel'>) => void window.nv.projects.showFile(hit.project, hit.rel).catch(showError);

/** The plain words of a search, for marking them in a file's words: the same parse the search itself runs
 *  (9.2 uplift F81), so the marks match what was typed. Excluded words, patterns and filename-only scopes mark
 *  nothing; a "from:x" the parser reads as words marks as words. */
export function searchWords(query: string): string[] {
  const root = parseQuery(query);
  if (!root) return [];
  const out: string[] = [];
  const walk = (n: QueryNode, negated: boolean): void => {
    if (n.type === 'term') {
      if (!negated && n.text.trim()) out.push(n.text.trim());
    } else if (n.type === 'not') walk(n.item, true);
    else if (n.type === 'and' || n.type === 'or') n.items.forEach((i) => walk(i, negated));
    else if (n.type === 'op') {
      if (n.op === 'content') walk(n.item, negated);
    } else if (n.type === 'prop') {
      if (n.item) walk(n.item, true);
    }
  };
  walk(root, false);
  return [...new Set(out)];
};

const LITTLE = /^(?:a|an|and|are|as|at|be|by|do|for|from|i|in|is|it|my|no|of|on|or|so|the|to|up|was|we|with)$/i;
const LETTER = /[\p{L}\p{N}]/u;

/** Where `words` fall in a line, [start, end), joined where they overlap. A word of one or two letters is marked only
 *  where it stands alone, and "as" and "the" not at all when something bigger was looked for. */
export function markRanges(line: string, words: string[]): [number, number][] {
  const lower = line.toLowerCase();
  const out: [number, number][] = [];
  const big = words.filter((w) => !LITTLE.test(w));
  for (const w of big.length ? big : words) {
    const needle = w.toLowerCase();
    if (!needle) continue;
    const alone = needle.length < 3;
    for (let at = lower.indexOf(needle); at >= 0 && out.length < 40; at = lower.indexOf(needle, at + needle.length)) {
      if (alone && (LETTER.test(lower[at - 1] ?? '') || LETTER.test(lower[at + needle.length] ?? ''))) continue;
      out.push([at, at + needle.length]);
    }
  }
  out.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const r of out) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  return merged;
}

/** A link to a project's file (nv-file:…, in the assistant's answers). */
export function openProjectFileLink(href: string, where: 'current' | 'beside'): void {
  const at = parseProjectFileHref(href);
  if (at) A.openFolderFile(at.project, at.rel, where);
}
