// A new meeting: what, when, who, and whether it comes round again.

import { useMemo, useState, type FormEvent } from 'react';
import { meetingDay } from '../../../../../shared/work-meetings';
import { WEEKDAYS } from '../../../../../shared/work-modules';
import * as A from '../../../state/actions';
import { workCall, workDid } from '../../../state/workModules';
import { Btn, Field, PickOne, Slip } from '../../kit/parts';
import { dayWords } from '../meeting/say';
import type { MeetingsView } from './data';

const ROUND = ['Once', 'Weekly', 'Fortnightly', 'Monthly'].map((id) => ({ id, label: id }));
const split = (s: string, at: RegExp) => s.split(at).map((x) => x.trim()).filter(Boolean);

/** `at`: a day and a time it was asked for on, from a place on a calendar. `stay`: the page it was asked from stays. */
export function NewMeeting({ view, project = '', at, stay, onClose }: { view: MeetingsView; project?: string; at?: { day: string; time: string }; stay?: boolean; onClose(): void }) {
  const [f, setF] = useState({ title: '', day: at ? dayWords(at.day, view.today) : 'Today', time: at?.time ?? '', who: '', where: '', project, about: '', round: 'Once' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const day = meetingDay(f.day);
  // The name being typed, finished for you.
  const typing = f.who.split(',').pop()!.trim().toLowerCase();
  const names = useMemo(() => {
    const have = new Set(split(f.who, /,/).map((x) => x.toLowerCase()));
    return typing ? view.people.filter((p) => p.toLowerCase().includes(typing) && !have.has(p.toLowerCase())).slice(0, 5) : [];
  }, [f.who, typing, view.people]);
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.title.trim() || !day) return;
    // A first name only one person has is that person.
    const whole = (who: string) => {
      const fits = view.people.filter((p) => p.toLowerCase().startsWith(`${who.toLowerCase()} `));
      return fits.length === 1 && !view.people.includes(who) ? fits[0] : who;
    };
    const its = { time: f.time, where: f.where, attendees: split(f.who, /[,;]/).map(whole), project: f.project };
    const topics = split(f.about, /\n/);
    const made = f.round === 'Once'
      ? workCall<string>('meetings', 'add-meeting', { ...its, title: f.title, date: day, agenda: topics })
      : workCall<string>('meetings', 'add-series', { ...its, name: f.title, cadence: f.round, day: WEEKDAYS[(new Date(`${day}T12:00:00`).getDay() + 6) % 7], standing: topics }).then((series) => workCall<string>('meetings', 'next-in-series', series));
    const open = (path: string) => A.openPath(path, { where: 'current' });
    let path = '';
    const did = await workDid(made.then((p) => (path = p)), `${f.title.trim()} is in your notes.`, stay ? { label: 'Open it', run: () => open(path) } : undefined);
    if (!did) return;
    onClose();
    if (!stay) open(did);
  };
  return (
    <Slip wide onClose={onClose} name="New meeting">
      <form className="d-slip-in" onSubmit={(e) => void add(e)}>
        <h2>New meeting</h2>
        <div className="d-form">
          <div data-wide><Field name="What it is"><input className="d-box" autoFocus required value={f.title} onChange={set('title')} placeholder="Fit-out progress" /></Field></div>
          <Field name="Day" help={f.day && !day ? 'Say it like Tuesday, tomorrow or 29 December.' : day && dayWords(day, view.today).toLowerCase() !== f.day.trim().toLowerCase() ? dayWords(day, view.today) : undefined}><input className="d-box" value={f.day} onChange={set('day')} onFocus={(e) => e.target.select()} /></Field>
          <Field name="Time"><input className="d-box" value={f.time} onChange={set('time')} placeholder="10 am" /></Field>
          <div data-wide>
            <Field name="Who is coming"><input className="d-box" value={f.who} onChange={set('who')} placeholder="Names, with commas between" /></Field>
            {names.length > 0 && <div className="pp-names">{names.map((n) => <Btn key={n} kind="quiet" onClick={() => setF((x) => ({ ...x, who: `${[...x.who.split(',').slice(0, -1).map((y) => y.trim()), n].join(', ')}, ` }))}>{n}</Btn>)}</div>}
          </div>
          <Field name="Where, or its link"><input className="d-box" value={f.where} onChange={set('where')} /></Field>
          <Field name="For which project">
            <select className="d-box" value={f.project} onChange={set('project')}>
              <option value="">None</option>
              {view.projects.map((p) => <option key={p.path} value={p.path}>{p.name}</option>)}
            </select>
          </Field>
          <div data-wide><Field name="What to talk about" help="One thing a line."><textarea className="d-box" rows={3} value={f.about} onChange={set('about')} /></Field></div>
          {view.seriesOn && <div data-wide><div className="d-field"><span>How often</span><PickOne name="How often" value={f.round} onChange={(round) => setF((x) => ({ ...x, round }))} of={ROUND} /></div></div>}
        </div>
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={onClose}>Cancel</Btn>
          <Btn kind="main" type="submit" disabled={!f.title.trim() || !day}>Add it</Btn>
        </div>
      </form>
    </Slip>
  );
}
