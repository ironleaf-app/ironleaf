// SPDX-License-Identifier: AGPL-3.0-or-later
// Collapsible Enterprise 2030 Live Meeting Copilot drawer and shared live copilot state store.
// Runs instant offline signal spotting + local vault matching in <1 ms, seamlessly merging
// optional `window.nv.copilot.analyze` (OmniIndex + Ironleaf Cloud AI) enrichment when wired.

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  formatCopilotNoteLine,
  insertIntoMeetingNote,
  matchVaultContext,
  mergeCopilotSignals,
  spotLiveSignals,
  stabilizeTranscriptLines,
  type CopilotAnalyzeRequest,
  type CopilotAnalyzeResponse,
  type LiveActionSignal,
  type LiveCopilotSignals,
  type LiveDecisionSignal,
  type LiveQuestionSignal,
  type LiveTranscriptTurn,
  type VaultContextCandidate,
  type VaultContextHit,
} from '../../../shared/live-copilot';
import { parseSpeakerDisplay, shownWho } from '../../../shared/meeting-speakers';
import { isPrivatePath } from '../../../shared/private';
import { clockWords, isBusy, mergeTranscript } from '../../../shared/recorder';
import * as A from '../state/actions';
import { docs } from '../state/docs';
import { openEntity } from '../state/entityNav';
import { usePerson } from '../state/person';
import { jobFor, useRecorder } from '../state/recorder';
import { toast, useApp } from '../state/store';
import { Icon, type IconName } from './Icon';
import { speakerAvatarText } from './SpeakerNames';
import '../styles/phase6-copilot.css';

// ── Safe typed bridge accessor (works before and after Wave 2 preload / env.d.ts wiring) ──────────

interface CopilotBridge {
  analyze(req: CopilotAnalyzeRequest): Promise<CopilotAnalyzeResponse>;
}

function getCopilotBridge(): CopilotBridge | null {
  const nv = (window as unknown as { nv?: { copilot?: CopilotBridge } }).nv;
  return nv?.copilot && typeof nv.copilot.analyze === 'function' ? nv.copilot : null;
}

// ── Shared reactive copilot drawer & per-note state store ──────────────────────────────────────────

interface NoteCopilotUi {
  open: boolean;
  badgeCount: number;
  addedIds: string[];
  dismissedIds: string[];
  remote: CopilotAnalyzeResponse | null;
}

const DEFAULT_UI: NoteCopilotUi = {
  open: false,
  badgeCount: 0,
  addedIds: [],
  dismissedIds: [],
  remote: null,
};

const noteStates = new Map<string, NoteCopilotUi>();
const storeListeners = new Set<() => void>();

function emitStore(): void {
  for (const fn of storeListeners) fn();
}

function getNoteUi(notePath: string | null): NoteCopilotUi {
  if (!notePath) return DEFAULT_UI;
  return noteStates.get(notePath) ?? DEFAULT_UI;
}

function updateNoteUi(notePath: string, updater: (cur: NoteCopilotUi) => NoteCopilotUi): void {
  const cur = getNoteUi(notePath);
  const next = updater(cur);
  if (next === cur) return;
  noteStates.set(notePath, next);
  emitStore();
}

function subscribeStore(fn: () => void): () => void {
  storeListeners.add(fn);
  return () => storeListeners.delete(fn);
}

/** Whether the Live Meeting Copilot drawer is open for `notePath`. */
export function useCopilotOpen(notePath: string | null): boolean {
  return useSyncExternalStore(subscribeStore, () => getNoteUi(notePath).open);
}

/** Current live spotted items + vault hits badge count for `notePath`. */
export function useCopilotBadgeCount(notePath: string | null): number {
  return useSyncExternalStore(subscribeStore, () => getNoteUi(notePath).badgeCount);
}

export function setCopilotOpen(notePath: string, open: boolean): void {
  updateNoteUi(notePath, (cur) => (cur.open === open ? cur : { ...cur, open }));
}

