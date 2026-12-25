// Each piece of work followed from week to week: how it was going, what moved, what was in the way, and its numbers as
// lines.

import { useMemo } from 'react';
import { defaultRecordView } from '../../../../../../shared/record-views';
import { inSentences, linkedWeeklyProject, metricWords, weekTitle, type WorkstreamHistory } from '../../../../../../shared/weekly-updates';
import { plural } from '../../../../../../shared/words';
import type { WsRecord } from '../../../../../../shared/workspace-records';
import * as A from '../../../../state/actions';
import type { SheetProps } from '../../../sheet';
import { PackSheet } from '../../../kit/pack';
import { None, Part, Row, Rows } from '../../../kit/parts';
import { listed, openRecord, plain, RecordTables, Trend } from '../ph';
import { openWeek, tone, weekName, type WeeklyView } from './week';

const Flag = ({ flag }: { flag: string }) => (flag ? <span className="d-state" data-tone={tone(flag)}>{flag}</span> : null);

export function Streams({ view, asTable }: { view: WeeklyView; asTable: boolean }) {
  const records = useMemo(() => weeklyRecords(view).filter((r) => r.kind === 'wsweek'), [view]);
  if (!view.workstreams.length) return <None title="Nothing to follow yet">Each part of an update is followed here from week to week, with its numbers as lines.</None>;
  if (asTable)
    return <RecordTables module="weekly" part="workstreams" records={records} editable={{}} open={(r) => openWeek(view, String(r.fields.week))} made={[{ ...defaultRecordView(['wsweek'], 'table', 'Every part, every week'), scope: 'vault', fields: ['week', 'flag', 'status_line', 'blockers', 'project'], groupBy: 'title', sort: { field: 'week', dir: 'desc' }, showDone: true }]} />;
  return (
    <Rows name="Workstreams">
      {view.workstreams.map((h) => {
        const m = h.metrics.find((x) => x.points.length);
        return (
          <Row
            key={h.key}
            name={h.name}
            say={plain(h.last.status)}
            facts={<><span>{plural(h.weeks.length, 'week')}</span>{m && <span>{m.name} {metricWords({ value: m.points.at(-1)!.value, unit: m.unit })}</span>}</>}
            aside={<Flag flag={h.last.flag} />}
            onOpen={(e) => openRecord('weekly', 'ws', h.key, A.whereOf(e))}
          />
        );
      })}
    </Rows>
  );
}

export function StreamPage({ tab, view, h }: { tab: SheetProps['tab']; view: WeeklyView; h: WorkstreamHistory }) {
  const project = linkedWeeklyProject(h.project, view.projects);
  const others = h.names.filter((n) => n !== h.name);
  const numbers = h.metrics.filter((m) => m.points.length);
  const at = (week: string) => weekName(week, view.today).replace('Week of ', '');
  return (
    <PackSheet
      tab={tab}
      record={{ title: h.name, from: 'workstreams' }}
      lede={<>{h.last.flag || 'Last written about'} in the week of {at(h.last.week)}. {plural(h.weeks.length, 'week')} of updates{others.length > 0 && `, also called ${listed(others)}`}.{project && <> Its project is <button type="button" className="d-link" onClick={(e) => A.openPath(project.path, { where: A.whereOf(e) })}>{project.name}</button>.</>}</>}
    >
      {numbers.length > 0 && (
        <Part name="Numbers">
          <div className="ph-trends">
            {numbers.map((m) => <Trend key={`${m.group}|${m.name}`} name={m.group ? `${m.name}, ${m.group}` : m.name} points={m.points.map((p) => ({ at: at(p.week), value: p.value }))} say={(value) => metricWords({ value, unit: m.unit })} />)}
          </div>
        </Part>
      )}
      <Part name="Every week" count={h.weeks.length}>
        <ol className="ph-weeks">
          {h.weeks.toReversed().map((w) => (
            <li key={w.week}>
              <button type="button" className="d-link" onClick={(e) => openWeek(view, w.week, A.whereOf(e))}>{weekName(w.week, view.today)}</button> <Flag flag={w.flag} />
              {w.status && <p>{plain(w.status)}</p>}
              {w.progress.length > 0 && <ul className="ph-read">{w.progress.map((x, i) => <li key={i}>{plain(x)}</li>)}</ul>}
              {w.blockers.length > 0 && !w.none && <p className="ph-way">In the way: {plain(inSentences(w.blockers))}</p>}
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
