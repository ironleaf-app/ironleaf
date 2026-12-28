// What the family keeps: milestones by year, habits that earn a reward, and each person's documents.

import { useState, type ReactNode } from 'react';
import type { FamilyState } from '../../../../../../main/modules';
import { ageOn, readReward, type Milestone, type Reward } from '../../../../../../shared/family';
import { addDays, todayIso } from '../../../../../../shared/health';
import { plural } from '../../../../../../shared/words';
import * as A from '../../../../state/actions';
import { useApp } from '../../../../state/store';
import { Life, lifeOver, Ring, Squares, Who, Whos } from '../../../kit/figures';
import { LIST_KEYS, Numbers } from '../../../kit/pack';
import { Btn, None, Row, Tool } from '../../../kit/parts';
import { many } from '../../today/say';
import { Card, Cards } from '../card';
import { Goes, Ledger as Records } from '../ledger';
import { shortDay } from '../ph';
import { Change } from '../pw/parts';
import { dayShort, whenSaid } from '../self/days';
import { Cell, NewLine, numberIn } from '../self/Put';
import { inTurn } from '../self/turns';
import { milestoneForm, rewardForm } from './forms';
import { FamilySheet, Names, papersOf, same, type FamilyProps } from './Sheet';
import { did, F, openMember, writeFacts } from './useFamily';

export function MilestoneRow({ m, state, alone }: { m: Milestone; state: FamilyState; alone?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Row
      name={m.what || 'No words yet'}
      facts={!alone && m.who.length > 0 && <span><Names of={m.who} state={state} /></span>}
      aside={dayShort(m.date)}
      onOpen={canEdit ? () => milestoneForm(state, m) : undefined}
      menu={canEdit ? () => [{ label: 'Change it', icon: 'pencil', run: () => milestoneForm(state, m) }, { label: 'Delete', icon: 'trash', danger: true, run: () => void did(F().remove('Milestones', m.row), `${m.what || 'The milestone'} is deleted.`, () => F().add('Milestones', { Date: m.date, Who: m.who.join(', '), Milestone: m.what })) }] : undefined}
    />
  );
}

const milestoneRow = (m: Milestone, change: Partial<Record<'Date' | 'Who' | 'Milestone', string>> = {}) => ({ Date: m.date, Who: m.who.join(', '), Milestone: m.what, ...change });

export function MilestonesPage({ tab, state }: FamilyProps) {
  const canEdit = useApp((s) => s.canEdit);
  const [who, setWho] = useState('');
  const today = todayIso();
  const kept = state.calendar.milestones.toSorted((a, b) => b.date.localeCompare(a.date));
  const of = (name: string) => kept.filter((m) => m.who.some((w) => same(w, name)));
  const all = who ? of(who) : kept;
  const last = all.find((m) => m.what && m.date <= today);
  const next = all.filter((m) => m.what && m.date > today).at(-1);
  const called = (m: Milestone) => (m.what === 'Birthday' && m.who[0] ? `${m.who[0]}’s birthday` : m.what || 'No words yet');
  const agedThen = (m: Milestone) => { const born = m.who.length === 1 && state.members.find((x) => same(x.name, m.who[0]))?.born; return born ? ageOn(born, m.date) : null; };
  const set = (m: Milestone, change: Parameters<typeof milestoneRow>[1]) => did(F().set('Milestones', m.row, milestoneRow(m, change)), 'Changed.', () => F().set('Milestones', m.row, milestoneRow(m)));
  return (
    <FamilySheet
      tab={tab}
      state={state}
      here="milestones"
      keys={kept.length > 0 && LIST_KEYS}
      lede={[next && `Next is ${called(next)}, ${whenSaid(next.date)}.`, last && `The latest was ${last.what}, ${whenSaid(last.date)}.`].filter(Boolean).join(' ') || 'Firsts, awards and big moments, by person and day.'}
      acts={<Btn kind="main" disabled={!canEdit} onClick={() => milestoneForm(state, undefined, who)}>Keep a milestone</Btn>}
    >
      <Numbers name="Milestones by person" value={who || undefined} onChange={(id) => setWho(id === who ? '' : id)} of={state.members.map((m) => of(m.name).length > 0 && { id: m.name, n: of(m.name).length, label: m.name, draw: <Who name={m.name} /> })} />
      {all.length > 0 ? (
        <Records
          name="Milestones"
          first="What happened"
          of={all}
          id={(m) => String(m.row)}
          title={called}
          open={canEdit ? (m) => milestoneForm(state, m) : undefined}
          cols={[
            { name: 'Who', from: 'm', by: (m) => m.who.join(', '), under: false, cell: (m) => m.who.length > 0 && <><Whos of={m.who} /><span><Names of={m.who} state={state} /></span></> },
            { name: 'Age then', n: true, from: 'l', by: agedThen, under: 'aged', cell: (m) => agedThen(m) ?? '' },
            { name: 'Day', n: true, by: (m) => m.date, cell: (m) => <Change name="Day" kind="date" value={m.date} shown={shortDay(m.date, today)} save={(v) => set(m, { Date: v })} /> },
          ]}
          menu={(m) => [{ label: 'Change it', icon: 'pencil', disabled: !canEdit, run: () => milestoneForm(state, m) }, { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void did(F().remove('Milestones', m.row), `${m.what || 'The milestone'} is deleted.`, () => F().add('Milestones', milestoneRow(m))) }]}
        />
      ) : <None title="None kept yet">Each one is a line, a day and a person.</None>}
    </FamilySheet>
  );
}