export function toggleCopilot(notePath: string): void {
  updateNoteUi(notePath, (cur) => ({ ...cur, open: !cur.open }));
}

function markItemAdded(notePath: string, id: string): void {
  updateNoteUi(notePath, (cur) => (cur.addedIds.includes(id) ? cur : { ...cur, addedIds: [...cur.addedIds, id] }));
}

function markItemDismissed(notePath: string, id: string): void {
  updateNoteUi(notePath, (cur) =>
    cur.dismissedIds.includes(id) ? cur : { ...cur, dismissedIds: [...cur.dismissedIds, id] },
  );
}

// ── Shared live copilot monitor hook (keeps badge count and analysis fresh while recording) ───────

function vaultKindOfProps(props: Record<string, unknown> | undefined): VaultContextCandidate['kind'] {
  const raw = typeof props?.type === 'string' ? props.type.trim().toLowerCase() : '';
  if (raw === 'project') return 'project';
  if (raw === 'client') return 'client';
  if (raw === 'person') return 'person';
  if (raw === 'meeting') return 'meeting';
  return 'note';
}

export interface LiveCopilotData {
  active: boolean;
  paused: boolean;
  turns: LiveTranscriptTurn[];
  signals: LiveCopilotSignals;
  vaultHits: VaultContextHit[];
  usedCloud: boolean;
  analyzing: boolean;
  addedSet: Set<string>;
  dismissedSet: Set<string>;
  badgeCount: number;
}

