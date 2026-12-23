// SPDX-License-Identifier: AGPL-3.0-or-later
// Real-time word-by-word streaming transcript stabiliser, zero-latency offline meeting signal
// spotter (decisions, actions with owner & due hints, open questions, key figures/dates),
// vault context matcher, cloud copilot merger, and note-insertion helpers.
// Pure module: no DOM, no Electron, safe across main, renderer, and Node tests.

import { stamp } from './recorder';

export interface LiveTranscriptTurn {
  id?: string;
  /** Seconds into the recording. */
  at: number;
  /** Stabilised transcript text for this turn. */
  text: string;
  /** Speaker display label or voice id when known. */
  who?: string;
}

export interface StreamingMergeResult {
  /** Updated ordered transcript turns after overlap deduplication. */
  turns: LiveTranscriptTurn[];
  /** Newly added words from this chunk for word-by-word animated reveal. */
  freshWords: string[];
  /** Number of overlapping boundary words deduplicated against the previous tail. */
  overlapCount: number;
  /** Index inside `turns` that received the fresh words (-1 if chunk was empty/duplicate). */
  updatedIndex: number;
}

export type CopilotSignalKind = 'decision' | 'action' | 'question' | 'figure';

export interface LiveDecisionSignal {
  id: string;
  text: string;
  at: number;
  who?: string;
  source: 'local' | 'cloud';
  confidence?: number;
}

export interface LiveActionSignal {
  id: string;
  text: string;
  owner?: string;
  due?: string;
  at: number;
  who?: string;
  source: 'local' | 'cloud';
  confidence?: number;
}

export interface LiveQuestionSignal {
  id: string;
  text: string;
  at: number;
  who?: string;
  source: 'local' | 'cloud';
  confidence?: number;
}

export interface LiveFigureSignal {
  id: string;
  kind: 'amount' | 'percent' | 'deadline';
  value: string;
  context: string;
  at: number;
  who?: string;
  source: 'local' | 'cloud';
}

export interface LiveCopilotSignals {
  decisions: LiveDecisionSignal[];
  actions: LiveActionSignal[];
  questions: LiveQuestionSignal[];
  figures: LiveFigureSignal[];
}

export interface VaultContextCandidate {
  path?: string;
  id?: string;
  kind: 'note' | 'project' | 'client' | 'person' | 'meeting' | 'task';
  title: string;
  subtitle?: string;
  snippet?: string;
  tags?: string[];
  openTasks?: number;
  openRisks?: number;
  baseScore?: number;
}

export interface VaultContextHit {
  id: string;
  kind: VaultContextCandidate['kind'];
  path?: string;
  title: string;
  subtitle?: string;
  reason: string;
  matchedTerms: string[];
  openTasks?: number;
  openRisks?: number;
  score: number;
}

export interface CopilotAnalyzeRequest {
  notePath: string;
  noteText?: string;
  turns: LiveTranscriptTurn[];
  alreadySpotted?: Partial<LiveCopilotSignals>;
  attendees?: string[];
  me?: string;
  vaultLimit?: number;
}

export interface CopilotAnalyzeResponse {
  decisions: LiveDecisionSignal[];
  actions: LiveActionSignal[];
  questions: LiveQuestionSignal[];
  figures: LiveFigureSignal[];
  vaultHits: VaultContextHit[];
  usedCloud?: boolean;
}

export interface SpotSignalsOptions {
  existingNoteText?: string;
  alreadySpotted?: Partial<LiveCopilotSignals>;
  attendees?: readonly string[];
  me?: string;
}

export interface MatchVaultOptions {
  excludePath?: string;
  limit?: number;
}

// ── Shared normalisation helpers ───────────────────────────────────────────────────────────────────

const collapseSpaces = (raw: string): string => String(raw ?? '').replace(/\s+/g, ' ').trim();

