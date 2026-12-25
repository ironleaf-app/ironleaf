// Across every meeting: what was decided, what was asked, and the ones that come round.

import { meetingTimeWords, type SeriesRec } from '../../../../../shared/work-meetings';
import * as A from '../../../state/actions';
import type { MenuItem } from '../../../components/Menu';
import { fileMenu } from '../../../state/menus';
import { workCall, workDid } from '../../../state/workModules';
import { useState, type ReactNode } from 'react';
import { Btn, Part, Row, Rows, Slip } from '../../kit/parts';
import { bare, dayWords, listWords, midDay, shortDay } from '../meeting/say';
import { type Coming, type Meet, type MeetingsView } from './data';

const call = <T,>(name: string, ...args: unknown[]) => workCall<T>('meetings', name, ...args);
export type Asked = { m: Meet; q: Meet['questions'][number] };

/** What was decided, and apart from it by whom. */
function decided(text: string): { name: string; facts?: ReactNode } {
  const [, name, who] = /^(.*?)(?:\s*\(decided by ([^)]*)\))?$/i.exec(text)!;
  return { name, facts: who && <span>decided by {who}</span> };
}

export function Decisions({ meetings, today, none }: { meetings: readonly Meet[]; today: string; none: ReactNode }) {
  const with_ = meetings.filter((m) => m.decisions.length);
  if (!with_.length) return <>{none}</>;
  return (
    <>
      {with_.map((m) => (
        <Part key={m.path} name={bare(m.title)} acts={<span className="d-count">{dayWords(m.date, today)}</span>}>
          <Rows name={`Decided in ${bare(m.title)}`}>
            {m.decisions.map((d) => <Row key={d.line} {...decided(d.text)} onOpen={(e) => A.openAtLine(m.path, d.line, A.whereOf(e))} menu={() => fileMenu(m.path)} />)}
          </Rows>
        </Part>
      ))}
    </>
  );
}

/** Questions from meetings: open ones can be answered, made a task or a decision, or asked at the next meeting. */
export function Questions({ asked, today, next, canEdit }: { asked: readonly Asked[]; today: string; next: readonly Coming[]; canEdit: boolean }) {
  const [answering, setAnswering] = useState<Asked | null>(null);
  const menu = ({ m, q }: Asked): MenuItem[] => {
    const at = next.flatMap((c) => (c.note && c.note.path !== m.path ? [c.note] : [])).slice(0, 8);
    return [
      ...(canEdit ? [
        { label: q.answered ? 'Change the answer…' : 'Answer it…', icon: 'pencil' as const, run: () => setAnswering({ m, q }) },
        { label: 'Make it a task', icon: 'task' as const, run: () => void workDid(call('question-task', m.path, q.line, q.raw), 'It is a task now.') },
        { label: 'Make it a decision', icon: 'check' as const, run: () => void workDid(call('question-decision', m.path, q.line, q.raw), 'It is a decision now.') },
        ...(at.length ? [{ label: 'Ask it at', submenu: at.map((n) => ({ label: `${bare(n.title)}, ${midDay(dayWords(n.date, today))}`, run: () => void workDid(call('add-item', n.path, 'question', q.what), `It is on the list for ${bare(n.title)}.`) })) }] : []),
        { separator: true as const },
      ] : []),
      { label: 'Open the meeting', icon: 'calendar', run: () => A.openAtLine(m.path, q.line) },
    ];
  };
  return (
    <>
      <Rows name="Questions">
        {asked.map((x) => (
          <Row
            key={`${x.m.path}:${x.q.line}`}
            name={x.q.what}
            say={x.q.answer}
            facts={[x.q.owner && `for ${x.q.owner}`, x.q.askedBy && `asked by ${x.q.askedBy}`, bare(x.m.title)].filter(Boolean).map((f) => <span key={f as string}>{f}</span>)}
            aside={dayWords(x.m.date, today)}
            onOpen={(e) => A.openAtLine(x.m.path, x.q.line, A.whereOf(e))}
            acts={canEdit && !x.q.answered ? <Btn kind="quiet" onClick={() => setAnswering(x)}>Answer it</Btn> : undefined}
            menu={() => menu(x)}
          />
        ))}
      </Rows>
      {answering && <Answer {...answering} onClose={() => setAnswering(null)} />}
    </>
  );
}

function Answer({ m, q, onClose }: Asked & { onClose(): void }) {
  const [words, setWords] = useState(q.answer ?? '');
  return (
    <Slip onClose={onClose} name="Answer a question">
      <form className="d-slip-in" onSubmit={(e) => { e.preventDefault(); if (words.trim()) void workDid(call('answer-question', m.path, q.line, q.raw, words.trim()), 'The answer is in the note.').then((r) => r !== null && onClose()); }}>
        <h2>{q.what}</h2>
        <textarea className="d-box" autoFocus value={words} aria-label="The answer" onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={onClose}>Cancel</Btn>
          <Btn kind="main" type="submit" disabled={!words.trim()}>Write it down</Btn>
        </div>
      </form>
    </Slip>
  );
}

export function Regular({ view, canEdit, none }: { view: MeetingsView; canEdit: boolean; none: ReactNode }) {
  if (!view.series.length) return <>{none}</>;
  const round = (s: SeriesRec) => {
    const day = s.day >= 0 ? ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][s.day] : '';
    return [s.cadence === 'Ad hoc' ? 'Now and then' : s.cadence, day && `on ${day}s`, s.time && `at ${meetingTimeWords(s.time)}`].filter(Boolean).join(' ');
  };
  const start = (s: SeriesRec) => void workDid(call<string>('next-in-series', s.path), '').then((path) => path && A.openPath(path, { where: 'current' }));
  return (
    <Rows name="Regular meetings">
      {view.series.map((s) => (
        <Row
          key={s.path}
          name={s.name}
          say={`${round(s)}${s.attendees.length ? `, with ${listWords(s.attendees)}` : ''}.`}
          facts={<><span>{s.meetings.length ? `${s.meetings.length} so far` : 'None yet'}</span>{s.project && <span>{s.project}</span>}</>}
          aside={s.next ? `Next ${midDay(shortDay(s.next, view.today))}` : undefined}
          onOpen={(e) => A.openPath(s.path, { where: A.whereOf(e) })}
          acts={canEdit ? <Btn kind="quiet" onClick={() => start(s)}>Start the next one</Btn> : undefined}
          menu={() => [{ label: 'Start the next one', icon: 'calendar', disabled: !canEdit, run: () => start(s) }, { label: 'Open the last one', icon: 'history', disabled: !s.meetings.length, run: () => A.openPath(s.meetings[0], { where: 'current' }) }, { separator: true }, ...fileMenu(s.path)]}
        />
      ))}
    </Rows>
  );
}
