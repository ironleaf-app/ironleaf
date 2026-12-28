// Private / small-window AI mode (src/main/biz-local-ai.ts):
// Compact system prompt, compact tool set, find-first note retrieval, real Ollama context probing,
// conservative token budgeting, prompt-too-long halve-and-retry, plain local error sentences,
// and recovery for text-written or slightly broken tool calls.

import { randomUUID } from 'node:crypto';
import type { ToolCall } from './providers/types';
import { tokenize } from '../shared/markdown';

export const OLLAMA_PROBE_TIMEOUT_MS = 2_000;
export const OLLAMA_CACHE_TTL_MS = 30_000;






/** True when a message is only a greeting, thanks or short pleasantry (no note lookup needed). */
const GREETING_RE =
  /^\s*(?:hi+|hello+|hey+(?:\s+there)?|g['’]?day|good\s+(?:morning|afternoon|evening|day)|howdy|morning|afternoon|evening|thanks?(?:\s+(?:a\s+lot|so\s+much|very\s+much|mate))?|thank\s+you(?:\s+(?:so\s+much|very\s+much))?|cheers|ta|ok(?:ay)?|sounds\s+good|got\s+it|great|cool|nice|awesome|bye|goodbye|see\s+ya|see\s+you(?:\s+later)?|how\s+are\s+you(?:\s+doing)?|what['’]?s\s+up)\s*[!.,?]*\s*$/i;

export function isGreetingOnly(text: string): boolean {
  const trimmed = String(text ?? '').trim();
  if (!trimmed || trimmed.length > 60) return false;
  return GREETING_RE.test(trimmed);
}

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'being', 'but', 'by', 'can', 'could',
  'did', 'do', 'does', 'done', 'each', 'for', 'from', 'get', 'give', 'had', 'has', 'have',
  'he', 'her', 'here', 'him', 'his', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its',
  'just', 'let', 'like', 'make', 'may', 'me', 'more', 'most', 'much', 'must', 'my', 'need',
  'no', 'not', 'now', 'of', 'on', 'one', 'only', 'or', 'our', 'out', 'over', 'please',
  'put', 'say', 'see', 'she', 'should', 'so', 'some', 'still', 'tell', 'than', 'that',
  'the', 'their', 'them', 'then', 'there', 'these', 'they', 'this', 'those', 'to', 'too',
  'turn', 'under', 'up', 'us', 'use', 'used', 'very', 'want', 'was', 'we', 'were', 'what',
  'when', 'where', 'which', 'who', 'why', 'will', 'with', 'without', 'would', 'write',
  'you', 'your', 'short', 'plain', 'words', 'line', 'list', 'check', 'look', 'give', 'tidy',
  'still', 'far', 'does', 'anything', 'something', 'happened', 'probably', 'friendly',
]);

/** Extracts salient query keywords (with light singularisation for folder/title matching). */
export function extractKeywords(question: string): string[] {
  const raw = tokenize(question);
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (w: string) => {
    if (!w || seen.has(w)) return;
    seen.add(w);
    out.push(w);
  };
  for (const w of raw) {
    if (STOP_WORDS.has(w)) continue;
    if (w.length < 2 && !/^\d+$/.test(w)) continue;
    add(w);
    // Light singularisation so "clients", "jobs", "invoices", "meetings", "lines" match singular forms too.
    if (w.length >= 4 && w.endsWith('s') && !w.endsWith('ss')) {
      const stem = w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.slice(0, -1);
      if (stem.length >= 3 && !STOP_WORDS.has(stem)) add(stem);
    }
  }
  return out;
}

/** True when the question appears to refer to the note open beside the chat. */
export function questionRefersToOpenNote(question: string, openTitle: string | null | undefined): boolean {
  if (/\b(?:this|that|it|its|here|above|open\s+note|this\s+note|this\s+page|current\s+note|this\s+draft|this\s+project|this\s+letter|this\s+email|this\s+document)\b/i.test(question)) {
    return true;
  }
  if (openTitle) {
    const titleWords = extractKeywords(openTitle).filter((w) => w.length >= 4);
    const qLow = question.toLowerCase();
    if (titleWords.some((w) => qLow.includes(w))) return true;
  }
  return false;
}


// ── Ollama context window probing (Requirement 5) ───────────────────────────────────────────────────────────────

export interface OllamaWindowInfo {
  /** Active loaded context_length from /api/ps (if the model is currently loaded). */
  loaded?: number;
  /** The size it is set up to load with (num_ctx from /api/show), when it says one. */
  configured?: number;
  /** Model's maximum / configured context window from /api/show. */
  max?: number;
  /** Best context window to use right now (loaded wins over configured/max). */
  effective: number | null;
}

const positiveInt = (v: unknown): number | undefined => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 512 ? Math.round(n) : undefined;
};

