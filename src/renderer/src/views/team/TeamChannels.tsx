// SPDX-License-Identifier: AGPL-3.0-or-later
// Team Channels & threaded chat view (wired into TeamPage's Channels tab).
// Features hover-only floating message action toolbar, 6-emoji reaction picker & counters,
// pin toggle + Pinned filter, inline edit/delete, 1:1 Direct Messages section, live @Person / [[Note]]
// composer autocomplete, channel search, live presence dots, and selectable Make-task / Log-decision targets.

import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent } from 'react';
import type { TeamsMemberView } from '../../../../main/teams/view';
import { memberTone, personInitials } from '../../../../shared/biz-team-helpers';
import {
  groupChannelThreads,
  parseChannelTokens,
  slugifyChannelName,
  type ChannelMessage,
  type TeamChannel,
  type TeamPresenceMember,
} from '../../../../shared/team-channels';
import {
  formatFileSize,
  getMessageAttachments,
  isImageMime,
  MAX_CHANNEL_ATTACHMENT_BYTES,
  mergeHuddleEvent,
  type ActiveHuddle,
  type ChannelAttachmentDownloadResult,
  type ChannelAttachmentMeta,
  type HuddleLiveEvent,
} from '../../../../shared/team-huddles';
import { fileIcon, Icon } from '../../components/Icon';
import { pastedPictureName } from '../../lib/attach';
import { isEnterKey } from '../../lib/enterKey';
import { openEntity } from '../../state/entityNav';
import { refreshNotifications } from '../../state/notifications';
import { showError, toast, useApp } from '../../state/store';
import '../../styles/phase3-hub.css';
import '../../styles/phase6-huddles.css';
import { ChannelHuddleBar, getHuddlesBridge } from './ChannelHuddleBar';

export const CHANNEL_QUICK_REACTIONS = ['👍', '✅', '🔥', '👀', '🎉', '❤️'] as const;

export interface ComposerTrigger {
  kind: 'mention' | 'note';
  query: string;
  start: number;
  end: number;
}

/** True when a channel represents a 1:1 Direct Message conversation. */
export function isDmChannel(ch: Pick<TeamChannel, 'slug' | 'name' | 'topic'> & { kind?: string }): boolean {
  if (ch.kind === 'dm') return true;
  if (/^dm-/i.test(ch.slug || '') || /^dm-/i.test(ch.name || '')) return true;
  return /^direct message with /i.test(ch.topic || '');
}

