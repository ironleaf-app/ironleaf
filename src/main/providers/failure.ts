// What went wrong with a request, told apart so the app can act on it, in words a person can use. A service's status and
// its own names for things are read first; its sentences change, so they come last, and are never shown.

import type { AiPlace } from '../../shared/biz-local-ai';
import type { AiNext } from '../../shared/ironleaf-ai';
import type { Failure, StreamResult } from './types';

export const TO_MODELS = { label: 'Open AI settings', place: 'settings:models' };
export const TO_ACCOUNT = { label: 'Open account settings', place: 'settings:account' };

export const notSetUp = (words: string): Failure => ({ kind: 'other', detail: 'not-set-up', words, link: TO_MODELS });
export const needsKey = (connection: string): Failure => ({ kind: 'key', words: `${connection} needs its key: add it in Settings › AI.`, link: TO_MODELS });
export const modelGone = (model: string): Failure => ({ kind: 'model', words: `The model you chose, ${model}, is no longer here. Choose another in Settings.`, link: TO_MODELS });
export const tooLong = (model: string): Failure => ({ kind: 'too-long', words: `${model} ran out of room for this question. Start a new chat, or ask about fewer notes at once.` });

/** A failure as an answer: with the words that came before it, if any did. */
export const failed = (failure: Failure, text = ''): StreamResult => ({ text, stopReason: 'error', error: failure.words, failure });

/** Who was asked. */
export interface Asked {
  /** The connection, by the name the person knows it by. */
  from: string;
  model: string;
  /** The service at that address, by the library's name for it (facts.ts), and the address's host. */
  service?: string;
  host?: string;
  /** Set for a server of the person's own: where it runs. */
  own?: AiPlace | 'elsewhere';
}

/** What is known of a request that came to nothing. */
export interface Trouble extends Asked {
  /** What the model library said. */
  said?: string;
  /** Why the model stopped, in the service's own word. */
  stopped?: string;
  /** Whether any of the answer had been written. */
  begun?: boolean;
  /** From the wire (watch.ts): the status, the service's reply, and how many seconds it asked to be left. */
  status?: number;
  body?: string;
  retryAfter?: number;
  /** The service was never reached: why, where that is known. */
  unreachable?: string;
}

// ── Reading what came back ────────────────────────────────────────────────────────────────────────────────────────

function json(text: string | undefined): Record<string, unknown> | undefined {
  const from = text?.indexOf('{') ?? -1;
  if (from < 0) return undefined;
  try {
    return JSON.parse(text!.slice(from, text!.lastIndexOf('}') + 1));
  } catch {
    return undefined;
  }
}

const isPage = (body: string | undefined): boolean => /^\s*<(?:!doctype|html)/i.test(body ?? '');

/** "6m12.5s", "350ms", "2 hours", as seconds. */
function seconds(text: string): number | undefined {
  let total: number | undefined;
  for (const [, n, unit] of text.matchAll(/([\d.]+)\s*(ms|h|m|s)/gi)) total = (total ?? 0) + Number(n) * { ms: 0.001, s: 1, m: 60, h: 3600 }[unit.toLowerCase()]!;
  return total;
}

