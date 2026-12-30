// A month of tasks, each on its day: dragged to another, or moved with Alt and the arrows. What has no day waits beside it.

import { useEffect, useMemo, useRef } from 'react';
import { prompt } from '../../../components/Dialogs';
import * as A from '../../../state/actions';
import type { Job, JobsApi } from '../../work/jobs';
import type { Book } from '../view/book';
import { longDay, Month as Days } from '../view/Month';
import { addTasks } from './Add';
import { spotOf } from './along';
import { isLateJob, nameOf } from './bits';
import { carried, carry } from './carry';

export function Month({ jobs, api, project, onOpen }: { jobs: Job[]; api: JobsApi; project?: string; onOpen(j: Job, keys: boolean): void }) {
  const book = useMemo((): Book<Job> => {
    const done = (j: Job) => api.ticked.get(j.t.key) ?? j.t.done;
    return {
      nameKey: 'name',
      id: (j) => j.t.key,
      name: nameOf,
      label: () => 'Due',
      kind: () => 'date',
      draw: () => null,
      words: nameOf,
      day: (j) => j.t.due,
      can: (j) => api.canEdit && !j.t.reminder && !done(j),
      set: (j, _col, next) => api.setDue([j.t], typeof next === 'string' ? next : null, next === null ? null : undefined),
      used: () => [],
      open: (j, e) => (e?.button === 1 || e?.ctrlKey || e?.metaKey ? A.openAtLine(j.t.path, j.t.line, 'beside') : onOpen(j, !!e && (e as MouseEvent).detail === 0)),
      menu: (j) => [{ label: done(j) ? 'Not done' : 'Done', icon: 'check', hint: 'X', disabled: !api.canEdit, run: () => api.tick(j.t, !done(j)) }, { separator: true }, ...api.menu(j)],
      owns: () => false,
      bin: () => undefined,
      done,
      late: isLateJob,
      lift: (e, j) => carry(e, [j]),
      held: () => carried()[0] ?? null,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.jobs, api.ticked, api.canEdit, onOpen]);
  const byKey = useMemo(() => new Map(jobs.map((j) => [j.t.key, j])), [jobs]);
  // A month shows what has a day, done or not; of what has none, only what is still to do.
  const rows = useMemo(() => jobs.filter((j) => j.t.due || !j.t.done), [jobs]);
  // One that has moved is drawn again on its new day: the keys go with it. It is found by its line, as its words have changed.
  const root = useRef<HTMLDivElement>(null);
  const follow = useRef('');
  useEffect(() => {
    const now = follow.current && document.activeElement === document.body ? rows.find((j) => spotOf(j) === follow.current) : undefined;
    if (now) root.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(now.t.key)}"]`)?.focus();
  }, [rows]);
  const add = async (iso: string) => {
    const typed = await prompt(`Something for ${longDay(iso)}`, { value: '', placeholder: 'Ring Ana about the lease', ok: 'Add it' });
    if (!typed?.trim()) return;
    await addTasks([typed], { facts: { due: iso }, project }, api.today);
    api.reload();
  };
  return (
    <div
      ref={root}
      className="tk-month"
      onFocusCapture={(e) => {
        const j = byKey.get((e.target as HTMLElement).dataset.id ?? '');
        follow.current = j ? spotOf(j) : '';
      }}
      onKeyDown={(e) => {
        const j = (e.key === 'x' || e.key === 'X') && !e.ctrlKey && !e.metaKey && !e.altKey && byKey.get((e.target as HTMLElement).closest<HTMLElement>('.rc-on-day')?.dataset.id ?? '');
        if (j && api.canEdit) (e.preventDefault(), api.tick(j.t, !book.done(j)));
      }}
    >
      <Days now book={book} rows={rows} col="due" none="Drop one on a day, or press Alt with an arrow." add={api.canEdit ? (iso) => void add(iso) : undefined} />
    </div>
  );
}