/** Trackers as cards: how near the next reward is, the last fortnight ticked where it stands, and what each run earns. */
export function Rewards({ of, state }: { of: Reward[]; state?: FamilyState }) {
  const canEdit = useApp((s) => s.canEdit);
  const today = todayIso();
  // Worked out from the note as it stands, so a change made right after another keeps both.
  const ladder = (r: Reward, change: (now: { at: number; reward: string }[]) => { at: number; reward: string }[]) =>
    writeFacts(r.path, (doc) => {
      const sorted = change(readReward(r.path, r.title, doc.toJS() as Record<string, unknown>, '').rewards).sort((a, b) => a.at - b.at);
      doc.set('milestones', doc.createNode(sorted.map((x) => x.at), { flow: true }));
      doc.set('rewards', doc.createNode(Object.fromEntries(sorted.map((x) => [String(x.at), x.reward || `Day ${x.at}`])), { flow: true }));
    });
  const mark = (r: Reward) => (iso: string) => {
    const was = r.streak.days.find((d) => d.day === iso)?.yes ?? null;
    void did(inTurn(() => F().mark(r.path, iso, was === null ? true : was ? false : null)));
  };
  return (
    <Cards name="Working towards" wide>
      {of.map((r) => {
        const next = r.streak.next;
        const prize = r.rewards.find((x) => x.at === next?.at)?.reward;
        const given = r.rewards.filter((x) => x.claimed).length;
        const by = (n: ReactNode, words: string) => <span className="gl-by"><b>{n}</b><small>{words}</small></span>;
        return (
          <Card
            key={r.path}
            figure={<Ring size={72} part={next ? r.streak.current / next.at : 1} tone="ok" name={`${r.habit}: ${plural(r.streak.current, 'day')} in a row${next ? `, ${next.left} more for ${prize ?? 'the next reward'}` : ''}`} />}
            name={r.habit}
            stand={<p className="gl-count">{state && <span><Names of={[r.who]} state={state} /></span>}<span>{r.earned ? `${r.earned.reward} is earned` : next ? `${next.left} more ${next.left === 1 ? 'day' : 'days'} for ${(prize ?? 'the next reward').toLowerCase()}` : 'Every reward is earned'}</span></p>}
            near={r.path}
            menu={() => [{ label: 'Open its note', icon: 'notes', run: () => void A.openPath(r.path, { where: 'beside' }) }, { separator: true }, { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(r.path) }]}
            foot={<>{by(r.streak.current ? plural(r.streak.current, 'day') : 'None', 'in a row now')}{by(r.streak.best ? plural(r.streak.best, 'day') : 'None yet', 'the best run')}{by(given, given === 1 ? 'reward given' : 'rewards given')}</>}
          >
            <Squares row size={24} name={`${r.habit}, the last fortnight`} today={today} of={r.streak.days.map((d) => ({ iso: d.day, is: d.yes === null ? 'none' : d.yes ? 'yes' : 'no' }))} onPick={canEdit ? mark(r) : undefined} />
            <table className="d-table ps-table" aria-label={`What ${r.habit} earns`}>
              <thead><tr><th>What it earns</th><th data-n>Days in a row</th><th>Now</th><th aria-label="Take out" /></tr></thead>
              <tbody>
                {r.rewards.map((x) => (
                  <tr key={x.at}>
                    <td><Cell name="The reward" value={x.reward} onSave={(reward) => reward && void did(ladder(r, (now) => now.map((y) => (y.at === x.at ? { ...y, reward } : y))))} /></td>
                    <td data-n><Cell number name="Days in a row" value={String(x.at)} onSave={(v) => numberIn(v) && void did(ladder(r, (now) => now.map((y) => (y.at === x.at ? { ...y, at: numberIn(v)! } : y))))} /></td>
                    <td data-short>{x.claimed ? 'Given' : r.earned?.at === x.at ? <button type="button" className="d-link" disabled={!canEdit} onClick={() => void did(F().claim(r.path, x.at), `${x.reward} is given.`)}>Earned. Give it</button> : r.streak.current < x.at ? `${x.at - r.streak.current} to go` : 'Earned'}</td>
                    <td><Tool icon="close" name={`Take out ${x.reward}`} disabled={!canEdit} onClick={() => void did(ladder(r, (now) => now.filter((y) => y.at !== x.at)), `${x.reward} is taken out.`, () => ladder(r, (now) => [...now, x]))} /></td>
                  </tr>
                ))}
                <NewLine cells={[{ key: 'reward', name: 'A new reward', hint: 'Add a reward' }, { key: 'at', name: 'After how many days in a row', number: true }]} after={<td colSpan={2} />} onAdd={(v) => { const at = numberIn(v.at); if (!v.reward || !at) return false; void did(ladder(r, (now) => [...now.filter((y) => y.at !== at), { at, reward: v.reward }])); return true; }} />
              </tbody>
            </table>
          </Card>
        );
      })}
    </Cards>
  );
}

