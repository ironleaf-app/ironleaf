// The one answer the notes themselves give to the words being typed (src/shared/noticed/find/answer.ts), asked as the words
// come and read again when the notes change.

import { useEffect, useState } from 'react';
import type { Answered } from '../../../../shared/noticed/find/answer';
import { useApp } from '../../state/store';

export function useAnswered(typed: string, on = true): [Answered | null, () => void] {
  const revision = useApp((s) => s.revision);
  const [again, setAgain] = useState(0);
  const [got, setGot] = useState<{ of: string; is: Answered | null }>({ of: '', is: null });
  // Read before the first word is typed, so that the answer is there with the words and nothing moves after them.
  useEffect(() => { if (on) void window.nv.noticed.ask('answer', '').catch(() => undefined); }, [on]);
  const words = on ? typed.trim() : '';
  const asks = words.length > 2 && words.length < 160 && !/^[>/#?]|[\n":]/.test(words);
  useEffect(() => {
    if (!asks) return;
    let live = true;
    const t = setTimeout(() => void window.nv.noticed.ask<Answered>('answer', words).then((is) => live && setGot({ of: words, is }), () => undefined), 60);
    return () => { live = false; clearTimeout(t); };
  }, [words, asks, revision, again]);
  return [asks && got.of === words ? got.is : null, () => setAgain((n) => n + 1)];
}
