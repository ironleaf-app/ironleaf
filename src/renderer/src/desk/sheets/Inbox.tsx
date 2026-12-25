// The Inbox: what was caught and has no place yet. The one in hand is open, with where it could go in pencil: Enter puts
// it there, other keys send it elsewhere, bring it back later, or delete it, and the next one opens.

import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { isoOf } from '../../../../shared/hub';
import { folderNoteName, type InboxItem, type InboxSuggestion } from '../../../../shared/inbox';
import { sortInbox, INBOX_SORTS, type InboxSort } from '../../../../shared/projects-87';
import { toggleSelected } from '../../../../shared/notes-list';
import { useAssistantSetUp } from '../../components/AssistantWork';
import { openMenu, type MenuItem } from '../../components/Menu';
import { useFindMemory } from '../../lib/findMemory';
import { peopleInSpace, useTeams } from '../../components/teams/TeamEntry';
import { fileUrl, resolveAny } from '../../lib/resolve';
import * as A from '../../state/actions';
import { landFiles } from '../../state/intake';
import { openModal } from '../../state/modals';
import { useNotices } from '../../state/notices';
import { getState, savePrefs, showError, useApp, usePrefs } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { setBare, setGlance } from '../glance';
import { Btn, Find, Key, None, Part, Pick, Row, Rows, SheetPage, Tool, Wait } from '../kit/parts';
import { clock } from '../work/jobs';
import { dayWords, shortDay } from './meeting/say';
import { useInbox } from './inbox/data';
import { askWhen, chooseTarget, later, placeWords } from './inbox/where';
import { many } from './today/say';

const PICTURE = /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i;
const SORT = 'nv-inbox-sort';
const catchIt = () => void window.nv.capture.show().catch(showError);

/** "Yesterday at 5:05 pm", or in short "Yesterday", from the "23 Dec 2026 17:05" (or only "17:05") a caught line begins with. */
function caught(stamp = '', short = false): string {
  const [, day, time] = /^(?:(.+) )?(\d{1,2}:\d{2})$/.exec(stamp) ?? [];
  if (!time) return '';
  if (!day) return clock(time);
  const [iso, today] = [isoOf(new Date(day)), isoOf(new Date())];
  return short ? shortDay(iso, today) : `${dayWords(iso, today)} at ${clock(time)}`;
}

function Pictures({ item }: { item: InboxItem }) {
  const at = item.kind === 'file' ? [item.path] : item.embeds.map((e) => resolveAny(e, item.path) ?? e);
  const pictures = at.filter((p) => PICTURE.test(p));
  const files = item.kind === 'file' ? [] : at.filter((p) => !PICTURE.test(p));
  return (
    <>
      {pictures.length > 0 && <div className="pp-pictures">{pictures.slice(0, 4).map((p) => <button key={p} type="button" title="Open the picture" onClick={(e) => A.openPath(p, { where: A.whereOf(e) })}><img src={fileUrl(p)} alt={p.split('/').pop()} draggable={false} /></button>)}</div>}
      {files.length > 0 && <p className="d-facts">{files.map((f) => <button key={f} type="button" className="d-link" onClick={(e) => A.openPath(f, { where: A.whereOf(e) })}>{f.split('/').pop()}</button>)}</p>}
    </>
  );
}

