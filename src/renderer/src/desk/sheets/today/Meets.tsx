// The day's meetings on Today: when, who with, and what each one needs, made ready where it stands. One that is over
// says what came of it.

import { useState } from 'react';
import { parseMeetingJoinUrl } from '../../../../../shared/meeting-join';
import type { PrepPack } from '../../../../../shared/work-meetings';
import type { MenuItem } from '../../../components/Menu';
import { joinAndRecordEvent } from '../../../lib/joinAndRecord';
import * as A from '../../../state/actions';
import { fileMenu } from '../../../state/menus';
import { usePartOn } from '../../../state/modules';
import { openMeetingNoteFor } from '../../../state/noteTypes';
import { showError, useApp } from '../../../state/store';
import { useWork } from '../../../state/workModules';
import { clockOf } from '../../kit/figures';
import { Btn, Part, Row, Rows } from '../../kit/parts';
import { isDone, type Meet, type MeetingsView } from '../meetings/data';
import { openItems, PrepRows } from '../meeting/Prep';
import { listWords } from '../meeting/say';
import { goesOn, mayGoOn } from './ran';
import type { DayMeet } from './useDay';

/** What came of one that is over. */
function cameOf(rec: Meet | undefined): string {
  if (!rec) return '';
  const did = rec.actions.filter(isDone).length;
  const said = [rec.actions.length && (did === rec.actions.length ? `All ${did} agreed things done` : `${did} of ${rec.actions.length} agreed done`), rec.decisions.length && `${rec.decisions.length} decided`].filter(Boolean);
  return said.length ? `${said.join(', ')}.` : rec.summary ? '' : 'Nothing written down from it yet.';
}

function One({ m, rec, day, today, minute, prepOn }: { minute?: number; m: DayMeet; rec?: Meet; day: string; today: string; prepOn: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const [ready, setReady] = useState(false);
  const ahead = m.is !== 'over';
  const { data: pack } = useWork<PrepPack>('meetings', 'prep', [m.path ?? ''], prepOn && ahead && !!m.path);
  const talk = rec?.agenda.filter((a) => !a.done && a.text.trim()).length ?? 0;
  const open = pack ? openItems(pack).length + (pack.last?.notReached.length ?? 0) : 0;
  const join = m.event && !m.event.allDay && canEdit && parseMeetingJoinUrl({ meetingLink: m.event.meetingLink, location: m.event.location });
  const notes = () => (m.path ? A.openPath(m.path) : void openMeetingNoteFor(m.event!, day).catch(showError));
  const needs = [talk && `${talk} to talk about`, open && `${open} still open from before`].filter(Boolean).join(', ');
  const say = ahead ? needs && `${needs}.` : cameOf(rec);
  const record = () => void joinAndRecordEvent(m.event!, day);
  const menu = (): MenuItem[] => [
    { label: m.path ? 'Open its notes' : 'Take notes', icon: 'forward', disabled: !m.path && !canEdit, run: notes },
    ...(open ? [{ label: ready ? 'Put what is open away' : 'Prepare', icon: 'list' as const, run: () => setReady(!ready) }] : []),
    ...(join ? [{ label: 'Join and record', icon: 'mic' as const, run: record }] : []),
    ...(m.path ? [{ separator: true as const }, ...fileMenu(m.path)] : []),
  ];
  const acts = [
    minute !== undefined && m.is !== 'next' && mayGoOn(m, minute) && <Btn key="on" kind="quiet" title="What it runs into is laid out again" onClick={() => goesOn(day, m.id, minute)}>{m.meant !== undefined && m.is === 'now' ? 'Another 15 minutes' : 'Still going'}</Btn>,
    join && ahead && <Btn key="join" onClick={record}>Join and record</Btn>,
    ahead && open > 0 && <Btn key="ready" kind="quiet" aria-expanded={ready} onClick={() => setReady(!ready)}>{ready ? 'Put it away' : 'Prepare'}</Btn>,
    !m.path && canEdit && <Btn key="notes" kind="quiet" onClick={notes}>Take notes</Btn>,
  ].filter(Boolean);
  return (
    <>
      <Row
        name={m.name}
        say={say || undefined}
        facts={[listWords(m.people.length > 4 ? [...m.people.slice(0, 3), `${m.people.length - 3} more`] : m.people), m.where, m.event?.calendar].filter(Boolean).map((f) => <span key={f}>{f}</span>)}
        lead={<span className="t-at" data-on={m.is === 'now' || undefined}>{m.is === 'now' ? 'On now' : m.at ? clockOf(m.at.from) : m.event?.allDay ? 'All day' : 'No time'}</span>}
        done={false}
        on={m.is === 'now'}
        title={m.path ? 'Open its notes' : 'Take notes'}
        onOpen={m.path || canEdit ? (e) => (m.path ? A.openPath(m.path, { where: A.whereOf(e) }) : notes()) : undefined}
        always={acts.length > 0}
        acts={acts}
        menu={menu}
      />
      {ready && pack && (
        // Its own list: the arrows walk what is open here, not the meetings around it.
        <li className="t-ready" onKeyDown={(e) => /^Arrow|^Home$|^End$/.test(e.key) && e.stopPropagation()}><PrepRows path={m.path!} pack={pack} today={today} /></li>
      )}
    </>
  );
}

export function Meets({ day, today, meets, minute }: { minute?: number; day: string; today: string; meets: readonly DayMeet[] }) {
  const { data: view } = useWork<MeetingsView>('meetings', 'model', [], meets.length > 0);
  const prepOn = usePartOn('meetings', 'prep');
  if (!meets.length) return null;
  return (
    <Part name="Meetings" count={meets.length}>
      <Rows name="Meetings" className="t-meets">
        {meets.map((m) => <One key={m.id} m={m} rec={view?.meetings.find((x) => x.path === m.path)} day={day} today={today} minute={minute} prepOn={prepOn} />)}
      </Rows>
    </Part>
  );
}
