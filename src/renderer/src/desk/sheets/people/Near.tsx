// A person as a thing, beside the list: how to reach them, what is owed either way to tick there, how often you meet, and
// the projects you share.

import { useMemo, useRef, useState } from 'react';
import { rhythmSays } from '../../../../../shared/contact-beat';
import { isoDay } from '../../../../../shared/days';
import { addDays } from '../../../../../shared/hub';
import type { PersonAction, PersonCard } from '../../../../../shared/people';
import { todayDay } from '../../../../../shared/timeline';
import { openMenu } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { openPersonPage } from '../../../state/openRef';
import { useApp } from '../../../state/store';
import { HALF_YEAR, Rhythm, Ring, Who } from '../../kit/figures';
import { Btn, Tick } from '../../kit/parts';
import { bare } from '../meeting/say';
import { dayOfCard, Far, standOf } from '../projects/bits';
import { useCards } from '../projects/cards';
import { copyIt, dayOwed, Name, nextSays, type Owed, Owes, personMenu, timesOf, useOwed, what } from './bits';
import { doing, firstName, spokeToday, useCard } from './data';
import { type Known, knownOf } from './known';

/** What one side owes, each ticked here or pressed to go to where it is written; the rest are on their page. */
export function OwedList({ name, items, late, owed, today, most = 5, whose }: { name: string; items: readonly PersonAction[]; late: number; owed: Owed; today: string; most?: number; whose: string }) {
  if (!items.length) return null;
  return (
    <section className="pp-owed">
      <h3>{name}<Owes items={items} late={late} today={today} /></h3>
      <ul>
        {items.slice(0, most).map((x) => {
          const job = owed.at(x);
          const done = !!job && (owed.api.ticked.get(job.t.key) ?? job.t.done);
          return (
            <li key={x.id} data-done={done || undefined}>
              {job && <Tick on={done} name={`${done ? 'Not done' : 'Done'}: ${doing(x)}`} disabled={!owed.api.canEdit} onChange={(on) => owed.api.tick(job.t, on)} />}
              <button type="button" onClick={(e) => (job ? A.openAtLine(x.path, job.t.line, A.whereOf(e)) : A.openPath(x.path, { line: x.line, where: A.whereOf(e) }))}>{doing(x)}</button>
              {x.date && items.length > 1 && <time dateTime={x.date} data-late={x.date < today || undefined}>{dayOwed(x, owed)}</time>}
            </li>
          );
        })}
      </ul>
      {items.length > most && <p>And <button type="button" className="d-link" onClick={(e) => openPersonPage(whose, A.whereOf(e))}>{items.length - most} more</button>.</p>}
    </section>
  );
}

/** How to reach somebody: an address is written to, a number copied. */
export function Reach({ c }: { c: PersonCard }) {
  if (!c.email && !c.phone) return null;
  return (
    <p className="pp-call">
      {c.email && <button type="button" className="d-link" title="Write to them" onClick={() => window.open(`mailto:${c.email}`)}>{c.email}</button>}
      {c.phone && <button type="button" className="d-link" title="Copy the number" onClick={() => copyIt(c.phone!, 'Phone number')}>{c.phone}</button>}
    </p>
  );
}

/** How often you meet: drawn from the second time on, said from the first. */
export function Meets({ k, today }: { k: Known; today: string }) {
  const times = useMemo(() => timesOf(k.c), [k.c]);
  const next = k.c.nextMeeting;
  const says = <><span className={k.quiet ? 'pp-quiet' : undefined}>{rhythmSays(k.rhythm)}</span> {k.wanted ? `You wanted to be in touch ${k.wanted}.` : next && <>{nextSays(k, today)}: <button type="button" className="d-link" onClick={(e) => next.path && A.openMeeting(next.path, A.whereOf(e))}>{bare(next.title)}</button>.</>}</>;
  if (!times.met.length && !times.next) return k.quiet ? <p className="pp-quiet">{k.quiet}</p> : null;
  const lately = times.met.filter((t) => t.iso >= addDays(today, -HALF_YEAR)).length;
  if (!lately || lately + Number(!!times.next) < 2) return <p>{says}</p>;
  return <Rhythm of={times.met} next={times.next} today={today} usual={k.rhythm.usual} say={says} name={`When you met ${firstName(k.c)}`} onOpen={(id, e) => id && A.openMeeting(id, A.whereOf(e))} />;
}

