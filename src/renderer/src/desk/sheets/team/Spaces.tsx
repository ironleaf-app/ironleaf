// The shared spaces you are in, one line each, and the page of one: what is due, who owes what, its notes.
// A space comes from a team, or is a folder one of your bots looks after for the people you share it with.

import { useCallback, useEffect, useState } from 'react';
import type { SharedSpaceHome } from '../../../../../main/shared-spaces';
import { relativeWhen, spaceSummary } from '../../../../../shared/biz-team-helpers';
import { dueDayWords } from '../../../../../shared/hub';
import { dailyTitleWords } from '../../../../../shared/notes-list';
import { showWords, type SharedSpaceListItem, type SpaceTask } from '../../../../../shared/shared-space';
import { plural } from '../../../../../shared/words';
import { useTeams } from '../../../components/teams/TeamEntry';
import * as A from '../../../state/actions';
import { openRef } from '../../../state/openRef';
import { showError, useApp } from '../../../state/store';
import type { TabState } from '../../../state/workspace';
import { Btn, None, Part, Row, Rows, SheetPage, Tick, Wait } from '../../kit/parts';
import { tickOff } from './room';

/** Read again a moment after the notes change. */
function useFresh<T>(read: () => Promise<T>): [T | undefined, () => void] {
  const revision = useApp((s) => s.revision);
  const [value, setValue] = useState<T>();
  const load = useCallback(() => void read().then(setValue, showError), [read]);
  useEffect(() => {
    const t = setTimeout(load, value === undefined ? 0 : 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, revision]);
  return [value, load];
}

const listed = () => window.nv.sharedSpaces.list();

export function Spaces({ tab }: { tab: TabState }) {
  const view = useTeams();
  const notes = useApp((s) => s.notes);
  const [folders] = useFresh<SharedSpaceListItem[]>(listed);
  const team = view?.team;
  const mine = view?.vaults ?? [];
  const start = (
    <>
      {!team && <Btn kind="main" onClick={() => A.openTeam('start')}>Start a team</Btn>}
      {team?.canAdmin && <Btn kind="main" disabled={!view!.here.notesOpen || !view!.keyProtected} onClick={() => A.openTeam('space')}>New shared space</Btn>}
      {team && <Btn onClick={() => A.openTeam()}>Open {team.name}</Btn>}
    </>
  );
  const n = mine.length + (folders?.length ?? 0);
  return (
    <SheetPage tab={tab} title="Shared spaces" lede={n ? `${plural(n, 'folder')} of notes you share with other people.` : undefined} acts={n ? start : undefined}>
      {!folders ? <Wait /> : !n ? (
        <None title="You don’t share any notes yet" act={<>{start}{!team && <Btn kind="quiet" onClick={() => A.openTeam('join')}>Join one you were invited to</Btn>}</>}>
          A shared space is a folder of notes that other people can open and change too. A team has one or more of them. Your own notes stay yours.
        </None>
      ) : (
        <>
          {team && mine.length > 0 && (
            <Part name={team.name}>
              <Rows name={team.name}>
                {mine.map((v) => {
                  const s = spaceSummary(v, notes);
                  return <Row key={v.id} name={v.name ?? 'A locked space'} facts={v.here ? plural(s.noteCount, 'note') : v.hasKey ? 'Not on this computer yet' : 'Waiting for its key'} aside={s.lastChanged ? relativeWhen(s.lastChanged) : undefined} onOpen={() => (v.here ? A.openPlace('notes', v.folder) : A.openTeam())} />;
                })}
              </Rows>
            </Part>
          )}
          {folders.length > 0 && (
            <Part name="Looked after by your bots">
              <Rows name="Looked after by your bots">
                {folders.map((s) => (
                  <Row
                    key={s.folder}
                    name={s.name}
                    facts={<><span>Looked after by {s.bot}</span><span>{s.open ? `${s.open} open` : 'Nothing open'}</span></>}
                    aside={s.overdue ? `${s.overdue} late` : s.dueToday ? `${s.dueToday} due today` : undefined}
                    late={s.overdue > 0}
                    onOpen={(e) => A.openSharedSpace(s.folder, A.whereOf(e))}
                  />
                ))}
              </Rows>
            </Part>
          )}
        </>
      )}
    </SheetPage>
  );
}

export function Space({ tab }: { tab: TabState }) {
  const folder = tab.path ?? '';
  const canEdit = useApp((s) => s.canEdit);
  const [home, load] = useFresh<SharedSpaceHome | null>(useCallback(() => window.nv.sharedSpaces.home(folder), [folder]));
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => setTicked(new Set()), [home]);
  const crumb = <button type="button" onClick={() => A.openSharedSpaces()}>Shared spaces</button>;
  if (home === undefined) return <SheetPage tab={tab} crumb={crumb} title={folder.split('/').pop()}><Wait /></SheetPage>;
  if (!home) return <SheetPage tab={tab} crumb={crumb}><None title="This folder isn’t shared any more" act={<Btn onClick={() => A.openSharedSpaces()}>All shared spaces</Btn>}>Its notes are still where they were.</None></SheetPage>;

  const { summary: s, today } = home;
  const key = (t: SpaceTask) => `${t.path}#${t.line}`;
  const line = (t: SpaceTask, who = true) => {
    const words = showWords(t.words);
    const done = ticked.has(key(t));
    return (
      <Row
        key={key(t)}
        name={words}
        done={done}
        tick={<Tick on={done} name={`${words}, done`} disabled={!canEdit || done} onChange={() => {
          setTicked((all) => new Set(all).add(key(t)));
          void tickOff(t, words, load).catch((err) => {
            setTicked((all) => new Set([...all].filter((k) => k !== key(t))));
            showError(err);
          });
        }} />}
        facts={<>{who && t.people.length > 0 && <span>{t.people.join(', ')}</span>}<span>{dailyTitleWords(t.title) || t.title}</span></>}
        aside={t.due ? `${dueDayWords(t.due, today)}${t.time ? `, ${t.time}` : ''}` : undefined}
        late={!!t.due && t.due < today}
        onOpen={(e) => (e.ctrlKey || e.metaKey ? A.openAtLine(t.path, t.line) : openRef({ type: 'action', path: t.path, line: t.line }, { title: words, type: 'action' }))}
      />
    );
  };
  const due = s.open.filter((t) => t.due && t.due <= today);
  const state = [s.open.length ? `${s.open.length} open` : 'Nothing open', s.counts.overdue && `${s.counts.overdue} late`, s.counts.dueToday && `${s.counts.dueToday} due today`].filter(Boolean).join(', ');
  return (
    <SheetPage tab={tab} crumb={crumb} title={home.name} lede={`${state}. Looked after by ${home.bot}.`} acts={canEdit && <Btn onClick={() => void A.newNote(home.folder)}>New note here</Btn>}>
      <div className="d-spread" data-lead>
        <div>
          {due.length > 0 && <Part name="Due now" count={due.length}><Rows name="Due now">{due.map((t) => line(t))}</Rows></Part>}
          {s.owes.map((o) => <Part key={o.who} name={o.who} count={o.tasks.length}><Rows name={o.who}>{o.tasks.map((t) => line(t, false))}</Rows></Part>)}
          {s.everyone.length > 0 && <Part name="For everyone" count={s.everyone.length}><Rows name="For everyone">{s.everyone.map((t) => line(t))}</Rows></Part>}
          {!s.open.length && <p className="d-said">Nobody owes anything here.</p>}
        </div>
        <div>
          {s.reminders.length > 0 && <Part name="Reminders" count={s.reminders.length}><Rows name="Reminders">{s.reminders.map((t) => line(t))}</Rows></Part>}
          <Part name="Notes" count={s.notes.length || undefined}>
            {s.notes.length ? <Rows name="Notes">{s.notes.map((n) => <Row key={n.path} name={n.title} aside={n.open ? `${n.open} open` : undefined} onOpen={(e) => A.openPath(n.path, { where: A.whereOf(e) })} />)}</Rows> : <p className="d-said">No notes in it yet.</p>}
          </Part>
        </div>
      </div>
    </SheetPage>
  );
}
