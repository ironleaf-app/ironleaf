// SPDX-License-Identifier: AGPL-3.0-or-later
// Main-process IPC registrar for the Live Meeting Copilot (`copilot:analyze`).
// Runs instant local vault search (via OmniIndex or notes list) + deterministic offline signal
// spotting, and optionally enriches with Ironleaf Cloud `/api/v1/ai/meeting-copilot` on paid AI plans.
// What goes there passes the privacy gate first, as every job's words do (src/main/ai/jobs.ts `give`): a meeting whose
// note is closed to AI, or kept to models on this computer, is helped on this computer alone. It falls back cleanly when
// offline or on Community.

import {
  extractContextKeywords,
  matchVaultContext,
  mergeCopilotSignals,
  spotLiveSignals,
  type CopilotAnalyzeRequest,
  type CopilotAnalyzeResponse,
  type LiveActionSignal,
  type LiveCopilotSignals,
  type LiveDecisionSignal,
  type LiveFigureSignal,
  type LiveQuestionSignal,
  type LiveTranscriptTurn,
  type VaultContextCandidate,
} from '../../shared/live-copilot';
import type { LeftOut } from '../../shared/ai-jobs';
import { isPrivatePath } from '../../shared/private';
import type { Jobs } from '../ai/jobs';
import type { OmniIndex } from '../omni-index';

export type LiveCopilotIpcHandle = (channel: string, fn: (...args: any[]) => unknown) => void;

export interface LiveCopilotCloudConfig {
  /** The one door for jobs: what of the meeting may go, made safe to send. */
  give: Jobs['give'];
  /** Ironleaf Cloud API base URL (e.g. `https://api.ironleaf.com.au/api/v1` or origin). */
  apiBase(): string;
  /** Current bearer access token, or null when signed out. */
  getAccessToken(): Promise<string | null>;
  /** Registered device identifier header when present. */
  deviceId?(): string | undefined;
  /** Whether the active plan includes Ironleaf Cloud AI. */
  hasAi?(): boolean | Promise<boolean>;
  /** Optional fetch implementation (defaults to global fetch). */
  fetch?: typeof fetch;
}

export interface LiveCopilotNoteSnapshot {
  path: string;
  title: string;
  label?: string;
  tags?: string[];
  props?: Record<string, unknown>;
  content?: string;
}

export interface LiveCopilotIpcDeps {
  /** Unified OmniIndex getter for fast local vault context retrieval. */
  getOmniIndex?: () => OmniIndex | null;
  /** One note as it stands, for how much is still to do in it. */
  noteAt?: (path: string) => LiveCopilotNoteSnapshot | null;
  /** Every note, read only while the index isn't ready: it is too slow to do each time somebody speaks. */
  listNotes?: () => LiveCopilotNoteSnapshot[];
  /** Optional Ironleaf Cloud AI config for `/api/v1/ai/meeting-copilot` enrichment. */
  cloud?: LiveCopilotCloudConfig;
  /** How long between two questions to Ironleaf's own service about one meeting (30 seconds unless said). */
  cloudEveryMs?: number;
  /** Timeout (ms) for optional cloud enrichment so live UI never stalls (default 6000 ms). */
  cloudTimeoutMs?: number;
  /** Optional diagnostic logger. */
  log?: (message: string) => void;
}

const DEFAULT_CLOUD_TIMEOUT_MS = 6_000;
const MAX_TURNS = 80;
const MAX_TURN_CHARS = 1_200;

/** Resolves the Ironleaf Cloud `/api/v1/ai/meeting-copilot` URL cleanly from either an origin or `/api/v1` base. */
export function cloudCopilotEndpoint(apiBase: string): string {
  const base = String(apiBase ?? '').trim().replace(/\/+$/, '');
  if (!base) return '';
  return /\/api\/v1$/i.test(base) ? `${base}/ai/meeting-copilot` : `${base}/api/v1/ai/meeting-copilot`;
}

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function cleanStr(v: unknown, max = 300): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function cleanTurns(raw: unknown): LiveTranscriptTurn[] {
  if (!Array.isArray(raw)) return [];
  const out: LiveTranscriptTurn[] = [];
  for (const item of raw.slice(-MAX_TURNS)) {
    const o = asRecord(item);
    const text = cleanStr(o.text, MAX_TURN_CHARS);
    if (!text) continue;
    const at = typeof o.at === 'number' && Number.isFinite(o.at) && o.at >= 0 ? Math.round(o.at * 10) / 10 : 0;
    const who = cleanStr(o.who, 80) || undefined;
    const id = cleanStr(o.id, 80) || undefined;
    out.push({ ...(id ? { id } : {}), at, text, ...(who ? { who } : {}) });
  }
  return out;
}

