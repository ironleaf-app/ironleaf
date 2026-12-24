// Reading list: links kept for later, pages clipped from the browser and new posts from the sites you follow, unread
// first, with the page itself beside the list.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { readingAgo, readingOrder, type ReadingItem, type ReadingStore } from '../../../../shared/feeds';
import { plural } from '../../../../shared/words';
import { confirm } from '../../components/Dialogs';
import type { MenuItem } from '../../components/Menu';
import { showError, toast, useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { Btn, Field, Find, None, Pick, PickOne, Row, Rows, SheetPage, Wait, useMore } from '../kit/parts';
import { Ask } from './places/Ask';
import { Beside } from './places/parts';
import { Article } from './reading/Article';
import { some } from './today/say';

type Which = 'unread' | 'all' | 'kept' | 'starred';
const IS: Record<Which, (i: ReadingItem) => boolean> = { unread: (i) => !i.read, all: () => true, kept: (i) => !!i.saved, starred: (i) => !!i.starred };
const WORDS: Record<Which, string> = { unread: 'Unread', all: 'All', kept: 'Kept as notes', starred: 'Starred' };

/** An address, to read once or to follow. */
function Add({ onClose, onDone }: { onClose(): void; onDone(item?: ReadingItem): void }) {
  const [url, setUrl] = useState('');
  const [how, setHow] = useState<'page' | 'site'>('page');
  const go = async () => {
    const at = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    if (!URL.canParse(at) || !new URL(at).hostname.includes('.')) throw new Error('That isn’t a web address. Copy all of it from the top of your browser.');
    if (how === 'page') return onDone(await window.nv.reading.addLink(at));
    const r = await window.nv.reading.follow(at);
    toast(`You follow ${r.title} now. ${plural(r.added, 'new post')} came in.`);
    onDone();
  };
  return (
    <Ask title="What do you want to read?" ok={how === 'page' ? 'Read it later' : 'Follow the site'} onGo={url.trim() ? go : undefined} onClose={onClose}>
      <Field name="Its address"><input className="d-box" inputMode="url" value={url} placeholder="https://" onChange={(e) => setUrl(e.target.value)} /></Field>
      <PickOne<'page' | 'site'> name="What comes here" value={how} onChange={setHow} of={[{ id: 'page', label: 'This page' }, { id: 'site', label: 'Every new post on the site' }]} />
    </Ask>
  );
}

const ago = (i: ReadingItem) => readingAgo(i.published || i.added, Date.now());

export function ReadingSheet({ tab }: { tab: TabState; focused: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const [store, setStore] = useState<ReadingStore | null>(null);
  const [which, setWhich] = useState<Which>('unread');
  const [feed, setFeed] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => window.nv.reading.list().then((r) => setStore(Array.isArray(r?.items) && Array.isArray(r?.feeds) ? r : { feeds: [], items: [] }), () => setStore({ feeds: [], items: [] })), []);
  useEffect(() => void load(), [load]);

  const inFeed = useMemo(() => readingOrder(store?.items ?? []).filter((i) => !feed || i.feed === feed), [store, feed]);
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    // What is being read stays in the list, though reading it takes it out of the unread.
    return inFeed.filter((i) => (i.id === open || IS[which](i)) && (!words || `${i.title} ${i.site} ${i.summary}`.toLowerCase().includes(words)));
  }, [inFeed, which, query, open]);
  const [most, foot] = useMore(shown.length, `${which}${feed}${query}`);
  const item = store?.items.find((i) => i.id === open);
  const unread = store?.items.filter((i) => !i.read).length ?? 0;
  const feeds = store?.feeds ?? [];

  const check = () => void window.nv.reading.refresh().then((n) => (toast(n ? `${plural(n, 'new post')}.` : 'Nothing new just now.'), load()), showError);
  const leave = async (url: string, title: string) => {
    if (!(await confirm(`Stop following ${title}?`, { message: 'Its unread posts leave the list. Pages you kept stay.', ok: 'Stop following' }))) return;
    await window.nv.reading.unfollow(url).catch(showError);
    if (feed === url) setFeed(null);
    void load();
  };
  const menu = (): MenuItem[] => [
    { label: 'Look for new posts', icon: 'refresh', disabled: !feeds.length, run: check },
    { label: feed ? 'Mark these all read' : 'Mark everything read', icon: 'check', disabled: !unread, run: () => void window.nv.reading.markAllRead(feed ?? undefined).then(load, showError) },
    { separator: true },
    { label: 'Stop following', icon: 'close', disabled: !feeds.length, submenu: feeds.map((f) => ({ label: f.title || f.url, run: () => void leave(f.url, f.title || f.url) })) },
  ];
  return (
    <SheetPage
      tab={tab}
      room="wide"
      title="Reading list"
      lede={store?.items.length ? (unread ? `${some(unread, 'page', 'pages', true)} to read${feeds.length ? `, and you follow ${some(feeds.length, 'site')}` : ''}.` : 'You have read everything here.') : undefined}
      acts={<Btn kind="main" disabled={!canEdit} onClick={() => setAdding(true)}>Add a page</Btn>}
      menu={menu}
    >
      {!store ? (
        <Wait name="Opening the list" />
      ) : !store.items.length && !feeds.length ? (
        <None title="Nothing to read yet.">Add a page to read later, or a site to follow its new posts. Pages you clip from the browser come here too.</None>
      ) : (
        <Beside name="The page" read={{ open: !!item, onBack: () => setOpen(null) }} look={item && <Article key={item.id} item={item} onChanged={() => void load()} />}>
          <div className="d-bar">
            {store.items.length > 8 && <Find value={query} onChange={setQuery} placeholder="Find a page" />}
            <PickOne<Which> name="Which pages" value={which} onChange={setWhich} of={(Object.keys(WORDS) as Which[]).filter((w) => w === 'unread' || w === 'all' || inFeed.some(IS[w])).map((id) => ({ id, label: WORDS[id], count: id === 'unread' ? inFeed.filter(IS.unread).length : undefined }))} />
            {feeds.length > 0 && <Pick name="From" menu={() => [{ label: 'From anywhere', checked: !feed, run: () => setFeed(null) }, { separator: true }, ...feeds.map((f) => ({ label: f.title || f.url, hint: f.problem ? 'Can’t be read' : String(store.items.filter((i) => i.feed === f.url && !i.read).length), checked: feed === f.url, run: () => setFeed(f.url) }))]}>{feed ? (feeds.find((f) => f.url === feed)?.title ?? 'One site') : 'From anywhere'}</Pick>}
          </div>
          {feed && feeds.find((f) => f.url === feed)?.problem && <p className="d-said pl-note">{feeds.find((f) => f.url === feed)!.problem}</p>}
          <Rows name="To read">
            {shown.slice(0, most).map((i) => (
              <Row
                key={i.id}
                name={i.title}
                say={i.summary}
                facts={[i.site, item && ago(i), i.saved && 'Kept as a note', i.starred && 'Starred'].filter(Boolean).map((f) => <span key={String(f)}>{f}</span>)}
                aside={!item && ago(i)}
                done={i.read && which !== 'kept' && which !== 'starred'}
                on={i.id === open}
                onOpen={() => setOpen(i.id)}
                menu={() => [
                  { label: i.read ? 'Mark unread' : 'Mark read', icon: 'check', run: () => void window.nv.reading.mark(i.id, { read: !i.read }).then(load, showError) },
                  { label: i.starred ? 'Take the star off' : 'Star it', icon: 'star', run: () => void window.nv.reading.mark(i.id, { starred: !i.starred }).then(load, showError) },
                  { label: 'Open in the browser', icon: 'external', run: () => window.open(i.url, '_blank') },
                  { separator: true },
                  { label: 'Take it off the list', icon: 'trash', run: () => void window.nv.reading.remove(i.id).then(load, showError) },
                ]}
              />
            ))}
          </Rows>
          {foot}
          {!shown.length && <None title={query.trim() ? `No page says “${query.trim()}”.` : which === 'unread' ? 'You have read everything here.' : 'None of those yet.'} />}
        </Beside>
      )}
      {adding && (
        <Add
          onClose={() => setAdding(false)}
          onDone={(added) => {
            setAdding(false);
            void load().then(() => added && setOpen(added.id));
          }}
        />
      )}
    </SheetPage>
  );
}
