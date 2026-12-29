// People: the numbers that matter first, then everybody: the ones something is open with, or who have gone quiet, before
// the rest. As a list, as cards, or under the organisations they are from. A name opens their page.

import { useEffect, useMemo, useState } from 'react';
import { isPart, type PeoplePart, weeksKnown } from '../../../../shared/contact-beat';
import { isoDay } from '../../../../shared/days';
import { daysApart } from '../../../../shared/hub';
import { filterPeople, personRecordIdOfTab, sortPeopleByAction } from '../../../../shared/people';
import type { TaskFilter } from '../../../../shared/tasks';
import type { IconName } from '../../components/Icon';
import type { MenuItem } from '../../components/Menu';
import { useFindMemory } from '../../lib/findMemory';
import * as A from '../../state/actions';
import { lifeChanged, openLife, takePeopleAsk } from '../../state/life';
import { newNoteOfType, openTypePage } from '../../state/noteTypes';
import { openPersonPage } from '../../state/openRef';
import { showError, toast, useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { setBare, setGlance } from '../glance';
import { Bricks, type Sum, Tally, Ways } from '../kit/figures';
import { Btn, Find, Keys, None, type Order, Pick, SheetPage, Wait, Word } from '../kit/parts';
import { briefly } from '../kit/words';
import { listWords, midDay, shortDay } from './meeting/say';
import { useOwed } from './people/bits';
import { bringContactsIn, doing, saveContacts, usePeople } from './people/data';
import { type Known, knownOf, lookFor } from './people/known';
import { Cards, type Group, Listed } from './people/Listed';
import { Person } from './people/Person';
import { Same } from './people/Same';
import { many } from './today/say';
import { keep, kept } from './view/book';
import { useJobs, useUndoKey } from '../work/jobs';
import { CarryingToo, useCarrying } from './people/Carrying';

const newOrganisation = () => void window.nv.life.people.make([{ name: 'New organisation', type: 'org' }]).then((r) => { lifeChanged(); if (r.made[0]) A.openPath(r.made[0]); }, showError);

type Look = 'list' | 'cards' | 'orgs' | 'weeks';
const WAYS: { id: Look; label: string; icon: IconName }[] = [{ id: 'list', label: 'List', icon: 'list' }, { id: 'cards', label: 'Cards', icon: 'grid' }, { id: 'orgs', label: 'Organisations', icon: 'briefcase' }, { id: 'weeks', label: 'Who has what', icon: 'chart' }];
const BAR = 'nv-people';
/** What is done tells how much somebody finishes in a week. */
const WITH_DONE: TaskFilter = { status: 'all', when: 'any', sort: 'due' };
interface Bar {
  look: Look;
  tag?: string;
}

export function PeopleSheet({ tab, focused }: { tab: TabState; focused: boolean }) {
  return tab.path && tab.path !== 'people:' ? <Person tab={tab} id={personRecordIdOfTab(tab.path)} focused={focused} /> : <Everybody tab={tab} focused={focused} />;
}

/** Something is open between you, or they have gone quiet. */
const wants = (k: Known) => !!(k.c.youOwe || k.c.owesYou || k.quiet);

function Everybody({ tab, focused }: { tab: TabState; focused: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const byPath = useApp((s) => s.byPath);
  const { data, failed, again } = usePeople();
  const owed = useOwed();
  const api = useJobs(WITH_DONE);
  const carry = useCarrying(api);
  const [query, setQuery] = useFindMemory('people');
  const [bar, setBar] = useState<Bar>(() => ({ look: 'list', ...kept<Partial<Bar>>(BAR, {}) }));
  const [part, setPart] = useState<PeoplePart | ''>('');
  const [order, setOrder] = useState<Order | undefined>(undefined);
  const undoKey = useUndoKey(focused);
  const today = isoDay(new Date());
  const set = (patch: Partial<Bar>) => {
    const next = { ...bar, ...patch };
    setBar(next);
    keep(BAR, next);
  };

  const all = useMemo<Known[]>(() => {
    const due = new Set((data?.touch?.due ?? []).map((d) => d.id));
    const by = new Map((data?.cards ?? []).map((c) => [c.id, knownOf(c, today, byPath, due.has(c.id))]));
    const names = [...by.values()].sort((a, b) => a.c.name.localeCompare(b.c.name, 'en-AU')).filter((k) => !wants(k));
    // Who you owe, then who has gone quiet, then who owes you.
    const rank = (k: Known) => (k.owe.late ? 0 : k.c.youOwe ? 1 : k.quiet ? 2 : 3);
    const first = sortPeopleByAction([...by.values()].filter(wants).map((k) => k.c)).map((c) => by.get(c.id)!);
    return [...first.sort((a, b) => rank(a) - rank(b)), ...names];
  }, [data, byPath, today]);
  const tags = useMemo(() => {
    const n = new Map<string, number>();
    for (const k of all) for (const t of k.tags) n.set(t, (n.get(t) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [all]);
  const tag = tags.some(([t]) => t === bar.tag) ? bar.tag : undefined;
  // As far back as the notes go, half a year at most: new notes don't say nobody was met for months.
  const weeks = useMemo(() => Math.max(8, weeksKnown(all.map((k) => k.rhythm.days), today)), [all, today]);
  const q = query.trim();
  const finds = all.length > 6 || !!q;
  const tagged = useMemo(() => all.filter((k) => !tag || k.tags.includes(tag)), [all, tag]);
  const shown = useMemo(() => {
    const fits = new Set(filterPeople(tagged.map((k) => k.c), 'all', today, q).map((c) => c.id));
    return tagged.filter((k) => fits.has(k.c.id) && (!part || isPart(k.c, part, today, !!k.quiet)));
  }, [tagged, q, part, today]);

  // Asked for by one of its parts ("Who owes me"): just those, of everybody.
  useEffect(() => {
    const take = () => {
      const ask = takePeopleAsk();
      if (ask === 'weeks') (setPart(''), setQuery(''), setBar((b) => ({ ...b, tag: undefined, look: 'weeks' })));
      else if (ask) (setPart(ask), setQuery(''), setBar((b) => ({ ...b, tag: undefined, look: b.look === 'weeks' ? 'list' : b.look })));
    };
    take();
    window.addEventListener('nv-people-ask', take);
    return () => window.removeEventListener('nv-people-ask', take);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (failed && !data) toast('Your people couldn’t be read.', { label: 'Try again', run: again });
  }, [failed]); // eslint-disable-line react-hooks/exhaustive-deps

  // Beside the list: whoever is under the pointer or the keys, the first of them to begin with.
  const near = (k: Known) => ((at) => at && setGlance(tab.id, at))(lookFor(k.c));
  const top = shown.find((k) => lookFor(k.c));
  useEffect(() => {
    if (focused && top) near(top);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, tab.id, !!top, part, q, tag, bar.look]);
  // The weeks are of everybody, so nobody stands beside them.
  const weeksOnly = bar.look === 'weeks';
  useEffect(() => (setBare(tab.id, !!data && (!top || weeksOnly), !!q), () => setBare(tab.id, false)), [tab.id, data, top, q, weeksOnly]);

  const menu = (): MenuItem[] => [
    { label: 'New organisation', icon: 'plus', disabled: !canEdit, run: newOrganisation },
    { label: 'Make notes for people named in your work', icon: 'people', disabled: !canEdit, run: () => openLife({ kind: 'make-cards' }) },
    { label: 'Find the same person under two names', icon: 'merge', run: () => openLife({ kind: 'same-people' }) },
    { separator: true },
    { label: 'Add contacts from a file', icon: 'upload', disabled: !canEdit, run: () => void bringContactsIn().catch(showError) },
    { label: 'Save as contacts', icon: 'download', run: () => void saveContacts().catch(showError) },
    { label: 'Show as a table', icon: 'table', run: () => openTypePage('person', 'tab', { asTable: true }) },
  ];

  const n = (id: PeoplePart) => tagged.filter((k) => isPart(k.c, id, today, !!k.quiet)).length;
  const bricks = (side: 'owe' | 'owed') => <Bricks late={tagged.reduce((sum, k) => sum + k[side].late, 0)} open={tagged.reduce((sum, k) => sum + k[side].open, 0)} most={9} />;
  const heavy = carry?.of.filter((c) => c.is === 'over').length ?? 0;
  const sums: Sum<PeoplePart | 'over'>[] = [
    { id: 'people', n: n('people'), label: n('people') === 1 ? 'person' : 'people' },
    { id: 'owe', n: n('owe'), label: 'you owe', title: 'You have something to do for them', draw: n('owe') > 0 && bricks('owe') },
    { id: 'owed', n: n('owed'), label: n('owed') === 1 ? 'owes you' : 'owe you', title: 'They have something to do for you', draw: n('owed') > 0 && bricks('owed') },
    ...(n('meet') ? [{ id: 'meet' as const, n: n('meet'), label: 'to meet soon', title: 'You meet in the next seven days' }] : []),
    ...(n('quiet') ? [{ id: 'quiet' as const, n: n('quiet'), label: 'gone quiet', tone: 'soon' as const, title: 'It has been longer than it usually is' }] : []),
    ...(heavy ? [{ id: 'over' as const, n: heavy, label: 'carrying too much', tone: 'late' as const, title: 'More to do in the next four weeks than they usually finish' }] : []),
    ...(n('orgs') ? [{ id: 'orgs' as const, n: n('orgs'), label: n('orgs') === 1 ? 'organisation' : 'organisations' }] : []),
  ];

  // A list is in two parts until it is narrowed: what is open between you, and everybody else.
  const groups = useMemo<Group[]>(() => {
    if (bar.look === 'orgs') return byOrganisation(shown, all);
    const open = q || (part && part !== 'people' && part !== 'orgs') ? [] : shown.filter(wants);
    const rest = shown.filter((k) => !open.includes(k));
    const [people, orgs] = q || part ? [rest, []] : [rest.filter((k) => k.c.type === 'person'), rest.filter((k) => k.c.type === 'org')];
    return [
      ...(open.length ? [{ id: 'open', label: 'Between you', of: open, after: !q && !part && !tag && data && canEdit ? <Same data={data} /> : undefined }] : []),
      ...(people.length ? [{ id: 'rest', label: open.length ? 'Everybody else' : '', of: people, letters: !q && people.length > 12 }] : []),
      ...(orgs.length ? [{ id: 'orgs', label: 'Organisations', of: orgs }] : []),
    ];
  }, [shown, all, bar.look, q, part, tag, data, canEdit]);
  const clear = () => (setQuery(''), setPart(''), set({ tag: undefined }));

  return (
    <SheetPage
      tab={tab}
      room="wide"
      className="pp-folk"
      title="People"
      lede={!data ? ' ' : data.cards.length ? leadSays(tagged, today) : undefined}
      acts={canEdit ? <Btn kind="main" onClick={() => void newNoteOfType('person')}>New person</Btn> : undefined}
      menu={menu}
    >
      {!data ? <Wait lines={7} name="Your people" /> : !data.cards.length ? (
        <None title="Nobody here yet." act={canEdit ? <Btn onClick={() => void bringContactsIn().catch(showError)}>Add contacts from a file</Btn> : undefined}>People named in your meetings and projects turn up by themselves.</None>
      ) : (
        <div onKeyDown={undoKey}>
          <Tally name="Your people in numbers" value={bar.look === 'weeks' ? 'over' : part} onChange={(id) => (id === 'over' ? set({ look: bar.look === 'weeks' ? 'list' : 'weeks' }) : (setPart(part === id ? '' : id), bar.look === 'weeks' && set({ look: 'list' })))} of={sums as Sum<PeoplePart | '' | 'over'>[]} />
          <div className="d-bar">
            {finds && bar.look !== 'weeks' && <Find value={query} onChange={setQuery} placeholder="Find a person" onDown={() => document.querySelector<HTMLElement>('[data-front] :is(.pp-list .d-row-main, .pp-card h3 > button)')?.focus()} />}
            {tags.length > 0 && bar.look !== 'weeks' && <Pick name="Tagged" menu={() => [{ label: 'Everybody', checked: !tag, hint: String(all.length), run: () => set({ tag: undefined }) }, { separator: true }, ...tags.slice(0, 14).map(([t, count]) => ({ label: `#${t}`, checked: tag === t, hint: String(count), run: () => set({ tag: t }) }))]}>{tag ? `#${tag}` : 'Everybody'}</Pick>}
            {order && bar.look !== 'cards' && bar.look !== 'weeks' && <Btn kind="quiet" onClick={() => setOrder(undefined)}>Back in groups</Btn>}
            <span className="d-gap" />
            <Ways value={bar.look} onChange={(look) => (set({ look }), setOrder(undefined))} of={WAYS} />
          </div>
          {bar.look === 'weeks' ? <CarryingToo api={api} got={carry} /> : !shown.length ? (
            <None title={q ? `Nobody here fits “${q}”.` : 'Nobody just now.'} act={<div className="pp-none">{q && canEdit && <Btn onClick={() => void newNoteOfType('person', { title: q })}>Make a page for them</Btn>}<Btn kind={q ? 'quiet' : undefined} onClick={clear}>Show everybody</Btn></div>} />
          ) : bar.look === 'cards' ? (
            <Cards of={shown} today={today} canEdit={canEdit} owed={owed} weeks={weeks} near={near} />
          ) : (
            <Listed groups={groups} order={order} onOrder={setOrder} today={today} canEdit={canEdit} owed={owed} weeks={weeks} near={near} />
          )}
          {!q && !part && !tag && bar.look !== 'list' && bar.look !== 'weeks' && canEdit && <Same data={data} />}
          {!q && bar.look !== 'weeks' && data.unmade.length > 0 && canEdit && <p className="d-said pp-end">{many(data.unmade.length, true)} more {data.unmade.length === 1 ? 'name turns' : 'names turn'} up in your projects without a note: {listWords(data.unmade.slice(0, 3).map((s) => s.name))}{data.unmade.length > 3 ? ' among them' : ''}. <Word onClick={() => openLife({ kind: 'make-cards' })}>Make notes for them</Word></p>}
          {shown.length > 0 && bar.look !== 'weeks' && <Keys of={[...(finds ? [['/', 'find'] as const] : []), ['↑ ↓', 'move'], ['Enter', 'open'], ...(canEdit ? [['S', 'spoke today'] as const] : []), ['Right click', 'everything else']]} />}
        </div>
      )}
    </SheetPage>
  );
}

/** Under the organisation each is from, then those on their own, and the organisations nobody here is from. */
function byOrganisation(shown: readonly Known[], all: readonly Known[]): Group[] {
  const orgs = new Map(all.filter((k) => k.c.type === 'org').map((k) => [k.c.name.toLowerCase(), k]));
  const by = new Map<string, { name: string; of: Known[] }>();
  const add = (name: string, k: Known) => {
    const at = by.get(name.toLowerCase()) ?? { name, of: [] };
    at.of.push(k);
    by.set(name.toLowerCase(), at);
  };
  for (const k of shown) if (k.c.type === 'person') add(k.c.orgName, k);
  const none = shown.filter((k) => k.c.type === 'org' && !by.has(k.c.name.toLowerCase()));
  const groups: Group[] = [...by]
    .sort(([a, x], [b, y]) => Number(!a) - Number(!b) || x.name.localeCompare(y.name, 'en-AU'))
    .map(([key, { name, of }]) => {
      const org = orgs.get(key);
      const open = org && [org.c.youOwe && `You owe them ${org.c.youOwe}`, org.c.owesYou && `they owe you ${org.c.owesYou}`].filter(Boolean).join(', ');
      return {
        id: key || 'none',
        org: name,
        label: !name ? 'On their own' : (
          <>
            {org ? <button type="button" className="pp-org" onClick={(e) => openPersonPage(org.c.id, A.whereOf(e))}>{name}</button> : name}
            <span className="d-count">{of.length}</span>
            {open && <span className="pp-org-open">{open}</span>}
          </>
        ),
        of,
      };
    });
  return none.length ? [...groups, { id: 'nobody', label: 'Nobody named there yet', of: none }] : groups;
}

/** What the numbers don't say: who has waited on you longest, or whom you meet next. */
function leadSays(all: readonly Known[], today: string): string {
  const [late] = all.flatMap((k) => k.c.youOweItems.filter((x) => x.date && x.date < today).map((x) => ({ k, x }))).sort((a, b) => a.x.date!.localeCompare(b.x.date!));
  if (late) return `${late.k.c.name} has waited longest, ${((n) => (n === 1 ? 'a day' : `${n} days`))(daysApart(late.x.date!, today))} now, for “${briefly(doing(late.x), 80).replace(/[.!?]+$/, '')}”.`;
  const [next] = all.filter((k) => k.c.type === 'person' && k.c.nextMeeting?.date).sort((a, b) => a.c.nextMeeting!.date!.localeCompare(b.c.nextMeeting!.date!));
  if (next) return `You meet ${next.c.name} next, ${midDay(shortDay(next.c.nextMeeting!.date!, today)).replace(/^(?!today|tomorrow)/, 'on ')}.`;
  return all.some((k) => k.c.youOwe || k.c.owesYou) ? 'Nothing you owe anybody is late.' : 'Nothing is open between you and anyone.';
}
