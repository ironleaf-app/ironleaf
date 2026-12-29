// One person in the family: their week, what they are working towards, milestones, documents and photos.

import { ageOn, daysFrom, forPerson, nextBirthday } from '../../../../../../shared/family';
import { todayIso } from '../../../../../../shared/health';
import * as A from '../../../../state/actions';
import { openPersonByName } from '../../../../state/openRef';
import { useApp } from '../../../../state/store';
import { Who } from '../../../kit/figures';
import { Facts } from '../../../kit/pack';
import { Btn, None, Part, Rows } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { dayShort, whenSaid } from '../self/days';
import { Put } from '../self/Put';
import { AlbumPrints } from './Albums';
import { eventForm, milestoneForm, rewardForm } from './forms';
import { MilestoneRow, PaperRow, Rewards } from './Keeps';
import { Seven } from './Seven';
import { FamilySheet, firstOf, papersOf, same, type FamilyProps } from './Sheet';
import { did, openPhotosOf, writeFacts } from './useFamily';

export function MemberPage({ tab, state, mem, path }: FamilyProps & { path: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const m = state.members.find((x) => x.path === path);
  if (!m) return <FamilySheet tab={tab} state={state} record={{ title: 'They aren’t here any more', from: 'overview' }}><None title="Their card is gone">It may have been moved, or deleted.</None></FamilySheet>;
  const today = todayIso();
  const next = daysFrom(state.calendar, state.members, today, 7).flatMap((d) => forPerson(d.items, m.name))[0];
  const milestones = state.calendar.milestones.filter((x) => x.who.some((w) => same(w, m.name))).sort((a, b) => b.date.localeCompare(a.date));
  const rewards = state.rewards.filter((r) => same(r.who, m.name));
  const papers = papersOf(state, m);
  const albums = mem?.people.find((p) => same(p.name, m.name))?.albums.flatMap((a) => mem.albums.filter((x) => x.path === a)) ?? [];
  const birthday = nextBirthday(m.born, today);
  const lede = [
    next ? `${next.what || 'Something'} is next, ${whenSaid(next.day)}.` : 'Nothing is on this week.',
    birthday && birthday.in <= 60 && `${firstOf(m.name)} turns ${birthday.age} ${whenSaid(birthday.day)}.`,
  ].filter(Boolean).join(' ');
  const set = (key: string) => (v: string) => void did(writeFacts(m.path, (doc) => { if (v) doc.set(key, v); else if (key === 'family') doc.set(key, true); else doc.delete(key); if (!doc.get('sensitivity')) doc.set('sensitivity', 'family'); }));
  return (
    <FamilySheet
      tab={tab}
      state={state}
      record={{ title: m.name, from: 'overview', path: m.path }}
      lede={lede}
      menu={() => [
        { label: `Everything about ${firstOf(m.name)}`, icon: 'person', run: () => void openPersonByName(m.name) },
        { label: `Photos of ${firstOf(m.name)}`, icon: 'image', run: () => openPhotosOf(m.name) },
        { label: 'Show the documents’ folder', icon: 'folder', run: () => void A.revealInExplorer(`${state.folder}/Files`) },
      ]}
      acts={<Btn kind="main" disabled={!canEdit} onClick={() => eventForm(state, undefined, today, m.name)}>Put something on their week</Btn>}
      top={
        <Part name="The next seven days">
          <Seven days={daysFrom(state.calendar, state.members, today, 7).map((d) => ({ ...d, items: forPerson(d.items, m.name) }))} state={state} today={today} only={m.name} />
        </Part>
      }
    >
      <Part name={<span className="pk-line"><Who name={m.name} />About {firstOf(m.name)}</span>}>
      <Facts
        of={[
          ['They are your', <Put name="They are your" value={m.relation ?? ''} onSave={set('family')} />],
          ['Born', <Put name="Born" kind="date" value={m.born ?? ''} shown={m.born && `${dayShort(m.born, '')}, ${ageOn(m.born, today)} now`} onSave={set('born')} />],
          ['School', <Put name="School" value={m.school ?? ''} onSave={set('school')} />],
        ]}
      />
      </Part>
      <Part name="Working towards" acts={<Btn kind="quiet" disabled={!canEdit} onClick={() => rewardForm(state, m.name)}>Add</Btn>}>
        {rewards.length ? <Rewards of={rewards} /> : <p className="d-said">A habit ticked each day, and what it earns along the way.</p>}
      </Part>
      <Part name="Milestones" count={milestones.length || undefined} acts={<Btn kind="quiet" disabled={!canEdit} onClick={() => milestoneForm(state, undefined, m.name)}>Keep one</Btn>}>
        {milestones.length ? <Rows name="Milestones">{milestones.map((x) => <MilestoneRow key={x.row} m={x} state={state} alone />)}</Rows> : <p className="d-said">Firsts, awards and big moments.</p>}
      </Part>
      <Part name="Documents" count={papers.length || undefined}>
        {papers.length ? <Rows name="Documents">{papers.map((d) => <PaperRow key={d.path} d={d} />)}</Rows> : <p className="d-said">What is kept in {m.name}’s own folder, or linked on their card, is listed here.</p>}
      </Part>
      {albums.length > 0 && <Part name="Albums" count={albums.length} acts={<Btn kind="quiet" onClick={() => openPhotosOf(m.name)}>{cap(`photos of ${firstOf(m.name)}`)}</Btn>}><AlbumPrints of={albums} /></Part>}
    </FamilySheet>
  );
}
