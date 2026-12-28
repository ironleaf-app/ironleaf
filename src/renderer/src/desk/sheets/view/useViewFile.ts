// A view's file, shared with any other sheet or note showing it and read again whenever it changes.

import { useEffect, useState } from 'react';
import { errorMessage } from '../../../lib/errors';
import { docs } from '../../../state/docs';

export function useViewFile(path: string): { text: string | null; setText(text: string): void; failed: string } {
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    let live = true;
    let leave = () => {};
    setText(null);
    setFailed('');
    void docs.acquire(path).then((t) => {
      if (!live) return docs.release(path);
      setText(t);
      const off = docs.subscribe(path, setText);
      leave = () => (off(), docs.release(path));
    }).catch((err) => live && setFailed(errorMessage(err)));
    return () => {
      live = false;
      leave();
    };
  }, [path]);
  return { text, setText, failed };
}
