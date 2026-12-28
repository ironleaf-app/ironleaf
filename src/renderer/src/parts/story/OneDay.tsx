// One day of Rewind: how many notes have changed, gone or come since, the notes themselves, what was still to do, and
// the projects. Notes are put back from here, one or several.

import { useMemo, type Dispatch, type SetStateAction } from 'react';
import type { Day, State, Then } from '../../../../shared/rewind';
import type { MenuItem } from '../../components/Menu';
import { Tally } from '../../desk/kit/figures';
import { Btn, Find, None, Part } from '../../desk/kit/parts';
import { called } from '../../desk/sheets/places/parts';
import * as A from '../../state/actions';
import { canGoBack, NotesThen, ProjectsThen, TodosThen } from './Lists';
import { copyOut, putBack } from './rewound';

/** Which of the day's notes are looked at, and the ones picked. It stays as the day changes. */
export interface Look {
  state: State | null;
  query: string;
  chosen: ReadonlySet<string>;
}
export const ALL: Look = { state: null, query: '', chosen: new Set() };

const STATES: [State, string][] = [['changed', 'different now'], ['gone', 'gone since'], ['new', 'not yet written'], ['same', 'as they are now'], ['unkept', 'words not kept']];

/** What a note was called and how it began, to be found by. */
const saidThen = ({ note }: Then, t: number) => [note.title, note.path, ...(note.names ?? []).map((n) => n[1]), note.said.findLast((s) => s[0] <= t)?.[1] ?? ''].join(' ').toLowerCase();

export function OneDay({ day, today, look, onLook, canEdit, onOpen, onDone }: { day: Day; today: string; look: Look; onLook: Dispatch<SetStateAction<Look>>; canEdit: boolean; onOpen(path: string): void; onDone(): void }) {
  const { state, query, chosen } = look;
  const words = query.trim().toLowerCase();
  const list = useMemo(() => day.all.filter((x) => (state ? x.state === state : x.state !== 'new') && (!words || saidThen(x, day.t).includes(words))), [day, state, words]);
  const able = useMemo(() => list.filter(canGoBack), [list]);
  const picked = able.filter((x) => chosen.has(x.note.path));
  const pick = (paths: Iterable<string>) => onLook((l) => ({ ...l, chosen: new Set(paths) }));
  const back = (these: readonly Then[]) => void putBack(these.map((x) => ({ path: x.note.path, at: x.note.at[x.copy] })), () => (pick([]), onDone()));
  const menu = (x: Then): MenuItem[] => [
    { label: 'See it as it was', icon: 'eye', run: () => onOpen(x.note.path) },
    ...(x.note.here ? [{ label: 'Open it as it is now', icon: 'file' as const, run: () => A.openPath(x.note.path, { where: 'beside' }) }] : []),
    { separator: true },
    { label: 'Put it back as it was', icon: 'undo', disabled: !canEdit || !canGoBack(x), run: () => back([x]) },
    { label: 'Copy it out as a new note', icon: 'copy', disabled: !canEdit || x.copy < 0, run: () => void copyOut(x.note.path, x.note.at[x.copy], called(x.note.title)) },
  ];
  const now = day.iso === today;
  return (
    <>
      {!now && <Tally name="The notes on that day" value={state ?? undefined} onChange={(id) => onLook({ ...look, state: state === id ? null : id })} of={STATES.map(([id, label]) => ({ id, n: day.count[id], label, ...(id === 'gone' && { tone: 'soon' as const }) }))} />}
      {/* With nothing to say beside them the notes have the whole page, and that it is nothing comes after. */}
      <div className={day.todos.length || day.projects.length ? 'd-spread' : 'x-story-alone'} data-lead>
        <Part name={state === 'new' ? 'Not yet written' : now ? 'Your notes' : 'Your notes as they were'} count={list.length}>
          {picked.length ? (
            <div className="d-bar" role="toolbar" aria-label={`${picked.length} chosen`} data-picked>
              <Btn kind="main" disabled={!canEdit} onClick={() => back(picked)}>{picked.length === 1 ? 'Put this back' : `Put back these ${picked.length}`}</Btn>
              <Btn kind="quiet" onClick={() => pick(able.map((x) => x.note.path))}>All {able.length}</Btn>
              <Btn kind="quiet" onClick={() => pick([])}>None</Btn>
            </div>
          ) : (
            <div className="d-bar"><Find value={query} onChange={(q) => onLook({ ...look, query: q })} placeholder="Find a note as it was" /></div>
          )}
          {list.length ? (
            <NotesThen of={list} t={day.t} chosen={chosen} find={`${query}${state}`} onChoose={(path, on) => pick(on ? [...chosen, path] : [...chosen].filter((p) => p !== path))} onOpen={(x) => onOpen(x.note.path)} menu={menu} />
          ) : (
            <None title={words ? `No note then began with “${query.trim()}” or had it in its name.` : state ? 'None of those on this day.' : now ? 'There are no notes here yet.' : 'By their files’ dates, none of these notes was here yet.'} />
          )}
        </Part>
        <div>
          <TodosThen of={day.todos} t={day.t} today={today} known={now || day.notes > day.count.unkept} />
          <ProjectsThen of={day.projects} t={day.t} />
        </div>
      </div>
    </>
  );
}