/** The projects you share, each as far as it has come. `days`: with the day each is due, where there is room to say it. */
export function Shared({ c, most = 6, days }: { c: PersonCard; most?: number; days?: boolean }) {
  const cards = useCards();
  const [all, setAll] = useState(false);
  const today = todayDay();
  const of = useMemo(() => c.projects.map((p) => ({ p, card: cards?.find((x) => x.path === p.path) })), [c.projects, cards]);
  if (!of.length) return null;
  const shown = all || of.length <= most + 1 ? of : of.slice(0, most);
  return (
    <ul className="pp-shared">
      {shown.map(({ p, card }) => {
        const due = days && card && standOf(card, today).open ? dayOfCard(card, today) : null;
        return (
          <li key={p.id}>
            <button type="button" onClick={(e) => p.path && A.openPath(p.path, { where: A.whereOf(e) })}>
              {card ? <Far c={card} today={today} size={34} /> : <Ring part={null} size={34} />}
              <span>{card?.name ?? p.title}{due && <small data-late={due.late || undefined}>{due.words}</small>}</span>
            </button>
          </li>
        );
      })}
      {shown.length < of.length && <li><Btn kind="quiet" onClick={() => setAll(true)}>All {of.length}</Btn></li>}
    </ul>
  );
}

export function NearPerson({ at }: { at: string }) {
  const { data } = useCard(at);
  // The last one stays until the next is read, so the slip doesn't blink as the pointer goes down the list.
  const had = useRef<PersonCard | null>(null);
  if (data) had.current = data.card;
  const card = had.current;
  const notes = useApp((s) => s.byPath);
  const canEdit = useApp((s) => s.canEdit);
  const owed = useOwed();
  const today = isoDay(new Date());
  const k = useMemo(() => (card ? knownOf(card, today, notes) : null), [card, today, notes]);
  if (!k) return null;
  const { c } = k;
  const first = firstName(c);
  return (
    <div className="tk-look pp-side">
      <header>
        <Who name={c.name} size="big" />
        <div>
          <button type="button" className="d-look-name" onClick={(e) => openPersonPage(c.id, A.whereOf(e))}><Name k={k} /></button>
          <p className="d-facts">{what(c).map((w) => <span key={w}>{w}</span>)}</p>
        </div>
      </header>
      <Reach c={c} />
      <OwedList name={`You owe ${first}`} items={c.youOweItems} late={k.owe.late} owed={owed} today={today} whose={c.id} />
      <OwedList name={`${first} owes you`} items={c.owesYouItems} late={k.owed.late} owed={owed} today={today} whose={c.id} />
      {(k.rhythm.days.length > 0 || c.nextMeeting) && <section><h3>When you met</h3><Meets k={k} today={today} /></section>}
      {c.projects.length > 0 && <section><h3>Projects together</h3><Shared c={c} /></section>}
      {c.people.length > 0 && <section><h3>Who is there</h3><ul className="pp-there">{c.people.slice(0, 6).map((p) => <li key={p.id}><button type="button" onClick={(e) => openPersonPage(p.id, A.whereOf(e))}>{p.title}</button></li>)}</ul></section>}
      <footer>
        <Btn title="Their page: everything with them" onClick={(e) => openPersonPage(c.id, A.whereOf(e))}>Open</Btn>
        {c.path && c.type === 'person' && canEdit && <Btn kind="quiet" onClick={() => spokeToday(c.path!, first)}>Spoke today</Btn>}
        <Btn kind="quiet" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, personMenu(c, canEdit))}>More</Btn>
      </footer>
    </div>
  );
}
