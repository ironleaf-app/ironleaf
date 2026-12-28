// How many captures wait in the Inbox: the contents' number, and Today's.

import { useEffect, useState } from 'react';
import { useLifeTick } from './life';
import { useApp } from './store';

/** Waiting captures, unknown until read (9.2 uplift F101): null is "not known", never a zero from an error.
 *  A failed read tries again quietly; the last-known count stays meanwhile. */
export function useInboxCount(): number | null {
  const revision = useApp((s) => s.revision);
  const filesRevision = useApp((s) => s.filesRevision);
  const vault = useApp((s) => s.vault?.path);
  const tick = useLifeTick();
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    if (!vault) return;
    let live = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const load = () =>
      void window.nv.life.inbox.list().then(
        (r) => live && setCount(r.items.length),
        () => {
          if (live) retry = setTimeout(load, 30000);
        },
      );
    const t = setTimeout(load, 400);
    return () => {
      live = false;
      clearTimeout(t);
      clearTimeout(retry);
    };
  }, [revision, filesRevision, tick, vault]);
  return count;
}
