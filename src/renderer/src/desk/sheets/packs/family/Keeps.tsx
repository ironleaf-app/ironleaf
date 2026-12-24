// What the family keeps: milestones by year, habits that earn a reward, and each person's documents.

import { useState } from 'react';
import type { FamilyState } from '../../../../../../main/modules';
import { readReward, type Milestone, type Reward } from '../../../../../../shared/family';
import { todayIso } from '../../../../../../shared/health';
import * as A from '../../../../state/actions';
import { useApp } from '../../../../state/store';
import { Btn, None, Part, Pick, Row, Rows, Tool } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { dayShort, whenSaid } from '../self/days';
import { Ledger } from '../self/Ledger';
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

export function MilestonesPage({ tab, state }: FamilyProps) {
  const canEdit = useApp((s) => s.canEdit);
  const [who, setWho] = useState('');
  const all = [...state.calendar.milestones].filter((m) => !who || m.who.some((w) => same(w, who))).sort((a, b) => b.date.localeCompare(a.date));
  const today = todayIso();
  const last = all.find((m) => m.what && m.date <= today);
  const next = all.filter((m) => m.what && m.date > today).at(-1);
  const years = [...new Set(all.map((m) => m.date.slice(0, 4)))];
  return (
    <FamilySheet
      tab={tab}
      state={state}
      here="milestones"
      lede={[next && `Next is ${next.what === 'Birthday' && next.who[0] ? `${next.who[0]}’s birthday` : next.what}, ${whenSaid(next.date)}.`, last && `The latest was ${last.what}, ${whenSaid(last.date)}.`].filter(Boolean).join(' ') || 'Firsts, awards and big moments, by person and day.'}
      acts={<Btn kind="main" disabled={!canEdit} onClick={() => milestoneForm(state, undefined, who)}>Keep a milestone</Btn>}
    >
      {state.members.length > 1 && all.length > 0 && <div className="d-bar"><Pick name="Whose milestones" menu={() => [{ label: 'Everyone', checked: !who, run: () => setWho('') }, { separator: true }, ...state.members.map((m) => ({ label: m.name, checked: who === m.name, run: () => setWho(m.name) }))]}>{who || 'Everyone'}</Pick></div>}
      {years.map((y) => { const of = all.filter((m) => m.date.startsWith(y)); return <Part key={y} name={y} count={of.length}><Rows name={y}>{of.map((m) => <MilestoneRow key={m.row} m={m} state={state} />)}</Rows></Part>; })}
      {!all.length && <None title="None kept yet">Each one is a line, a day and a person.</None>}
    </FamilySheet>
  );
}

