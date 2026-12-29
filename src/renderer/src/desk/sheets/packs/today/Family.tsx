// Today's lines for the family: what is on today and tomorrow, a birthday coming, a reward earned, something needed
// soon, and an album from this day in another year.

import { dayOf, nextBirthday, type Happening } from '../../../../../../shared/family';
import { clashes } from '../../../../../../shared/duties';
import { addDays, timeWords, todayIso } from '../../../../../../shared/health';
import { moduleOn, partOn } from '../../../../../../shared/life-modules';
import * as A from '../../../../state/actions';
import { openModule, useModules } from '../../../../state/modules';
import { useWork } from '../../../../state/workModules';
import { cap, Line } from '../../today/Line';
import { many } from '../../today/say';
import { openAlbum, openCreative, openMember, useFamily, type Memories } from '../family/useFamily';
import { whenSaid } from '../self/days';

/** Nothing is asked of a pack that is off. */
export const FamilyLine = () => (moduleOn(useModules(), 'family') ? <Lines /> : null);

function Lines() {
  const sw = useModules();
  const { state } = useFamily();
  const { data: mem } = useWork<Memories>('memories', 'model', []);
  if (!state) return null;
  const on = (part: string) => partOn(sw, 'family', part);
  const today = todayIso();
  const happens = (h: Happening, tomorrow: boolean) => ({ key: `${tomorrow}${h.kind}${h.row ?? h.what}`, say: `${h.what || 'Something'}${tomorrow ? ' tomorrow' : h.time ? '' : ' today'}${h.time ? ` at ${timeWords(h.time)}` : ''}`, more: [h.who.join(', '), h.where].filter(Boolean).join(', '), open: () => openModule('family') });
  const lines: { key: string; say: string; more?: string; open(): void }[] = [
    // Two things that can't both be so, today or tomorrow, come first of the five.
    ...(on('calendar') ? clashes(state.calendar, state.members, state.duties, [today, addDays(today, 1)]).map((c) => ({ key: c.words, say: c.words.replace(/\.$/, ''), open: () => (c.from ? void A.openAtLine(c.from.path, c.from.line) : openModule('family')) })) : []),
    ...(on('calendar') ? [...dayOf(state.calendar, state.members, today).map((h) => happens(h, false)), ...dayOf(state.calendar, state.members, addDays(today, 1)).map((h) => happens(h, true))] : []),
    // Today's and tomorrow's birthdays are among the days above.
    ...state.members.flatMap((m) => { const b = nextBirthday(m.born, today); return b && b.in > (on('calendar') ? 1 : -1) && b.in <= 7 ? [{ key: `b${m.path}`, say: `${m.name} turns ${b.age} ${whenSaid(b.day)}`, open: () => openMember(m.path) }] : []; }),
    ...(on('rewards') ? state.rewards.filter((r) => r.earned).map((r) => ({ key: r.path, say: `${r.who} has earned ${r.earned!.reward.toLowerCase()}`, more: `${r.habit}, ${r.earned!.at} days in a row`, open: () => openModule('family', 'rewards') })) : []),
    ...(on('creative') ? (mem?.dueSoon ?? []).map((c) => ({ key: c.path, say: `${c.name} ${c.dueDays! < 0 ? 'was' : 'is'} needed ${whenSaid(c.due!)}`, more: c.occasion, open: () => openCreative(c.path) })) : []),
    ...(on('albums') && on('onthisday') ? (mem?.onThisDay ?? []).slice(0, 1).map((x) => ({ key: x.album.path, say: `${x.years === 1 ? 'A year' : `${cap(many(x.years))} years`} ago: ${x.album.name}`, open: () => openAlbum(x.album.path) })) : []),
  ];
  return <>{lines.slice(0, 5).map((l) => <Line key={l.key} say={`${l.say}.`} more={l.more || undefined} open={l.open} />)}</>;
}
