// Beside a line: what it is, where it will go and when, each a press to change.

import { soonDay } from '../../../../../shared/ahead';
import { whereOf, whereWords, type HeadContext, type HeadHomes, type HeadItem, type HeadKind, type HeadPlace, type HeadSaid } from '../../../../../shared/head';
import { prompt } from '../../../components/Dialogs';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { today } from '../../../parts/days/known';
import { toast } from '../../../state/store';
import { clockOf } from '../../kit/figures';
import { dayTyped, typedDay } from '../../work/plan';
import { KINDS } from './kinds';

const DATED: readonly HeadKind[] = ['task', 'event', 'ask', 'waiting'];
/** Until the notes that hold what has no project are known. */
export const NO_HOMES: HeadHomes = { day: '', dayIs: 'inbox', ideas: 'Ideas.md', questions: 'Questions.md', shopping: 'Shopping.md' };

const clock = (t: string) => clockOf(Number(t.slice(0, 2)) * 60 + Number(t.slice(3)));
export const when = (i: Pick<HeadItem, 'due' | 'time' | 'repeat'>): string => [i.due && soonDay(i.due, today()), i.time && clock(i.time), i.repeat].filter(Boolean).join(', ');

export function Goes({ of: i, known, homes, say }: { of: HeadItem; known: HeadContext; homes: HeadHomes; say(said: HeadSaid): void }) {
  const kinds = (): MenuItem[] => KINDS.map((k) => ({ label: k.pick, checked: k.id === i.kind, run: () => say({ kind: k.id }) }));
  const days = (): MenuItem[] => {
    const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return typedDay(`${d.getDate()} ${d.toLocaleDateString('en-AU', { month: 'long' })} ${d.getFullYear()}`, today()); };
    const set = (due: string | null) => say({ due });
    return [
      { label: 'Today', icon: 'sun', run: () => set(day(0)) },
      { label: 'Tomorrow', icon: 'calendar', run: () => set(day(1)) },
      { label: 'In a week', icon: 'calendar', run: () => set(day(7)) },
      { label: 'Another day', icon: 'calendar', run: () => void prompt('Which day?', { value: i.due ? dayTyped(i.due) : '', message: 'Tomorrow, Friday, 24 Oct.', ok: 'Set the day' }).then((typed) => {
        if (!typed?.trim()) return;
        const iso = typedDay(typed, today());
        if (iso) set(iso);
        else toast('Ironleaf can’t read that as a day. Try 24 Oct.');
      }) },
      ...(i.due ? [{ label: 'No day', icon: 'close' as const, run: () => set(null) }] : []),
    ];
  };
  const places = (): MenuItem[] => {
    const of = (p: { path: string; name: string }): HeadPlace => ({ path: p.path, name: p.name });
    const projects = known.projects.toSorted((a, b) => (b.modified ?? 0) - (a.modified ?? 0)).slice(0, 12);
    return [
      ...projects.map((p) => ({ label: p.name, icon: 'folder' as const, checked: i.project?.path === p.path, run: () => say({ project: of(p) }) })),
      { separator: true as const },
      ...known.people.slice(0, 10).map((p) => ({ label: p.name, icon: 'people' as const, checked: i.person?.path === p.path, run: () => say({ person: of({ path: p.path!, name: p.name }) }) })),
      { separator: true as const },
      { label: 'No project or person', icon: 'close', run: () => say({ project: null, person: null }) },
    ];
  };
  const press = (menu: () => MenuItem[]) => (e: { currentTarget: HTMLElement }) => openMenu(e.currentTarget, menu());
  return (
    <>
      <button type="button" data-kind={i.kind} data-sure={i.sure || undefined} aria-haspopup="menu" onClick={press(kinds)}>{KINDS.find((k) => k.id === i.kind)!.one}{!i.sure && '?'}</button>
      <button type="button" aria-haspopup="menu" title="Send it somewhere else" onClick={press(places)}>{whereWords(whereOf(i, homes))}</button>
      {DATED.includes(i.kind) && <button type="button" data-day={i.due || i.time ? '' : undefined} aria-haspopup="menu" onClick={press(days)}>{when(i) || 'No day'}</button>}
    </>
  );
}
