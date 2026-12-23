// SPDX-License-Identifier: AGPL-3.0-or-later
// Shared-note live presence bar (faces, hover to jump, who wrote last, sync mark)
// and What changed dialog.

import { useId, useMemo, useRef } from 'react';
import type { LiveChange } from '../../../shared/biz-live-wire';
import { memberTone, personInitials, relativeWhen } from '../../../shared/biz-team-helpers';
import { plural } from '../../../shared/words';
import { peerTone } from '../editor/biz-live';
import { liveDocs, useLiveActivity, useLiveStatus, useRoomCursors } from '../state/biz-live';
import { peopleInSpace, useTeams } from './teams/TeamEntry';

export function LiveNotePeople({ path }: { path: string }) {
  const peers = useRoomCursors(path);
  const status = useLiveStatus(path);
  const { changes } = useLiveActivity();
  const teamView = useTeams();

  const spacePeople = useMemo(() => peopleInSpace(path), [path, teamView]);
  const spaceInfo = useMemo(() => {
    const fold = path.replace(/\\/g, '/').toLowerCase();
    return teamView?.vaults.find((v) => v.folder && fold.startsWith(`${v.folder.replace(/\\/g, '/').toLowerCase()}/`)) ?? null;
  }, [path, teamView]);
  const inSharedSpace = spacePeople.length > 0 || status.hasRoom;

  const lastEdit = useMemo(() => {
    const fold = path.replace(/\\/g, '/').toLowerCase();
    for (const change of changes) {
      if (!change.deleted && change.path.replace(/\\/g, '/').toLowerCase() === fold) {
        return change;
      }
    }
    return null;
  }, [changes, path]);

  // Do not clutter ordinary personal notes that are neither in a shared space nor have live peers.
  if (!peers.length && !inSharedSpace) return null;

  const syncMark = status.accessRemoved
    ? { label: 'Access removed', tone: 'bad' as const }
    : status.readOnly
      ? { label: 'Read only', tone: 'muted' as const }
      : status.sending
        ? { label: 'Saving…', tone: 'warn' as const }
        : status.connected
          ? { label: 'Saved for everyone', tone: 'ok' as const }
          : inSharedSpace
            ? { label: 'Offline, will send', tone: 'warn' as const }
            : null;

  const cleanAuthor = lastEdit?.who && lastEdit.who !== 'Someone' ? lastEdit.who : '';
  const lastEditedWords = lastEdit
    ? cleanAuthor
      ? `Last edited by ${cleanAuthor}, ${relativeWhen(lastEdit.at)}`
      : `Changed ${relativeWhen(lastEdit.at)}`
    : '';

  return (
    <div className="biz-live-bar" aria-label="Shared note status">
      {peers.length > 0 ? (
        <ul className="biz-live-people" aria-label="People in this note">
          {peers.map(({ id, name, head }) => {
            const tone = peerTone(id, name, path);
            const canJump = head !== null;
            return (
              <li key={id}>
                <button
                  type="button"
                  className="biz-live-peer-btn"
                  title={canJump ? `Jump to ${name}` : `${name} is here`}
                  onMouseEnter={() => { if (canJump) liveDocs.jumpToPeer(path, id); }}
                  onFocus={() => { if (canJump) liveDocs.jumpToPeer(path, id); }}
                  onClick={() => { if (canJump) liveDocs.jumpToPeer(path, id); }}
                >
                  <span className="biz-live-avatar" data-tone={tone} aria-hidden="true">
                    {personInitials(name)}
                    <span className="biz-live-avatar-dot" />
                  </span>
                  <span>{name} is here</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="biz-live-space-tag">
          <span className="biz-live-space-name">
            {spaceInfo?.name ? `Shared in ${spaceInfo.name}` : 'Shared team note'}
          </span>
          {spacePeople.length > 0 && (
            <span className="biz-live-space-faces" aria-hidden="true">
              {spacePeople.slice(0, 4).map((member) => (
                <span
                  key={member.accountId}
                  className="biz-live-avatar is-xs"
                  data-tone={memberTone(member, spacePeople)}
                  title={member.name || member.email}
                >
                  {personInitials(member.name, member.email)}
                </span>
              ))}
            </span>
          )}
        </div>
      )}

      <div className="biz-live-meta">
        {lastEditedWords && <span className="biz-live-last">{lastEditedWords}</span>}
        {syncMark && (
          <span className={`biz-live-sync-mark is-${syncMark.tone}`} role="status">
            <span className="biz-live-sync-dot" aria-hidden="true" />
            <span>{syncMark.label}</span>
          </span>
        )}
      </div>
    </div>
  );
}

function ChangeItems({ changes, unread, openNote, title, className }: {
  changes: readonly LiveChange[];
  unread: ReadonlySet<string>;
  openNote(path: string): void;
  title(path: string): string;
  className?: string;
}) {
  return (
    <ol className={className}>
      {changes.map(({ vaultId, seq, path, who, at, deleted }) => {
        const displayWho = who && who !== 'Someone' ? who : '';
        return (
          <li key={`${vaultId ?? ''}:${seq}`}>
            {deleted ? (
              <span className="biz-live-deleted">
                {title(path)} <small>Deleted</small>
              </span>
            ) : (
              <button type="button" onClick={() => openNote(path)}>
                <span>{title(path)}</span>
                {unread.has(path) && <span className="biz-live-unread">Unread change</span>}
              </button>
            )}
            <span className="biz-live-who-cell">
              {displayWho && (
                <span className="biz-live-avatar is-xs" data-tone={memberTone(displayWho)} aria-hidden="true">
                  {personInitials(displayWho)}
                </span>
              )}
              <span>{displayWho || 'Team edit'}</span>
            </span>
            <span className="biz-live-when">
              {new Date(at).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' })}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function SpaceChanges({ openNote, title }: { openNote(path: string): void; title(path: string): string }) {
  const { changes, unread } = useLiveActivity();
  const dialog = useRef<HTMLDialogElement>(null);
  const label = useId();
  if (!changes.length) return null;
  const marked = new Set(unread);
  return (
    <>
      <button type="button" className="button" onClick={() => dialog.current?.showModal()}>
        What changed{unread.length > 0 && <span className="biz-live-unread">{plural(unread.length, 'unread', 'unread')}</span>}
      </button>
      <dialog className="biz-live-changes" closedby="any" ref={dialog} aria-labelledby={label}>
        <header>
          <h2 id={label}>What changed</h2>
          <form method="dialog"><button type="submit" className="button">Close</button></form>
        </header>
        <ChangeItems changes={changes} unread={marked} openNote={(path) => { dialog.current?.close(); openNote(path); }} title={title} />
      </dialog>
    </>
  );
}

export function TeamRecentChanges({ teamId, openNote, title }: { teamId: string; openNote(path: string): void; title(path: string): string }) {
  const { changes, unread } = useLiveActivity();
  const teamChanges = changes.filter((change) => change.teamId === teamId).slice(0, 12);
  if (!teamChanges.length) return <p>Notes edited in a space on this PC will appear here.</p>;
  return <ChangeItems changes={teamChanges} unread={new Set(unread)} openNote={openNote} title={title} className="biz-team-activity" />;
}

/** Compact active peer presence badges for `.canvas` whiteboards and `.view.json` boards in Team Spaces. */
export function LivePresenceBadges({ path }: { path: string }) {
  const peers = useRoomCursors(path);
  const status = useLiveStatus(path);
  const teamView = useTeams();
  const spacePeople = useMemo(() => peopleInSpace(path), [path, teamView]);
  const inSharedSpace = spacePeople.length > 0 || status.hasRoom;

  if (!peers.length && !inSharedSpace) return null;

  const statusLabel = status.accessRemoved
    ? 'Access removed'
    : status.readOnly
      ? 'Read only'
      : status.sending
        ? 'Syncing…'
        : status.connected
          ? peers.length
            ? `${peers.length === 1 ? '1 person live' : `${peers.length} people live`}`
            : 'Live sync on'
          : 'Offline, will sync';

  return (
    <span className="p3-live-badges" role="status" aria-label={statusLabel}>
      {peers.length > 0 && (
        <span className="p3-live-badges-faces">
          {peers.slice(0, 4).map(({ id, name }) => (
            <span
              key={id}
              className="biz-live-avatar is-xs"
              data-tone={peerTone(id, name, path)}
              title={`${name} is here`}
            >
              {personInitials(name)}
              <span className="biz-live-avatar-dot" />
            </span>
          ))}
        </span>
      )}
      <span className="biz-live-sync-dot" aria-hidden="true" />
      <span>{statusLabel}</span>
    </span>
  );
}
