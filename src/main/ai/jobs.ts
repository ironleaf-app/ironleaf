// The one door for what the AI does in one go: a notebook's answer, a meeting's minutes, a file's summary, a property.
// Each job names the notes and files its words came from. The door asks the privacy gate about every one of them for the
// model that is about to answer, leaves out what that model may not read and says so, puts the rest in a fence, asks, and
// writes in the privacy trail what was read. Only this file and the chat (src/main/ai.ts) ask a model anything:
// tests/ai-one-door.test.mjs holds the rest to it.

import { allLeft, leftOut, thingsAre, type LeftOut, type Wrap } from '../../shared/ai-jobs';
import { IRONLEAF_AI_ID } from '../../shared/ironleaf-ai';
import { isPrivatePath } from '../../shared/private';
import { levelLabel, UNREADABLE, type Destination } from '../../shared/sensitivity';
import { goesTo, type Gate } from '../agent-gate';
import { AiService } from '../ai';
import type { VaultIndex } from '../indexer';
import type { ModelsService } from '../models';
import type { ChatMessageIn, ModelChoice, StreamResult } from '../providers/types';
import type { SettingsStore } from '../settings';
import { cleanName, cleanWords, FENCE_RULES, fenced, fenceTag, type FenceKind } from './fence';

/** Every job: what the privacy trail calls it, and whether the smaller helper model will do. */
const JOBS = {
  notebook: { what: 'an answer from your sources', small: false },
  studio: { what: 'a page made from your sources', small: false },
  review: { what: 'the weekly look-over', small: false },
  actions: { what: 'finding a meeting’s other actions', small: false },
  template: { what: 'a note made from a template', small: true },
  prep: { what: 'a meeting’s prep sheet', small: true },
  transcript: { what: 'a meeting’s notes', small: false },
  minutes: { what: 'a meeting’s minutes', small: false },
  'meeting-job': { what: 'what a meeting changed', small: false },
  'live-meeting': { what: 'help during a meeting', small: false },
  areas: { what: 'sorting notes into areas', small: true },
  summary: { what: 'a file’s summary', small: true },
  property: { what: 'filling in a property', small: true },
  write: { what: 'writing in a note', small: false },
  links: { what: 'link suggestions', small: true },
  document: { what: 'a designed document', small: false },
  arrange: { what: 'setting out a page', small: false },
  head: { what: 'sorting what you typed', small: true },
  answers: { what: 'finding what answers your questions', small: true },
  usual: { what: 'finding what a project is missing', small: true },
  dictation: { what: 'tidying dictation', small: true },
  stickies: { what: 'grouping stickies', small: true },
  talk: { what: 'a spoken chat', small: false },
  recording: { what: 'writing down a recording', small: false },
} as const satisfies Record<string, { what: string; small: boolean }>;
export type JobKind = keyof typeof JOBS;

/** Words that go into a job, and the note or file they came from. */
export interface Source {
  /** From the top of the vault. */
  path: string;
  /** A function when they depend on which other notes may be spoken of. Left out: the job only names it. */
  words?: string | ((may: (path: string) => boolean) => string);
  /** What the job is about: without it, nothing is asked. */
  needed?: boolean;
  /** What the model calls it. Left out: its file name. */
  title?: string;
  /** Left out: a note or a file, by its name. */
  kind?: FenceKind;
  /** What an answer points at to say where a fact came from. */
  id?: string;
  /** Other notes whose words are in it as well: it goes only when they all may. */
  with?: string[];
}

/** What a job may use, once the gate has been asked. */
export interface Given extends Wrap {
  /** Each source that may go, in its block. */
  readonly pieces: readonly { path: string; id?: string; block: string }[];
  /** All of them, one after another. */
  readonly all: string;
  /** Whether another note or file may be spoken of (a line that names one), or a picture shown. */
  may(path: string): boolean;
  /** How many things that look like passwords have been taken out so far. */
  readonly secrets: number;
  /** More words from outside, in a block of their own. */
  fence(words: string, o: { from: string; kind?: FenceKind }): string;
  /** A name from outside, for a line of the app's own. */
  name(words: string): string;
  /** Words from outside with nothing around them, for somewhere that doesn't know the fence. */
  clean(words: string): string;
}

