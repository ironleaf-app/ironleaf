// Everything that happened with somebody on one dated line, the newest first: the meetings with what came of them, the
// promises each has kept, what they decided and the notes that name them. Narrowed by kind; what is still to come stands
// at its top, in outline.

import { useMemo, type ReactNode } from 'react';
import { everything, type Happened, type HappenedKind } from '../../../../../shared/contact-beat';
import { madeDay } from '../../../../../shared/hub';
import { finishedDays } from '../../../../../shared/task-days';
import type { CardRef, PersonCard } from '../../../../../shared/people';
import * as A from '../../../state/actions';
import { useApp } from '../../../state/store';
import { useWork } from '../../../state/workModules';
import { Part, PickOne, Row, Rows, Tick, useMore } from '../../kit/parts';
import { usePast } from '../../work/past';
import { bare, shortDay } from '../meeting/say';
import { gist, type MeetingsView } from '../meetings/data';
import type { Owed } from './bits';
import { doing } from './data';

export type Kind = HappenedKind | '';
const KINDS: { id: HappenedKind; name: string }[] = [{ id: 'meeting', name: 'Meetings' }, { id: 'promise', name: 'Promises kept' }, { id: 'decision', name: 'Decisions' }, { id: 'note', name: 'Notes' }];

/** `coming` are the meetings still ahead, `notes` those that name them and are shown nowhere else on the page. */
export function SoFar({ c, coming, notes, owed, first, today, kind, onKind }: { c: PersonCard; coming: readonly CardRef[]; notes: readonly CardRef[]; owed: Owed; first: string; today: string; kind: Kind; onKind(next: Kind): void }) {
  const byPath = useApp((s) => s.byPath);
  const { data: meetings } = useWork<MeetingsView>('meetings');
  const past = usePast();
  const { api } = owed;
  const kept = useMemo(() => finishedDays((api.jobs ?? []).map((j) => j.t), past?.finished ?? []), [api.jobs, past]);
  const said = useMemo(() => new Map((meetings?.meetings ?? []).map((m) => [m.path, gist(m)])), [meetings]);
  const all = useMemo(() => {
    const made = (at: string) => ((day) => (day && day > today ? today : (day ?? undefined)))(byPath.has(at) ? madeDay(byPath.get(at)!) : null);
    const ahead = coming.map((m): Happened & { coming?: true } => ({ id: `coming:${m.id}`, iso: m.date!.slice(0, 10), kind: 'meeting', title: m.title, path: m.path, coming: true }));
    return [...ahead.sort((a, b) => b.iso.localeCompare(a.iso)), ...everything({ ...c, notes: [...notes] }, made, (p) => ((job) => job && kept.get(job.t.key))(owed.at(p)))] as (Happened & { coming?: true })[];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c, coming, notes, byPath, kept, today]);
  const kinds = KINDS.map((k) => ({ ...k, n: all.filter((h) => h.kind === k.id).length })).filter((k) => k.n);
  const on = kinds.some((k) => k.id === kind) ? kind : '';
  const shown = on ? all.filter((h) => h.kind === on) : all;
  const [most, foot] = useMore(shown.length, on, 24);
  if (!all.length) return null;

  const facts = (h: Happened & { coming?: true }): ReactNode => {
    if (h.coming) return <span>Coming up</span>;
    const where = h.path && h.path !== c.path ? <span>{bare(A.titleOf(h.path))}</span> : undefined;
    if (h.kind === 'promise') return <><span>{h.side === 'you owe' ? 'You kept it' : `${first} kept it`}</span>{where}</>;
    if (h.kind === 'decision') return <>{!on && <span>Decided</span>}{where}</>;
    return h.kind === 'note' && !on ? <span>Note</span> : undefined;
  };
  const open = (h: Happened, where: ReturnType<typeof A.whereOf>) => {
    if (h.kind === 'meeting' && h.path) A.openMeeting(h.path, where);
    else if (h.item && h.project) A.openProjectAt(h.project, h.item, where);
    else if (h.path) A.openPath(h.path, { line: h.line, where });
  };
  return (
    <Part name="Day by day" count={kinds.length > 1 ? undefined : all.length}>
      {kinds.length > 1 && <PickOne name="What to show" value={on} onChange={(id) => onKind(id)} of={[{ id: '' as Kind, label: 'Everything', count: all.length }, ...kinds.map((k) => ({ id: k.id as Kind, label: k.name, count: k.n }))]} />}
      <div className="pp-line-of">
        <Rows name="Day by day">
          {shown.slice(0, most).map((h, i) => {
            const job = h.kind === 'promise' ? owed.at({ id: h.id, title: h.title, path: h.path ?? '', line: h.line }) : undefined;
            const title = h.kind === 'promise' || h.kind === 'decision' ? doing(h) : bare(h.title);
            return (
              <Row
                key={h.id}
                data={{ 'data-kind': h.kind, 'data-coming': h.coming && '' }}
                lead={
                  <>
                    <time dateTime={h.iso || undefined}>{h.iso === shown[i - 1]?.iso ? '' : h.iso ? shortDay(h.iso, today) : 'No day'}</time>
                    <span className="pp-mark">{job ? <Tick on name={`Not done: ${title}`} disabled={!api.canEdit} onChange={(to) => api.tick(job.t, to)} /> : <i />}</span>
                  </>
                }
                name={title}
                say={(h.kind === 'meeting' && h.path && said.get(h.path)) || undefined}
                facts={facts(h)}
                onOpen={(e) => open(h, A.whereOf(e))}
              />
            );
          })}
        </Rows>
      </div>
      {foot}
    </Part>
  );
}
