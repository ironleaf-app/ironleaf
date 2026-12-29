// The Inbox: what was caught and has no place yet, to get to nothing. What waits and for how long stands at the top; each
// thing says where it would go, and one press or one key puts it there and brings the next to hand.

import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { daysApart, isoOf } from '../../../../shared/hub';
import type { InboxItem, InboxSuggestion } from '../../../../shared/inbox';
import { CAUGHT_GROUPS, caughtAs, inOrder, type Caught } from '../../../../shared/inbox-kinds';
import { toggleSelected } from '../../../../shared/notes-list';
import { sortInbox, INBOX_SORTS, type InboxSort } from '../../../../shared/projects-87';
import { useAssistantSetUp } from '../../components/AssistantWork';
import { openMenu, type MenuItem } from '../../components/Menu';
import { useFindMemory } from '../../lib/findMemory';
import * as A from '../../state/actions';
import { landFiles } from '../../state/intake';
import { openModal } from '../../state/modals';
import { getState, savePrefs, showError, useApp, usePrefs } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { setBare, setGlance } from '../glance';
import { Tally, Weeks, type Sum } from '../kit/figures';
import { Lately } from '../kit/Begin';
import { Btn, Find, Keys, Ledger, None, Part, Pick, SheetPage, Wait } from '../kit/parts';
import { awayWeeks, PutAway } from './inbox/Away';
import { Catch, catchIt } from './inbox/Catch';
import { CAUGHT_COLS, CaughtRow, type Hands } from './inbox/Caught';
import { useAway, useInbox } from './inbox/data';
import { PastedHere } from '../../parts/heap/InHere';
import { isImage } from '../../lib/resolve';
import { openPicture } from '../../parts/photo/open';
import { FromTeam } from './inbox/FromTeam';
import { FromOutside } from './inbox/FromOutside';
import { askWhen, chooseTarget, later, placeWords } from './inbox/where';
import { many } from './today/say';

const SORT = 'nv-inbox-sort';
/** Waiting longer than this is worth a colour. */
const LONG_DAYS = 14;

