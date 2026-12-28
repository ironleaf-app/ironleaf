// Every project's dates on one plan: what runs when, what is late, and what falls on the same day for the same people.

import { useMemo, useRef } from 'react';
import { filterRows, groupRows, longDay, todayDay, type GroupBy, type SortBy } from '../../../../shared/timeline';
import { openMenu, type MenuItem } from '../../components/Menu';
import * as A from '../../state/actions';
import { openModal } from '../../state/modals';
import { useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { Btn, None, Pick, PickOne, SheetPage, Wait } from '../kit/parts';
import { Many, partsOf, useEntries } from './timeline/Many';
import { useTimelineMemory } from './timeline/memory';
import { many } from './today/say';

const GROUPS: Record<GroupBy, string> = { none: 'In one list', due: 'By when they end', health: 'By how they are going', owner: 'By who leads', status: 'By stage' };
const SORTS: Record<SortBy, string> = { due: 'Soonest to end first', start: 'Soonest to start first', health: 'What needs a look first', name: 'By name' };

export function TimelineSheet({ tab }: { tab: TabState; focused: boolean }) {
  const today = todayDay();
  const canEdit = useApp((s) => s.canEdit);
  const box = useRef<HTMLDivElement>(null);
  const [mem, remember] = useTimelineMemory();
  const { entries, rows, problems, late, load } = useEntries(today);
  const shown = useMemo(() => (rows && mem ? filterRows(rows, { risk: mem.risk, mine: mem.mine, quarter: mem.quarter }, { problems, today, me: mem.me }) : []), [rows, mem, problems, today]);
  const parts = useMemo(() => partsOf(groupRows(shown, mem?.group ?? 'none', mem?.sort ?? 'due', today), problems, today, late), [shown, mem?.group, mem?.sort, problems, today, late]);
  const people = useMemo(() => [...new Map((rows ?? []).flatMap((r) => Object.entries(r.names))).values()].sort((a, b) => a.localeCompare(b)), [rows]);

  if (!mem || !entries || !rows) return <SheetPage tab={tab} room="wide" title="Timeline"><Wait lines={8} name="Laying out the dates" /></SheetPage>;

  const narrowed = [mem.risk && 'Needs a look', mem.mine && mem.me, mem.quarter && 'This quarter'].filter(Boolean).join(', ');
  const mine: MenuItem[] = people.map((name) => ({ label: name, checked: mem.mine && mem.me === name, run: () => remember({ me: name, mine: !(mem.mine && mem.me === name) }) }));
  const goTo = (id: string) => {
    const el = box.current?.querySelector<HTMLElement>(`[data-mark="${CSS.escape(id)}"]`);
    el?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
    el?.focus({ preventScroll: true });
  };
  const live = shown.filter((r) => !r.done && r.marks.length);
  const ahead = live.reduce((n, r) => n + r.marks.filter((m) => m.day >= today && (m.kind === 'date' || m.kind === 'due') && !m.done).length, 0);
  // Late steps are on Tasks; here it is the dates that slipped, and the ones that fall on the same day.
  const wrong = problems.list.filter((x) => x.mark.kind !== 'next' && live.some((r) => r.path === x.mark.path));

  return (
    <SheetPage
      tab={tab}
      room="wide"
      className="tl-page"
      title="Timeline"
      lede={rows.length > 0 && <>
        {live.length ? `${many(live.length, true)} ${live.length === 1 ? 'project' : 'projects'}, with ${ahead ? `${many(ahead)} ${ahead === 1 ? 'date' : 'dates'} ahead` : 'no dates ahead'}. ` : 'Nothing with a date on it. '}
        {wrong.length > 0 && <button type="button" className="pj-late" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, wrong.map((x) => ({ label: x.problem.words, hint: longDay(x.mark.day).replace(/ \d{4}$/, ''), run: () => goTo(x.mark.id) })))}>{many(wrong.length, true)} {wrong.length === 1 ? 'thing needs' : 'things need'} a look.</button>}
      </>}
      menu={() => [
        { heading: 'Order' },
        ...(Object.keys(SORTS) as SortBy[]).map((s) => ({ label: SORTS[s], checked: mem.sort === s, run: () => remember({ sort: s }) })),
        { separator: true },
        { label: 'Projects', icon: 'layers', run: () => A.openProjects() },
      ]}
    >
      {!rows.length ? <None title="No projects yet" act={<Btn kind="main" disabled={!canEdit} onClick={() => openModal({ kind: 'new-project' })}>New project</Btn>}>Give a project a start, an end or a key date and it lines up here, so clashes and slips show early.</None> : (
        <div ref={box}>
          <div className="d-bar">
            <PickOne name="Scale" value={mem.zoom} onChange={(zoom) => remember({ zoom })} of={[{ id: 'weeks', label: 'Weeks' }, { id: 'months', label: 'Months' }, { id: 'quarters', label: 'Quarters' }]} />
            <Pick name="Which projects" menu={() => [
              { label: 'Every project', checked: !narrowed, run: () => remember({ risk: false, mine: false, quarter: false }) },
              { label: 'Needs a look', checked: mem.risk, run: () => remember({ risk: !mem.risk }) },
              { label: 'This quarter', checked: mem.quarter, run: () => remember({ quarter: !mem.quarter }) },
              ...(mine.length ? [{ label: 'One person’s', submenu: mine }] : []),
            ]}>{narrowed || 'Every project'}</Pick>
            <Pick name="Groups" menu={() => (Object.keys(GROUPS) as GroupBy[]).map((g) => ({ label: GROUPS[g], checked: mem.group === g, run: () => remember({ group: g }) }))}>{GROUPS[mem.group]}</Pick>
          </div>
          {shown.length ? <Many fill parts={parts} entries={entries} rows={rows} load={load} today={today} zoom={mem.zoom} onZoom={(zoom) => remember({ zoom })} /> : <None title="No project fits that." act={<Btn onClick={() => remember({ risk: false, mine: false, quarter: false })}>Show every project</Btn>} />}
        </div>
      )}
    </SheetPage>
  );
}
