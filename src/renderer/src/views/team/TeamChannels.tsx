// SPDX-License-Identifier: AGPL-3.0-or-later
// Team Channels & threaded chat view (wired into TeamPage's Channels tab).
// Renders #general + custom channels with unread counts, inline clickable [[Note]] / #tag / @Person
// EntityRef chips, threaded replies, and one-click Make task / Log decision / Reply actions with Undo.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { TeamsMemberView } from '../../../../main/teams/view';
import { memberTone, personInitials } from '../../../../shared/biz-team-helpers';
import {
  groupChannelThreads,
  parseChannelTokens,
  type ChannelMessage,
  type TeamChannel,
} from '../../../../shared/team-channels';
import { Icon } from '../../components/Icon';
import { isEnterKey } from '../../lib/enterKey';
import { openEntity } from '../../state/entityNav';
import { refreshNotifications } from '../../state/notifications';
import { showError, toast, useApp } from '../../state/store';
import '../../styles/phase3-hub.css';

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
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState('');

  // New channel composer
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newTopic, setNewTopic] = useState('');

  // Active thread drawer
  const [threadRootId, setThreadRootId] = useState<string | null>(null);
  const [threadDraft, setThreadDraft] = useState('');

  // Quick decision target picker
  const [decisionFor, setDecisionFor] = useState<ChannelMessage | null>(null);
  const [decisionTarget, setDecisionTarget] = useState('Inbox/Decisions.md');

  const streamEndRef = useRef<HTMLDivElement | null>(null);

  const projectNotes = useMemo(
    () =>
      notes
        .filter((n) => String(n.props?.type ?? '').toLowerCase() === 'project' || String(n.props?.type ?? '').toLowerCase() === 'meeting')
        .slice(0, 20),
    [notes],
  );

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
        await api.markRead(channelId, teamId);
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
    void loadMessages(selectedId);
  }, [selectedId, loadMessages]);

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === selectedId) ?? channels[0] ?? null,
    [channels, selectedId],
  );

  const { roots, repliesByRoot } = useMemo(() => groupChannelThreads(messages), [messages]);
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
      setMessages((prev) => [...prev, sent]);
      if (!parentId) {
        requestAnimationFrame(() => streamEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }));
      }
    } catch (err) {
      showError(err);
    } finally {
      setSending(false);
    }
  };

  const handleMakeTask = async (msg: ChannelMessage) => {
    if (!activeChannel) return;
    try {
      const result = await api.toTask({
        teamId,
        channelId: activeChannel.id,
        messageId: msg.id,
        targetPath: 'Inbox/Tasks.md',
      });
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
          {channels.map((ch) => {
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
      </aside>

      <div className="tc-main">
        <header className="tc-head">
          <div className="tc-head-copy">
            <h3>
              <Icon name="hash" size={15} />
              <span>{activeChannel?.slug || 'general'}</span>
            </h3>
            {activeChannel?.topic && <p className="tc-topic">{activeChannel.topic}</p>}
          </div>
          {activeChannel?.encrypted && (
            <span className="tc-enc-badge" title="Sealed with your team space encryption key">
              <Icon name="lock" size={12} />
              <span>Encrypted</span>
            </span>
          )}
        </header>

        <div className="tc-stream" role="log" aria-label="Channel messages">
          {loading ? (
            <p className="tc-empty">Loading messages…</p>
          ) : roots.length === 0 ? (
            <div className="tc-empty">
              <p>No messages in #{activeChannel?.slug || 'general'} yet.</p>
              <p className="tc-empty-hint">
                Link notes with [[Note]], tag topics with #tag, or mention teammates with @Name.
              </p>
            </div>
          ) : (
            roots.map((msg) => {
              const replies = repliesByRoot[msg.id] ?? [];
              const tone = memberTone(msg.authorName, members);
              return (
                <article
                  key={msg.id}
                  className={`tc-msg${msg.kind === 'recap' ? ' is-recap' : ''}${threadRootId === msg.id ? ' is-thread-open' : ''}`}
                >
                  <span className="biz-team-avatar is-sm" data-tone={tone} aria-hidden="true">
                    <span className="biz-team-avatar-letters">{personInitials(msg.authorName)}</span>
                  </span>
                  <div className="tc-msg-content">
                    <div className="tc-msg-meta">
                      <strong className="tc-msg-author">{msg.authorName}</strong>
                      <span className="tc-msg-time">{formatMessageTime(msg.createdAt)}</span>
                      {msg.kind === 'recap' && <span className="tag slate">Meeting recap</span>}
                    </div>
                    <MessageBody body={msg.body} />
                    <div className="tc-msg-footer">
                      {replies.length > 0 && (
                        <button
                          type="button"
                          className="tc-thread-btn"
                          onClick={() => setThreadRootId(msg.id)}
                        >
                          <Icon name="chat" size={12} />
                          <span>{replies.length === 1 ? '1 reply' : `${replies.length} replies`}</span>
                        </button>
                      )}
                      <div className="tc-msg-actions">
                        <button
                          type="button"
                          className="button small quiet"
                          onClick={() => setThreadRootId(msg.id)}
                        >
                          <Icon name="chat" size={12} />
                          <span>Reply in thread</span>
                        </button>
                        {canEdit && (
                          <>
                            <button
                              type="button"
                              className="button small quiet"
                              onClick={() => void handleMakeTask(msg)}
                            >
                              <Icon name="task" size={12} />
                              <span>Make task</span>
                            </button>
                            <button
                              type="button"
                              className="button small quiet"
                              onClick={() => {
                                setDecisionFor(msg);
                                setDecisionTarget(projectNotes[0]?.path || 'Inbox/Decisions.md');
                              }}
                            >
                              <Icon name="flag" size={12} />
                              <span>Log decision</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })
          )}
          <div ref={streamEndRef} />
        </div>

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

        <form
          className="tc-composer"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
        >
          <textarea
            className="input tc-composer-input"
            rows={2}
            placeholder={`Message #${activeChannel?.slug || 'general'} (use [[Note]], #tag, @Person)`}
            aria-label={`Message #${activeChannel?.slug || 'general'}`}
            value={draft}
            disabled={!canEdit || sending}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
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