export function InboxSheet({ tab, focused }: { tab: TabState; focused: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const prefs = usePrefs();
  const assistant = useAssistantSetUp();
  const inbox = useInbox();
  const away = useAway();
  const today = isoOf(new Date());
  const [sort, setSort] = useState<InboxSort>(() => (INBOX_SORTS.find((s) => s.id === localStorage.getItem(SORT))?.id ?? 'newest'));
  const [query, setQuery] = useFindMemory('inbox');
  // The number pressed at the top: a kind, the oldest, or what was put away.
  const [asked, setAsked] = useState('');
  const [hand, setHand] = useState<string | null>(null);
  const [writing, setWriting] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  // "Not now": to the foot of the pile until the page is opened again.
  const [aside, setAside] = useState<string[]>([]);
  const root = useRef<HTMLDivElement>(null);
  // Files held over the page, but not a picture of its own on its way out.
  const [held, setHeld] = useState(false);
  const own = useRef(false);
  const takes = (e: DragEvent) => canEdit && !own.current && e.dataTransfer.types.includes('Files');
  const find = useRef<HTMLInputElement>(null);

  const { homes } = inbox;
  const as = useMemo((): Record<string, Caught> => {
    const { byPath, files } = getState();
    return Object.fromEntries((inbox.items ?? []).map((i) => {
      const note = i.kind === 'line' ? undefined : byPath.get(i.path);
      return [i.id, caughtAs(i, note?.props, note?.mtime ?? files.find((f) => i.kind !== 'line' && f.rel === i.path)?.mtime)];
    }));
  }, [inbox.items]);
  const sorted = useMemo(() => {
    // New things are written at the foot of the Inbox note; one kept newest first is turned over.
    const all = inbox.items ?? [];
    const lines = all.filter((i) => i.kind === 'line');
    const when = lines.flatMap((i) => as[i.id].day ?? []);
    if (when[0] > when[when.length - 1]) lines.reverse();
    const list = sortInbox(inOrder([...lines, ...all.filter((i) => i.kind !== 'line')], as), sort, (id) => !!homes[id]?.length);
    return [...list.filter((i) => !aside.includes(i.id)), ...list.filter((i) => aside.includes(i.id))];
  }, [inbox.items, as, sort, homes, aside]);

  // The numbers, and what each narrows the page to.
  const n = sorted.length;
  const groups = CAUGHT_GROUPS.map((g) => ({ ...g, n: sorted.filter((i) => g.of.includes(as[i.id].kind)).length })).filter((g) => g.n);
  const most = groups.toSorted((a, b) => b.n - a.n).slice(0, 3);
  const first = sorted.flatMap((i) => as[i.id].day ?? []).sort()[0];
  const oldest = first ? daysApart(first, today) : 0;
  const weeks = away ? awayWeeks(away, today) : [];
  const week = weeks.at(-1)?.n ?? 0;
  const sums: Sum<string>[] = [
    { id: '', n, label: 'waiting', title: 'Everything that is waiting' },
    ...(groups.length > 1 ? groups.filter((g) => most.includes(g)).map((g) => ({ id: g.id, n: g.n, label: g.n === 1 ? g.one : g.many })) : []),
    ...(oldest > 0 ? [{ id: 'oldest', n: oldest, label: oldest === 1 ? 'day, the oldest' : 'days, the oldest', tone: oldest >= LONG_DAYS ? ('soon' as const) : undefined, title: 'What has waited longest' }] : []),
    ...(weeks.some((w) => w.n) ? [{ id: 'away', n: week, label: 'put away this week', draw: weeks.filter((w) => w.n > 0).length > 1 && <Weeks of={weeks} name="Put away" /> }] : []),
  ];
  const only = sums.some((s) => s.id === asked) ? asked : '';
  const words = query.trim().toLowerCase();
  const group = CAUGHT_GROUPS.find((g) => g.id === only);
  const items = sorted
    .filter((i) => (only === 'oldest' ? as[i.id].day === first : !group || group.of.includes(as[i.id].kind)))
    .filter((i) => !words || `${i.words} ${as[i.id].from} ${i.embeds.join(' ')}`.toLowerCase().includes(words));
  const chosen = items.filter((i) => picked.includes(i.id));
  const placed = items.filter((i) => homes[i.id]?.length);

  // The one in hand; when it goes, the one that takes its place.
  const was = useRef(0);
  const at = Math.max(0, items.findIndex((i) => i.id === hand));
  const found = items.some((i) => i.id === hand);
  const now = only === 'away' ? undefined : found ? items[at] : items[Math.min(was.current, items.length - 1)];
  if (found) was.current = at;
  // Beside it lies the place it would go, to judge by before it is put there; with none, the thing itself.
  const place = now && (homes[now.id]?.find((s) => s.target.path)?.target.path ?? (now.kind === 'note' ? now.path : undefined));
  useEffect(() => {
    if (inbox.items) setBare(tab.id, !n);
    if (focused && only !== 'away') setGlance(tab.id, place ? { path: place } : null);
  }, [tab.id, inbox.items, n, focused, place, only]);
  const reach = (id: string | undefined) => requestAnimationFrame(() => id && root.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"] .d-row-main`)?.focus());
  // Opened from the contents, the pile takes the keys; after that only when something going or coming back dropped them.
  const arrived = useRef(false);
  useEffect(() => {
    if (!focused || !now || writing) return void (arrived.current = arrived.current && focused);
    const el = document.activeElement;
    const title = root.current?.closest('.d-sheet')?.querySelector('h1');
    if (!el || el === document.body || (!arrived.current && (el === title || el.closest('.d-contents')))) reach(now.id);
    arrived.current = true;
  }, [focused, now?.id, items.length, writing]); // eslint-disable-line react-hooks/exhaustive-deps

  // A receipt read off a photo is looked at first: the reading is often a letter or a figure out.
  const put = (i: InboxItem, s: InboxSuggestion | undefined = homes[i.id]?.[0]) => (s?.target.type === 'receipt' && i.kind === 'file' && isImage(i.path) ? openPicture(i.path) : s ? void inbox.file(i, s.target) : void elsewhere(i));
  const elsewhere = async (i: InboxItem) => {
    const t = await chooseTarget();
    if (t) void inbox.file(i, t);
    else reach(i.id);
  };
  const task = async (i: InboxItem) => {
    const t = homes[i.id]?.find((s) => s.target.kind === 'project')?.target ?? (await chooseTarget());
    if (t) void inbox.makeTask(i, t);
  };
  const together = async () => {
    const t = await chooseTarget();
    if (!t) return;
    void inbox.fileAll(chosen, t);
    setPicked([]);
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
  const pick = (i: InboxItem, along?: boolean) => {
    const [a, b] = [at, items.indexOf(i)].sort((x, y) => x - y);
    setPicked((p) => (along ? [...new Set([...p, ...items.slice(a, b + 1).map((x) => x.id)])] : toggleSelected(p, i.id)));
  };
  const hands: Hands = {
    canEdit,
    take: (i) => setHand(i.id),
    pick,
    put,
    elsewhere: (i) => void elsewhere(i),
    task: (i) => void task(i),
    open: (i, where) => (i.kind === 'line' ? A.openAtLine(i.path, i.from ?? 0, where) : A.openPath(i.path, { where })),
    done: (i) => void inbox.done([i]),
    bin: (i) => void inbox.bin([i]),
    write: (i) => (setHand(i.id), setWriting(i.id)),
    reword: (i, next) => (setWriting(''), next ? void inbox.reword(i, next) : reach(i.id)),
    later: when,
    menu: (i) => [
      ...(homes[i.id] ?? []).map((s) => ({ label: placeWords(s).place, icon: 'check' as const, disabled: !canEdit, run: () => put(i, s) })),
      { separator: true },
      { label: homes[i.id]?.length ? 'Somewhere else…' : 'Find it a place…', icon: 'folder', hotkey: 'E', disabled: !canEdit, run: () => void elsewhere(i) },
      ...(i.kind === 'line' ? [{ label: i.task ? 'Give it to a project' : 'Make it a task', icon: 'task' as const, hotkey: 'T', disabled: !canEdit, run: () => void task(i) }] : []),
      { label: 'Later', icon: 'bell', submenu: when(i) },
      ...(i.kind !== 'file' ? [{ label: 'Done with it', icon: 'check' as const, hotkey: 'D', disabled: !canEdit, run: () => hands.done(i) }] : []),
      { separator: true },
      { label: i.kind === 'line' ? 'Open the Inbox note at it' : 'Open it', icon: 'file', hotkey: 'Enter', run: () => hands.open(i) },
      ...(i.kind === 'line' ? [{ label: 'Change the words', icon: 'pencil' as const, hotkey: 'F2', disabled: !canEdit, run: () => hands.write(i) }] : []),
      { label: picked.includes(i.id) ? 'Take off the pile' : 'Choose', icon: 'plus', hotkey: 'Space', run: () => pick(i) },
      { separator: true },
      { label: 'Delete', icon: 'trash', hotkey: 'Del', danger: true, disabled: !canEdit, run: () => hands.bin(i) },
    ],
  };

  const onKeyDown = (e: Pick<KeyboardEvent, 'target' | 'key' | 'repeat' | 'ctrlKey' | 'metaKey' | 'altKey' | 'preventDefault'>) => {
    if ((e.target as HTMLElement).closest('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '/' && find.current) return e.preventDefault(), find.current.focus();
    if (e.key === 'Escape' && picked.length) return setPicked([]);
    const i = now;
    const loose = e.target === document.body;
    const onRow = loose || !!(e.target as HTMLElement).closest('.d-row-main');
    // A key held down walks the pile, and puts nothing away.
    if (!i || (e.repeat && !/^([jk]|Arrow.*)$/.test(e.key))) return;
    const go = (fn: () => void) => (e.preventDefault(), fn());
    if (e.key === 'j' || (loose && e.key === 'ArrowDown')) go(() => reach(items[at + 1]?.id));
    else if (e.key === 'k' || (loose && e.key === 'ArrowUp')) go(() => reach(items[at - 1]?.id));
    else if ((e.key === 'Enter' && onRow) || e.key === 'o') go(() => hands.open(i));
    else if (!canEdit) return;
    else if (e.key === 'f') go(() => put(i));
    else if (e.key === 'e') go(() => void elsewhere(i));
    else if (e.key === ' ' && onRow) go(() => pick(i));
    else if (e.key === 't' && i.kind === 'line') go(() => void task(i));
    else if (e.key === 'l') go(() => { const by = root.current?.querySelector<HTMLElement>('[data-later]'); by ? openMenu(by, when(i)) : notNow(i); });
    else if (e.key === 'd' && i.kind !== 'file') go(() => hands.done(i));
    else if (e.key === 'F2' && i.kind === 'line') go(() => hands.write(i));
    else if (e.key === 'Delete' || e.key === 'Backspace') go(() => hands.bin(i));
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

  const order = (next: InboxSort) => (setSort(next), localStorage.setItem(SORT, next));
  const menu = (): MenuItem[] => [
    ...(placed.length > 1 ? [{ label: `Put ${placed.length === n ? 'them all' : `the ${placed.length} with a suggestion`} where suggested`, icon: 'check' as const, disabled: !canEdit, run: () => void inbox.fileAll(placed) }] : []),
    { label: 'Open the Inbox note', icon: 'file', disabled: !getState().byPath.has('Inbox.md'), run: () => A.openPath('Inbox.md') },
    ...(assistant ? [{ label: 'Find work for the assistant', ai: true, icon: 'sparkle' as const, run: () => openModal({ kind: 'assistant-work' }) }] : []),
    { separator: true },
    { heading: 'What you catch with no project goes' },
    { label: 'In the Inbox', checked: prefs.captureNoProject === 'inbox', run: () => void savePrefs({ captureNoProject: 'inbox', captureNoProjectChosen: true }).catch(showError) },
    { label: 'In today’s note', checked: prefs.captureNoProject === 'daily', run: () => void savePrefs({ captureNoProject: 'daily', captureNoProjectChosen: true }).catch(showError) },
  ];
  const homed = sorted.filter((i) => homes[i.id]?.length).length;
  const lede = !inbox.items ? undefined
    : !n ? `Nothing waiting.${week ? ` ${many(week, true)} ${week === 1 ? 'thing' : 'things'} put away this week.` : ''}`
    : !homed ? 'None of it says where it belongs. Find each a place, and the next comes to hand.'
    : homed === n ? `${n === 1 ? 'It has' : n === 2 ? 'Both have' : 'They all have'} a place suggested.`
    : `${many(homed, true)} of the ${many(n)} ${homed === 1 ? 'has' : 'have'} a place suggested.`;
  const history = (of: NonNullable<typeof away>) => <PutAway record={of} today={today} canEdit={canEdit} back={(x) => void inbox.back(x)} near={(path) => n && setGlance(tab.id, path ? { path } : null)} />;

  return (
    <SheetPage tab={tab} title="Inbox" className="pp-inbox" lede={lede} acts={<><Btn kind="quiet" onClick={() => A.openSingle('head', 'current')}>Empty your head</Btn><Btn kind={inbox.items && !n ? 'main' : undefined} onClick={catchIt}>Catch something</Btn></>} menu={menu}>
      <div
        ref={root}
        onKeyDown={onKeyDown}
        className="pp-landing"
        data-over={held || undefined}
        onDragStart={() => (own.current = true)}
        onDragEnd={() => (own.current = false)}
        onDragOver={(e) => takes(e) && (e.preventDefault(), setHeld(true))}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setHeld(false)}
        onDrop={(e) => {
          setHeld(false);
          const files = [...e.dataTransfer.files];
          // A note is opened wherever it is dropped (boot.ts).
          if (!takes(e) || !files.length || files.some((f) => /\.(md|markdown|mdown|mkd)$/i.test(f.name))) return;
          e.preventDefault();
          e.stopPropagation();
          void landFiles(files);
        }}
      >
        <PastedHere showing={focused} canEdit={canEdit} />
        <FromTeam />
        <FromOutside />
        {inbox.failed && !inbox.items ? <None title="The Inbox couldn’t be read." act={<Btn onClick={inbox.load}>Try again</Btn>}>{inbox.failed}</None>
          : !inbox.items ? <Wait lines={6} name="The Inbox" />
          : !n ? (
            <>
              {canEdit && <Catch />}
              {away && away.away.length > 0 && <Part name="Put away lately">{history(away)}</Part>}
              <Lately name="Back to what you were on" most={away?.away.length ? 6 : 10} />
            </>
          ) : (
            <>
              {sums.length > 1 && <Tally name="What is waiting" of={sums} value={only} onChange={(id) => (setAsked(id === only ? '' : id), setPicked([]))} />}
              {only === 'away' ? away && history(away) : (
                <>
                  {chosen.length > 0 ? (
                    <div key="chosen" className="d-bar" role="toolbar" aria-label={`${chosen.length} chosen`} data-picked>
                      <b>{chosen.length} chosen</b>
                      <Btn kind="quiet" disabled={!canEdit || !chosen.some((i) => homes[i.id]?.length)} onClick={() => (void inbox.fileAll(chosen.filter((i) => homes[i.id]?.length)), setPicked([]))}>Put where suggested</Btn>
                      <Btn kind="quiet" disabled={!canEdit} onClick={() => void together()}>Put {chosen.length === 1 ? 'it' : 'them'} in…</Btn>
                      <Btn kind="quiet" disabled={!canEdit} onClick={() => (void inbox.done(chosen.filter((i) => i.kind !== 'file')), setPicked([]))}>Done</Btn>
                      <Btn kind="quiet" disabled={!canEdit} onClick={() => (void inbox.bin(chosen), setPicked([]))}>Delete</Btn>
                      <span className="d-gap" />
                      <Btn kind="quiet" onClick={() => setPicked(items.map((i) => i.id))}>All {items.length}</Btn>
                      <Btn kind="quiet" onClick={() => setPicked([])}>None</Btn>
                    </div>
                  ) : n > 6 && (
                    <div key="find" className="d-bar">
                      <Find value={query} onChange={setQuery} placeholder="Find something you caught" box={find} onDown={() => reach(items[0]?.id)} />
                      <span className="d-gap" />
                      {canEdit && placed.length > 1 && <Btn kind="quiet" title="Each to the first place suggested for it" onClick={() => void inbox.fileAll(placed)}>Put {placed.length === items.length ? 'all' : 'the'} {placed.length} where suggested</Btn>}
                      <Pick name="Order" menu={() => INBOX_SORTS.map((s) => ({ label: s.label, icon: sort === s.id ? 'check' : undefined, run: () => order(s.id) }))}>{INBOX_SORTS.find((s) => s.id === sort)!.label}</Pick>
                    </div>
                  )}
                  {items.length ? (
                    <Ledger name="Waiting" cols={CAUGHT_COLS} order={sort === 'suggested' ? { by: 'to' } : sort === 'photos' ? undefined : { by: 'when', up: sort === 'oldest' }} onOrder={(o) => order(o.by === 'to' ? 'suggested' : o.up ? 'oldest' : 'newest')}>
                      {items.map((i) => <CaughtRow key={i.id} item={i} as={as[i.id]} homes={homes[i.id] ?? []} today={today} open={i.id === now?.id} on={picked.includes(i.id)} writing={writing === i.id} hands={hands} />)}
                    </Ledger>
                  ) : <None title={`Nothing here says “${query.trim()}”.`} />}
                  {canEdit && <Keys of={[['↑ ↓', 'Move'], ['Enter', 'Open'], ['F', 'Put it there'], ['E', 'Elsewhere'], ['T', 'Task'], ['L', 'Later'], ['D', 'Done'], ['Del', 'Delete'], ['Space', 'Choose'], ...(n > 6 ? [['/', 'Find'] as const] : [])]} />}
                </>
              )}
            </>
          )}
      </div>
    </SheetPage>
  );
}
