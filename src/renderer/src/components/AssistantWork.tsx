// SPDX-License-Identifier: AGPL-3.0-or-later
// Find assistant work: the folder an assistant writes to (Hermes's own, or any folder on this PC or another computer),
// read and never changed. What is there is listed with where each thing will go in the person's own folders; they
// change what they like, bring it in, and can undo it.

import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import type { AssistantBring, AssistantBrought, AssistantLook, AssistantRemembered, AssistantStatus, AssistantUndone, FoundAssistant, WorkGroup, WorkItem } from '../../../shared/assistant-work-types';
import { levelAbove, levelIn } from '../../../shared/assistant-work';
import { LEVELS, levelLabel, type Level } from '../../../shared/sensitivity';
import { Btn, Field, Find, None, Part, Pick, PickOne, Row, Rows, Tick, Wait, useMore } from '../desk/kit/parts';
import { Ask } from '../desk/sheets/places/Ask';
import { idAt } from '../desk/sheets/places/parts';
import { Cells, Written } from '../desk/sheets/places/Shown';
import { some } from '../desk/sheets/today/say';
import { errorMessage } from '../lib/errors';
import { fuzzyFilter } from '../lib/fuzzy';
import { shortDate } from '../lib/projectLook';
import * as A from '../state/actions';
import { loadFiles, loadNotes } from '../state/store';
import { csvRows } from '../views/project/fileModel';
import { Icon } from './Icon';
import type { MenuItem } from './Menu';
import { pick } from './Pickers';