/** A note caught whole: its first lines, read when it comes to hand. */
function FirstLines({ path, said }: { path: string; said: string }) {
  const [words, setWords] = useState('');
  useEffect(() => {
    let live = true;
    void window.nv.notes.read(path).then((t) => live && setWords(t.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/^#+ .*$/gm, '').replace(/!?\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1').replace(/[*_`>]/g, '').trim().slice(0, 600)), () => undefined);
    return () => void (live = false);
  }, [path]);
  // The line it is called by is on the row already.
  const more = words.startsWith(said) ? words.slice(said.length).trim() : words;
  return more ? <p className="pp-first">{more}</p> : null;
}

export function InboxSheet({ tab, focused }: { tab: TabState; focused: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const prefs = usePrefs();
  const assistant = useAssistantSetUp();
  const inbox = useInbox();
  const [sort, setSort] = useState<InboxSort>(() => (INBOX_SORTS.find((s) => s.id === localStorage.getItem(SORT))?.id ?? 'newest'));
  const [query, setQuery] = useFindMemory('inbox');
  const [hand, setHand] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  // "Not now": to the foot of the pile until the page is opened again.
  const [aside, setAside] = useState<string[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const find = useRef<HTMLInputElement>(null);

  const { homes } = inbox;
  const sorted = useMemo(() => {
    // New things are written at the foot of the Inbox note; one kept newest first is turned over.
    const all = inbox.items ?? [];
    const lines = all.filter((i) => i.kind === 'line');
    const when = lines.flatMap((i) => Date.parse(i.stamp ?? '') || []);
    if (when[0] > when[when.length - 1]) lines.reverse();
    const list = sortInbox([...lines, ...all.filter((i) => i.kind !== 'line')], sort, (id) => !!homes[id]?.length);
    return [...list.filter((i) => !aside.includes(i.id)), ...list.filter((i) => aside.includes(i.id))];
  }, [inbox.items, sort, homes, aside]);
  const words = query.trim().toLowerCase();
  const items = words ? sorted.filter((i) => `${i.words} ${i.embeds.join(' ')}`.toLowerCase().includes(words)) : sorted;
  const chosen = items.filter((i) => picked.includes(i.id));
  const placed = sorted.filter((i) => homes[i.id]?.length);

  // The one in hand; when it goes, the one that takes its place.
  const was = useRef(0);
  const at = Math.max(0, items.findIndex((i) => i.id === hand));
  const found = items.some((i) => i.id === hand);
  const now = found ? items[at] : items[Math.min(was.current, items.length - 1)];
  if (found) was.current = at;
  // Beside it lies the place it would go, to judge by before it is put there; with none, the thing itself.
  const place = now && (homes[now.id]?.find((s) => s.target.path)?.target.path ?? (now.kind === 'note' ? now.path : undefined));
  useEffect(() => {
    if (inbox.items) setBare(tab.id, !items.length);
    if (focused) setGlance(tab.id, place ? { path: place } : null);
  }, [tab.id, inbox.items, items.length, focused, place]);
  const reach = (id: string | undefined) => requestAnimationFrame(() => id && root.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"] .d-row-main`)?.focus());
  // Opened from the contents, the pile takes the keys; after that only when something going or coming back dropped them.
  const arrived = useRef(false);
  useEffect(() => {
    if (!focused || !now) return void (arrived.current = arrived.current && focused);
    const el = document.activeElement;
    if (!el || el === document.body || (!arrived.current && el.closest('.d-contents'))) reach(now.id);
    arrived.current = true;
  }, [focused, now?.id, items.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const accept = (i: InboxItem, s: InboxSuggestion | undefined = homes[i.id]?.[0]) => (s ? void inbox.file(i, s.target) : void elsewhere(i));
  const elsewhere = async (i: InboxItem) => {
    const t = await chooseTarget();
    if (t) void inbox.file(i, t);
    else reach(i.id);
  };
  const task = async (i: InboxItem) => {
    const t = homes[i.id]?.find((s) => s.target.kind === 'project')?.target ?? (await chooseTarget());
    if (t) void inbox.makeTask(i, t);
  };
  const notNow = (i: InboxItem) => {
    const next = items[at + 1]?.id ?? items[0]?.id;
    setAside((a) => [...a.filter((x) => x !== i.id), i.id]);
    setHand(next);
    reach(next);
  };
  const when = (i: InboxItem): MenuItem[] => [
    { label: 'Not now, show me the next', icon: 'forward', run: () => notNow(i) },
    ...(i.kind === 'line' ? [
      { separator: true as const },
      { label: 'Tomorrow morning', icon: 'bell' as const, run: () => void inbox.file(i, later('tomorrow at 9am')) },
      { label: 'Monday morning', icon: 'bell' as const, run: () => void inbox.file(i, later('Monday at 9am')) },
      { label: 'Another time…', icon: 'bell' as const, run: () => void askWhen().then((t) => t && inbox.file(i, t)) },
    ] : []),
  ];
  const later_ = (i: InboxItem, el: HTMLElement | null | undefined) => (el ? openMenu(el, when(i)) : notNow(i));

  const onKeyDown = (e: Pick<KeyboardEvent, 'target' | 'key' | 'repeat' | 'ctrlKey' | 'metaKey' | 'altKey' | 'preventDefault'>) => {
    if ((e.target as HTMLElement).closest('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '/') return e.preventDefault(), find.current?.focus();
    if (e.key === 'Escape' && picked.length) return setPicked([]);
    const i = now;
    const loose = e.target === document.body;
    const onRow = loose || !!(e.target as HTMLElement).closest('.d-row-main');
    // A key held down walks the pile, and puts nothing away.
    if (!i || !canEdit || (e.repeat && !/^([jk]|Arrow.*)$/.test(e.key))) return;
    const go = (fn: () => void) => (e.preventDefault(), fn());
    if (e.key === 'j' || (loose && e.key === 'ArrowDown')) go(() => reach(items[at + 1]?.id));
    else if (e.key === 'k' || (loose && e.key === 'ArrowUp')) go(() => reach(items[at - 1]?.id));
    else if (e.key === 'Enter' && onRow) go(() => accept(i));
    else if (e.key === ' ' && onRow) go(() => setPicked((p) => toggleSelected(p, i.id)));
    else if (e.key === 'e' || e.key === 'f') go(() => void elsewhere(i));
    else if (e.key === 't' && i.kind === 'line') go(() => void task(i));
    else if (e.key === 'l') go(() => later_(i, root.current?.querySelector<HTMLElement>('[data-later]')));
    else if (e.key === 'd' && i.kind !== 'file') go(() => void inbox.done([i]));
    else if (e.key === 'o' && i.kind !== 'line') go(() => A.openPath(i.path));
    else if (e.key === 'Delete' || e.key === 'Backspace') go(() => void inbox.bin([i]));
  };
  // With the keys nowhere (a toast put away, say) they still go to the pile.
  const press = useRef(onKeyDown);
  press.current = onKeyDown;
  useEffect(() => {
    if (!focused) return;
    const on = (e: KeyboardEvent) => void (e.target === document.body && press.current(e));
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [focused]);
  const menuOf = (i: InboxItem): MenuItem[] => [
    ...(homes[i.id] ?? []).map((s) => ({ label: placeWords(s).place, icon: 'check' as const, disabled: !canEdit, run: () => accept(i, s) })),
    { separator: true },
    { label: 'Somewhere else…', icon: 'folder', hotkey: 'E', disabled: !canEdit, run: () => void elsewhere(i) },
    ...(i.kind === 'line' ? [{ label: i.task ? 'Give it to a project' : 'Make it a task', icon: 'task' as const, hotkey: 'T', disabled: !canEdit, run: () => void task(i) }] : [{ label: 'Open it', icon: 'file' as const, hotkey: 'O', run: () => A.openPath(i.path) }]),
    { label: 'Later', icon: 'bell', submenu: when(i) },
    ...(i.kind !== 'file' ? [{ label: 'Done with it', icon: 'check' as const, hotkey: 'D', disabled: !canEdit, run: () => void inbox.done([i]) }] : []),
    { label: picked.includes(i.id) ? 'Take off the pile' : 'Choose', icon: 'plus', hotkey: 'Space', run: () => setPicked((p) => toggleSelected(p, i.id)) },
    { separator: true },
    { label: 'Delete', icon: 'trash', hotkey: 'Del', danger: true, disabled: !canEdit, run: () => void inbox.bin([i]) },
  ];

  const row = (i: InboxItem) => {
    const open = i.id === now?.id;
    const [first, ...others] = homes[i.id] ?? [];
    const kind = i.kind === 'file' ? 'A file' : i.kind === 'note' ? 'A note' : i.task ? 'A task' : '';
    const facts = open ? [caught(i.stamp), kind].filter(Boolean) : [];
    const aside = !open && (caught(i.stamp, true) || kind);
    const called = i.kind === 'note' ? folderNoteName(i.words) : { name: i.words };
    return (
      <li key={i.id}>
        <div className="d-row pp-caught" data-id={i.id} data-open={open || undefined} data-on={picked.includes(i.id) || undefined} onContextMenu={(e) => { e.preventDefault(); openMenu(e, menuOf(i)); }}>
          <div className="pp-caught-in">
            <button type="button" className="d-row-main" aria-expanded={open} aria-pressed={picked.includes(i.id) || undefined} onFocus={() => setHand(i.id)} onClick={(e: MouseEvent) => (e.ctrlKey || e.metaKey || e.shiftKey ? setPicked((p) => toggleSelected(p, i.id)) : setHand(i.id))}>
              <b>{called.name || 'A picture'}</b>
              {!open && called.more && <span className="d-say">{called.more}</span>}
              {!open && first && <span className="d-facts"><span>{placeWords(first).place}</span></span>}
              {facts.length > 0 && <span className="d-facts">{facts.map((f) => <span key={f}>{f}</span>)}</span>}
            </button>
            {open && (
              <>
                <Pictures item={i} />
                {i.kind === 'note' && <FirstLines path={i.path} said={called.name} />}
                {first && <p className="d-pencil pp-guess"><b>{placeWords(first).place}.</b> {placeWords(first).why}</p>}
                {others.length > 0 && <p className="pp-or">Or: {others.slice(0, 3).map((s, n) => <button key={n} type="button" className="d-link" title={s.why} disabled={!canEdit} onClick={() => accept(i, s)}>{s.target.kind === 'reminder' ? 'remind me' : s.target.label ?? s.target.name}</button>)}</p>}
                {canEdit && (
                  <div className="pp-acts">
                    {first ? <Btn kind="main" onClick={() => accept(i)}>Put it there <Key keys="Enter" /></Btn> : <Btn kind="main" onClick={() => void elsewhere(i)}>Find it a place <Key keys="Enter" /></Btn>}
                    {first && <Btn kind="quiet" onClick={() => void elsewhere(i)}>Elsewhere <Key keys="E" /></Btn>}
                    {i.kind === 'line' ? <Btn kind="quiet" onClick={() => void task(i)}>{i.task ? 'To a project' : 'Make it a task'} <Key keys="T" /></Btn> : <Btn kind="quiet" onClick={(e) => A.openPath(i.path, { where: A.whereOf(e) })}>Open <Key keys="O" /></Btn>}
                    <Btn kind="quiet" data-later aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, when(i))}>Later <Key keys="L" /></Btn>
                    {i.kind !== 'file' && <Btn kind="quiet" onClick={() => void inbox.done([i])}>Done <Key keys="D" /></Btn>}
                    <Btn kind="quiet" onClick={() => void inbox.bin([i])}>Delete <Key keys="Del" /></Btn>
                  </div>
                )}
              </>
            )}
          </div>
          {aside && <span className="d-aside">{aside}</span>}
          {!open && <span className="d-row-acts"><Tool icon="more" name="More" onClick={(e) => openMenu(e.currentTarget, menuOf(i))} /></span>}
        </div>
      </li>
    );
  };

  const menu = (): MenuItem[] => [
    ...(placed.length > 1 ? [{ label: `Put ${placed.length === sorted.length ? 'them all' : `the ${placed.length} with a suggestion`} where suggested`, icon: 'check' as const, disabled: !canEdit, run: () => void inbox.fileAll(placed) }] : []),
    { label: 'Open the Inbox note', icon: 'file', disabled: !getState().byPath.has('Inbox.md'), run: () => A.openPath('Inbox.md') },
    ...(assistant ? [{ label: 'Find work for the assistant', icon: 'sparkle' as const, run: () => openModal({ kind: 'assistant-work' }) }] : []),
    { separator: true },
    { heading: 'What you catch with no project goes' },
    { label: 'In the Inbox', checked: prefs.captureNoProject === 'inbox', run: () => void savePrefs({ captureNoProject: 'inbox', captureNoProjectChosen: true }).catch(showError) },
    { label: 'In today’s note', checked: prefs.captureNoProject === 'daily', run: () => void savePrefs({ captureNoProject: 'daily', captureNoProjectChosen: true }).catch(showError) },
  ];
  const n = sorted.length;

  return (
    <SheetPage
      tab={tab}
      title="Inbox"
      lede={inbox.items ? (n ? `${many(n, true)} ${n === 1 ? 'thing' : 'things'} to put away.${placed.length ? ` ${placed.length === n ? (n === 1 ? 'It has' : 'They all have') : `${many(placed.length, true)} ${placed.length === 1 ? 'has' : 'have'}`} a place suggested.` : ''}` : undefined) : undefined}
      acts={<Btn kind={inbox.items && !n ? 'main' : undefined} onClick={catchIt}>Catch something</Btn>}
      menu={menu}
    >
      <div
        ref={root}
        onKeyDown={onKeyDown}
        onDragOver={(e) => [...e.dataTransfer.types].includes('Files') && e.preventDefault()}
        onDrop={(e) => {
          const files = [...e.dataTransfer.files].filter((f) => /\.(eml|msg|pdf)$/i.test(f.name));
          if (!files.length || !canEdit) return;
          e.preventDefault();
          e.stopPropagation();
          void landFiles(files);
        }}
      >
        <FromTeam />
        {inbox.failed && !inbox.items ? <None title="The Inbox couldn’t be read." act={<Btn onClick={inbox.load}>Try again</Btn>}>{inbox.failed}</None>
          : !inbox.items ? <Wait lines={6} name="The Inbox" />
          : !n ? <None title="Nothing waiting.">What you catch with nowhere to go lands here: a line, a photo, a voice note, or something shared from another app. {prefs.captureKey && <><Key keys={prefs.captureKey.replace('Control', 'Ctrl')} /> catches from anywhere.</>}</None>
          : (
            <>
              {chosen.length > 0 ? (
                <div className="d-bar" role="toolbar" aria-label={`${chosen.length} chosen`} data-picked>
                  <b>{chosen.length} chosen</b>
                  <Btn kind="quiet" disabled={!canEdit || !chosen.some((i) => homes[i.id]?.length)} onClick={() => (void inbox.fileAll(chosen.filter((i) => homes[i.id]?.length)), setPicked([]))}>Put where suggested</Btn>
                  <Btn kind="quiet" disabled={!canEdit} onClick={() => (void inbox.done(chosen.filter((i) => i.kind !== 'file')), setPicked([]))}>Done</Btn>
                  <Btn kind="quiet" disabled={!canEdit} onClick={() => (void inbox.bin(chosen), setPicked([]))}>Delete</Btn>
                  <span className="d-gap" />
                  <Btn kind="quiet" onClick={() => setPicked(items.map((i) => i.id))}>All {items.length}</Btn>
                  <Btn kind="quiet" onClick={() => setPicked([])}>None</Btn>
                </div>
              ) : n > 6 && (
                <div className="d-bar">
                  <Find value={query} onChange={setQuery} placeholder="Find something you caught" box={find} onDown={() => reach(items[0]?.id)} />
                  <span className="d-gap" />
                  <Pick name="Order" menu={() => INBOX_SORTS.map((s) => ({ label: s.label, icon: sort === s.id ? 'check' : undefined, run: () => (setSort(s.id), localStorage.setItem(SORT, s.id)) }))}>{INBOX_SORTS.find((s) => s.id === sort)!.label}</Pick>
                </div>
              )}
              {items.length ? <Rows name="Waiting" className="pp-pile">{items.map(row)}</Rows> : <None title={`Nothing here says “${query.trim()}”.`} />}
            </>
          )}
      </div>
    </SheetPage>
  );
}

/** What someone in a team asked of you, until it is opened. */
function FromTeam() {
  useTeams();
  const notices = useNotices();
  const items = notices.items.filter((i) => (i.kind === 'team-task' || i.kind === 'team-mention') && i.note && peopleInSpace(i.note).some((p) => p.me));
  if (!items.length) return null;
  return (
    <Part name="From your team">
      <Rows name="From your team">
        {items.map((i) => <Row key={i.id} name={i.title} say={i.body} aside={i.read ? undefined : 'New'} onOpen={() => (A.openAtLine(i.note!, i.line ?? 0), void window.nv.notices.read(i.id).catch(showError))} />)}
      </Rows>
    </Part>
  );
}
