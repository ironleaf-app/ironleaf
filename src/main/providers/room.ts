// How much room there is: what a model may write in one answer, thinking included, and how much of what it holds is left
// for the conversation. The chat budgets with these before it sends, and nothing goes out without room for an answer.

import type { Known } from './pi-model';
import type { ChatMessageIn, ThinkingKey, ToolSpec } from './types';

/**
 * What thinking is given on top of an answer's own room. It counts against the same ceiling as the words that follow it,
 * so a job that asked for 300 tokens could be spent before a word was written. A ceiling costs nothing unused.
 */
export const THINKING_ROOM = 32_000;
const ROOM_AT: Partial<Record<ThinkingKey, number>> = { off: 0, minimal: 16_000, low: 16_000, xhigh: 64_000, max: 64_000 };
/** For a model nothing is known of: it may think, and little is taken for granted. */
const ROOM_IN_CASE = 2_000;

/** How much room a model's thinking is given at a level (none named: as much as it decides on for itself). */
export const thinkingRoom = (known: Pick<Known, 'thinks' | 'sized'>, level?: ThinkingKey): number =>
  level ? (ROOM_AT[level] ?? THINKING_ROOM) : known.thinks ? THINKING_ROOM : known.sized ? 0 : ROOM_IN_CASE;

/** The ceiling one ask sends: the words it asked for with the thinking's room on top, within the model's own. */
export const answerRoom = (known: Pick<Known, 'thinks' | 'sized'> & { model: { maxTokens: number } }, asked: number, level?: ThinkingKey): number =>
  Math.min(asked + thinkingRoom(known, level), known.model.maxTokens);

/** The least room an answer is worth asking for. */
export const LEAST_ANSWER = 1_000;
/** Kept clear for what a service adds of its own around a conversation. */
const MARGIN = 128;

/**
 * What words come to in tokens, near enough. `plan`: how the newest models cut them, about 3.2 letters to a token, to
 * budget with. `least`: the best case, which some models do reach, so what doesn't fit even then doesn't fit at all.
 * Letters outside the Latin ones (Chinese, Arabic) take up to a token each.
 */
const MEASURES = {
  plan: { letters: 3.2, other: 1, picture: 1_600, message: 8, tools: 400 },
  least: { letters: 5, other: 0.5, picture: 250, message: 3, tools: 0 },
};
type Measure = (typeof MEASURES)['plan'];

function tokensOf(text: string, by: Measure): number {
  let other = 0;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) >= 0x370) other++;
  return (text.length - other) / by.letters + other * by.other;
}

const ofMessage = (m: ChatMessageIn, by: Measure): number =>
  by.message + tokensOf(m.text, by) + (m.role === 'user' ? (m.images?.length ?? 0) * by.picture : 0) + (m.role === 'assistant' ? (m.toolCalls ?? []).reduce((n, c) => n + by.message + tokensOf(c.name + c.arguments, by), 0) : 0);
const ofMessages = (messages: readonly ChatMessageIn[], by: Measure): number => messages.reduce((n, m) => n + ofMessage(m, by), 0);
const ofRules = (rules: string, tools: readonly ToolSpec[], by: Measure): number =>
  tokensOf(rules, by) + (tools.length ? by.tools + tokensOf(JSON.stringify(tools.map((t) => [t.name, t.description, t.parameters])), by) : 0);

/** What the service itself counted, up to and including an answer it gave earlier in this one question. */
function countedAt(m: ChatMessageIn): number {
  const usage = m.role === 'assistant' ? (m.replay as { usage?: { totalTokens?: number; input?: number; output?: number; cacheRead?: number; cacheWrite?: number } } | undefined)?.usage : undefined;
  return usage ? usage.totalTokens || (usage.input ?? 0) + (usage.output ?? 0) + (usage.cacheRead ?? 0) + (usage.cacheWrite ?? 0) : 0;
}

/** How much a request takes up, in tokens: to plan with, and at the very least. */
export function sizeOf(rules: string, tools: readonly ToolSpec[] = [], messages: readonly ChatMessageIn[] = []): { plan: number; least: number } {
  let from = messages.length - 1;
  while (from >= 0 && !countedAt(messages[from])) from--;
  const counted = from >= 0 ? countedAt(messages[from]) + ofMessages(messages.slice(from + 1), MEASURES.plan) : 0;
  const plan = counted || ofRules(rules, tools, MEASURES.plan) + ofMessages(messages, MEASURES.plan);
  // Something sent earlier may have been left out since, so the service's count is never taken as the least.
  const least = Math.min(plan, ofRules(rules, tools, MEASURES.least) + ofMessages(messages, MEASURES.least));
  return { plan: Math.ceil(plan), least: Math.floor(least) };
}

/**
 * How much of what a model holds is left for the conversation, once its rules, its tools and its answer have theirs.
 * `room` is what ModelsService.room() gives. `answer` is how much the answer will ask for; thinking's own room is added
 * to it, and the two never take more than a third.
 */
export function roomLeft(room: { window: number; answer: number; thinking?: number }, rules: string, tools: readonly ToolSpec[] = [], answer = 8_000): number {
  const kept = Math.min(answer + (room.thinking ?? 0), room.answer, Math.floor(room.window / 3));
  return Math.max(0, room.window - sizeOf(rules, tools).plan - Math.max(kept, LEAST_ANSWER) - MARGIN);
}

/**
 * The ceiling an answer can have in what a request leaves of the model's room; null when it leaves none worth having.
 * It is made to fit by the planning measure, as some services refuse a ceiling that goes past the end.
 */
export function ceilingFor(window: number, size: { plan: number; least: number }, asked: number): number | null {
  const enough = Math.min(LEAST_ANSWER, asked);
  if (window - size.least < enough) return null;
  return Math.max(enough, Math.min(asked, window - size.plan - MARGIN));
}