function countOpenCounts(content: string | undefined): { openTasks: number; openRisks: number } {
  if (!content) return { openTasks: 0, openRisks: 0 };
  let openTasks = 0;
  let openRisks = 0;
  let inRiskSection = false;
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (/^#{1,6}\s+/.test(line)) {
      inRiskSection = /\brisks?\b/i.test(line);
      continue;
    }
    if (/^[-*+]\s*\[\s\]\s+\S/.test(line)) {
      openTasks++;
      if (inRiskSection || /\brisk\b/i.test(line)) openRisks++;
      continue;
    }
    if (inRiskSection && /^[-*+]\s+\S/.test(line) && !/^[-*+]\s*\[[xX]\]/.test(line)) {
      openRisks++;
    }
  }
  return { openTasks, openRisks };
}

function candidateKindFromProps(props?: Record<string, unknown>): VaultContextCandidate['kind'] {
  const raw = typeof props?.type === 'string' ? props.type.trim().toLowerCase() : '';
  if (raw === 'project') return 'project';
  if (raw === 'client') return 'client';
  if (raw === 'person') return 'person';
  if (raw === 'meeting') return 'meeting';
  return 'note';
}

function mapOmniKind(kind: string): VaultContextCandidate['kind'] | null {
  if (kind === 'project' || kind === 'client' || kind === 'person' || kind === 'meeting' || kind === 'task' || kind === 'note') {
    return kind;
  }
  return null;
}

function buildLocalVaultCandidates(recentText: string, notePath: string, deps: LiveCopilotIpcDeps): VaultContextCandidate[] {
  const byKey = new Map<string, VaultContextCandidate>();
  const omni = deps.getOmniIndex?.() ?? null;
  const ready = !!omni && omni.status().ready;
  const { terms, phrases } = extractContextKeywords(recentText);
  if (!terms.length) return [];

  if (ready) {
    const queries = [...phrases.slice(0, 3), terms.slice(0, 5).join(' '), ...terms.slice(0, 4)];
    const uniqueQueries = [...new Set(queries.map((q) => q.trim()).filter(Boolean))].slice(0, 6);
    for (const q of uniqueQueries) {
      const hits = omni.search(q, {
        kinds: ['project', 'client', 'note', 'person', 'meeting', 'task'],
        limit: 12,
      });
      for (const hit of hits) {
        const hitPath = hit.ref.path ? hit.ref.path.replace(/\\/g, '/') : undefined;
        if (hitPath && isPrivatePath(hitPath)) continue;
        if (hitPath && notePath && hitPath.toLowerCase() === notePath.toLowerCase()) continue;
        const kind = mapOmniKind(hit.ref.kind);
        if (!kind) continue;
        const key = hitPath ? `${kind}:${hitPath.toLowerCase()}` : `${kind}:${hit.title.toLowerCase()}`;
        const snap = hitPath ? deps.noteAt?.(hitPath) : undefined;
        const counts = snap?.content ? countOpenCounts(snap.content) : { openTasks: 0, openRisks: 0 };
        const existing = byKey.get(key);
        if (!existing || hit.score > (existing.baseScore ?? 0)) {
          byKey.set(key, {
            ...(hitPath ? { path: hitPath } : {}),
            ...(hit.ref.id ? { id: hit.ref.id } : {}),
            kind,
            title: hit.title,
            ...(hit.subtitle ? { subtitle: hit.subtitle } : {}),
            ...(hit.snippet ? { snippet: hit.snippet } : {}),
            ...(hit.tags?.length ? { tags: hit.tags } : {}),
            ...(counts.openTasks > 0 ? { openTasks: counts.openTasks } : {}),
            ...(counts.openRisks > 0 ? { openRisks: counts.openRisks } : {}),
            baseScore: hit.score,
          });
        }
      }
    }
  }

  for (const n of ready ? [] : (deps.listNotes?.() ?? [])) {
    const rel = n.path.replace(/\\/g, '/');
    if (!rel || isPrivatePath(rel)) continue;
    if (notePath && rel.toLowerCase() === notePath.toLowerCase()) continue;
    const kind = candidateKindFromProps(n.props);
    const key = `${kind}:${rel.toLowerCase()}`;
    if (byKey.has(key)) continue;
    const counts = countOpenCounts(n.content);
    const status = typeof n.props?.status === 'string' ? n.props.status.trim() : '';
    const client = typeof n.props?.client === 'string' ? n.props.client.trim() : '';
    const subtitle = [client, status].filter(Boolean).join(' · ') || undefined;
    byKey.set(key, {
      path: rel,
      kind,
      title: (n.label && n.label.trim()) || n.title,
      ...(subtitle ? { subtitle } : {}),
      ...(n.content ? { snippet: n.content.slice(0, 1200) } : {}),
      ...(n.tags?.length ? { tags: n.tags } : {}),
      ...(counts.openTasks > 0 ? { openTasks: counts.openTasks } : {}),
      ...(counts.openRisks > 0 ? { openRisks: counts.openRisks } : {}),
    });
  }

  return [...byKey.values()];
}

