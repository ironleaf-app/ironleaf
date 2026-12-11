// SPDX-License-Identifier: AGPL-3.0-or-later
// Ironleaf AI: the built-in AI and voice that come with the Standard, Plus and Pro plans. The pure half, shared by the
// main side (src/main/ironleaf-ai) and the window: the usage answer read leniently, the one meter in words, the
// equivalents, the warnings at 75, 90 and 100 per cent (each once), every error code in plain words, and what the
// plans add for someone without one. No network, no token, no key here: the cloud holds the provider's key, the app
// only ever holds the person's own sign-in.
//
// Community stays complete without any of this: your own key or a model on your PC is never metered and always works.

/** The provider's id among the connections (Settings › AI, the model picker, transcription). */
export const IRONLEAF_AI_ID = 'ironleaf';
export const IRONLEAF_AI_NAME = 'Ironleaf AI';

/** The roles the cloud serves (named by role so the model behind them can change without an app update). */
export type AiRole = 'ironleaf-lite' | 'ironleaf-deep';
export const AI_ROLES: { id: AiRole; name: string; words: string }[] = [
  { id: 'ironleaf-lite', name: 'Ironleaf AI', words: 'Questions, summaries, writing help and minutes.' },
  { id: 'ironleaf-deep', name: 'Ironleaf AI Deep', words: 'Big rewrites and project plans. Uses more of the allowance.' },
];
export const HEAR_MODEL = 'ironleaf-hear';

/** Live voice audio: what the app sends and what it plays (16-bit little-endian, one channel). */
export const LIVE_IN_RATE = 16_000;
export const LIVE_OUT_RATE = 24_000;
/** A live session ends after this much silence, and says so first. */
export const LIVE_SILENCE_MS = 120_000;

export type AiState = 'ok' | 'warn75' | 'warn90' | 'after-hours' | 'paused';

export interface AiLimits {
  requestsPerMinute?: number;
  requestsPerHour?: number;
  streams?: number;
  inputTokens?: number;
  outputTokens?: number;
  deepOutputTokens?: number;
  liveSessions?: number;
  /** The longest live voice session, minutes. */
  liveMinutes?: number;
  /** The longest recording one transcription takes, hours. */
  transcribeHours?: number;
  /** The most one read aloud takes, characters. */
  speakChars?: number;
}

export interface AiEquivalents {
  question: number;
  deep: number;
  meetingHour: number;
  dictationMinute: number;
  voiceMinute: number;
  readMinute: number;
}

export interface AiRecent {
  at: number;
  feature: string;
  credits: number;
}

/** The after-hours lane's day: questions a day, how many are left today. */
export interface AiAfterHours {
  perDay: number;
  left: number;
}

/** GET /ai/usage, read leniently. */
export interface AiAbilities {
  dictation: boolean;
  transcription: boolean;
  speak: boolean;
  live: boolean;
}

export interface AiUsage {
  plan: string;
  period: { start: number; end: number };
  allowance: number;
  used: number;
  topup: number;
  remaining: number;
  state: AiState;
  lane: string;
  limits: AiLimits;
  equivalents: AiEquivalents;
  recent: AiRecent[];
  /** The after-hours lane's questions today (when the cloud says). */
  afterHours?: AiAfterHours;
  /** What the cloud can do now: talking and reading aloud are offered only when it says so. */
  abilities: AiAbilities;
}

/** The spec's equivalents (10 Dec 2026 cost model), used when the cloud leaves one out. */
export const DEFAULT_EQUIVALENTS: AiEquivalents = { question: 2, deep: 25, meetingHour: 70, dictationMinute: 1, voiceMinute: 15, readMinute: 18 };

const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
const when = (v: unknown): number => {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v < 1e12 ? v * 1000 : v;
  if (typeof v === 'string' && v) {
    const t = Date.parse(v);
    return Number.isNaN(t) ? 0 : t;
  }
  return 0;
};
const STATES: AiState[] = ['ok', 'warn75', 'warn90', 'after-hours', 'paused'];

