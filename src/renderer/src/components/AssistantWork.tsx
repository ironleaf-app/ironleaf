// SPDX-License-Identifier: AGPL-3.0-or-later
// Find assistant work: the folder an assistant writes to (Hermes's own, or any folder on this PC or another computer),
// read and never changed; what's there listed with where each note and file will go in the person's own folders. They
// change what they like, bring it in, and can undo it.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type {
  AssistantBrought,
  AssistantLook,
  AssistantStatus,
  AssistantUndone,
  FoundAssistant,
  WorkGroup,
  WorkItem,
} from '../../../shared/assistant-work-types';
import { levelAbove, levelIn } from '../../../shared/assistant-work';
import { LEVELS, levelLabel, type Level } from '../../../shared/sensitivity';
import { plural } from '../../../shared/words';
import { isEnterKey } from '../lib/enterKey';
import { errorMessage } from '../lib/errors';
import { fuzzyFilter } from '../lib/fuzzy';
import { useEscape } from '../lib/useEscape';
import * as A from '../state/actions';
import { loadFiles, loadNotes } from '../state/store';
import { Icon, type IconName } from './Icon';
import { cancelPick, pick } from './Pickers';
import { ReadingView } from './ReadingView';

type Step = 'find' | 'choose' | 'done';
type Show = 'all' | 'todo' | 'notes' | 'files';
type Kind = 'hermes' | 'folder' | 'ssh';

const PERIODS = [
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 3 months' },
  { days: 0, label: 'All of it' },
];
const SHOWS: { id: Show; label: string }[] = [
  { id: 'all', label: 'Everything' },
  { id: 'todo', label: 'Still to bring in' },
  { id: 'notes', label: 'Notes' },
  { id: 'files', label: 'Files' },
];
const KINDS: Record<WorkItem['kind'], { label: string; icon: IconName }> = {
  updates: { label: 'All updates in one note', icon: 'list' },
  report: { label: 'Report', icon: 'newspaper' },
  note: { label: 'Note', icon: 'notes' },
  file: { label: 'File', icon: 'file' },
};
/** Where an assistant can keep its work, each with exactly what Ironleaf reads there. */
const CHOICES: { id: Kind; title: string; reads: string }[] = [
  { id: 'folder', title: 'A folder on this PC', reads: 'Reads the notes and files in the one folder you choose. Each folder inside it becomes a group.' },
  { id: 'ssh', title: 'A folder on another computer', reads: 'Signs in with SSH to the computer you name and reads only the folder you give. Nothing is changed there.' },
  { id: 'hermes', title: 'Hermes', reads: 'Reads its reports in .hermes/cron/output and its files in .hermes/work, on this PC or another computer.' },
];
const HERMES_FOLDER = '~/.hermes';
/** The folder where things wait to be sorted. */
const LOOSE = 'Assistant work';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const dayWords = (at: number) => `${new Date(at).getDate()} ${MONTHS[new Date(at).getMonth()]}`;
const placeWords = (path: string) => path.split('/').join(' › ');
const lastPart = (path: string) => path.split(/[/\\]/).filter(Boolean).at(-1) ?? path;
const folderOf = (path: string) => path.split('/').slice(0, -1).join('/');
const sizeWords = (bytes: number) => (bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);
const keyOf = (one: FoundAssistant) => one.name.toLowerCase();
/** Where an assistant is, in a few words. */
const whereWords = (one: FoundAssistant) =>
  one.from === 'ssh' ? `${one.folder ?? HERMES_FOLDER} on ${one.address}` : one.from === 'this-pc' ? 'Hermes folder on this PC' : one.address;

// ── Set up yet? (the Inbox shows its button only once there is an assistant to look at) ──────────────────────────────

let setUp = false;
const setUpListeners = new Set<() => void>();
function markSetUp(on: boolean) {
  if (setUp === on) return;
  setUp = on;
  for (const fn of setUpListeners) fn();
}
/** True once an assistant has been looked at in this vault. */
export function useAssistantSetUp(): boolean {
  const on = useSyncExternalStore((fn) => {
    setUpListeners.add(fn);
    return () => setUpListeners.delete(fn);
  }, () => setUp);
  useEffect(() => {
    void Promise.resolve()
      .then(() => window.nv.assistantWork.status())
      .then((st) => markSetUp(!!st?.remembered), () => markSetUp(false));
  }, []);
  return on;
}