const normWord = (word: string): string =>
  String(word ?? '')
    .replace(/[’']/g, "'")
    .toLowerCase()
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');

const normSentence = (text: string): string =>
  collapseSpaces(text)
    .replace(/[’']/g, "'")
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function capFirst(text: string): string {
  const s = collapseSpaces(text);
  if (!s) return '';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function stableId(prefix: string, seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${prefix}-${(h >>> 0).toString(36)}`;
}

function sameSpeakerName(a?: string, b?: string): boolean {
  const x = collapseSpaces(a ?? '').toLowerCase();
  const y = collapseSpaces(b ?? '').toLowerCase();
  if (!x && !y) return true;
  if (!x || !y) return false;
  return x === y;
}

// ── 1. Incremental Word-by-Word Caption Stabiliser ─────────────────────────────────────────────────

const MAX_OVERLAP_WINDOW = 24;
const SAME_TURN_GAP_SEC = 18;
const MAX_MERGED_TURN_CHARS = 260;

/**
 * Merges a newly arriving 3.5-second streaming transcription chunk onto existing turns without
 * duplicating overlapping tail words. Returns updated turns plus the exact `freshWords` list so
 * the caption strip can animate newly arrived words smoothly.
 */
export function mergeStreamingChunk(
  existingLines: readonly LiveTranscriptTurn[],
  newText: string,
  atSec: number,
  speaker?: string,
): StreamingMergeResult {
  const turns = existingLines.map((t) => ({ ...t }));
  const cleanText = collapseSpaces(newText);
  const cleanSpeaker = collapseSpaces(speaker ?? '') || undefined;
  const safeAt = Number.isFinite(atSec) && atSec >= 0 ? Math.round(atSec * 10) / 10 : 0;

  if (!cleanText) {
    return { turns, freshWords: [], overlapCount: 0, updatedIndex: -1 };
  }

  const newWords = cleanText.split(' ').filter(Boolean);
  if (!newWords.length) {
    return { turns, freshWords: [], overlapCount: 0, updatedIndex: -1 };
  }

  const prev = turns.length ? turns[turns.length - 1] : null;
  let overlapCount = 0;

  if (prev) {
    const prevNormFull = normSentence(prev.text);
    const newNormFull = normSentence(cleanText);
    // Exact duplicate chunk or suffix already present on the tail of the previous turn.
    if (newNormFull && (prevNormFull === newNormFull || prevNormFull.endsWith(` ${newNormFull}`))) {
      return { turns, freshWords: [], overlapCount: newWords.length, updatedIndex: -1 };
    }

    const prevWords = collapseSpaces(prev.text).split(' ').filter(Boolean);
    const prevNorm = prevWords.map(normWord);
    const newNorm = newWords.map(normWord);
    const maxK = Math.min(prevNorm.length, newNorm.length, MAX_OVERLAP_WINDOW);

    // Primary check: strict longest suffix of prev matching prefix of new chunk.
    for (let k = maxK; k >= 1; k--) {
      let matched = true;
      for (let i = 0; i < k; i++) {
        const a = prevNorm[prevNorm.length - k + i];
        const b = newNorm[i];
        if (!a || !b || a !== b) {
          matched = false;
          break;
        }
      }
      if (matched) {
        overlapCount = k;
        break;
      }
    }

    // Secondary check: if a stray leading syllable preceded an overlap of >= 3 words,
    // drop the stray prefix + overlap so overlapping 3.5s audio edges never stutter.
    if (overlapCount === 0 && newNorm.length >= 4 && prevNorm.length >= 3) {
      const maxShift = Math.min(prevNorm.length, newNorm.length - 1, MAX_OVERLAP_WINDOW);
      for (let k = maxShift; k >= 3; k--) {
        let matched = true;
        for (let i = 0; i < k; i++) {
          const a = prevNorm[prevNorm.length - k + i];
          const b = newNorm[i + 1];
          if (!a || !b || a !== b) {
            matched = false;
            break;
          }
        }
        if (matched) {
          overlapCount = k + 1;
          break;
        }
      }
    }
  }

  const freshWords = newWords.slice(overlapCount);
  if (!freshWords.length) {
    return { turns, freshWords: [], overlapCount, updatedIndex: -1 };
  }

  const freshText = freshWords.join(' ');
  const canAppendToPrev =
    !!prev &&
    sameSpeakerName(prev.who, cleanSpeaker) &&
    safeAt - prev.at <= SAME_TURN_GAP_SEC &&
    (overlapCount > 0 || prev.text.length + 1 + freshText.length <= MAX_MERGED_TURN_CHARS);

  if (canAppendToPrev && prev) {
    // When joining mid-sentence after an overlap, trim a trailing period/comma only if it was an ellipsis.
    const base = prev.text.replace(/\.\.\.$/, '').trimEnd();
    prev.text = `${base} ${freshText}`.replace(/\s+/g, ' ').trim();
    if (!prev.who && cleanSpeaker) prev.who = cleanSpeaker;
    return {
      turns,
      freshWords,
      overlapCount,
      updatedIndex: turns.length - 1,
    };
  }

  const nextTurn: LiveTranscriptTurn = {
    id: stableId('turn', `${safeAt}:${cleanSpeaker ?? ''}:${turns.length}:${freshText.slice(0, 40)}`),
    at: safeAt,
    text: freshText,
    ...(cleanSpeaker ? { who: cleanSpeaker } : {}),
  };
  turns.push(nextTurn);
  return {
    turns,
    freshWords,
    overlapCount,
    updatedIndex: turns.length - 1,
  };
}

/** Runs `mergeStreamingChunk` across raw ordered transcript chunks to produce overlap-free turns. */
export function stabilizeTranscriptLines(rawLines: readonly LiveTranscriptTurn[]): LiveTranscriptTurn[] {
  let acc: LiveTranscriptTurn[] = [];
  for (const line of rawLines) {
    if (!line || !collapseSpaces(line.text)) continue;
    acc = mergeStreamingChunk(acc, line.text, line.at, line.who).turns;
  }
  return acc;
}

/** Extracts the trailing context words from recent turns for `X-Transcript-Tail`. */
export function tailWordsOf(turns: readonly LiveTranscriptTurn[], maxChars = 180): string {
  const joined = turns
    .slice(-4)
    .map((t) => collapseSpaces(t.text))
    .filter(Boolean)
    .join(' ');
  if (joined.length <= maxChars) return joined;
  const cut = joined.slice(joined.length - maxChars);
  const firstSpace = cut.indexOf(' ');
  return (firstSpace > 0 && firstSpace < 24 ? cut.slice(firstSpace + 1) : cut).trim();
}

// ── 2. Instant Zero-Latency Deterministic Meeting Spotter ──────────────────────────────────────────

const LEAD_FILLER_RE =
  /^(?:(?:okay|ok|alright|so|yeah|yes|well|um+|uh+|right|great|cool|sure|look|listen|actually|basically|honestly)[,:\s]+)+/i;

const SIGNAL_STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'to', 'of', 'in', 'on', 'at', 'for', 'with', 'by', 'from',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'we', 'i', 'you', 'they', 'it', 'that', 'this',
  'will', 'would', 'should', 'could', 'can', 'let', 'lets', 'just', 'so', 'yeah', 'okay', 'ok',
  'need', 'going', 'make', 'sure', 'have', 'has', 'had', 'do', 'does', 'did',
  'll', 're', 've', 'im', 'ill', 'weve', 'thats', 'dont', 'wont', 'cant',
]);

function signalKey(text: string): string {
  const cleaned = normSentence(text.replace(LEAD_FILLER_RE, ''));
  return cleaned;
}

function signalWordSet(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of signalKey(text).split(' ')) {
    if (w.length >= 2 && !SIGNAL_STOP_WORDS.has(w)) out.add(w);
  }
  return out;
}

function isNearDuplicate(candidate: string, existingKeys: readonly string[], existingSets: readonly Set<string>[]): boolean {
  const key = signalKey(candidate);
  if (!key) return true;
  for (const k of existingKeys) {
    if (k === key || (k.length >= 12 && (k.includes(key) || key.includes(k)))) return true;
  }
  const candSet = signalWordSet(candidate);
  if (candSet.size < 2) return false;
  for (const s of existingSets) {
    if (s.size < 2) continue;
    let shared = 0;
    for (const w of candSet) if (s.has(w)) shared++;
    const union = candSet.size + s.size - shared;
    if (union > 0 && shared / union >= 0.72) return true;
  }
  return false;
}

function splitClauses(text: string): string[] {
  const normalized = collapseSpaces(text);
  if (!normalized) return [];
  const raw = normalized.match(/[^.!?;\n]+[.!?]?/g) ?? [normalized];
  return raw.map((c) => collapseSpaces(c)).filter((c) => c.length >= 4);
}

function cleanClause(raw: string): string {
  return capFirst(
    collapseSpaces(raw)
      .replace(LEAD_FILLER_RE, '')
      .replace(/^(?:action\s+item|next\s+step|follow[\s-]up|decision|open\s+question)\s*[:,-]\s*/i, '')
      .replace(/[.]+$/, '')
      .slice(0, 200),
  );
}

const DECISION_PATTERNS: readonly RegExp[] = [
  /\b(?:we(?:'ve|\s+have)?\s+)?(?:agreed|decided|confirmed|approved|settled|aligned|locked\s+in|signed\s+off|committed)\b/i,
  /\blet(?:'s|\s+us)\s+(?:go\s+with|lock\s+in|proceed\s+with|move\s+forward\s+with|stick\s+with|use|ship|launch|keep|drop|switch\s+to|run\s+with)\b/i,
  /\b(?:the\s+)?decision\s+(?:is|was)\b/i,
  /\bfinal\s+call\s*(?:is|:)\b/i,
  /\bwe(?:'ll|\s+will)\s+(?:go\s+with|proceed\s+with|adopt|stick\s+with|keep|use)\b/i,
];

const ACTION_VERBS =
  '(?:send|share|follow\\s+up|check|update|prepare|draft|review|book|schedule|call|email|ping|chase|confirm|fix|ship|upload|create|put\\s+together|sort\\s+out|set\\s+up|get\\s+back|circulate|deliver|finish|complete|raise|submit|handle|own|lead|take\\s+care\\s+of|organise|organize|finalise|finalize|write\\s+up|pull\\s+together)';

const SELF_ACTION_RE = new RegExp(`\\b(?:i(?:'ll|'m\\s+going\\s+to|\\s+will|\\s+can))\\s+${ACTION_VERBS}\\b`, 'i');
const REQUEST_ACTION_RE = new RegExp(`\\b(?:can|could|will|would)\\s+you\\s+(?:please\\s+)?${ACTION_VERBS}\\b`, 'i');
const NAMED_ACTION_RE = new RegExp(
  `(?:@([A-Za-z][a-z]+(?:\\s+[A-Z][a-z]+)?)|\\b([A-Z][a-z]+(?:\\s+[A-Z][a-z]+)?))\\s+(?:will|'ll|to|can|needs?\\s+to|is\\s+going\\s+to)\\s+${ACTION_VERBS}\\b`,
);
const VOCATIVE_REQUEST_RE = new RegExp(
  `^([A-Z][a-z]+(?:\\s+[A-Z][a-z]+)?),?\\s+(?:can|could|will|would)\\s+you\\s+(?:please\\s+)?${ACTION_VERBS}\\b`,
);
const EXPLICIT_ACTION_RE =
  /\b(?:action\s+item|follow[\s-]up|next\s+step|to[\s-]do|we\s+need\s+to\s+(?:send|share|check|update|confirm|fix|finish|book|schedule|review|prepare|submit))\b/i;

const NON_PERSON_WORDS = new Set([
  'we', 'they', 'it', 'this', 'that', 'there', 'here', 'everyone', 'someone', 'team', 'client',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'today', 'tomorrow',
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october',
  'november', 'december', 'action', 'decision', 'question', 'please', 'maybe', 'probably', 'also',
  'then', 'next', 'first', 'second', 'let', 'lets', 'okay', 'alright', 'great', 'sure', 'well',
]);

const DUE_PATTERNS: readonly RegExp[] = [
  /\bby\s+(end\s+of\s+(?:the\s+)?(?:day|week|month)|tomorrow|today|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next\s+(?:monday|tuesday|wednesday|thursday|friday|week|month)|this\s+(?:afternoon|evening|monday|tuesday|wednesday|thursday|friday|week)|(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*)|(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?)|eod|eow)\b/i,
  /\bbefore\s+(monday|tuesday|wednesday|thursday|friday|tomorrow|next\s+week|the\s+end\s+of\s+the\s+week)\b/i,
  /\b(tomorrow|next\s+week|end\s+of\s+(?:the\s+)?week|end\s+of\s+(?:the\s+)?day|this\s+friday|next\s+friday|next\s+monday|eod|eow)\b/i,
];

function cleanDueHint(raw: string): string {
  const s = collapseSpaces(raw).replace(/^the\s+/i, '');
  const low = s.toLowerCase();
  if (low === 'eod') return 'end of day';
  if (low === 'eow') return 'end of week';
  return s;
}

function extractDueHint(clause: string): string | undefined {
  for (const re of DUE_PATTERNS) {
    const m = re.exec(clause);
    if (m && m[1]) return cleanDueHint(m[1]);
  }
  return undefined;
}

function resolveAttendeeName(rawName: string, attendees?: readonly string[]): string {
  const clean = collapseSpaces(rawName).replace(/^@/, '');
  if (!clean || !attendees?.length) return clean;
  const low = clean.toLowerCase();
  const exact = attendees.find((a) => a.toLowerCase() === low);
  if (exact) return exact;
  const firstMatch = attendees.find((a) => a.toLowerCase().startsWith(`${low} `));
  return firstMatch ?? clean;
}

function extractActionOwner(
  clause: string,
  turnWho: string | undefined,
  opts: SpotSignalsOptions,
): string | undefined {
  const stripped = collapseSpaces(clause).replace(LEAD_FILLER_RE, '');
  const voc = VOCATIVE_REQUEST_RE.exec(stripped);
  if (voc && voc[1] && !NON_PERSON_WORDS.has(voc[1].toLowerCase())) {
    return resolveAttendeeName(voc[1], opts.attendees);
  }
  const named = NAMED_ACTION_RE.exec(stripped);
  const candidate = named?.[1] ?? named?.[2];
  if (candidate && !NON_PERSON_WORDS.has(candidate.toLowerCase())) {
    return resolveAttendeeName(candidate, opts.attendees);
  }
  if (SELF_ACTION_RE.test(stripped)) {
    const who = collapseSpaces(turnWho ?? '');
    if (!who || who.toLowerCase() === 'you') return collapseSpaces(opts.me ?? '') || 'You';
    return resolveAttendeeName(who, opts.attendees);
  }
  const atMention = /@([A-Za-z][a-z]+(?:\s+[A-Z][a-z]+)?)/.exec(stripped);
  if (atMention && atMention[1] && !NON_PERSON_WORDS.has(atMention[1].toLowerCase())) {
    return resolveAttendeeName(atMention[1], opts.attendees);
  }
  return undefined;
}

const TRIVIAL_QUESTION_RE =
  /^(?:right|okay|ok|yeah|yes|no|really|sure|got\s+it|makes\s+sense|sound\s+good|sounds\s+good|can\s+you\s+hear\s+me|are\s+you\s+there|can\s+you\s+see\s+my\s+screen|all\s+good|any\s+other\s+thoughts)\??$/i;

const OPEN_QUESTION_CUE_RE =
  /\b(?:need\s+to\s+(?:check|confirm|find\s+out|verify|clarify)\s+(?:whether|if|when|who|how|what|why)|not\s+sure\s+(?:whether|if|when|who|how|what|why)|open\s+question|still\s+(?:unclear|unconfirmed|to\s+be\s+confirmed)|do\s+we\s+know\s+(?:whether|if|when|who|how|what))\b/i;

const AMOUNT_RE =
  /(?:(?:A|US|NZ)\$\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:k|m|b|million|thousand|billion))?|\$\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:k|m|b|million|thousand|billion))?|\b(?:AUD|USD|EUR|GBP|NZD)\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:k|m|b|million|thousand|billion))?|\b\d[\d,]*(?:\.\d+)?\s*(?:dollars|grand))\b/gi;

