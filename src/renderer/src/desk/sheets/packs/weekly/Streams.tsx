// Each piece of work followed from week to week: how it stood each time, what moved, what was in the way, and its
// numbers as lines.

import { useMemo, useState } from 'react';
import { defaultRecordView } from '../../../../../../shared/record-views';
import { FLAGS, inSentences, linkedWeeklyProject, metricWords, weekTitle, type Flag, type MetricSeries, type WorkstreamHistory } from '../../../../../../shared/weekly-updates';
import { plural } from '../../../../../../shared/words';
import type { WsRecord } from '../../../../../../shared/workspace-records';
import * as A from '../../../../state/actions';
import { useApp } from '../../../../state/store';
import type { SheetProps } from '../../../sheet';
import { Curve, State, Stood, Trail } from '../../../kit/figures';
import { Numbers, PackSheet } from '../../../kit/pack';
import { None, Part } from '../../../kit/parts';
import { Card, Cards } from '../card';
import { Drawn, Ledger } from '../ledger';
import { listed, openRecord, plain, RecordTables } from '../ph';
import { change, flagTone, openWeek, shapeOf, sinceFirst, stoodIn, weekName, type WeeklyView } from './week';

const Flagged = ({ flag }: { flag: string }) => (flag ? <State of={shapeOf(flag)}>{flag}</State> : null);
/** "$24,800"; "6 pages", or 6 alone where the measure's own name says what it counts. */
const said = (m: MetricSeries, value = m.points.at(-1)!.value) => metricWords({ value, unit: /^\p{L}{3,}$/u.test(m.unit) && m.name.toLowerCase().includes(m.unit.toLowerCase()) ? '' : m.unit });
/** A measure sent in a line with others is one of a list: "Outstanding by country: China". */
const called = (m: MetricSeries, h: WorkstreamHistory) => (m.group && h.metrics.filter((x) => x.group === m.group).length > 1 ? `${m.group}: ${m.name}` : m.name);
/** The number a piece of work is known by: the first with more than one week to its name. */
const mainOf = (h: WorkstreamHistory) => h.metrics.find((m) => m.points.length > 1) ?? h.metrics.find((m) => m.points.length);

/** The numbers of what is followed: how many stand each way. One pressed shows only those. */
function StreamNumbers({ of, value, onChange }: { of: readonly { flag: string }[]; value: string; onChange(flag: string): void }) {
  return <Numbers name="How the parts stand" value={value || undefined} onChange={(f) => onChange(f === value ? '' : f)} of={FLAGS.map((f) => { const n = of.filter((x) => x.flag === f).length; return n > 0 && { id: f, n, label: f.toLowerCase(), tone: flagTone(f) }; })} />;
}