export interface JobAsk {
  kind: JobKind;
  /** Where its words came from. Empty only when they are all the person's own, typed or spoken for this. */
  sources: Source[];
  system: string;
  /** What is asked: the sources go before it, or it is handed them to put where they belong. */
  user: string | ((given: Given) => string);
  /** The answer goes back over the words themselves, so nothing may be taken out of them on the way: words holding what
   *  looks like a password are refused, not sent with a gap. */
  whole?: boolean;
  timeoutMs?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface JobDone<T> {
  /** The answer, or null. A written one that was cut short comes with what there is of it and `error`. */
  reply: T | null;
  /** Why there is no answer, or not all of it, in words for the person. */
  error?: string;
  /** What was kept from the model, for a line beside the answer. */
  left?: LeftOut;
}

export interface Job {
  /** An answer in a shape: `shape` reads the model's JSON and gives null when it isn't one. */
  <T>(ask: JobAsk & { shape: (reply: unknown) => T | null | undefined }): Promise<JobDone<T>>;
  /** A written answer. */
  (ask: JobAsk): Promise<JobDone<string>>;
}

/** What the size of the model that answers leaves for notes and files. */
export interface Room {
  /** How many tokens it holds, or a careful guess; null when nobody can say. */
  tokens: number | null;
  /** The most letters of them that fit beside the rules and an answer. No limit while its size is only guessed at. */
  letters: number;
  /** It runs on this computer, where reading is slow. */
  here: boolean;
}

export type Asks = Pick<AiService, 'askJson' | 'askTurns'>;

export interface JobsDeps {
  /** The one-shot asks on a model chosen for the job. */
  asks(model: ModelChoice | null): Asks;
  models: Pick<ModelsService, 'effectiveChoice' | 'view' | 'contextWindowFor'> & {
    /** The smaller model of the same connection, for side jobs (null: none, or switched off). */
    small?(choice: ModelChoice | null | undefined): ModelChoice | null;
    /** How many tokens a model holds, and whether that is known or a careful guess. */
    room?(choice: ModelChoice | null | undefined): Promise<{ window: number; known: boolean }>;
  };
  /** The model the person chose. */
  model(): ModelChoice | null;
  /** Whether it can answer now, and what to say when it can't. */
  ready(): { ready: boolean; note?: string | null };
  /** The side chat's gate, for words that go there (null: no notes are open). */
  gate(to: Destination): Gate | null;
  now?(): number;
}

/** The chat's one-shot asks, on a model chosen for the job whatever the chat is set to. */
export const asksOn =
  (settings: SettingsStore, index: VaultIndex, models: ModelsService) =>
  (model: ModelChoice | null): Asks =>
    new AiService(Object.create(settings, { raw: { get: () => ({ ...settings.raw, model }) } }) as SettingsStore, index, models);

const NO_MODEL = 'No model is set up yet. Choose one in Settings › AI.';
const TOO_SLOW = 'The model took too long to answer. Try again.';
const NOT_READ = 'The model’s answer couldn’t be read. Try again.';
const HOLDS_SECRET = 'Something in these words looks like a password, a key or a card number, so they weren’t sent. Choose a part without it.';
/** The same note read again for the same job within this long is one line in the trail, not another. */
const ONE_LINE_MS = 5 * 60_000;
/** A third of what a model holds is for its answer; the rest goes at about this many letters to a token, less some for the
 *  question and the names around what it is given. */
const ANSWER_SHARE = 1 / 3, LETTERS_A_TOKEN = 3.2, AROUND = 2_000;
/** What is sent to Ironleaf AI comes off the person's credits: a plan that would take more is no reason to send more. */
const PLAN_TOKENS = 100_000;

const both = (l: LeftOut) => [...l.closed, ...l.elsewhere];
const nameOf = (path: string) => (path.split('/').pop() ?? path).replace(/\.md$/i, '');
const kindOf = (path: string): FenceKind => (/\.md$/i.test(path) ? 'note' : 'file');

class Pack implements Given {
  secrets = 0;
  fences = 0;
  readonly pieces: { path: string; id?: string; block: string }[];
  constructor(
    sources: Source[],
    private to: Destination,
    readonly may: (path: string) => boolean,
    readonly tag: string,
  ) {
    this.pieces = sources.flatMap((s) => (s.words === undefined ? [] : [{ path: s.path, ...(s.id ? { id: s.id } : {}), block: this.fence(typeof s.words === 'string' ? s.words : s.words(may), { from: s.title ?? nameOf(s.path), kind: s.kind ?? kindOf(s.path), ...(s.id ? { id: s.id } : {}) }) }]));
  }
  get all(): string {
    return this.pieces.map((p) => p.block).join('\n\n');
  }
  fence(words: string, o: { from: string; kind?: FenceKind; id?: string }): string {
    const { text, secrets } = fenced(words, { kind: 'note', ...o, to: this.to, tag: this.tag });
    this.secrets += secrets;
    this.fences++;
    return text;
  }
  name(words: string): string {
    return cleanName(words, this.to);
  }
  clean(words: string): string {
    const { text, secrets } = cleanWords(words, this.to);
    this.secrets += secrets;
    return text;
  }
  /** An answer without the blocks a small model sometimes writes back. */
  bare<T>(v: T): T {
    if (typeof v === 'string') return v.replace(new RegExp(`</?[a-z]+-${this.tag}[^>]*>\\n?`, 'g'), '') as T;
    if (Array.isArray(v)) return v.map((x) => this.bare(x)) as T;
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, this.bare(x)])) as T;
    return v;
  }
}

