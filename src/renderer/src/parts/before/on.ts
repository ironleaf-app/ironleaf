// The words a slip works on: a note's, open or not, as they stand this moment, or a letter's still being written. What is
// changed in either has one Undo, which lets go when the words have moved on since.

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { displayTitle } from '../../../../shared/markdown';
import type { Said } from '../../../../shared/before/read';
import { keepBack } from '../../../../shared/page-back';
import { openAtLine } from '../../state/actions';
import { docs } from '../../state/docs';
import { getState, showError, toast, useApp } from '../../state/store';
import { closeBefore } from './open';

export interface On {
  /** '' for a letter. */
  path: string;
  title: string;
  text: string;
  canEdit: boolean;
  /** New words for the front of it, and what to say of it. */
  change(front: string, said: string): void;
  /** To a line of it, to put it right by hand. */
  go(s: Said): void;
}

/** Changes a note held here or not, keeping what is on its back; one Undo, for as long as it reads the same. */
export async function changeNote(path: string, make: (was: string) => string | null, said: string, undone?: () => void): Promise<boolean> {
  const was = await docs.acquire(path);
  try {
    const made = make(was);
    if (made === null) return false;
    const next = keepBack(was, made);
    docs.update(path, next, 'before');
    await docs.flush(path);
    toast(said, {
      label: 'Undo',
      run: () => void docs.acquire(path).then(async (now) => {
        if (now === next) (docs.update(path, was, 'before'), await docs.flush(path), undone?.());
        else toast('The note has changed since, so nothing was undone.');
        docs.release(path);
      }).catch(showError),
    }, 8000);
    return true;
  } finally {
    docs.release(path);
  }
}

/** A letter being written: its words are the box's own. */
export function useLetter(who: string, words: string, setWords: (next: string) => void, box: RefObject<HTMLTextAreaElement | null>): On {
  const now = useRef(words);
  now.current = words;
  return useMemo(() => ({
    path: '', title: `A message to ${who}`, text: words, canEdit: true,
    change: (next, said) => {
      setWords(next);
      toast(said, { label: 'Undo', run: () => (now.current === next ? setWords(words) : toast('The message has changed since, so nothing was undone.')) }, 8000);
    },
    go: (s) => (box.current?.focus(), box.current?.setSelectionRange(s.from, s.to)),
  }), [who, words, setWords, box]);
}

export function useNote(path: string): On | null {
  const [text, setText] = useState<string | null>(null);
  const canEdit = useApp((s) => s.canEdit);
  useEffect(() => {
    let live = true;
    let stop: (() => void) | null = null;
    void docs.acquire(path).then((t) => {
      if (!live) return docs.release(path);
      setText(t);
      stop = docs.subscribe(path, (next) => setText(next));
    }, showError);
    return () => {
      live = false;
      if (stop) (stop(), docs.release(path));
    };
  }, [path]);
  return useMemo(() => (text === null ? null : {
    path, text, canEdit, title: displayTitle(path, getState().byPath.get(path)?.props),
    // What was seen is what is changed: a page that moved on meanwhile is drawn again first.
    change: (front, said) => void changeNote(path, (was) => (was === text ? front : null), said).then((did) => did || toast('The page has changed since. Look again.'), showError),
    go: (s) => (closeBefore(), openAtLine(path, s.line)),
  }), [path, text, canEdit]);
}
