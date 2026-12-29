// Across every meeting: what was decided, what was asked, and the ones that come round.

import { useState, type ReactNode } from 'react';
import { howAgreed } from '../../../../../shared/meeting-sums';
import { stoodSaid, type Heard } from '../../../../../shared/meets/stood';
import { byWeek } from '../../../../../shared/pace';
import { plainText } from '../../../../../shared/plain-text';
import type { SeriesRec } from '../../../../../shared/work-meetings';
import type { MenuItem } from '../../../components/Menu';
import { openOnes, useAnswers } from '../../../parts/answers/answers';
import { LookFor, MayActs, MayAnswer } from '../../../parts/answers/MayAnswer';
import { keepStood, notStood, openStood } from '../../../parts/meets/stood';
import * as A from '../../../state/actions';
import { fileMenu } from '../../../state/menus';
import { workCall, workDid } from '../../../state/workModules';
import { Beat, Bricks, Load } from '../../kit/figures';
import { useReading } from '../../kit/reading';
import { useStill } from '../../kit/still';
import { Btn, Cell, type Col, Ledger, Part, Row, Rows, Slip } from '../../kit/parts';
import { changeIn } from '../meeting/note';
import { bare, dayWords, listWords, midDay, shortDay } from '../meeting/say';
import { decided, isDone, type Meet, type Meeting, type MeetingsView, roundWords } from './data';
import { agreedWords } from './List';
import { Beside, countBy, Only, useWhose } from './whose';

const call = <T,>(name: string, ...args: unknown[]) => workCall<T>('meetings', name, ...args);
export type Asked = { m: Meet; q: Meet['questions'][number] };
/** The one project the page shows, and how it is changed. */
interface ForProject { at: string | null; nameOf(path: string): string; pick(path: string | null): void }

const NONE: readonly Heard[] = [];
/** What was decided, under the meetings it was decided in; beside it who decided and for which project. */
export function Decisions({ meetings, today, canEdit, near, project, none }: { meetings: readonly Meet[]; today: string; canEdit: boolean; near(path: string): void; project: ForProject; none: ReactNode }) {
  const all = meetings.flatMap((m) => m.decisions.map((d) => ({ m, line: d.line, ...decided(d.text, m.people) })));
  const [turn, setTurn] = useState(0);
  const heard = useStill(useReading('stood', [meetings, turn], () => window.nv.meets.stood(meetings.filter((m) => m.decisions.length).map((m) => m.path))) ?? NONE);
  const heardOf = (x: (typeof all)[number]) => (x.stood ? undefined : heard.find((h) => h.path === x.m.path && h.line === x.line));
  const actsOf = (x: (typeof all)[number]): MenuItem[] => {
    const h = heardOf(x);
    return !canEdit ? [] : [
      { label: x.stood ? 'Change who spoke for it…' : 'Who spoke for it…', icon: 'people', run: () => openStood({ path: x.m.path, line: x.line, words: x.name, stood: x.stood, heard: h ?? null }) },
      ...(h ? [{ label: 'Where it was said', icon: 'quote' as const, run: () => A.openAtLine(h.path, h.said[0].line) }, { label: 'That isn’t what they said', icon: 'close' as const, run: () => notStood(h, () => setTurn((n) => n + 1)) }] : []),
      { separator: true },
    ];
  };
  const by = useWhose(all, countBy(all, (x) => x.who).map((x) => ({ id: x.name, name: x.name, late: 0, open: 0, done: x.n, say: `${x.n} decided` })), (x) => x.who, 'Who decided');
  const of = countBy(all, (x) => x.m.projectPath);
  if (!all.length) return <>{none}</>;
  const shown = meetings.map((m) => ({ m, of: by.theirs.filter((x) => x.m === m) })).filter((x) => x.of.length);
  const side = (
    <>
      {by.figure && <Part name="Who decided">{by.figure}</Part>}
      {(of.length > 1 || project.at) && <Part name="For which project"><Load people={false} name="For which project" of={of.map((x) => ({ id: x.name, name: project.nameOf(x.name), late: 0, open: 0, done: x.n, say: `${x.n} decided` }))} value={project.at ?? ''} onPick={(id) => project.pick(project.at === id ? null : id)} /></Part>}
    </>
  );
  return (
    <Beside side={side}>
      {by.at && <Only all={by.all}>Only what {by.at} decided.</Only>}
      {shown.map(({ m, of }) => (
        <Part key={m.path} name={<button type="button" className="pp-from" onClick={(e) => A.openPath(m.path, { where: A.whereOf(e) })}>{bare(m.title)}</button>} count={shortDay(m.date, today)}>
          <Rows name={`Decided in ${bare(m.title)}`}>
            {of.map((x) => {
              const h = heardOf(x);
              return (
                <Row
                  key={x.line}
                  name={x.name}
                  say={x.stood ? stoodSaid(x.stood) : h && `From the notes: ${stoodSaid(h.stood)}`}
                  data={{ 'data-whole': '' }}
                  aside={x.who && `by ${x.who === 'Everyone' ? 'everyone' : x.who}`}
                  acts={h && canEdit ? <Btn title="Written after the decision, in the meeting’s note" onClick={() => void keepStood(h, h.stood)}>Keep that</Btn> : undefined}
                  always={!!h}
                  onNear={() => near(m.path)}
                  onOpen={(e) => A.openAtLine(m.path, x.line, A.whereOf(e))}
                  menu={() => [...actsOf(x), ...fileMenu(m.path)]}
                />
              );
            })}
          </Rows>
        </Part>
      ))}
    </Beside>
  );
}

