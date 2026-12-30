// One answer, from the question to its last word. The model writes, or asks for tools; the tools' answers go back and it
// goes on. What was sent is only ever added to, never rewritten, so a model service can keep it from one step to the
// next and a model that thinks between steps sees its own thinking as it left it.
//
// It always ends in words. An answer that has gone on long enough is told to finish, once, with the same tools still on
// the table and none of them run. A request that fails is never followed by another: what to say then is written here.

import type { ChatStep } from '../../shared/types';
import { forPerson } from '../agent';
import { extractTextToolCalls, normalizeToolCalls } from '../biz-local-ai';
import type { ChatMessageIn, Failure, StreamResult, ToolCall, Usage } from '../providers/types';
import { addUsage } from '../providers/usage';
import { MarkStream, type Seen } from './cite';
import { tokens } from './history';
import type { Did, Hands } from './tools';
import { admitsNotReading, announcesWork, asksAgain, asksForJob, calledLateTooSoon, claimsWork, offersToLook, saysGo } from './words';

export interface Limits {
  /** Turns of the model. */
  steps: number;
  /** Turns while nothing has been made, changed or put in front of the person: looking comes to an end sooner. */
  looks: number;
  /** Tool calls altogether. */
  calls: number;
  ms: number;
  /** Calls in a row that got nowhere (refused, failed, asked before). */
  stuck: number;
}

export const LIMITS: Limits = { steps: 80, looks: 40, calls: 260, ms: 20 * 60_000, stuck: 8 };
/** Ironleaf's own AI, where the person's allowance pays for every turn. */
export const PAID_LIMITS: Limits = { steps: 30, looks: 14, calls: 70, ms: 12 * 60_000, stuck: 5 };
/** A small model on the person's own computer. */
export const SMALL_LIMITS: Limits = { steps: 8, looks: 5, calls: 14, ms: 15 * 60_000, stuck: 3 };

/** The most of one tool's answer that goes to the model, in characters. */
const ANSWER_CHARS = 18_000;
/** Words before a tool this long are part of an answer, not "I'll have a look". */
const SUBSTANCE = 240;
/** Words left for the reply when the room is worked out. */
const SPARE = 1_500;

export interface RunOptions {
  /** The conversation, the question last. */
  messages: ChatMessageIn[];
  /** The tools; null for an answer without any. */
  hands: Pick<Hands, 'specs' | 'run' | 'looks' | 'idle'> | null;
  /** One turn of the model. Always the same rules and the same tools. */
  ask(messages: ChatMessageIn[], onText: (words: string) => void): Promise<StreamResult>;
  seen: Seen;
  /** The person's own words. */
  asked: string;
  limits: Limits;
  /** The most one request may come to, in tokens: what the model holds, less the room its answer needs. */
  room: number;
  /** What a request with these messages comes to. */
  size(messages: readonly ChatMessageIn[]): number;
  signal: AbortSignal;
  onText(words: string): void;
  onStep(step: ChatStep, clearText: boolean): void;
  /** A small model: calls it wrote out as words are read as calls. */
  small?: boolean;
  /** Today, for the days an answer speaks of. */
  today?: Date;
  now?(): number;
}

export interface Ran {
  text: string;
  /** answered: it finished. cut: its length limit. early: told to finish. stopped: by the person. failed: see `failure`. */
  end: 'answered' | 'cut' | 'early' | 'stopped' | 'failed';
  failure?: Failure;
  /** Nothing was written or done: the same question can be asked again another way. */
  again?: 'without-tools' | 'shorter';
  usage?: Usage;
}

const CUT_CALL = 'This was cut off before it was whole, so nothing was done with it. Send it again in smaller parts.';
const NOT_RUN = 'Not done: this answer has to finish now.';
const FEW_LEFT = 'Three turns are left in this answer. Finish the job with what you know, then answer.';
const FINISH = 'This answer has to end now, so no more tools will run. Write it with what you have: what you found, what you did, and what is still to do, if anything.';
const NOT_TRUE_YET = 'Nothing has been made or changed in this answer, so that isn’t true yet. Do it now with your tools, then say what you did. If you can’t, say plainly that it isn’t done.';
const DO_IT = 'They are waiting for the result, not a plan. Do it now, then say what you did.';
const ALREADY_SAID_GO = 'Their yes is to your last answer. Do what it offered or, if it listed things missing or wrong, put right each one their notes let you, and name what only they know. Ask only if two different things could be meant and nothing here tells you which.';
const NOT_SEEN = 'Carry on until all of it is done. They can’t see what you wrote before using a tool, so whatever in it answers them goes in your last message too.';
const ASKED_FOR = 'They asked you to do it, not to offer it, and it can all be undone. Do it now, then say what you did. Ask only if two different things could be meant and nothing here tells you which.';
const READ_IT = 'Don’t hand the reading back to them, or judge what you haven’t read. Read every one you haven’t, now, then do what they asked and give the whole answer.';
const LOOK_NOW = 'Don’t offer to look: look now, with your tools, then give the whole answer.';
const SAY_SOMETHING = 'You haven’t written an answer. Write it now, with what you have.';

