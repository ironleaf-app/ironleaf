// The model library's own table of models: how much each holds and writes, how it thinks, whether it sees pictures and
// what it costs. It comes with the library, so nothing is fetched, and one provider's part is read the first time a
// connection needs it (never at start, and never in the window). The current Claude models it lacks are added here.

import type { Api, Model } from '@earendil-works/pi-ai';
import type { Connection } from './connections';
import type { ThinkingKey } from './types';

/** One model as the library describes it. */
export type Row = Model<Api>;
export type Table = Readonly<Record<string, Row>>;

const from = async (module: Promise<unknown>): Promise<Table> => Object.values((await module) as Record<string, Table>)[0];
const TABLES: Record<string, () => Promise<Table>> = {
  anthropic: () => from(import('@earendil-works/pi-ai/providers/anthropic.models')),
  openai: () => from(import('@earendil-works/pi-ai/providers/openai.models')),
  google: () => from(import('@earendil-works/pi-ai/providers/google.models')),
  openrouter: () => from(import('@earendil-works/pi-ai/providers/openrouter.models')),
  groq: () => from(import('@earendil-works/pi-ai/providers/groq.models')),
  together: () => from(import('@earendil-works/pi-ai/providers/together.models')),
  deepseek: () => from(import('@earendil-works/pi-ai/providers/deepseek.models')),
  xai: () => from(import('@earendil-works/pi-ai/providers/xai.models')),
  fireworks: () => from(import('@earendil-works/pi-ai/providers/fireworks.models')),
  cerebras: () => from(import('@earendil-works/pi-ai/providers/cerebras.models')),
  huggingface: () => from(import('@earendil-works/pi-ai/providers/huggingface.models')),
  nvidia: () => from(import('@earendil-works/pi-ai/providers/nvidia.models')),
  mistral: () => from(import('@earendil-works/pi-ai/providers/mistral.models')),
  moonshotai: () => from(import('@earendil-works/pi-ai/providers/moonshotai.models')),
  'moonshotai-cn': () => from(import('@earendil-works/pi-ai/providers/moonshotai-cn.models')),
  zai: () => from(import('@earendil-works/pi-ai/providers/zai.models')),
  'vercel-ai-gateway': () => from(import('@earendil-works/pi-ai/providers/vercel-ai-gateway.models')),
};

/** Whose table an address goes by: the library's own names for the services. */
const HOSTS: Record<string, string> = {
  'api.anthropic.com': 'anthropic',
  'api.openai.com': 'openai',
  'generativelanguage.googleapis.com': 'google',
  'openrouter.ai': 'openrouter',
  'api.groq.com': 'groq',
  'api.together.ai': 'together',
  'api.together.xyz': 'together',
  'api.deepseek.com': 'deepseek',
  'api.x.ai': 'xai',
  'api.fireworks.ai': 'fireworks',
  'api.cerebras.ai': 'cerebras',
  'router.huggingface.co': 'huggingface',
  'integrate.api.nvidia.com': 'nvidia',
  'api.mistral.ai': 'mistral',
  'api.moonshot.ai': 'moonshotai',
  'api.moonshot.cn': 'moonshotai-cn',
  'api.z.ai': 'zai',
  'ai-gateway.vercel.sh': 'vercel-ai-gateway',
};

/** The services there is a table for, and the address each goes by. */
export const SERVICES = Object.keys(TABLES);
export const addressOf = (service: string): string => `https://${Object.keys(HOSTS).find((host) => HOSTS[host] === service)}`;

/**
 * Which service a connection reaches, by the library's name for it. `own`: at that service's own address. A named
 * provider reached through someone else's gateway has the same models, but not every feature need work through it.
 */
export function serviceOf(conn: Pick<Connection, 'kind' | 'restBase'>): { name: string; own: boolean } | null {
  let host = '';
  try {
    host = new URL(conn.restBase).hostname.toLowerCase();
  } catch {}
  if (Object.hasOwn(HOSTS, host)) return { name: HOSTS[host], own: true };
  return conn.kind === 'anthropic' || conn.kind === 'openai' || conn.kind === 'google' ? { name: conn.kind, own: false } : null;
}

