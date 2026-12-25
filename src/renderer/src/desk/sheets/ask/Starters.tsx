// Questions to begin with, from the day as it stands. Each shows what it is about before it is asked: the late ones, the
// people in the next meeting, how far the project is, the day itself.

import type { ReactNode } from 'react';
import { dayStarts, type DayFacts, type DayStart } from '../../../../../shared/search-ask-87';
import { isoDay, readDay, todayDay } from '../../../../../shared/timeline';
import { begin, useDayFacts } from '../../asks';
import { Bricks, Leaf, Ring, Whos } from '../../kit/figures';
import { Part, Row, Rows } from '../../kit/parts';
import { useJobs, type Job } from '../../work/jobs';
import { isLate, isMine, useCards, type Card } from '../projects/cards';
import { plain } from '../projects/edit';
import { dayWords } from '../projects/say';
import { many } from '../today/say';

const some = (n: number, one: string, more: string) => (n ? `${many(n)} ${n === 1 ? one : more}` : '');
const list = (parts: string[]) => parts.filter(Boolean).join(' and ');
const cap = (s: string) => s.charAt(0).toLocaleUpperCase('en-AU') + s.slice(1);
/** "in an hour and 19 minutes". */
function until(at: number): string {
  const all = Math.max(1, Math.round((at - Date.now()) / 60_000));
  const [h, m] = [Math.floor(all / 60), all % 60];
  return `in ${list([h ? (h === 1 ? 'an hour' : `${h} hours`) : '', m ? `${m} ${m === 1 ? 'minute' : 'minutes'}` : ''])}`;
}

export function Starters({ hasProjects }: { hasProjects: boolean }) {
  const day = useDayFacts(true);
  const { jobs } = useJobs();
  const cards = useCards();
  if (!day) return null;
  const mine = (jobs ?? []).filter(isMine);
  const late = mine.filter(isLate).toSorted((a, b) => (a.info.offset ?? 0) - (b.info.offset ?? 0));
  const facts: DayFacts = jobs ? { ...day, overdue: late.length } : day;
  const about = aboutOf({ facts, late, due: mine.filter((j) => j.info.offset === 0).length, project: cards?.find((c) => c.name === day.recentProject) });
  return (
    <Part name="To start with">
      <Rows name="Questions to start with" className="a-starts">
        {dayStarts(facts, hasProjects).map((s) => {
          const [figure, say] = about(s.about);
          return <Row key={s.ask} lead={<span className="a-lead">{figure}</span>} name={s.ask} say={say} onOpen={() => begin(s.ask)} />;
        })}
      </Rows>
    </Part>
  );
}

function aboutOf({ facts, late, due, project }: { facts: DayFacts; late: Job[]; due: number; project?: Card }) {
  const today = isoDay(todayDay());
  return (kind: DayStart['about']): [ReactNode, string?] => {
    if (kind === 'late' && late.length) {
      const [first] = late;
      const days = -(first.info.offset ?? 0);
      const title = plain(first.info.title || first.t.words);
      return [<Bricks key="f" late={late.length} open={0} most={4} />, late.length === 1 ? `${title}, by ${days} ${days === 1 ? 'day' : 'days'}` : `${title} is the oldest, by ${days} ${days === 1 ? 'day' : 'days'}`];
    }
    if (kind === 'next' && facts.next) {
      const { title, people = [], at } = facts.next;
      return [people.length ? <Whos key="f" of={people.map(plain)} most={1} /> : <Leaf key="f" iso={today} today={today} />, cap([title && facts.next.with ? plain(title).replace(/^\d{4}-\d{2}-\d{2}\s+/, '') : '', at ? until(at) : ''].filter(Boolean).join(', '))];
    }
    if (kind === 'project' && project) {
      const on = readDay(project.due, todayDay());
      return [<Ring key="f" part={project.far?.part ?? null} due={project.gone} size={38} />, cap([project.far ? `${Math.round(project.far.part * 100)}% done` : '', on !== null ? `due ${dayWords(isoDay(on), todayDay(), false)}` : ''].filter(Boolean).join(', '))];
    }
    if (kind === 'day') return [<Leaf key="f" iso={today} today={today} />, cap(list([some(due, 'task is due', 'tasks are due'), some(late.length, 'is late', 'are late')])) || 'Nothing is due'];
    return [null];
  };
}
