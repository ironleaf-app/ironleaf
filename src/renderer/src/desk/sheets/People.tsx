// People: the ones something is open with, or who have gone quiet, first; then everybody, A to Z. A name opens their page.

import { useEffect, useMemo, useRef, useState } from 'react';
import { filterPeople, isProtected, mergePreviewWords, personRecordIdOfTab, sortPeopleByAction, type PersonAction, type PersonCard } from '../../../../shared/people';
import { isoDay, spanWords } from '../../../../shared/days';
import type { MenuItem } from '../../components/Menu';
import { useFindMemory } from '../../lib/findMemory';
import * as A from '../../state/actions';
import { areaOfPath } from '../../state/areas';
import { lifeChanged, mergePair, openLife } from '../../state/life';
import { fileMenu } from '../../state/menus';
import { newNoteOfType, openTypePage } from '../../state/noteTypes';
import { openPersonPage } from '../../state/openRef';
import { showError, toast, useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { Icon } from '../../components/Icon';
import { Btn, Find, None, Part, Pick, Row, Rows, SheetPage, Wait } from '../kit/parts';
import { listWords, midDay, shortDay } from './meeting/say';
import { bringContactsIn, doing, firstName, namesOrg, saveContacts, spokeToday, usePeople, type People } from './people/data';
import { Person } from './people/Person';
import { many } from './today/say';
import { setBare, setGlance } from '../glance';

const newOrganisation = () => void window.nv.life.people.make([{ name: 'New organisation', type: 'org' }]).then((r) => { lifeChanged(); if (r.made[0]) A.openPath(r.made[0]); }, showError);

/** What is open with someone, and the next or the last time you meet. */
function between(c: PersonCard): string {
  const few = ([one, ...more]: PersonAction[]) => {
    const [words, rest] = [doing(one), more.length && `${many(more.length)} more.`];
    return /[?!]$/.test(words) ? `${words}${rest && ` And ${rest}`}` : rest ? `${words}, and ${rest}` : `${words}.`;
  };
  return [c.youOweItems.length && `You owe: ${few(c.youOweItems)}`, c.owesYouItems.length && `Owes you: ${few(c.owesYouItems)}`].filter(Boolean).join(' ');
}

export function PeopleSheet({ tab, focused }: { tab: TabState; focused: boolean }) {
  return tab.path && tab.path !== 'people:' ? <Person tab={tab} id={personRecordIdOfTab(tab.path)} /> : <Everybody tab={tab} focused={focused} />;
}

function Everybody({ tab, focused }: { tab: TabState; focused: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const byPath = useApp((s) => s.byPath);
  const { data, failed, again } = usePeople();
  const [query, setQuery] = useFindMemory('people');
  const [order, setOrder] = useState<'name' | 'last'>('name');
  const find = useRef<HTMLInputElement>(null);
  const today = isoDay(new Date());

  const { first, rest, due } = useMemo(() => {
    const cards = data?.cards ?? [];
    const due = new Map((data?.touch?.due ?? []).map((d) => [d.id, d]));
    const fits = filterPeople(cards, 'all', today, query);
    const quiet = (c: PersonCard) => !!c.quiet || due.has(c.id);
    const wants = (c: PersonCard) => !!(c.youOwe || c.owesYou) || quiet(c);
    // Who you owe, then who has gone quiet, then who owes you.
    const rank = (c: PersonCard) => (c.youOwe ? 0 : quiet(c) ? 1 : 2);
    const first = query.trim() ? [] : sortPeopleByAction(fits.filter(wants)).sort((a, b) => rank(a) - rank(b));
    const rest = query.trim() ? fits : fits.filter((c) => !wants(c));
    rest.sort((a, b) => (order === 'last' ? (b.lastContact?.date ?? '').localeCompare(a.lastContact?.date ?? '') : 0) || a.name.localeCompare(b.name, 'en-AU'));
    return { first, rest, due };
  }, [data, query, order, today]);

  useEffect(() => {
    if (failed && !data) toast('Your people couldn’t be read.', { label: 'Try again', run: again });
  }, [failed]); // eslint-disable-line react-hooks/exhaustive-deps

  // What is beside the list: the page of whoever is under the pointer, the first of them to begin with.
  const top = [...first, ...rest].find((c) => c.path)?.path;
  useEffect(() => {
    if (focused && top) setGlance(tab.id, { path: top });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, tab.id, !!top]);
  useEffect(() => (setBare(tab.id, !!data && !top), () => setBare(tab.id, false)), [tab.id, data, top]);

  const row = (c: PersonCard, open: boolean, letter?: string) => {
    const touch = due.get(c.id);
    const shut = isProtected(c.path ? byPath.get(c.path)?.props : undefined, areaOfPath(c.path ?? c.namedIn ?? '')?.id);
    const quiet = touch?.line ?? (c.quiet ? `Quiet for ${spanWords(c.quiet.days)}${c.quiet.usualDays ? `, usually every ${spanWords(c.quiet.usualDays)}` : ''}.` : '');
    const last = c.lastContact;
    const when = c.nextMeeting?.date ? `Meet ${midDay(shortDay(c.nextMeeting.date, today))}` : last ? `${c.meetings.some((m) => m.id === last.id) ? 'Met' : 'Spoke'} ${midDay(shortDay(last.date, today))}` : undefined;
    const org = c.type === 'person' && !namesOrg(c) && c.orgName;
    return (
      <Row
        key={c.id}
        lead={letter === undefined ? undefined : <span className="pp-letter" aria-hidden="true">{letter}</span>}
        name={<>{c.name}{shut && <span title="Kept from the assistant unless you allow it"><Icon name="lock" size={12} /></span>}</>}
        say={open ? [between(c), quiet].filter(Boolean).join(' ') : undefined}
        facts={c.role || org || (c.type === 'org' && c.people.length) || !c.page ? <>{c.role && <span>{c.role}</span>}{org && <span>{org}</span>}{c.type === 'org' && c.people.length > 0 && <span>{listWords(c.people.slice(0, 4).map((p) => p.title))}{c.people.length > 4 && ` and ${c.people.length - 4} more`}</span>}{!c.page && <span>No note yet</span>}</> : undefined}
        aside={when}
        onOpen={(e) => openPersonPage(c.id, A.whereOf(e))}
        onNear={() => c.path && setGlance(tab.id, { path: c.path })}
        acts={quiet && c.path && canEdit ? <Btn kind="quiet" onClick={() => spokeToday(c.path!, firstName(c))}>Spoke today</Btn> : undefined}
        menu={() => [
          ...(c.path ? [{ label: 'Spoke today', icon: 'people' as const, disabled: !canEdit || c.type === 'org', run: () => spokeToday(c.path!, firstName(c)) }, { label: 'Open the note', icon: 'file' as const, run: () => A.openPath(c.path!) }, { separator: true as const }, ...fileMenu(c.path)] : [{ label: 'Make a note for them', icon: 'plus' as const, disabled: !canEdit, run: () => void newNoteOfType(c.type === 'org' ? 'organisation' : 'person', { title: c.name }) }]),
        ]}
      />
    );
  };

  const menu = (): MenuItem[] => [
    { label: 'New organisation', icon: 'plus', disabled: !canEdit, run: newOrganisation },
    { label: 'Make notes for people named in your work', icon: 'people', disabled: !canEdit, run: () => openLife({ kind: 'make-cards' }) },
    { label: 'Find the same person under two names', icon: 'merge', run: () => openLife({ kind: 'same-people' }) },
    { separator: true },
    { label: 'Add contacts from a file', icon: 'upload', disabled: !canEdit, run: () => void bringContactsIn().catch(showError) },
    { label: 'Save as contacts', icon: 'download', run: () => void saveContacts().catch(showError) },
    { label: 'Show as a table', icon: 'table', run: () => openTypePage('person', 'tab', { asTable: true }) },
  ];
  const cards = data?.cards ?? [];
  const owed = cards.filter((c) => c.youOwe).length;
  const still = cards.filter((c) => c.quiet || due.has(c.id)).length;
  const people = (n: number, start = false) => `${many(n, start)} ${n === 1 ? 'person' : 'people'}`;

  return (
    <SheetPage
      tab={tab}
      title="People"
      lede={data ? (owed || still ? `${owed ? `You owe ${people(owed)} something` : ''}${owed && still ? ', and ' : ''}${still ? (owed ? `${many(still)} ${still === 1 ? 'has' : 'have'} gone quiet` : `${people(still, true)} ${still === 1 ? 'has' : 'have'} gone quiet`) : ''}.` : data.cards.length ? 'Nothing is open between you and anyone.' : undefined) : undefined}
      acts={canEdit ? <Btn kind="main" onClick={() => void newNoteOfType('person')}>New person</Btn> : undefined}
      menu={menu}
    >
      <div className="pp-whole" onKeyDown={(e) => {
        if (e.key === '/' && !(e.target as HTMLElement).closest('input')) (e.preventDefault(), find.current?.focus());
      }}>
        {!data ? <Wait lines={7} name="Your people" /> : !data.cards.length ? (
          <None title="Nobody here yet." act={canEdit ? <Btn onClick={() => void bringContactsIn().catch(showError)}>Add contacts from a file</Btn> : undefined}>People named in your meetings and projects turn up by themselves.</None>
        ) : (
          <>
            {data.cards.length > 6 && (
              <div className="d-bar">
                <Find value={query} onChange={setQuery} placeholder="Find a person" box={find} onDown={() => document.querySelector<HTMLElement>('[data-front] .d-row-main')?.focus()} />
                <span className="d-gap" />
                <Pick name="Order" menu={() => [{ label: 'A to Z', icon: order === 'name' ? 'check' : undefined, run: () => setOrder('name') }, { label: 'Last spoken to', icon: order === 'last' ? 'check' : undefined, run: () => setOrder('last') }]}>{order === 'name' ? 'A to Z' : 'Last spoken to'}</Pick>
              </div>
            )}
            {first.length > 0 && <Part name="Between you"><Rows name="Between you">{first.map((c) => row(c, true))}</Rows></Part>}
            <Same data={data} canEdit={canEdit} shown={!query.trim()} />
            {rest.length > 0 && (
              <Part name={query.trim() ? 'Found' : first.length ? 'Everybody else' : 'Everybody'} count={rest.length}>
                <Rows name="Everybody" className={order === 'name' && !query.trim() && rest.length > 12 ? 'pp-letters' : undefined}>
                  {rest.map((c, i) => row(c, false, order === 'name' && !query.trim() && rest.length > 12 ? (rest[i - 1]?.name[0].toLocaleLowerCase('en-AU') === c.name[0].toLocaleLowerCase('en-AU') ? '' : c.name[0].toLocaleUpperCase('en-AU')) : undefined))}
                </Rows>
              </Part>
            )}
            {!first.length && !rest.length && <None title={`Nobody here fits “${query.trim()}”.`} act={canEdit ? <Btn onClick={() => void newNoteOfType('person', { title: query.trim() })}>Make a page for them</Btn> : undefined} />}
            {!query.trim() && data.unmade.length > 0 && canEdit && <p className="d-said pp-end">{many(data.unmade.length, true)} more {data.unmade.length === 1 ? 'name turns' : 'names turn'} up in your projects without a note: {listWords(data.unmade.slice(0, 3).map((s) => s.name))}{data.unmade.length > 3 ? ' among them' : ''}. <button type="button" className="d-link" onClick={() => openLife({ kind: 'make-cards' })}>Make notes for them</button></p>}
          </>
        )}
      </div>
    </SheetPage>
  );
}

/** Two names that look like one person: put together, or said to be two. */
function Same({ data, canEdit, shown }: { data: People; canEdit: boolean; shown: boolean }) {
  if (!shown || !canEdit || !data.same.length) return null;
  const apart = (keep: string, other: string) => void window.nv.life.people.notSame(keep, other).then(() => lifeChanged(), showError);
  return (
    <Part name="One person, or two?">
      <Rows name="One person, or two?">
        {data.same.slice(0, 3).map((p) => (
          <Row
            key={`${p.keep}:${p.other}`}
            name={`${p.keepName} and ${p.otherName}`}
            say={<span className="d-pencil">{p.why}{/[.!?]$/.test(p.why) ? '' : '.'}{p.preview ? ` ${mergePreviewWords(p.preview)}` : ''}</span>}
            onOpen={(e) => openPersonPage(p.keep, A.whereOf(e))}
            acts={<><Btn kind="quiet" onClick={() => apart(p.keep, p.other)}>Two people</Btn><Btn kind="quiet" onClick={() => void mergePair(p.keep, p.other)}>Put them together</Btn></>}
          />
        ))}
      </Rows>
    </Part>
  );
}