export function parseUsage(raw: unknown): AiUsage | null {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!o) return null;
  const allowance = num(o.allowance);
  if (!allowance && typeof o.allowance !== 'number') return null;
  const used = num(o.used);
  const topup = num(o.topup);
  const p = o.period && typeof o.period === 'object' ? (o.period as Record<string, unknown>) : {};
  const l = o.limits && typeof o.limits === 'object' ? (o.limits as Record<string, unknown>) : {};
  const e = o.equivalents && typeof o.equivalents === 'object' ? (o.equivalents as Record<string, unknown>) : {};
  const limits: AiLimits = {};
  for (const k of ['requestsPerMinute', 'requestsPerHour', 'streams', 'inputTokens', 'outputTokens', 'deepOutputTokens', 'liveSessions', 'liveMinutes', 'transcribeHours', 'speakChars'] as const) if (num(l[k])) limits[k] = num(l[k]);
  // The cloud's own names (seconds and characters, AI plans spec §4): read into the words the app uses.
  if (!limits.liveMinutes && num(l.liveMaxSeconds)) limits.liveMinutes = Math.round(num(l.liveMaxSeconds) / 60);
  if (!limits.transcribeHours && num(l.transcribeMaxSeconds)) limits.transcribeHours = Math.round((num(l.transcribeMaxSeconds) / 3600) * 10) / 10;
  if (!limits.speakChars && num(l.speakMaxChars)) limits.speakChars = num(l.speakMaxChars);
  const ah = o.afterHours && typeof o.afterHours === 'object' ? (o.afterHours as Record<string, unknown>) : null;
  const equivalents = Object.fromEntries((Object.keys(DEFAULT_EQUIVALENTS) as (keyof AiEquivalents)[]).map((k) => [k, num(e[k]) || DEFAULT_EQUIVALENTS[k]])) as unknown as AiEquivalents;
  const recent = (Array.isArray(o.recent) ? o.recent : [])
    .slice(0, 50)
    .map((r) => (r && typeof r === 'object' ? (r as Record<string, unknown>) : {}))
    .filter((r) => typeof r.feature === 'string' && when(r.at))
    .map((r) => ({ at: when(r.at), feature: String(r.feature).slice(0, 40), credits: Math.round(num(r.credits) * 10) / 10 }));
  const can = o.abilities && typeof o.abilities === 'object' ? (o.abilities as Record<string, unknown>) : null;
  const abilities = Object.fromEntries((['dictation', 'transcription', 'speak', 'live'] as const).map((k) => [k, !can || can[k] === true])) as unknown as AiAbilities;
  const state = STATES.find((s) => s === o.state) ?? stateOf(used, allowance, topup);
  return {
    plan: typeof o.plan === 'string' && o.plan ? o.plan.slice(0, 40) : 'standard',
    period: { start: when(p.start), end: when(p.end) },
    allowance,
    used,
    topup,
    remaining: typeof o.remaining === 'number' ? Math.max(0, o.remaining) : Math.max(0, allowance + topup - used),
    state,
    lane: typeof o.lane === 'string' ? o.lane.slice(0, 40) : '',
    limits,
    equivalents,
    recent,
    abilities,
    ...(ah && typeof ah.left === 'number' ? { afterHours: { perDay: num(ah.perDay, 20), left: num(ah.left) } } : {}),
  };
}

function stateOf(used: number, allowance: number, topup: number): AiState {
  const pct = allowance ? used / allowance : 1;
  if (pct >= 1 && used >= allowance + topup) return 'after-hours';
  if (pct >= 0.9) return 'warn90';
  if (pct >= 0.75) return 'warn75';
  return 'ok';
}

// ── The meter in words ────────────────────────────────────────────────────────────────────────────────────────────