function quietNotes(look: AssistantLook): string {
  const s = look.skipped;
  const parts: string[] = [];
  if (s.silent > 0) parts.push(`${plural(s.silent, 'empty check-in', 'empty check-ins')} left out.`);
  if (s.secretFiles > 0) parts.push(`${plural(s.secretFiles, 'secret file', 'secret files')} left out.`);
  if (s.tooBig > 0) parts.push(`${plural(s.tooBig, 'file too large', 'files too large')} left out.`);
  if (s.tooMany > 0) parts.push(`${plural(s.tooMany, 'more', 'more')} than can be looked at in one go left out. Look less far back to see them.`);
  if (s.otherKinds > 0) parts.push(`${plural(s.otherKinds, 'file', 'files')} of other kinds left out.`);
  if (look.unchecked > 0) parts.push(`${plural(look.unchecked, 'Office or PDF file', 'Office and PDF files')} can't be checked for passwords, so ${look.unchecked === 1 ? "it isn't" : "they aren't"} ticked.`);
  return parts.join(' ');
}

function listWords(parts: string[]): string {
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

function broughtSummary(b: AssistantBrought): string {
  const parts: string[] = [];
  if (b.notes > 0) parts.push(plural(b.notes, 'note', 'notes'));
  if (b.files > 0) parts.push(plural(b.files, 'file', 'files'));
  const out: string[] = [];
  if (parts.length) out.push(`${listWords(parts)} brought in.`);
  if (b.moved > 0) out.push(`${b.moved} moved.`);
  if (b.asks > 0) out.push(`${plural(b.asks, 'task', 'tasks')} added to your Inbox.`);
  return out.join(' ') || 'Nothing new to bring in.';
}

function undoSummary(u: AssistantUndone): string {
  if (u.kept <= 0) return 'The last bring-in is undone. All put back as it was.';
  return `The last bring-in is undone. ${u.kept === 1 ? '1 was changed since, so it stayed.' : `${u.kept} were changed since, so they stayed.`}`;
}

/** A tick box that can be half ticked. */
function Tick({ on, some, label, onChange }: { on: boolean; some?: boolean; label: string; onChange(on: boolean): void }) {
  return (
    <input
      type="checkbox"
      className="aw-tick"
      aria-label={label}
      checked={on}
      ref={(el) => {
        if (el) el.indeterminate = !on && !!some;
      }}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}

export function AssistantWork({ onClose }: { onClose(): void }) {
  const [step, setStep] = useState<Step>('find');
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const [days, setDays] = useState(30);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Setting one up
  // Most people point it at a folder; Hermes comes first only when it is found on this PC.
  const [kind, setKind] = useState<Kind>('folder');
  const kindTouched = useRef(false);
  const [hermesThere, setHermesThere] = useState(false);
  const [hermesHere, setHermesHere] = useState<string | null>(null);
  const [localFolder, setLocalFolder] = useState('');
  const [computer, setComputer] = useState('');
  const [remoteFolder, setRemoteFolder] = useState('');
  const [hosts, setHosts] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [named, setNamed] = useState(false);

  const [look, setLook] = useState<AssistantLook | null>(null);
  /** Only what the person ticked or unticked; the rest follows what there is to do. */
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [places, setPlaces] = useState<Record<string, string>>({});
  /** One thing put somewhere its group isn't. */
  const [ownPlaces, setOwnPlaces] = useState<Record<string, string>>({});
  const [levels, setLevels] = useState<Record<string, Level>>({});
  const [asks, setAsks] = useState(true);
  const [made, setMade] = useState<string[]>([]);
  const [words, setWords] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const [reading, setReading] = useState<string | null>(null);

  const [brought, setBrought] = useState<AssistantBrought | null>(null);
  const [undone, setUndone] = useState<AssistantUndone | null>(null);

  const firstRef = useRef<HTMLElement | null>(null);
  const started = useRef(false);
  const picking = useRef(false);
  const isBusy = busy !== null;

  useEscape(() => {
    if (picking.current) cancelPick();
    else if (!isBusy) onClose();
  });

  const refreshStatus = () => window.nv.assistantWork.status().then((st) => setStatus(st ?? null), () => {});

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void window.nv.assistantWork
      .status()
      .catch(() => null)
      .then((found) => {
        const st: AssistantStatus = found ?? { last: null, canUndo: false, remembered: null };
        setStatus(st);
        // Looked at before: straight to what's new.
        if (st.remembered) {
          setStep('choose');
          void runLook(st.remembered.assistant, days, st);
        }
      });
    // Only this PC's own Hermes folder is looked for; no other computer is asked anything.
    void window.nv.assistantWork.find().then((list) => {
      const found = list?.[0]?.address ?? null;
      setHermesHere(found);
      if (found && !kindTouched.current) setKind('hermes');
    }, () => setHermesHere(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the window opens
  }, []);

  useEffect(() => {
    firstRef.current?.focus();
  }, [step, status]);

  // The name follows where it is until the person types their own.
  const suggestedName = kind === 'hermes' ? 'Hermes' : kind === 'folder' ? lastPart(localFolder) : lastPart(remoteFolder.replace(/^~\/?/, '')) || computer.split('@').at(-1) || '';
  const shownName = named ? name : suggestedName;

  const chooseKind = (next: Kind) => {
    kindTouched.current = true;
    setKind(next);
    setError(null);
    if ((next === 'ssh' || next === 'hermes') && !hosts.length) void window.nv.assistantWork.sshHosts().then((list) => setHosts(list ?? []), () => {});
  };

  const runLook = async (assistant: FoundAssistant, since = days, known = status) => {
    setError(null);
    setNotice(null);
    setBusy(`Reading what ${assistant.name} saved`);
    try {
      const res = await window.nv.assistantWork.look(assistant, since);
      const again = look && keyOf(look.assistant) === keyOf(res.assistant);
      const kept = known?.remembered;
      setLook(res);
      markSetUp(true);
      if (!again) {
        setTicks({});
        setOwnPlaces({});
        setClosed({});
        setAsks(kept?.asks ?? true);
      }
      setPlaces((prev) => Object.fromEntries(res.groups.map((g) => [g.id, (again ? prev[g.id] : undefined) ?? g.place])));
      setLevels((prev) => Object.fromEntries(res.groups.map((g) => [g.id, (again ? prev[g.id] : undefined) ?? kept?.levels[g.id]]).filter(([, level]) => level)));
      setReading((id) => (res.items.some((item) => item.id === id) ? id : (res.groups.flatMap((g) => res.items.filter((item) => item.group === g.id)).find((item) => item.words)?.id ?? null)));
      setStep('choose');
      void refreshStatus();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  /** What the set-up screen describes, or null with what's missing. */
  const fromSetup = (): FoundAssistant | string => {
    const label = shownName.trim();
    if (kind === 'hermes' && !hermesThere) return hermesHere ? { from: 'folder', address: hermesHere, name: label || 'Hermes' } : "Hermes wasn't found in this PC's home folder.";
    if (kind === 'folder') return localFolder ? (label ? { from: 'folder', address: localFolder, name: label } : 'Give your assistant a name.') : 'Choose the folder your assistant writes to.';
    if (!computer.trim()) return 'Enter the computer as name@computer.';
    const folder = kind === 'hermes' ? remoteFolder.trim() || HERMES_FOLDER : remoteFolder.trim();
    if (!folder) return 'Enter the folder on that computer.';
    if (!label) return 'Give your assistant a name.';
    return { from: 'ssh', address: computer.trim(), folder, name: label };
  };
  const ready = fromSetup();

  const lookFromSetup = () => {
    if (isBusy) return;
    if (typeof ready === 'string') setError(ready);
    else void runLook(ready);
  };

  const pickFolder = async () => {
    if (isBusy) return;
    setError(null);
    try {
      const folder = await window.nv.assistantWork.pickFolder();
      if (folder) setLocalFolder(folder);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  /** A folder of the person's own, a new one, or the Assistant work folder ('')); null when they change their mind. */
  const choosePlace = async (suggested: string[]): Promise<string | null> => {
    if (!look) return null;
    let typed: string | null = null;
    const likely = suggested.filter((path) => look.places.some((p) => p.path === path));
    const rest = look.places.filter((p) => !likely.includes(p.path));
    const rows = [
      ...likely.map((path) => ({ path, section: 'Suggested', project: look.places.some((p) => p.path === path && p.project) })),
      ...made.map((path) => ({ path, section: 'New folders', project: false })),
      ...rest.filter((p) => p.project).map((p) => ({ ...p, section: 'Projects' })),
      ...rest.filter((p) => !p.project).map((p) => ({ ...p, section: 'Folders' })),
      { path: '', section: 'Decide later', project: false },
    ];
    picking.current = true;
    try {
      const id = await pick({
        placeholder: 'Which folder should it go in?',
        items: (q) => {
          const hits = new Set(fuzzyFilter(rows, q, (r) => r.path || LOOSE, 500));
          return rows.filter((r) => hits.has(r)).map((r) => ({
            id: `at:${r.path}`,
            label: r.path ? lastPart(r.path) : LOOSE,
            detail: r.path.includes('/') ? placeWords(folderOf(r.path)) : undefined,
            icon: r.project ? 'layers' as const : 'folder' as const,
            section: r.section,
          }));
        },
        extraRow: (q) => {
          const path = q.split('/').map((part) => part.trim()).filter(Boolean).join('/');
          if (!path || rows.some((r) => r.path.toLowerCase() === path.toLowerCase())) return null;
          return { label: `Make a new folder: ${placeWords(path)}`, run: () => { typed = path; } };
        },
        footer: <span>Enter to choose. Type Work/New folder to make one.</span>,
      });
      if (id !== null) return id.slice('at:'.length);
      if (typed !== null) setMade((prev) => [...new Set([typed!, ...prev])]);
      return typed;
    } finally {
      picking.current = false;
    }
  };

  // ── What's chosen ─────────────────────────────────────────────────────────────────────────────────────────────────

  const placeOf = (item: WorkItem) => ownPlaces[item.id] ?? places[item.group] ?? '';
  const moves = (item: WorkItem) => !!item.at && !!placeOf(item) && folderOf(item.at).toLowerCase() !== placeOf(item).toLowerCase();
  /** How private the group's folder is now: nothing brought in goes below it. */
  const floorOf = (group: WorkGroup): Level => {
    const place = places[group.id] ?? '';
    return place ? look?.places.find((p) => p.path.toLowerCase() === place.toLowerCase())?.level ?? 'open' : look?.looseLevel ?? 'open';
  };
  const levelOf = (group: WorkGroup): Level => levelIn(levels[group.id] ?? 'work', floorOf(group));
  const toDo = (item: WorkItem) => item.state !== 'here' || moves(item);
  const left = new Set(status?.remembered?.skipped ?? []);
  // Something the person removed, or a file that can't be checked for passwords, waits to be ticked by them.
  const ticked = (item: WorkItem) => toDo(item) && (ticks[item.id] ?? (item.state !== 'removed' && !item.unchecked && !left.has(item.group)));
  const setTicked = (items: WorkItem[], on: boolean) => setTicks((prev) => ({ ...prev, ...Object.fromEntries(items.map((item) => [item.id, on])) }));

  const all = look?.items ?? [];
  const q = words.trim().toLowerCase();
  const shown = all.filter((item) =>
    (show === 'all' || (show === 'todo' ? toDo(item) : show === 'files' ? item.kind === 'file' : item.kind !== 'file'))
    && (!q || `${item.name} ${look?.groups.find((g) => g.id === item.group)?.name} ${item.words}`.toLowerCase().includes(q)));
  const chosen = all.filter(ticked);
  const bringing = chosen.filter((item) => item.state !== 'here').length;
  const moving = chosen.length - bringing;
  const asking = look ? Object.entries(look.asks).filter(([group]) => chosen.some((item) => item.group === group)).reduce((sum, [, n]) => sum + n, 0) : 0;
  const loose = chosen.filter((item) => !placeOf(item) && !item.at).length;
  const open = shown.find((item) => item.id === reading) ?? null;

  /** Its own best guesses, then the part of the vault the rest of its area is going to. */
  const likely = (group: WorkGroup): string[] => {
    const near = (look?.groups ?? []).filter((g) => g.area === group.area && g.id !== group.id).map((g) => (places[g.id] ?? '').split('/')[0]);
    return [...new Set([...group.suggested, ...near])].filter((path) => look?.places.some((p) => p.path === path));
  };

  const putGroup = async (group: WorkGroup, path?: string) => {
    const to = path ?? (await choosePlace(likely(group)));
    if (to === null) return;
    setPlaces((prev) => ({ ...prev, [group.id]: to }));
    // The group's place is where all of it goes.
    setOwnPlaces((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => all.find((item) => item.id === id)?.group !== group.id)));
    if (to) setTicked(all.filter((item) => item.group === group.id && item.state !== 'removed' && !item.unchecked), true);
  };

  const putItems = async (items: WorkItem[], suggested: string[]) => {
    if (!items.length) return;
    const to = await choosePlace(suggested);
    if (to === null) return;
    setOwnPlaces((prev) => ({ ...prev, ...Object.fromEntries(items.map((item) => [item.id, to])) }));
    if (to) setTicked(items, true);
  };

  const runBring = async () => {
    if (!look || !chosen.length || isBusy) return;
    setError(null);
    setNotice(null);
    setBusy('Bringing it in');
    try {
      const res = await window.nv.assistantWork.bring({
        lookId: look.lookId,
        items: Object.fromEntries(chosen.map((item) => [item.id, placeOf(item)])),
        levels: Object.fromEntries(look.groups.filter((g) => chosen.some((item) => item.group === g.id)).map((g) => [g.id, levelOf(g)])),
        asks,
        remember: {
          places,
          skipped: look.groups.filter((g) => {
            const todo = all.filter((item) => item.group === g.id && toDo(item));
            return todo.length > 0 ? !todo.some(ticked) : left.has(g.id);
          }).map((g) => g.id),
        },
      });
      setBrought(res);
      setUndone(null);
      void Promise.all([loadNotes(), loadFiles()]);
      void refreshStatus();
      setStep('done');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const runUndo = async () => {
    if (isBusy) return;
    setError(null);
    setBusy('Putting it back');
    let res: AssistantUndone | null = null;
    try {
      res = await window.nv.assistantWork.undo();
      setUndone(res);
      void Promise.all([loadNotes(), loadFiles()]);
      await refreshStatus();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
    // From the first screens: said once, and what's there looked at again.
    if (res && step !== 'done') {
      if (look) await runLook(look.assistant);
      setNotice(undoSummary(res));
    }
  };

  const again = () => {
    if (!look) return;
    setTicks({});
    setBrought(null);
    setUndone(null);
    setStep('choose');
    void runLook(look.assistant);
  };

  const stateWords = (item: WorkItem): string => {
    if (moves(item)) return `Moves here from ${lastPart(folderOf(item.at))}`;
    if (item.state === 'here') return `Already in ${lastPart(folderOf(item.at))}`;
    if (item.state === 'removed') return 'You removed this';
    return item.state === 'changed' ? 'Updated' : 'New';
  };

  const title = step === 'find' ? 'Find assistant work' : step === 'choose' ? 'Bring in assistant work' : 'Brought in';
  const known = status?.remembered?.known ?? [];
  const current = look?.assistant ?? status?.remembered?.assistant ?? null;
  const undoButton = status?.canUndo && step !== 'done' && (
    <button type="button" className="button" disabled={isBusy} onClick={() => void runUndo()}>
      Undo the last bring-in
    </button>
  );
  const computerField = (
    <label className="aw-field" htmlFor="aw-computer">
      <span>Computer</span>
      <input
        id="aw-computer"
        value={computer}
        className="input"
        placeholder="name@computer"
        list={hosts.length ? 'aw-hosts' : undefined}
        disabled={isBusy}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => setComputer(e.target.value)}
        onKeyDown={(e) => {
          if (isEnterKey(e)) {
            e.preventDefault();
            lookFromSetup();
          }
        }}
      />
      {hosts.length > 0 && (
        <datalist id="aw-hosts">
          {hosts.map((h) => <option key={h} value={h} />)}
        </datalist>
      )}
    </label>
  );

  return (
    <div
      className="overlay aw-overlay"
      onMouseDown={() => {
        if (!isBusy) onClose();
      }}
    >
      <div className={`dialog aw-dialog${step === 'choose' ? ' is-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} aria-busy={isBusy} onMouseDown={(e) => e.stopPropagation()}>
        <button type="button" className="dialog-x" aria-label="Close" disabled={isBusy} onClick={onClose}>
          <Icon name="close" size={14} />
        </button>

        <h2>{title}</h2>

        {error && (
          <p className="aw-error" role="alert">
            {error}
          </p>
        )}
        {notice && !error && (
          <p className="aw-notice" role="status">
            {notice}
          </p>
        )}

        {busy && (step !== 'choose' || look) && (
          <p className="aw-busy" role="status">
            {busy}
          </p>
        )}

        {step === 'find' && (
          <div className="aw-body">
            <div className="aw-scroll">
              <p className="aw-lead">
                Bring the notes, files and reports your assistant made into your own folders. Ironleaf only reads where your assistant keeps them and never changes anything there.
              </p>

              {known.length > 0 && (
                <section className="aw-known" aria-label="Assistants you've looked at">
                  <h3 className="aw-sub">Looked at before</h3>
                  <ul className="aw-list">
                    {known.map((one) => (
                      <li key={keyOf(one)} className="aw-found-row">
                        <span className="aw-found-text">
                          <span className="aw-found-name">{one.name}</span>
                          <span className="aw-quiet aw-path">{whereWords(one)}</span>
                        </span>
                        <button type="button" className="button" disabled={isBusy} onClick={() => void runLook(one)}>
                          Look
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <fieldset className="aw-choices" disabled={isBusy}>
                <legend className="aw-sub">{known.length ? 'Or set up another' : 'Where does your assistant keep its work?'}</legend>
                {CHOICES.map((c, index) => (
                  <label key={c.id} className="aw-choice">
                    <input
                      ref={(el) => {
                        if (index === 0) firstRef.current = el;
                      }}
                      type="radio"
                      name="aw-kind"
                      value={c.id}
                      checked={kind === c.id}
                      onChange={() => chooseKind(c.id)}
                    />
                    <span className="aw-choice-text">
                      <strong>{c.title}</strong>
                      <span>{c.reads}</span>
                    </span>
                  </label>
                ))}
              </fieldset>

              <div className="aw-setup">
                {kind === 'hermes' && (
                  <>
                    <span className="seg" role="radiogroup" aria-label="Where Hermes runs">
                      <button type="button" role="radio" aria-checked={!hermesThere} className={hermesThere ? '' : 'on'} onClick={() => setHermesThere(false)}>
                        On this PC
                      </button>
                      <button type="button" role="radio" aria-checked={hermesThere} className={hermesThere ? 'on' : ''} onClick={() => { chooseKind('hermes'); setHermesThere(true); }}>
                        On another computer
                      </button>
                    </span>
                    {!hermesThere && (
                      <p className="aw-quiet aw-path">{hermesHere ? `Found in ${hermesHere}` : "Hermes wasn't found in this PC's home folder. If it runs on another computer, choose that."}</p>
                    )}
                    {hermesThere && (
                      <div className="aw-fields">
                        {computerField}
                        <label className="aw-field" htmlFor="aw-remote-folder">
                          <span>Hermes folder there</span>
                          <input id="aw-remote-folder" className="input" value={remoteFolder} placeholder={HERMES_FOLDER} spellCheck={false} disabled={isBusy} onChange={(e) => setRemoteFolder(e.target.value)} />
                        </label>
                      </div>
                    )}
                  </>
                )}
                {kind === 'folder' && (
                  <div className="aw-row">
                    <span className={`aw-path${localFolder ? '' : ' aw-quiet'}`}>{localFolder || 'No folder chosen yet'}</span>
                    <button type="button" className="button" disabled={isBusy} onClick={() => void pickFolder()}>
                      {localFolder ? 'Choose another…' : 'Choose folder…'}
                    </button>
                  </div>
                )}
                {kind === 'ssh' && (
                  <div className="aw-fields">
                    {computerField}
                    <label className="aw-field" htmlFor="aw-remote-folder">
                      <span>Folder there</span>
                      <input
                        id="aw-remote-folder"
                        className="input"
                        value={remoteFolder}
                        placeholder="~/assistant/output"
                        spellCheck={false}
                        disabled={isBusy}
                        onChange={(e) => setRemoteFolder(e.target.value)}
                        onKeyDown={(e) => {
                          if (isEnterKey(e)) {
                            e.preventDefault();
                            lookFromSetup();
                          }
                        }}
                      />
                    </label>
                  </div>
                )}
                {(kind === 'ssh' || (kind === 'hermes' && hermesThere)) && (
                  <p className="aw-quiet">Ironleaf signs in with this PC's SSH key, only to the computer you name, and reads only that folder.</p>
                )}
                <label className="aw-field aw-name" htmlFor="aw-name">
                  <span>Call it</span>
                  <input
                    id="aw-name"
                    className="input"
                    value={shownName}
                    maxLength={40}
                    placeholder="Research bot"
                    disabled={isBusy}
                    onChange={(e) => {
                      setNamed(true);
                      setName(e.target.value);
                    }}
                  />
                  <span className="aw-quiet">{`What it brings in waits in ${placeWords(`${LOOSE}/${shownName.trim() || 'its name'}`)} until you choose a folder.`}</span>
                </label>
              </div>
            </div>

            <div className="dialog-actions aw-actions">
              {undoButton}
              {look && (
                <button type="button" className="button" disabled={isBusy} onClick={() => { setError(null); setStep('choose'); }}>
                  Back
                </button>
              )}
              <button type="button" className="button" disabled={isBusy} onClick={onClose}>
                Close
              </button>
              <button type="button" className="button primary" disabled={isBusy || typeof ready === 'string'} title={typeof ready === 'string' ? ready : undefined} onClick={lookFromSetup}>
                Look at what's there
              </button>
            </div>
          </div>
        )}

        {step === 'choose' && !look && (
          <div className="aw-body">
            <div className="aw-wait" role="status">
              {busy ?? 'Could not read it this time.'}
            </div>
            <div className="dialog-actions aw-actions">
              {undoButton}
              <button type="button" className="button" disabled={isBusy} onClick={() => { setError(null); setStep('find'); }}>
                Find another assistant
              </button>
              {current && (
                <button type="button" className="button primary" disabled={isBusy} onClick={() => void runLook(current)}>
                  Try again
                </button>
              )}
            </div>
          </div>
        )}

        {step === 'choose' && look && (
          <div className="aw-body">
            <div className="aw-bar">
              <select
                className="select"
                aria-label="Which assistant"
                value={keyOf(look.assistant)}
                disabled={isBusy}
                onChange={(e) => {
                  const one = known.find((k) => keyOf(k) === e.target.value);
                  if (one) void runLook(one);
                  else setStep('find');
                }}
              >
                {[look.assistant, ...known.filter((k) => keyOf(k) !== keyOf(look.assistant))].map((k) => (
                  <option key={keyOf(k)} value={keyOf(k)}>{k.name}</option>
                ))}
                <option value="">Find another assistant</option>
              </select>
              <select
                className="select"
                aria-label="How far back"
                value={days}
                disabled={isBusy}
                onChange={(e) => {
                  const since = Number(e.target.value);
                  setDays(since);
                  void runLook(look.assistant, since);
                }}
              >
                {PERIODS.map((p) => <option key={p.days} value={p.days}>{p.label}</option>)}
              </select>
              <select className="select" aria-label="What to show" value={show} onChange={(e) => setShow(e.target.value as Show)}>
                {SHOWS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
              <input className="input aw-search" type="search" placeholder="Search these" aria-label="Search these" value={words} onChange={(e) => setWords(e.target.value)} />
              <button type="button" className="button" disabled={isBusy || !chosen.length} onClick={() => void putItems(shown.filter(ticked), [])}>
                <Icon name="folder" size={14} /> Put all ticked in one folder
              </button>
            </div>

            <div className="aw-split">
              <div className="aw-scroll aw-things">
                {!shown.length && <p className="aw-quiet">{all.length ? 'Nothing matches that.' : 'Nothing saved in that time. Try further back.'}</p>}
                {look.groups.map((g) => {
                  const items = shown.filter((item) => item.group === g.id);
                  if (!items.length) return null;
                  const todo = items.filter(toDo);
                  const on = todo.filter(ticked).length;
                  const place = places[g.id] ?? '';
                  const area = look.areas.find((a) => a.id === g.area)?.name ?? '';
                  const floor = floorOf(g);
                  return (
                    <section key={g.id} className="aw-group" aria-label={area ? `${area}, ${g.name}` : g.name}>
                      <div className="aw-group-head">
                        {todo.length > 0 ? (
                          <Tick label={`All of ${g.name}`} on={on === todo.length} some={on > 0} onChange={(v) => setTicked(todo, v)} />
                        ) : (
                          <Icon name="check" size={15} className="aw-here" />
                        )}
                        <button type="button" className="aw-fold" aria-expanded={!closed[g.id]} onClick={() => setClosed((prev) => ({ ...prev, [g.id]: !prev[g.id] }))}>
                          <strong>{g.name}</strong>
                          {area && <span>{area}</span>}
                          <span>{plural(items.length, 'item', 'items')}</span>
                          <Icon name={closed[g.id] ? 'chevron' : 'chevronDown'} size={12} />
                        </button>
                        <span className="aw-goes-word">Privacy</span>
                        <select
                          className="select aw-level"
                          aria-label={`Who may read ${g.name}`}
                          title={floor !== 'open' ? `Its folder is ${levelLabel(floor)}, so it can't be less private than that.` : undefined}
                          value={levelOf(g)}
                          onChange={(e) => setLevels((prev) => ({ ...prev, [g.id]: e.target.value as Level }))}
                        >
                          {LEVELS.map((l) => <option key={l.id} value={l.id} disabled={l.id !== floor && !levelAbove(l.id, floor)}>{l.label}</option>)}
                        </select>
                      </div>
                      <div className="aw-goes">
                        <span className="aw-goes-word">Goes to</span>
                        <button type="button" className={`aw-place${place ? '' : ' is-loose'}`} onClick={() => void putGroup(g)}>
                          <Icon name="folder" size={14} />
                          <span>{place ? placeWords(place) : 'Choose a folder'}</span>
                          <Icon name="chevronDown" size={12} />
                        </button>
                        {!place && likely(g).slice(0, 3).map((path) => (
                          <button key={path} type="button" className="aw-suggest" title={placeWords(path)} onClick={() => void putGroup(g, path)}>
                            {lastPart(path)}
                          </button>
                        ))}
                      </div>
                      {!closed[g.id] && (
                        <ul className="aw-items">
                          {items.map((item) => (
                            <li key={item.id} className={`aw-item${item.id === reading ? ' is-open' : ''}${toDo(item) ? '' : ' is-here'}`}>
                              {toDo(item) ? (
                                <Tick label={item.name} on={ticked(item)} onChange={(v) => setTicked([item], v)} />
                              ) : (
                                <Icon name="check" size={15} className="aw-here" />
                              )}
                              <button type="button" className="aw-item-main" aria-pressed={item.id === reading} onClick={() => setReading(item.id)}>
                                <Icon name={KINDS[item.kind].icon} size={15} />
                                <span className="aw-item-name">{item.name}</span>
                                {ownPlaces[item.id] !== undefined && ownPlaces[item.id] !== place && (
                                  <span className="aw-item-place">{lastPart(ownPlaces[item.id] || LOOSE)}</span>
                                )}
                                <span className={`aw-item-state${item.state === 'removed' ? ' is-removed' : ''}`}>{stateWords(item)}</span>
                                <span className="aw-item-when">{dayWords(item.when)}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  );
                })}
                {quietNotes(look) && <p className="aw-quiet">{quietNotes(look)}</p>}
              </div>

              <div className="aw-read">
                {open ? (
                  <>
                    <div className="aw-read-head">
                      <h3>{open.name}</h3>
                      <p className="aw-quiet">{`${KINDS[open.kind].label}, ${dayWords(open.when)}, ${sizeWords(open.size)}. ${stateWords(open)}.`}</p>
                      <div className="aw-goes">
                        <span className="aw-goes-word">Goes to</span>
                        <button type="button" className={`aw-place${placeOf(open) ? '' : ' is-loose'}`} onClick={() => void putItems([open], look.groups.find((g) => g.id === open.group)?.suggested ?? [])}>
                          <Icon name="folder" size={14} />
                          <span>{placeOf(open) ? placeWords(placeOf(open)) : open.at ? `Stays in ${placeWords(folderOf(open.at))}` : 'Choose a folder'}</span>
                          <Icon name="chevronDown" size={12} />
                        </button>
                      </div>
                      {open.unchecked && <p className="aw-quiet">Word, Excel, PowerPoint and PDF files can't be checked for passwords. Tick it if you're happy to bring it in.</p>}
                      {open.state === 'removed' && <p className="aw-quiet">You removed this after it was brought in. Tick it to bring it back.</p>}
                    </div>
                    {open.words ? (
                      <ReadingView className="aw-words" text={open.words} path="" interactive={false} onOpenLink={() => {}} onOpenTag={() => {}} />
                    ) : (
                      <p className="aw-quiet aw-no-words">Open this one after you bring it in.</p>
                    )}
                  </>
                ) : (
                  <p className="aw-quiet aw-no-words">Choose something on the left to read it here.</p>
                )}
              </div>
            </div>

            <div className="dialog-actions aw-actions">
              <p className="aw-sum" role="status">
                <strong>
                  {chosen.length
                    ? listWords([bringing > 0 && `${bringing} to bring in`, moving > 0 && `${moving} to move`].filter((x): x is string => !!x))
                    : 'Nothing ticked'}
                </strong>
                {loose > 0 && <span>{loose === chosen.length ? `No folder chosen yet, so it all goes in ${LOOSE}` : `${loose} with no folder yet go in ${LOOSE}`}</span>}
              </p>
              {asking > 0 && (
                <label className="aw-asks">
                  <input type="checkbox" className="aw-tick" checked={asks} onChange={(e) => setAsks(e.target.checked)} />
                  Add its {plural(asking, 'question', 'questions')} to my Inbox
                </label>
              )}
              {undoButton}
              <button type="button" className="button" disabled={isBusy} onClick={onClose}>
                Cancel
              </button>
              <button type="button" className="button primary" disabled={isBusy || chosen.length === 0} onClick={() => void runBring()}>
                {bringing || !moving ? `Bring in ${chosen.length || ''}`.trim() : `Move ${moving}`}
              </button>
            </div>
          </div>
        )}

        {step === 'done' && brought && (
          <div className="aw-body">
            <div className="aw-scroll">
              <p className="aw-lead">{undone ? undoSummary(undone) : broughtSummary(brought)}</p>
              {!undone && brought.places.length > 0 && (
                <ul className="aw-went">
                  {brought.places.map((p) => (
                    <li key={p.path}>
                      <button type="button" onClick={() => { onClose(); A.revealInExplorer(p.path); }}>
                        <Icon name="folder" size={15} />
                        <span>{placeWords(p.path) || 'The top of your notes'}</span>
                        <span className="aw-item-when">{p.count}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {!undone && brought.secrets > 0 && <p className="aw-quiet">{plural(brought.secrets, 'password', 'passwords')} left out.</p>}
            </div>

            <div className="dialog-actions aw-actions">
              {!undone && (brought.places.length > 0 || brought.asks > 0) && (
                <button type="button" className="button" disabled={isBusy} onClick={() => void runUndo()}>
                  Undo
                </button>
              )}
              <button type="button" className="button" disabled={isBusy} onClick={again}>
                Bring in more
              </button>
              <button ref={(el) => { firstRef.current = el; }} type="button" className="button primary" disabled={isBusy} onClick={onClose}>
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
