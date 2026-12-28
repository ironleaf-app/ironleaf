// One connection's model, as the model library (pi-ai 0.87.1) takes it, with what the app needs to know about it: how much
// it holds and writes, how it thinks, whether it sees pictures and what it costs. What the person set comes first, then
// the library's own table (facts.ts), then what the provider's list says, then a careful guess.

import type { Api, Model } from '@earendil-works/pi-ai';
import type { Connection, ModelEntry, ThinkingKey } from './connections';
import { rowOf, serviceOf, tableNow, usualLevel, type Row, type Table } from './facts';
import { levelsFor, THINKING_LEVELS } from './think';

const NO_PRICE = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

export const PI_API: Record<Connection['api'], Api> = {
  'openai-completions': 'openai-completions',
  'openai-responses': 'openai-responses',
  'anthropic-messages': 'anthropic-messages',
  'google-generative-ai': 'google-generative-ai',
};

/** One of a connection's models: what the library is handed, and what the app has to know besides. */
export interface Known {
  model: Model<Api>;
  /** Whether how much it holds is known, or a guess. */
  sized: boolean;
  /** Whether it thinks before it answers (its answer needs the room for it), even where it can't be told how hard. */
  thinks: boolean;
  /** The levels it can be told to think at, least first. */
  levels: ThinkingKey[];
  /** The level it thinks at when none is named, where that has to be said for it. */
  usual?: ThinkingKey;
  /** Whether `model.cost` is what this model costs through this connection. */
  priced: boolean;
}

type Thinking = Pick<Model<Api>, 'reasoning' | 'thinkingLevelMap'> & { levels?: ThinkingKey[] };

/** Levels declared by hand, each with its wire spelling: those not declared are marked unsupported, a declared "off"
 *  without a value means "send nothing", and nothing but "off" means the model has no thinking control. */
function declared(efforts: NonNullable<ModelEntry['reasoningEfforts']>): Thinking {
  const levels = efforts ? THINKING_LEVELS.filter((level) => efforts[level] !== undefined) : [];
  if (!efforts || !levels.some((level) => level !== 'off')) return { reasoning: false, levels: [] };
  const map: Partial<Record<ThinkingKey, string | null>> = {};
  for (const level of THINKING_LEVELS) {
    const wire = efforts[level];
    if (wire === undefined) map[level] = null;
    else if (wire !== null && wire !== '') map[level] = wire;
  }
  return { reasoning: true, thinkingLevelMap: map, levels };
}

/** Models that think, by the names they go by, for one nothing else is known of. */
const THINKER = /^claude-|^gpt-(?:[5-9]|\d\d)(?!.*(?:chat|instruct))|^o\d|gemini-(?:2\.5|[3-9])|deepseek-r\d|\bqwq|qwen-?3|gpt-oss|magistral|glm-[45]|minimax-m\d|kimi-k\d|nemotron|think|reason/i;

/**
 * The flags of a row that go with a request. Left out: being ready for the tools to change part-way (they never do, and
 * it adds a hidden tool to every request) and a second model answering when the chosen one won't (the person is told
 * instead). Through someone else's gateway, what is still on trial is left out too: one it doesn't know fails the request.
 */
function flagsOf(row: Row, own: boolean): Record<string, unknown> {
  const flags = { ...(row.compat as Record<string, unknown> | undefined) };
  for (const key of ['supportsMidConvoToolChanges', 'allowedFallbackModels', ...(own ? [] : ['supportsMidConvoEffort', 'supportsMidConvoSystemMessages'])]) delete flags[key];
  return flags;
}

/** What is known of one of a connection's models. `table` is the library's for that connection (facts.ts); a model it
 *  lacks goes by the provider's own list, and one typed by hand by the connection's defaults. */
export function knownModel(conn: Connection, modelId: string, table: Table | null = tableNow(conn)): Known {
  const entry: ModelEntry = conn.models.find((m) => m.id === modelId) ?? { id: modelId };
  const listed = entry.listed ?? {};
  const service = serviceOf(conn);
  const found = rowOf(table, modelId);
  const row = found?.row;
  const api = PI_API[conn.api];
  // A row is for one way of asking. OpenRouter's rows for Claude are for Claude's own way, but its levels are the same in both.
  const fits = row?.api === api;
  const levelsHold = fits || (service?.name === 'openrouter' && (conn.api === 'openai-completions' || conn.api === 'openai-responses'));

  // A row found under a shorter name is near, not exact, so there the provider's own list comes before it.
  const size = (key: 'contextWindow' | 'maxTokens'): number | undefined =>
    (found && !found.same ? [entry[key], listed[key], row?.[key]] : [entry[key], row?.[key], listed[key]]).map(Number).find((n) => n > 0);
  const holds = size('contextWindow');
  const contextWindow = Math.max(1024, Math.min(2_000_000, holds ?? conn.defaultContextWindow ?? 32_768));
  const byName = THINKER.test(modelId.replace(/^models\//, ''));
  const guess = conn.defaultMaxTokens ?? 8192;
  const maxTokens = Math.max(256, Math.min(size('maxTokens') ?? (byName ? Math.max(guess, guess < 8192 ? 8192 : 32_000) : guess), contextWindow - 1024));

  const byHand = entry.reasoningEfforts !== undefined && entry.reasoningEfforts !== null;
  let thinking: Thinking = { reasoning: false };
  if (byHand) thinking = declared(entry.reasoningEfforts!);
  else if (row?.reasoning && levelsHold) thinking = { reasoning: true, ...(row.thinkingLevelMap ? { thinkingLevelMap: row.thinkingLevelMap } : {}) };
  else if (!row && listed.levels?.length && api === 'anthropic-messages') thinking = { reasoning: true, thinkingLevelMap: Object.fromEntries(THINKING_LEVELS.map((l) => [l, listed.levels!.includes(l) ? l : null])) };
  const compat = {
    ...(row && fits ? flagsOf(row, !!service?.own) : {}),
    // A Claude model newer than the table takes its level the way the newest ones do.
    ...(!row && !byHand && thinking.reasoning ? { forceAdaptiveThinking: true } : {}),
    ...entry.compat,
  };
  const sees = row ? row.input.includes('image') : (listed.images ?? conn.defaultImages ?? false);
  const priced = !!found?.same && !!service?.own && Object.values(found.row.cost).some((n) => typeof n === 'number' && n > 0);

  const model: Model<Api> = {
    id: entry.id,
    name: entry.name || row?.name || entry.id,
    api,
    // The service's own name, not the connection's: the library goes by it for what a service takes, and sends a model its
    // earlier thinking back only while the name stays the same.
    provider: service?.name ?? conn.id,
    baseUrl: conn.engineBase,
    reasoning: thinking.reasoning,
    ...(thinking.thinkingLevelMap ? { thinkingLevelMap: thinking.thinkingLevelMap } : {}),
    input: entry.input?.length ? entry.input : sees ? ['text', 'image'] : ['text'],
    cost: priced ? found!.row.cost : NO_PRICE,
    contextWindow,
    maxTokens,
    ...(Object.keys(conn.headers).length ? { headers: conn.headers } : {}),
    ...(Object.keys(compat).length ? { compat: compat as Model<Api>['compat'] } : {}),
  };
  const usual = row && fits && thinking.reasoning && !byHand ? usualLevel(row) : undefined;
  return {
    model,
    sized: holds !== undefined,
    thinks: thinking.reasoning || (!byHand && (row ? row.reasoning : (listed.thinks ?? byName))),
    levels: thinking.levels ?? levelsFor(model),
    ...(usual ? { usual } : {}),
    priced,
  };
}

