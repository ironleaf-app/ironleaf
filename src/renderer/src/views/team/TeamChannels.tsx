// SPDX-License-Identifier: AGPL-3.0-or-later
// Team Channels & threaded chat view (wired into TeamPage's Channels tab).
// Features hover-only floating message action toolbar, 6-emoji reaction picker & counters,
// pin toggle + Pinned filter, inline edit/delete, 1:1 Direct Messages section, live @Person / [[Note]]
// composer autocomplete, channel search, live presence dots, and selectable Make-task / Log-decision targets.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { Icon } from '../../components/Icon';
import { isEnterKey } from '../../lib/enterKey';
import { openEntity } from '../../state/entityNav';
import { refreshNotifications } from '../../state/notifications';
import { showError, toast, useApp } from '../../state/store';
import '../../styles/phase3-hub.css';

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

  const [channels, setChannels] = useState<TeamChannel[]>([]);
  const [selectedId, setSelectedId] = useState<string>(initialChannelId || 'general');
  const [messages, setMessages] = useState<ChannelMessage[]>([]);
  const [presence, setPresence] = useState<TeamPresenceMember[]>([]);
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
  const streamEndRef = useRef<HTMLDivElement | null>(null);
  const meAccountId = useMemo(() => members.find((m) => m.me)?.accountId ?? null, [members]);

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

  const handleSend = async (parentId?: string) => {
    const text = (parentId ? threadDraft : draft).trim();
    if (!text || !activeChannel || sending) return;
    setSending(true);
    try {
      const sent = await api.send({
        teamId,
        channelId: activeChannel.id,
        body: text,
        parentId: parentId ?? null,
      });
      if (parentId) setThreadDraft('');
      else setDraft('');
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

      <div className="tc-main">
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
                      <MessageBody body={msg.body} />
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
            <textarea
              ref={composerRef}
              className="input tc-composer-input"
              rows={2}
              placeholder={
                activeChannel && isDmChannel(activeChannel)
                  ? `Message ${dmDisplayName(activeChannel)} (type @ or [[ to link)`
                  : `Message #${activeChannel?.slug || 'general'} (type @ or [[ to link)`
              }
              aria-label={
                activeChannel && isDmChannel(activeChannel)
                  ? `Message ${dmDisplayName(activeChannel)}`
                  : `Message #${activeChannel?.slug || 'general'}`
              }
              value={draft}
              disabled={!canEdit || sending}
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
              disabled={!canEdit || sending || !draft.trim()}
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
              <MessageBody body={activeThreadRoot.body} />
            </div>
            {activeThreadReplies.map((reply) => (
              <div key={reply.id} className="tc-thread-reply">
                <div className="tc-msg-meta">
                  <strong className="tc-msg-author">{reply.authorName}</strong>
                  <span className="tc-msg-time">{formatMessageTime(reply.createdAt)}</span>
                </div>
                <MessageBody body={reply.body} />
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
    </section>
  );
}
