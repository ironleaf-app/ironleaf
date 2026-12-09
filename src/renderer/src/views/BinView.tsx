// Recently deleted, in Ironleaf (8.0 U13, 28 Oct 2026). The same list the former host app's Recently deleted shows,
// drawn here: the vault's own Bin (notes, files and folders, whoever took them out: the person, the former host app, a
// chat bot, an agent), what the former host app deleted (agents, skills, automations, a Health entry) and the deleted
// conversations, newest first, with Restore and Delete now for each and Empty for all. Delete now and Empty ask first,
// in the page (never a browser dialog); nothing else removes anything before its 30 days are up.

import { useCallback, useEffect, useRef, useState } from 'react';
import { plural } from '../../../shared/words';
import { EmptyState } from '../components/EmptyState';
import { PageHead } from '../components/PageHead';
import { RoomStats } from '../components/RoomStats';
import { Icon, type IconName } from '../components/Icon';
import { openMenu } from '../components/Menu';
import { errorMessage } from '../lib/errors';
import { headerOverflowHidden, overflowMenuItems } from '../lib/headerOverflow';
import * as A from '../state/actions';
import type * as W from '../state/workspace';
import { showError, toast } from '../state/store';
import { Crumbs, ViewHeader } from './ViewHeader';

interface Gone {
  type: 'conversation' | 'bin' | 'vault';
  id: string;
  app?: 'spark' | 'vault';
  kind: string;
  kindWords?: string;
  title: string;
  detail?: string;
  cwd?: string;
  deletedAt: number;
  daysLeft: number;
}
type Confirmation = { kind: 'item'; key: string } | { kind: 'all'; entries: Gone[] };
type Restoration = { words: string; path?: string; folder: boolean };

const binKey = (item: Gone) => `${item.type}:${item.id}`;
const binAction = (item: Gone, action: 'restore' | 'purge') =>
  window.nv.bin.call(item.type === 'conversation' ? { action, sessionId: item.id } : { action, id: item.id, type: item.type });

async function purgeItem(item: Gone): Promise<boolean> {
  const result = await binAction(item, 'purge');
  return result !== false && (result as { forgotten?: boolean } | null)?.forgotten !== false;
}

type Group = 'all' | 'vault' | 'conversations' | 'automations' | 'agents';
const GROUPS: readonly (readonly [Group, string])[] = [
  ['all', 'All'],
  ['vault', 'Ironleaf'],
  ['conversations', 'Conversations'],
  ['automations', 'Automations'],
  ['agents', 'Agents and skills'],
];
const groupOf = (g: Gone): Group =>
  g.type === 'conversation' ? 'conversations' : g.type === 'vault' || g.app === 'vault' || ['note', 'file', 'folder', 'health', 'record'].includes(g.kind) ? 'vault' : ['automation', 'routine'].includes(g.kind) ? 'automations' : 'agents';