export const credits = (n: number): string => Math.round(n).toLocaleString('en-AU');
/** "3 Jan" (the year only when it isn't this one). */
export function dayWords(t: number, now = Date.now()): string {
  if (!t) return '';
  const d = new Date(t);
  const sameYear = d.getFullYear() === new Date(now).getFullYear() || t - now < 200 * 86400_000;
  return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** How much of the monthly allowance is used, 0–100 (top-ups are spent after it). */
export function usedPercent(u: AiUsage): number {
  if (!u.allowance) return 100;
  return Math.max(0, Math.min(100, Math.round((Math.min(u.used, u.allowance) / u.allowance) * 100)));
}

/** "2,140 of 4,000 credits used, resets 3 Jan". */
export function meterWords(u: AiUsage, now = Date.now()): string {
  const resets = dayWords(u.period.end, now);
  return `${credits(Math.min(u.used, u.allowance))} of ${credits(u.allowance)} credits used${resets ? `, resets ${resets}` : ''}`;
}

/** Plain-words headline for what is left: "About 26 hours of meetings or 930 questions left". */
export function remainingPlainWords(u: AiUsage): string {
  if (u.remaining <= 0) return 'No monthly credits left';
  const mh = u.equivalents.meetingHour || DEFAULT_EQUIVALENTS.meetingHour;
  const q = u.equivalents.question || DEFAULT_EQUIVALENTS.question;
  const hours = Math.floor(u.remaining / mh);
  const questions = Math.floor(u.remaining / q);
  const hPart = hours >= 1 ? `${hours.toLocaleString('en-AU')} ${hours === 1 ? 'hour' : 'hours'} of meetings` : `${Math.max(1, Math.floor((u.remaining / mh) * 60))} minutes of meetings`;
  const qPart = `${questions.toLocaleString('en-AU')} ${questions === 1 ? 'question' : 'questions'}`;
  return `About ${hPart} or ${qPart} left`;
}

/** The meter's second line: top-ups left, or the after-hours lane, or nothing. */
export function meterNote(u: AiUsage, now = Date.now()): string {
  const resets = dayWords(u.period.end, now);
  const topLeft = Math.max(0, u.topup - Math.max(0, u.used - u.allowance));
  // The cloud says "paused" also when the allowance and today's after-hours questions are both used.
  if (u.state === 'paused' && u.remaining <= 0 && u.afterHours && u.afterHours.left <= 0) return `You’ve used this month’s allowance and today’s after-hours questions. They start again tomorrow, or straight away with a top-up.`;
  if (u.state === 'paused') return 'Ironleaf AI is paused for a short while. Your own key or a model on this PC still works.';
  if (u.state === 'after-hours' || (u.used >= u.allowance && !topLeft)) return `Running on the after-hours lane: questions keep working, ${u.afterHours ? `up to ${u.afterHours.perDay} a day, ` : ''}until ${resets || 'the reset'}.`;
  if (u.used >= u.allowance && topLeft) return `Using your top-up: ${credits(topLeft)} credits left, kept for 12 months.`;
  if (u.topup) return `Plus ${credits(u.topup)} top-up credits, used after the monthly allowance.`;
  return '';
}

/** The slim meter shows from 75% (or whenever the allowance is spent). */
export const slimMeterShown = (u: AiUsage | null | undefined): boolean => !!u && (usedPercent(u) >= 75 || u.state === 'after-hours' || u.state === 'paused');

/** The tone the bar takes: calm, then amber at 90%, then the after-hours lane. */
export const meterTone = (u: AiUsage): 'ok' | 'due' | 'late' => (usedPercent(u) >= 100 || u.state === 'after-hours' || u.state === 'paused' ? 'late' : usedPercent(u) >= 90 ? 'due' : 'ok');

/** The equivalents table: what one use costs, and about how many are left this month. */
export function equivalentRows(u: AiUsage): { label: string; each: string; left: string }[] {
  const e = u.equivalents;
  const rows: [string, number, string, string][] = [
    ['A question to your notes or a writing help', e.question, 'question', 'questions'],
    ['A deep job (big rewrite, project plan)', e.deep, 'deep job', 'deep jobs'],
    ['An hour of meeting, transcript and minutes', e.meetingHour, 'hour', 'hours'],
    ['A minute of dictation', e.dictationMinute, 'minute', 'minutes'],
    ...(u.abilities.live ? ([['A minute talking with Ironleaf', e.voiceMinute, 'minute', 'minutes']] as [string, number, string, string][]) : []),
    ...(u.abilities.speak ? ([['A minute read aloud', e.readMinute, 'minute', 'minutes']] as [string, number, string, string][]) : []),
  ];
  return rows.map(([label, each, one, many]) => {
    const n = each ? Math.floor(u.remaining / each) : 0;
    return { label, each: `about ${credits(each)} credit${each === 1 ? '' : 's'}`, left: `${n.toLocaleString('en-AU')} ${n === 1 ? one : many}` };
  });
}

const FEATURE_WORDS: Record<string, string> = {
  question: 'Question',
  chat: 'Question',
  writing: 'Writing help',
  deep: 'Deep job',
  dictation: 'Dictation',
  meeting: 'Meeting transcript',
  transcribe: 'Transcription',
  voice: 'Talking with Ironleaf',
  live: 'Talking with Ironleaf',
  speak: 'Read aloud',
  read: 'Read aloud',
  minutes: 'Minutes',
};
export const featureWords = (f: string): string => FEATURE_WORDS[f] ?? (f ? f[0].toUpperCase() + f.slice(1).replace(/[-_]/g, ' ') : 'Use');

export const PLAN_NAMES: Record<string, string> = { standard: 'Standard', plus: 'Plus', pro: 'Pro', teams: 'Teams' };
export const planWords = (id: string): string => PLAN_NAMES[id] ?? (id ? id[0].toUpperCase() + id.slice(1) : 'Standard');

// ── Warnings, each once ───────────────────────────────────────────────────────────────────────────────────────────

export type WarnLevel = 75 | 90 | 100;

/** The highest warning reached that hasn't been shown this period, or null. A later level covers the earlier ones. */
export function warningDue(u: AiUsage | null | undefined, shown: readonly number[]): WarnLevel | null {
  if (!u) return null;
  const pct = usedPercent(u);
  const level: WarnLevel | null = pct >= 100 || u.state === 'after-hours' ? 100 : pct >= 90 ? 90 : pct >= 75 ? 75 : null;
  if (!level || shown.some((s) => s >= level)) return null;
  return level;
}

export function warningWords(level: WarnLevel, u: AiUsage, now = Date.now()): string {
  const resets = dayWords(u.period.end, now) || 'the reset';
  if (level === 100) return `You’ve used this month’s allowance. Questions keep working on the after-hours lane until ${resets}; dictation, meetings and deep jobs pause until then or a top-up.`;
  return `You’ve used ${level}% of this month’s Ironleaf AI allowance (${meterWords(u, now)}).`;
}

/** Where a warning was shown, kept per period so each shows once. */
export function warnKey(u: AiUsage): string {
  return String(u.period.start || u.period.end || 0);
}

// ── Errors in plain words ─────────────────────────────────────────────────────────────────────────────────────────

export type AiErrorCode = 'ai_not_in_plan' | 'ai_allowance_used' | 'ai_rate_limited' | 'ai_too_large' | 'ai_paused' | 'ai_provider_error' | 'ai_device_unknown';
/** What one call was for: the words differ (a meeting keeps its recording, voice pauses, questions carry on). */
export type AiPurpose = 'question' | 'deep' | 'dictation' | 'meeting' | 'voice' | 'read';
/** What the words offer to do next. */
export type AiNext = 'topup' | 'plans' | 'settings' | 'sign-in' | 'retry' | null;

export interface AiErrorInfo {
  code: string;
  status?: number;
  lane?: string;
  retryAfter?: number;
  /** When the allowance starts again (ms), from the cloud's `resetsAt`. */
  resetsAt?: number;
  message?: string;
}

export interface AiErrorWords {
  words: string;
  next: AiNext;
}

/** One error, any of the spec's codes or a transport failure, in plain words with what to do next. Never a raw code. */
export function aiErrorWords(e: AiErrorInfo, o: { purpose?: AiPurpose; usage?: AiUsage | null; now?: number } = {}): AiErrorWords {
  const purpose = o.purpose ?? 'question';
  const resets = e.resetsAt ? dayWords(e.resetsAt, o.now) : o.usage?.period.end ? dayWords(o.usage.period.end, o.now) : '';
  const until = resets ? `until ${resets}` : 'until your allowance resets';
  const limits = o.usage?.limits ?? {};
  switch (e.code) {
    case 'ai_not_in_plan':
      return { words: 'Your plan doesn’t include Ironleaf AI. Use your own key or a model on this PC in Settings › AI, or see what the plans add.', next: 'plans' };
    case 'ai_payment_due':
      return { words: 'The last payment for your plan didn’t go through, so Ironleaf AI is waiting for it. Update the card in your account. Your notes and sync are fine.', next: 'plans' };
    case 'ai_allowance_used': {
      if (e.lane === 'after-hours' && (purpose === 'question' || purpose === 'deep'))
        return { words: `You’ve used this month’s allowance. Questions keep working on the after-hours lane ${until}.${purpose === 'deep' ? ' Deep jobs wait for the reset or a top-up.' : ''}`, next: 'topup' };
      if (purpose === 'meeting') return { words: `You’ve used this month’s allowance, so new meetings aren’t transcribed ${until}. The recording is kept: transcribe it then, or after a top-up.`, next: 'topup' };
      if (purpose === 'dictation') return { words: `You’ve used this month’s allowance, so dictation through Ironleaf AI waits ${until}. A top-up brings it back now.`, next: 'topup' };
      if (purpose === 'voice') return { words: `You’ve used this month’s allowance, so talking with Ironleaf is paused ${until}. A top-up brings it back now.`, next: 'topup' };
      if (purpose === 'read') return { words: `You’ve used this month’s allowance, so read aloud is paused ${until}. A top-up brings it back now.`, next: 'topup' };
      if (purpose === 'deep') return { words: `You’ve used this month’s allowance, so deep jobs wait ${until}. Questions keep working on the after-hours lane.`, next: 'topup' };
      return { words: `You’ve used this month’s allowance and today’s after-hours questions. They start again tomorrow, or straight away with a top-up.`, next: 'topup' };
    }
    case 'ai_rate_limited': {
      const s = Math.max(1, Math.min(3600, Math.round(e.retryAfter ?? 30)));
      const wait = s < 90 ? `${s} second${s === 1 ? '' : 's'}` : `${Math.round(s / 60)} minutes`;
      return { words: `That’s a lot of requests in a short time. Try again in ${wait}.`, next: 'retry' };
    }
    case 'ai_too_large':
      if (purpose === 'meeting' || purpose === 'dictation') return { words: `That recording is longer than your plan transcribes in one go${limits.transcribeHours ? ` (${limits.transcribeHours} hours)` : ''}. The recording is kept.`, next: 'plans' };
      if (purpose === 'read') return { words: `That’s more than can be read aloud in one go${limits.speakChars ? ` (${credits(limits.speakChars)} characters on your plan)` : ''}. Select a part and try again.`, next: null };
      return { words: 'That’s more than one request can take on your plan. Ask about fewer notes, or a shorter part.', next: 'plans' };
    case 'ai_paused':
      return { words: 'Ironleaf AI is paused for a short while. Your own key or a model on this PC still works: choose one in Settings › AI.', next: 'settings' };
    case 'ai_provider_error':
      return { words: 'Ironleaf AI couldn’t answer just now. Nothing was used. Try again in a moment.', next: 'retry' };
    case 'signed_out':
      return { words: 'Sign in to your Ironleaf account to use Ironleaf AI, or use your own key in Settings › AI.', next: 'sign-in' };
    case 'device':
      return { words: 'This PC isn’t registered with your account yet. Open Settings › Account and press Check now.', next: 'sign-in' };
    case 'upload_incomplete':
    case 'upload_not_found':
    case 'upload_finished':
      // A long recording's pieces didn't all arrive (or were cleared after a day): nothing was used.
      return { words: 'Part of the recording didn’t reach Ironleaf AI, so it wasn’t written down and nothing was used. The recording is kept: try again.', next: 'retry' };
    case 'no_plan':
      return { words: 'There’s no plan on this account to change. See what the plans add, or keep using your own key or a model on this PC.', next: 'plans' };
    case 'invalid_request':
      return { words: 'Ironleaf AI couldn’t read that request. Try again; if it keeps happening, update Ironleaf.', next: 'retry' };
    case 'offline':
      return { words: 'Ironleaf AI couldn’t be reached. Check this PC’s connection and try again.', next: 'retry' };
    case 'aborted':
      return { words: 'Stopped.', next: null };
    default:
      return { words: 'Ironleaf AI couldn’t do that just now. Try again in a moment.', next: 'retry' };
  }
}

/** The cloud's other names for the same situations (its general guards, and the AI routes' device check). */
const ALIASES: Record<string, string> = {
  unauthorised: 'signed_out',
  unauthorized: 'signed_out',
  ai_device_unknown: 'device',
  device_not_found: 'device',
  device_required: 'device',
  rate_limited: 'ai_rate_limited',
  body_too_large: 'ai_too_large',
};

/** A cloud error body or status read into an AiErrorInfo (`{error, message, lane?, retryAfter?}`). */
export function errorInfoOf(status: number, body: unknown, retryAfterHeader?: string | null): AiErrorInfo {
  const o = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const raw = typeof o.code === 'string' ? o.code : typeof o.error === 'string' ? o.error : '';
  const code = raw || (status === 401 ? 'signed_out' : status === 402 ? 'ai_allowance_used' : status === 413 ? 'ai_too_large' : status === 429 ? 'ai_rate_limited' : status === 503 ? 'ai_paused' : status >= 500 ? 'ai_provider_error' : 'other');
  const retry = typeof o.retryAfter === 'number' ? o.retryAfter : Number(retryAfterHeader);
  const resetsAt = when(o.resetsAt);
  return {
    code: ALIASES[code] ?? code,
    status,
    ...(typeof o.lane === 'string' ? { lane: o.lane } : {}),
    ...(Number.isFinite(retry) && retry > 0 ? { retryAfter: retry } : {}),
    ...(resetsAt ? { resetsAt } : {}),
    ...(typeof o.message === 'string' ? { message: o.message.slice(0, 300) } : {}),
  };
}

// ── What the window is told ───────────────────────────────────────────────────────────────────────────────────────

/** Ironleaf AI's standing, for Settings, the assistant and the voice panel. */
export type AiStatus = 'off' | 'signed-out' | 'no-plan' | 'checking' | 'ready' | 'unreachable';

export interface IronleafAiView {
  status: AiStatus;
  /** One line about the standing (why not ready), in plain words. */
  words?: string;
  usage?: AiUsage;
  /** A warning reached and not shown yet this period (the window shows it once, then says so). */
  warn?: WarnLevel;
  /** Places that have said once what the plans add (never again). */
  told: string[];
  /** Read aloud uses Ironleaf AI (true) or this PC's own voice. */
  readAloud: 'ironleaf' | 'pc';
}

/** Ironleaf AI is used now (the plan has it and the usage answered). */
export const aiReady = (v: IronleafAiView | null | undefined): boolean => v?.status === 'ready' && !!v.usage;

/** Ironleaf AI is ready and the cloud does this (talking, reading aloud, writing speech down). */
export const aiCan = (v: IronleafAiView | null | undefined, what: keyof AiAbilities): boolean => aiReady(v) && v!.usage!.abilities[what];

// ── Without a plan: what the plans add, said once, quietly ──────────────────────────────────────────────────────

/** The three plans (AI plans spec §1; AUD, GST included; yearly is two months free). The same Checkout call buys each:
 *  `{product, interval}`. */
export const PLAN_OFFERS: { id: 'standard' | 'plus' | 'pro'; name: string; price: string; month: string; year: string; credits: number; words: string }[] = [
  { id: 'standard', name: 'Standard', price: 'A$15 a month', month: 'A$15', year: 'A$150', credits: 4000, words: 'Sync, built-in AI and voice: about 2,000 questions or 9 hours of meetings a month.' },
  { id: 'plus', name: 'Plus', price: 'A$29 a month', month: 'A$29', year: 'A$290', credits: 9000, words: 'Everything in Standard, 9,000 credits, bigger requests and longer recordings.' },
  { id: 'pro', name: 'Pro', price: 'A$49 a month', month: 'A$49', year: 'A$490', credits: 16000, words: 'Everything in Plus, 16,000 credits, the biggest requests and priority email help.' },
];

/** A plan's price on its button: "A$15" a month, or "A$150" a year. */
export const planPrice = (p: (typeof PLAN_OFFERS)[number], interval: 'month' | 'year'): string => (interval === 'year' ? p.year : p.month);

/** The one quiet line each place says once without a plan. */
export const PLANS_LINE: Record<string, string> = {
  assistant: 'Ironleaf’s plans add built-in AI and voice with no key to set up. Your own key and local models keep working either way.',
  voice: 'Dictation and meetings written down for you come with Standard, Plus and Pro.',
  settings: 'Standard, Plus and Pro add built-in AI and voice: no key to set up, one simple monthly allowance. Everything here keeps working without one.',
  account: 'Standard, Plus and Pro add Sync with built-in AI and voice, on one monthly allowance. Community stays complete and free.',
};

/** The site's pages, opened in the browser: the same origin as the cloud base URL setting, never a typed address.
 *  https only, unless a development build passes `dev` for its stand-in cloud. */
export function siteUrl(apiBase: string, page: 'pricing' | 'billing', dev = false): string | null {
  try {
    const u = new URL(apiBase);
    if (u.protocol !== 'https:' && !(dev && u.protocol === 'http:')) return null;
    return `${u.origin}/${page === 'pricing' ? 'pricing/' : 'account/'}`;
  } catch {
    return null;
  }
}

// ── Live voice ────────────────────────────────────────────────────────────────────────────────────────────────────

/** A live session's text messages from the cloud, read leniently. */
export type LiveMessage =
  | { type: 'ready'; maxSeconds?: number; silenceSeconds?: number }
  | { type: 'usage'; credits: number; seconds: number }
  | { type: 'ending'; reason: 'silence' | 'length' | 'allowance' | 'paused'; inSeconds: number }
  | { type: 'ended'; reason: string; credits?: number; seconds?: number; remaining?: number }
  | { type: 'error'; info: AiErrorInfo }
  | { type: 'text'; role: 'you' | 'ironleaf'; text: string };

export function parseLiveMessage(text: string): LiveMessage | null {
  let o: Record<string, unknown>;
  try {
    const v = JSON.parse(text);
    if (!v || typeof v !== 'object') return null;
    o = v as Record<string, unknown>;
  } catch {
    return null;
  }
  switch (o.type) {
    case 'ready':
      return { type: 'ready', ...(num(o.maxSeconds) ? { maxSeconds: num(o.maxSeconds) } : {}), ...(num(o.silenceSeconds) ? { silenceSeconds: num(o.silenceSeconds) } : {}) };
    case 'usage':
      return { type: 'usage', credits: num(o.credits), seconds: num(o.seconds) };
    case 'ending':
      // The cloud says how soon as `in` (seconds).
      return { type: 'ending', reason: o.reason === 'length' || o.reason === 'allowance' || o.reason === 'paused' ? o.reason : 'silence', inSeconds: typeof o.in === 'number' ? num(o.in) : num(o.inSeconds, 10) };
    case 'ended':
      return {
        type: 'ended',
        reason: typeof o.reason === 'string' ? o.reason.slice(0, 40) : '',
        ...(typeof o.credits === 'number' ? { credits: o.credits } : {}),
        ...(typeof o.seconds === 'number' ? { seconds: o.seconds } : {}),
        ...(typeof o.remaining === 'number' ? { remaining: o.remaining } : {}),
      };
    case 'error':
      return { type: 'error', info: errorInfoOf(num(o.status), o) };
    case 'transcript':
      // What Ironleaf said, as text.
      return typeof o.text === 'string' ? { type: 'text', role: 'ironleaf', text: o.text.slice(0, 4000) } : null;
    case 'text':
      return typeof o.text === 'string' ? { type: 'text', role: o.role === 'you' || o.role === 'user' ? 'you' : 'ironleaf', text: o.text.slice(0, 4000) } : null;
    default:
      return null;
  }
}

/** What the voice panel says when the session is ending or has ended. */
export function liveEndingWords(m: { reason: string; inSeconds?: number }): string {
  const s = Math.max(1, Math.round(m.inSeconds ?? 10));
  if (m.reason === 'length') return `This conversation reaches your plan’s longest session in ${s} seconds.`;
  if (m.reason === 'allowance') return `This month’s allowance runs out in about ${s} seconds, so the conversation ends then.`;
  if (m.reason === 'paused') return 'Ironleaf AI is pausing for a short while, so this conversation is ending.';
  return `No one’s spoken for two minutes, so Ironleaf will hang up in ${s} seconds. Say something to keep talking.`;
}

export function liveEndedWords(reason: string): string {
  if (reason === 'silence') return 'Ironleaf hung up after two minutes of quiet.';
  if (reason === 'length') return 'The conversation reached your plan’s longest session.';
  if (reason === 'allowance') return 'This month’s allowance ran out, so the conversation ended.';
  if (reason === 'paused') return 'Ironleaf AI paused for a short while, so the conversation ended. Your own key or a model on this PC still works.';
  if (reason === 'plan') return 'Your plan no longer includes Ironleaf AI, so the conversation ended.';
  if (reason === 'provider') return 'The voice service stopped answering, so the conversation ended. Try again in a moment.';
  return 'The conversation ended.';
}

/** "3:05" or "1:02:10". */
export function clockWords(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}
