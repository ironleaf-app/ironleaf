// The health records as the window reads them: once, again when anything changes them, and each change shown as the
// store kept it.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { HealthStoreStatus } from '../../../../../../main/health-store';
import type { HealthDb } from '../../../../../../shared/health';
import { errorMessage } from '../../../../lib/errors';
import { useModuleTick } from '../../../../state/modules';
import { showError, toast } from '../../../../state/store';

export type HealthStatus = HealthStoreStatus & { words: string };
/** Makes a change: said when there are words, and taken back when it can be. True once it is kept. */
export type Act = (change: Promise<HealthDb>, said?: string, undo?: () => Promise<HealthDb>) => Promise<boolean>;
type Table = 'sessions' | 'plans' | 'meals' | 'appointments' | 'measures';
/** Changes a record where it stands. It shows before the store answers, so a change made right after builds on it. */
export type Change = <T extends Table>(table: T, was: HealthDb[T][number], next: Record<string, unknown>, said?: string) => Promise<boolean>;

export const H = () => window.nv.modules.health;

let shared: { db: HealthDb | null; status: HealthStatus | null } = { db: null, status: null };

export function useHealth(): { db: HealthDb | null; status: HealthStatus | null; failed: string | null; act: Act; change: Change } {
  const tick = useModuleTick();
  const waiting = useRef(0);
  const [db, setDb] = useState(shared.db);
  const [status, setStatus] = useState(shared.status);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all([H().read(), H().status()]).then(
      ([d, s]) => {
        if (!live) return;
        shared = { db: d, status: s };
        // Nothing read takes back a change still on its way.
        if (!waiting.current) setDb(d);
        setStatus(s);
        setFailed(null);
      },
      (err) => live && setFailed(errorMessage(err)),
    );
    return () => void (live = false);
  }, [tick]);
  const act = useCallback<Act>(async (made, said, undo) => {
    waiting.current++;
    let now: HealthDb | undefined;
    try {
      now = await made;
      if (said) toast(said, undo && { label: 'Undo', run: () => void act(undo()) });
      return true;
    } catch (err) {
      showError(err);
      now = await H().read().catch(() => undefined);
      return false;
    } finally {
      waiting.current--;
      if (now && !waiting.current) {
        shared = { ...shared, db: now };
        setDb(now);
      }
    }
  }, []);
  const change = useCallback<Change>(
    (table, was, next, said) => {
      const now = Object.fromEntries(Object.entries({ ...was, ...next }).filter(([, v]) => v !== null));
      setDb((d) => d && { ...d, [table]: d[table].map((x) => (x.id === was.id ? now : x)) });
      const back = Object.fromEntries(Object.entries({ ...was }).filter(([k]) => k === 'id' || k in next));
      return act(H().put(table, { id: was.id, ...next }), said, said ? () => H().put(table, back) : undefined);
    },
    [act],
  );
  return { db, status, failed, act, change };
}
