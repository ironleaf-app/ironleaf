// Every Family page on its sheet: its parts in a row, and what can be added from any of them.

import type { ComponentProps, MouseEvent } from 'react';
import type { FamilyState } from '../../../../../../main/modules';
import { partOn } from '../../../../../../shared/life-modules';
import { openMenu } from '../../../../components/Menu';
import * as A from '../../../../state/actions';
import { openModal } from '../../../../state/modals';
import { useModules } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { openPersonByName } from '../../../../state/openRef';
import type { TabState } from '../../../../state/workspace';
import { PackSheet } from '../../../kit/pack';
import { Btn } from '../../../kit/parts';
import { activityForm, albumForm, creativeForm, eventForm, memberForm, milestoneForm, rewardForm } from './forms';
import { openCalendarNote, openMember, type Memories } from './useFamily';

export interface FamilyProps {
  tab: TabState;
  state: FamilyState;
  mem: Memories | null;
}

export const PARTS = [
  { id: 'overview', label: 'The week' },
  { id: 'milestones', label: 'Milestones' },
  { id: 'rewards', label: 'Rewards' },
  { id: 'documents', label: 'Documents' },
  { id: 'albums', label: 'Albums' },
  { id: 'creative', label: 'Creative projects' },
];
export const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const firstOf = (name: string) => name.split(/\s+/)[0];
/** A person's documents: not the calendar, nor someone else's card, though theirs may link to them. */
export const papersOf = (state: FamilyState, m: { path: string }) => (state.documents[m.path] ?? []).filter((d) => d.path !== state.calendarPath && !state.members.some((x) => x.path === d.path));

/** The names someone is written by, each opening their page. */
export function Names({ of, state, more }: { of: string[]; state?: FamilyState; /** Something is said after them. */ more?: boolean }) {
  return of.map((name, i) => {
    const m = state?.members.find((x) => same(x.name, name) || same(firstOf(x.name), name));
    // The comma is the name's own, so it never starts a line.
    const on = more || i < of.length - 1;
    return (
      <span key={name}>
        <button type="button" className="d-who" aria-label={on ? name : undefined} onClick={(e) => (e.stopPropagation(), m ? openMember(m.path) : void openPersonByName(name))}>{name}{on && ','}</button>
        {on && ' '}
      </span>
    );
  });
}

export function AddTo({ state, mem }: Pick<FamilyProps, 'state' | 'mem'>) {
  const canEdit = useApp((s) => s.canEdit);
  const add = (e: MouseEvent<HTMLElement>) =>
    openMenu(e.currentTarget, [
      { label: 'On one day', icon: 'calendar', run: () => eventForm(state) },
      { label: 'Every week', icon: 'refresh', run: () => activityForm(state) },
      { separator: true },
      { label: 'Someone', icon: 'person', run: () => memberForm(state) },
      { label: 'A milestone', icon: 'flag', run: () => milestoneForm(state) },
      { label: 'Something to work towards', icon: 'star', run: () => rewardForm(state) },
      { label: 'An album', icon: 'image', run: () => albumForm(mem) },
      { label: 'Something to make', icon: 'pencil', run: () => creativeForm(mem) },
    ]);
  return <Btn kind="main" disabled={!canEdit} aria-haspopup="menu" onClick={add}>Add</Btn>;
}

export function FamilySheet({ menu, state, ...rest }: Omit<ComponentProps<typeof PackSheet>, 'parts'> & { state: FamilyState }) {
  const sw = useModules();
  return (
    <PackSheet
      {...rest}
      parts={PARTS.filter((p) => p.id === 'overview' || partOn(sw, 'family', p.id))}
      menu={() => [
        ...(menu?.() ?? []),
        ...(rest.record
          ? []
          : [
              { label: 'Open the family calendar note', icon: 'calendar' as const, run: () => void openCalendarNote(state.calendarPath) },
              { label: 'Show the documents’ folder', icon: 'folder' as const, run: () => void A.revealInExplorer(`${state.folder}/Files`) },
              { label: 'Who may read Family', icon: 'lock' as const, run: () => openModal({ kind: 'settings', section: 'privacy' }) },
            ]),
      ]}
    />
  );
}