const PERCENT_RE = /\b\d+(?:\.\d+)?\s*(?:%|(?:percent|per\s+cent)\b)/gi;

const DEADLINE_DATE_RE =
  /\b(?:(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec))|(?:(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+\d{1,2}(?:st|nd|rd|th)?))\b/gi;

function collectExistingNoteLines(noteText: string | undefined): string[] {
  if (!noteText) return [];
  return noteText
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^\s*(?:[-*+]\s*(?:\[[ xX]\]\s*)?|>\s*(?:Decision|Open\s+question|Question)\s*:\s*)/i, '')
        .trim(),
    )
    .filter((line) => line.length >= 8);
}

/**
 * Instant zero-latency (<1 ms) offline meeting signal detector.
 * Inspects transcript turns for decisions, actions (with owner & due hints), open questions,
 * and key figures/dates while deduplicating against already-spotted items and existing note lines.
 */
export function spotLiveSignals(
  turns: readonly LiveTranscriptTurn[],
  opts: SpotSignalsOptions = {},
): LiveCopilotSignals {
  const decisions: LiveDecisionSignal[] = [];
  const actions: LiveActionSignal[] = [];
  const questions: LiveQuestionSignal[] = [];
  const figures: LiveFigureSignal[] = [];

  const noteLines = collectExistingNoteLines(opts.existingNoteText);
  const seedKeys = (items: readonly { text: string }[] | undefined) => {
    const keys: string[] = [];
    const sets: Set<string>[] = [];
    const add = (t: string) => {
      const k = signalKey(t);
      if (k) {
        keys.push(k);
        sets.push(signalWordSet(t));
      }
    };
    for (const line of noteLines) add(line);
    for (const item of items ?? []) add(item.text);
    return { keys, sets, add };
  };

  const decSeen = seedKeys(opts.alreadySpotted?.decisions);
  const actSeen = seedKeys(opts.alreadySpotted?.actions);
  const qSeen = seedKeys(opts.alreadySpotted?.questions);
  const figSeen = new Set<string>(
    (opts.alreadySpotted?.figures ?? []).map((f) => `${f.kind}:${f.value.toLowerCase()}`),
  );

  for (const turn of turns) {
    const text = collapseSpaces(turn.text);
    if (!text) continue;
    const at = Number.isFinite(turn.at) ? turn.at : 0;
    const who = collapseSpaces(turn.who ?? '') || undefined;

    for (const clause of splitClauses(text)) {
      const cleaned = cleanClause(clause);
      if (!cleaned || cleaned.length < 6) continue;

      const isQuestionMark = clause.trimEnd().endsWith('?');
      const isAction =
        SELF_ACTION_RE.test(clause) ||
        REQUEST_ACTION_RE.test(clause) ||
        NAMED_ACTION_RE.test(clause) ||
        EXPLICIT_ACTION_RE.test(clause);
      const isDecision = !isQuestionMark && DECISION_PATTERNS.some((re) => re.test(clause));

      if (isDecision && !isNearDuplicate(cleaned, decSeen.keys, decSeen.sets)) {
        decSeen.add(cleaned);
        decisions.push({
          id: stableId('dec', `${signalKey(cleaned)}`),
          text: cleaned,
          at,
          ...(who ? { who } : {}),
          source: 'local',
          confidence: 0.78,
        });
      }

      if (isAction) {
        const actionText = cleaned.replace(/\?+$/, '').trim();
        if (actionText.length >= 6 && !isNearDuplicate(actionText, actSeen.keys, actSeen.sets)) {
          const owner = extractActionOwner(clause, who, opts);
          const due = extractDueHint(clause);
          actSeen.add(actionText);
          actions.push({
            id: stableId('act', `${signalKey(actionText)}`),
            text: actionText,
            ...(owner ? { owner } : {}),
            ...(due ? { due } : {}),
            at,
            ...(who ? { who } : {}),
            source: 'local',
            confidence: owner || due ? 0.84 : 0.74,
          });
        }
      }

      const isOpenQuestion =
        (isQuestionMark && !REQUEST_ACTION_RE.test(clause) && !TRIVIAL_QUESTION_RE.test(cleaned)) ||
        (!isQuestionMark && OPEN_QUESTION_CUE_RE.test(clause));

      if (isOpenQuestion) {
        const qText = isQuestionMark && !cleaned.endsWith('?') ? `${cleaned}?` : cleaned;
        if (qText.length >= 10 && !isNearDuplicate(qText, qSeen.keys, qSeen.sets)) {
          qSeen.add(qText);
          questions.push({
            id: stableId('q', `${signalKey(qText)}`),
            text: qText,
            at,
            ...(who ? { who } : {}),
            source: 'local',
            confidence: isQuestionMark ? 0.8 : 0.72,
          });
        }
      }

      // Extract key figures and explicit dates mentioned live.
      const pushFigure = (kind: LiveFigureSignal['kind'], rawVal: string) => {
        const value = collapseSpaces(rawVal);
        const key = `${kind}:${value.toLowerCase()}`;
        if (!value || figSeen.has(key)) return;
        figSeen.add(key);
        figures.push({
          id: stableId('fig', key),
          kind,
          value,
          context: cleaned,
          at,
          ...(who ? { who } : {}),
          source: 'local',
        });
      };

      for (const m of clause.matchAll(AMOUNT_RE)) pushFigure('amount', m[0]);
      for (const m of clause.matchAll(PERCENT_RE)) pushFigure('percent', m[0]);
      for (const m of clause.matchAll(DEADLINE_DATE_RE)) pushFigure('deadline', m[0]);
    }
  }

  return { decisions, actions, questions, figures };
}

