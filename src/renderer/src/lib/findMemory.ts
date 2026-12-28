// What was typed in a page's find box, still there when the page is opened again.

import { useCallback, useState } from 'react';

export function useFindMemory(page: string): [string, (words: string) => void] {
  const key = `nv-find-${page}`;
  const [words, setWords] = useState(() => localStorage.getItem(key) ?? '');
  const set = useCallback((next: string) => {
    setWords(next);
    localStorage.setItem(key, next.slice(0, 200));
  }, [key]);
  return [words, set];
}