// Claude's newest models all take the same request. Each signs its thinking to the conversation it was part of, and
// `supportsMidConvoEffort` is what has the library ask Claude to leave out thinking that no longer fits, where it would
// otherwise refuse the whole request.
const CLAUDE = {
  api: 'anthropic-messages',
  provider: 'anthropic',
  baseUrl: 'https://api.anthropic.com',
  reasoning: true,
  input: ['text', 'image'],
  contextWindow: 1_000_000,
  maxTokens: 128_000,
  thinkingLevelMap: { off: null, minimal: null, low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' },
  compat: { supportsMidConvoEffort: true, supportsMidConvoSystemMessages: true, supportsMidConvoToolChanges: true, forceAdaptiveThinking: true, supportsTemperature: false, supportsStrictTools: true },
  promptCache: { short: 300, long: 3600 },
  inputLimits: { maxRequestBytes: 33_554_432, images: { maxPerRequest: 600, resize: { maxWidth: 2000, maxHeight: 2000, maxBytes: 4_718_592, jpegQuality: 80 } } },
};
/** Prices are US dollars for a million tokens. */
const ADDED: Record<string, Record<string, Record<string, unknown>>> = {
  anthropic: {
    'claude-sonnet-5-5': { ...CLAUDE, name: 'Claude Sonnet 5.5', cost: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 } },
    // Haiku 5.5 charges more once a prompt is over 100,000 tokens.
    'claude-haiku-5-5': { ...CLAUDE, name: 'Claude Haiku 5.5', cost: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125, tiers: [{ inputTokensAbove: 100_000, input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite: 0.625 }] } },
    'claude-fable-5-2': { ...CLAUDE, name: 'Claude Fable 5.2', cost: { input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10 } },
    'claude-mythos-5-2': { ...CLAUDE, name: 'Claude Mythos 5.2', cost: { input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10 } },
    'claude-mythos-5-1': { ...CLAUDE, name: 'Claude Mythos 5.1', cost: { input: 10, output: 50, cacheRead: 0.25, cacheWrite: 12.5 } },
    'claude-mythos-5': { ...CLAUDE, name: 'Claude Mythos 5', cost: { input: 10, output: 50, cacheRead: 1, cacheWrite: 12.5 }, compat: { ...CLAUDE.compat, supportsMidConvoEffort: false } },
  },
};
/** Where the table leaves something out: Gemini 2.5 Pro can't have its thinking switched off. */
const MENDED: Record<string, (row: Row) => Row> = {
  'google/gemini-2.5-pro': (row) => ({ ...row, thinkingLevelMap: { ...row.thinkingLevelMap, off: null } }),
};

/** The table ends an undated Claude name with "(latest)", which reads as the newest Claude there is. */
const named = (row: Row): Row => (row.provider === 'anthropic' ? { ...row, name: row.name.replace(/ \(latest\)$/, '') } : row);

/** The library's rows with ours beside them; a row of the library's own always wins. */
function whole(service: string, table: Table): Table {
  const rows: Record<string, Row> = {};
  for (const [id, row] of Object.entries(ADDED[service] ?? {})) rows[id] = { ...row, id } as unknown as Row;
  for (const [id, row] of Object.entries(table ?? {})) rows[id] = MENDED[`${service}/${id}`]?.(row) ?? named(row);
  return rows;
}

const read = new Map<string, Table>();
const reading = new Map<string, Promise<Table | null>>();

/** A connection's table, read now if it hasn't been. Null: no table for that address, or it couldn't be read. */
export function readTable(conn: Pick<Connection, 'kind' | 'restBase'>): Promise<Table | null> {
  const name = serviceOf(conn)?.name;
  if (!name) return Promise.resolve(null);
  let table = reading.get(name);
  if (!table) {
    table = TABLES[name]().then((t) => {
      read.set(name, whole(name, t));
      return read.get(name)!;
    }).catch(() => {
      // Our own rows still stand, and the rest falls back to a guess; the next ask tries the table again.
      reading.delete(name);
      return ADDED[name] ? whole(name, {}) : null;
    });
    reading.set(name, table);
  }
  return table;
}

/** What a model is called in any table already read, for one whose connection is gone. */
export function nameOf(modelId: string): string | undefined {
  for (const table of read.values()) {
    const found = rowOf(table, modelId);
    if (found?.same) return found.row.name;
  }
  return undefined;
}

/** A connection's table if it has been read already. */
export const tableNow = (conn: Pick<Connection, 'kind' | 'restBase'>): Table | null => read.get(serviceOf(conn)?.name ?? '') ?? null;

/**
 * The row for a model as the person's connection names it: exactly, else without what a gateway or a dated release adds
 * ("anthropic.claude-opus-5-5-v1:0", "gpt-5.4-2026-03-05", "deepseek/deepseek-r1:free"). `same` is false for those, as
 * one may hold less or cost another price; a dated Claude is the same model.
 */
export function rowOf(table: Table | null | undefined, id: string): { row: Row; same: boolean } | null {
  if (!table) return null;
  const plain = id.trim().replace(/^models\//, '');
  if (Object.hasOwn(table, plain)) return { row: table[plain], same: true };
  const undated = plain.replace(/[-@](?:\d{8}|\d{4}-\d{2}-\d{2})$/, '');
  if (Object.hasOwn(table, undated)) return { row: table[undated], same: table[undated].provider === 'anthropic' };
  const base = undated.replace(/^(?:[a-z-]+\.)?anthropic\./, '').replace(/(?:-v\d+)?(?::[a-z0-9-]+)?$/i, '').replace(/[-@](?:\d{8}|\d{4}-\d{2}-\d{2})$/, '');
  return Object.hasOwn(table, base) ? { row: table[base], same: false } : null;
}

/** The level a Claude model thinks at when none is named. The library says "high" for the newest unless told, so theirs
 *  has to be said to them; any other provider's model is left to its own way. */
export function usualLevel(row: Row): ThinkingKey | undefined {
  if (row.provider !== 'anthropic') return undefined;
  if (/^claude-(?:opus|haiku)-5-5$/.test(row.id)) return 'medium';
  return /^claude-[a-z]+-5(?:-\d)?$/.test(row.id) ? 'high' : 'off';
}