// ── 3. Vault Context Matcher ───────────────────────────────────────────────────────────────────────

const VAULT_STOP_WORDS = new Set([
  'about', 'above', 'actually', 'after', 'again', 'against', 'all', 'alright', 'also', 'always',
  'and', 'another', 'any', 'around', 'back', 'basically', 'because', 'been', 'before', 'being',
  'between', 'both', 'but', 'call', 'called', 'calling', 'came', 'can', 'cant', 'check', 'come',
  'coming', 'cool', 'could', 'did', 'didnt', 'does', 'doesnt', 'doing', 'done', 'dont', 'down',
  'during', 'each', 'either', 'else', 'even', 'ever', 'every', 'everyone', 'feel', 'fine', 'first',
  'for', 'from', 'get', 'getting', 'give', 'going', 'good', 'got', 'great', 'had', 'has', 'have',
  'having', 'hear', 'here', 'hello', 'hey', 'him', 'his', 'honestly', 'how', 'idea', 'into', 'its',
  'just', 'keep', 'kind', 'know', 'last', 'later', 'let', 'lets', 'like', 'listen', 'little',
  'look', 'looking', 'lot', 'made', 'make', 'making', 'many', 'maybe', 'mean', 'meeting', 'might',
  'minute', 'minutes', 'more', 'morning', 'most', 'much', 'must', 'need', 'needs', 'never', 'new',
  'next', 'nice', 'not', 'note', 'notes', 'nothing', 'now', 'okay', 'one', 'only', 'onto', 'other',
  'others', 'our', 'out', 'over', 'part', 'people', 'perhaps', 'place', 'please', 'point', 'pretty',
  'probably', 'put', 'quick', 'quite', 'rather', 'really', 'right', 'said', 'same', 'say', 'saying',
  'see', 'seem', 'seems', 'send', 'sent', 'shall', 'she', 'should', 'show', 'side', 'since', 'some',
  'someone', 'something', 'soon', 'sort', 'sound', 'sounds', 'start', 'started', 'still', 'stuff',
  'such', 'sure', 'take', 'talk', 'talked', 'talking', 'team', 'tell', 'than', 'thank', 'thanks',
  'that', 'thats', 'the', 'their', 'them', 'then', 'there', 'these', 'they', 'thing', 'things',
  'think', 'thinking', 'this', 'those', 'though', 'thought', 'through', 'time', 'today', 'together',
  'told', 'tomorrow', 'too', 'took', 'toward', 'try', 'trying', 'turn', 'two', 'under', 'until',
  'update', 'upon', 'use', 'used', 'using', 'very', 'want', 'wanted', 'was', 'wasnt', 'way', 'week',
  'well', 'went', 'were', 'what', 'whats', 'when', 'where', 'whether', 'which', 'while', 'who',
  'whole', 'why', 'will', 'with', 'within', 'without', 'wont', 'word', 'words', 'work', 'working',
  'would', 'yeah', 'year', 'yes', 'yesterday', 'yet', 'you', 'your', 'youre',
]);