/** What to say when no more can be asked of the model. */
export function lastWords(idle: boolean, why: 'early' | 'failed'): string {
  if (idle) return why === 'failed' ? '' : 'I looked, but didn’t get to an answer. Nothing was changed. Ask again with a little more to go on, such as the note it is in.';
  return 'I didn’t get to the end of this. What’s listed here is done and saved, and you can undo it. Say “carry on” and I’ll pick up the rest.';
}

const failureOf = (r: StreamResult): Failure => r.failure ?? { kind: 'other', words: r.error ?? 'The model didn’t answer. Try again.' };

const short = (text: string, most: number): string => (text.length <= most ? text : `${text.slice(0, most).replace(/\s+\S*$/, '')}\n… (cut here to fit: ask for the next part, or for something narrower)`);

export async function run(o: RunOptions): Promise<Ran> {
  const now = o.now ?? Date.now;
  const from = now();
  const messages = [...o.messages];
  const marks = new MarkStream(o.seen, o.onText);
  let usage: Usage | undefined;
  const idle = () => !o.hands || o.hands.idle;
  let steps = 0;
  let calls = 0;
  let stuck = 0;
  let nudged = false;
  let toldToRead = false;
  let warned = false;
  let unseen = false;
  let used = 0;
  const out = (text: string, end: Ran['end'], more: Partial<Ran> = {}): Ran => ({ text: text.trim(), end, ...(usage ? { usage } : {}), ...more });

  // Stop ends the answer at once, even while a long tool is still working.
  const STOPPED = Symbol('stopped');
  const stopped = new Promise<typeof STOPPED>((resolve) => {
    if (o.signal.aborted) resolve(STOPPED);
    else o.signal.addEventListener('abort', () => resolve(STOPPED), { once: true });
  });

  /** A word from the app, once in an answer, when what the model wrote isn't so. */
  const sendBack = (reply: string, replay: unknown, words: string) => {
    nudged = true;
    marks.clear();
    o.onStep({ kind: 'say', words: '' }, true);
    if (reply.trim()) messages.push({ role: 'assistant', text: reply, ...(replay ? { replay } : {}) });
    messages.push({ role: 'app', text: words });
  };

  for (;;) {
    if (o.signal.aborted) return out(marks.end(), 'stopped');
    const most = idle() ? Math.min(o.limits.looks, o.limits.steps) : o.limits.steps;
    // Room for another turn's words, and time for one.
    const left = o.room - used;
    const over = steps > 0 && (steps >= most || calls >= o.limits.calls || stuck >= o.limits.stuck || now() - from >= o.limits.ms || (used > 0 && left < SPARE));
    if (over) {
      messages.push({ role: 'app', text: FINISH });
      const last = await o.ask(messages, (words) => marks.write(words));
      usage = addUsage(usage, last.usage);
      if (o.signal.aborted || last.stopReason === 'aborted') return out(marks.end(), 'stopped');
      const words = marks.end();
      if (last.stopReason === 'error') return out(words || lastWords(idle(), 'failed'), 'failed', { failure: failureOf(last) });
      if (words.trim()) return out(words, 'early');
      const own = lastWords(idle(), 'early');
      o.onText(own);
      return out(own, 'early');
    }

    steps++;
    const r = await o.ask(messages, (words) => marks.write(words));
    usage = addUsage(usage, r.usage);
    if (o.signal.aborted || r.stopReason === 'aborted') return out(marks.end(), 'stopped');
    if (r.stopReason === 'error') {
      const failure = failureOf(r);
      const words = marks.end();
      if (steps === 1 && !words.trim()) {
        if (o.hands && (r.plain || failure.detail === 'no-tools')) return out('', 'failed', { failure, again: 'without-tools' });
        if (failure.kind === 'too-long') return out('', 'failed', { failure, again: 'shorter' });
      }
      if (words.trim()) return out(words, 'failed', { failure });
      const own = lastWords(idle(), 'failed');
      if (own) o.onText(own);
      return out(own, 'failed', { failure });
    }
    used = o.size([...messages, { role: 'assistant', text: r.text, ...(r.replay ? { replay: r.replay } : {}) }]);

    let asked: ToolCall[] = o.hands ? (r.toolCalls ?? []) : [];
    let reply = r.text;
    if (o.small && o.hands) {
      asked = normalizeToolCalls(asked);
      const found = asked.length ? null : extractTextToolCalls(reply, new Set(o.hands.specs().map((t) => t.name)));
      if (found?.calls.length) {
        asked = found.calls;
        reply = found.remainingText;
      }
    }

    if (!asked.length) {
      if (r.stopReason === 'length') return out(marks.end(), 'cut');
      if (o.hands && !nudged) {
        const go = saysGo(o.asked);
        // Only on what is so: something was asked for, and nothing has been made, changed or offered.
        if (!reply.trim()) {
          sendBack(reply, r.replay, SAY_SOMETHING);
          continue;
        }
        if (idle() && (go || asksForJob(o.asked))) {
          const words = claimsWork(reply) ? NOT_TRUE_YET : announcesWork(reply) ? DO_IT : asksAgain(reply) ? (go ? ALREADY_SAID_GO : ASKED_FOR) : '';
          if (words) {
            sendBack(reply, r.replay, words);
            continue;
          }
        }
      }
      if (o.hands && !nudged && !o.small && steps < o.limits.looks - 1 && idle() && offersToLook(reply)) {
        sendBack(reply, r.replay, LOOK_NOW);
        continue;
      }
      if (o.hands && !toldToRead && !o.small && steps < o.limits.steps - 2 && admitsNotReading(reply)) {
        toldToRead = true;
        sendBack(reply, r.replay, READ_IT);
        continue;
      }
      // It knows today's date and still gets this wrong now and then; here it can be checked.
      const soon = o.today && !nudged ? calledLateTooSoon(reply, o.today) : '';
      if (soon) {
        sendBack(reply, r.replay, `${soon} is still to come, so nothing due then is late or past. Give the whole answer again with that right, and change nothing else.`);
        continue;
      }
      const words = marks.end();
      if (words.trim()) return out(words, 'answered');
      const own = lastWords(idle(), 'early');
      o.onText(own);
      return out(own, 'early');
    }

    // What it wrote before using a tool was thinking aloud, not the answer.
    o.onStep({ kind: 'say', words: marks.clear().trim() }, true);
    messages.push({ role: 'assistant', text: reply, toolCalls: asked, ...(r.replay ? { replay: r.replay } : {}) });

    // Looks run side by side. A change waits for all before it, and all after it wait for the change.
    const going: Promise<Did>[] = [];
    let change: Promise<unknown> = Promise.resolve();
    let looks: Promise<unknown>[] = [];
    for (const call of asked) {
      calls++;
      if (call.cut) {
        going.push(Promise.resolve({ text: CUT_CALL, isError: true, shown: '' }));
        continue;
      }
      if (calls > o.limits.calls) {
        going.push(Promise.resolve({ text: NOT_RUN, isError: true, shown: '', repeat: true }));
        continue;
      }
      const go = (): Promise<Did> => o.hands!.run(call, o.signal).catch((err: unknown) => ({ text: err instanceof Error ? err.message : String(err), isError: true }));
      if (o.hands!.looks(call)) {
        const p = change.then(go);
        looks.push(p);
        going.push(p);
      } else {
        const p = Promise.allSettled([change, ...looks]).then(go);
        change = p;
        looks = [];
        going.push(p);
      }
    }
    // The answers share the room there is, each cut to size before it is ever sent.
    const share = Math.max(1_200, Math.min(ANSWER_CHARS, Math.floor(((o.room - used - SPARE) * 3) / asked.length)));
    for (const [i, call] of asked.entries()) {
      const did = await Promise.race([going[i], stopped]);
      if (did === STOPPED) return out('', 'stopped');
      if (did.isError && !did.repeat && !o.hands!.looks(call)) {
        const words = did.shown ?? forPerson(did.text);
        if (words) o.onStep({ kind: 'error', words, about: words }, false);
      }
      if (did.changed) stuck = 0;
      else if (did.repeat || did.isError) stuck++;
      else stuck = 0;
      const text = short(did.text, share);
      used += tokens(text);
      messages.push({ role: 'tool', callId: call.id, name: call.name, text, ...(did.isError ? { isError: true } : {}) });
    }
    const tell: string[] = [];
    if (!unseen && reply.trim().length >= SUBSTANCE && asked.some((c) => !o.hands!.looks(c))) {
      unseen = true;
      tell.push(NOT_SEEN);
    }
    if (!o.small && !warned && most - steps === 3) {
      warned = true;
      tell.push(FEW_LEFT);
    }
    if (tell.length) messages.push({ role: 'app', text: tell.join(' ') });
  }
}
