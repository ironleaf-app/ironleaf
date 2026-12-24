// What a request used: its tokens and, where the price is known for certain, what they cost.

import type { Usage as Counted } from '@earendil-works/pi-ai';
import type { ChatOutcome } from '../ironleaf-ai/client';
import type { Usage } from './types';

/** A reply's count as the library gives it, or undefined when the service gave none. `priced`: the model's price is known. */
export function usageOf(counted: Counted | undefined, priced: boolean): Usage | undefined {
  const sent = counted ? counted.input + counted.cacheRead + counted.cacheWrite : 0;
  if (!counted || !(sent + counted.output)) return undefined;
  return { in: sent, out: counted.output, ...(counted.cacheRead ? { cached: counted.cacheRead } : {}), ...(priced ? { cost: counted.cost.total, currency: 'USD' } : {}) };
}

/** Ironleaf AI's count: what it cost is the plan's own credits. */
export const hostedUsage = (counted: ChatOutcome['usage']): Usage | undefined =>
  counted && { in: counted.inputTokens, out: counted.outputTokens, ...(counted.cachedInputTokens ? { cached: counted.cachedInputTokens } : {}), cost: counted.credits, currency: 'credits' };

/** Two counts as one: an answer's steps, or a reply and the try before it. What it cost is kept only when both say. */
export function addUsage(a: Usage | undefined, b: Usage | undefined): Usage | undefined {
  if (!a || !b) return a ?? b;
  const cached = (a.cached ?? 0) + (b.cached ?? 0);
  const priced = a.cost !== undefined && b.cost !== undefined && a.currency === b.currency;
  return { in: a.in + b.in, out: a.out + b.out, ...(cached ? { cached } : {}), ...(priced ? { cost: a.cost! + b.cost!, currency: a.currency } : {}) };
}

/** A result with what it used, when anything was counted. */
export const withUsage = <T extends object>(result: T, usage: Usage | undefined): T & { usage?: Usage } => (usage ? { ...result, usage } : result);
