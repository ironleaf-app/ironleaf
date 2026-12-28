// What a meeting came to, under its name: how much of what was agreed is done, what was decided, who did the talking,
// and the ones before and after it. Each part is there only when there is something to draw.

import { useMemo } from 'react';
import { howLong } from '../../../../../shared/day-hours';
import { howAgreed, inSeries, runAround } from '../../../../../shared/meeting-sums';
import { Icon } from '../../../components/Icon';
import * as A from '../../../state/actions';
import { usePerson } from '../../../state/person';
import { useWork } from '../../../state/workModules';
import { Bricks, Split, type Sum, Tally, type Turn, Turns } from '../../kit/figures';
import { type Meet, type MeetingsView, roundWords } from '../meetings/data';
import { hearOnly, useOnly } from './only';
import { talkers, type MeetingNote } from './note';
import { shortDay } from './say';
import { Word } from '../../kit/parts';

type What = 'agreed' | 'decided' | 'questions' | 'talk' | 'long';
const some = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** The numbers of one meeting. Nothing but its length is no number to show: the sentence above says that. */
function useNumbers(m: MeetingNote, mine: Meet | undefined): { of: Sum<What>[]; line(id: What): number | undefined } {
  const { rec, today } = m;
  return useMemo(() => {
    // A task ticked in its project is done here too.
    const twice = new Set(mine?.actions.filter((a) => a.projectDone).map((a) => a.what));
    const actions = rec.actions.map((a) => ({ line: a.line, due: a.due, done: a.done || twice.has(a.what) }));
    const agreed = howAgreed(actions, today);
    const asked = rec.questions.filter((q) => !q.answered);
    const coming = rec.dated && rec.date >= today && !rec.summary && !rec.transcripts;
    const talk = coming ? rec.agenda.filter((a) => !a.done) : [];
    const of: Sum<What>[] = [];
    if (talk.length) of.push({ id: 'talk', n: talk.length, label: 'to talk about' });
    if (actions.length) of.push({ id: 'agreed', n: `${agreed.done} of ${actions.length}`, label: agreed.late ? `done, ${agreed.late} late` : 'done', draw: <Bricks {...agreed} most={12} />, title: 'What was agreed' });
    if (rec.decisions.length) of.push({ id: 'decided', n: rec.decisions.length, label: 'decided' });
    if (asked.length) of.push({ id: 'questions', n: asked.length, label: some(asked.length, 'question waiting', 'questions waiting') });
    else if (rec.questions.length) of.push({ id: 'questions', n: rec.questions.length, label: some(rec.questions.length, 'question, answered', 'questions, all answered') });
    if (of.length && rec.minutes) of.push({ id: 'long', n: rec.minutes < 60 ? rec.minutes : howLong(rec.minutes), label: rec.minutes < 60 ? some(rec.minutes, 'minute long', 'minutes long') : 'long' });
    // One thing alone is said by the note right below: no reason for a row of numbers.
    if (of.length === 1 && actions.length < 2) of.pop();
    const first = { talk: talk[0], agreed: actions.find((a) => !a.done) ?? actions[0], decided: rec.decisions[0], questions: asked[0] ?? rec.questions[0], long: undefined };
    return { of, line: (id) => first[id]?.line };
  }, [rec, mine, today]);
}

/** Its turn among the others with its name, and the way to the ones either side. */
function Series({ m, mine, view }: { m: MeetingNote; mine: Meet; view: MeetingsView }) {
  const all = useMemo(() => inSeries(mine, view.meetings), [mine, view]);
  if (all.length < 2) return null;
  const at = all.indexOf(mine);
  const series = view.series.find((s) => s.meetings.includes(m.path));
  const came = (x: Meet) => [x.actions.length && `${x.actions.length} agreed`, x.decisions.length && `${x.decisions.length} decided`].filter(Boolean).join(', ');
  const turns = runAround(all, at).map((x): Turn => ({ id: x.path, n: x.actions.length + x.decisions.length, title: [shortDay(x.date, m.today), came(x)].filter(Boolean).join(': '), is: x === mine ? 'here' : x.date > m.today ? 'ahead' : undefined }));
  const go = (x: Meet | undefined, words: string, after?: boolean) => x && (
    <button type="button" className="pp-beside-one" title={words} aria-label={`${words}, ${shortDay(x.date, m.today)}`} onClick={(e) => A.openPath(x.path, { where: A.whereOf(e) })}>
      {!after && <Icon name="back" size={14} />}{shortDay(x.date, m.today)}{after && <Icon name="forward" size={14} />}
    </button>
  );
  return (
    <div className="pp-turns">
      <Turns of={turns} name={`Number ${at + 1} of ${all.length}`} onOpen={(path, e) => A.openPath(path, { where: A.whereOf(e) })} />
      <p>Number {at + 1} of {all.length}{series && <>, <Word title="Open the regular meeting" onClick={(e) => A.openPath(series.path, { where: A.whereOf(e) })}>{roundWords(series).replace(/^./, (c) => c.toLowerCase())}</Word></>}</p>
      <span>{go(all[at - 1], 'The one before')}{go(all[at + 1], 'The one after', true)}</span>
    </div>
  );
}

export function Band({ m }: { m: MeetingNote }) {
  const { path, parts } = m;
  const { data: view } = useWork<MeetingsView>('meetings');
  const me = usePerson() ?? undefined;
  const only = useOnly(path);
  const mine = view?.meetings.find((x) => x.path === path);
  const { of, line } = useNumbers(m, mine);
  const spoke = useMemo(() => {
    const shares = talkers(parts, me);
    return shares.length > 1 ? shares.map((s) => ({ ...s, id: s.name, title: `${s.name}: about ${howLong(Math.max(1, Math.round(s.seconds / 60)))} of what was said` })) : [];
  }, [parts, me]);
  const series = mine && view && <Series m={m} mine={mine} view={view} />;
  const go = (id: What) => {
    const at = line(id);
    if (at !== undefined) A.openAtLine(path, at);
    else hearOnly({ path, name: '', who: [] });
  };
  if (!of.length && !spoke.length && !series) return null;
  return (
    <div className="pp-band">
      {of.length > 0 && <Tally of={of} onChange={go} name="What it came to" />}
      {spoke.length > 0 && <Split of={spoke} value={only?.name} name="Who did the talking" onPick={(id) => hearOnly(only?.name === id ? null : { path, name: id, who: spoke.find((s) => s.id === id)!.who })} />}
      {series}
    </div>
  );
}