const SHORT_DOMAIN_TERMS = new Set(['abn', 'bas', 'gst', 'payg', 'fbt', 'tfn', 'whs', 'crm', 'pos', 'api', 'dns', 'vpn', 'pdf', 'csv', 'aud', 'usd', 'nzd']);

/** Extracts clean content keywords and 2-word phrases from recent live conversation text. */
export function extractContextKeywords(recentText: string): { terms: string[]; phrases: string[] } {
  const words = normSentence(recentText).split(' ').filter(Boolean);
  const terms: string[] = [];
  const seenTerms = new Set<string>();
  const keptPositions: { word: string; idx: number }[] = [];

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const ok = (w.length >= 3 || SHORT_DOMAIN_TERMS.has(w)) && !VAULT_STOP_WORDS.has(w) && !/^\d+$/.test(w);
    if (!ok) continue;
    keptPositions.push({ word: w, idx: i });
    if (!seenTerms.has(w)) {
      seenTerms.add(w);
      terms.push(w);
    }
  }

  const phrases: string[] = [];
  const seenPhrases = new Set<string>();
  for (let i = 0; i + 1 < keptPositions.length; i++) {
    const a = keptPositions[i];
    const b = keptPositions[i + 1];
    if (b.idx - a.idx <= 2) {
      const phrase = `${a.word} ${b.word}`;
      if (!seenPhrases.has(phrase)) {
        seenPhrases.add(phrase);
        phrases.push(phrase);
      }
    }
  }

  return { terms: terms.slice(0, 28), phrases: phrases.slice(0, 18) };
}