/** Human-readable contact display name for a 1:1 Direct Message channel. */
export function dmDisplayName(ch: Pick<TeamChannel, 'slug' | 'name' | 'topic'>): string {
  const fromTopic = /^direct message with (.+)$/i.exec((ch.topic || '').trim())?.[1]?.trim();
  if (fromTopic) return fromTopic;
  const cleaned = (ch.name || ch.slug || '').replace(/^dm[-_:\s]+/i, '').replace(/-/g, ' ').trim();
  if (!cleaned) return 'Direct message';
  return cleaned.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/** Detects an active `@Person` or `[[Note` autocomplete trigger right before `caret`. */
export function detectComposerAutocomplete(text: string, caret: number): ComposerTrigger | null {
  const pos = Math.max(0, Math.min(text.length, caret));
  const before = text.slice(0, pos);
  const noteMatch = /\[\[([^\]\r\n]{0,60})$/.exec(before);
  if (noteMatch) {
    return {
      kind: 'note',
      query: noteMatch[1] ?? '',
      start: pos - noteMatch[0].length,
      end: pos,
    };
  }
  const mentionMatch = /(?:^|[\s(])@([A-Za-z0-9._' -]{0,36})$/.exec(before);
  if (mentionMatch) {
    const query = mentionMatch[1] ?? '';
    const atIndex = before.lastIndexOf('@');
    if (atIndex >= 0 && !query.includes('  ')) {
      return {
        kind: 'mention',
        query,
        start: atIndex,
        end: pos,
      };
    }
  }
  return null;
}

/** Replaces the active `@` or `[[` trigger with a selected teammate mention or note wikilink. */
export function applyComposerAutocomplete(
  text: string,
  trigger: Pick<ComposerTrigger, 'kind' | 'start' | 'end'>,
  value: string,
): { text: string; caret: number } {
  const insertion =
    trigger.kind === 'note'
      ? `[[${value}]] `
      : /\s/.test(value)
        ? `@"${value}" `
        : `@${value} `;
  const next = `${text.slice(0, trigger.start)}${insertion}${text.slice(trigger.end)}`;
  return { text: next, caret: trigger.start + insertion.length };
}

/** Filters root messages by pinned state and case-insensitive search query across body & author. */
export function filterChannelMessages(
  roots: readonly ChannelMessage[],
  opts: { pinnedOnly: boolean; query: string },
): ChannelMessage[] {
  const q = opts.query.trim().toLowerCase();
  return roots.filter((m) => {
    if (opts.pinnedOnly && !m.pinned) return false;
    if (!q) return true;
    return m.body.toLowerCase().includes(q) || m.authorName.toLowerCase().includes(q);
  });
}

function formatMessageTime(at: number): string {
  if (!at) return '';
  const d = new Date(at);
  return `${d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}, ${d
    .toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })
    .replace(/\s?([ap])\.?m\.?$/i, ' $1m')
    .toLowerCase()}`;
}

function MessageBody({ body }: { body: string }) {
  const lines = body.split(/\r?\n/);
  return (
    <div className="tc-msg-body">
      {lines.map((line, lineIdx) => {
        const tokens = parseChannelTokens(line);
        if (!tokens.length) return <div key={lineIdx} className="tc-msg-line is-blank" />;
        return (
          <div key={lineIdx} className="tc-msg-line">
            {tokens.map((token, idx) => {
              if (token.kind === 'text') return <span key={idx}>{token.text}</span>;
              if (token.kind === 'note') {
                return (
                  <button
                    key={idx}
                    type="button"
                    className="tc-chip is-note"
                    title={`Open ${token.label}`}
                    onClick={(event) => openEntity(token.ref, { event })}
                  >
                    <Icon name="notes" size={12} />
                    <span>{token.label}</span>
                  </button>
                );
              }
              if (token.kind === 'tag') {
                return (
                  <button
                    key={idx}
                    type="button"
                    className="tc-chip is-tag"
                    title={`Filter by #${token.tag}`}
                    onClick={(event) => openEntity(token.ref, { event })}
                  >
                    <span>#{token.tag}</span>
                  </button>
                );
              }
              return (
                <button
                  key={idx}
                  type="button"
                  className="tc-chip is-mention"
                  title={`Open ${token.name}`}
                  onClick={(event) => openEntity(token.ref, { event })}
                >
                  <span>@{token.name}</span>
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function presenceState(member?: TeamPresenceMember | null): 'meeting' | 'away' | 'online' | 'offline' {
  if (!member) return 'offline';
  if (member.inMeeting) return 'meeting';
  if (member.status === 'away') return 'away';
  return 'online';
}

function presenceLabel(member?: TeamPresenceMember | null): string {
  const st = presenceState(member);
  if (st === 'meeting') return 'In a meeting';
  if (st === 'away') return 'Away';
  if (st === 'online') return 'Online';
  return 'Offline';
}

interface AutocompleteOption {
  id: string;
  label: string;
  insertValue: string;
  detail?: string;
  presence?: 'meeting' | 'away' | 'online' | 'offline';
}

interface QueuedAttachment {
  id: string;
  file: File;
  name: string;
  mime: string;
  sizeBytes: number;
  isImage: boolean;
  previewUrl?: string;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? '').replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read that file.'));
    reader.readAsDataURL(file);
  });
}

function MessageAttachments({
  teamId,
  channelId,
  attachments,
  decryptedCache,
  onDecrypted,
  onOpenLightbox,
  onSaveAttachment,
}: {
  teamId?: string;
  channelId: string;
  attachments: readonly ChannelAttachmentMeta[];
  decryptedCache: Record<string, ChannelAttachmentDownloadResult>;
  onDecrypted: (res: ChannelAttachmentDownloadResult) => void;
  onOpenLightbox: (att: ChannelAttachmentMeta, dataUrl: string) => void;
  onSaveAttachment: (att: ChannelAttachmentMeta, openAfterSave: boolean) => void;
}) {
  const bridge = useMemo(() => getHuddlesBridge(), []);
  const requestedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!bridge.downloadAttachment) return;
    let alive = true;
    for (const att of attachments) {
      if (!att.isImage) continue;
      if (decryptedCache[att.id]?.dataUrl || requestedRef.current.has(att.id)) continue;
      requestedRef.current.add(att.id);
      void bridge
        .downloadAttachment({
          teamId,
          channelId,
          attachmentId: att.id,
          name: att.name,
          mime: att.mime,
          keyEpoch: att.keyEpoch,
        })
        .then((res) => {
          if (alive && res) onDecrypted(res);
        })
        .catch(() => {
          requestedRef.current.delete(att.id);
        });
    }
    return () => {
      alive = false;
    };
  }, [attachments, bridge, channelId, decryptedCache, onDecrypted, teamId]);

  if (attachments.length === 0) return null;

  return (
    <div className="tc-att-grid" aria-label="Encrypted message attachments">
      {attachments.map((att) => {
        const decrypted = decryptedCache[att.id];
        if (att.isImage) {
          return (
            <div key={att.id} className="tc-att-image-card">
              {decrypted?.dataUrl ? (
                <button
                  type="button"
                  className="tc-att-image-btn"
                  title={`Zoom ${att.name}`}
                  aria-label={`View full size image ${att.name}`}
                  onClick={() => onOpenLightbox(att, decrypted.dataUrl!)}
                >
                  <img className="tc-att-image-thumb" src={decrypted.dataUrl} alt={att.name} />
                </button>
              ) : (
                <div className="tc-att-image-placeholder">
                  <Icon name="lock" size={13} />
                  <span>Decrypting image...</span>
                </div>
              )}
              <div className="tc-att-image-foot">
                <span className="tc-att-file-meta">
                  <span className="tc-queue-name">{att.name}</span>
                  <span>·</span>
                  <span>{formatFileSize(att.sizeBytes)}</span>
                </span>
                <button
                  type="button"
                  className="button small quiet"
                  title={`Save ${att.name}`}
                  onClick={() => onSaveAttachment(att, false)}
                >
                  Save
                </button>
              </div>
            </div>
          );
        }

        return (
          <div key={att.id} className="tc-att-file-card">
            <span className="tc-att-file-icon" aria-hidden="true">
              <Icon name={fileIcon(att.name)} size={16} />
            </span>
            <div className="tc-att-file-info">
              <span className="tc-att-file-name" title={att.name}>
                {att.name}
              </span>
              <span className="tc-att-file-meta">
                <span>{formatFileSize(att.sizeBytes)}</span>
                <span>·</span>
                <Icon name="lock" size={10} />
                <span>Encrypted</span>
              </span>
            </div>
            <div className="tc-att-file-actions">
              <button
                type="button"
                className="button small quiet"
                onClick={() => onSaveAttachment(att, false)}
              >
                Save
              </button>
              <button
                type="button"
                className="button small"
                onClick={() => onSaveAttachment(att, true)}
              >
                Open
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function TeamChannels({
  teamId,
  members = [],
  initialChannelId,
  onUnreadChange,
}: {
  teamId?: string;
  members?: readonly TeamsMemberView[];
  initialChannelId?: string | null;
  onUnreadChange?: (totalUnread: number) => void;
}) {
  const notes = useApp((s) => s.notes);
  const canEdit = useApp((s) => s.canEdit);
  const api = window.nv.teamChannels;
  const huddleBridge = useMemo(() => getHuddlesBridge(), []);

  const [channels, setChannels] = useState<TeamChannel[]>([]);
  const [selectedId, setSelectedId] = useState<string>(initialChannelId || 'general');
  const [messages, setMessages] = useState<ChannelMessage[]>([]);
  const [presence, setPresence] = useState<TeamPresenceMember[]>([]);
  const [huddles, setHuddles] = useState<ActiveHuddle[]>([]);
  const [joinedHuddleChannelId, setJoinedHuddleChannelId] = useState<string | null>(null);
  const [huddleJoinTrigger, setHuddleJoinTrigger] = useState<{ channelId: string; nonce: number } | null>(null);
  const [queuedFiles, setQueuedFiles] = useState<QueuedAttachment[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [decryptedCache, setDecryptedCache] = useState<Record<string, ChannelAttachmentDownloadResult>>({});
  const [lightbox, setLightbox] = useState<{ att: ChannelAttachmentMeta; dataUrl: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState('');

  // Header filters (Search + Pinned filter)
  const [searchQuery, setSearchQuery] = useState('');
  const [pinnedOnly, setPinnedOnly] = useState(false);

  // Floating reaction picker open on a single message
  const [reactMenuForId, setReactMenuForId] = useState<string | null>(null);

  // Inline message edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  // New channel composer & New 1:1 DM picker
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newTopic, setNewTopic] = useState('');
  const [creatingDm, setCreatingDm] = useState(false);
  const [customDmName, setCustomDmName] = useState('');

  // Active thread drawer
  const [threadRootId, setThreadRootId] = useState<string | null>(null);
  const [threadDraft, setThreadDraft] = useState('');

  // Target pickers for Make task & Log decision
  const [taskFor, setTaskFor] = useState<ChannelMessage | null>(null);
  const [taskTarget, setTaskTarget] = useState('Inbox/Tasks.md');
  const [decisionFor, setDecisionFor] = useState<ChannelMessage | null>(null);
  const [decisionTarget, setDecisionTarget] = useState('Inbox/Decisions.md');

  // Live @Person / [[Note]] autocomplete inside composer
  const [acTrigger, setAcTrigger] = useState<ComposerTrigger | null>(null);
  const [acIndex, setAcIndex] = useState(0);

  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const queuedRef = useRef<QueuedAttachment[]>([]);
  const streamEndRef = useRef<HTMLDivElement | null>(null);
  const meMember = useMemo(() => members.find((m) => m.me) ?? null, [members]);
  const meAccountId = meMember?.accountId ?? null;
  const meDisplayName = meMember?.name || meMember?.email || 'You';

  const presenceLookup = useMemo(() => {
    const byId = new Map<string, TeamPresenceMember>();
    const byName = new Map<string, TeamPresenceMember>();
    for (const p of presence) {
      byId.set(p.accountId, p);
      if (p.name) byName.set(p.name.trim().toLowerCase(), p);
    }
    return { byId, byName };
  }, [presence]);

  const presenceForPerson = useCallback(
    (accountId?: string | null, name?: string | null): TeamPresenceMember | null => {
      if (accountId && presenceLookup.byId.has(accountId)) return presenceLookup.byId.get(accountId)!;
      if (name && presenceLookup.byName.has(name.trim().toLowerCase())) {
        return presenceLookup.byName.get(name.trim().toLowerCase())!;
      }
      return null;
    },
    [presenceLookup],
  );

  const projectNotes = useMemo(
    () =>
      notes
        .filter((n) => String(n.props?.type ?? '').toLowerCase() === 'project' || String(n.props?.type ?? '').toLowerCase() === 'meeting')
        .slice(0, 24),
    [notes],
  );

  const taskTargetNotes = useMemo(() => {
    const seen = new Set<string>(['Inbox/Tasks.md']);
    const list: { path: string; title: string }[] = [{ path: 'Inbox/Tasks.md', title: 'Inbox/Tasks.md' }];
    for (const n of projectNotes) {
      if (!seen.has(n.path)) {
        seen.add(n.path);
        list.push({ path: n.path, title: n.label || n.title });
      }
    }
    for (const n of notes.slice(0, 25)) {
      if (!seen.has(n.path)) {
        seen.add(n.path);
        list.push({ path: n.path, title: n.label || n.title });
      }
    }
    return list;
  }, [notes, projectNotes]);

  // Teammates available for 1:1 DMs and @mentions
  const dmCandidates = useMemo(() => {
    const seen = new Set<string>();
    const out: { id: string; name: string; detail: string; presence: TeamPresenceMember | null }[] = [];
    for (const m of members) {
      if (m.me) continue;
      const name = (m.name || m.email || '').trim();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      out.push({
        id: m.accountId,
        name,
        detail: m.role || m.email || 'Member',
        presence: presenceForPerson(m.accountId, name),
      });
    }
    for (const p of presence) {
      if (p.accountId === meAccountId) continue;
      const name = (p.name || '').trim();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      out.push({ id: p.accountId, name, detail: p.role || 'Teammate', presence: p });
    }
    return out;
  }, [members, presence, meAccountId, presenceForPerson]);

  const acOptions = useMemo<AutocompleteOption[]>(() => {
    if (!acTrigger) return [];
    const q = acTrigger.query.trim().toLowerCase();
    if (acTrigger.kind === 'mention') {
      const seen = new Set<string>();
      const people: AutocompleteOption[] = [];
      for (const m of members) {
        const name = (m.name || m.email || '').trim();
        if (!name || seen.has(name.toLowerCase())) continue;
        if (q && !name.toLowerCase().includes(q)) continue;
        seen.add(name.toLowerCase());
        people.push({
          id: `m:${m.accountId}`,
          label: name,
          insertValue: name,
          detail: presenceLabel(presenceForPerson(m.accountId, name)),
          presence: presenceState(presenceForPerson(m.accountId, name)),
        });
      }
      for (const p of presence) {
        const name = (p.name || '').trim();
        if (!name || seen.has(name.toLowerCase())) continue;
        if (q && !name.toLowerCase().includes(q)) continue;
        seen.add(name.toLowerCase());
        people.push({
          id: `p:${p.accountId}`,
          label: name,
          insertValue: name,
          detail: presenceLabel(p),
          presence: presenceState(p),
        });
      }
      for (const n of notes) {
        if (String(n.props?.type ?? '').toLowerCase() !== 'person') continue;
        const name = (n.label || n.title || '').trim();
        if (!name || seen.has(name.toLowerCase())) continue;
        if (q && !name.toLowerCase().includes(q)) continue;
        seen.add(name.toLowerCase());
        people.push({ id: `n:${n.path}`, label: name, insertValue: name, detail: 'Contact note', presence: 'offline' });
      }
      return people.slice(0, 8);
    }

    return notes
      .filter((n) => {
        const title = (n.label || n.title || '').toLowerCase();
        return !q || title.includes(q) || n.path.toLowerCase().includes(q);
      })
      .slice(0, 8)
      .map((n) => ({
        id: n.path,
        label: n.label || n.title,
        insertValue: n.path.replace(/\.md$/i, ''),
        detail: n.path.includes('/') ? n.path.slice(0, n.path.lastIndexOf('/')) : 'Root',
      }));
  }, [acTrigger, members, presence, notes, presenceForPerson]);

  useEffect(() => {
    setAcIndex(0);
  }, [acTrigger?.kind, acTrigger?.query]);

  const loadChannels = useCallback(async () => {
    try {
      const list = await api.list(teamId);
      setChannels(list);
      const total = list.reduce((sum, ch) => sum + (ch.unread || 0), 0);
      onUnreadChange?.(total);
      setSelectedId((prev) => {
        if (initialChannelId && list.some((c) => c.id === initialChannelId || c.slug === initialChannelId)) {
          return list.find((c) => c.id === initialChannelId || c.slug === initialChannelId)!.id;
        }
        if (prev && list.some((c) => c.id === prev)) return prev;
        return list[0]?.id ?? 'general';
      });
    } catch (err) {
      showError(err);
    }
  }, [api, teamId, initialChannelId, onUnreadChange]);

  const loadMessages = useCallback(
    async (channelId: string) => {
      if (!channelId) return;
      setLoading(true);
      try {
        const list = await api.messages(channelId, { teamId });
        setMessages(list);
        const maxNumericId = list.reduce((max, m) => {
          const n = /^\d+$/.test(m.id) ? Number(m.id) : 0;
          return n > max ? n : max;
        }, 0);
        await api.markRead(channelId, teamId, maxNumericId > 0 ? maxNumericId : undefined);
        setChannels((prev) => {
          const next = prev.map((c) => (c.id === channelId ? { ...c, unread: 0 } : c));
          onUnreadChange?.(next.reduce((sum, ch) => sum + (ch.unread || 0), 0));
          return next;
        });
        refreshNotifications();
      } catch (err) {
        showError(err);
      } finally {
        setLoading(false);
      }
    },
    [api, teamId, onUnreadChange],
  );

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    if (initialChannelId) setSelectedId(initialChannelId);
  }, [initialChannelId]);

  useEffect(() => {
    if (!selectedId) return;
    setThreadRootId(null);
    setEditingId(null);
    setReactMenuForId(null);
    setPinnedOnly(false);
    setSearchQuery('');
    setTaskFor(null);
    setDecisionFor(null);
    void loadMessages(selectedId);
  }, [selectedId, loadMessages]);

  // Load cloud thread replies when a thread drawer opens.
  useEffect(() => {
    if (!threadRootId || !selectedId) return;
    let alive = true;
    void api
      .messages(selectedId, { teamId, parentId: threadRootId })
      .then((threadRows) => {
        if (!alive || !threadRows.length) return;
        setMessages((prev) => {
          const byId = new Map(prev.map((m) => [m.id, m]));
          for (const row of threadRows) byId.set(row.id, row);
          return [...byId.values()].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
        });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api, selectedId, teamId, threadRootId]);

  // Subscribe to real-time WebSocket channel events (messages, edits, deletes, reactions, pins).
  useEffect(() => {
    if (!api?.onEvent) return;
    return api.onEvent((ev) => {
      if (teamId && ev.teamId !== teamId && ev.teamId !== 'local') return;
      if (ev.channelId === selectedId) {
        if (ev.kind === 'message') {
          if (ev.action === 'deleted') {
            setMessages((prev) => prev.filter((m) => m.id !== ev.messageId));
          } else {
            const incoming = ev.entry;
            setMessages((prev) => {
              const exists = prev.some((m) => m.id === incoming.id);
              const next = exists
                ? prev.map((m) => (m.id === incoming.id ? { ...m, ...incoming } : m))
                : [...prev, incoming];
              return next.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
            });
            if (ev.action === 'created') {
              const numId = /^\d+$/.test(incoming.id) ? Number(incoming.id) : undefined;
              void api.markRead(ev.channelId, teamId, numId).catch(() => undefined);
            }
          }
        } else if (ev.kind === 'reaction') {
          setMessages((prev) =>
            prev.map((m) => (m.id === ev.messageId ? { ...m, reactions: ev.reactions } : m)),
          );
        } else if (ev.kind === 'pin') {
          setMessages((prev) =>
            prev.map((m) => (m.id === ev.messageId ? { ...m, pinned: ev.pinned } : m)),
          );
        }
        return;
      }
      // Event for another channel: update unread badge live without refreshing.
      if (ev.kind === 'message' && ev.action === 'created' && ev.entry.authorId !== meAccountId) {
        const incoming = ev.entry;
        setChannels((prev) => {
          const next = prev.map((ch) =>
            ch.id === ev.channelId ? { ...ch, unread: (ch.unread || 0) + 1, lastMessageAt: incoming.createdAt } : ch,
          );
          onUnreadChange?.(next.reduce((sum, ch) => sum + (ch.unread || 0), 0));
          return next;
        });
        refreshNotifications();
      }
    });
  }, [api, teamId, selectedId, meAccountId, onUnreadChange]);

  // Subscribe to real-time team presence (Online / Away / In a meeting).
  useEffect(() => {
    if (!teamId || !api?.presence) return;
    let alive = true;
    void api
      .presence(teamId)
      .then((list) => {
        if (alive && Array.isArray(list)) setPresence(list);
      })
      .catch(() => undefined);
    const off = api.onPresence?.((ev) => {
      if (ev.teamId === teamId) setPresence(ev.members);
    });
    return () => {
      alive = false;
      off?.();
    };
  }, [api, teamId]);

  // Load and subscribe to live Encrypted Channel Huddles across the team.
  useEffect(() => {
    let alive = true;
    const effectiveTeam = teamId || 'local';
    if (huddleBridge.listHuddles) {
      void huddleBridge
        .listHuddles(teamId)
        .then((list) => {
          if (alive && Array.isArray(list)) setHuddles(list);
        })
        .catch(() => undefined);
    }
    const off = huddleBridge.onHuddleEvent?.((ev) => {
      if (effectiveTeam !== 'local' && ev.teamId !== effectiveTeam && ev.teamId !== 'local') return;
      setHuddles((prev) => mergeHuddleEvent(prev, ev));
    });
    return () => {
      alive = false;
      off?.();
    };
  }, [huddleBridge, teamId]);

  // Revoke queued file preview URLs on unmount.
  useEffect(() => {
    queuedRef.current = queuedFiles;
  }, [queuedFiles]);

  useEffect(() => {
    return () => {
      for (const item of queuedRef.current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  // Close image lightbox on Escape.
  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  const handleLocalHuddleEvent = useCallback((ev: HuddleLiveEvent) => {
    setHuddles((prev) => mergeHuddleEvent(prev, ev));
  }, []);

  const handleDecrypted = useCallback((res: ChannelAttachmentDownloadResult) => {
    setDecryptedCache((prev) => ({ ...prev, [res.attachmentId]: res }));
  }, []);

  const huddlesByChannel = useMemo(() => {
    const map = new Map<string, ActiveHuddle>();
    for (const h of huddles) {
      if (h.participants.length > 0) map.set(h.channelId, h);
    }
    return map;
  }, [huddles]);

  const publicChannels = useMemo(() => channels.filter((c) => !isDmChannel(c)), [channels]);
  const dmChannels = useMemo(() => channels.filter((c) => isDmChannel(c)), [channels]);

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === selectedId) ?? channels[0] ?? null,
    [channels, selectedId],
  );

  const { roots, repliesByRoot } = useMemo(() => groupChannelThreads(messages), [messages]);
  const pinnedCount = useMemo(() => roots.filter((m) => m.pinned).length, [roots]);
  const visibleRoots = useMemo(
    () => filterChannelMessages(roots, { pinnedOnly, query: searchQuery }),
    [roots, pinnedOnly, searchQuery],
  );
  const activeThreadRoot = useMemo(
    () => (threadRootId ? roots.find((m) => m.id === threadRootId) ?? null : null),
    [roots, threadRootId],
  );
  const activeThreadReplies = useMemo(
    () => (threadRootId ? repliesByRoot[threadRootId] ?? [] : []),
    [repliesByRoot, threadRootId],
  );

  const handleCreateChannel = async () => {
    const clean = newName.trim();
    if (!clean) return;
    try {
      const created = await api.create({ teamId, name: clean, topic: newTopic.trim() || undefined });
      setNewName('');
      setNewTopic('');
      setCreating(false);
      await loadChannels();
      setSelectedId(created.id);
      toast(`Created #${created.slug}.`);
    } catch (err) {
      showError(err);
    }
  };

  const handleStartDm = async (personName: string) => {
    const clean = personName.trim();
    if (!clean) return;
    const dmSlug = `dm-${slugifyChannelName(clean)}`;
    const existing = dmChannels.find(
      (c) => c.slug.toLowerCase() === dmSlug || dmDisplayName(c).toLowerCase() === clean.toLowerCase(),
    );
    if (existing) {
      setCreatingDm(false);
      setCustomDmName('');
      setSelectedId(existing.id);
      return;
    }
    try {
      const createInput = {
        teamId,
        name: dmSlug,
        topic: `Direct message with ${clean}`,
        kind: 'dm' as const,
      };
      const created = await api.create(createInput as Parameters<typeof api.create>[0]);
      setCreatingDm(false);
      setCustomDmName('');
      await loadChannels();
      setSelectedId(created.id);
      toast(`Opened direct message with ${clean}.`);
    } catch (err) {
      showError(err);
    }
  };

  const selectAutocomplete = (option: AutocompleteOption) => {
    if (!acTrigger) return;
    const applied = applyComposerAutocomplete(draft, acTrigger, option.insertValue);
    setDraft(applied.text);
    setAcTrigger(null);
    requestAnimationFrame(() => {
      const el = composerRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(applied.caret, applied.caret);
      }
    });
  };

  const enqueueFiles = useCallback((rawFiles: FileList | File[]) => {
    const incoming = Array.from(rawFiles);
    if (incoming.length === 0) return;
    const accepted: QueuedAttachment[] = [];
    for (const file of incoming) {
      if (file.size === 0) {
        toast(`Skipped empty file ${file.name || 'attachment'}.`);
        continue;
      }
      if (file.size > MAX_CHANNEL_ATTACHMENT_BYTES) {
        toast(`${file.name || 'That file'} is larger than 25 MB.`);
        continue;
      }
      const mime = file.type || 'application/octet-stream';
      const isPastedGeneric = !file.name || file.name === 'image.png' || file.name === 'blob';
      const name = isPastedGeneric && mime.startsWith('image/')
        ? pastedPictureName(mime.split('/')[1]?.replace('jpeg', 'jpg') || 'png')
        : file.name || 'attachment';
      const image = isImageMime(mime, name);
      const previewUrl = image ? URL.createObjectURL(file) : undefined;
      accepted.push({
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        name,
        mime,
        sizeBytes: file.size,
        isImage: image,
        ...(previewUrl ? { previewUrl } : {}),
      });
    }
    if (accepted.length > 0) {
      setQueuedFiles((prev) => [...prev, ...accepted]);
    }
  }, []);

  const removeQueuedFile = useCallback((id: string) => {
    setQueuedFiles((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  }, []);

  const handleSaveAttachment = useCallback(
    async (att: ChannelAttachmentMeta, openAfterSave: boolean) => {
      if (!activeChannel) return;
      try {
        if (huddleBridge.saveAttachment) {
          const res = await huddleBridge.saveAttachment({
            teamId,
            channelId: activeChannel.id,
            attachmentId: att.id,
            name: att.name,
            mime: att.mime,
            keyEpoch: att.keyEpoch,
            openAfterSave,
          });
          if (!res.savedPath) return;
          toast(
            res.opened
              ? `Opened ${att.name}.`
              : `Saved ${att.name} to ${res.relativePath || res.savedPath}.`,
          );
          return;
        }
        const cached = decryptedCache[att.id];
        if (cached?.dataUrl) {
          const a = document.createElement('a');
          a.href = cached.dataUrl;
          a.download = att.name;
          a.click();
          toast(`Downloaded ${att.name}.`);
          return;
        }
        toast('Encrypted attachment storage is not available right now.');
      } catch (err) {
        showError(err);
      }
    },
    [activeChannel, decryptedCache, huddleBridge, teamId],
  );

  const handleMainDragEnter = useCallback((e: DragEvent<HTMLDivElement>) => {
    if (!canEdit || !e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setDragOver(true);
  }, [canEdit]);

  const handleMainDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
    if (!canEdit || !e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  }, [canEdit]);

  const handleMainDragLeave = useCallback((e: DragEvent<HTMLDivElement>) => {
    if (!canEdit || !e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragOver(false);
  }, [canEdit]);

  const handleMainDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      if (!canEdit) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setDragOver(false);
      if (e.dataTransfer?.files?.length) {
        enqueueFiles(e.dataTransfer.files);
      }
    },
    [canEdit, enqueueFiles],
  );

  const handleComposerPaste = useCallback(
    (e: ClipboardEvent<HTMLTextAreaElement>) => {
      if (!canEdit) return;
      const files: File[] = [];
      if (e.clipboardData?.files?.length) {
        files.push(...Array.from(e.clipboardData.files));
      } else if (e.clipboardData?.items?.length) {
        for (const item of Array.from(e.clipboardData.items)) {
          if (item.kind === 'file') {
            const f = item.getAsFile();
            if (f) files.push(f);
          }
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        enqueueFiles(files);
      }
    },
    [canEdit, enqueueFiles],
  );

  const handleSend = async (parentId?: string) => {
    const text = (parentId ? threadDraft : draft).trim();
    const filesToSend = parentId ? [] : queuedFiles;
    if ((!text && filesToSend.length === 0) || !activeChannel || sending) return;
    setSending(true);
    try {
      const uploadedAttachments: ChannelAttachmentMeta[] = [];
      for (const item of filesToSend) {
        if (!huddleBridge.uploadAttachment) {
          throw new Error('Encrypted file uploads are not wired yet.');
        }
        const bytesBase64 = await fileToBase64(item.file);
        const uploaded = await huddleBridge.uploadAttachment({
          teamId,
          channelId: activeChannel.id,
          fileName: item.name,
          mime: item.mime,
          bytesBase64,
        });
        uploadedAttachments.push(uploaded);
        if (uploaded.isImage) {
          setDecryptedCache((prev) => ({
            ...prev,
            [uploaded.id]: {
              attachmentId: uploaded.id,
              name: uploaded.name,
              mime: uploaded.mime,
              sizeBytes: uploaded.sizeBytes,
              sha256: uploaded.sha256,
              bytesBase64,
              dataUrl: `data:${uploaded.mime === 'image/jpg' ? 'image/jpeg' : uploaded.mime};base64,${bytesBase64}`,
            },
          }));
        }
      }

      const sendPayload: Parameters<typeof api.send>[0] & { attachments?: ChannelAttachmentMeta[] } = {
        teamId,
        channelId: activeChannel.id,
        body: text,
        parentId: parentId ?? null,
        ...(uploadedAttachments.length > 0 ? { attachments: uploadedAttachments } : {}),
      };
      const sent = await api.send(sendPayload);
      if (parentId) {
        setThreadDraft('');
      } else {
        setDraft('');
        for (const item of filesToSend) {
          if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        }
        setQueuedFiles([]);
      }
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      if (!parentId) {
        requestAnimationFrame(() => streamEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }));
      }
    } catch (err) {
      showError(err);
    } finally {
      setSending(false);
    }
  };

  const handleSaveEdit = async (msg: ChannelMessage) => {
    if (!activeChannel || !api.edit) return;
    const text = editDraft.trim();
    if (!text) return;
    try {
      const updated = await api.edit({
        teamId,
        channelId: activeChannel.id,
        messageId: msg.id,
        body: text,
      });
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m)));
      setEditingId(null);
      setEditDraft('');
    } catch (err) {
      showError(err);
    }
  };

  const handleDeleteMessage = async (msg: ChannelMessage) => {
    if (!activeChannel || !api.delete) return;
    try {
      await api.delete({ teamId, channelId: activeChannel.id, messageId: msg.id });
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
      if (threadRootId === msg.id) setThreadRootId(null);
      toast('Message deleted.');
    } catch (err) {
      showError(err);
    }
  };

  const handleToggleReaction = async (msg: ChannelMessage, emoji: string) => {
    if (!activeChannel || !api.react) return;
    setReactMenuForId(null);
    try {
      const res = await api.react({ teamId, channelId: activeChannel.id, messageId: msg.id, emoji });
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, reactions: res.reactions } : m)));
    } catch (err) {
      showError(err);
    }
  };

  const handleTogglePin = async (msg: ChannelMessage) => {
    if (!activeChannel || !api.pin) return;
    try {
      const res = await api.pin({ teamId, channelId: activeChannel.id, messageId: msg.id });
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, pinned: res.pinned } : m)));
      toast(res.pinned ? 'Message pinned.' : 'Message unpinned.');
    } catch (err) {
      showError(err);
    }
  };

  const handleMakeTask = async () => {
    if (!activeChannel || !taskFor) return;
    try {
      const result = await api.toTask({
        teamId,
        channelId: activeChannel.id,
        messageId: taskFor.id,
        targetPath: taskTarget || 'Inbox/Tasks.md',
      });
      setTaskFor(null);
      toast(`Added task to ${result.path}.`, {
        label: 'Undo',
        run: () => {
          if (result.previousContent !== null) {
            void window.nv.notes.write(result.path, result.previousContent).then(() => toast('Task removed.'), showError);
          }
        },
      });
      refreshNotifications();
    } catch (err) {
      showError(err);
    }
  };

  const handleLogDecision = async () => {
    if (!activeChannel || !decisionFor) return;
    try {
      const result = await api.toDecision({
        teamId,
        channelId: activeChannel.id,
        messageId: decisionFor.id,
        targetPath: decisionTarget || 'Inbox/Decisions.md',
      });
      setDecisionFor(null);
      toast(`Logged decision in ${result.path}.`, {
        label: 'Undo',
        run: () => {
          if (result.previousContent !== null) {
            void window.nv.notes.write(result.path, result.previousContent).then(() => toast('Decision removed.'), showError);
          }
        },
      });
    } catch (err) {
      showError(err);
    }
  };

  return (
    <section className={`tc-shell${activeThreadRoot ? ' has-thread' : ''}`} aria-label="Team channels">
      <aside className="tc-sidebar" aria-label="Channels list">
        <div className="tc-sidebar-head">
          <h2>Channels</h2>
          {canEdit && (
            <button
              type="button"
              className="iconbtn"
              title="New channel"
              aria-label="New channel"
              onClick={() => setCreating((v) => !v)}
            >
              <Icon name="plus" size={15} />
            </button>
          )}
        </div>

        {creating && (
          <form
            className="tc-new-form"
            onSubmit={(e) => {
              e.preventDefault();
              void handleCreateChannel();
            }}
          >
            <input
              type="text"
              className="input"
              placeholder="Channel name"
              aria-label="Channel name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              autoFocus
            />
            <input
              type="text"
              className="input"
              placeholder="Topic (optional)"
              aria-label="Channel topic"
              value={newTopic}
              onChange={(e) => setNewTopic(e.target.value)}
            />
            <div className="tc-new-actions">
              <button type="button" className="button small" onClick={() => setCreating(false)}>
                Cancel
              </button>
              <button type="submit" className="button small primary" disabled={!newName.trim()}>
                Create
              </button>
            </div>
          </form>
        )}

        <ul className="tc-channel-list">
          {publicChannels.map((ch) => {
            const active = activeChannel?.id === ch.id;
            const liveHuddle = huddlesByChannel.get(ch.id);
            return (
              <li key={ch.id}>
                <button
                  type="button"
                  className={`tc-channel-btn${active ? ' is-active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setSelectedId(ch.id)}
                >
                  <Icon name="hash" size={14} />
                  <span className="tc-channel-name">{ch.slug || ch.name}</span>
                  {liveHuddle && (
                    <span
                      className="tc-channel-huddle-badge"
                      title={`Live huddle: ${liveHuddle.participants.length} active`}
                    >
                      <span className="tc-huddle-live-dot" aria-hidden="true" />
                      <Icon name="audio" size={11} />
                      <span>{liveHuddle.participants.length}</span>
                    </span>
                  )}
                  {ch.encrypted && (
                    <span className="tc-channel-lock" title="End-to-end encrypted">
                      <Icon name="lock" size={11} />
                    </span>
                  )}
                  {ch.unread > 0 && <span className="tc-unread-pill">{ch.unread}</span>}
                </button>
              </li>
            );
          })}
        </ul>

        <div className="tc-dm-section" aria-label="Direct messages">
          <div className="tc-sidebar-head">
            <h2>Direct messages</h2>
            {canEdit && (
              <button
                type="button"
                className="iconbtn"
                title="New direct message"
                aria-label="New direct message"
                onClick={() => setCreatingDm((v) => !v)}
              >
                <Icon name="plus" size={15} />
              </button>
            )}
          </div>

          {creatingDm && (
            <div className="tc-new-form tc-dm-picker" role="region" aria-label="Pick a team member for a direct message">
              {dmCandidates.length > 0 && (
                <ul className="tc-dm-candidates">
                  {dmCandidates.map((cand) => {
                    const st = presenceState(cand.presence);
                    return (
                      <li key={cand.id}>
                        <button
                          type="button"
                          className="tc-dm-candidate-btn"
                          onClick={() => void handleStartDm(cand.name)}
                        >
                          <span className={`tc-presence-dot is-${st}`} title={presenceLabel(cand.presence)} aria-hidden="true" />
                          <span className="tc-channel-name">{cand.name}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <form
                className="tc-dm-custom"
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleStartDm(customDmName);
                }}
              >
                <input
                  type="text"
                  className="input"
                  placeholder="Teammate name…"
                  aria-label="Teammate name for direct message"
                  value={customDmName}
                  onChange={(e) => setCustomDmName(e.target.value)}
                />
                <div className="tc-new-actions">
                  <button type="button" className="button small" onClick={() => setCreatingDm(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="button small primary" disabled={!customDmName.trim()}>
                    Open chat
                  </button>
                </div>
              </form>
            </div>
          )}

          {dmChannels.length > 0 ? (
            <ul className="tc-channel-list">
              {dmChannels.map((ch) => {
                const active = activeChannel?.id === ch.id;
                const contactName = dmDisplayName(ch);
                const p = presenceForPerson(null, contactName);
                const st = presenceState(p);
                const liveHuddle = huddlesByChannel.get(ch.id);
                return (
                  <li key={ch.id}>
                    <button
                      type="button"
                      className={`tc-channel-btn${active ? ' is-active' : ''}`}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setSelectedId(ch.id)}
                    >
                      <span className={`tc-presence-dot is-${st}`} title={presenceLabel(p)} aria-hidden="true" />
                      <span className="tc-channel-name">{contactName}</span>
                      {liveHuddle && (
                        <span
                          className="tc-channel-huddle-badge"
                          title={`Live huddle: ${liveHuddle.participants.length} active`}
                        >
                          <span className="tc-huddle-live-dot" aria-hidden="true" />
                          <Icon name="audio" size={11} />
                          <span>{liveHuddle.participants.length}</span>
                        </span>
                      )}
                      {ch.encrypted && (
                        <span className="tc-channel-lock" title="End-to-end encrypted">
                          <Icon name="lock" size={11} />
                        </span>
                      )}
                      {ch.unread > 0 && <span className="tc-unread-pill">{ch.unread}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            !creatingDm && <p className="tc-sidebar-empty">Start a direct message with +</p>
          )}
        </div>

        {presence.length > 0 && (
          <div className="tc-presence-list" aria-label="Teammates online">
            <div className="tc-sidebar-head">
              <h2>Here now ({presence.length})</h2>
            </div>
            <ul className="tc-channel-list">
              {presence.map((p) => {
                const st = presenceState(p);
                return (
                  <li key={p.accountId} className="tc-presence-row">
                    <span className="tc-presence-who">
                      <span className={`tc-presence-dot is-${st}`} title={presenceLabel(p)} aria-hidden="true" />
                      <span className="tc-channel-name">{p.name || 'Teammate'}</span>
                    </span>
                    <span className="tag slate">{presenceLabel(p)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </aside>

      <div
        className="tc-main"
        onDragEnter={handleMainDragEnter}
        onDragOver={handleMainDragOver}
        onDragLeave={handleMainDragLeave}
        onDrop={handleMainDrop}
      >
        {dragOver && (
          <div className="tc-drop-overlay" aria-live="polite">
            <div className="tc-drop-card">
              <Icon name="lock" size={20} />
              <strong>
                {activeChannel && isDmChannel(activeChannel)
                  ? `Drop to encrypt and share with ${dmDisplayName(activeChannel)}`
                  : `Drop to encrypt and share in #${activeChannel?.slug || 'general'}`}
              </strong>
              <span>Files are encrypted on this device before upload.</span>
            </div>
          </div>
        )}

        <header className="tc-head">
          <div className="tc-head-copy">
            <h3>
              {activeChannel && isDmChannel(activeChannel) ? (
                <>
                  <span
                    className={`tc-presence-dot is-${presenceState(presenceForPerson(null, dmDisplayName(activeChannel)))}`}
                    aria-hidden="true"
                  />
                  <span>{dmDisplayName(activeChannel)}</span>
                </>
              ) : (
                <>
                  <Icon name="hash" size={15} />
                  <span>{activeChannel?.slug || 'general'}</span>
                </>
              )}
            </h3>
            {activeChannel?.topic && <p className="tc-topic">{activeChannel.topic}</p>}
          </div>

          <div className="tc-head-tools">
            {activeChannel && joinedHuddleChannelId !== activeChannel.id && (
              <button
                type="button"
                className={`tc-huddle-trigger${huddlesByChannel.has(activeChannel.id) ? ' is-live' : ''}`}
                onClick={() =>
                  setHuddleJoinTrigger((prev) => ({
                    channelId: activeChannel.id,
                    nonce: (prev?.nonce ?? 0) + 1,
                  }))
                }
              >
                {huddlesByChannel.has(activeChannel.id) ? (
                  <>
                    <span className="tc-huddle-live-dot" aria-hidden="true" />
                    <span>Join huddle</span>
                  </>
                ) : (
                  <>
                    <Icon name="audio" size={13} />
                    <span>Start huddle</span>
                  </>
                )}
              </button>
            )}

            <div className="tc-search-wrap">
              <Icon name="search" size={13} />
              <input
                type="search"
                className="tc-search-input"
                placeholder="Search channel…"
                aria-label="Search messages in this channel"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="tc-search-clear"
                  aria-label="Clear channel search"
                  onClick={() => setSearchQuery('')}
                >
                  <Icon name="close" size={11} />
                </button>
              )}
            </div>

            <button
              type="button"
              className={`button small quiet tc-pin-filter${pinnedOnly ? ' is-active' : ''}`}
              aria-pressed={pinnedOnly}
              title={pinnedOnly ? 'Show all messages' : 'Show only pinned messages'}
              onClick={() => setPinnedOnly((v) => !v)}
            >
              <Icon name="pin" size={12} />
              <span>Pinned</span>
              {pinnedCount > 0 && <span className="tc-pin-count">{pinnedCount}</span>}
            </button>

            {activeChannel?.encrypted && (
              <span className="tc-enc-badge" title="Sealed with your team space encryption key">
                <Icon name="lock" size={12} />
                <span>Encrypted</span>
              </span>
            )}
          </div>
        </header>

        <ChannelHuddleBar
          teamId={teamId}
          activeChannel={activeChannel}
          channels={channels}
          huddles={huddles}
          members={members}
          meAccountId={meAccountId ?? 'local-user'}
          meName={meDisplayName}
          joinTrigger={huddleJoinTrigger}
          onJoinedChannelChange={setJoinedHuddleChannelId}
          onLocalHuddleEvent={handleLocalHuddleEvent}
        />

        <div className="tc-stream" role="log" aria-label="Channel messages">
          {loading ? (
            <p className="tc-empty">Loading messages…</p>
          ) : visibleRoots.length === 0 ? (
            <div className="tc-empty">
              {pinnedOnly ? (
                <p>No pinned messages in this channel yet.</p>
              ) : searchQuery.trim() ? (
                <p>No messages match “{searchQuery.trim()}”.</p>
              ) : (
                <>
                  <p>
                    No messages in{' '}
                    {activeChannel && isDmChannel(activeChannel)
                      ? dmDisplayName(activeChannel)
                      : `#${activeChannel?.slug || 'general'}`}{' '}
                    yet.
                  </p>
                  <p className="tc-empty-hint">
                    Link notes with [[Note]], tag topics with #tag, or mention teammates with @Name.
                  </p>
                </>
              )}
            </div>
          ) : (
            visibleRoots.map((msg) => {
              const replies = repliesByRoot[msg.id] ?? [];
              const replyTotal = Math.max(replies.length, msg.replyCount ?? 0);
              const tone = memberTone(msg.authorName, members);
              const isOwn = !meAccountId || msg.authorId === meAccountId || msg.authorId === 'local-user';
              const reactionEntries = Object.entries(msg.reactions ?? {}).filter(([, users]) => users.length > 0);
              const authorPresence = presenceForPerson(msg.authorId, msg.authorName);
              const authorState = presenceState(authorPresence);
              const reactOpen = reactMenuForId === msg.id;
              return (
                <article
                  key={msg.id}
                  className={`tc-msg${msg.kind === 'recap' ? ' is-recap' : ''}${threadRootId === msg.id ? ' is-thread-open' : ''}${reactOpen ? ' has-popover' : ''}`}
                >
                  <div className="tc-hover-bar" role="toolbar" aria-label="Message actions">
                    {canEdit && (
                      <div className="tc-react-anchor">
                        <button
                          type="button"
                          className={`tc-hover-btn${reactOpen ? ' is-active' : ''}`}
                          title="Add reaction"
                          aria-label="React"
                          aria-expanded={reactOpen}
                          onClick={() => setReactMenuForId((cur) => (cur === msg.id ? null : msg.id))}
                        >
                          <span>👍</span>
                        </button>
                        {reactOpen && (
                          <div className="tc-react-popover" role="group" aria-label="Quick reactions">
                            {CHANNEL_QUICK_REACTIONS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                className="tc-react-pick"
                                title={`React with ${emoji}`}
                                aria-label={`React with ${emoji}`}
                                onClick={() => void handleToggleReaction(msg, emoji)}
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      className="tc-hover-btn"
                      title="Reply in thread"
                      aria-label="Reply"
                      onClick={() => setThreadRootId(msg.id)}
                    >
                      <Icon name="chat" size={13} />
                    </button>
                    {canEdit && (
                      <>
                        <button
                          type="button"
                          className="tc-hover-btn"
                          title="Turn message into a task"
                          aria-label="Make task"
                          onClick={() => {
                            setDecisionFor(null);
                            setTaskFor(msg);
                            setTaskTarget(taskTargetNotes[0]?.path || 'Inbox/Tasks.md');
                          }}
                        >
                          <Icon name="task" size={13} />
                        </button>
                        <button
                          type="button"
                          className="tc-hover-btn"
                          title="Log message as a decision"
                          aria-label="Log decision"
                          onClick={() => {
                            setTaskFor(null);
                            setDecisionFor(msg);
                            setDecisionTarget(projectNotes[0]?.path || 'Inbox/Decisions.md');
                          }}
                        >
                          <Icon name="flag" size={13} />
                        </button>
                        <button
                          type="button"
                          className={`tc-hover-btn${msg.pinned ? ' is-active' : ''}`}
                          title={msg.pinned ? 'Unpin message' : 'Pin message'}
                          aria-label={msg.pinned ? 'Unpin' : 'Pin'}
                          onClick={() => void handleTogglePin(msg)}
                        >
                          <Icon name="pin" size={13} />
                        </button>
                        {isOwn && (
                          <>
                            <button
                              type="button"
                              className="tc-hover-btn"
                              title="Edit message"
                              aria-label="Edit"
                              onClick={() => {
                                setEditingId(msg.id);
                                setEditDraft(msg.body);
                              }}
                            >
                              <Icon name="pencil" size={13} />
                            </button>
                            <button
                              type="button"
                              className="tc-hover-btn is-danger"
                              title="Delete message"
                              aria-label="Delete"
                              onClick={() => void handleDeleteMessage(msg)}
                            >
                              <Icon name="trash" size={13} />
                            </button>
                          </>
                        )}
                      </>
                    )}
                  </div>

                  <span className="biz-team-avatar is-sm" data-tone={tone} aria-hidden="true">
                    <span className="biz-team-avatar-letters">{personInitials(msg.authorName)}</span>
                  </span>
                  <div className="tc-msg-content">
                    <div className="tc-msg-meta">
                      {authorPresence && (
                        <span
                          className={`tc-presence-dot is-${authorState}`}
                          title={presenceLabel(authorPresence)}
                          aria-label={presenceLabel(authorPresence)}
                        />
                      )}
                      <strong className="tc-msg-author">{msg.authorName}</strong>
                      <span className="tc-msg-time">{formatMessageTime(msg.createdAt)}</span>
                      {msg.editedAt ? <span className="tc-msg-time">(edited)</span> : null}
                      {msg.pinned && <span className="tag slate">Pinned</span>}
                      {msg.kind === 'recap' && <span className="tag slate">Meeting recap</span>}
                    </div>
                    {editingId === msg.id ? (
                      <form
                        className="tc-new-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSaveEdit(msg);
                        }}
                      >
                        <textarea
                          className="input"
                          rows={2}
                          value={editDraft}
                          autoFocus
                          onChange={(e) => setEditDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (isEnterKey(e) && !e.shiftKey) {
                              e.preventDefault();
                              void handleSaveEdit(msg);
                            }
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                        />
                        <div className="tc-new-actions">
                          <button type="button" className="button small" onClick={() => setEditingId(null)}>
                            Cancel
                          </button>
                          <button type="submit" className="button small primary" disabled={!editDraft.trim()}>
                            Save
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        {msg.body && <MessageBody body={msg.body} />}
                        {activeChannel && getMessageAttachments(msg).length > 0 && (
                          <MessageAttachments
                            teamId={teamId}
                            channelId={activeChannel.id}
                            attachments={getMessageAttachments(msg)}
                            decryptedCache={decryptedCache}
                            onDecrypted={handleDecrypted}
                            onOpenLightbox={(att, dataUrl) => setLightbox({ att, dataUrl })}
                            onSaveAttachment={(att, openAfterSave) => void handleSaveAttachment(att, openAfterSave)}
                          />
                        )}
                      </>
                    )}
                    {(reactionEntries.length > 0 || replyTotal > 0) && (
                      <div className="tc-msg-footer">
                        {reactionEntries.length > 0 && (
                          <div className="tc-reactions-row" role="group" aria-label="Message reactions">
                            {reactionEntries.map(([emoji, users]) => {
                              const reacted = users.includes(meAccountId ?? 'local-user');
                              return (
                                <button
                                  key={emoji}
                                  type="button"
                                  className={`tc-reaction-chip${reacted ? ' is-mine' : ''}`}
                                  aria-pressed={reacted}
                                  onClick={() => void handleToggleReaction(msg, emoji)}
                                  title="Toggle reaction"
                                >
                                  <span>{emoji}</span>
                                  <span className="tc-reaction-count">{users.length}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {replyTotal > 0 && (
                          <button
                            type="button"
                            className="tc-thread-btn"
                            onClick={() => setThreadRootId(msg.id)}
                          >
                            <Icon name="chat" size={12} />
                            <span>{replyTotal === 1 ? '1 reply' : `${replyTotal} replies`}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })
          )}
          <div ref={streamEndRef} />
        </div>

        {taskFor && (
          <div className="tc-decision-bar tc-task-bar" role="region" aria-label="Save task target">
            <label className="tc-decision-label">
              <span>Add task to</span>
              <select
                className="select"
                aria-label="Target note for new task"
                value={taskTarget}
                onChange={(e) => setTaskTarget(e.target.value)}
              >
                {taskTargetNotes.map((n) => (
                  <option key={n.path} value={n.path}>
                    {n.title}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="button small primary" onClick={() => void handleMakeTask()}>
              Add task
            </button>
            <button type="button" className="button small" onClick={() => setTaskFor(null)}>
              Cancel
            </button>
          </div>
        )}

        {decisionFor && (
          <div className="tc-decision-bar" role="region" aria-label="Log decision target">
            <label className="tc-decision-label">
              <span>Save decision to</span>
              <select
                className="select"
                value={decisionTarget}
                onChange={(e) => setDecisionTarget(e.target.value)}
              >
                <option value="Inbox/Decisions.md">Inbox/Decisions.md</option>
                {projectNotes.map((n) => (
                  <option key={n.path} value={n.path}>
                    {n.title}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="button small primary" onClick={() => void handleLogDecision()}>
              Save decision
            </button>
            <button type="button" className="button small" onClick={() => setDecisionFor(null)}>
              Cancel
            </button>
          </div>
        )}

        <div className="tc-composer-wrap">
          {queuedFiles.length > 0 && (
            <div className="tc-queue-strip" aria-label="Files queued to encrypt and share">
              {queuedFiles.map((item) => (
                <div key={item.id} className="tc-queue-chip">
                  {item.previewUrl ? (
                    <img className="tc-queue-thumb" src={item.previewUrl} alt="" />
                  ) : (
                    <Icon name={fileIcon(item.name)} size={15} />
                  )}
                  <div className="tc-queue-meta">
                    <span className="tc-queue-name" title={item.name}>
                      {item.name}
                    </span>
                    <span className="tc-queue-size">{formatFileSize(item.sizeBytes)}</span>
                  </div>
                  <button
                    type="button"
                    className="tc-queue-remove"
                    title={`Remove ${item.name}`}
                    aria-label={`Remove ${item.name}`}
                    onClick={() => removeQueuedFile(item.id)}
                  >
                    <Icon name="close" size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {acTrigger && acOptions.length > 0 && (
            <div className="tc-autocomplete" role="listbox" aria-label={acTrigger.kind === 'mention' ? 'Mention a person' : 'Link a note'}>
              <div className="tc-autocomplete-head">
                {acTrigger.kind === 'mention' ? 'People' : 'Notes'}
              </div>
              {acOptions.map((opt, idx) => (
                <button
                  key={opt.id}
                  type="button"
                  role="option"
                  aria-selected={idx === acIndex}
                  className={`tc-autocomplete-item${idx === acIndex ? ' is-selected' : ''}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectAutocomplete(opt);
                  }}
                >
                  {acTrigger.kind === 'mention' ? (
                    <span className={`tc-presence-dot is-${opt.presence ?? 'offline'}`} aria-hidden="true" />
                  ) : (
                    <Icon name="notes" size={12} />
                  )}
                  <span className="tc-autocomplete-label">{opt.label}</span>
                  {opt.detail && <span className="tc-autocomplete-detail">{opt.detail}</span>}
                </button>
              ))}
            </div>
          )}

          <form
            className="tc-composer"
            onSubmit={(e) => {
              e.preventDefault();
              setAcTrigger(null);
              void handleSend();
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="tc-hidden-file-input"
              aria-hidden="true"
              tabIndex={-1}
              onChange={(e) => {
                if (e.target.files?.length) enqueueFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className="iconbtn tc-attach-btn"
              title="Attach file"
              aria-label="Attach file"
              disabled={!canEdit || sending}
              onClick={() => fileInputRef.current?.click()}
            >
              <Icon name="paperclip" size={15} />
            </button>
            <textarea
              ref={composerRef}
              className="input tc-composer-input"
              rows={2}
              placeholder={
                activeChannel && isDmChannel(activeChannel)
                  ? `Message ${dmDisplayName(activeChannel)} (type @ or [[ to link, or drop files)`
                  : `Message #${activeChannel?.slug || 'general'} (type @ or [[ to link, or drop files)`
              }
              aria-label={
                activeChannel && isDmChannel(activeChannel)
                  ? `Message ${dmDisplayName(activeChannel)}`
                  : `Message #${activeChannel?.slug || 'general'}`
              }
              value={draft}
              disabled={!canEdit || sending}
              onPaste={handleComposerPaste}
              onChange={(e) => {
                const next = e.target.value;
                setDraft(next);
                setAcTrigger(detectComposerAutocomplete(next, e.target.selectionStart ?? next.length));
              }}
              onClick={(e) => {
                const el = e.currentTarget;
                setAcTrigger(detectComposerAutocomplete(el.value, el.selectionStart ?? el.value.length));
              }}
              onKeyDown={(e) => {
                if (acTrigger && acOptions.length > 0) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setAcIndex((i) => (i + 1) % acOptions.length);
                    return;
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setAcIndex((i) => (i - 1 + acOptions.length) % acOptions.length);
                    return;
                  }
                  if (e.key === 'Tab' || (isEnterKey(e) && !e.shiftKey)) {
                    e.preventDefault();
                    selectAutocomplete(acOptions[acIndex] ?? acOptions[0]!);
                    return;
                  }
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setAcTrigger(null);
                    return;
                  }
                }
                if (isEnterKey(e) && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
            />
            <button
              type="submit"
              className="button primary tc-send-btn"
              disabled={!canEdit || sending || (!draft.trim() && queuedFiles.length === 0)}
            >
              <Icon name="send" size={14} />
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>

      {activeThreadRoot && (
        <aside className="tc-thread" aria-label="Thread replies">
          <header className="tc-thread-head">
            <h4>Thread</h4>
            <button
              type="button"
              className="iconbtn"
              aria-label="Close thread"
              onClick={() => setThreadRootId(null)}
            >
              <Icon name="close" size={14} />
            </button>
          </header>
          <div className="tc-thread-stream">
            <div className="tc-thread-root">
              <div className="tc-msg-meta">
                <strong className="tc-msg-author">{activeThreadRoot.authorName}</strong>
                <span className="tc-msg-time">{formatMessageTime(activeThreadRoot.createdAt)}</span>
              </div>
              {activeThreadRoot.body && <MessageBody body={activeThreadRoot.body} />}
              {activeChannel && getMessageAttachments(activeThreadRoot).length > 0 && (
                <MessageAttachments
                  teamId={teamId}
                  channelId={activeChannel.id}
                  attachments={getMessageAttachments(activeThreadRoot)}
                  decryptedCache={decryptedCache}
                  onDecrypted={handleDecrypted}
                  onOpenLightbox={(att, dataUrl) => setLightbox({ att, dataUrl })}
                  onSaveAttachment={(att, openAfterSave) => void handleSaveAttachment(att, openAfterSave)}
                />
              )}
            </div>
            {activeThreadReplies.map((reply) => (
              <div key={reply.id} className="tc-thread-reply">
                <div className="tc-msg-meta">
                  <strong className="tc-msg-author">{reply.authorName}</strong>
                  <span className="tc-msg-time">{formatMessageTime(reply.createdAt)}</span>
                </div>
                {reply.body && <MessageBody body={reply.body} />}
                {activeChannel && getMessageAttachments(reply).length > 0 && (
                  <MessageAttachments
                    teamId={teamId}
                    channelId={activeChannel.id}
                    attachments={getMessageAttachments(reply)}
                    decryptedCache={decryptedCache}
                    onDecrypted={handleDecrypted}
                    onOpenLightbox={(att, dataUrl) => setLightbox({ att, dataUrl })}
                    onSaveAttachment={(att, openAfterSave) => void handleSaveAttachment(att, openAfterSave)}
                  />
                )}
              </div>
            ))}
          </div>
          <form
            className="tc-composer is-thread"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend(activeThreadRoot.id);
            }}
          >
            <textarea
              className="input tc-composer-input"
              rows={2}
              placeholder="Reply in thread…"
              aria-label="Reply in thread"
              value={threadDraft}
              disabled={!canEdit || sending}
              onChange={(e) => setThreadDraft(e.target.value)}
              onKeyDown={(e) => {
                if (isEnterKey(e) && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend(activeThreadRoot.id);
                }
              }}
            />
            <button
              type="submit"
              className="button small primary"
              disabled={!canEdit || sending || !threadDraft.trim()}
            >
              Reply
            </button>
          </form>
        </aside>
      )}

      {lightbox && (
        <div className="tc-lightbox" role="dialog" aria-modal="true" aria-label={lightbox.att.name}>
          <button
            type="button"
            className="tc-lightbox-scrim"
            aria-label="Close image preview"
            onClick={() => setLightbox(null)}
          />
          <div className="tc-lightbox-dialog">
            <div className="tc-lightbox-head">
              <div className="tc-lightbox-title">
                <strong>{lightbox.att.name}</strong>
                <span>{formatFileSize(lightbox.att.sizeBytes)} · Encrypted image</span>
              </div>
              <div className="tc-lightbox-actions">
                <button
                  type="button"
                  className="button small"
                  onClick={() => void handleSaveAttachment(lightbox.att, false)}
                >
                  Save copy
                </button>
                <button
                  type="button"
                  className="iconbtn"
                  aria-label="Close image preview"
                  onClick={() => setLightbox(null)}
                >
                  <Icon name="close" size={15} />
                </button>
              </div>
            </div>
            <img className="tc-lightbox-img" src={lightbox.dataUrl} alt={lightbox.att.name} />
          </div>
        </div>
      )}
    </section>
  );
}
