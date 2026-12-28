// Reading list: links kept for later, pages clipped from the browser and new posts from the sites you follow. What is left
// to read first, each with how far through it you are and how long is left; the page itself opens beside the list.

import { type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { type FeedEntry, readingOrder, type ReadingItem, type ReadingStore } from '../../../../shared/feeds';
import { isoOf } from '../../../../shared/hub';
import { type Length, lengthOf, monthRead, reach, readByMonth, setRead, standingOf, type Standing, timeFor } from '../../../../shared/reading-sums';
import { minutesWords } from '../../../../shared/task-plan';
import { monthWords } from '../../../../shared/views';
import { plural } from '../../../../shared/words';
import { confirm } from '../../components/Dialogs';
import type { MenuItem } from '../../components/Menu';
import * as A from '../../state/actions';
import { showError, toast, useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { Bars, type Sum, Tally } from '../kit/figures';
import { Begin, Lately, LinksKept } from '../kit/Begin';
import { Btn, Find, Keys, None, type Order, SheetPage, useMore, Wait, Word } from '../kit/parts';
import { type Choice, ShelfAside, ShelfBar } from './library/Shelves';
import { idAt } from './places/parts';
import { Add } from './reading/Add';
import { Article } from './reading/Article';
import { cameOf, inOrder, type Opened, Pages, stands } from './reading/Pages';
import { some } from './today/say';
import { rowsOf, standOn } from './view/walk';

/** `read:2026-12` is what was read in that month. */
type Which = 'unread' | 'part' | 'kept' | 'starred' | 'all' | `read:${string}`;
const fitsIn = (i: ReadingItem, which: Which): boolean => (which === 'all' ? true : which === 'unread' ? !i.read : which === 'part' ? standingOf(i) === 'part' : which === 'kept' ? !!i.saved : which === 'starred' ? !!i.starred : monthRead(i) === which.slice(5));
const LENGTHS: Record<Length, string> = { short: 'Up to 5 minutes', mid: '5 to 15 minutes', long: 'Longer', unknown: 'Not known yet' };
const NOTHING: Record<string, string> = { unread: 'You have read everything here.', part: 'Nothing is part read.', kept: 'No page is kept as a note.', starred: 'Nothing is starred.' };
const EMPTY: ReadingStore = { feeds: [], items: [] };

export function ReadingSheet({ tab }: { tab: TabState; focused: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const [store, setStore] = useState<ReadingStore | null>(null);
  const [which, setWhich] = useState<Which>('unread');
  const [sites, setSites] = useState<string[]>([]);
  const [lengths, setLengths] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<Order>();
  const [open, setOpen] = useState<Opened>(null);
  const [adding, setAdding] = useState(false);
  const find = useRef<HTMLInputElement>(null);
  const page = useRef<HTMLDivElement>(null);

  const load = useCallback(() => window.nv.reading.list().then((r) => setStore(Array.isArray(r?.items) && Array.isArray(r?.feeds) ? r : EMPTY), () => setStore(EMPTY)), []);
  useEffect(() => void load(), [load]);

  // ── What is shown ──
  const items = useMemo(() => readingOrder(store?.items ?? []), [store]);
  const feeds = store?.feeds ?? [];
  const words = query.trim().toLowerCase();
  const fromOf = useCallback((i: ReadingItem) => (i.feed && store?.feeds.find((f) => f.url === i.feed)?.title) || i.site || new URL(i.url).hostname, [store]);
  const { shown, bySite, byLength } = useMemo(() => {
    const at = items.filter((i) => fitsIn(i, which) && (!words || `${i.title} ${i.site} ${i.summary}`.toLowerCase().includes(words)));
    const site = (i: ReadingItem) => !sites.length || sites.includes(fromOf(i));
    const length = (i: ReadingItem) => !lengths.length || lengths.includes(lengthOf(i));
    const chosen = at.filter((i) => site(i) && length(i));
    // What is being read stays in the list, though reading it takes it out of what is left to read.
    return { shown: items.filter((i) => i.id === open?.id || chosen.includes(i)), bySite: at.filter(length), byLength: at.filter(site) };
  }, [items, which, words, sites, lengths, open, fromOf]);
  const [most, foot] = useMore(shown.length, [which, sites, lengths, query, order?.by].join('\n'));
  /** The month it shows what was read in, if it does. */
  const month = which.startsWith('read:') ? which.slice(5) : '';
  const listed = useMemo(() => {
    const rank: Record<Standing, number> = { part: 0, new: 1, read: 2 };
    return (order ? inOrder(shown, order) : shown.toSorted((a, b) => rank[stands(a, open)] - rank[stands(b, open)] || (month ? (b.done ?? 0) - (a.done ?? 0) : cameOf(b) - cameOf(a)))).slice(0, most);
  }, [shown, order, most, open, month]);
  const item = items.find((i) => i.id === open?.id);
  const unread = items.filter((i) => !i.read);
  const part = unread.filter((i) => i.far);

  // ── One of them, open ──
  // Its line stays where it was on the sheet as the page comes or goes, so the list is still under the pointer. Where
  // there is room for only one of them, the page starts at the top.
  const spot = useRef({ at: 0, y: 200 });
  const show = (id: string | null) => {
    const one = items.find((i) => i.id === id);
    const box = page.current!.closest<HTMLElement>('[data-page-scroll]')!;
    const line = () => rowsOf(page.current).findIndex((x) => x.dataset.id === (id ?? open?.id));
    const down = (at: number) => rowsOf(page.current)[at].getBoundingClientRect().top - box.getBoundingClientRect().top;
    const was = line();
    if (was >= 0) spot.current = { at: was, y: down(was) };
    flushSync(() => setOpen(one ? { id: one.id, as: standingOf(one) } : null));
    const now = line();
    if (now >= 0) box.scrollTop += down(now) - spot.current.y;
    if (!one) return standOn(page.current, open?.id ?? '', spot.current.at);
    const look = page.current!.querySelector<HTMLElement>('.pl-look')!;
    look.scrollTo(0, 0);
    if (now < 0) look.scrollIntoView({ block: 'start' });
    // The keys go down the page now, not the list.
    look.focus({ preventScroll: true });
  };

  // ── What can be done ──
  const put = (id: string, change: (i: ReadingItem) => void) => setStore((s) => s && { ...s, items: s.items.map((i) => (i.id === id ? (change((i = { ...i })), i) : i)) });
  const mark = (id: string, patch: { read?: boolean; starred?: boolean; far?: number }) => void window.nv.reading.mark(id, patch).catch((err) => (showError(err), load()));
  const read = (i: ReadingItem) => {
    const at = rowsOf(page.current).findIndex((x) => x.dataset.id === i.id);
    flushSync(() => put(i.id, (x) => setRead(x, !i.read, Date.now())));
    if (document.activeElement === document.body) standOn(page.current, i.id, at);
    mark(i.id, { read: !i.read });
    if (!i.read) toast(`You have read “${i.title}”.`, { label: 'Undo', run: () => void window.nv.reading.markUnread([i.id]).then(load, showError) });
  };
  const star = (i: ReadingItem) => (put(i.id, (x) => (x.starred = !i.starred || undefined)), mark(i.id, { starred: !i.starred }));
  const gone = (i: ReadingItem) => {
    if (open?.id === i.id) show(null);
    void window.nv.reading.remove(i.id).then(() => (load(), toast(`“${i.title}” is off the list.`, { label: 'Undo', run: () => void window.nv.reading.putBack(i.id).then(load, showError) })), showError);
  };
  const keep = (i: ReadingItem) => void window.nv.reading.keep(i.id).then((path) => (toast('It is a note now, in Reading / Saved.', { label: 'Open', run: () => A.openPath(path) }), load()), showError);
  const hands = {
    open, onRead: read, onStar: star,
    onOpen: (i: ReadingItem) => show(i.id),
    menu: (i: ReadingItem): MenuItem[] => [
      { label: i.read ? 'Mark unread' : 'Mark read', icon: 'check', hotkey: 'X', run: () => read(i) },
      { label: i.starred ? 'Take the star off' : 'Star it', icon: 'star', hotkey: 'S', run: () => star(i) },
      { separator: true },
      i.saved ? { label: 'Open the note', icon: 'notes', run: () => A.openPath(i.saved!) } : { label: 'Keep as a note', icon: 'notes', disabled: !canEdit, run: () => keep(i) },
      { label: 'Open in the browser', icon: 'external', run: () => window.open(i.url, '_blank') },
      { separator: true },
      { label: 'Take it off the list', icon: 'trash', run: () => gone(i) },
    ],
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    const at = items.find((i) => i.id === (idAt(e) ?? open?.id));
    if (e.key === 'Escape' && open) show(null);
    else if (e.key === '/') find.current?.focus();
    else if (e.key === 'x' && at) read(at);
    else if (e.key === 's' && at) star(at);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const check = () => void window.nv.reading.refresh().then((n) => (toast(n ? `${plural(n, 'new post')}.` : 'Nothing new just now.'), load()), showError);
  const clear = (feed?: { url: string }) => void window.nv.reading.markAllRead(feed?.url).then((ids) => (load(), toast(`${plural(ids.length, 'page')} marked read.`, { label: 'Undo', run: () => void window.nv.reading.markUnread(ids).then(load, showError) })), showError);
  const leave = async (url: string, title: string) => {
    if (!(await confirm(`Stop following ${title}?`, { message: 'Its unread posts leave the list. Pages you kept stay.', ok: 'Stop following' }))) return;
    await window.nv.reading.unfollow(url).catch(showError);
    setSites((was) => was.filter((s) => s !== title));
    void load();
  };
  const feed = sites.length === 1 ? feeds.find((f) => f.title === sites[0]) : undefined;
  const menu = (): MenuItem[] => [
    { label: 'Look for new posts', icon: 'refresh', disabled: !feeds.length, run: check },
    { label: feed ? `Mark all from ${feed.title} read` : 'Mark everything read', icon: 'check', disabled: !unread.length, run: () => clear(feed) },
    { separator: true },
    { label: 'Stop following', icon: 'close', disabled: !feeds.length, submenu: feeds.map((f) => ({ label: f.title || f.url, run: () => void leave(f.url, f.title || f.url) })) },
  ];

  // ── What it comes to ──
  const now = new Date();
  const today = isoOf(now);
  const months = readByMonth(items, now);
  const time = (of: ReadingItem[], left = '') => {
    const { minutes, more } = timeFor(of);
    return minutes > 0 && <small>{minutesWords(minutes)}{left}{more && ' or more'}</small>;
  };
  const sums = [
    { id: 'unread', n: unread.length, label: <>to read{time(unread)}</> },
    { id: 'part', n: part.length, label: <>part read{time(part, ' left')}</> },
    { id: `read:${today.slice(0, 7)}`, n: months.at(-1)?.n ?? 0, label: 'read this month' },
    { id: 'kept', n: items.filter((i) => i.saved).length, label: 'kept as notes' },
    { id: 'starred', n: items.filter((i) => i.starred).length, label: 'starred' },
  ].filter((s) => s.n || s.id === 'unread') as Sum<Which>[];
  const count = (of: ReadingItem[], key: (i: ReadingItem) => string, id: string) => of.filter((i) => key(i) === id).length;
  const from = [...new Set([...feeds.map((f) => f.title), ...items.filter((i) => fitsIn(i, which)).map(fromOf), ...sites])];
  const siteMenu = (f: FeedEntry): MenuItem[] => [
    { label: 'Mark all of these read', icon: 'check', run: () => clear(f) },
    { label: 'Stop following', icon: 'close', run: () => void leave(f.url, f.title) },
  ];
  const shelves: Choice[] = [
    { id: 'length', many: 'How long', one: 'How long', value: lengths, onChange: setLengths, of: (Object.keys(LENGTHS) as Length[]).map((id) => ({ id, name: LENGTHS[id], n: count(byLength, lengthOf, id) })).filter((x) => x.n || lengths.includes(x.id)) },
    {
      id: 'site', many: 'From', one: 'From anywhere', value: sites, onChange: setSites,
      of: from.map((id) => {
        const f = feeds.find((x) => x.title === id);
        return { id, name: id, n: count(bySite, fromOf, id), say: f?.problem ? 'Can’t be read just now' : undefined, title: f && (f.problem || 'You follow it'), menu: f && (() => siteMenu(f)) };
      }).sort((a, b) => b.n - a.n),
    },
  ].filter((s) => s.of.length > 1);
  const several = items.length > 5;
  const narrowed = !!(sites.length || lengths.length || words);
  const showAll = () => (setSites([]), setLengths([]), setQuery(''));
  // The one after it that is still to be read, or the first of them after the last.
  const left = listed.filter((i) => !i.read || i.id === open?.id);
  const next = left[left.findIndex((i) => i.id === open?.id) + 1] ?? left.find((i) => i.id !== open?.id);
  const aside = !item && several;
  return (
    <SheetPage
      tab={tab}
      room="wide"
      className="lb-page"
      title="Reading list"
      lede={items.length ? (unread.length ? `${some(unread.length, 'page', 'pages', true)} to read${feeds.length ? `, and you follow ${some(feeds.length, 'site')}` : ''}.` : 'You have read everything here.') : undefined}
      acts={<Btn kind="main" disabled={!canEdit} onClick={() => setAdding(true)}>Add a page</Btn>}
      menu={menu}
    >
      {!store ? (
        <Wait name="Opening the list" />
      ) : !items.length && !feeds.length ? (
        <Begin title="Nothing to read yet." say="Add a page to read later, or a site to follow its new posts. Pages you clip from the browser come here too.">
          <LinksKept name="Pages your notes point to" onAdd={(url) => void window.nv.reading.addLink(url).then(load, showError)} />
          <Lately name="The longest notes of your own" most={12} long />
        </Begin>
      ) : (
        <div ref={page} onKeyDown={onKeyDown}>
          {several && !item && <div className="pl-sums"><Tally<Which> name="Your reading in numbers" value={which} onChange={(id) => setWhich(id === which ? 'all' : id)} of={sums} /></div>}
          <div className={item ? 'pl-beside' : 'lb-spread'} data-read={item ? 'open' : undefined} data-aside={aside || undefined}>
            <div className={item ? 'pl-list rd-beside' : undefined}>
              {several && (
                <div className="d-bar">
                  <Find value={query} onChange={setQuery} placeholder="Find a page" box={find} />
                  {!item && <ShelfBar of={shelves} />}
                </div>
              )}
              {feed?.problem && <p className="d-said pl-note">{feed.problem}</p>}
              {narrowed && shown.length > 0 && !item && <p className="lb-now" role="status">{plural(shown.length, 'page')}{lengths.length > 0 && `, ${lengths.map((l) => LENGTHS[l as Length].toLowerCase()).join(' or ')}`}{sites.length > 0 && `, from ${sites.join(' or ')}`}{words && `, that ${shown.length === 1 ? 'says' : 'say'} “${query.trim()}”`}. <Word onClick={showAll}>Show them all</Word></p>}
              {month && !narrowed && !item && <p className="lb-now" role="status">Read in {monthWords(Number(month.slice(0, 4)), Number(month.slice(5)) - 1)}. <Word onClick={() => setWhich('unread')}>Back to what is left</Word></p>}
              {shown.length > 0 ? (
                <>
                  <Pages of={listed} all={shown} order={order} onOrder={setOrder} hands={hands} />
                  {foot}
                </>
              ) : (
                <None title={words ? `No page says “${query.trim()}”.` : narrowed ? 'None of those.' : (NOTHING[which] ?? 'Nothing was read that month.')} act={narrowed ? <Btn onClick={showAll}>Show them all</Btn> : which === 'unread' && items.length > 0 && <Btn onClick={() => setWhich('all')}>Show what you have read</Btn>} />
              )}
            </div>
            {item ? (
              <aside key="page" className="pl-look d-scroll rd-open" tabIndex={-1} aria-label="The page">
                <button type="button" className="d-link pl-back" onClick={() => show(null)}>Back to the list</button>
                <Article
                  key={item.id}
                  item={item}
                  next={next}
                  onNext={() => next && show(next.id)}
                  onBack={() => show(null)}
                  onFar={(far) => (put(item.id, (x) => reach(x, far, Date.now())), mark(item.id, { far }))}
                  onRead={() => read(item)}
                  onStar={() => star(item)}
                  onChanged={() => void load()}
                />
              </aside>
            ) : aside && (
              <ShelfAside name="What there is to read" of={shelves}>
                {months.length > 1 && (
                  <section className="g-shelf rd-months">
                    <h3>Read each month</h3>
                    <Bars name="Pages read each month" height={72} say={(n) => plural(n, 'page')} value={month} onPick={(id) => setWhich(month === id ? 'unread' : `read:${id}`)} of={months.map((m) => ({ id: m.id, label: monthWords(m.year, m.month).slice(0, 3), n: m.n, part: m.id === today.slice(0, 7) }))} />
                  </section>
                )}
              </ShelfAside>
            )}
          </div>
          {several && shown.length > 0 && <Keys of={item ? [['Space', 'further down'], ['X', 'read it'], ['S', 'star it'], ['Esc', 'back to the list']] : [['/', 'find'], ['↑ ↓', 'move'], ['Enter', 'read'], ['X', 'read it'], ['S', 'star it'], ['Right click', 'everything else']]} />}
        </div>
      )}
      {adding && (
        <Add
          onClose={() => setAdding(false)}
          onDone={(added) => {
            setAdding(false);
            void load().then(() => added && setOpen({ id: added.id, as: 'new' }));
          }}
        />
      )}
    </SheetPage>
  );
}
