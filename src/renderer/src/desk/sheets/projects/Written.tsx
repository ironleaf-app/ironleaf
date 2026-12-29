// The lines a project writes down: its key dates, decisions, risks and updates, each changed where it stands.

import { splitStood, stoodSaid, withStood } from '../../../../../shared/meets/stood';
import { openStood } from '../../../parts/meets/stood';
import { useMemo, type ReactNode } from 'react';
import { lineOf } from '../../../../../shared/capture';
import { splitRiskTail, type ProjectList } from '../../../../../shared/project-file';
import { projectMilestones, rescheduleEdit, riskLevelRank, type HubMilestone } from '../../../../../shared/project-hub';
import { isoDay, readDay } from '../../../../../shared/timeline';
import { isLive } from '../../../../../shared/today-count';
import { prompt } from '../../../components/Dialogs';
import { openMenu, type MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { openPersonByName } from '../../../state/openRef';
import type { MeetingsView } from '../../../views/modules/work/MeetingsPage';
import { openMeetingPassage } from '../../../views/meeting/openMeetingPassage';
import { Shape } from '../../kit/figures';
import { Btn, Part, Tool } from '../../kit/parts';
import { decidedHere } from './decided';
import { AddLine, dayMenu, Entry, Fold, plain, Some } from './edit';
import { away, dayWords } from './say';
import type { SureBy } from '../../../parts/ways/sure';
import type { ProjectApi } from './useProject';

export interface PartProps {
  api: ProjectApi;
  path: string;
  adding: boolean;
  onAdding(on: boolean): void;
}

const cap = (s: string) => s.charAt(0).toLocaleUpperCase('en-AU') + s.slice(1);
export const Plus = ({ name, on, api }: { name: string; on(): void; api: ProjectApi }) => (api.canEdit ? <Tool icon="plus" name={name} onClick={on} /> : null);

/** What can be done to one line of a list. */
function useLines(api: ProjectApi, list: ProjectList) {
  return {
    change: (index: number, item: Record<string, unknown>) => void api.edit({ kind: 'change', list, index, item }),
    add: (item: Record<string, unknown>) => api.edit({ kind: 'add', list, item }),
    out: (index: number): MenuItem[] => (api.canEdit ? [{ separator: true }, { label: 'Take it out', icon: 'trash', danger: true, run: () => void api.edit({ kind: 'remove', list, index }) }] : []),
  };
}

export function Dates({ api, path, adding, onAdding, sure, children }: PartProps & { sure: SureBy; children?: ReactNode }) {
  const { view, today, canEdit, edit } = api;
  const p = view!.project;
  const line = useLines(api, 'dates');
  const all = projectMilestones(p, today);
  const before = all.filter((m) => m.day !== undefined && m.day < today);
  /** Asked about, unless the project is on hold or finished. */
  const gone = isLive(p.status) ? before.filter((m) => !m.done) : [];
  const past = before.filter((m) => !gone.includes(m)).reverse();
  const ahead = all.filter((m) => !gone.includes(m) && !past.includes(m));
  const indexOf = (m: HubMilestone) => (m.ref.kind === 'date' ? m.ref.index : -1);
  const setDay = (m: HubMilestone, iso: string | null) => {
    const change = iso ? rescheduleEdit(p, m.ref, readDay(iso, today)!, today) : ({ kind: 'change', list: 'dates', index: indexOf(m), item: { when: '' } } as const);
    if (change) void edit(change);
  };
  const days = (m: HubMilestone) => dayMenu({ today: isoDay(today), had: m.when, canEdit, set: (iso) => setDay(m, iso) });
  const row = (m: HubMilestone) => {
    const i = indexOf(m);
    const asks = gone.includes(m);
    const is = sure.get(m.id);
    const facts = [asks ? cap(away(m.day!, today)) : m.day !== undefined && m.day >= today ? cap(away(m.day, today)) : '', is ? cap(is.sure) : '', cap(plain(m.status)), m.after && `After ${plain(m.after)}`].filter(Boolean);
    return (
      <Entry
        key={m.id}
        at={m.id}
        name="Key date"
        from={path}
        words={p.dates[i]?.what ?? m.what}
        shown={m.what}
        onWords={canEdit && i >= 0 ? (what) => line.change(i, { what }) : undefined}
        done={m.done}
        late={asks}
        say={is && is.sure !== 'sure' ? is.why : undefined}
        facts={facts.length ? facts.map((f, n) => <span key={f} className={asks && n === 0 ? 'd-late' : undefined}>{f}</span>) : undefined}
        aside={dayWords(m.when, today) || undefined}
        menu={canEdit && i >= 0 ? () => [{ heading: 'When' }, ...days(m), { separator: true }, m.done ? { label: 'It has not happened', icon: 'undo', run: () => line.change(i, { status: '' }) } : { label: 'It happened', icon: 'check', run: () => line.change(i, { status: 'Happened' }) }, ...line.out(i)] : undefined}
      />
    );
  };
  return (
    <Part name="Key dates" acts={<>{children}<Plus api={api} name="Add a date" on={() => onAdding(true)} /></>}>
      {gone.map((m) => (
        <div key={m.id} className="pj-ask" data-item={m.id}>
          <p><b>{plain(m.what)}</b> was {away(m.day!, today)}. Did it happen?</p>
          {canEdit && <Btn onClick={() => line.change(indexOf(m), { status: 'Happened' })}>It happened</Btn>}
          {canEdit && <Btn kind="quiet" onClick={(e) => openMenu(e.currentTarget, days(m))}>Give it another day</Btn>}
        </div>
      ))}
      {ahead.length > 0 && <Some of={ahead} name="Key dates">{row}</Some>}
      {adding && (
        <AddLine
          open
          say="A date, like Tasting day, 14 February"
          onShut={() => onAdding(false)}
          onAdd={(typed) => {
            const m = /^(.*?)(?:,|\bon\b|\bby\b|—|:)\s*([^,]*\d[^,]*|\w+day)$/i.exec(typed);
            const when = m && readDay(m[2].trim(), today) !== null ? m[2].trim() : '';
            return line.add(when ? { what: m![1].trim(), when } : { what: typed });
          }}
        />
      )}
      {past.length > 0 && <Fold name="Behind it" n={past.length}><Some of={past} name="Dates behind it">{row}</Some></Fold>}
    </Part>
  );
}

export function Decisions({ api, path, adding, onAdding, meetings }: PartProps & { meetings: MeetingsView['meetings'] }) {
  const { view, today, canEdit } = api;
  const line = useLines(api, 'decisions');
  const all = decidedHere(view!.project.decisions, meetings)
    .map((x) => ({ ...x, day: readDay(x.own ? x.own.date : x.met.m.date, today) ?? -Infinity }))
    .toSorted((a, b) => b.day - a.day);
  return (
    <Part name="Decisions" acts={<Plus api={api} name="Write down a decision" on={() => onAdding(true)} />}>
      {adding && <AddLine open say="What was decided" onShut={() => onAdding(false)} onAdd={(what) => line.add({ what, date: lineOf(new Date()) })} />}
      <Some of={all} limit={5} name="Decisions" className="pj-words">
        {({ own: d, met: x }) => {
          const said = splitStood((d ? d.what : x!.d.text).replace(/\.$/, ''));
          const stood = said.stood && stoodSaid(said.stood);
          return d ? (
            <Entry
              key={d.index}
              at={`decisions:${d.index}`}
              name="Decision"
              from={path}
              words={stood ? said.words : d.what}
              onWords={canEdit ? (what) => line.change(d.index, { what: said.stood ? withStood(what, said.stood) : what }) : undefined}
              say={[d.why && `Because ${plain(d.why).replace(/^because\s+/i, '')}${stood && !/[.!?]$/.test(d.why) ? '.' : ''}`, stood].filter(Boolean).join(' ') || undefined}
              facts={d.date ? <span>{dayWords(d.date, today, false)}</span> : undefined}
              menu={canEdit ? () => [
                { label: d.why ? 'Change the reason' : 'Say why', icon: 'quote', run: () => void prompt('Why was it decided?', { value: d.why ?? '', ok: 'Keep it' }).then((why) => why !== null && line.change(d.index, { why: why.trim() })) },
                { label: 'Who spoke for it…', icon: 'people', run: () => openStood({ path, line: -1, words: plain(said.words), stood: said.stood, heard: null }) },
                { label: 'When it was decided', icon: 'calendar', submenu: dayMenu({ today: isoDay(today), had: d.date ?? '', set: (iso) => line.change(d.index, { date: iso ? dayWords(iso, today, false) : '' }) }) },
                ...line.out(d.index),
              ] : undefined}
            />
          ) : (
            <Entry key={`${x!.m.path}:${x!.d.line}`} at={`met:${x!.m.path}:${x!.d.line}`} name="Decision" from={x!.m.path} words={stood ? said.words : x!.d.text} say={stood || undefined} onOpen={(e) => void openMeetingPassage(x!.m.path, 'decisions', x!.d, A.whereOf(e))} facts={<><span>{dayWords(x!.m.date, today, false)}</span><span>{plain(x!.m.title).replace(/^\d{4}-\d{2}-\d{2}\s+/, '')}</span></>} />
          );
        }}
      </Some>
    </Part>
  );
}

const LEVELS = ['High', 'Medium', 'Low'];
const SHOWN = ['bad', 'warn', 'none'] as const;
export function Risks({ api, path, adding, onAdding }: PartProps) {
  const { view, today, canEdit } = api;
  const p = view!.project;
  const line = useLines(api, 'risks');
  const all = p.risks.map((r, index) => {
    const t = splitRiskTail(r.what);
    return { ...r, index, words: t.what, tail: t.tail, level: r.level ?? t.level, owner: r.owner ?? t.owner };
  });
  const open = all.filter((r) => !r.closed).sort((a, b) => riskLevelRank(a.level) - riskLevelRank(b.level));
  const shut = all.filter((r) => r.closed);
  const row = (r: (typeof all)[number]) => (
    <Entry
      key={r.index}
      at={`risks:${r.index}`}
      name="Risk"
      from={path}
      words={r.words}
      done={r.closed}
      lead={<Shape of={r.closed ? 'done' : SHOWN[riskLevelRank(r.level)] ?? 'none'} />}
      onWords={canEdit ? (what) => line.change(r.index, { what: r.tail ? `${what} (${r.tail})` : what }) : undefined}
      facts={<>
        {r.closed ? <span>{r.closedOn ? `Dealt with ${dayWords(r.closedOn, today, false)}` : 'Dealt with'}</span> : r.level && <span className={riskLevelRank(r.level) === 0 ? 'd-late' : undefined}>{cap(r.level.toLowerCase())}</span>}
        {r.owner ? <button type="button" className="d-who" onClick={(e) => (e.stopPropagation(), openPersonByName(plain(r.owner!), A.whereOf(e)))}>{plain(r.owner)}</button> : !r.closed && <span>Nobody is watching it</span>}
      </>}
      menu={canEdit ? () => [
        { label: 'How much it matters', icon: 'flag', submenu: LEVELS.map((l) => ({ label: l, checked: r.level?.toLowerCase() === l.toLowerCase(), run: () => line.change(r.index, { level: l.toLowerCase() }) })) },
        { label: 'Who is watching it', icon: 'person', run: () => void prompt('Who is watching it?', { value: r.owner ?? '', message: 'Empty takes the name off.', ok: 'Set who' }).then((v) => {
          if (v === null) return;
          const who = v.trim();
          if (p.risksHead) return line.change(r.index, { owner: who });
          const level = splitRiskTail(r.what).level;
          const tail = [who && `owner: ${who}`, level && `level: ${level}`].filter(Boolean).join(', ');
          line.change(r.index, { what: tail ? `${r.words} (${tail})` : r.words });
        }) },
        { separator: true },
        r.closed ? { label: 'Open it again', icon: 'undo', run: () => line.change(r.index, { closed: false }) } : { label: 'Dealt with', icon: 'check', run: () => line.change(r.index, { closed: true }) },
        ...line.out(r.index),
      ] : undefined}
    />
  );
  return (
    <Part name="Risks" count={LEVELS.flatMap((l, i) => { const n = open.filter((r) => riskLevelRank(r.level) === i).length; return n ? [`${n} ${l.toLowerCase()}`] : []; }).join(', ') || undefined} acts={<Plus api={api} name="Add a risk" on={() => onAdding(true)} />}>
      {open.length > 0 && <Some of={open} name="Risks" className="pj-words pj-shaped">{row}</Some>}
      {adding && <AddLine open say="What could go wrong" onShut={() => onAdding(false)} onAdd={(what) => line.add({ what })} />}
      {!open.length && !adding && <p className="d-said">None open.</p>}
      {shut.length > 0 && <Fold name="Dealt with" n={shut.length}><Some of={shut} name="Risks dealt with" className="pj-words pj-shaped">{row}</Some></Fold>}
    </Part>
  );
}

export function Updates({ api, path, adding, onAdding }: PartProps) {
  const { view, today, canEdit } = api;
  const line = useLines(api, 'updates');
  const all = useMemo(() => view!.project.updates.map((u, index) => ({ ...u, index, day: readDay(u.date, today) ?? -Infinity })).sort((a, b) => b.day - a.day || a.index - b.index), [view, today]);
  return (
    <Part name="Updates" acts={<Plus api={api} name="Write an update" on={() => onAdding(true)} />}>
      {adding && <AddLine open say="What happened" onShut={() => onAdding(false)} onAdd={(what) => line.add({ what })} />}
      <Some of={all} limit={4} name="Updates" className="pj-words">
        {(u) => {
          const file = /^[^<>:"|?*]+\.[A-Za-z0-9]{2,5}$/.test(u.from?.trim() ?? '') ? u.from!.trim() : '';
          return (
            <Entry
              key={u.index}
              at={`updates:${u.index}`}
              name="Update"
              from={path}
              words={u.what}
              onWords={canEdit ? (what) => line.change(u.index, { what }) : undefined}
              facts={<>
                {u.date && <span>{dayWords(u.date, today, false)}</span>}
                {file ? <button type="button" className="d-who" onClick={(e) => (e.stopPropagation(), A.openFolderFile(path, file, A.whereOf(e)))}>From {file.split('/').pop()}</button> : u.from && <span>From {plain(u.from)}</span>}
              </>}
              menu={canEdit ? () => [{ label: 'When it was', icon: 'calendar', submenu: dayMenu({ today: isoDay(today), had: u.date ?? '', set: (iso) => line.change(u.index, { date: iso ? dayWords(iso, today, false) : '' }) }) }, ...line.out(u.index)] : undefined}
            />
          );
        }}
      </Some>
    </Part>
  );
}
