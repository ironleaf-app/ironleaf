// The words of the notes a list shows: their first line, first picture and length, read once and kept while the window
// is open; and where the words looked for are written inside them.

import { useEffect, useState } from 'react';
import { type NoteListRow, opening } from '../../../../../shared/notes-list';
import { plainText } from '../../../../../shared/plain-text';
import { markRanges, searchWords } from '../../../state/fileSearch';

const read = new Map<string, { mtime: number; text: string }>();
/** What a note says, once it has been read. */
export const textOf = (path: string): string | undefined => read.get(path)?.text;

/** Reads the notes in sight that haven't been, or have changed since; the list is drawn again when they are in. */
export function useWords(rows: readonly NoteListRow[]): void {
  const [, landed] = useState(0);
  useEffect(() => {
    const want = rows.filter((r) => read.get(r.path)?.mtime !== r.mtime);
    if (!want.length) return;
    let live = true;
    void Promise.all(want.map(async (r) => read.set(r.path, { mtime: r.mtime, text: await window.nv.notes.read(r.path).catch(() => '') }))).then(() => live && landed((n) => n + 1));
    return () => void (live = false);
  }, [rows]);
}

const BEFORE = 60;
/** A line as it reads, from a few words before the first one looked for. */
function from(line: string, words: string[]): string {
  const text = plainText(line);
  const at = markRanges(text, words)[0]?.[0] ?? 0;
  return opening(at > BEFORE ? text.slice(text.indexOf(' ', at - BEFORE) + 1) : text, 170);
}
const NOWHERE: ReadonlyMap<string, string> = new Map();
/** The line of each note that says what was typed. */
export function useInside(query: string): ReadonlyMap<string, string> {
  const [found, setFound] = useState(NOWHERE);
  const q = query.trim();
  useEffect(() => {
    if (q.length < 2) return setFound(NOWHERE);
    let live = true;
    const words = searchWords(q);
    const timer = setTimeout(() => void window.nv.index.search(q, true).then((hits) => live && setFound(new Map(hits.flatMap((h) => (h.snippets[0] && !h.meaning ? [[h.path, from(h.snippets[0].text, words)] as const] : [])))), () => undefined), 120);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q]);
  return found;
}

/** Words with the ones looked for lit. */
export function Lit({ text, words }: { text: string; words: readonly string[] }) {
  if (!words.length) return text;
  let at = 0;
  const parts = markRanges(text, [...words]).flatMap(([a, b]) => {
    const before = text.slice(at, a);
    at = b;
    return [before, <mark key={a}>{text.slice(a, b)}</mark>];
  });
  return <>{parts}{text.slice(at)}</>;
}