/** Questions from meetings: open ones can be answered, made a task or a decision, or asked at the next meeting. */
export function Questions({ asked, today, next, canEdit, near }: { asked: readonly Asked[]; today: string; next: readonly Meeting[]; canEdit: boolean; near(path: string): void }) {
  const [answering, setAnswering] = useState<Asked | null>(null);
  const found = useAnswers(openOnes(asked));
  const may = ({ m, q }: Asked) => (q.answered ? undefined : found.at({ path: m.path, raw: q.raw }));
  const menu = ({ m, q }: Asked): MenuItem[] => {
    const at = next.flatMap((c) => (c.note && c.note.path !== m.path ? [c.note] : [])).slice(0, 8);
    // Both start from what was answered.
    const unready = q.answered ? {} : { disabled: true, hint: 'Once it’s answered' };
    return [
      ...(canEdit ? [
        { label: q.answered ? 'Change the answer…' : 'Answer it…', icon: 'pencil' as const, run: () => setAnswering({ m, q }) },
        { label: 'Make it a task', icon: 'task' as const, ...unready, run: () => void changeIn(m.path, () => call('question-task', m.path, q.line, q.raw), 'It is a task now.') },
        { label: 'Make it a decision', icon: 'check' as const, ...unready, run: () => void changeIn(m.path, () => call('question-decision', m.path, q.line, q.raw), 'It is a decision now.') },
        ...(at.length ? [{ label: 'Ask it at', submenu: at.map((n) => ({ label: `${bare(n.title)}, ${midDay(dayWords(n.date, today))}`, run: () => void changeIn(n.path, () => call('add-item', n.path, 'question', q.what), `It is on the list for ${bare(n.title)}.`) })) }] : []),
        { separator: true as const },
      ] : []),
      { label: 'Open the meeting', icon: 'calendar', run: () => A.openAtLine(m.path, q.line) },
    ];
  };
  return (
    <>
      {/* The ones a later note may have answered come first: they take a press each. */}
      <Rows name="Questions">
        {asked.toSorted((a, b) => Number(!!may(b)) - Number(!!may(a))).map((x) => (
          <Row
            key={`${x.m.path}:${x.q.line}`}
            name={x.q.what}
            say={may(x) ? <MayAnswer f={may(x)!} /> : x.q.answer && plainText(x.q.answer)}
            facts={[x.q.owner && `for ${x.q.owner}`, x.q.askedBy && `asked by ${x.q.askedBy}`, bare(x.m.title)].filter(Boolean).map((f) => <span key={f as string}>{f}</span>)}
            aside={dayWords(x.m.date, today)}
            onNear={() => near(x.m.path)}
            onOpen={(e) => A.openAtLine(x.m.path, x.q.line, A.whereOf(e))}
            acts={canEdit && !x.q.answered ? may(x) ? <MayActs q={{ ...x.q, path: x.m.path }} f={may(x)!} /> : <Btn onClick={() => setAnswering(x)}>Answer it</Btn> : undefined}
            always={!x.q.answered}
            menu={() => menu(x)}
          />
        ))}
      </Rows>
      {answering && <Answer {...answering} onClose={() => setAnswering(null)} />}
    </>
  );
}

