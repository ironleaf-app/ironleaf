// Shared spaces at a glance (10.0 item 26, 2 Nov 2026): every folder a household bot looks after, with how much
// is open in each. One row opens its home (SharedSpacePage), which reads like a project page. Spaces are made in
// the former host app, where the bot lives; when none is shared yet the page says so and where to make one.

import { useCallback, useEffect, useState } from 'react';
import type { SharedSpaceListItem } from '../../../shared/shared-space';
import { PageHead } from '../components/PageHead';
import { RoomStats } from '../components/RoomStats';
import { EmptyState, LoadingRows } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { hashTint } from '../lib/projectLook';
import * as A from '../state/actions';
import { showError, useApp } from '../state/store';
import type * as W from '../state/workspace';
import { ViewHeader } from './ViewHeader';

function counts(s: SharedSpaceListItem): string {
  if (!s.open) return 'Nothing open';
  const bits = [s.open === 1 ? '1 open' : `${s.open} open`];
  if (s.overdue) bits.push(s.overdue === 1 ? '1 late' : `${s.overdue} late`);
  else if (s.dueToday) bits.push(s.dueToday === 1 ? '1 due today' : `${s.dueToday} due today`);
  return bits.join(', ');
}

export function SharedSpacesHome({ tab }: { tab: W.TabState }) {
  const revision = useApp((s) => s.revision);
  const [items, setItems] = useState<SharedSpaceListItem[] | null>(null);
  const load = useCallback(() => void window.nv.sharedSpaces.list().then(setItems, showError), []);
  useEffect(() => {
    const t = window.setTimeout(load, items ? 150 : 0);
    return () => window.clearTimeout(t);
  }, [revision, load]);

  return (
    <>
      <ViewHeader tab={tab} title="Shared spaces" />
      <div className="vscroll">
        {/* The frame sets the column (p25 one column; was: 980 here, its own left edge). */}
        <div className="vpage wide ss-home">
          <PageHead
            className="rm31-head rm-shared"
            icon="people"
            title="Shared spaces"
            count={items && items.length > 0 ? (items.length === 1 ? '1 space' : `${items.length} spaces`) : null}
            lead="Folders one of your bots looks after with the people you share them with. Open one to see what is open in it."
            stats={items && items.length > 0 ? (
              <RoomStats
                label="Shared spaces at a glance"
                items={[
                  { n: items.length, label: items.length === 1 ? 'Space' : 'Spaces', tone: 'meet' },
                  { n: items.reduce((n, s) => n + s.open, 0), label: 'Open', tone: 'wait' },
                  { n: items.reduce((n, s) => n + s.dueToday, 0), label: 'Due today', tone: 'due' },
                  { n: items.reduce((n, s) => n + s.overdue, 0), label: 'Overdue', tone: 'late' },
                ]}
              />
            ) : undefined}
          />
          {items === null ? (
            <LoadingRows rows={4} className="is-page" label="Reading your shared spaces" />
          ) : items.length === 0 ? (
            <EmptyState icon="people" title="No shared spaces yet" line="A shared space is a folder you share with your household or team, kept in order by one of your bots. When one looks after a space, it shows here." action={{ label: 'How sharing works', icon: 'people', run: () => A.openAbilities() }} />
          ) : (
            // The spaces side by side, as many across as the page holds (23 Nov 2026: one stretched row put a space's
            // name at one edge and its count 1,000 px away).
            <ul className="ss-spaces" role="list">
              {items.map((s) => (
                <li key={s.folder}>
                  <button type="button" className="ss-space" onClick={() => A.openSharedSpace(s.folder)} title={`Open ${s.name}`}>
                    <span className={`gtile xs ${hashTint(s.folder)}`} aria-hidden="true">
                      <Icon name="people" size={14} />
                    </span>
                    <span className="ss-space-words">
                      <span className="ss-space-name">{s.name}</span>
                      <span className="ss-space-bot">Looked after by {s.bot}</span>
                      <span className="ss-space-folder">{s.folder}</span>
                    </span>
                    <span className={`ss-space-counts${s.overdue ? ' is-late' : ''}`}>{counts(s)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}
