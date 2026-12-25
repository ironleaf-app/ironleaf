// One project's plan: a line for each date and each dated step, by workstream.

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { planOf, type PlanItem } from '../../../../../shared/project-plan';
import { rescheduleEdit, type ConnectedAction, type ItemRef } from '../../../../../shared/project-hub';
import { shortDay, ymd, type Zoom } from '../../../../../shared/timeline';
import { useApp } from '../../../state/store';
import { Btn, None, Part, PickOne } from '../../kit/parts';
import { plain } from '../projects/edit';
import type { ProjectApi } from '../projects/useProject';
import { many } from '../today/say';
import { Plan, type PlanPart } from './Plan';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function OnePlan({ api, path, onOpen, onBack }: { api: ProjectApi; path: string; onOpen(ref: ItemRef): void; onBack(): void }) {
  const p = api.view!.project;
  const { today, canEdit } = api;
  const [zoom, setZoom] = useState<Zoom>('months');
  // Steps written in its meetings and notes show too; their day is changed where they are written.
  const revision = useApp((s) => s.revision);
  const [connected, setConnected] = useState<{ me: string | null; elsewhere: ConnectedAction[] } | null>(null);
  useEffect(() => void window.nv.records.attention(path).then(setConnected, () => undefined), [path, revision]);
  const plan = useMemo(() => planOf(p, today, connected?.me ?? '', connected?.elsewhere ?? []), [p, today, connected]);
  const items = useMemo(() => new Map(plan.groups.flatMap((g) => g.items).map((i) => [i.id, i])), [plan]);
  const row = (i: PlanItem) => {
    const after = i.afterId ? items.get(i.afterId) : undefined;
    const clash = !!after && !i.done && after.day > i.day;
    return {
      key: i.id,
      name: plain(i.what),
      say: [plain(i.who).replace(/\s*\(.*$/, ''), after ? `${clash ? 'Set before' : 'After'} ${plain(after.what)}` : ''].filter(Boolean).join('. '),
      tone: clash ? ('soon' as const) : undefined,
      done: i.done,
      marks: [{
        id: i.id,
        day: i.day,
        name: plain(i.what),
        words: `${DAYS[ymd(i.day).weekday]} ${shortDay(i.day, i.day)}`,
        more: [clash ? `It is set before ${plain(after.what)}, which has to come first.` : '', i.ref.kind === 'record' ? `Written in ${i.from ?? 'a note'}: change its day there.` : ''].filter(Boolean).join(' '),
        tone: i.overdue ? ('late' as const) : clash ? ('soon' as const) : undefined,
        done: i.done,
        due: i.kind === 'milestone',
        movable: i.ref.kind !== 'record',
      }],
    };
  };
  const parts: PlanPart[] = plan.groups.map((g) => ({ key: g.id, name: g.name === 'Other actions' ? 'Other steps' : g.name === 'Actions' ? 'Steps' : g.name, part: g.progress === undefined ? null : g.progress / 100, say: [g.progress === undefined ? '' : `${g.progress}%`, plain(g.owner ?? ''), g.status ? plain(g.status).toLowerCase() : '', g.undated ? `${g.undated} without a day` : ''].filter(Boolean).map((x) => <span key={x}>{x}</span>), rows: g.items.map(row) }));
  const undated = plan.groups.reduce((n, g) => n + g.undated, 0);
  const whole = (of: ReactNode) => <Part name="Its dates over time" acts={<>{plan.count > 0 && <PickOne name="Scale" value={zoom} onChange={setZoom} of={[{ id: 'weeks', label: 'Weeks' }, { id: 'months', label: 'Months' }, { id: 'quarters', label: 'Quarters' }]} />}<Btn kind="quiet" onClick={onBack}>Back to the page</Btn></>}>{of}</Part>;
  if (!plan.count) return whole(<None title="No dates yet">Key dates, and steps with a day on them, line up here.</None>);
  return whole(
    <Plan
      name={`${p.name} over time`}
      parts={parts}
      today={today}
      zoom={zoom}
      onZoom={setZoom}
      hint={undated ? `${many(undated, true)} ${undated === 1 ? 'step has' : 'steps have'} no day, so ${undated === 1 ? 'it is' : 'they are'} not drawn here.` : undefined}
      onOpen={(id) => onOpen(items.get(id)!.ref)}
      onMove={canEdit ? async (id, _mark, day) => {
        const edit = rescheduleEdit(p, items.get(id)!.ref, day, today);
        if (edit) await api.edit(edit);
      } : undefined}
    />,
  );
}
