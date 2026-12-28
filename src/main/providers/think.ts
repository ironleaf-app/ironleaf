// How hard a model thinks. Each has its own levels, and some can't be told at all: a person chooses one of three (quick,
// normal, deep), and these stand for levels that model really has.

import type { Api, Model, ThinkingLevel } from '@earendil-works/pi-ai';
import type { ThinkChoices, ThinkingKey } from './types';

export const THINKING_LEVELS: ThinkingKey[] = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];

type Flags = { thinkingFormat?: string; supportsReasoningEffort?: boolean };
const flagsOf = (model: Model<Api>): Flags => (model.compat ?? {}) as Flags;
/** The services with their own way of being told, and those that take no level unless their row says so, by the library's
 *  names and as it has them. */
const OWN_WAY = new Set(['openrouter', 'together', 'zai', 'deepseek']);
const NO_LEVELS = new Set(['xai', 'nvidia', 'together', 'zai', 'moonshotai', 'moonshotai-cn']);
const formatOf = (model: Model<Api>): string => flagsOf(model).thinkingFormat ?? (OWN_WAY.has(model.provider) ? model.provider : 'openai');

/**
 * The levels a model really has, least first; none when there is nothing to choose. The library lists every level a row
 * doesn't rule out, which takes in some that change nothing: a "minimal" sent as low, an "off" that is never sent, or
 * steps on a model that is only on or off.
 */
export function levelsFor(model: Model<Api>): ThinkingKey[] {
  if (!model.reasoning) return [];
  const map = model.thinkingLevelMap ?? {};
  let levels = THINKING_LEVELS.filter((level) => {
    if (map[level] === null) return false;
    // Only some take these: they count where the row names them. (Gemini's older models take any size of budget.)
    if (level === 'xhigh' || level === 'max') return map[level] !== undefined;
    return level !== 'minimal' || map.minimal !== undefined || model.api === 'google-generative-ai';
  });
  if (model.api === 'openai-completions') {
    const format = formatOf(model);
    const steps = flagsOf(model).supportsReasoningEffort ?? !NO_LEVELS.has(model.provider);
    if (format === 'openai') levels = steps ? levels.filter((l) => l !== 'off' || typeof map.off === 'string') : [];
    else if (format !== 'openrouter' && !steps) levels = levels.filter((l) => l === 'off' || l === 'high');
  }
  return levels.length > 1 ? levels : [];
}

/** What the three choices mean for a model: its least, its own usual, and a high level that is more than its usual where
 *  it has one. `usual` is the level it thinks at unasked, when that is known; null when there is nothing to choose. */
export function choicesFor(levels: ThinkingKey[], usual?: ThinkingKey): ThinkChoices | null {
  if (!levels.length) return null;
  const last = levels.length - 1;
  const high = levels.includes('high') ? levels.indexOf('high') : last;
  const more = usual && levels.includes(usual) ? Math.min(levels.indexOf(usual) + 1, last) : 0;
  return { quick: levels[0], ...(usual ? { normal: usual } : {}), deep: levels[Math.max(high, more)] };
}

/** Ways of telling a model that always say on or off, so leaving it to the model takes saying nothing about thinking at all. */
const ALWAYS_SAYS = new Set(['zai', 'qwen', 'qwen-chat-template', 'chat-template', 'baseten', 'together']);

/**
 * A level, as the library is told it: the model to hand it and the level to name. To the library a model that thinks but
 * was given no level is one to switch off, so leaving it to the model is said by handing over a model without its off
 * switch.
 */
export function sayLevel(model: Model<Api>, level: ThinkingKey | undefined): { model: Model<Api>; reasoning?: ThinkingLevel } {
  if (level && level !== 'off') return { model, reasoning: level };
  if (level === 'off' || !model.reasoning) return { model };
  if (model.api === 'google-generative-ai' || (model.api === 'openai-completions' && ALWAYS_SAYS.has(formatOf(model)))) return { model: { ...model, reasoning: false } };
  return { model: { ...model, thinkingLevelMap: { ...model.thinkingLevelMap, off: null } } };
}