const modelMatches = (listed: unknown, want: string): boolean => {
  if (typeof listed !== 'string' || !listed.trim()) return false;
  const a = listed.trim().toLowerCase();
  const b = want.trim().toLowerCase();
  if (a === b) return true;
  if (a === `${b}:latest` || `${a}:latest` === b) return true;
  return false;
};

/** Parses Ollama GET /api/ps JSON for the loaded model's `context_length`. */
export function parseOllamaPs(data: unknown, modelId: string): number | undefined {
  const models = (data as { models?: unknown } | null)?.models;
  if (!Array.isArray(models)) return undefined;
  for (const entry of models) {
    if (!entry || typeof entry !== 'object') continue;
    const r = entry as Record<string, unknown>;
    if (!modelMatches(r.name, modelId) && !modelMatches(r.model, modelId)) continue;
    const ctx = positiveInt(r.context_length ?? r.num_ctx);
    if (ctx) return ctx;
  }
  return undefined;
}

/** Parses Ollama POST /api/show JSON for configured `num_ctx` and model maximum `context_length`. */
export function parseOllamaShow(data: unknown): { configured?: number; max?: number } {
  if (!data || typeof data !== 'object') return {};
  const obj = data as Record<string, unknown>;
  let configured: number | undefined;
  if (typeof obj.parameters === 'string') {
    const m = /(?:^|\n)\s*num_ctx\s+(\d+)/i.exec(obj.parameters);
    if (m) configured = positiveInt(m[1]);
  }
  let max: number | undefined = positiveInt(obj.context_length);
  const info = obj.model_info;
  if (info && typeof info === 'object') {
    for (const [key, value] of Object.entries(info as Record<string, unknown>)) {
      if (key === 'context_length' || key.endsWith('.context_length')) {
        const n = positiveInt(value);
        if (n && (!max || n < max)) max = n;
      }
    }
  }
  return { ...(configured ? { configured } : {}), ...(max ? { max } : {}) };
}

type FetchLike = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

/**
 * Asks Ollama for the model's real window: GET /api/ps (loaded context_length) and POST /api/show (model max / num_ctx),
 * each with a 2 s timeout. Never throws and never fails the chat if Ollama does not answer.
 */
export async function probeOllamaContextWindow(
  restBase: string,
  modelId: string,
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
  timeoutMs = OLLAMA_PROBE_TIMEOUT_MS,
): Promise<OllamaWindowInfo> {
  const root = restBase.replace(/\/+$/, '').replace(/\/v1$/i, '');
  if (!root || !modelId) return { effective: null };

  const askPs = async (): Promise<number | undefined> => {
    try {
      const res = await fetchImpl(`${root}/api/ps`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) return undefined;
      return parseOllamaPs(await res.json(), modelId);
    } catch {
      return undefined;
    }
  };

  const askShow = async (): Promise<{ configured?: number; max?: number }> => {
    try {
      const res = await fetchImpl(`${root}/api/show`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ model: modelId, name: modelId }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return {};
      return parseOllamaShow(await res.json());
    } catch {
      return {};
    }
  };

  const [loaded, show] = await Promise.all([askPs(), askShow()]);
  const max = show.configured ?? show.max;
  const effective = loaded ?? show.configured ?? show.max ?? null;
  return { ...(loaded ? { loaded } : {}), ...(show.configured ? { configured: show.configured } : {}), ...(max ? { max } : {}), effective };
}

// ── Conservative token budgeting and request trimming (Requirement 5) ───────────────────────────────────────────





// ── Error classification and plain sentences (Requirement 6) ────────────────────────────────────────────────────








// ── Text-written and broken tool call recovery + duplicate call guard (Requirement 8) ───────────────────────────

/** Tries to parse a JSON object (forgiving double-encoded JSON strings, trailing commas, and unquoted keys). */
export function parseLooseObject(raw: unknown): Record<string, unknown> | null {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw !== 'string') return null;
  let text = raw.trim();
  if (!text) return {};
  const tryParse = (s: string): unknown => {
    try {
      return JSON.parse(s);
    } catch {
      return undefined;
    }
  };
  let parsed = tryParse(text);
  // Double-encoded JSON string (common from Ollama / llama.cpp).
  if (typeof parsed === 'string') parsed = tryParse(parsed.trim());
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;

  // Strip trailing commas before } or ].
  const noTrailing = text.replace(/,\s*([}\]])/g, '$1');
  parsed = tryParse(noTrailing);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;

  // Unquoted object keys (e.g. Gemma's `call:read_note{path:"Clients/Saltbush Cafe.md"}`).
  const quotedKeys = noTrailing.replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)(\s*:)/g, '$1"$2"$3');
  parsed = tryParse(quotedKeys);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;

  // Missing a single closing brace.
  if (quotedKeys.startsWith('{') && !quotedKeys.endsWith('}')) {
    parsed = tryParse(`${quotedKeys}}`);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  }
  return null;
}

/** Normalizes structured tool calls from small models (unwraps double-encoded args, repairs minor JSON glitches). */
export function normalizeToolCalls(calls: readonly ToolCall[]): ToolCall[] {
  return calls.map((c) => {
    const parsed = parseLooseObject(c.arguments);
    return parsed ? { ...c, arguments: JSON.stringify(parsed) } : c;
  });
}