const BIN_EMPTY: Record<Group, string> = { all: 'Nothing here.', vault: 'No notes here.', conversations: 'No conversations here.', automations: 'No automations here.', agents: 'No agents or skills here.' };
// What each kept item is, as the app's own icon on one quiet tile (phase 2, 23 Nov 2026: was a tinted glyph per kind).
const TILES: Record<string, IconName> = { note: 'file', file: 'file', folder: 'folder', conversation: 'chat', automation: 'bolt', routine: 'bolt', agent: 'agent', skill: 'spark', health: 'heart', record: 'table' };
const tileOf = (kind: string): IconName => TILES[kind] ?? 'file';
const when = (at: number) => {
  const m = Math.round((Date.now() - at) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  const d = Math.round(m / 1440);
  return d === 1 ? 'yesterday' : d <= 30 ? `${d} days ago` : new Date(at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
};

export function BinView({ tab }: { tab: W.TabState }) {
  const [items, setItems] = useState<Gone[] | null>(null);
  const [error, setError] = useState('');
  const [group, setGroup] = useState<Group>('all');
  const [busy, setBusy] = useState('');
  const [asking, setAsking] = useState<Confirmation | null>(null);
  const [restoration, setRestoration] = useState<Restoration | null>(null);
  const reading = useRef(0);

  const load = useCallback(async () => {
    const request = ++reading.current;
    try {
      const v = (await window.nv.bin.call({ action: 'list' })) as { items?: Omit<Gone, 'type'>[]; others?: Gone[] };
      if (request !== reading.current) return;
      const conversations = (v.items ?? []).map((c) => ({ ...c, type: 'conversation' as const, kind: 'conversation', kindWords: 'Conversation' }));
      setItems([...conversations, ...(v.others ?? [])].sort((a, b) => b.deletedAt - a.deletedAt));
      setError('');
    } catch (e) {
      if (request !== reading.current) return;
      setError(errorMessage(e));
      setItems([]);
    }
  }, []);
  useEffect(() => {
    void load();
    const unsubscribe = window.nv.on.filesChanged(() => void load());
    return () => {
      reading.current++;
      unsubscribe();
    };
  }, [load]);

  const act = async (g: Gone, action: 'restore' | 'purge') => {
    if (busy) return;
    setBusy(binKey(g));
    const title = g.title || g.kindWords || 'Untitled';
    try {
      if (action === 'restore') {
        const result = await binAction(g, 'restore') as { restored?: string; renamed?: boolean; filesLeftBehind?: string; attachmentsLeftBehind?: string } | null;
        const path = result?.restored;
        const words = result?.renamed && path
          ? `Restored as “${A.titleOf(path)}” beside the item already there.`
          : `“${title}” is back.`;
        const details = result?.attachmentsLeftBehind || result?.filesLeftBehind
          ? ' Some files could not be restored and are still in the Bin’s storage.'
          : '';
        setItems((items) => items?.filter((item) => binKey(item) !== binKey(g)) ?? null);
        setRestoration({ words: words + details, path, folder: g.kind === 'folder' });
      } else if (await purgeItem(g)) {
        toast(`“${title}” is gone for good.`);
      } else {
        toast('That item is no longer in the Bin.');
      }
    } catch (e) {
      showError(e);
    } finally {
      await load();
      setAsking(null);
      setBusy('');
    }
  };

  const empty = async (entries: Gone[]) => {
    if (busy) return;
    setBusy('empty');
    let removed = 0;
    for (const item of entries) {
      if (await purgeItem(item).catch(() => false)) removed++;
    }
    await load();
    setAsking(null);
    setBusy('');
    const incomplete = entries.length - removed;
    toast(`${plural(removed, 'item')} removed for good.${incomplete ? ` ${plural(incomplete, 'item')} could not be removed.` : ''}`);
  };

  const all = items ?? [];
  const present = GROUPS.filter(([id]) => id === 'all' || all.some((g) => groupOf(g) === id));
  const activeGroup = present.some(([id]) => id === group) ? group : 'all';
  const shown = all.filter((g) => activeGroup === 'all' || groupOf(g) === activeGroup);
  return (
    <>
      <ViewHeader
        tab={tab}
        crumb={<Crumbs trail={[{ key: 'settings', label: 'Settings', onClick: () => A.openSettings('backups') }]} here={<b>Bin</b>} />}
      >
        {/* The header contract (Round 2, 4 Nov 2026, the reviewer: nothing may ever overlap the centred
            search): Empty all yields into the ⋯ beside it when measured within 12px of the bar. */}
        {all.length > 0 && (
          <button type="button" className="btn" data-overflow="empty-all" data-overflow-order={1} disabled={!!busy} onClick={() => setAsking({ kind: 'all', entries: all })}>
            Remove all
          </button>
        )}
        <button type="button" className="navbtn topbar-tight-only" data-overflow-fallback="" aria-label="More for the Bin" title="More" onClick={(e) => openMenu(e.currentTarget, overflowMenuItems(headerOverflowHidden(tab.id), {
          'empty-all': () => ({ label: 'Remove all', icon: 'trash', disabled: !!busy, run: () => setAsking({ kind: 'all', entries: all }) }),
        }))}>
          <Icon name="more" size={16} />
        </button>
      </ViewHeader>
      <div className="nv-page-scroll bin-page">
        <div className="nv-page">
          <PageHead
            className="rm31-head rm-bin"
            icon="trash"
            title="Bin"
            lead="One bin for your notes. What you or another app delete stays here for 30 days, with Restore. After that it’s gone for good."
            stats={items !== null && all.length > 0 ? (
              <RoomStats
                label="The Bin at a glance"
                items={[
                  // Everything again only while a kind is chosen (final2, 10 Dec 2026): with all showing, the tile pressed did
                  // nothing (t152), so it stands as a plain count.
                  { n: all.length, label: all.length === 1 ? 'Item' : 'Items', tone: 'note', run: activeGroup !== 'all' ? () => setGroup('all') : undefined },
                  { n: all.filter((g) => g.daysLeft <= 7).length, label: 'Gone within a week', tone: 'late' },
                  { n: Math.min(...all.map((g) => g.daysLeft)), label: 'Days until the next goes', tone: 'due' },
                ]}
              />
            ) : undefined}
          />
        {restoration && (
          <section className="bin-receipt">
            <p role="status"><Icon name="check" size={14} /> {restoration.words}</p>
            {restoration.path && (
              <button type="button" className="button" onClick={() => {
                const path = restoration.path;
                if (!path) return;
                if (restoration.folder) A.revealInExplorer(path);
                else A.openPath(path, { reuse: true });
              }}>{restoration.folder ? 'Show restored folder' : 'Open restored item'}</button>
            )}
          </section>
        )}
        {asking?.kind === 'all' && (
          <div className="bin-ask" role="alertdialog" aria-label="Remove these items from the Bin?">
            <span>Remove {asking.entries.length === 1 ? `the ${plural(asking.entries.length, 'item')}` : `all ${plural(asking.entries.length, 'item')}`} for good? This can’t be undone.</span>
            <button type="button" className="button" autoFocus disabled={!!busy} onClick={() => setAsking(null)}>
              Cancel
            </button>
            <button type="button" className="button danger" disabled={!!busy} onClick={() => void empty(asking.entries)}>
              {busy === 'empty' ? 'Removing…' : 'Remove all'}
            </button>
          </div>
        )}
        {present.length > 2 && (
          <div className="chips bin-chips" role="group" aria-label="What to show">
            {present.map(([id, w]) => (
              <button key={id} type="button" className={`chip${activeGroup === id ? ' on' : ''}`} aria-pressed={activeGroup === id} onClick={() => setGroup(id)}>
                {w} <span className="n">{id === 'all' ? all.length : all.filter((g) => groupOf(g) === id).length}</span>
              </button>
            ))}
          </div>
        )}
        {error && <p className="bin-error" role="alert">{error}</p>}
        {items === null ? (
          <div className="nv-skeleton" role="status" aria-label="Reading the Bin" />
        ) : !all.length ? (
          <EmptyState icon="trash" title="The Bin is empty" line="What you delete stays here for 30 days, so it can come back. Older copies of every note are kept in Backups." action={{ label: 'Open Backups', icon: 'history', run: () => A.openSettings('backups') }} />
        ) : (
          <>
            <div className="glabel bin-count">{plural(all.length, 'item')} · Newest first</div>
            <ul className="bin-list-87" aria-label="Bin">
              {shown.map((g) => {
                const key = binKey(g);
                const title = g.title || g.kindWords || 'Untitled';
                const glyph = tileOf(g.kind);
                return (
                  <li key={key} className="drow2" data-kind={g.kind}>
                    <span className="gtile xs slate" aria-hidden="true"><Icon name={glyph} size={13} /></span>
                    <div>
                      <div className="t clip">{title}</div>
                      <div className="p clip">
                        {[g.kindWords ?? (g.kind === 'conversation' ? 'Conversation' : g.kind), g.detail && g.detail !== g.kindWords ? g.detail : '', `deleted ${when(g.deletedAt)}`, g.daysLeft <= 1 ? 'gone tomorrow' : `gone in ${g.daysLeft} days`].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    {asking?.kind === 'item' && asking.key === key ? (
                      <span className="bin-ask is-row" role="alertdialog" aria-label="Delete for good?">
                        <span>Delete “{title}” for good?</span>
                        <button type="button" className="button" autoFocus disabled={!!busy} onClick={() => setAsking(null)}>
                          Cancel
                        </button>
                        <button type="button" className="button danger" disabled={!!busy} onClick={() => void act(g, 'purge')}>
                          {busy === key ? 'Deleting…' : 'Delete for good'}
                        </button>
                      </span>
                    ) : (
                      <span className="ctl">
                        <button type="button" className="delnow" disabled={!!busy} onClick={() => setAsking({ kind: 'item', key })}>
                          Delete now
                        </button>
                        <button type="button" className="btn" disabled={!!busy} onClick={() => void act(g, 'restore')}>
                          {busy === key ? 'Restoring…' : 'Restore'}
                        </button>
                      </span>
                    )}
                  </li>
                );
              })}
              {!shown.length && <li className="bin-none">{BIN_EMPTY[activeGroup]}</li>}
            </ul>
            <p className="bin-foot">Delete now and Remove all ask first, here on the page, never in a pop-up.</p>
          </>
        )}
        </div>
      </div>
    </>
  );
}