export function makeJobs(d: JobsDeps) {
  const now = d.now ?? Date.now;
  const noted = new Map<string, number>();

  /** The model that answers this kind of job, and where its words go. `own`: the person's own, for a job whose helper has gone. */
  function answers(kind: JobKind, own = false): { model: ModelChoice | null; to: Destination; helper?: boolean } {
    const model = d.models.effectiveChoice(d.model());
    const to = goesTo(d.models, model);
    const small = JOBS[kind].small && model && !own ? (d.models.small?.(model) ?? null) : null;
    // The helper answers only where the person's own model would: never from this computer to a service.
    return small && (to !== 'here' || goesTo(d.models, small) === 'here') ? { model: small, to: goesTo(d.models, small), helper: true } : { model, to };
  }

  /** Why nothing may go, for the person. */
  function refused(paths: string[], elsewhere: string[], gate: Gate | null): string {
    if (!gate) return 'Open your notes first.';
    if (paths.every(isPrivatePath)) return 'Private notes aren’t sent to the AI.';
    if (gate.whyNot?.('open') === UNREADABLE) return 'Your privacy settings couldn’t be read, so every note is closed to AI until you put them right (Settings › Privacy and secrets).';
    const one = paths.length === 1;
    if (paths.every((p) => gate.never?.(p))) return one ? `You keep this ${thingsAre(paths)} from every AI. Let it be read again on the page “What the AI has seen”.` : 'You keep all of these from every AI. Let them be read again on the page “What the AI has seen”.';
    if (elsewhere.length === paths.length) return `Only a model on your own computer may read ${one ? `this ${thingsAre(paths)}` : 'these'}, and the one you use now runs somewhere else. Choose another in Settings › AI, or change this in Settings › Privacy and secrets.`;
    if (one) return `This ${thingsAre(paths)} is marked ${levelLabel(gate.level(paths[0]))}, which the assistant isn’t allowed (Settings › Privacy and secrets).`;
    return 'Everything this needs is closed to AI. You can change that in Settings › Privacy and secrets.';
  }

  interface Sifted<S> {
    items: S[];
    left?: LeftOut;
    /** Set when there was something and none of it may go. */
    error?: string;
    gate: Gate | null;
  }
  function sort<S extends { path: string; with?: string[]; needed?: boolean }>(items: S[], to: Destination): Sifted<S> {
    const gate = d.gate(to);
    const all = (g: Gate | null, i: S) => !!g && [i.path, ...(i.with ?? [])].every((p) => g.sees(p));
    const ok = items.filter((i) => all(gate, i));
    if (ok.length === items.length) return { items: ok, gate };
    const out = items.filter((i) => !ok.includes(i));
    const paths = [...new Set(out.map((i) => i.path))];
    const here = to === 'here' ? null : d.gate('here');
    const elsewhere = [...new Set(out.filter((i) => all(here, i)).map((i) => i.path))];
    const closed = paths.filter((p) => !elsewhere.includes(p));
    const needed = [...new Set(out.filter((i) => i.needed).map((i) => i.path))];
    const why = needed.length ? needed : ok.length ? [] : paths;
    return { items: ok, gate, left: leftOut(closed, elsewhere, 0), ...(why.length ? { error: refused(why, elsewhere.filter((p) => why.includes(p)), gate) } : {}) };
  }

  /** One line in the trail for the lot, once for the same notes and job in a short while. */
  function note(gate: Gate | null, kind: JobKind, paths: string[], action: 'read' | 'listed' | 'refused'): void {
    const at = now();
    for (const [k, t] of noted) if (at - t > ONE_LINE_MS) noted.delete(k);
    const fresh = [...new Set(paths)].filter((p) => !noted.has(`${action}\n${kind}\n${p}`));
    for (const p of fresh) noted.set(`${action}\n${kind}\n${p}`, at);
    if (fresh.length) gate?.lot(fresh, action, `for ${JOBS[kind].what}`);
  }

  interface Packed {
    given: Pack;
    left(): LeftOut | undefined;
    /** Writes in the trail that they were read: called as they go. */
    sent(): void;
  }
  /** Gate and fence: what a job may use on its way to `to`. */
  function pack(kind: JobKind, sources: Source[], to: Destination, tag = fenceTag()): Packed | { given: null; left: () => LeftOut | undefined; error: string } {
    const sifted = sort(sources, to);
    const { gate, items } = sifted;
    if (sifted.left) note(gate, kind, both(sifted.left), 'refused');
    // Names alone are nothing to work from: something with words has to be left.
    const worded = sources.filter((s) => s.words !== undefined);
    const error = sifted.error ?? (worded.length && !items.some((s) => s.words !== undefined) ? sort(worded, to).error : undefined);
    if (error) return { given: null, left: () => sifted.left, error };
    const given = new Pack(items, to, (p) => !!gate?.sees(p), tag);
    return {
      given,
      left: () => allLeft(sifted.left, leftOut([], [], given.secrets)),
      sent: () => {
        note(gate, kind, items.filter((s) => s.words !== undefined).flatMap((s) => [s.path, ...(s.with ?? [])]), 'read');
        note(gate, kind, items.filter((s) => s.words === undefined).map((s) => s.path), 'listed');
      },
    };
  }

  interface Ready extends Packed {
    asks: Asks;
    /** The smaller helper model answers. */
    helper: boolean;
  }
  /** Everything before the asking, or why there will be none. */
  function open(kind: JobKind, sources: Source[], tag?: string, own = false): Ready | { error: string; left?: LeftOut } {
    const status = d.ready();
    // With no model yet, a note closed to any of them says that first: choosing a model wouldn't help.
    if (!status.ready) return { error: sort(sources, 'here').error ?? status.note ?? NO_MODEL };
    const { model, to, helper = false } = answers(kind, own);
    const p = pack(kind, sources, to, tag);
    return p.given ? { ...p, asks: d.asks(model), helper } : { error: p.error, left: p.left() };
  }
  /** Its own clock running out is not the person pressing Stop. */
  const stopped = (error: string, signal?: AbortSignal) => (error === 'Stopped.' && !signal?.aborted ? TOO_SLOW : error);
  const systemFor = (system: string, given: Pack) => (given.fences ? `${system}\n\n${FENCE_RULES}` : system);
  const done = <T>(reply: T | null, error: string | undefined, left: LeftOut | undefined): JobDone<T> => ({ reply, ...(error ? { error } : {}), ...(left ? { left } : {}) });

  const job = (async <T>(ask: JobAsk & { shape?: (reply: unknown) => T | null | undefined }, own = false): Promise<JobDone<T | string>> => {
    const o = open(ask.kind, ask.sources, undefined, own);
    // The person never chose the helper, so when its service no longer has it, their own model does the job.
    const gone = (failure: { kind: string } | undefined): boolean => 'helper' in o && o.helper && failure?.kind === 'model';
    if ('error' in o) return done<string>(null, o.error, o.left);
    const { asks, given, left } = o;
    const user = typeof ask.user === 'string' ? [given.all, ask.user].filter(Boolean).join('\n\n') : ask.user(given);
    if (ask.whole && given.secrets) return done<string>(null, HOLDS_SECRET, undefined);
    o.sent();
    const system = systemFor(ask.system, given);
    const timeoutMs = ask.timeoutMs ?? 120_000;
    const why = (error: string) => stopped(error, ask.signal);
    const again = () => (job as unknown as (ask: JobAsk, own: boolean) => Promise<JobDone<T | string>>)(ask, true);
    if (ask.shape) {
      const { reply, error, failure } = await asks.askJson(system, user, timeoutMs, ask.maxTokens ?? 4000, ask.signal ? { signal: ask.signal } : {});
      if (gone(failure)) return again();
      if (error || reply === null) return done<T>(null, why(error ?? NOT_READ), left());
      const read = ask.shape(given.bare(reply));
      return read === null || read === undefined ? done<T>(null, NOT_READ, left()) : done<T>(read, undefined, left());
    }
    const timeout = AbortSignal.timeout(timeoutMs);
    const r = await asks.askTurns(system, [{ role: 'user', text: user }], { signal: ask.signal ? AbortSignal.any([ask.signal, timeout]) : timeout, maxTokens: ask.maxTokens ?? 3000 });
    if (gone(r.failure)) return again();
    const text = given.bare(r.text);
    const error = r.error ? why(r.error) : r.stopReason === 'aborted' ? (ask.signal?.aborted ? 'Stopped.' : TOO_SLOW) : r.stopReason === 'length' ? 'The answer was cut off. Try again.' : text.trim() ? undefined : 'The model didn’t answer. Try again.';
    return done<string>(text.trim() ? text : null, error, left());
  }) as Job;

  return {
    job,
    /** The gate this kind of job goes through, for what must be sorted out before it is asked (null: no notes are open). */
    gateFor: (kind: JobKind): Gate | null => d.gate(answers(kind).to),
    /** Which notes and files a job may read, before it goes through them (a notebook with hundreds of sources). `to` for
     *  words that go somewhere other than the job's own model. */
    sift<S extends { path: string; with?: string[]; needed?: boolean }>(kind: JobKind, items: S[], to = answers(kind).to): { items: S[]; left?: LeftOut; error?: string } {
      const { items: ok, left, error, gate } = sort(items, to);
      if (left) note(gate, kind, both(left), 'refused');
      return { items: ok, ...(left ? { left } : {}), ...(error ? { error } : {}) };
    },
    /** How much one ask of this kind can carry beside its rules, so a long transcript goes in parts that fit and a notebook
     *  reads as much as its model can: one that is sent more than it holds loses the start of it, or turns it down. */
    async room(kind: JobKind, rules = ''): Promise<Room> {
      const { model, to } = answers(kind);
      const size = await (d.models.room ? d.models.room(model).then((r) => ({ tokens: r.window, known: r.known })) : Promise.resolve(d.models.contextWindowFor?.(model))).catch(() => null);
      const tokens = Math.min(size?.tokens ?? 0, model?.provider === IRONLEAF_AI_ID ? PLAN_TOKENS : Infinity);
      const letters = Math.floor(tokens * (1 - ANSWER_SHARE) * LETTERS_A_TOKEN) - rules.length - AROUND;
      return { tokens: tokens || null, letters: size?.known ? Math.max(2_000, letters) : Infinity, here: to === 'here' };
    },
    /** A job that goes back and forth (a design, drawn and looked at): each turn through the same door. `tag` is one
     *  `fenceTag()` for all of its turns, so a service can keep what they share. */
    async turns(ask: { kind: JobKind; sources: Source[]; system: string; messages: (given: Given) => ChatMessageIn[]; tag?: string; signal: AbortSignal; timeoutMs?: number; maxTokens: number }): Promise<StreamResult & { left?: LeftOut }> {
      const o = open(ask.kind, ask.sources, ask.tag);
      if ('error' in o) return { text: '', stopReason: 'error', error: o.error, ...(o.left ? { left: o.left } : {}) };
      const messages = ask.messages(o.given);
      o.sent();
      const r = await o.asks.askTurns(systemFor(ask.system, o.given), messages, { signal: ask.timeoutMs ? AbortSignal.any([ask.signal, AbortSignal.timeout(ask.timeoutMs)]) : ask.signal, maxTokens: ask.maxTokens });
      const left = o.left();
      return { ...r, text: o.given.bare(r.text), ...(r.error ? { error: stopped(r.error, ask.signal) } : {}), ...(left ? { left } : {}) };
    },
    /** What may go to something that isn't asked here: Ironleaf's own live meeting service, a spoken chat. The same gate,
     *  fence and trail. `left()` is read once everything has been taken from `given`. */
    give(kind: JobKind, sources: Source[], to: Destination): { given: Given | null; left(): LeftOut | undefined; error?: string } {
      const p = pack(kind, sources, to);
      if (p.given) p.sent();
      return p;
    },
  };
}
export type Jobs = ReturnType<typeof makeJobs>;