/** Trackers: the last fortnight ticked where it stands, then what each run of days earns. */
export function Rewards({ of, state }: { of: Reward[]; state?: FamilyState }) {
  const canEdit = useApp((s) => s.canEdit);
  // Worked out from the note as it stands, so a change made right after another keeps both.
  const ladder = (r: Reward, change: (now: { at: number; reward: string }[]) => { at: number; reward: string }[]) =>
    writeFacts(r.path, (doc) => {
      const sorted = change(readReward(r.path, r.title, doc.toJS() as Record<string, unknown>, '').rewards).sort((a, b) => a.at - b.at);
      doc.set('milestones', doc.createNode(sorted.map((x) => x.at), { flow: true }));
      doc.set('rewards', doc.createNode(Object.fromEntries(sorted.map((x) => [String(x.at), x.reward || `Day ${x.at}`])), { flow: true }));
    });
  return (
    <>
      <Ledger
        name="Each day"
        days={of[0].streak.days.map((d) => d.day)}
        rows={of.map((r) => ({
          key: r.path,
          name: r.habit,
          say: <>{state && <Names of={[r.who]} state={state} more={!!r.streak.next} />}{r.streak.next && `${r.streak.next.left} more for ${(r.rewards.find((x) => x.at === r.streak.next!.at)?.reward ?? 'the next reward').toLowerCase()}`}</>,
          days: r.streak.days.map((d) => d.yes),
          run: r.streak.current,
          onDay: (day, was) => void did(inTurn(() => F().mark(r.path, day, was === null ? true : was ? false : null))),
          menu: () => [{ label: 'Open its note', icon: 'notes', run: () => void A.openPath(r.path, { where: 'beside' }) }, { separator: true }, { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(r.path) }],
        }))}
      />
      {of.map((r) => (
        <div key={r.path} className="d-table-box ps-over">
          <table className="d-table ps-table" aria-label={`What ${r.habit} earns`}>
            <thead><tr><th>{of.length > 1 ? `What “${r.habit}” earns` : 'What it earns'}</th><th data-n>Days in a row</th><th>Now</th><th aria-label="Take out" /></tr></thead>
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
        </div>
      ))}
    </>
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
      lede={earned[0] ? `${earned[0].who} has earned ${earned[0].earned!.reward.toLowerCase()}${earned.length > 1 ? `, and ${many(earned.length - 1)} more ${earned.length === 2 ? 'is' : 'are'} waiting to be given` : ''}.` : best?.streak.next ? `${best.habit} has ${best.streak.next.left === 1 ? 'one day' : `${many(best.streak.next.left)} days`} to go for ${(best.rewards.find((x) => x.at === best.streak.next!.at)?.reward || 'the next reward').toLowerCase()}.` : 'A habit ticked each day, and what it earns along the way.'}
      acts={<Btn kind="main" disabled={!canEdit} onClick={() => rewardForm(state)}>Start one</Btn>}
    >
      {all.length ? <Rewards of={all} state={state} /> : <None title="Nothing to work towards yet">Pick something done each day, and the first reward it earns.</None>}
    </FamilySheet>
  );
}

export function PaperRow({ d }: { d: FamilyState['documents'][string][number] }) {
  const canEdit = useApp((s) => s.canEdit);
  const late = !!d.expires && d.expires < todayIso();
  return <Row name={d.name} aside={d.expires ? `${late ? 'Ran out' : 'Runs out'} ${whenSaid(d.expires)}` : undefined} late={late} onOpen={(e) => void A.openPath(d.path, { where: A.whereOf(e) })} menu={() => [{ label: 'Show in its folder', icon: 'folder', run: () => void A.revealInExplorer(d.path) }, { separator: true }, { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(d.path) }]} />;
}

export function PapersPage({ tab, state }: FamilyProps) {
  const of = state.members.map((m) => ({ m, papers: papersOf(state, m) })).filter((x) => x.papers.length);
  const all = of.flatMap((x) => x.papers.map((d) => ({ d, who: x.m.name })));
  const soon = all.filter((x) => x.d.expires).sort((a, b) => a.d.expires!.localeCompare(b.d.expires!))[0];
  return (
    <FamilySheet tab={tab} state={state} here="documents" lede={all.length ? `${cap(many(all.length))} ${all.length === 1 ? 'document' : 'documents'}.${soon ? ` ${soon.who}’s ${soon.d.name} ${soon.d.expires! < todayIso() ? 'ran' : 'runs'} out ${whenSaid(soon.d.expires!)}.` : ''}` : 'Passports, school letters, vaccination records: whatever goes with a person.'} acts={<Btn onClick={() => void A.revealInExplorer(`${state.folder}/Files`)}>Show the folder</Btn>}>
      {of.map(({ m, papers }) => <Part key={m.path} name={<button type="button" className="d-who" onClick={() => openMember(m.path)}>{m.name}</button>} count={papers.length}><Rows name={m.name}>{papers.map((d) => <PaperRow key={d.path} d={d} />)}</Rows></Part>)}
      {!all.length && <None title="No documents yet">Press Show the folder and keep each person’s documents in a folder with their name, or link one on their card. The day it runs out is listed too, if its note gives one.</None>}
    </FamilySheet>
  );
}
