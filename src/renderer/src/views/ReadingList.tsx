// SPDX-License-Identifier: AGPL-3.0-or-later
// The Reading list (3.1 wave D, 9 Dec 2026, item #14; src/shared/feeds.ts, src/main/reading.ts): links saved to read
// later, pages clipped from the browser, and the new posts of the feeds the person follows, in one list beside a clean
// reader. Unread first. Highlights made while reading land in the Highlights library.

import { errorMessage } from '../lib/errors';
import { useEffect, useMemo, useState } from 'react';
import { readingAgo, readingOrder, type ReadingItem, type ReadingStore } from '../../../shared/feeds';
import { confirm } from '../components/Dialogs';
import { Icon, type IconName } from '../components/Icon';
import { PageHead } from '../components/PageHead';
import { PageEmpty } from '../components/PageStates';
import { ArticleReader } from '../components/ArticleReader';
import { RoomStats } from '../components/RoomStats';
import { hashTint } from '../lib/projectLook';
import { toast, useApp } from '../state/store';

type Show = 'unread' | 'all' | 'kept' | 'starred' | `feed:${string}`;
const FROM_ICON: Record<ReadingItem['from'], IconName> = { feed: 'newspaper', link: 'link', clip: 'globe' };
const FROM_WORDS: Record<ReadingItem['from'], string> = { feed: 'Feed', link: 'Saved link', clip: 'Clipped' };
const plain = (err: unknown, fallback: string) => errorMessage(err) || fallback;