export function useLiveCopilotMonitor(opts: {
  notePath: string | null;
  noteText?: string;
  attendees?: readonly string[];
  enabled: boolean;
}): LiveCopilotData {
  const { notePath, noteText, attendees, enabled } = opts;
  const rec = useRecorder();
  const me = usePerson();
  const notes = useApp((s) => s.notes);
  const ui = useSyncExternalStore(subscribeStore, () => getNoteUi(notePath));
  const [analyzing, setAnalyzing] = useState(false);

  const job = notePath ? jobFor(rec, notePath) : null;
  const active = isBusy(rec.live) && !!notePath && rec.live.note === notePath;
  const paused = active && rec.live.phase === 'paused';

  const turns = useMemo<LiveTranscriptTurn[]>(() => {
    if (!enabled || !job) return [];
    const raw = mergeTranscript(job.pieces);
    if (!raw.length) return [];
    const names = job.speakerView?.names ?? {};
    const mapped: LiveTranscriptTurn[] = raw.map((line) => ({
      at: line.at,
      text: line.text,
      who: shownWho(line.who, names, me ?? undefined),
    }));
    return stabilizeTranscriptLines(mapped);
  }, [enabled, job, me]);

  const localSignals = useMemo<LiveCopilotSignals>(() => {
    if (!enabled || !turns.length) {
      return { decisions: [], actions: [], questions: [], figures: [] };
    }
    return spotLiveSignals(turns, {
      existingNoteText: noteText,
      attendees,
      me: me ?? undefined,
    });
  }, [enabled, turns, noteText, attendees, me]);

  const localVaultHits = useMemo<VaultContextHit[]>(() => {
    if (!enabled || !turns.length) return [];
    const recentText = turns
      .slice(-10)
      .map((t) => t.text)
      .join(' ')
      .slice(-1_600);
    if (!recentText.trim()) return [];
    const candidates: VaultContextCandidate[] = [];
    for (const n of notes) {
      if (!n.path || isPrivatePath(n.path)) continue;
      if (notePath && n.path === notePath) continue;
      const status = typeof n.props?.status === 'string' ? n.props.status.trim() : '';
      const client = typeof n.props?.client === 'string' ? n.props.client.trim() : '';
      const subtitle = [client, status].filter(Boolean).join(' · ') || undefined;
      candidates.push({
        path: n.path,
        kind: vaultKindOfProps(n.props),
        title: n.label || n.title,
        ...(subtitle ? { subtitle } : {}),
        ...(n.tags?.length ? { tags: n.tags } : {}),
        ...(n.headings?.length ? { snippet: n.headings.join(' ') } : {}),
      });
    }
    return matchVaultContext(recentText, candidates, {
      excludePath: notePath ?? undefined,
      limit: 5,
    });
  }, [enabled, turns, notes, notePath]);

  // Debounced IPC enrichment via `window.nv.copilot.analyze` when available.
  const reqSeq = useRef(0);
  const transcriptFingerprint = useMemo(
    () => (turns.length ? `${turns.length}:${turns[turns.length - 1]?.text.length ?? 0}` : ''),
    [turns],
  );

  useEffect(() => {
    if (!enabled || !notePath || !turns.length) return;
    const bridge = getCopilotBridge();
    if (!bridge) return;
    const mySeq = ++reqSeq.current;
    const timer = window.setTimeout(() => {
      setAnalyzing(true);
      void bridge
        .analyze({
          notePath,
          noteText,
          turns: turns.slice(-40),
          attendees: attendees ? [...attendees] : undefined,
          me: me ?? undefined,
          vaultLimit: 5,
        })
        .then((res) => {
          if (reqSeq.current !== mySeq) return;
          updateNoteUi(notePath, (cur) => ({ ...cur, remote: res }));
        })
        .catch(() => undefined)
        .finally(() => {
          if (reqSeq.current === mySeq) setAnalyzing(false);
        });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [enabled, notePath, transcriptFingerprint, noteText, attendees, me, turns]);

  const signals = useMemo<LiveCopilotSignals>(() => {
    if (!ui.remote) return localSignals;
    return mergeCopilotSignals(localSignals, ui.remote);
  }, [localSignals, ui.remote]);

  const vaultHits = useMemo<VaultContextHit[]>(() => {
    if (ui.remote?.vaultHits?.length) return ui.remote.vaultHits;
    return localVaultHits;
  }, [ui.remote, localVaultHits]);

  const addedSet = useMemo(() => new Set(ui.addedIds), [ui.addedIds]);
  const dismissedSet = useMemo(() => new Set(ui.dismissedIds), [ui.dismissedIds]);

  const badgeCount = useMemo(() => {
    const visibleDecisions = signals.decisions.filter((d) => !dismissedSet.has(d.id) && !addedSet.has(d.id)).length;
    const visibleActions = signals.actions.filter((a) => !dismissedSet.has(a.id) && !addedSet.has(a.id)).length;
    const visibleQuestions = signals.questions.filter((q) => !dismissedSet.has(q.id) && !addedSet.has(q.id)).length;
    return visibleDecisions + visibleActions + visibleQuestions + vaultHits.length;
  }, [signals, vaultHits, dismissedSet, addedSet]);

  useEffect(() => {
    if (!enabled || !notePath) return;
    updateNoteUi(notePath, (cur) => (cur.badgeCount === badgeCount ? cur : { ...cur, badgeCount }));
  }, [enabled, notePath, badgeCount]);

  return {
    active,
    paused,
    turns,
    signals,
    vaultHits,
    usedCloud: ui.remote?.usedCloud === true,
    analyzing,
    addedSet,
    dismissedSet,
    badgeCount,
  };
}

// ── Note insertion helper ──────────────────────────────────────────────────────────────────────────

async function appendLineToNote(notePath: string, heading: string, line: string): Promise<boolean> {
  await docs.acquire(notePath);
  try {
    const current = docs.text(notePath);
    if (current === undefined) return false;
    const next = insertIntoMeetingNote(current, heading, line);
    if (next === current) return true;
    docs.update(notePath, next, 'copilot');
    await docs.flush(notePath);
    return true;
  } finally {
    docs.release(notePath);
  }
}

function vaultIconFor(kind: VaultContextHit['kind']): IconName {
  if (kind === 'project') return 'layers';
  if (kind === 'client') return 'briefcase';
  if (kind === 'person') return 'person';
  if (kind === 'task') return 'task';
  if (kind === 'meeting') return 'calendar';
  return 'notes';
}

type CopilotTab = 'all' | 'spotted' | 'vault' | 'transcript';

export function LiveMeetingCopilot({
  notePath,
  canEdit,
  noteText,
  attendees,
}: {
  notePath: string;
  canEdit: boolean;
  noteText?: string;
  attendees?: readonly string[];
}) {
  const open = useCopilotOpen(notePath);
  const data = useLiveCopilotMonitor({ notePath, noteText, attendees, enabled: true });
  const [tab, setTab] = useState<CopilotTab>('all');
  const [query, setQuery] = useState('');
  const txListRef = useRef<HTMLOListElement | null>(null);
  const userScrolled = useRef(false);

  // Close drawer on Escape when open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCopilotOpen(notePath, false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, notePath]);

  // Smooth auto-scroll on live transcript inside the drawer when user is at the bottom.
  useEffect(() => {
    const el = txListRef.current;
    if (!el || userScrolled.current || query.trim()) return;
    el.scrollTop = el.scrollHeight;
  }, [data.turns.length, query]);

  if (!open) return null;

  const decisions = data.signals.decisions.filter((d) => !data.dismissedSet.has(d.id));
  const actions = data.signals.actions.filter((a) => !data.dismissedSet.has(a.id));
  const questions = data.signals.questions.filter((q) => !data.dismissedSet.has(q.id));
  const figures = data.signals.figures;
  const spottedTotal = decisions.length + actions.length + questions.length;

  const filteredTurns = query.trim()
    ? data.turns.filter((t) => {
        const q = query.trim().toLowerCase();
        return t.text.toLowerCase().includes(q) || (t.who?.toLowerCase().includes(q) ?? false);
      })
    : data.turns;

  const handleAddDecision = async (item: LiveDecisionSignal) => {
    if (!canEdit) return;
    const { heading, line } = formatCopilotNoteLine({ kind: 'decision', text: item.text });
    const ok = await appendLineToNote(notePath, heading, line);
    if (ok) {
      markItemAdded(notePath, item.id);
      toast('Decision added to note.');
    }
  };

  const handleAddAction = async (item: LiveActionSignal) => {
    if (!canEdit) return;
    const { heading, line } = formatCopilotNoteLine({
      kind: 'action',
      text: item.text,
      owner: item.owner,
      due: item.due,
    });
    const ok = await appendLineToNote(notePath, heading, line);
    if (ok) {
      markItemAdded(notePath, item.id);
      toast('Action added to note.');
    }
  };

  const handleAddQuestion = async (item: LiveQuestionSignal) => {
    if (!canEdit) return;
    const { heading, line } = formatCopilotNoteLine({ kind: 'question', text: item.text });
    const ok = await appendLineToNote(notePath, heading, line);
    if (ok) {
      markItemAdded(notePath, item.id);
      toast('Question added to note.');
    }
  };

  const handleQuoteTurn = async (turn: LiveTranscriptTurn, key: string) => {
    if (!canEdit) return;
    const { heading, line } = formatCopilotNoteLine({
      kind: 'quote',
      text: turn.text,
      at: turn.at,
      who: turn.who,
    });
    const ok = await appendLineToNote(notePath, heading, line);
    if (ok) {
      markItemAdded(notePath, key);
      toast('Quote added to note.');
    }
  };

  const handleOpenVaultHit = (hit: VaultContextHit) => {
    if (hit.path) {
      A.openPath(hit.path, { where: 'beside' });
      return;
    }
    openEntity(
      {
        kind: hit.kind,
        title: hit.title,
        ...(hit.id ? { id: hit.id } : {}),
        ...(hit.kind === 'person' ? { name: hit.title } : {}),
      },
      { where: 'beside' },
    );
  };

  const showSpotted = tab === 'all' || tab === 'spotted';
  const showVault = tab === 'all' || tab === 'vault';
  const showTranscript = tab === 'all' || tab === 'transcript';

  return (
    <aside className="p6-copilot" aria-label="Live meeting copilot">
      <header className="p6-copilot-head">
        <div className="p6-copilot-title-group">
          <span className="p6-copilot-icon" aria-hidden="true">
            <Icon name="sparkle" size={14} />
          </span>
          <div className="p6-copilot-title-wrap">
            <h2 className="p6-copilot-title">Live copilot</h2>
            <span className="p6-copilot-sub">
              {data.active && (
                <span className={`p6-live-indicator${data.paused ? ' is-paused' : ''}`}>
                  <span className="p6-live-dot" aria-hidden="true" />
                  <span>{data.paused ? 'Paused' : 'Live'}</span>
                </span>
              )}
              <span>
                {data.analyzing ? 'Updating insights…' : (data.turns.length === 1 ? '1 turn captured' : `${data.turns.length} turns captured`)}
              </span>
            </span>
          </div>
        </div>
        <div className="p6-copilot-head-acts">
          <span className={`p6-copilot-mode${data.usedCloud ? ' is-cloud' : ''}`}>
            {data.usedCloud ? 'Cloud' : 'On device'}
          </span>
          <button
            type="button"
            className="iconbtn"
            aria-label="Close live copilot"
            title="Close live copilot"
            onClick={() => setCopilotOpen(notePath, false)}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      </header>

      <nav className="p6-copilot-tabs" aria-label="Copilot sections">
        <button
          type="button"
          className={`p6-copilot-tab${tab === 'all' ? ' is-active' : ''}`}
          aria-pressed={tab === 'all'}
          onClick={() => setTab('all')}
        >
          <span>All</span>
        </button>
        <button
          type="button"
          className={`p6-copilot-tab${tab === 'spotted' ? ' is-active' : ''}`}
          aria-pressed={tab === 'spotted'}
          onClick={() => setTab('spotted')}
        >
          <span>Spotted</span>
          {spottedTotal > 0 && <span className="p6-copilot-tab-n">{spottedTotal}</span>}
        </button>
        <button
          type="button"
          className={`p6-copilot-tab${tab === 'vault' ? ' is-active' : ''}`}
          aria-pressed={tab === 'vault'}
          onClick={() => setTab('vault')}
        >
          <span>Vault</span>
          {data.vaultHits.length > 0 && <span className="p6-copilot-tab-n">{data.vaultHits.length}</span>}
        </button>
        <button
          type="button"
          className={`p6-copilot-tab${tab === 'transcript' ? ' is-active' : ''}`}
          aria-pressed={tab === 'transcript'}
          onClick={() => setTab('transcript')}
        >
          <span>Transcript</span>
          {data.turns.length > 0 && <span className="p6-copilot-tab-n">{data.turns.length}</span>}
        </button>
      </nav>

      <div className="p6-copilot-scroll">
        {showSpotted && (
          <section className="p6-section" aria-label="Spotted in this call">
            <div className="p6-section-head">
              <h3 className="p6-section-title">Spotted in this call</h3>
              {spottedTotal > 0 && <span className="p6-section-count">{spottedTotal}</span>}
            </div>

            {spottedTotal === 0 && figures.length === 0 ? (
              <p className="p6-empty">No decisions, actions, or open questions spotted yet.</p>
            ) : (
              <>
                {decisions.length > 0 && (
                  <div className="p6-signal-group">
                    <span className="p6-group-label">
                      <span className="p6-kind-dot is-decision" aria-hidden="true" />
                      <span>Decisions</span>
                    </span>
                    {decisions.map((item) => {
                      const added = data.addedSet.has(item.id);
                      return (
                        <article key={item.id} className="p6-card is-decision">
                          <div className="p6-card-top">
                            <p className="p6-card-text">{item.text}</p>
                            <button
                              type="button"
                              className="p6-dismiss"
                              aria-label="Dismiss decision"
                              title="Dismiss"
                              onClick={() => markItemDismissed(notePath, item.id)}
                            >
                              <Icon name="close" size={12} />
                            </button>
                          </div>
                          <div className="p6-card-foot">
                            <span className="p6-card-meta">
                              <span className="p6-meta-chip">{clockWords(item.at * 1000)}</span>
                              {item.who && <span className="p6-meta-chip">{item.who}</span>}
                            </span>
                            {canEdit && (
                              <button
                                type="button"
                                className={`p6-add-btn${added ? ' is-added' : ''}`}
                                disabled={added}
                                onClick={() => void handleAddDecision(item)}
                              >
                                <Icon name={added ? 'check' : 'plus'} size={12} />
                                <span>{added ? 'Added' : 'Add to note'}</span>
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}

                {actions.length > 0 && (
                  <div className="p6-signal-group">
                    <span className="p6-group-label">
                      <span className="p6-kind-dot is-action" aria-hidden="true" />
                      <span>Actions</span>
                    </span>
                    {actions.map((item) => {
                      const added = data.addedSet.has(item.id);
                      return (
                        <article key={item.id} className="p6-card is-action">
                          <div className="p6-card-top">
                            <p className="p6-card-text">{item.text}</p>
                            <button
                              type="button"
                              className="p6-dismiss"
                              aria-label="Dismiss action"
                              title="Dismiss"
                              onClick={() => markItemDismissed(notePath, item.id)}
                            >
                              <Icon name="close" size={12} />
                            </button>
                          </div>
                          <div className="p6-card-foot">
                            <span className="p6-card-meta">
                              {item.owner && <span className="p6-meta-chip is-owner">{item.owner}</span>}
                              {item.due && <span className="p6-meta-chip is-due">{item.due}</span>}
                              <span className="p6-meta-chip">{clockWords(item.at * 1000)}</span>
                            </span>
                            {canEdit && (
                              <button
                                type="button"
                                className={`p6-add-btn${added ? ' is-added' : ''}`}
                                disabled={added}
                                onClick={() => void handleAddAction(item)}
                              >
                                <Icon name={added ? 'check' : 'plus'} size={12} />
                                <span>{added ? 'Added' : 'Add to note'}</span>
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}

                {questions.length > 0 && (
                  <div className="p6-signal-group">
                    <span className="p6-group-label">
                      <span className="p6-kind-dot is-question" aria-hidden="true" />
                      <span>Open questions</span>
                    </span>
                    {questions.map((item) => {
                      const added = data.addedSet.has(item.id);
                      return (
                        <article key={item.id} className="p6-card is-question">
                          <div className="p6-card-top">
                            <p className="p6-card-text">{item.text}</p>
                            <button
                              type="button"
                              className="p6-dismiss"
                              aria-label="Dismiss question"
                              title="Dismiss"
                              onClick={() => markItemDismissed(notePath, item.id)}
                            >
                              <Icon name="close" size={12} />
                            </button>
                          </div>
                          <div className="p6-card-foot">
                            <span className="p6-card-meta">
                              <span className="p6-meta-chip">{clockWords(item.at * 1000)}</span>
                              {item.who && <span className="p6-meta-chip">{item.who}</span>}
                            </span>
                            {canEdit && (
                              <button
                                type="button"
                                className={`p6-add-btn${added ? ' is-added' : ''}`}
                                disabled={added}
                                onClick={() => void handleAddQuestion(item)}
                              >
                                <Icon name={added ? 'check' : 'plus'} size={12} />
                                <span>{added ? 'Added' : 'Add to note'}</span>
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}

                {figures.length > 0 && (
                  <div className="p6-signal-group">
                    <span className="p6-group-label">Key figures and dates</span>
                    <div className="p6-figures">
                      {figures.slice(0, 8).map((fig) => (
                        <span key={fig.id} className="p6-figure-chip" title={fig.context}>
                          {fig.value}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {showVault && (
          <section className="p6-section" aria-label="From your vault">
            <div className="p6-section-head">
              <h3 className="p6-section-title">From your vault</h3>
              {data.vaultHits.length > 0 && <span className="p6-section-count">{data.vaultHits.length}</span>}
            </div>
            {data.vaultHits.length === 0 ? (
              <p className="p6-empty">Related notes, projects, clients, and open tasks appear here as they come up.</p>
            ) : (
              <div className="p6-vault-list">
                {data.vaultHits.map((hit) => (
                  <button
                    key={hit.id}
                    type="button"
                    className="p6-vault-card"
                    title={`Open ${hit.title} beside this meeting`}
                    onClick={() => handleOpenVaultHit(hit)}
                  >
                    <span className="p6-vault-icon" aria-hidden="true">
                      <Icon name={vaultIconFor(hit.kind)} size={14} />
                    </span>
                    <span className="p6-vault-body">
                      <span className="p6-vault-title-row">
                        <span className="p6-vault-title">{hit.title}</span>
                        <span className="p6-vault-open-hint">Open beside</span>
                      </span>
                      <span className="p6-vault-reason">{hit.reason}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {showTranscript && (
          <section className="p6-section" aria-label="Live transcript">
            <div className="p6-section-head">
              <h3 className="p6-section-title">Live transcript</h3>
              {data.turns.length > 0 && <span className="p6-section-count">{data.turns.length}</span>}
            </div>
            {data.turns.length > 0 && (
              <label className="p6-tx-search">
                <Icon name="search" size={13} />
                <input
                  type="search"
                  value={query}
                  placeholder="Filter transcript…"
                  aria-label="Filter live transcript"
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
            )}
            {filteredTurns.length === 0 ? (
              <p className="p6-empty">
                {data.turns.length > 0 ? 'No transcript lines match this filter.' : 'Spoken turns appear here as people talk.'}
              </p>
            ) : (
              <ol
                ref={txListRef}
                className="p6-tx-list"
                onScroll={(e) => {
                  const el = e.currentTarget;
                  userScrolled.current = el.scrollHeight - el.scrollTop - el.clientHeight > 28;
                }}
              >
                {filteredTurns.map((turn, idx) => {
                  const key = turn.id ?? `tx-${turn.at}-${idx}`;
                  const quoted = data.addedSet.has(key);
                  const rawId = turn.who ? parseSpeakerDisplay(turn.who) : null;
                  const speakerText = turn.who || (rawId ? rawId : '');
                  return (
                    <li key={key} className="p6-tx-row">
                      <div className="p6-tx-row-head">
                        <span className="p6-tx-who-wrap">
                          <span className="p6-caption-time">{clockWords(turn.at * 1000)}</span>
                          {speakerText && (
                            <span className="p6-caption-who">
                              <span className="p6-caption-ava" aria-hidden="true">
                                {speakerAvatarText(speakerText)}
                              </span>
                              <span>{speakerText}</span>
                            </span>
                          )}
                        </span>
                        {canEdit && (
                          <button
                            type="button"
                            className={`p6-add-btn${quoted ? ' is-added' : ''}`}
                            disabled={quoted}
                            onClick={() => void handleQuoteTurn(turn, key)}
                          >
                            <Icon name={quoted ? 'check' : 'quote'} size={12} />
                            <span>{quoted ? 'Quoted' : 'Quote into note'}</span>
                          </button>
                        )}
                      </div>
                      <p className="p6-tx-text">{turn.text}</p>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        )}
      </div>
    </aside>
  );
}