function candidateToCall(obj: unknown, offered: ReadonlySet<string>): ToolCall | null {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const r = obj as Record<string, unknown>;
  const fn = r.function && typeof r.function === 'object' && !Array.isArray(r.function) ? (r.function as Record<string, unknown>) : null;
  const name = typeof r.name === 'string'
    ? r.name.trim()
    : typeof r.tool === 'string'
      ? r.tool.trim()
      : typeof fn?.name === 'string'
        ? fn.name.trim()
        : '';
  if (!name || !offered.has(name)) return null;
  const rawArgs = r.arguments ?? r.args ?? r.parameters ?? fn?.arguments ?? fn?.parameters;
  if (rawArgs === undefined) {
    // Allow an explicit { name: "today_get" } call with no arguments only if keys are just name/tool/id/type.
    const extraKeys = Object.keys(r).filter((k) => !['name', 'tool', 'id', 'type', 'function'].includes(k));
    if (extraKeys.length > 0) return null;
    return { id: `text_${randomUUID().slice(0, 8)}`, name, arguments: '{}' };
  }
  const args = parseLooseObject(rawArgs);
  if (!args) return null;
  return { id: `text_${randomUUID().slice(0, 8)}`, name, arguments: JSON.stringify(args) };
}

function parseJsonBlockToCalls(raw: string, offered: ReadonlySet<string>): ToolCall[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    const obj = parseLooseObject(trimmed);
    if (!obj) return [];
    parsed = obj;
  }
  const items = Array.isArray(parsed) ? parsed : [parsed];
  const calls: ToolCall[] = [];
  for (const item of items) {
    const c = candidateToCall(item, offered);
    if (c) calls.push(c);
  }
  return calls;
}

/**
 * Recovers tool calls that a small model wrote as text instead of structured tool_calls.
 * Only runs a call when it is plainly structured as a call to a tool in `offered`.
 * Otherwise returns null so the model's words are shown directly.
 */
export function extractTextToolCalls(text: string, offered: ReadonlySet<string>): { calls: ToolCall[]; remainingText: string } | null {
  if (!text.trim() || !offered.size) return null;
  const calls: ToolCall[] = [];
  let remaining = text;

  // 1. Explicit XML tags: <tool_call>...</tool_call> or <function_call>...</function_call>
  const tagRe = /<(?:tool_call|function_call|tool_use)>\s*([\s\S]*?)\s*<\/(?:tool_call|function_call|tool_use)>/gi;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(text)) !== null) {
    const found = parseJsonBlockToCalls(m[1], offered);
    if (found.length) {
      calls.push(...found);
      remaining = remaining.replace(m[0], '');
    }
  }
  if (calls.length) return { calls, remainingText: remaining.trim() };

  // 2. Fenced JSON blocks: ```json { "name": "...", "arguments": {...} } ```
  const fenceRe = /```(?:json|tool_call)?\s*\n([\s\S]*?)```/gi;
  while ((m = fenceRe.exec(text)) !== null) {
    const found = parseJsonBlockToCalls(m[1], offered);
    if (found.length) {
      calls.push(...found);
      remaining = remaining.replace(m[0], '');
    }
  }
  if (calls.length) return { calls, remainingText: remaining.trim() };

  // 3. Gemma-style call:tool_name{...} or <|call|>tool_name({...})
  const callPrefixRe = /(?:<\|call\|>)?\bcall:([a-z][a-z0-9_]*)(\{[\s\S]*?\})(?:<\|end\|>)?/g;
  while ((m = callPrefixRe.exec(text)) !== null) {
    const name = m[1];
    if (!offered.has(name)) continue;
    const args = parseLooseObject(m[2]);
    if (!args) continue;
    calls.push({ id: `text_${randomUUID().slice(0, 8)}`, name, arguments: JSON.stringify(args) });
    remaining = remaining.replace(m[0], '');
  }
  if (calls.length) return { calls, remainingText: remaining.trim() };

  // 4. Bare JSON object or array as the whole reply.
  const trimmed = text.trim();
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    const found = parseJsonBlockToCalls(trimmed, offered);
    if (found.length) return { calls: found, remainingText: '' };
  }

  // 5. Standalone function call syntax as the whole reply: search_notes({"query": "BAS"})
  const fnMatch = /^([a-z][a-z0-9_]*)\s*\(\s*(\{[\s\S]*\})?\s*\)\s*;?$/i.exec(trimmed);
  if (fnMatch && offered.has(fnMatch[1])) {
    const args = fnMatch[2] ? parseLooseObject(fnMatch[2]) : {};
    if (args) {
      return { calls: [{ id: `text_${randomUUID().slice(0, 8)}`, name: fnMatch[1], arguments: JSON.stringify(args) }], remainingText: '' };
    }
  }

  return null;
}