export function RewardsPage({ tab, state }: FamilyProps) {
  const canEdit = useApp((s) => s.canEdit);
  const all = state.rewards;
  const earned = all.filter((r) => r.earned);
  const best = all.toSorted((a, b) => b.streak.current - a.streak.current)[0];
  return (
    <FamilySheet
      tab={tab}
      state={state}
      here="rewards"
      lede={earned[0] ? `${earned[0].who} has earned “${earned[0].earned!.reward}”${earned.length > 1 ? `, and ${many(earned.length - 1)} more ${earned.length === 2 ? 'is' : 'are'} waiting to be given` : ''}.` : best?.streak.next ? `${best.habit} has ${best.streak.next.left === 1 ? 'one day' : `${many(best.streak.next.left)} days`} to go for ${(best.rewards.find((x) => x.at === best.streak.next!.at)?.reward || 'the next reward').toLowerCase()}.` : 'A habit ticked each day, and what it earns along the way.'}
      acts={<Btn kind="main" disabled={!canEdit} onClick={() => rewardForm(state)}>Start one</Btn>}
      top={all.length > 0 && <Rewards of={all} state={state} />}
    >
      {!all.length && <None title="Nothing to work towards yet">Pick something done each day, and the first reward it earns.</None>}
    </FamilySheet>
  );
}

export function PaperRow({ d }: { d: FamilyState['documents'][string][number] }) {
  const canEdit = useApp((s) => s.canEdit);
  const late = !!d.expires && d.expires < todayIso();
  return <Row name={d.name.replace(/\.md$/i, '')} aside={d.expires ? `${late ? 'Ran out' : 'Runs out'} ${whenSaid(d.expires)}` : undefined} late={late} onOpen={(e) => void A.openPath(d.path, { where: A.whereOf(e) })} menu={() => [{ label: 'Show in its folder', icon: 'folder', run: () => void A.revealInExplorer(d.path) }, { separator: true }, { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(d.path) }]} />;
}

