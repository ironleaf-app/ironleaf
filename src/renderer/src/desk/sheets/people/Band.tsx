// Somebody at the top of their own page, and of their note: how to reach them, how often you meet with the usual gap
// marked, what each of you has promised, and the projects you share, each as far as it has come. A part that has nothing
// true to draw isn't there, and the rest take its room.

import { useMemo, type ReactNode } from 'react';
import { longWords } from '../../../../../shared/contact-beat';
import { isoDay } from '../../../../../shared/days';
import { daysApart } from '../../../../../shared/hub';
import type { PersonAction, PersonCard } from '../../../../../shared/people';
import * as A from '../../../state/actions';
import { openPersonPage } from '../../../state/openRef';
import { useApp } from '../../../state/store';
import { Bricks, Who } from '../../kit/figures';
import { Btn } from '../../kit/parts';
import { copyIt, useOwed } from './bits';
import { firstName, spokeToday, useCard } from './data';
import { type Known, knownOf } from './known';
import { Meets, OwedList, Shared } from './Near';

export type Side = 'owe' | 'owed';
export const keptBy = (c: PersonCard, side: Side) => c.doneItems.filter((d) => d.side === (side === 'owe' ? 'you owe' : 'they owe'));

/** "5 open, 1 late, 3 kept"; one alone says how late it is. */
function saysOf(items: readonly PersonAction[], late: number, kept: number, today: string): string {
  const open = !items.length ? '' : !late ? `${items.length} open` : items.length > 1 ? `${items.length} open, ${late} late` : `${longWords(daysApart(items[0].date!, today))} late`;
  return [open, kept ? `${kept} kept` : ''].filter(Boolean).join(', ');
}

/** What each has promised, a brick for each: the kept ones, then the late, then the open. Pressed, it goes to them. */
function Promises({ k, today, onSide }: { k: Known; today: string; onSide(side: Side): void }) {
  const { c } = k;
  const first = firstName(c);
  const sides = ([['owe', `You owe ${first}`, c.youOweItems], ['owed', `${first} owes you`, c.owesYouItems]] as const).map(([side, name, items]) => ({ side, name, items, kept: keptBy(c, side).length })).filter((s) => s.items.length + s.kept);
  if (!sides.length) return null;
  return (
    <div className="pp-between">
      <h2>Between you</h2>
      {sides.map((s) => (
        <button key={s.side} type="button" className="g-press" data-late={k[s.side].late || undefined} onClick={() => onSide(s.side)}>
          <b>{s.name}</b>
          <Bricks done={s.kept} late={k[s.side].late} open={k[s.side].open} most={20} />
          <small>{saysOf(s.items, k[s.side].late, s.kept, today)}</small>
        </button>
      ))}
    </div>
  );
}

const hasMet = (k: Known) => k.rhythm.days.length > 0 || !!k.c.nextMeeting || !!k.quiet;

/** On their page. `children` is how to reach them, changed where it stands. */
export function Band({ k, today, onSide, children }: { k: Known; today: string; onSide(side: Side): void; children: ReactNode }) {
  return (
    <section className="pp-tie" aria-label={`You and ${firstName(k.c)}`}>
      <div>
        {children}
        {hasMet(k) && <div className="pp-often"><h2>How often you meet</h2><Meets k={k} today={today} /></div>}
        <Promises k={k} today={today} onSide={onSide} />
        {k.c.projects.length > 0 && <div className="pp-together"><h2>Projects together</h2><Shared c={k.c} most={8} days /></div>}
      </div>
    </section>
  );
}

// Read before, so a note opened again has its band at once and its words don't move.
const read = new Map<string, PersonCard>();

/** On their own note, above its words: the same in little, with what is owed to tick there. */
export function NoteBand({ path, canEdit }: { path: string; canEdit: boolean }) {
  const { data } = useCard(path);
  if (data?.card) read.set(path, data.card);
  const card = data ? data.card : read.get(path);
  const notes = useApp((s) => s.byPath);
  const owed = useOwed();
  const today = isoDay(new Date());
  const k = useMemo(() => (card ? knownOf(card, today, notes) : null), [card, today, notes]);
  if (card === undefined) return <div className="pp-tie" data-waiting />;
  if (!k) return null;
  const { c } = k;
  const first = firstName(c);
  const open = c.youOweItems.length + c.owesYouItems.length > 0;
  return (
    <section className="pp-tie" data-note aria-label={`You and ${first}`}>
      <div>
        <div className="pp-at">
          <Who name={c.name} size="big" />
          <div>
            <button type="button" className="d-link" title="Their page: what is owed, when you met and everywhere they turn up" onClick={(e) => openPersonPage(c.id, A.whereOf(e))}>Everything about {c.name}</button>
            <p>
              {c.email && <Btn kind="quiet" title={`Write to ${c.email}`} onClick={() => window.open(`mailto:${c.email}`)}>Write</Btn>}
              {c.phone && <Btn kind="quiet" title={`Copy ${c.phone}`} onClick={() => copyIt(c.phone!, 'Phone number')}>Copy number</Btn>}
              {c.type === 'person' && canEdit && <Btn kind="quiet" title={`Note that you were in touch with ${first} today`} onClick={() => void spokeToday(path, first)}>Spoke today</Btn>}
            </p>
          </div>
        </div>
        {hasMet(k) && <div className="pp-often"><h2>How often you meet</h2><Meets k={k} today={today} /></div>}
        {open && (
          <div className="pp-sides">
            <OwedList name={`You owe ${first}`} items={c.youOweItems} late={k.owe.late} owed={owed} today={today} most={3} whose={c.id} />
            <OwedList name={`${first} owes you`} items={c.owesYouItems} late={k.owed.late} owed={owed} today={today} most={3} whose={c.id} />
          </div>
        )}
        {c.projects.length > 0 && <div className="pp-together"><h2>Projects together</h2><Shared c={c} most={3} /></div>}
      </div>
    </section>
  );
}