export function Streams({ view, asTable }: { view: WeeklyView; asTable: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const [which, setWhich] = useState('');
  const records = useMemo(() => weeklyRecords(view).filter((r) => r.kind === 'wsweek'), [view]);
  if (!view.workstreams.length) return <None title="Nothing to follow yet">Each part of an update is followed here from week to week, with its numbers as lines.</None>;
  if (asTable)
    return <RecordTables module="weekly" part="workstreams" records={records} editable={{}} open={(r) => openWeek(view, String(r.fields.week))} made={[{ ...defaultRecordView(['wsweek'], 'table', 'Every part, every week'), scope: 'vault', fields: ['week', 'flag', 'status_line', 'blockers', 'project'], groupBy: 'title', sort: { field: 'week', dir: 'desc' }, showDone: true }]} />;
  const now = view.current;
  const followed = view.workstreams.filter((h) => h.weeks.some((w) => w.flag || w.status || w.progress.length || w.blockers.length || w.metrics.length));
  // Only this week's draft is still being written: how a part stands is changed there, and nowhere else.
  const draft = (h: WorkstreamHistory) => (canEdit && now && now.status !== 'Sent' && h.last.week === now.week ? now.sections.findIndex((w) => h.names.includes(w.name)) : -1);
  const shown = followed.filter((h) => !which || h.last.flag === which);
  return (
    <>
      <StreamNumbers of={followed.map((h) => h.last)} value={which} onChange={setWhich} />
      <Ledger
        name="Workstreams"
        first="Piece of work"
        of={shown}
        id={(h) => h.key}
        title={(h) => h.name}
        say={(h) => plain(h.last.status)}
        open={(h, e) => openRecord('weekly', 'ws', h.key, A.whereOf(e))}
        w="minmax(200px, 1.6fr)"
        cols={[
          { name: 'Week by week', from: 'm', w: 'max-content', under: false, cell: (h) => <Stood name={`${h.name}, week by week`} of={stoodIn(view, h)} onPick={(week) => openWeek(view, week)} /> },
          { name: 'Its number', from: 'l', w: 'minmax(230px, 1fr)', by: (h) => mainOf(h)?.name, cell: (h) => { const m = mainOf(h); return m && <><Drawn><Trail width={84} name={`${m.name}: ${m.points.map((p) => said(m, p.value)).join(', ')}`} of={m.points.slice(-10).map((p) => p.value)} /></Drawn><span>{called(m, h)} {said(m)}</span></>; } },
          {
            name: 'How it is going',
            w: 'max-content',
            by: (h) => h.last.flag,
            cell: (h) => {
              const i = draft(h);
              return i < 0 || !now ? <Flagged flag={h.last.flag} /> : <State of={shapeOf(h.last.flag)} name={`How ${h.name} is going`} menu={() => FLAGS.map((f: Flag) => ({ label: f, checked: f === h.last.flag, run: () => void change(now, { kind: 'section', section: i, field: 'flag', value: f }) }))}>{h.last.flag || 'Not said'}</State>;
            },
          },
          { name: 'Weeks', n: true, from: 'l', under: false, by: (h) => h.weeks.length, cell: (h) => h.weeks.length },
        ]}
      />
    </>
  );
}

export function StreamPage({ tab, view, h }: { tab: SheetProps['tab']; view: WeeklyView; h: WorkstreamHistory }) {
  const project = linkedWeeklyProject(h.project, view.projects);
  const others = h.names.filter((n) => n !== h.name);
  const numbers = h.metrics.filter((m) => m.points.length);
  const at = (week: string) => weekName(week, view.today).replace('Week of ', '');
  const stood = sinceFirst(stoodIn(view, h, 26));
  const change = (m: MetricSeries) => {
    const [was, now] = m.points.slice(-2);
    return !now ? '' : now.value === was.value ? 'the same as the week before' : `${now.value > was.value ? 'up from' : 'down from'} ${said(m, was.value)}`;
  };
  return (
    <PackSheet
      tab={tab}
      record={{ title: h.name, from: 'workstreams' }}
      lede={<>{h.last.flag || 'Last written about'} in the week of {at(h.last.week)}. {plural(h.weeks.length, 'week')} of updates{others.length > 0 && `, also called ${listed(others)}`}.{project && <> Its project is <button type="button" className="d-link" onClick={(e) => A.openPath(project.path, { where: A.whereOf(e) })}>{project.name}</button>.</>}</>}
      top={
        <>
          {h.weeks.length > 1 && (
            <Part name="How it stood each week" acts={<span className="ph-means">{FLAGS.filter((f) => h.weeks.some((w) => w.flag === f)).map((f) => <Flagged key={f} flag={f} />)}</span>}>
              <Stood wide name={`${h.name}, week by week`} of={stood} onPick={(week) => openWeek(view, week)} />
            </Part>
          )}
          {numbers.length > 0 && (
            <Part name="Its numbers">
              <Cards name="Its numbers" wide>
                {numbers.map((m) => (
                  <Card key={`${m.group}|${m.name}`} name={called(m, h)} stand={<p className="gl-count">{said(m)}{change(m) && <span>{change(m)}</span>}</p>}>
                    <Curve name={called(m, h)} of={m.points.map((p) => ({ iso: p.week, n: p.value }))} say={(value) => said(m, value)} today={view.today} height={150} />
                  </Card>
                ))}
              </Cards>
            </Part>
          )}
        </>
      }
    >
      <Part name="Every week" count={h.weeks.length}>
        <ol className="ph-weeks">
          {h.weeks.toReversed().map((w) => (
            <li key={w.week}>
              <div><button type="button" className="d-link" onClick={(e) => openWeek(view, w.week, A.whereOf(e))}>{weekName(w.week, view.today)}</button><Flagged flag={w.flag} /></div>
              <div>
                {w.status && <p>{plain(w.status)}</p>}
                {w.progress.length > 0 && <ul className="ph-read">{w.progress.map((x, i) => <li key={i}>{plain(x)}</li>)}</ul>}
                {w.blockers.length > 0 && !w.none && <p className="ph-way">In the way: {plain(inSentences(w.blockers))}</p>}
              </div>
            </li>
          ))}
        </ol>
      </Part>
    </PackSheet>
  );
}

/** Every update, and every part of each, as records for the full table. */
export function weeklyRecords(view: WeeklyView): WsRecord[] {
  return view.updates.flatMap((u) => {
    const flags = u.sections.map((s) => s.flag).filter(Boolean);
    return [
      { id: `${u.path}::weekly`, kind: 'weekly', title: weekTitle(u.week), path: u.path, fields: { week: u.week, audience: u.audience || null, status: u.status, sent: u.sent || null, sent_by: u.sentBy || null, workstreams: u.sections.length, flag: flags.includes('Blocked') ? 'Blocked' : flags.includes('At risk') ? 'At risk' : flags.length ? 'On track' : null }, links: [] },
      ...u.sections.map((s, i): WsRecord => ({ id: `${u.path}::wsweek:${i}`, kind: 'wsweek', title: s.name, path: u.path, ...(s.project ? { projectName: s.project } : {}), fields: { week: u.week, flag: s.flag || null, status_line: s.status || null, blockers: s.none ? s.noneWords || 'None' : inSentences(s.blockers) || null }, links: [] })),
    ];
  });
}