/** Every question: the open ones first, and beside them who has to answer. */
export function AllQuestions({ asked, every, ...rest }: { asked: readonly Asked[]; /** The answered ones too. */ every: boolean; today: string; next: readonly Meeting[]; canEdit: boolean; near(path: string): void }) {
  const open = asked.filter((x) => !x.q.answered);
  const { looking } = useAnswers(openOnes(open));
  const done = every ? asked.filter((x) => x.q.answered) : [];
  const { at, theirs, figure, all } = useWhose(open, countBy(open, (x) => x.q.owner).map((x) => ({ id: x.name, name: x.name, late: 0, open: x.n, say: `${x.n} to answer` })), (x) => x.q.owner, 'Who they wait for');
  return (
    <Beside side={figure && <Part name="Who they wait for">{figure}</Part>}>
      {at && <Only all={all}>Only what waits for {at}.</Only>}
      <Part name="Not answered yet" count={theirs.length} acts={rest.canEdit && theirs.length > 0 && <LookFor of={openOnes(theirs)} looking={looking} />}>{theirs.length ? <Questions asked={theirs} {...rest} /> : <p className="d-said">Every question has its answer.</p>}</Part>
      {!at && done.length > 0 && <Part name="Answered" count={done.length}><Questions asked={done} {...rest} /></Part>}
    </Beside>
  );
}

function Answer({ m, q, onClose }: Asked & { onClose(): void }) {
  const [words, setWords] = useState(q.answer ?? '');
  return (
    <Slip onClose={onClose} name="Answer a question">
      <form className="d-slip-in" onSubmit={(e) => { e.preventDefault(); if (words.trim()) void changeIn(m.path, () => call('answer-question', m.path, q.line, q.raw, words.trim()), 'The answer is in the note.').then((did) => did && onClose()); }}>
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

const ROUND: Col[] = [
  { id: 'name', label: 'Meeting', w: 'minmax(180px, 1fr)' },
  { id: 'round', label: 'Comes round', w: '212px', from: 'l' },
  { id: 'held', label: 'The last twelve weeks', w: '164px', from: 'l' },
  { id: 'agreed', label: 'Agreed in them', w: '132px', from: 'm' },
  { id: 'next', label: 'Next', w: '96px', end: true },
  { id: 'start', label: '', w: '170px', from: 'xl', end: true },
];

/** The meetings that come round: how often they were held, and what came of them. `children`: each time one was held. */
export function Regular({ view, were, canEdit, none, children }: { view: MeetingsView; were: readonly Meeting[]; canEdit: boolean; none: ReactNode; children: ReactNode }) {
  if (!view.series.length) return <>{none}</>;
  const { today } = view;
  const start = (s: SeriesRec) => void workDid(call<string>('next-in-series', s.path), '').then((path) => path && A.openPath(path, { where: 'current' }));
  return (
    <>
      <Ledger name="Regular meetings" cols={ROUND}>
        {view.series.map((s) => {
          const held = were.filter((m) => m.note?.dated && s.meetings.includes(m.note.path));
          const weeks = byWeek(held.map((m) => ({ iso: m.day })), today, 12).map((w) => w.n);
          const agreed = howAgreed(held.flatMap((m) => m.note!.actions.map((a) => ({ done: isDone(a), due: a.due }))), today);
          const said = agreedWords(agreed);
          const times = `${held.length || 'None'} ${held.length ? 'so far' : 'yet'}`;
          return (
            <Row
              key={s.path}
              name={s.name}
              facts={<>{s.attendees.length > 0 && <span>with {listWords(s.attendees)}</span>}{s.project && <span>{s.project}</span>}<span data-below="l">{roundWords(s)}</span><span data-below="l">{times}</span>{said && <span data-below="m">{said}</span>}</>}
              cells={
                <>
                  <Cell from="l">{roundWords(s)}</Cell>
                  <Cell from="l" stack>{weeks.some(Boolean) && <Beat of={weeks} name={`${s.name}, held in ${weeks.filter(Boolean).length} of the last 12 weeks`} />}<span>{times}</span></Cell>
                  <Cell from="m" stack>{said && <><Bricks {...agreed} most={12} /><span>{said}</span>{agreed.late > 0 && <span data-late>{agreed.late} late</span>}</>}</Cell>
                  <Cell end>{s.next && shortDay(s.next, today)}</Cell>
                  <span className="g-cell" data-from="xl" data-end>{canEdit && <Btn onClick={() => start(s)}>Start the next one</Btn>}</span>
                </>
              }
              title="Open the regular meeting"
              onOpen={(e) => A.openPath(s.path, { where: A.whereOf(e) })}
              menu={() => [{ label: 'Start the next one', icon: 'calendar', disabled: !canEdit, run: () => start(s) }, { label: 'Open the last one', icon: 'history', disabled: !s.meetings.length, run: () => A.openPath(s.meetings[0], { where: 'current' }) }, { separator: true }, ...fileMenu(s.path)]}
            />
          );
        })}
      </Ledger>
      <div className="pp-round">{children}</div>
    </>
  );
}
