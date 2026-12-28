// For the tests of the model layer (src/main/providers): loads it as the app does (the model library comes from
// node_modules, the rest is bundled), and stands in for the network. No request leaves this computer: `fetch` is a
// function here that writes down what was asked and answers from a script, in each service's own way of streaming.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'rolldown';

const root = path.join(import.meta.dirname, '..');

/** The model layer, with every one of its modules' exports in one place. `close()` removes the temporary copy. */
export async function loadModels() {
  const work = mkdtempSync(path.join(tmpdir(), 'ironleaf-models-'));
  const entry = path.join(work, 'entry.ts');
  const parts = ['index', 'connections', 'pi-model', 'facts', 'think', 'room', 'failure', 'watch', 'usage', 'small', 'messages'];
  const { existsSync } = await import('node:fs');
  writeFileSync(entry, parts.map((p) => path.join(root, `src/main/providers/${p}.ts`)).filter(existsSync).map((p) => `export * from ${JSON.stringify(p)};`).join('\n'));
  await build({ input: entry, platform: 'node', external: [/^@earendil-works\//, 'electron'], output: { file: path.join(work, 'models.mjs'), format: 'esm', inlineDynamicImports: true }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  symlinkSync(path.join(root, 'node_modules', '@earendil-works'), path.join(work, 'node_modules', '@earendil-works'), 'junction');
  const P = await import(pathToFileURL(path.join(work, 'models.mjs')).href);
  let folders = 0;

  /** A service with these connections, each with a key unless it needs none. */
  const service = async (connections, extra = {}) => {
    const dir = path.join(work, `data-${++folders}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'connections.json'), JSON.stringify({ version: 1, connections: connections.map(connection), transcription: null, ...extra }));
    const keys = Object.fromEntries(connections.filter((c) => !c.noAuth && c.key !== null).map((c) => [c.id, c.key ?? 'made-up-key']));
    const s = new P.ProviderService({ keys, has: (id) => Object.hasOwn(keys, id), get: (id) => keys[id], set: async (id, k) => void (keys[id] = k), remove: async (id) => void delete keys[id] }, new P.ConnectionStore(dir));
    await s.start();
    s.dir = dir;
    return s;
  };
  return { P, service, close: () => rmSync(work, { recursive: true, force: true }) };
}

const PRESET = {
  anthropic: { baseURL: 'https://api.anthropic.com', api: 'anthropic-messages' },
  openai: { baseURL: 'https://api.openai.com/v1', api: 'openai-responses' },
  google: { baseURL: 'https://generativelanguage.googleapis.com/v1beta', api: 'google-generative-ai' },
  ollama: { baseURL: 'http://127.0.0.1:11434/v1', api: 'openai-completions', noAuth: true },
  custom: { api: 'openai-completions' },
};
/** A saved connection: `{ id, kind, models: ['id' or { id, … }] }`, and the rest as the app fills it in. */
export function connection(c) {
  const { key: _key, ...rest } = c;
  return { name: c.id, noAuth: false, ...PRESET[c.kind], ...rest, models: (c.models ?? []).map((m) => (typeof m === 'string' ? { id: m } : m)) };
}

/** Ironleaf AI, standing in: each of `answers` in turn (the last one stays) is what its `chat` gives back, or a function
 *  of the request. `asked` holds the requests. */
export function hosted(...answers) {
  const asked = [];
  return {
    asked,
    available: () => true,
    onChange: () => () => {},
    view: () => ({ status: 'ready', told: [], readAloud: 'ironleaf' }),
    chat: async (req, o) => {
      asked.push(req);
      const next = answers.length > 1 ? answers.shift() : answers[0];
      return typeof next === 'function' ? next(req, o) : next;
    },
  };
}

// ── The stand-in network ──

const encoder = new TextEncoder();
/** A streamed answer: pieces sent one at a time, `wait` a pause in milliseconds between them. A number among them is a pause. */
function streamed(pieces, { status = 200, headers = {}, signal } = {}) {
  const body = new ReadableStream({
    async start(controller) {
      const stop = () => {
        try {
          controller.error(signal.reason ?? new DOMException('Aborted', 'AbortError'));
        } catch {}
      };
      signal?.addEventListener('abort', stop, { once: true });
      for (const piece of pieces) {
        if (signal?.aborted) return;
        if (piece === 'drop') return controller.error(new TypeError('terminated'));
        if (typeof piece === 'number') await new Promise((r) => (setTimeout(r, piece), signal?.addEventListener('abort', r, { once: true })));
        else controller.enqueue(encoder.encode(piece));
      }
      try {
        controller.close();
      } catch {}
    },
  });
  return new Response(body, { status, headers: { 'content-type': 'text/event-stream', ...headers } });
}
const event = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
const line = (data) => `data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`;

/** A refusal or a fault, as a service answers it. */
export const refusal = (status, body, headers = {}) => () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': typeof body === 'string' ? 'text/plain' : 'application/json', ...headers } });

/** An answer: `text`, `thinking`, `calls: [{ id, name, args }]` (`args` as text is sent as it is, half-written or not),
 *  `stop` ('end', 'length', 'refused'), `usage: { in, out, cached, written }`. `before` and `after` are pieces put around it,
 *  and `cutDead` leaves off its end. */
export function answer(a = {}) {
  return (request) => {
    const shape = request.url.includes(':streamGenerateContent') ? gemini : request.url.endsWith('/responses') ? responses : request.url.includes('/messages') ? claude : completions;
    return streamed([...(a.before ?? []), ...shape({ text: '', calls: [], usage: {}, stop: 'end', ...a }, request.body), ...(a.after ?? [])], { signal: request.signal, headers: a.headers });
  };
}
const argsText = (c) => (typeof c.args === 'string' ? c.args : JSON.stringify(c.args ?? {}));

function claude(a, sent) {
  const u = { in: 9, out: 3, cached: 0, written: 0, ...a.usage };
  const out = [event('message_start', { message: { id: 'm1', type: 'message', role: 'assistant', model: sent.model, content: [], stop_reason: null, usage: { input_tokens: u.in, output_tokens: 0, cache_read_input_tokens: u.cached, cache_creation_input_tokens: u.written } } })];
  let index = 0;
  const block = (start, deltas) => {
    out.push(event('content_block_start', { index, content_block: start }));
    for (const d of deltas) out.push(event('content_block_delta', { index, delta: d }));
    out.push(event('content_block_stop', { index }));
    index++;
  };
  if (a.thinking) block({ type: 'thinking', thinking: '', signature: '' }, [{ type: 'thinking_delta', thinking: a.thinking }, { type: 'signature_delta', signature: 'signed' }]);
  if (a.text) block({ type: 'text', text: '' }, [{ type: 'text_delta', text: a.text }]);
  for (const c of a.calls) block({ type: 'tool_use', id: c.id, name: c.name, input: {} }, [{ type: 'input_json_delta', partial_json: argsText(c) }]);
  if (a.cutDead) return out;
  const reason = a.stop === 'length' ? 'max_tokens' : a.stop === 'refused' ? 'refusal' : a.calls.length ? 'tool_use' : 'end_turn';
  out.push(event('message_delta', { delta: { stop_reason: reason, ...(a.stop === 'refused' ? { stop_details: { type: 'refusal', category: 'other', explanation: a.explanation ?? null } } : {}) }, usage: { output_tokens: u.out } }), event('message_stop', {}));
  return out;
}

function responses(a, sent) {
  const u = { in: 9, out: 3, cached: 0, ...a.usage };
  const out = [event('response.created', { sequence_number: 0, response: { id: 'resp_1', object: 'response', status: 'in_progress', model: sent.model, output: [] } })];
  const items = [];
  let index = 0;
  if (a.thinking !== undefined) {
    const item = { id: 'rs_1', type: 'reasoning', summary: [], ...(sent.include?.includes('reasoning.encrypted_content') ? { encrypted_content: 'sealed' } : {}) };
    out.push(event('response.output_item.added', { output_index: index, item: { ...item, encrypted_content: undefined } }), event('response.output_item.done', { output_index: index, item }));
    items.push(item);
    index++;
  }
  if (a.text) {
    const item = { id: 'msg_1', type: 'message', role: 'assistant', status: 'in_progress', content: [] };
    const done = { ...item, status: 'completed', content: [{ type: 'output_text', text: a.text, annotations: [] }] };
    const at = { item_id: 'msg_1', output_index: index, content_index: 0 };
    out.push(
      event('response.output_item.added', { output_index: index, item }),
      event('response.content_part.added', { ...at, part: { type: 'output_text', text: '', annotations: [] } }),
      event('response.output_text.delta', { ...at, delta: a.text }),
      event('response.output_text.done', { ...at, text: a.text }),
      event('response.content_part.done', { ...at, part: done.content[0] }),
      event('response.output_item.done', { output_index: index, item: done }),
    );
    items.push(done);
    index++;
  }
  for (const c of a.calls) {
    const item = { id: `fc_${c.id}`, type: 'function_call', call_id: c.id, name: c.name, arguments: '', status: 'in_progress' };
    const at = { item_id: item.id, output_index: index };
    const text = argsText(c);
    out.push(event('response.output_item.added', { output_index: index, item }), event('response.function_call_arguments.delta', { ...at, delta: text }));
    const cut = a.stop === 'length' && c === a.calls.at(-1);
    const done = { ...item, arguments: text, status: cut ? 'incomplete' : 'completed' };
    if (!cut) out.push(event('response.function_call_arguments.done', { ...at, arguments: text }), event('response.output_item.done', { output_index: index, item: done }));
    items.push(done);
    index++;
  }
  if (a.cutDead) return out;
  const response = { id: 'resp_1', object: 'response', status: a.stop === 'length' ? 'incomplete' : 'completed', model: sent.model, output: items, ...(a.stop === 'length' ? { incomplete_details: { reason: 'max_output_tokens' } } : {}), usage: { input_tokens: u.in + u.cached, input_tokens_details: { cached_tokens: u.cached }, output_tokens: u.out, total_tokens: u.in + u.cached + u.out } };
  out.push(event(a.stop === 'length' ? 'response.incomplete' : 'response.completed', { response }));
  return out;
}

function completions(a, sent) {
  const u = { in: 9, out: 3, cached: 0, ...a.usage };
  const chunk = (delta, finish = null, usage) => line({ id: 'c1', object: 'chat.completion.chunk', created: 1, model: sent.model, choices: [{ index: 0, delta, finish_reason: finish }], ...(usage ? { usage } : {}) });
  const out = [];
  if (a.thinking) out.push(chunk({ role: 'assistant', reasoning_content: a.thinking }));
  if (a.text) out.push(chunk({ role: 'assistant', content: a.text }));
  a.calls.forEach((c, index) => out.push(chunk({ tool_calls: [{ index, id: c.id, type: 'function', function: { name: c.name, arguments: '' } }] }), chunk({ tool_calls: [{ index, function: { arguments: argsText(c) } }] })));
  if (a.cutDead) return out;
  out.push(chunk({}, a.stop === 'length' ? 'length' : a.stop === 'refused' ? 'content_filter' : a.calls.length ? 'tool_calls' : 'stop', { prompt_tokens: u.in + u.cached, completion_tokens: u.out, total_tokens: u.in + u.cached + u.out, prompt_tokens_details: { cached_tokens: u.cached } }), line('[DONE]'));
  return out;
}

function gemini(a) {
  const u = { in: 9, out: 3, cached: 0, thought: 0, ...a.usage };
  const say = (parts, finishReason, usage) => line({ candidates: [{ content: { role: 'model', parts }, index: 0, ...(finishReason ? { finishReason } : {}) }], ...(usage ? { usageMetadata: usage } : {}) });
  const out = [];
  if (a.text) out.push(say([{ text: a.text }]));
  for (const c of a.calls) out.push(say([{ functionCall: { id: c.id, name: c.name, args: c.args ?? {} }, thoughtSignature: 'c2lnbmVk' }]));
  if (a.cutDead) return out;
  out.push(say([], a.stop === 'length' ? 'MAX_TOKENS' : a.stop === 'refused' ? 'SAFETY' : 'STOP', { promptTokenCount: u.in + u.cached, cachedContentTokenCount: u.cached, candidatesTokenCount: u.out - u.thought, thoughtsTokenCount: u.thought, totalTokenCount: u.in + u.cached + u.out }));
  return out;
}

/**
 * Stands in for `fetch` while `run` runs. `script` is one answer for every request, or a list taken in turn (the last one
 * stays). Gives back what `run` did, and every request made: `{ url, method, headers, body, signal, at }`.
 */
export async function wire(script, run) {
  const seen = [];
  const real = globalThis.fetch;
  const list = Array.isArray(script) ? [...script] : [script];
  globalThis.fetch = async (input, init = {}) => {
    const asked = input instanceof Request ? input : null;
    const headers = Object.fromEntries(new Headers(init.headers ?? asked?.headers));
    const raw = init.body ?? (asked ? await asked.text() : undefined);
    let body = raw;
    try {
      body = JSON.parse(raw);
    } catch {}
    const request = { url: String(asked?.url ?? input).split('?')[0], method: init.method ?? asked?.method ?? 'GET', headers, body, signal: init.signal ?? asked?.signal, at: Date.now() };
    seen.push(request);
    request.signal?.throwIfAborted?.();
    const next = list.length > 1 ? list.shift() : list[0];
    const got = await next(request);
    if (got instanceof Error) throw got;
    return got;
  };
  try {
    const result = await run(seen);
    return { result, seen };
  } finally {
    globalThis.fetch = real;
  }
}