/** Everything a service said: its status, its own names for what happened, its sentences, and how long to wait. */
function read(t: Trouble): { status: number; names: string; words: string; retryAfter?: number } {
  const said = t.said ?? '';
  const names = [t.stopped ?? ''];
  const words: string[] = [];
  let status = t.status && t.status >= 400 ? t.status : 0;
  let wait = t.retryAfter;
  const walk = (value: unknown, key = ''): void => {
    if (Array.isArray(value)) for (const v of value) walk(v, key);
    else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walk(v, k);
    else if (typeof value === 'number' && value >= 400 && value < 600 && /^(?:code|status)$/.test(key)) status ||= value;
    else if (typeof value === 'string') {
      // A service that passes on another's reply puts it inside its own.
      const inner = value.includes('{') ? json(value) : undefined;
      if (inner) walk(inner);
      else if (/^(?:type|code|status|reason|error_code|quotaId)$/.test(key)) names.push(value);
      else if (key === 'retryDelay') wait ??= seconds(value);
      else words.push(value);
    }
  };
  // Something other than the service may answer, with a page of its own: only its title says anything.
  const page = isPage(t.body) ? (/<title>([^<]*)/i.exec(t.body!)?.[1] ?? '') : undefined;
  const reply = page === undefined ? (json(t.body) ?? json(said)) : undefined;
  if (reply) walk(reply);
  else words.push(...(page === undefined ? [said, t.body ?? ''] : [page]));
  status ||= Number(/^(?:[A-Za-z ]+ \()?([45]\d\d)\b/.exec(said)?.[1] ?? 0);
  names.push(/^(?:Error Code )?([a-z][a-z\d]*_[a-z\d_]+):/.exec(said)?.[1] ?? '');
  const sentences = words.join('\n');
  wait ??= seconds(/(?:again|retry\w*) (?:in|after) ((?:[\d.]+\s*(?:ms|[hms])[a-z]*[\s,]*)+)/i.exec(sentences)?.[1] ?? '');
  return { status, names: names.join(' '), words: sentences, ...(wait !== undefined && wait >= 0 ? { retryAfter: Math.ceil(wait) } : {}) };
}

/** When to ask again: "in a minute", "in 40 seconds", "in about 3 hours". */
function when(wait?: number): string {
  if (!wait || (wait > 45 && wait < 90)) return 'in a minute';
  if (wait <= 45) return `in ${Math.ceil(wait / 5) * 5} seconds`;
  if (wait < 5_400) return `in ${Math.round(wait / 60)} minutes`;
  return wait < 129_600 ? `in about ${Math.round(wait / 3600)} hours` : `in about ${Math.round(wait / 86_400)} days`;
}

// ── Where to put it right ─────────────────────────────────────────────────────────────────────────────────────────

const CREDIT_PAGES: Record<string, string> = {
  anthropic: 'https://platform.claude.com/settings/billing',
  openai: 'https://platform.openai.com/settings/organization/billing',
  openrouter: 'https://openrouter.ai/settings/credits',
  groq: 'https://console.groq.com/settings/billing',
  deepseek: 'https://platform.deepseek.com/top_up',
};
const LIMIT_PAGES: Record<string, string> = {
  anthropic: 'https://platform.claude.com/settings/limits',
  openai: 'https://platform.openai.com/settings/organization/limits',
};

/** A page of the account's that the service named in its reply, taken only when it is at the service's own address. */
function pageIn(words: string, host = ''): string | undefined {
  const site = host.split('.').length > 2 ? host.slice(host.indexOf('.') + 1) : host;
  for (const [address] of words.matchAll(/https:\/\/[^\s"'<>\\)]+/g)) {
    try {
      const url = new URL(address.replace(/[.,;:]+$/, ''));
      if (site.includes('.') && (url.hostname === site || url.hostname.endsWith(`.${site}`)) && /billing|credit|settings|account|limit|usage|plan/i.test(url.pathname)) return url.href;
    } catch {}
  }
  return undefined;
}
const link = (label: string, place: string | undefined): Pick<Failure, 'link'> => (place ? { link: { label, place } } : {});

// ── What each reply means ─────────────────────────────────────────────────────────────────────────────────────────

const REFUSED = /\b(?:refusal|sensitive|content_filter|content_policy_violation|invalid_prompt|safety|image_safety|prohibited_content|blocklist|spii|recitation)\b/i;
const REFUSED_WORDS = /refused to complete the request|\bflagged\b|content management policy/i;
/** The library knows how the big services say a question is too long; every small server has a way of its own. */
const TOO_LONG = /context_length_exceeded|request_too_large/i;
const TOO_LONG_WORDS = /context[\s_-]*(?:length|window|size|limit)|\bn_ctx\b|maximum context|than the context|too many (?:input|prompt) tokens|(?:prompt|input|request) (?:is )?too (?:long|large)/i;
/** "Too many tokens, please wait": too fast, not too long. */
const TOO_FAST = /rate[\s_-]*limit|too many requests|please wait|try again (?:in|later)/i;
/** The conversation itself was turned down: an edited or an oddly ordered history. A new chat is free of it. */
const BROKEN_CHAT = /different conversation|tool_use_id|tool_result|tool_call_id|followed by tool messages|function (?:call|response) (?:turn|parts)|roles must alternate|must end with a user|prefill/i;
const NO_TOOLS = /\b(?:tools?|functions?)\b[^.]{0,80}(?:not (?:supported|enabled|available)|unsupported|requires? )|support\b[^.]{0,60}\b(?:tools?|functions?)\b/i;
const NO_CREDIT = /insufficient_(?:quota|balance|funds|credits?)|billing_(?:error|not_active)|payment_required/i;
const NO_CREDIT_WORDS = /credit balance is too low|insufficient (?:credits?|balance|funds)|(?:out of|no|not enough|more|any|all available) credits?\b|credits? (?:are|is|have been) (?:depleted|exhausted|used)|exceeded your current quota/i;
const AT_LIMIT = /spend_limit|hard_limit|usage_limit|per_?day/i;
const AT_LIMIT_WORDS = /(?:spend(?:ing)?|usage|budget|monthly|weekly|daily|key) limits?\b|per[- ]day\b|out of budget|budget (?:has been )?exceeded/i;
const BAD_KEY = /authentication_error|invalid_api_key|api_key_invalid|unauthenticated/i;
const BAD_KEY_WORDS = /(?:invalid|incorrect|expired|missing|no) (?:x-)?api[ -]key|api key (?:is |was )?(?:not valid|invalid|expired|missing|reported)/i;
const NOT_ALLOWED = /must be verified|access grant|data retention enabled|(?:does not|doesn['’]t) have access to|\blimit: 0\b/i;
const NOT_FROM_HERE = /unsupported_country|region,? or territory|location is not supported/i;
const NO_MODEL = /model_not_found|not_found_error|model_decommissioned|model_not_supported/i;
const NO_MODEL_WORDS = /model[^.]{0,80}(?:not[\s_-]*found|does not exist|doesn['’]t exist|is not supported|unknown|no access|decommissioned|no longer)|not a valid model|no such model|no endpoints found|no allowed providers/i;
const NO_MEMORY = /out of memory|cannot allocate|(?:not enough|insufficient|requires more) [a-z ]*memory|\boom\b/i;
const STARTING = /loading model|still loading|warming up/i;
const BUSY = /rate[\s_-]*limit|overloaded|too[\s_]many[\s_]requests|resource_exhausted|unavailable|throttl|high demand|at capacity/i;
const FAULT = /api_error|server_error|timeout_error|internal (?:server )?error|server had an error|bad gateway|gateway time-?out|provider returned (?:an )?error|malformed_function_call|unexpected_tool_call/i;
const DROPPED = /ended (?:before|without)|terminated|socket hang up|other side closed|premature|network_error/i;
const NO_WAY_THROUGH = /could not connect|connection error|fetch failed|econn|enotfound|eai_again|etimedout|und_err/i;

/** A request bigger than the account may send in a whole minute: waiting would never help. */
function overTheMinute(words: string): boolean {
  const [, limit, wanted] = /limit:? ([\d,]+)[^]*?requested:? ([\d,]+)/i.exec(words) ?? [];
  return !!wanted && /per min|\btpm\b/i.test(words) && number(wanted) > number(limit);
}
const number = (digits: string): number => Number(digits.replaceAll(',', ''));

/** What a failed request comes down to. */
export async function failureOf(t: Trouble): Promise<Failure> {
  const { status, names, words, retryAfter } = read(t);
  const { from, model } = t;
  const wait = retryAfter !== undefined ? { retryAfter } : {};
  const is = (name: RegExp, sentence?: RegExp) => name.test(names) || (sentence ?? name).test(words);
  const { isContextOverflow } = await import('@earendil-works/pi-ai/utils/overflow');
  const here = t.own === 'this-pc';
  const theAi = here ? 'The AI on this PC' : from;

  if (REFUSED.test(names) || REFUSED_WORDS.test(words)) return { kind: 'refused', words: `${model} declined to answer this. Ask it another way, or choose another model.` };
  if (t.own && NO_MEMORY.test(words)) return { kind: 'other', words: `${here ? 'This PC' : 'The computer it runs on'} doesn’t have enough free memory for ${model}. Close other apps there, or choose a smaller model in Settings › AI.`, link: TO_MODELS };
  if (overTheMinute(words)) return { kind: 'too-long', words: `Your ${from} account can only send so much in a minute, and it ran out of room for this question. Ask about fewer notes at once, or raise the limit with ${from}.`, ...link('See your limits', LIMIT_PAGES[t.service ?? ''] ?? pageIn(words, t.host)) };
  if (is(TOO_LONG, TOO_LONG_WORDS) || (status !== 429 && !TOO_FAST.test(words) && isContextOverflow({ stopReason: 'error', errorMessage: words } as Parameters<typeof isContextOverflow>[0])) || (status === 413 && !BUSY.test(words))) return tooLong(model);
  if (BROKEN_CHAT.test(words)) return { kind: 'other', words: `${from} couldn’t follow this chat. Start a new chat and ask again.` };
  if (NO_TOOLS.test(words) || ([400, 404, 422].includes(status) && /\b(?:tools?|functions?)\b/i.test(words))) return { kind: 'other', detail: 'no-tools', words: `${model} can’t use Ironleaf’s tools, so it can’t look through your notes or change them. Choose another model in Settings › AI.`, link: TO_MODELS };
  if (NOT_ALLOWED.test(words)) return { kind: 'model', words: `Your ${from} account isn’t set up to use ${model}. Check the account with ${from}, or choose another model in Settings › AI.`, link: TO_MODELS };
  if (is(AT_LIMIT, AT_LIMIT_WORDS)) {
    // A short wait beside a day's or a month's limit is not when it starts again.
    const known = !!retryAfter && retryAfter > 60;
    return { kind: 'limit', words: `Your ${from} account has used all it is allowed for now. Try again ${known ? when(retryAfter) : 'later'}, or raise its limit with ${from}.`, ...link('See your limits', LIMIT_PAGES[t.service ?? ''] ?? pageIn(words, t.host)), ...(known ? wait : {}) };
  }
  // Gemini says "exceeded your current quota" of a busy minute too.
  if (status === 402 || NO_CREDIT.test(names) || (NO_CREDIT_WORDS.test(words) && !(t.service === 'google' && /current quota/i.test(words)))) return { kind: 'credit', words: `Your ${from} account is out of credit. Add some with ${from}, then try again.`, ...link('Add credit', CREDIT_PAGES[t.service ?? ''] ?? pageIn(words, t.host)) };
  // A page of its own instead of a reply: something on the way, a workplace's web filter for one, stopped the request.
  if ([403, 407, 511].includes(status) && isPage(t.body)) return { kind: 'offline', words: `Something on this network stopped Ironleaf from reaching ${from}. Try another network, or ask whoever looks after this one.` };
  if (NOT_FROM_HERE.test(names) || NOT_FROM_HERE.test(words)) return { kind: 'other', words: `${from} doesn’t work from where you are. Choose another connection in Settings › AI.`, link: TO_MODELS };
  if (status === 401 || status === 403 || is(BAD_KEY, BAD_KEY_WORDS)) return { kind: 'key', words: 'The key was refused. Check it in Settings › AI.', link: TO_MODELS };
  if (t.own && (status === 503 || STARTING.test(words))) return { kind: 'busy', words: `${theAi} is still starting up. Wait a moment and try again.`, ...wait };
  if (status === 404 || is(NO_MODEL, NO_MODEL_WORDS)) {
    if (t.own && /model/i.test(words)) return { kind: 'model', words: `${model} isn’t installed ${here ? 'on this PC' : `with ${from}`} yet. Check its name in Settings › AI.`, link: TO_MODELS };
    if (!t.service && !/model/i.test(names + words)) return { kind: 'model', words: `${from} has nothing at that address, or no model named ${model}. Check the connection in Settings › AI.`, link: TO_MODELS };
    return { kind: 'model', words: `${from} doesn’t offer that model. Choose another model in Settings › AI.`, link: TO_MODELS };
  }
  if ([429, 503, 529].includes(status) || is(BUSY)) return { kind: 'busy', words: `${from} is busy right now. Try again ${when(retryAfter)}.`, ...wait };
  if (status >= 500 || is(FAULT)) return { kind: 'other', detail: 'fault', words: `${theAi} had a problem of its own and couldn’t answer. Try again in a minute.`, ...wait };
  if (status) return { kind: 'other', words: `${from} couldn’t take this request. Start a new chat and try again. If it keeps happening, choose another model in Settings › AI.` };
  if (DROPPED.test(words) || (t.status && NO_WAY_THROUGH.test(words))) return dropped(t);
  if (t.unreachable !== undefined || NO_WAY_THROUGH.test(words)) return outOfReach(t, t.unreachable || /could not connect to the model provider: ([^]+)/i.exec(words)?.[1]);
  return { kind: 'other', words: `${from} couldn’t answer this time. Try again. If it keeps happening, choose another model in Settings › AI.` };
}

function outOfReach(t: Trouble, why?: string): Failure {
  if (t.own === 'this-pc') return { kind: 'offline', words: `The AI on this PC isn’t running right now. Start ${t.from} and try again.` };
  if (t.own) return { kind: 'offline', words: `${t.from}${t.own === 'network' ? ', on your network,' : ''} isn’t answering. Check that it is running and that this PC is ${t.own === 'network' ? 'on the same network' : 'online'}, then try again.` };
  return { kind: 'offline', words: `${t.from} couldn’t be reached${why ? `: ${why.trim()}` : '. Check this PC’s internet connection and try again.'}` };
}

/** The connection went before the answer was finished; or, with nothing written, the service ended it without one. */
export const dropped = (t: Pick<Trouble, 'from' | 'begun'>): Failure => ({ kind: 'other', detail: 'cut-off', words: t.begun ? `${t.from} stopped part way through the answer. Try again.` : `${t.from} ended without an answer. Try again, or ask it another way.` });

/** Nothing has come for too long. */
export const wentQuiet = (t: Pick<Trouble, 'from' | 'own' | 'begun'>): Failure => ({
  kind: 'other',
  detail: 'quiet',
  words: t.own && !t.begun ? `${t.own === 'this-pc' ? 'The AI on this PC' : t.from} took too long to start answering. Make sure it is running, or choose a smaller model in Settings › AI.` : `${t.from} stopped sending anything, so Ironleaf ended the reply. Try again.`,
});

/** An Ironleaf AI failure: its words are the plan's own (shared/ironleaf-ai.ts). */
export function hostedFailure({ code, words, next, retryAfter }: { code: string; words: string; next?: AiNext; retryAfter?: number }): Failure {
  const kinds: Record<string, Failure['kind']> = { ai_not_in_plan: 'model', no_plan: 'model', ai_payment_due: 'credit', ai_allowance_used: 'limit', ai_rate_limited: 'busy', ai_paused: 'busy', ai_too_large: 'too-long', signed_out: 'key', device: 'key', offline: 'offline' };
  const links: Partial<Record<NonNullable<AiNext>, Failure['link']>> = { topup: { label: 'Top up', place: 'settings:account' }, plans: { label: 'See the plans', place: 'settings:account' }, settings: TO_MODELS, 'sign-in': TO_ACCOUNT };
  const kind = kinds[code] ?? 'other';
  return { kind, ...(code === 'ai_provider_error' ? { detail: 'fault' as const } : {}), words, ...(next && links[next] ? { link: links[next] } : {}), ...(kind === 'busy' && retryAfter ? { retryAfter } : {}) };
}

// ── Asking again ──────────────────────────────────────────────────────────────────────────────────────────────────

/** The longest a person is kept waiting before a second try. Asked to wait longer, the app says so instead. */
const LONGEST_WAIT = 20;

/**
 * How long to leave it before sending the same request again, in ms; null when that can't help (no credit, a refused key,
 * a model that is gone, too much to hold, a refusal) or has been tried enough. `waits`: the pause before each try.
 */
export function tryAgainIn(failure: Failure, tries: number, waits: readonly number[]): number | null {
  const passes = failure.kind === 'busy' || failure.kind === 'offline' || failure.detail === 'fault' || failure.detail === 'cut-off';
  // With no way through at all, once is enough to tell a blip from a network that is down.
  if (!passes || tries >= (failure.kind === 'offline' ? 1 : waits.length)) return null;
  if (failure.retryAfter === undefined) return waits[tries];
  return failure.retryAfter <= LONGEST_WAIT ? Math.max(failure.retryAfter * 1000, waits[tries]) : null;
}

/**
 * How much shorter an answer the service would have taken, when what stood in the way was the length asked for: more than
 * the model writes, more than the room its question leaves, more than the credit pays for, or more than one minute's
 * allowance (some count the whole length asked for, written or not). Null when that wasn't it.
 */
export function shorterAnswer(t: Trouble, asked: number): number | null {
  const { status, words } = read(t);
  if (![400, 402, 413, 422, 429].includes(status)) return null;
  const [, afford] = /can only afford ([\d,]+)/i.exec(words) ?? [];
  if (afford) return number(afford);
  // The whole of it against what there is room for...
  const [, limit, wanted] = /limit:? ([\d,]+)[^]*?requested:? ([\d,]+)/i.exec(words) ?? /maximum context length is ([\d,]+)[^]*?requested (?:about )?([\d,]+)/i.exec(words) ?? [];
  if (wanted) return number(wanted) > number(limit) ? number(limit) - (number(wanted) - asked) : null;
  // ... or the question alone against it ...
  const [, sent, , holds] = /([\d,]+) \+ ([\d,]+) > ([\d,]+)/.exec(words) ?? [];
  if (holds) return number(holds) - number(sent);
  const [, whole, question] = /maximum context length is ([\d,]+)[^]*? (?:has|with) ([\d,]+) (?:input|prompt) tokens/i.exec(words) ?? [];
  if (question) return number(whole) - number(question);
  // ... or the most the model writes.
  const [, most] = (/max_?\w*tokens/i.test(words) && /(?:at most|less than or equal to|<=|>|\[\d+,)\s*`?([\d,]+)/i.exec(words)) || [];
  return most ? number(most) : null;
}