/** Under three months to go is soon; past its day is late. */
const running = (d: { expires?: string }, today: string) => (!d.expires ? undefined : d.expires < today ? 'late' : d.expires <= addDays(today, 90) ? 'soon' : undefined);

export function PapersPage({ tab, state }: FamilyProps) {
  const canEdit = useApp((s) => s.canEdit);
  const [which, setWhich] = useState('');
  const today = todayIso();
  const all = state.members.flatMap((m) => papersOf(state, m).map((d) => ({ d, m }))).sort((a, b) => (a.d.expires ?? '9').localeCompare(b.d.expires ?? '9'));
  const soon = all.find((x) => x.d.expires);
  const over = lifeOver(all.map((x) => ({ to: x.d.expires })), today, 30);
  const is = (how: string) => all.filter((x) => running(x.d, today) === how);
  const shown = !which ? all : which === 'late' || which === 'soon' ? is(which) : all.filter((x) => x.m.path === which);
  return (
    <FamilySheet
      tab={tab}
      state={state}
      here="documents"
      keys={all.length > 0 && LIST_KEYS}
      lede={all.length ? (soon ? `${soon.d.name.includes(soon.m.name) ? soon.d.name : `${soon.m.name}’s ${soon.d.name}`} ${soon.d.expires! < today ? 'ran' : 'runs'} out ${whenSaid(soon.d.expires!)}.` : 'None of them gives a day it runs out.') : 'Passports, school letters, vaccination records: whatever goes with a person.'}
      acts={<Btn onClick={() => void A.revealInExplorer(`${state.folder}/Files`)}>Show the folder</Btn>}
    >
      <Numbers
        name="Documents"
        value={which || undefined}
        onChange={(id) => setWhich(id === which ? '' : id)}
        of={[
          is('late').length > 0 && { id: 'late', n: is('late').length, label: 'ran out', tone: 'late' },
          is('soon').length > 0 && { id: 'soon', n: is('soon').length, label: is('soon').length === 1 ? 'runs out within three months' : 'run out within three months', tone: 'soon' },
          ...state.members.map((m) => { const n = papersOf(state, m).length; return n > 0 && { id: m.path, n, label: m.name, draw: <Who name={m.name} /> }; }),
        ]}
      />
      {all.length > 0 ? (
        <Records
          name="Family documents"
          first="Document"
          of={shown}
          id={(x) => x.m.path + x.d.path}
          title={(x) => x.d.name.replace(/\.md$/i, '')}
          near={(x) => x.d.path}
          open={(x, e) => void A.openPath(x.d.path, { where: A.whereOf(e) })}
          cols={[
            { name: 'Whose', by: (x) => x.m.name, cell: (x) => <><Who name={x.m.name} size="small" /><Goes className="g-press" onClick={() => openMember(x.m.path)}>{x.m.name}</Goes></> },
            { name: 'How long it lasts', from: 'l', w: 'minmax(180px, 1.4fr)', under: false, cell: (x) => x.d.expires && <Life to={x.d.expires} today={today} over={over} tone={running(x.d, today) === 'late' ? 'bad' : running(x.d, today) === 'soon' ? 'warn' : 'none'} name={`Until ${shortDay(x.d.expires, today)}`} /> },
            { name: 'Runs out', n: true, by: (x) => x.d.expires, cell: (x) => x.d.expires && <span className={running(x.d, today) === 'late' ? 'd-late' : undefined}>{shortDay(x.d.expires, today)}</span> },
          ]}
          menu={(x) => [{ label: 'Show in its folder', icon: 'folder', run: () => void A.revealInExplorer(x.d.path) }, { separator: true }, { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(x.d.path) }]}
        />
      ) : <None title="No documents yet">Press Show the folder and keep each person’s documents in a folder with their name, or link one on their card. The day it runs out is listed too, if its note gives one.</None>}
    </FamilySheet>
  );
}