function parseCloudSignals(raw: unknown): Partial<LiveCopilotSignals> | null {
  const o = asRecord(raw);
  const decisions: LiveDecisionSignal[] = [];
  const actions: LiveActionSignal[] = [];
  const questions: LiveQuestionSignal[] = [];
  const figures: LiveFigureSignal[] = [];

  if (Array.isArray(o.decisions)) {
    for (let i = 0; i < Math.min(20, o.decisions.length); i++) {
      const item = o.decisions[i];
      const text = typeof item === 'string' ? cleanStr(item, 220) : cleanStr(asRecord(item).text, 220);
      if (!text) continue;
      const r = asRecord(item);
      decisions.push({
        id: cleanStr(r.id, 60) || `cloud-dec-${i}`,
        text,
        at: typeof r.at === 'number' && Number.isFinite(r.at) && r.at >= 0 ? r.at : 0,
        ...(cleanStr(r.who, 80) ? { who: cleanStr(r.who, 80) } : {}),
        source: 'cloud',
        confidence: typeof r.confidence === 'number' ? r.confidence : 0.92,
      });
    }
  }

  if (Array.isArray(o.actions)) {
    for (let i = 0; i < Math.min(25, o.actions.length); i++) {
      const r = asRecord(o.actions[i]);
      const text = cleanStr(r.text ?? r.what, 220);
      if (!text) continue;
      const owner = cleanStr(r.owner ?? r.who, 80) || undefined;
      const due = cleanStr(r.due, 60) || undefined;
      actions.push({
        id: cleanStr(r.id, 60) || `cloud-act-${i}`,
        text,
        ...(owner ? { owner } : {}),
        ...(due ? { due } : {}),
        at: typeof r.at === 'number' && Number.isFinite(r.at) && r.at >= 0 ? r.at : 0,
        source: 'cloud',
        confidence: typeof r.confidence === 'number' ? r.confidence : 0.92,
      });
    }
  }

  if (Array.isArray(o.questions)) {
    for (let i = 0; i < Math.min(20, o.questions.length); i++) {
      const item = o.questions[i];
      const text = typeof item === 'string' ? cleanStr(item, 220) : cleanStr(asRecord(item).text ?? asRecord(item).what, 220);
      if (!text) continue;
      const r = asRecord(item);
      questions.push({
        id: cleanStr(r.id, 60) || `cloud-q-${i}`,
        text,
        at: typeof r.at === 'number' && Number.isFinite(r.at) && r.at >= 0 ? r.at : 0,
        ...(cleanStr(r.who, 80) ? { who: cleanStr(r.who, 80) } : {}),
        source: 'cloud',
        confidence: typeof r.confidence === 'number' ? r.confidence : 0.9,
      });
    }
  }

  if (Array.isArray(o.figures)) {
    for (let i = 0; i < Math.min(20, o.figures.length); i++) {
      const r = asRecord(o.figures[i]);
      const value = cleanStr(r.value, 60);
      if (!value) continue;
      const kind = r.kind === 'percent' || r.kind === 'deadline' ? r.kind : 'amount';
      figures.push({
        id: cleanStr(r.id, 60) || `cloud-fig-${i}`,
        kind,
        value,
        context: cleanStr(r.context, 200) || value,
        at: typeof r.at === 'number' && Number.isFinite(r.at) && r.at >= 0 ? r.at : 0,
        source: 'cloud',
      });
    }
  }

  if (!decisions.length && !actions.length && !questions.length && !figures.length) return null;
  return { decisions, actions, questions, figures };
}

/** When each meeting was last asked about, so talk going on for an hour isn't sent every few seconds. */
const asked = new Map<string, number>();

