// SPDX-License-Identifier: AGPL-3.0-or-later
// Workshop overlays for the whiteboard:
// - Dot voting bar (votes remaining, hide/reveal, reset, end) & per-node vote badges
// - Workshop timer (presets, play/pause, +1 min, reset, gentle audio chime)
// - Pinned comments (on nodes or board spots, with replies, resolve/reopen, @name mentions)

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { nowIso } from '../../../../../shared/hub';
import type { CanvasNode } from '../../../../../shared/project-canvas';
import { Icon } from '../../../components/Icon';
import { isEnterKey } from '../../../lib/enterKey';
import { votesForNode, votesUsedBy, type BoardComment, type VotingState } from './model';
import type { BoardOp } from './ops';

// ── Audio chime for timer completion ─────────────────────────────────────────────────────────────────────────────

function playTimerChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t0 = ctx.currentTime + i * 0.16;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.08, t0 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.48);
    });
  } catch {
    // Audio unavailable or blocked in headless environment.
  }
}

// ── Workshop Timer ───────────────────────────────────────────────────────────────────────────────────────────────

export interface TimerWidgetProps {
  onClose(): void;
}

const TIMER_PRESETS = [
  { label: '1m', secs: 60 },
  { label: '3m', secs: 180 },
  { label: '5m', secs: 300 },
  { label: '10m', secs: 600 },
  { label: '15m', secs: 900 },
];