function buildVaultReason(c: VaultContextCandidate, matchedTerms: readonly string[]): string {
  const parts: string[] = [];
  if (c.openRisks && c.openRisks > 0) {
    parts.push(`${c.openRisks} open ${c.openRisks === 1 ? 'risk' : 'risks'}`);
  }
  if (c.openTasks && c.openTasks > 0) {
    parts.push(`${c.openTasks} open ${c.openTasks === 1 ? 'task' : 'tasks'}`);
  }
  if (parts.length) return parts.join(', ');
  if (c.subtitle && collapseSpaces(c.subtitle)) return collapseSpaces(c.subtitle);
  return matchedTerms.length ? `Discussed: ${matchedTerms.slice(0, 3).join(', ')}` : 'Related in your vault';
}

/**
 * Ranks relevant vault notes, projects, clients, people, and open tasks against keywords
 * spoken live in the call (filtering out English and conversational stop words).
 */
export function matchVaultContext(
  recentText: string,
  candidates: readonly VaultContextCandidate[],
  opts: MatchVaultOptions = {},
): VaultContextHit[] {
  const { terms, phrases } = extractContextKeywords(recentText);
  if (!terms.length || !candidates.length) return [];

  const excludeNorm = collapseSpaces(opts.excludePath ?? '').replace(/\\/g, '/').toLowerCase();
  const limit = Math.max(1, Math.min(20, opts.limit ?? 5));
  const scored: VaultContextHit[] = [];

  for (const c of candidates) {
    const pathNorm = collapseSpaces(c.path ?? '').replace(/\\/g, '/').toLowerCase();
    if (excludeNorm && pathNorm && pathNorm === excludeNorm) continue;

    const titleNorm = normSentence(c.title);
    if (!titleNorm) continue;
    const titleWords = new Set(titleNorm.split(' ').filter(Boolean));
    const tagWords = new Set((c.tags ?? []).flatMap((t) => normSentence(t.replace(/^#/, '')).split(' ')).filter(Boolean));
    const subNorm = normSentence(c.subtitle ?? '');
    const subWords = new Set(subNorm.split(' ').filter(Boolean));
    const snipNorm = normSentence(c.snippet ?? '');
    const snipWords = new Set(snipNorm.split(' ').filter(Boolean));

    let score = 0;
    const matched = new Set<string>();

    // Phrase match in title gets a decisive relevance lift (e.g. "harbour street").
    for (const phrase of phrases) {
      if (titleNorm.includes(phrase)) {
        score += 28;
        for (const pw of phrase.split(' ')) matched.add(pw);
      } else if (subNorm.includes(phrase)) {
        score += 12;
        for (const pw of phrase.split(' ')) matched.add(pw);
      } else if (snipNorm.includes(phrase)) {
        score += 7;
        for (const pw of phrase.split(' ')) matched.add(pw);
      }
    }

    let snippetHits = 0;
    for (const term of terms) {
      const lenWeight = term.length >= 6 ? 1.3 : 1;
      if (titleWords.has(term)) {
        score += 12 * lenWeight;
        matched.add(term);
      } else if (term.length >= 5 && titleNorm.includes(term)) {
        score += 7 * lenWeight;
        matched.add(term);
      }
      if (tagWords.has(term)) {
        score += 9 * lenWeight;
        matched.add(term);
      }
      if (subWords.has(term)) {
        score += 5 * lenWeight;
        matched.add(term);
      }
      if (snipWords.has(term) && snippetHits < 4) {
        score += 3.5;
        snippetHits++;
        matched.add(term);
      }
    }

    if (score < 7 || matched.size === 0) continue;

    // Gentle entity-kind priority for projects, clients, people, and open tasks.
    if (c.kind === 'project' || c.kind === 'client') score += 3;
    else if (c.kind === 'task' || c.kind === 'person') score += 2;
    if (c.openRisks && c.openRisks > 0) score += 2;
    if (c.openTasks && c.openTasks > 0) score += 1.5;
    if (typeof c.baseScore === 'number' && Number.isFinite(c.baseScore) && c.baseScore > 0) {
      score += Math.min(10, c.baseScore * 0.04);
    }

    const matchedTerms = [...matched];
    scored.push({
      id: c.id ?? stableId('vault', `${c.kind}:${c.path ?? c.title}`),
      kind: c.kind,
      ...(c.path ? { path: c.path } : {}),
      title: collapseSpaces(c.title),
      ...(c.subtitle ? { subtitle: collapseSpaces(c.subtitle) } : {}),
      reason: buildVaultReason(c, matchedTerms),
      matchedTerms,
      ...(c.openTasks !== undefined ? { openTasks: c.openTasks } : {}),
      ...(c.openRisks !== undefined ? { openRisks: c.openRisks } : {}),
      score: Math.round(score * 10) / 10,
    });
  }

  scored.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  return scored.slice(0, limit);
}

// ── 4. Cloud Copilot Merger ────────────────────────────────────────────────────────────────────────

function mergeTypedList<T extends { id: string; text: string; at: number; who?: string; source: 'local' | 'cloud' }>(
  local: readonly T[],
  cloud: readonly T[] | undefined,
  combine: (base: T, incoming: T) => T,
): T[] {
  const out = local.map((item) => ({ ...item }));
  if (!cloud?.length) return out;

  for (const incoming of cloud) {
    const cleanText = collapseSpaces(incoming.text);
    if (!cleanText) continue;
    const incomingKey = signalKey(cleanText);
    const incomingSet = signalWordSet(cleanText);

    let matchIdx = -1;
    for (let i = 0; i < out.length; i++) {
      const k = signalKey(out[i].text);
      if (k === incomingKey || (k.length >= 10 && (k.includes(incomingKey) || incomingKey.includes(k)))) {
        matchIdx = i;
        break;
      }
      const s = signalWordSet(out[i].text);
      if (s.size >= 2 && incomingSet.size >= 2) {
        let shared = 0;
        for (const w of incomingSet) if (s.has(w)) shared++;
        const union = s.size + incomingSet.size - shared;
        const minSize = Math.min(s.size, incomingSet.size);
        if (
          (union > 0 && shared / union >= 0.6) ||
          (shared >= 2 && minSize > 0 && shared / minSize >= 0.8) ||
          (shared >= 3 && minSize > 0 && shared / minSize >= 0.75)
        ) {
          matchIdx = i;
          break;
        }
      }
    }

    if (matchIdx >= 0) {
      out[matchIdx] = combine(out[matchIdx], { ...incoming, text: cleanText, source: 'cloud' });
    } else {
      out.push({ ...incoming, text: cleanText, source: 'cloud' });
    }
  }

  return out;
}

/**
 * Merges optional Australian Ironleaf Cloud AI (`/api/v1/ai/meeting-copilot`) signals seamlessly
 * on top of instant local offline signals without duplicating already-spotted entries.
 */
export function mergeCopilotSignals(
  localSignals: LiveCopilotSignals,
  cloudSignals?: Partial<LiveCopilotSignals> | null,
): LiveCopilotSignals {
  if (!cloudSignals) {
    return {
      decisions: localSignals.decisions.map((d) => ({ ...d })),
      actions: localSignals.actions.map((a) => ({ ...a })),
      questions: localSignals.questions.map((q) => ({ ...q })),
      figures: localSignals.figures.map((f) => ({ ...f })),
    };
  }

  const decisions = mergeTypedList(localSignals.decisions, cloudSignals.decisions, (base, inc) => ({
    ...base,
    text: inc.text.length >= base.text.length * 0.6 ? inc.text : base.text,
    who: inc.who ?? base.who,
    at: inc.at > 0 ? inc.at : base.at,
    source: 'cloud',
    confidence: Math.max(base.confidence ?? 0, inc.confidence ?? 0.9),
  }));

  const actions = mergeTypedList(localSignals.actions, cloudSignals.actions, (base, inc) => ({
    ...base,
    text: inc.text.length >= base.text.length * 0.6 ? inc.text : base.text,
    owner: inc.owner || base.owner,
    due: inc.due || base.due,
    who: inc.who ?? base.who,
    at: inc.at > 0 ? inc.at : base.at,
    source: 'cloud',
    confidence: Math.max(base.confidence ?? 0, inc.confidence ?? 0.9),
  }));

  const questions = mergeTypedList(localSignals.questions, cloudSignals.questions, (base, inc) => ({
    ...base,
    text: inc.text.length >= base.text.length * 0.6 ? inc.text : base.text,
    who: inc.who ?? base.who,
    at: inc.at > 0 ? inc.at : base.at,
    source: 'cloud',
    confidence: Math.max(base.confidence ?? 0, inc.confidence ?? 0.88),
  }));

  const figures = localSignals.figures.map((f) => ({ ...f }));
  const seenFigs = new Set(figures.map((f) => `${f.kind}:${f.value.toLowerCase()}`));
  for (const f of cloudSignals.figures ?? []) {
    const val = collapseSpaces(f.value);
    const key = `${f.kind}:${val.toLowerCase()}`;
    if (!val || seenFigs.has(key)) continue;
    seenFigs.add(key);
    figures.push({ ...f, value: val, source: 'cloud' });
  }

  return { decisions, actions, questions, figures };
}

// ── 5. Note Insertion Formatters ───────────────────────────────────────────────────────────────────

/** Formats a spotted copilot item or transcript quote as clean Markdown for the active meeting note. */
export function formatCopilotNoteLine(
  item:
    | { kind: 'decision'; text: string }
    | { kind: 'action'; text: string; owner?: string; due?: string }
    | { kind: 'question'; text: string }
    | { kind: 'quote'; text: string; at: number; who?: string },
): { heading: string; line: string } {
  if (item.kind === 'decision') {
    return { heading: 'Decisions', line: `> Decision: ${collapseSpaces(item.text)}` };
  }
  if (item.kind === 'action') {
    const bits: string[] = [];
    if (item.owner) bits.push(collapseSpaces(item.owner));
    if (item.due) bits.push(`by ${collapseSpaces(item.due)}`);
    const suffix = bits.length ? ` (${bits.join(', ')})` : '';
    return { heading: 'Actions', line: `- [ ] ${collapseSpaces(item.text)}${suffix}` };
  }
  if (item.kind === 'question') {
    return { heading: 'Open questions', line: `- ${collapseSpaces(item.text)}` };
  }
  const time = stamp(Math.max(0, item.at));
  const speaker = item.who ? `**${collapseSpaces(item.who)}:** ` : '';
  return { heading: 'Notes', line: `> [${time}] ${speaker}${collapseSpaces(item.text)}` };
}

/** Inserts a Markdown line under `## <heading>` in a meeting note (creating the heading if absent). */
export function insertIntoMeetingNote(noteText: string, heading: string, line: string): string {
  const cleanLine = line.trim();
  if (!cleanLine) return noteText;
  if (noteText.includes(cleanLine)) return noteText;

  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const headRe = new RegExp(`(^|\\n)(##[ \\t]+${escaped}[ \\t]*\\r?\\n)`, 'i');
  const m = headRe.exec(noteText);
  if (m) {
    const start = m.index + m[0].length;
    const rest = noteText.slice(start);
    const nextHead = rest.search(/\n##[ \t]+/);
    const end = nextHead >= 0 ? start + nextHead : noteText.length;
    const before = noteText.slice(0, end).replace(/\s+$/, '');
    const after = noteText.slice(end).replace(/^\n*/, '\n');
    return `${before}\n${cleanLine}\n${after === '\n' ? '' : after}`;
  }

  const trimmed = noteText.replace(/\s+$/, '');
  return trimmed ? `${trimmed}\n\n## ${heading}\n${cleanLine}\n` : `## ${heading}\n${cleanLine}\n`;
}