export function ReadingList() {
  const [store, setStore] = useState<ReadingStore | null>(null);
  const [show, setShow] = useState<Show>('unread');
  const [picked, setPicked] = useState<string | null>(null);
  const [addr, setAddr] = useState('');
  const [busy, setBusy] = useState<'' | 'add' | 'follow' | 'refresh'>('');
  const canEdit = useApp((s) => s.canEdit);

  // A store that is not one reads as empty (final2, 10 Dec 2026), never as a page that could not show.
  const load = () => window.nv.reading.list().then((r) => setStore(r && Array.isArray(r.items) && Array.isArray(r.feeds) ? r : { feeds: [], items: [] }), () => setStore({ feeds: [], items: [] }));
  useEffect(() => {
    void load();
  }, []);

  const items = useMemo(() => {
    const all = readingOrder(store?.items ?? []);
    if (show === 'unread') return all.filter((i) => !i.read);
    if (show === 'kept') return all.filter((i) => i.saved);
    if (show === 'starred') return all.filter((i) => i.starred);
    if (show.startsWith('feed:')) return all.filter((i) => i.feed === show.slice(5));
    return all;
  }, [store, show]);
  const current = store?.items.find((i) => i.id === picked) ?? null;
  const unread = store?.items.filter((i) => !i.read).length ?? 0;
  const unreadOf = (feed: string) => store?.items.filter((i) => i.feed === feed && !i.read).length ?? 0;

  const add = async (mode: 'add' | 'follow') => {
    const url = addr.trim();
    if (!url) {
      toast(mode === 'add' ? 'Paste a link first.' : 'Paste a site or feed address first.');
      return;
    }
    setBusy(mode);
    try {
      if (mode === 'add') {
        const it = await window.nv.reading.addLink(url);
        setPicked(it.id);
        toast('Saved to read later.');
      } else {
        const r = await window.nv.reading.follow(url);
        toast(`Following ${r.title}: ${r.added} new ${r.added === 1 ? 'post' : 'posts'}.`);
      }
      setAddr('');
      await load();
    } catch (err) {
      toast(plain(err, 'That didn’t work.'));
    } finally {
      setBusy('');
    }
  };

  const refresh = async () => {
    setBusy('refresh');
    try {
      const n = await window.nv.reading.refresh();
      toast(n ? `${n} new ${n === 1 ? 'post' : 'posts'}.` : 'Nothing new in your feeds.');
      await load();
    } catch (err) {
      toast(plain(err, 'The feeds couldn’t be read just now.'));
    } finally {
      setBusy('');
    }
  };

  const stats = store && (store.items.length || store.feeds.length) ? (
    <RoomStats
      label="Reading at a glance"
      items={[
        { n: unread, label: 'Unread', tone: unread ? 'due' : 'ok', run: () => setShow('unread') },
        { n: store.items.filter((i) => i.saved).length, label: 'Kept', tone: 'meet', run: () => setShow('kept') },
        { n: store.feeds.length, label: 'Feeds', tone: 'wait' },
      ]}
    />
  ) : undefined;

  const VIEWS: { id: Show; label: string; icon: IconName; n: number }[] = [
    { id: 'unread', label: 'Unread', icon: 'inbox', n: unread },
    { id: 'all', label: 'Everything', icon: 'list', n: store?.items.length ?? 0 },
    { id: 'kept', label: 'Kept as notes', icon: 'notes', n: store?.items.filter((i) => i.saved).length ?? 0 },
    { id: 'starred', label: 'Starred', icon: 'star', n: store?.items.filter((i) => i.starred).length ?? 0 },
  ];

  return (
    <div className="nv-page-scroll">
      <div className="wd-page wd-rl-page">
        <PageHead
          className="rm31-head wd-head"
          icon="newspaper"
          title="Reading list"
          stats={stats}
          lead="Links to read later, pages you clipped and new posts from the sites you follow."
          actions={
            // 3.2: nothing to check until a feed is followed.
            store?.feeds.length ? (
              <button type="button" className="btn" onClick={() => void refresh()} disabled={busy === 'refresh'}>
                <Icon name="refresh" size={14} /> {busy === 'refresh' ? 'Checking…' : 'Check feeds'}
              </button>
            ) : undefined
          }
        />
        <form
          className="card wd-rl-add"
          onSubmit={(e) => {
            e.preventDefault();
            void add('add');
          }}
        >
          <Icon name="link" size={16} />
          <input type="url" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="Paste a link to read later, or a site to follow" aria-label="A link or a site" disabled={!canEdit} />
          <button type="submit" className="btn primary" disabled={!!busy || !canEdit}>{busy === 'add' ? 'Saving…' : 'Read later'}</button>
          <button type="button" className="btn" disabled={!!busy || !canEdit} onClick={() => void add('follow')}>
            <Icon name="newspaper" size={14} /> {busy === 'follow' ? 'Looking…' : 'Follow its feed'}
          </button>
        </form>
        {store === null ? null : !store.items.length && !store.feeds.length ? (
          <div className="card">
            <PageEmpty icon="newspaper" title="Nothing to read yet" line="Paste a link above to read it later, or a site’s address to follow its new posts. Pages you clip from the browser show here too." />
          </div>
        ) : (
          <div className="wd-rl-body">
            <aside className="wd-rl-side card" aria-label="Reading list views">
              {VIEWS.map((v) => (
                <button key={v.id} type="button" className="wd-side-row" aria-pressed={show === v.id} onClick={() => setShow(v.id)}>
                  <Icon name={v.icon} size={14} />
                  <span className="wd-side-t">{v.label}</span>
                  <span className="wd-chip-n">{v.n}</span>
                </button>
              ))}
              <div className="glabel wd-side-label">Feeds you follow</div>
              {!store.feeds.length ? <p className="wd-side-empty">None yet. Paste a site above and choose Follow its feed.</p> : null}
              {store.feeds.map((f) => (
                <div key={f.url} className="wd-feed-row">
                  <button type="button" className="wd-side-row" aria-pressed={show === `feed:${f.url}`} onClick={() => setShow(`feed:${f.url}`)} title={f.problem || f.url}>
                    <span className={`wd-tile gtile xs ${hashTint(f.url)}`} aria-hidden="true">{(f.title || '?').slice(0, 1)}</span>
                    <span className="wd-side-t">{f.title || f.url}</span>
                    {f.problem ? <Icon name="warning" size={12} className="wd-feed-warn" /> : <span className="wd-chip-n">{unreadOf(f.url)}</span>}
                  </button>
                  <button
                    type="button"
                    className="wd-icon-btn wd-feed-x"
                    aria-label={`Stop following ${f.title}`}
                    title="Stop following"
                    onClick={async () => {
                      if (!(await confirm(`Stop following ${f.title}?`, { message: 'Its unread posts leave the list. Pages you kept stay.', ok: 'Stop following' }))) return;
                      await window.nv.reading.unfollow(f.url);
                      if (show === `feed:${f.url}`) setShow('unread');
                      void load();
                    }}
                  >
                    <Icon name="close" size={11} />
                  </button>
                </div>
              ))}
            </aside>
            <section className="wd-rl-list card" aria-label="To read">
              <header className="wd-rl-list-head">
                <span className="glabel">{items.length} {show === 'unread' ? 'unread' : items.length === 1 ? 'page' : 'pages'}</span>
                {items.some((i) => !i.read) ? (
                  <button type="button" className="ln-link" onClick={() => void window.nv.reading.markAllRead(show.startsWith('feed:') ? show.slice(5) : undefined).then(load)}>
                    Mark all read
                  </button>
                ) : null}
              </header>
              {!items.length ? (
                <PageEmpty icon="check" title={show === 'unread' ? 'All read' : 'Nothing here'} line={show === 'unread' ? 'New posts from your feeds arrive here every couple of hours.' : undefined} />
              ) : (
                <ul className="wd-rl-items">
                  {items.slice(0, 300).map((i) => (
                    <li key={i.id}>
                      <button type="button" className={`wd-rl-item${i.read ? ' is-read' : ''}`} aria-current={picked === i.id ? 'true' : undefined} onClick={() => setPicked(i.id)}>
                        <span className={`wd-tile gtile sm ${hashTint(i.site || i.url)}`} aria-hidden="true">{(i.site || '?').replace(/^www\./, '').slice(0, 1)}</span>
                        <span className="wd-rl-words">
                          <span className="wd-rl-t">{i.title}</span>
                          <span className="wd-rl-meta">
                            <Icon name={FROM_ICON[i.from]} size={11} />
                            <span>{i.site || FROM_WORDS[i.from]}</span>
                            <span>{readingAgo(i.published || i.added, Date.now())}</span>
                            {i.saved ? <span className="wd-rl-kept">Kept</span> : null}
                          </span>
                          {i.summary ? <span className="wd-rl-sum">{i.summary}</span> : null}
                        </span>
                        {!i.read ? <span className="wd-unread" aria-label="Unread" /> : null}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="wd-rl-read card" aria-label="Reader">
              {current ? (
                <ArticleReader key={current.id} item={current} onChanged={() => void load()} />
              ) : (
                <PageEmpty icon="newspaper" title="Pick something to read" line="It opens here as clean words. Mark words and choose Highlight to keep them in your Highlights." />
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