async function fetchCloudEnrichment(
  notePath: string,
  turns: readonly LiveTranscriptTurn[],
  local: LiveCopilotSignals,
  vaultHits: readonly { title: string; kind: string; path?: string }[],
  deps: LiveCopilotIpcDeps,
): Promise<{ signals: Partial<LiveCopilotSignals> | null; left?: LeftOut } | null> {
  const cloud = deps.cloud;
  // With no note to ask the gate about, nobody can say the meeting may go.
  if (!cloud || !notePath) return null;
  const endpoint = cloudCopilotEndpoint(cloud.apiBase());
  if (!endpoint) return null;
  if (cloud.hasAi) {
    const allowed = await Promise.resolve(cloud.hasAi()).catch(() => false);
    if (!allowed) return null;
  }
  const token = await cloud.getAccessToken().catch(() => null);
  if (!token) return null;

  const recentTurns = turns.slice(-16);
  const totalChars = recentTurns.reduce((n, t) => n + t.text.length, 0);
  if (totalChars < 40) return null;

  const doFetch = cloud.fetch ?? globalThis.fetch;
  if (typeof doFetch !== 'function') return null;
  const now = Date.now();
  if (now - (asked.get(notePath) ?? 0) < (deps.cloudEveryMs ?? 30_000)) return null;
  asked.set(notePath, now);

  // Its words go turn by turn below, so the block a job would get stays empty.
  const { given, left } = cloud.give('live-meeting', [{ path: notePath, words: '', needed: true }], 'cloud');
  if (!given) return { signals: null, left: left() };
  const said = (words: string) => given.clean(words);
  const body = JSON.stringify({
    turns: recentTurns.map((t) => ({ at: t.at, ...(t.who ? { who: given.name(t.who) } : {}), text: said(t.text) })),
    existing: {
      decisions: local.decisions.map((d) => said(d.text)),
      actions: local.actions.map((a) => said(a.text)),
      questions: local.questions.map((q) => said(q.text)),
    },
    vaultHints: vaultHits.filter((h) => !!h.path && given.may(h.path)).slice(0, 5).map((h) => ({ title: given.name(h.title), kind: h.kind })),
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), deps.cloudTimeoutMs ?? DEFAULT_CLOUD_TIMEOUT_MS);
  try {
    const device = cloud.deviceId?.();
    const res = await doFetch(endpoint, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json',
        ...(device ? { 'x-ironleaf-device': device } : {}),
      },
      body,
      signal: controller.signal,
    });
    if (!res.ok) return { signals: null, left: left() };
    const parsed = await res.json().catch(() => null);
    return { signals: parseCloudSignals(parsed), left: left() };
  } catch (err) {
    deps.log?.(`Live copilot cloud enrichment skipped: ${err instanceof Error ? err.message : String(err)}`);
    return { signals: null, left: left() };
  } finally {
    clearTimeout(timeout);
  }
}

/** Runs instant offline spotting + local vault context search + optional Ironleaf Cloud AI enrichment. */
export async function analyzeMeetingCopilot(
  rawReq: unknown,
  deps: LiveCopilotIpcDeps,
): Promise<CopilotAnalyzeResponse> {
  const o = asRecord(rawReq) as Partial<CopilotAnalyzeRequest>;
  const notePath = typeof o.notePath === 'string' ? o.notePath.replace(/\\/g, '/').replace(/^\/+/, '').slice(0, 600) : '';
  const noteText = typeof o.noteText === 'string' ? o.noteText.slice(0, 40_000) : undefined;
  const turns = cleanTurns(o.turns);
  const attendees = Array.isArray(o.attendees)
    ? o.attendees.filter((a): a is string => typeof a === 'string' && !!a.trim()).map((a) => a.trim().slice(0, 80)).slice(0, 40)
    : undefined;
  const me = cleanStr(o.me, 80) || undefined;
  const vaultLimit =
    typeof o.vaultLimit === 'number' && Number.isFinite(o.vaultLimit)
      ? Math.max(1, Math.min(12, Math.round(o.vaultLimit)))
      : 5;

  const localSignals = spotLiveSignals(turns, {
    existingNoteText: noteText,
    alreadySpotted: o.alreadySpotted,
    attendees,
    me,
  });

  const recentText = turns
    .slice(-12)
    .map((t) => t.text)
    .join(' ')
    .slice(-2_000);

  const candidates = buildLocalVaultCandidates(recentText, notePath, deps);
  const vaultHits = matchVaultContext(recentText, candidates, {
    excludePath: notePath,
    limit: vaultLimit,
  });

  const cloud = await fetchCloudEnrichment(notePath, turns, localSignals, vaultHits, deps);
  const merged = cloud?.signals ? mergeCopilotSignals(localSignals, cloud.signals) : localSignals;

  return {
    decisions: merged.decisions,
    actions: merged.actions,
    questions: merged.questions,
    figures: merged.figures,
    vaultHits,
    usedCloud: !!cloud?.signals,
    ...(cloud?.left ? { left: cloud.left } : {}),
  };
}

/** Registers `copilot:analyze` on the main-process IPC router. */
export function registerLiveCopilotIpc(handle: LiveCopilotIpcHandle, deps: LiveCopilotIpcDeps): void {
  handle('copilot:analyze', async (req: unknown): Promise<CopilotAnalyzeResponse> => {
    return analyzeMeetingCopilot(req, deps);
  });
}