/** The folder where things wait to be sorted. */
const LOOSE = 'Assistant work';
const HERMES = '~/.hermes';
const placeWords = (path: string) => path.replaceAll('/', ' / ');
const lastPart = (path: string) => path.split(/[/\\]/).filter(Boolean).at(-1) ?? '';
const folderOf = (path: string) => path.split('/').slice(0, -1).join('/');
const sizeWords = (bytes: number) => (bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);
const keyOf = (one: FoundAssistant) => one.name.toLowerCase();
const together = (parts: string[]) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`);

// ── Set up yet? The Inbox offers its line only once an assistant has been looked at ──

let setUp = false;
const setUpListeners = new Set<() => void>();
function markSetUp(on: boolean) {
  if (setUp === on) return;
  setUp = on;
  for (const fn of setUpListeners) fn();
}
export function useAssistantSetUp(): boolean {
  const on = useSyncExternalStore((fn) => {
    setUpListeners.add(fn);
    return () => setUpListeners.delete(fn);
  }, () => setUp);
  useEffect(() => void window.nv.assistantWork.status().then((s) => markSetUp(!!s?.remembered), () => markSetUp(false)), []);
  return on;
}

/** One thing done at a time, and what went wrong with the last. */
function useJob() {
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');
  const run = async (job: () => Promise<unknown>) => {
    setBusy(true);
    setWrong('');
    await job().catch((err) => setWrong(errorMessage(err)));
    setBusy(false);
  };
  return { busy, wrong, run };
}
type Job = ReturnType<typeof useJob>;

export function AssistantWork({ onClose }: { onClose(): void }) {
  const api = window.nv.assistantWork;
  const job = useJob();
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const [who, setWho] = useState<FoundAssistant | null>(null);
  const [days, setDays] = useState(30);
  const [look, setLook] = useState<AssistantLook | null>(null);
  const [finding, setFinding] = useState(false);
  const [brought, setBrought] = useState<AssistantBrought | null>(null);
  const [undone, setUndone] = useState<AssistantUndone | null>(null);
  const kept = status?.remembered ?? null;

  const read = async (one: FoundAssistant, since = days) => {
    const next = await api.look(one, since);
    setLook(next);
    setWho(next.assistant);
    setBrought(null);
    setFinding(false);
    markSetUp(true);
    setStatus(await api.status());
  };
  const turnTo = (one: FoundAssistant, since = days) => {
    setWho(one);
    setDays(since);
    setUndone(null);
    void job.run(() => read(one, since));
  };
  // One looked at before is looked at again, straight to what is new.
  useEffect(() => {
    api.status().then((s) => {
      setStatus(s);
      if (s?.remembered) turnTo(s.remembered.assistant);
      else setFinding(true);
    }, () => setFinding(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, []);

  const bring = async (choice: AssistantBring) => {
    setBrought(await api.bring(choice));
    setUndone(null);
    void loadNotes();
    void loadFiles();
    setStatus(await api.status());
  };
  const undo = () =>
    job.run(async () => {
      setUndone(await api.undo());
      void loadNotes();
      void loadFiles();
      setStatus(await api.status());
      if (who && !brought) await read(who);
    });
  const putBack = undone && (undone.kept ? `All of it was put back but ${some(undone.kept, 'thing')} you have changed since.` : 'All of it was put back as it was.');
  const takeBack = status?.canUndo && <Btn kind="quiet" disabled={job.busy} onClick={() => void undo()}>Undo the last bring-in</Btn>;
  const leave = () => void (job.busy || onClose());
  return (
    <>
      {who && !brought && (
        <Choose
          key={keyOf(who)}
          who={who}
          look={look && keyOf(look.assistant) === keyOf(who) && !job.busy ? look : null}
          kept={kept}
          days={days}
          job={job}
          said={putBack}
          more={takeBack}
          onTurn={turnTo}
          onFind={() => setFinding(true)}
          onBring={bring}
          onClose={leave}
        />
      )}
      {brought && (
        <Ask
          title={undone ? 'That is undone' : brought.notes + brought.files ? `${together([brought.notes && some(brought.notes, 'note'), brought.files && some(brought.files, 'file')].filter((x) => !!x) as string[]).replace(/^./, (c) => c.toUpperCase())} brought in` : brought.moved ? `${some(brought.moved, 'thing', 'things', true)} moved` : 'There was nothing new to bring in'}
          say={putBack || [brought.moved > 0 && brought.notes + brought.files > 0 && `${some(brought.moved, 'more was', 'more were', true)} moved.`, brought.asks > 0 && `${some(brought.asks, 'question is', 'questions are', true)} in your Inbox.`, brought.secrets > 0 && `${some(brought.secrets, 'password was', 'passwords were', true)} left out.`].filter(Boolean).join(' ')}
          no="Done"
          more={
            <>
              {!undone && takeBack && <Btn kind="quiet" disabled={job.busy} onClick={() => void undo()}>Undo</Btn>}
              <Btn kind="quiet" disabled={job.busy} onClick={() => (setBrought(null), turnTo(who!))}>Bring in more</Btn>
            </>
          }
          onClose={leave}
        >
          {job.wrong && <p className="sl-wrong" role="alert">{job.wrong}</p>}
          {!undone && brought.places.length > 0 && (
            <Rows name="Where it went">
              {brought.places.map((p) => <Row key={p.path} name={placeWords(p.path) || 'The top of your notes'} aside={p.count} onOpen={() => (onClose(), A.revealInExplorer(p.path))} />)}
            </Rows>
          )}
        </Ask>
      )}
      {finding && <Setup known={kept?.known ?? []} job={job} more={!who && takeBack} said={!who && putBack} onLook={read} onClose={who ? () => setFinding(false) : leave} />}
    </>
  );
}

// ── Where it keeps its work ──

type Way = 'folder' | 'ssh' | 'hermes';
/** Each says exactly what is read there. */
const WAYS: { id: Way; name: string; reads: string }[] = [
  { id: 'folder', name: 'A folder on this PC', reads: 'Reads the notes and files in the one folder you choose. Each folder inside it becomes a group.' },
  { id: 'ssh', name: 'A folder on another computer', reads: 'Signs in with this PC’s SSH key, only to the computer you name, and reads only the folder you give.' },
  { id: 'hermes', name: 'Hermes', reads: 'Reads its reports in .hermes/cron/output and its files in .hermes/work, on this PC or another computer.' },
];
const whereWords = (one: FoundAssistant) => (one.from === 'ssh' ? `${one.folder ?? HERMES} on ${one.address}` : one.from === 'this-pc' ? 'The Hermes folder on this PC' : one.address);

function Setup({ known, job, more, said, onLook, onClose }: { known: FoundAssistant[]; job: Job; more: ReactNode; said: ReactNode; onLook(one: FoundAssistant): Promise<void>; onClose(): void }) {
  const api = window.nv.assistantWork;
  // Most people point it at a folder. Hermes comes first only when it is found on this PC.
  const [way, setWay] = useState<Way>('folder');
  const chosen = useRef(false);
  const ways = useRef<HTMLDivElement>(null);
  useEffect(() => void (ways.current?.contains(document.activeElement) && ways.current.querySelector<HTMLElement>(':checked')?.focus()), [way]);
  const [hermes, setHermes] = useState('');
  const [away, setAway] = useState(false);
  const [folder, setFolder] = useState('');
  const [computer, setComputer] = useState('');
  const [there, setThere] = useState('');
  const [hosts, setHosts] = useState<string[]>([]);
  const [typed, setTyped] = useState<string | null>(null);
  const remote = way === 'ssh' || (way === 'hermes' && away);
  useEffect(() => {
    api.find().then(([found]) => {
      setHermes(found?.address ?? '');
      if (found && !chosen.current) setWay('hermes');
    }, () => undefined);
  }, [api]);
  // Only the names in this PC's SSH settings: none of them is contacted.
  useEffect(() => {
    if (remote) api.sshHosts().then(setHosts, () => undefined);
  }, [api, remote]);

  // It is called after where it is, until the person says otherwise.
  const name = typed ?? (way === 'hermes' ? 'Hermes' : way === 'folder' ? lastPart(folder) : lastPart(there.replace(/^~/, '')) || computer.split('@').at(-1)!);
  const local = way === 'hermes' ? hermes : folder;
  const far = there.trim() || (way === 'hermes' ? HERMES : '');
  const one: FoundAssistant | null = !name.trim() ? null : remote ? (computer.trim() && far ? { from: 'ssh', address: computer.trim(), folder: far, name: name.trim() } : null) : local ? { from: 'folder', address: local, name: name.trim() } : null;
  return (
    <Ask
      title="Find assistant work"
      say="Bring in the notes, files and reports your assistant made. Its folder is only read, and nothing in it is changed."
      ok="Look at what is there"
      onGo={one && !job.busy ? () => onLook(one) : undefined}
      more={more}
      className="rd-find"
      onClose={onClose}
    >
      {said && <p className="d-said" role="status">{said}</p>}
      {job.wrong && <p className="sl-wrong" role="alert">{job.wrong}</p>}
      {known.length > 0 && (
        <Rows name="Looked at before">
          {known.map((k) => <Row key={keyOf(k)} name={k.name} facts={<span>{whereWords(k)}</span>} onOpen={() => void (job.busy || job.run(() => onLook(k)))} />)}
        </Rows>
      )}
      <div ref={ways} className="sl-ways" role="radiogroup" aria-label="Where it keeps its work">
        {WAYS.map((w) => (
          <label key={w.id}>
            <input type="radio" name="way" checked={way === w.id} onChange={() => (setWay(w.id), (chosen.current = true))} />
            <b>{w.name}</b>
            <span>{w.reads}</span>
          </label>
        ))}
      </div>
      {way === 'hermes' && <PickOne name="Where Hermes runs" value={away ? 'away' : 'here'} of={[{ id: 'here', label: 'On this PC' }, { id: 'away', label: 'On another computer' }]} onChange={(at) => setAway(at === 'away')} />}
      {way === 'hermes' && !away && <p className="d-said">{hermes ? `It is in ${hermes}.` : 'Hermes isn’t in this PC’s home folder. It may run on another computer.'}</p>}
      {way === 'folder' && (
        <p className="sl-chosen">
          <span>{folder || 'No folder chosen yet'}</span>
          <Btn onClick={() => void job.run(() => api.pickFolder().then((f) => f && setFolder(f)))}>{folder ? 'Change' : 'Choose a folder'}</Btn>
        </p>
      )}
      {remote && (
        <div className="d-form">
          <Field name="Computer">
            <input className="d-box" value={computer} placeholder="name@computer" list="rd-hosts" spellCheck={false} onChange={(e) => setComputer(e.target.value)} />
          </Field>
          <Field name="The folder there">
            <input className="d-box" value={there} placeholder={way === 'hermes' ? HERMES : '~/assistant/output'} spellCheck={false} onChange={(e) => setThere(e.target.value)} />
          </Field>
          <datalist id="rd-hosts">{hosts.map((h) => <option key={h} value={h} />)}</datalist>
        </div>
      )}
      <Field name="Call it" help={`What it made goes in ${LOOSE} / ${name.trim() || 'its name'} until you choose another folder.`}>
        <input className="d-box" value={name} maxLength={40} placeholder="Research bot" onChange={(e) => setTyped(e.target.value)} />
      </Field>
    </Ask>
  );
}

// ── What to bring in, and where it goes ──

const BACK = [[7, 'in the last 7 days'], [30, 'in the last 30 days'], [90, 'in the last 3 months'], [0, 'since it began']] as const;
const KINDS: Record<WorkItem['kind'], string> = { updates: 'All its updates in one note', report: 'Report', note: 'Note', file: 'File' };
type Show = 'all' | 'todo' | 'notes' | 'files';

/** What a look left out, and why. */
function leftOut({ skipped: s, unchecked }: AssistantLook): string {
  const out = (n: number, one: string, more?: string) => n > 0 && `${some(n, one, more, true)} left out.`;
  return [
    out(s.silent, 'empty check-in was', 'empty check-ins were'),
    out(s.secretFiles, 'secret file was', 'secret files were'),
    out(s.tooBig, 'file is too large and was', 'files are too large and were'),
    s.tooMany > 0 && `${s.tooMany} more than can be looked at in one go. Look less far back to see them.`,
    out(s.otherKinds, 'file of another kind was', 'files of other kinds were'),
    unchecked > 0 && `${some(unchecked, 'Office or PDF file', 'Office and PDF files', true)} can’t be checked for passwords, so ${unchecked === 1 ? 'it starts' : 'they start'} without a tick.`,
  ].filter(Boolean).join(' ');
}

function Choose({ who, look, kept, days, job, said, more, onTurn, onFind, onBring, onClose }: {
  who: FoundAssistant;
  /** Null while it is being read. */
  look: AssistantLook | null;
  kept: AssistantRemembered | null;
  days: number;
  job: Job;
  said: ReactNode;
  more: ReactNode;
  onTurn(one: FoundAssistant, since?: number): void;
  onFind(): void;
  onBring(choice: AssistantBring): Promise<void>;
  onClose(): void;
}) {
  // Only what the person changed is kept here: the rest follows what there is to do.
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [places, setPlaces] = useState<Record<string, string>>({});
  const [apart, setApart] = useState<Record<string, string>>({});
  const [levels, setLevels] = useState<Record<string, Level>>({});
  const [made, setMade] = useState<string[]>([]);
  const [asks, setAsks] = useState(kept?.asks ?? true);
  const [words, setWords] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [at, setAt] = useState('');
  const list = useRef<HTMLDivElement>(null);

  const groups = look?.groups ?? [];
  const goes = (g: WorkGroup) => places[g.id] ?? g.place;
  const placeOf = (item: WorkItem) => apart[item.id] ?? goes(groups.find((g) => g.id === item.group)!);
  const moves = (item: WorkItem) => !!item.at && !!placeOf(item) && folderOf(item.at).toLowerCase() !== placeOf(item).toLowerCase();
  const toDo = (item: WorkItem) => item.state !== 'here' || moves(item);
  // What was removed since, or can't be checked for passwords, waits for the person's own tick.
  const ticked = (item: WorkItem) => toDo(item) && (ticks[item.id] ?? (item.state !== 'removed' && !item.unchecked && !kept?.skipped.includes(item.group)));
  const tick = (items: WorkItem[], on: boolean) => setTicks((was) => ({ ...was, ...Object.fromEntries(items.map((i) => [i.id, on])) }));
  /** How private its folder is now: nothing brought in goes below it. */
  const floorOf = (g: WorkGroup): Level => (goes(g) ? look!.places.find((p) => p.path.toLowerCase() === goes(g).toLowerCase())?.level ?? 'open' : look!.looseLevel);
  const levelOf = (g: WorkGroup): Level => levelIn(levels[g.id] ?? kept?.levels[g.id] ?? 'work', floorOf(g));

  const all = groups.flatMap((g) => look!.items.filter((i) => i.group === g.id));
  const SHOWS: Record<Show, [string, (i: WorkItem) => boolean]> = { all: ['Everything', () => true], todo: ['Still to bring in', toDo], notes: ['Notes', (i) => i.kind !== 'file'], files: ['Files', (i) => i.kind === 'file'] };
  const q = words.trim().toLowerCase();
  const shown = all.filter((i) => SHOWS[show][1](i) && (!q || `${i.name} ${groups.find((g) => g.id === i.group)!.name} ${i.words}`.toLowerCase().includes(q)));
  const open = shown.find((i) => i.id === at) ?? shown.find((i) => i.words) ?? shown[0];
  const chosen = all.filter(ticked);
  const moving = chosen.filter((i) => i.state === 'here').length;
  const bringing = chosen.length - moving;
  const asking = groups.reduce((n, g) => n + (chosen.some((i) => i.group === g.id) ? look!.asks[g.id] ?? 0 : 0), 0);

  /** A folder of the person's own or a new one; null when they change their mind. */
  const choosePlace = async (): Promise<string | null> => {
    let typed: string | null = null;
    const rows = [
      ...made.map((path) => ({ path, section: 'New folders' })),
      ...look!.places.filter((p) => p.project).map((p) => ({ path: p.path, section: 'Projects' })),
      ...look!.places.filter((p) => !p.project).map((p) => ({ path: p.path, section: 'Folders' })),
    ];
    const id = await pick({
      placeholder: 'Which folder should it go in?',
      items: (say) => {
        const hits = new Set(fuzzyFilter(rows, say, (r) => r.path, 500));
        return rows.filter((r) => hits.has(r)).map((r) => ({ id: r.path, label: lastPart(r.path), detail: folderOf(r.path) || undefined, icon: r.section === 'Projects' ? 'layers' : 'folder', section: r.section }));
      },
      extraRow: (say) => {
        const path = say.split('/').map((part) => part.trim()).filter(Boolean).join('/');
        return !path || rows.some((r) => r.path.toLowerCase() === path.toLowerCase()) ? null : { label: `Make a new folder, ${placeWords(path)}`, run: () => void (typed = path) };
      },
    });
    if (typed !== null) setMade((was) => [...new Set([typed!, ...was])]);
    return id ?? typed;
  };
  const whereMenu = (now: string, near: string[], put: (path: string) => void): MenuItem[] => [
    ...near.map((path) => ({ label: placeWords(path), checked: path === now, run: () => put(path) })),
    { label: 'Another folder', icon: 'folder', run: () => void choosePlace().then((path) => path !== null && put(path)) },
    { label: 'Decide later', checked: !now, run: () => put('') },
  ];
  const nearTo = (g: WorkGroup) => [...new Set([goes(g), ...g.suggested, ...groups.filter((o) => o.area === g.area && o !== g).map((o) => goes(o).split('/')[0])])].filter((path) => look!.places.some((p) => p.path === path)).slice(0, 5);
  const putGroup = (g: WorkGroup, path: string) => {
    const mine = all.filter((i) => i.group === g.id);
    setPlaces((was) => ({ ...was, [g.id]: path }));
    // Its folder is where all of it goes.
    setApart((was) => Object.fromEntries(Object.entries(was).filter(([id]) => !mine.some((i) => i.id === id))));
    if (path) tick(mine.filter((i) => i.state !== 'removed' && !i.unchecked), true);
  };
  const putApart = (items: WorkItem[], path: string) => {
    setApart((was) => ({ ...was, ...Object.fromEntries(items.map((i) => [i.id, path])) }));
    if (path) tick(items, true);
  };
  const placeSaid = (path: string) => placeWords(path || `${LOOSE}/${who.name}`);
  const first = all.every((i) => i.state === 'new');
  const stateSaid = (i: WorkItem) => (moves(i) ? `Moves here from ${lastPart(folderOf(i.at))}` : i.state === 'here' ? `Already in ${lastPart(folderOf(i.at))}` : i.state === 'removed' ? 'You removed this' : i.state === 'changed' ? 'Updated' : first ? '' : 'New');

  const bring = () =>
    onBring({
      lookId: look!.lookId,
      items: Object.fromEntries(chosen.map((i) => [i.id, placeOf(i)])),
      levels: Object.fromEntries(groups.filter((g) => chosen.some((i) => i.group === g.id)).map((g) => [g.id, levelOf(g)])),
      asks,
      remember: {
        places: Object.fromEntries(groups.map((g) => [g.id, goes(g)])),
        skipped: groups.filter((g) => {
          const mine = all.filter((i) => i.group === g.id && toDo(i));
          return mine.length ? !mine.some(ticked) : kept?.skipped.includes(g.id);
        }).map((g) => g.id),
      },
    });
  const toList = () => list.current?.querySelector<HTMLElement>('[data-on] > .d-row-main')?.focus();
  useEffect(toList, [look]);
  // Enter in the box goes on to what was found: nothing is brought in from there.
  const onEnter = (e: KeyboardEvent) => e.key === 'Enter' && e.target instanceof HTMLInputElement && (e.preventDefault(), toList());

  return (
    <Ask
      wide
      className="rd-work"
      title="Bring in assistant work"
      say={
        <>
          What <Pick name="Which assistant" menu={() => [...(kept?.known ?? [who]).map((k) => ({ label: k.name, checked: keyOf(k) === keyOf(who), run: () => onTurn(k) })), { separator: true }, { label: 'Find another assistant', icon: 'plus', run: onFind }]}>{who.name}</Pick> saved{' '}
          <Pick name="How far back" menu={() => BACK.map(([n, label]) => ({ label: label.replace(/^./, (c) => c.toUpperCase()), checked: n === days, run: () => onTurn(who, n) }))}>{BACK.find(([n]) => n === days)![1]}</Pick>
        </>
      }
      ok={bringing ? `Bring in ${bringing}${moving ? ` and move ${moving}` : ''}` : moving ? `Move ${moving}` : 'Bring in'}
      onGo={look && chosen.length ? bring : undefined}
      more={more}
      onClose={onClose}
    >
      {said && <p className="d-said" role="status">{said}</p>}
      {!look ? (
        job.wrong ? <None title="It couldn’t be read." act={<Btn onClick={() => onTurn(who)}>Try again</Btn>}>{job.wrong}</None> : <Wait lines={9} name={`Reading what ${who.name} saved`} />
      ) : !all.length ? (
        <None title={days ? 'It saved nothing in that time.' : 'There is nothing in its folder to bring in.'}>{leftOut(look)}</None>
      ) : (
        <>
          <div className="d-bar sl-bar" onKeyDown={onEnter}>
            <PickOne name="What to show" value={show} of={(Object.keys(SHOWS) as Show[]).map((id) => ({ id, label: SHOWS[id][0], count: all.filter(SHOWS[id][1]).length }))} onChange={setShow} />
            <Find value={words} onChange={setWords} placeholder="Find in these" onDown={toList} />
            <Btn kind="quiet" disabled={!shown.some(ticked)} onClick={() => void choosePlace().then((path) => path !== null && putApart(shown.filter(ticked), path))}>Put all ticked in one folder</Btn>
          </div>
          {open ? (
            <div className="rd-things">
              <div ref={list} className="sl-list d-scroll" onFocus={(e) => setAt(idAt(e) ?? at)}>
                {groups.map((g) => {
                  const items = shown.filter((i) => i.group === g.id);
                  const todo = items.filter(toDo);
                  const on = todo.filter(ticked).length;
                  const floor = floorOf(g);
                  return items.length > 0 && (
                    <Group
                      key={g.id}
                      name={g.name}
                      area={look.areas.find((a) => a.id === g.area)?.name}
                      count={todo.length ? `${on} of ${todo.length}` : items.length}
                      tick={todo.length > 0 && <Tick on={on === todo.length} name={`All of ${g.name}`} onChange={(to) => tick(todo, to)} />}
                      items={items}
                      goes={
                        <>
                          <span>Goes to <Pick name="Where it goes" menu={() => whereMenu(goes(g), nearTo(g), (path) => putGroup(g, path))}>{placeSaid(goes(g))}</Pick></span>
                          <span>
                            Privacy{' '}
                            <Pick
                              name="Who may read it"
                              menu={() => [
                                ...(floor === 'open' ? [] : [{ heading: `Its folder is ${levelLabel(floor)}, so it is at least that` }]),
                                ...LEVELS.map((l) => ({ label: l.label, checked: l.id === levelOf(g), disabled: l.id !== floor && !levelAbove(l.id, floor), run: () => setLevels((was) => ({ ...was, [g.id]: l.id })) })),
                              ]}
                            >
                              {levelLabel(levelOf(g))}
                            </Pick>
                          </span>
                        </>
                      }
                      row={(i) => (
                        <Row
                          key={i.id}
                          data={{ 'data-id': i.id }}
                          on={i === open}
                          tick={toDo(i) ? <Tick on={ticked(i)} name={`Bring in ${i.name}`} onChange={(to) => tick([i], to)} /> : <Icon name="check" size={18} />}
                          name={i.name}
                          facts={(stateSaid(i) || placeOf(i) !== goes(g)) && <>{stateSaid(i) && <span>{stateSaid(i)}</span>}{placeOf(i) !== goes(g) && <span>Goes to {placeSaid(placeOf(i))}</span>}</>}
                          aside={shortDate(i.when)}
                          onOpen={() => setAt(i.id)}
                        />
                      )}
                    />
                  );
                })}
                <p className="d-said">{leftOut(look)}</p>
              </div>
              <article className="d-scroll" aria-label={open.name}>
                <h3 className="d-sub">{open.name}</h3>
                <p className="d-facts"><span>{KINDS[open.kind]}</span><span>{shortDate(open.when)}</span><span>{sizeWords(open.size)}</span></p>
                <p className="rd-goes">
                  <span>Goes to <Pick name="Where it goes" menu={() => whereMenu(placeOf(open), nearTo(groups.find((g) => g.id === open.group)!), (path) => putApart([open], path))}>{placeSaid(placeOf(open))}</Pick></span>
                </p>
                {open.state === 'removed' && <p className="d-said">You removed this after it was brought in. Tick it to bring it back.</p>}
                {open.unchecked && <p className="d-said">Office and PDF files can’t be checked for passwords. Tick it if you are happy to bring it in.</p>}
                {!open.words ? <p className="d-said">It can be opened once it is in your notes.</p> : /\.csv$/i.test(open.name) ? <Cells rows={csvRows(open.words)} name={open.name} /> : <Written text={open.words} />}
              </article>
            </div>
          ) : (
            <None title="Nothing here matches that." />
          )}
          {asking > 0 && <label className="sl-tick"><Tick on={asks} name="Add its questions to my Inbox" onChange={setAsks} />Add its {some(asking, 'question')} to my Inbox</label>}
        </>
      )}
    </Ask>
  );
}

/** A project's or a folder's worth of things, put away by pressing its name. */
function Group({ name, area, count, tick, items, goes, row }: { name: string; area?: string; count: ReactNode; tick: ReactNode; items: WorkItem[]; goes: ReactNode; row(item: WorkItem): ReactNode }) {
  const [shut, setShut] = useState(false);
  const [n, rest] = useMore(items.length, name);
  return (
    <Part
      name={<>{tick}<button type="button" aria-expanded={!shut} onClick={() => setShut(!shut)}>{name}<Icon name={shut ? 'chevron' : 'chevronDown'} size={12} /></button></>}
      count={count}
      acts={area && <span className="d-count">{area}</span>}
    >
      <p className="rd-goes">{goes}</p>
      {!shut && <Rows name={name}>{items.slice(0, n).map(row)}</Rows>}
      {!shut && rest}
    </Part>
  );
}