export function WorkshopTimer({ onClose }: TimerWidgetProps) {
  const [total, setTotal] = useState(300);
  const [left, setLeft] = useState(300);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          setDone(true);
          playTimerChime();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const mins = Math.floor(left / 60);
  const secs = left % 60;
  const clock = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const pickPreset = (s: number) => {
    setTotal(s);
    setLeft(s);
    setRunning(false);
    setDone(false);
  };

  return (
    <div className={`wb-timer${done ? ' is-done' : ''}`} role="region" aria-label="Workshop timer" onPointerDown={(e) => e.stopPropagation()}>
      <div className="wb-timer-head">
        <Icon name="clock" size={14} />
        <span className="wb-timer-clock" aria-live="off">
          {done ? 'Time’s up' : clock}
        </span>
        <div className="wb-timer-controls">
          <button
            type="button"
            className="wb-pill-btn is-primary"
            onClick={() => {
              if (left === 0) setLeft(total);
              setDone(false);
              setRunning((r) => !r);
            }}
          >
            {running ? 'Pause' : 'Start'}
          </button>
          <button
            type="button"
            className="wb-pill-btn"
            title="Add 1 minute"
            onClick={() => {
              setLeft((s) => s + 60);
              setTotal((s) => s + 60);
              setDone(false);
            }}
          >
            +1m
          </button>
          <button
            type="button"
            className="wb-pill-btn"
            title="Reset timer"
            onClick={() => {
              setRunning(false);
              setDone(false);
              setLeft(total);
            }}
          >
            Reset
          </button>
          <button type="button" className="wb-icon-btn" title="Close timer" aria-label="Close timer" onClick={onClose}>
            <Icon name="close" size={13} />
          </button>
        </div>
      </div>
      <div className="wb-timer-presets">
        {TIMER_PRESETS.map((p) => (
          <button
            key={p.secs}
            type="button"
            className={`wb-preset-btn${total === p.secs && !running ? ' active' : ''}`}
            onClick={() => pickPreset(p.secs)}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Dot Voting Bar ───────────────────────────────────────────────────────────────────────────────────────────────

export interface VotingBarProps {
  voting: VotingState;
  voter: string;
  canEdit: boolean;
  onOp(op: BoardOp): void;
}

export function VotingBar({ voting, voter, canEdit, onOp }: VotingBarProps) {
  const used = votesUsedBy(voting, voter);
  const remaining = Math.max(0, voting.votesPerPerson - used);

  return (
    <div className="wb-voting-bar" role="region" aria-label="Dot voting" onPointerDown={(e) => e.stopPropagation()}>
      <span className="wb-voting-title">Dot voting</span>
      <span className="wb-voting-left">
        {remaining} of {voting.votesPerPerson} {voting.votesPerPerson === 1 ? 'vote' : 'votes'} left
      </span>
      <label className="wb-voting-limit">
        <span>Each</span>
        <select
          aria-label="Votes per person"
          disabled={!canEdit}
          value={voting.votesPerPerson}
          onChange={(e) => onOp({ type: 'voting', action: 'set-limit', limit: Number(e.target.value) })}
        >
          {[1, 2, 3, 5, 8, 10].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className={`wb-pill-btn${!voting.hidden ? ' is-primary' : ''}`}
        disabled={!canEdit}
        onClick={() => onOp({ type: 'voting', action: voting.hidden ? 'reveal' : 'hide' })}
      >
        <Icon name="eye" size={13} />
        <span>{voting.hidden ? 'Show votes' : 'Hide votes'}</span>
      </button>
      <button
        type="button"
        className="wb-pill-btn"
        disabled={!canEdit}
        onClick={() => onOp({ type: 'voting', action: 'reset' })}
      >
        Clear
      </button>
      <button
        type="button"
        className="wb-pill-btn"
        disabled={!canEdit}
        onClick={() => onOp({ type: 'voting', action: 'end' })}
      >
        Done
      </button>
    </div>
  );
}

// ── Per-node vote badge ──────────────────────────────────────────────────────────────────────────────────────────

export const NodeVoteBadge = memo(function NodeVoteBadge({
  nodeId,
  voting,
  voter,
  canEdit,
  onOp,
}: {
  nodeId: string;
  voting: VotingState;
  voter: string;
  canEdit: boolean;
  onOp(op: BoardOp): void;
}) {
  const mine = votesForNode(voting, nodeId, voter);
  const total = votesForNode(voting, nodeId);
  const shown = voting.hidden ? mine : total;
  const remaining = Math.max(0, voting.votesPerPerson - votesUsedBy(voting, voter));
  if (!voting.active && shown === 0) return null;

  return (
    <div className="wb-vote-badge" onPointerDown={(e) => e.stopPropagation()}>
      {shown > 0 && (
        <span className="wb-vote-dots" title={voting.hidden ? `${mine} of your votes (hidden until shown)` : `${total} ${total === 1 ? 'vote' : 'votes'}`}>
          {Array.from({ length: Math.min(5, shown) }, (_, i) => (
            <span key={i} className="wb-vote-dot" />
          ))}
          <span className="wb-vote-num">{shown}</span>
        </span>
      )}
      {voting.active && canEdit && (
        <>
          <button
            type="button"
            className="wb-vote-btn"
            disabled={remaining <= 0}
            title={remaining > 0 ? 'Add a vote' : 'No votes left'}
            aria-label="Add a vote"
            onClick={(e) => {
              e.stopPropagation();
              onOp({ type: 'voting', action: 'vote', nodeId, voter });
            }}
          >
            +
          </button>
          {mine > 0 && (
            <button
              type="button"
              className="wb-vote-btn"
              title="Remove one of your votes"
              aria-label="Remove one of your votes"
              onClick={(e) => {
                e.stopPropagation();
                onOp({ type: 'voting', action: 'unvote', nodeId, voter });
              }}
            >
              −
            </button>
          )}
        </>
      )}
    </div>
  );
});

// ── Comment text with @name highlight ────────────────────────────────────────────────────────────────────────────

function CommentBody({ text }: { text: string }) {
  const parts = text.split(/(@[A-Za-z0-9][A-Za-z0-9._-]{0,39})/g);
  return (
    <p className="wb-comment-text">
      {parts.map((part, i) =>
        part.startsWith('@') ? (
          <span key={i} className="wb-mention">
            {part}
          </span>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </p>
  );
}

function formatWhen(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

// ── Pinned Comments Layer (inside canvas world) ──────────────────────────────────────────────────────────────────

export interface CommentsLayerProps {
  comments: BoardComment[];
  byId: Map<string, CanvasNode>;
  activeId: string | null;
  showResolved: boolean;
  onSelect(id: string | null): void;
}

export const CommentsPinsLayer = memo(function CommentsPinsLayer({
  comments,
  byId,
  activeId,
  showResolved,
  onSelect,
}: CommentsLayerProps) {
  const visible = comments.filter((c) => showResolved || !c.resolved || c.id === activeId);
  if (!visible.length) return null;

  return (
    <>
      {visible.map((c) => {
        const anchor = c.nodeId ? byId.get(c.nodeId) : undefined;
        const left = anchor ? anchor.x + anchor.width - 10 : c.x;
        const top = anchor ? anchor.y - 12 : c.y;
        const count = 1 + (c.replies?.length ?? 0);
        const active = c.id === activeId;
        return (
          <button
            key={c.id}
            type="button"
            className={`wb-comment-pin${c.resolved ? ' is-resolved' : ''}${active ? ' is-active' : ''}`}
            style={{ left, top }}
            title={`${c.author}: ${c.text}`}
            aria-label={`Comment by ${c.author}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(active ? null : c.id);
            }}
          >
            <Icon name="chat" size={12} />
            <span>{count}</span>
          </button>
        );
      })}
    </>
  );
});

// ── Active Comment Thread Popover (in screen space) ──────────────────────────────────────────────────────────────

export interface CommentThreadPopoverProps {
  comment: BoardComment;
  screenPos: { x: number; y: number };
  surfaceSize: { width: number; height: number };
  author: string;
  people: string[];
  canEdit: boolean;
  makeId(): string;
  onOp(op: BoardOp): void;
  onClose(): void;
}

export function CommentThreadPopover({
  comment,
  screenPos,
  surfaceSize,
  author,
  people,
  canEdit,
  makeId,
  onOp,
  onClose,
}: CommentThreadPopoverProps) {
  const [reply, setReply] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const mentionMatch = /(?:^|\s)@([A-Za-z0-9._-]*)$/.exec(reply);
  const suggestions = useMemo(() => {
    if (!mentionMatch) return [];
    const q = mentionMatch[1].toLowerCase();
    return people.filter((p) => p.toLowerCase().includes(q)).slice(0, 5);
  }, [mentionMatch, people]);

  const insertMention = (name: string) => {
    const clean = name.replace(/\s+/g, '');
    setReply((prev) => prev.replace(/@([A-Za-z0-9._-]*)$/, `@${clean} `));
    inputRef.current?.focus();
  };

  const sendReply = () => {
    const text = reply.trim();
    if (!text || !canEdit) return;
    onOp({
      type: 'comment',
      action: 'reply',
      id: comment.id,
      reply: { id: makeId(), author, createdAt: nowIso(), text },
    });
    setReply('');
  };

  const popW = 310;
  const left = Math.max(12, Math.min(surfaceSize.width - popW - 12, screenPos.x + 16));
  const top = Math.max(12, Math.min(surfaceSize.height - 320, screenPos.y - 12));

  return (
    <div
      className="wb-comment-popover"
      style={{ left, top }}
      role="dialog"
      aria-label="Comment thread"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="wb-comment-head">
        <div className="wb-comment-who">
          <strong>{comment.author}</strong>
          <span className="wb-comment-time">{formatWhen(comment.createdAt)}</span>
        </div>
        <div className="wb-comment-acts">
          {canEdit && (
            <button
              type="button"
              className="wb-pill-btn"
              onClick={() =>
                onOp({ type: 'comment', action: comment.resolved ? 'reopen' : 'resolve', id: comment.id })
              }
            >
              {comment.resolved ? 'Reopen' : 'Resolve'}
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              className="wb-icon-btn danger"
              title="Delete comment"
              aria-label="Delete comment"
              onClick={() => {
                onOp({ type: 'comment', action: 'delete', id: comment.id });
                onClose();
              }}
            >
              <Icon name="trash" size={13} />
            </button>
          )}
          <button type="button" className="wb-icon-btn" title="Close" aria-label="Close comment" onClick={onClose}>
            <Icon name="close" size={13} />
          </button>
        </div>
      </div>

      <div className="wb-comment-list">
        <div className="wb-comment-entry">
          <CommentBody text={comment.text} />
        </div>
        {(comment.replies ?? []).map((r) => (
          <div key={r.id} className="wb-comment-entry is-reply">
            <div className="wb-comment-who">
              <strong>{r.author}</strong>
              <span className="wb-comment-time">{formatWhen(r.createdAt)}</span>
            </div>
            <CommentBody text={r.text} />
          </div>
        ))}
      </div>

      {canEdit && (
        <div className="wb-comment-compose">
          {suggestions.length > 0 && (
            <div className="wb-mention-list" role="menu" aria-label="Mention a person">
              {suggestions.map((name) => (
                <button key={name} type="button" role="menuitem" className="wb-mention-opt" onClick={() => insertMention(name)}>
                  @{name.replace(/\s+/g, '')} <span>{name}</span>
                </button>
              ))}
            </div>
          )}
          <div className="wb-comment-input-row">
            <input
              ref={inputRef}
              type="text"
              value={reply}
              placeholder="Reply or @name…"
              aria-label="Write a reply"
              onChange={(e) => setReply(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (isEnterKey(e)) {
                  e.preventDefault();
                  sendReply();
                } else if (e.key === 'Escape') {
                  onClose();
                }
              }}
            />
            <button type="button" className="wb-pill-btn is-primary" disabled={!reply.trim()} onClick={sendReply}>
              Send
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
