// The stories of a note's lines, asked for once the words have stood still a moment.

import { useEffect, useState } from 'react';
import type { NoteTold } from '../../../../shared/story-told';
import type { NotePlace } from '../types';
import { tried } from './state';
import { wordsOf } from './where';

export interface Told extends NoteTold {
  text: string;
}

/** `unknown`: the first ask failed, and the reason has been said; whatever waits for the answer goes. */
export function useTold(at: NotePlace, unknown: () => void): Told | null {
  const [told, setTold] = useState<Told | null>(null);
  const { path, text } = at;
  const first = !told;
  useEffect(() => {
    let live = true;
    const ask = setTimeout(() => {
      const words = wordsOf(at);
      void tried(window.nv.story.note(path, words)).then((t) => live && (t ? setTold({ ...t, text: words }) : first && unknown()));
    }, first ? 0 : 300);
    return () => {
      live = false;
      clearTimeout(ask);
    };
  }, [path, text]); // eslint-disable-line react-hooks/exhaustive-deps -- the words are what changes
  return told;
}
