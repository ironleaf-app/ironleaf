// A task moved with Alt and an arrow, along the days or from one person to the next. Each press shows where it would be; it
// is written once, when the keys are let go, so one Undo takes the whole move back.

import { useEffect, useRef, useState } from 'react';
import { columnOf, dayAlong } from '../../../../../shared/task-days';
import { toast } from '../../../state/store';
import type { Job, JobsApi } from '../../work/jobs';

export const spotOf = (j: Job): string => `${j.t.path}:${j.t.line}`;
const dated = ({ t, info }: Job) => ({ done: t.done, due: t.due, text: t.text, group: info.group });
export const jobColumn = (j: Job, today: string): string => columnOf(dated(j), today);
export const datedOf = dated;

/** `to` is where one is while it is being moved. `write` puts it there; false when it came back to where it was. */
export function useMoving<T>(api: JobsApi, write: (j: Job, to: T) => boolean) {
  const [at, setAt] = useState<{ job: Job; to: T; written?: boolean } | null>(null);
  const now = useRef(at);
  now.current = at;
  const end = () => {
    const x = now.current;
    if (!x || x.written) return;
    // It stands in its new place until the notes say so.
    setAt(write(x.job, x.to) ? { ...x, written: true } : null);
  };
  const last = useRef(end);
  last.current = end;
  useEffect(() => setAt((x) => (x?.written ? null : x)), [api.jobs]);
  const moving = !!at && !at.written;
  useEffect(() => {
    if (!moving) return;
    const up = (e: KeyboardEvent) => e.key === 'Alt' && last.current();
    const away = () => last.current();
    addEventListener('keyup', up);
    addEventListener('blur', away);
    return () => (removeEventListener('keyup', up), removeEventListener('blur', away));
  }, [moving]);
  const isAt = (j: Job) => !!at && spotOf(at.job) === spotOf(j);
  return {
    to: (j: Job): T | undefined => (isAt(j) ? at!.to : undefined),
    move: (j: Job, to: T) => {
      if (at && !isAt(j)) last.current();
      setAt({ job: j, to });
    },
  };
}

export interface Along {
  /** The day it is being moved to, while it is. */
  to(j: Job): string | undefined;
  step(j: Job, by: number): void;
}

export function useAlong(api: JobsApi): Along {
  const { to, move } = useMoving<string>(api, (j, iso) => iso !== j.t.due && (api.setDue([j.t], iso), true));
  return {
    to,
    step: (j, by) => {
      if (j.t.done || !api.canEdit) return;
      if (j.t.reminder) return toast('A reminder keeps its own time. Change it where it is written.');
      const held = to(j);
      move(j, held ? dayAlong(held, held, by, api.today) : dayAlong(jobColumn(j, api.today), j.t.due, by, api.today));
    },
  };
}
