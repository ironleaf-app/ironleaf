// node --test tests/ai-failures.test.mjs : what a failed request comes back as (src/main/providers/failure.ts, watch.ts).
// Each is told apart, said in plain words with what to do next, and asked again only when that can help.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { load } from './desk-load.mjs';
import { answer, hosted, loadModels, refusal, wire } from './ai-models-load.mjs';

let M;
let small;
before(async () => {
  M = await loadModels();
  small = await load('src/main/biz-local-ai.ts');
});
after(() => M.close());

const CLAUDE = [{ id: 'a', name: 'Anthropic', kind: 'anthropic', models: ['claude-opus-5-5'] }, 'claude-opus-5-5'];
const OPENAI = [{ id: 'a', name: 'OpenAI', kind: 'openai', models: ['gpt-5.4'] }, 'gpt-5.4'];
const GEMINI = [{ id: 'a', name: 'Google Gemini', kind: 'google', models: ['gemini-2.5-flash'] }, 'gemini-2.5-flash'];
const ROUTER = [{ id: 'a', name: 'OpenRouter', kind: 'custom', baseURL: 'https://openrouter.ai/api/v1', models: ['google/gemini-3.5-flash'] }, 'google/gemini-3.5-flash'];
const GROQ = [{ id: 'a', name: 'Groq', kind: 'custom', baseURL: 'https://api.groq.com/openai/v1', models: ['llama-3.3-70b-versatile'] }, 'llama-3.3-70b-versatile'];
const HERE = [{ id: 'a', name: 'My server', kind: 'custom', baseURL: 'http://127.0.0.1:8080/v1', noAuth: true, models: ['small-one'] }, 'small-one'];
const HOME = [{ id: 'a', name: 'Ollama', kind: 'ollama', baseURL: 'http://ollama.local:11434/v1', models: ['llama3.2'] }, 'llama3.2'];

async function ask([connection, model], script, opts = {}) {
  const service = await M.service([connection]);
  service.retryWaits = [1, 2];
  if (opts.idleMs) service.idleMs = opts.idleMs;
  const { result, seen } = await wire(script, () => service.stream({ provider: 'a', model }, 'Be brief.', [{ role: 'user', text: 'Hello' }], { signal: AbortSignal.timeout(8000), maxTokens: 4000, ...opts }));
  service.stop();
  return { ...result, sent: seen.filter((r) => /completions|messages|responses|streamGenerate/.test(r.url)) };
}
const claude = (type, message, more = {}) => ({ type: 'error', error: { type, message, ...more }, request_id: 'req_1' });
const openai = (code, message, type = code) => ({ error: { message, type, param: null, code } });
const google = (code, status, message, details = []) => ({ error: { code, message, status, details } });
const quota = (id, message = 'You exceeded your current quota, please check your plan and billing details.') => google(429, 'RESOURCE_EXHAUSTED', message, [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: id }] }, { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '37s' }]);

/** No codes, no JSON, nobody's raw message: a sentence or two that ends with what to do. */
function plain(words) {
  assert.match(words, /^(?:[A-Z]|llama3\.2 |small-one )[^{}<>"_\\]*[.]$/, words); // a capital, or a model by its own name
  assert.doesNotMatch(words, /\b[45]\d\d\b|https?:|API|token|quota|undefined|null|error/i, words);
}

// [what happened, who, status, reply, headers] → [kind, closer reason, words, times asked]
const BUSY = (from, when = 'in a minute') => `${from} is busy right now. Try again ${when}.`;
const CREDIT = (from) => `Your ${from} account is out of credit. Add some with ${from}, then try again.`;
const LIMIT = (from, when = 'later') => `Your ${from} account has used all it is allowed for now. Try again ${when}, or raise its limit with ${from}.`;
const LONG = (model) => `${model} ran out of room for this question. Start a new chat, or ask about fewer notes at once.`;
const FAULT = (from) => `${from} had a problem of its own and couldn’t answer. Try again in a minute.`;
const CHAT = (from) => `${from} couldn’t follow this chat. Start a new chat and ask again.`;
const KEY = 'The key was refused. Check it in Settings › AI.';
const TABLE = [
  ['rate limited', CLAUDE, 429, claude('rate_limit_error', 'This request would exceed your organization’s rate limit of 30,000 input tokens per minute.'), {}, 'busy', undefined, BUSY('Anthropic'), 3],
  ['overloaded', CLAUDE, 529, claude('overloaded_error', 'Overloaded'), {}, 'busy', undefined, BUSY('Anthropic'), 3],
  ['a wait too long to sit through', CLAUDE, 429, claude('rate_limit_error', 'Rate limited.'), { 'retry-after': '600' }, 'busy', undefined, BUSY('Anthropic', 'in 10 minutes'), 1],
  ['out of credit', OPENAI, 429, openai('insufficient_quota', 'You exceeded your current quota, please check your plan and billing details.'), {}, 'credit', undefined, CREDIT('OpenAI'), 1],
  ['credit too low', CLAUDE, 400, claude('invalid_request_error', 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.'), {}, 'credit', undefined, CREDIT('Anthropic'), 1],
  ['a payment problem', CLAUDE, 402, claude('billing_error', 'There is a problem with your billing.'), {}, 'credit', undefined, CREDIT('Anthropic'), 1],
  ['no credits left', ROUTER, 402, { error: { message: 'Insufficient credits. Add more using https://openrouter.ai/settings/credits', code: 402 } }, {}, 'credit', undefined, CREDIT('OpenRouter'), 1],
  ['the month’s spending cap', CLAUDE, 429, claude('rate_limit_error', 'Spend limit.', { details: { error_code: 'enforced_spend_limit_reached' } }), {}, 'limit', undefined, LIMIT('Anthropic'), 1],
  ['the day’s questions used up', GEMINI, 429, quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier'), {}, 'limit', undefined, LIMIT('Google Gemini'), 1],
  ['a busy minute, in the same words', GEMINI, 429, quota('GenerateRequestsPerMinutePerProjectPerModel-FreeTier'), {}, 'busy', undefined, BUSY('Google Gemini', 'in 40 seconds'), 1],
  ['a day’s allowance, with when it starts again', GROQ, 429, openai('rate_limit_exceeded', 'Rate limit reached for model `llama-3.3-70b-versatile` on tokens per day (TPD): Limit 100000, Used 99000, Requested 2000. Please try again in 14m24s. Need more tokens? Upgrade at https://console.groq.com/settings/billing', 'tokens'), {}, 'limit', undefined, LIMIT('Groq', 'in 14 minutes'), 1],
  ['wrong key', CLAUDE, 401, claude('authentication_error', 'invalid x-api-key'), {}, 'key', undefined, KEY, 1],
  ['wrong key, in Google’s way', GEMINI, 400, google(400, 'INVALID_ARGUMENT', 'API key not valid. Please pass a valid API key.', [{ reason: 'API_KEY_INVALID' }]), {}, 'key', undefined, KEY, 1],
  ['model gone', CLAUDE, 404, claude('not_found_error', 'model: claude-opus-5-5'), {}, 'model', undefined, 'Anthropic doesn’t offer that model. Choose another model in Settings › AI.', 1],
  ['a model the account may not use', OPENAI, 404, openai('model_not_found', 'Your organization must be verified to use the model `gpt-5.4`.'), {}, 'model', undefined, 'Your OpenAI account isn’t set up to use GPT-5.4. Check the account with OpenAI, or choose another model in Settings › AI.', 1],
  ['too long', CLAUDE, 400, claude('invalid_request_error', 'prompt is too long: 1000213 tokens > 1000000 maximum'), {}, 'too-long', undefined, LONG('Claude Opus 5.5'), 1],
  ['too long, tools and all', ROUTER, 400, { error: { message: 'This endpoint’s maximum context length is 131072 tokens. However, you requested about 240123 tokens (198123 of text input, 10000 of tool input, 32000 in the output).', code: 400 } }, {}, 'too-long', undefined, null, 1],
  ['too long, as a small server puts it', HOME, 400, { error: { message: 'the prompt is longer than the context length', type: 'invalid_request_error' } }, {}, 'too-long', undefined, LONG('llama3.2'), 1],
  ['too long, as another does', HERE, 500, { error: 'input (9001 tokens) does not fit: raise n_ctx' }, {}, 'too-long', undefined, LONG('small-one'), 1],
  ['too much too fast, not too long', ROUTER, 429, { error: { message: 'Too many tokens, please wait before trying again.', code: 429 } }, {}, 'busy', undefined, BUSY('OpenRouter'), 3],
  ['no memory for so much at once', HOME, 500, { error: { message: 'out of memory: could not allocate for a context size of 131072' } }, {}, 'other', undefined, 'The computer it runs on doesn’t have enough free memory for llama3.2. Close other apps there, or choose a smaller model in Settings › AI.', 1],
  ['bigger than a whole minute’s allowance', GROQ, 413, openai('rate_limit_exceeded', 'Request too large for model `llama-3.3-70b-versatile` on tokens per minute (TPM): Limit 12000, Requested 47300, please reduce your message size and try again.', 'tokens'), {}, 'too-long', undefined, 'Your Groq account can only send so much in a minute, and it ran out of room for this question. Ask about fewer notes at once, or raise the limit with Groq.', 1],
  ['a chat that starts on an answer', CLAUDE, 400, claude('invalid_request_error', 'This model does not support assistant message prefill. The conversation must end with a user message.'), {}, 'other', undefined, CHAT('Anthropic'), 1],
  ['edited history', CLAUDE, 400, claude('invalid_request_error', 'messages.3.content.0: Invalid `signature` in `thinking` block. The block is bound to a different conversation.'), {}, 'other', undefined, CHAT('Anthropic'), 1],
  ['no tools', ROUTER, 404, { error: { message: 'No endpoints found that support tool use.', code: 404 } }, {}, 'other', 'no-tools', null, 1],
  ['a request it can’t read', OPENAI, 400, openai('invalid_value', 'Invalid value for reasoning.effort.', 'invalid_request_error'), {}, 'other', undefined, 'OpenAI couldn’t take this request. Start a new chat and try again. If it keeps happening, choose another model in Settings › AI.', 1],
  ['server fault', CLAUDE, 500, claude('api_error', 'Internal server error'), {}, 'other', 'fault', FAULT('Anthropic'), 3],
  ['server fault, said to be final', CLAUDE, 500, claude('api_error', 'Internal server error'), { 'x-should-retry': 'false' }, 'other', 'fault', FAULT('Anthropic'), 1],
  ['a fault passed on from behind', ROUTER, 502, { error: { message: 'Provider returned error', code: 502, metadata: { raw: '{"error":{"message":"upstream down","type":"server_error"}}' } } }, {}, 'other', 'fault', FAULT('OpenRouter'), 3],
  ['a page of its own from a web filter', OPENAI, 403, '<!DOCTYPE html><html><title>Access denied</title><script>function tools() {}</script></html>', {}, 'offline', undefined, 'Something on this network stopped Ironleaf from reaching OpenAI. Try another network, or ask whoever looks after this one.', 1],
];
for (const [what, who, status, reply, headers, kind, detail, words, times] of TABLE) {
  test(`${what}: ${kind}${detail ? ` (${detail})` : ''}`, async () => {
    const r = await ask(who, refusal(status, reply, headers));
    assert.deepEqual([r.stopReason, r.failure.kind, r.failure.detail, r.sent.length], ['error', kind, detail, times], r.error);
    assert.equal(r.error, r.failure.words);
    if (words) assert.equal(r.error, words);
    plain(r.error);
    assert.equal(/tool|function/i.test(r.error), detail === 'no-tools', 'and asks without tools only where they are the trouble');
  });
}

test('each says where to put it right: the service’s own page, or a page of Settings', async () => {
  const link = async (who, status, reply) => (await ask(who, refusal(status, reply))).failure.link;
  assert.deepEqual(await link(OPENAI, 429, openai('insufficient_quota', 'No.')), { label: 'Add credit', place: 'https://platform.openai.com/settings/organization/billing' });
  assert.match((await link(CLAUDE, 402, claude('billing_error', 'No.'))).place, /^https:\/\/platform\.claude\.com\/settings\//);
  assert.deepEqual(await link(CLAUDE, 401, claude('authentication_error', 'No.')), { label: 'Open AI settings', place: 'settings:models' });
  // A page named in the reply is offered when it is the service's own, and only then.
  const other = [{ id: 'a', name: 'Example', kind: 'custom', baseURL: 'https://api.models.example/v1', models: ['m'] }, 'm'];
  assert.equal((await link(other, 402, { error: { message: 'Insufficient balance. Top up at https://models.example/account/billing.' } })).place, 'https://models.example/account/billing');
  assert.equal(await link(other, 402, { error: { message: 'Insufficient balance. Top up at https://elsewhere.example/billing' } }), undefined);
});

test('a recording that couldn’t be written down says the same, and never in the service’s own words', async () => {
  const { transcribeErrorKind } = await load('src/shared/recorder.ts');
  const other = '. Try again, or choose another connection for transcription in Settings › AI.';
  const rows = [
    [429, openai('insufficient_quota', 'You exceeded your current quota, please check your plan and billing details.'), CREDIT('Groq'), 'auth'],
    [429, openai('rate_limit_exceeded', 'Rate limit reached for requests per minute.', 'requests'), BUSY('Groq'), 'other'],
    [503, openai('server_error', 'Service unavailable'), BUSY('Groq'), 'other'],
    [500, openai('api_error', 'Internal Server Error'), FAULT('Groq'), 'other'],
    [401, openai('invalid_api_key', 'Invalid API Key'), 'Groq didn’t accept the key. Check it in Settings › AI.'],
    [403, '<!DOCTYPE html><html><title>Blocked</title></html>', 'Something on this network stopped Ironleaf from reaching Groq. Try another network, or ask whoever looks after this one.', 'offline'],
    [404, openai('model_not_found', 'The model `whisper-1` does not exist.'), 'Groq has no speech-to-text at that address, or no model named whisper-1. Check Transcription in Settings › AI.', 'other'],
    [400, openai('invalid_request_error', 'could not process file - is it a valid media file?'), `Groq couldn’t write this down${other}`, 'other'],
    [413, openai('request_too_large', 'Request Entity Too Large'), `Groq couldn’t write this down${other}`, 'other'],
  ];
  const service = await M.service([GROQ[0]], { transcription: { connection: 'a', model: 'whisper-1' } });
  for (const [status, reply, words, kind] of rows) {
    const { result } = await wire(refusal(status, reply), () => service.transcribe(new Uint8Array(4), 'audio/wav'));
    assert.equal(result.error, words);
    // The recorder sorts them by their words: a busy minute isn't an empty account, and doesn't stop the writing down.
    if (kind) assert.equal(transcribeErrorKind(result.error, ''), kind, words);
  }
  service.stop();
});

test('a list of models that can’t be had is said without a code, and Ollama’s other list is still tried', async () => {
  const list = async ([connection], script) => {
    const service = await M.service([{ ...connection, models: [] }]);
    service.stop();
    return wire(script, () => service.listRemote('a').catch((err) => err.message));
  };
  assert.equal((await list(OPENAI, refusal(500, openai('server_error', 'Oops')))).result, 'OpenAI couldn’t give its model list. Type the model’s name instead, or try again.');
  const proxied = await list(HOME, [refusal(500, 'no such route'), () => Response.json({ data: [{ id: 'llama3.2' }] })]);
  assert.deepEqual([proxied.result, proxied.seen.map((r) => new URL(r.url).pathname)], [[{ id: 'llama3.2', name: 'llama3.2' }], ['/api/tags', '/v1/models']]);
});

test('a wait the service asks for is kept to, then the answer comes', async () => {
  const r = await ask(CLAUDE, [refusal(429, claude('rate_limit_error', 'Rate limited.'), { 'retry-after': '1' }), answer({ text: 'Here.' })]);
  assert.deepEqual([r.text, r.stopReason, r.failure, r.sent.length], ['Here.', 'stop', undefined, 2]);
  const waited = r.sent[1].at - r.sent[0].at;
  assert.ok(waited >= 990, `${waited} ms`);
});

test('Stop is heard while it waits to ask again', async () => {
  const stop = new AbortController();
  let from = 0;
  const busy = (request) => {
    from = Date.now();
    setTimeout(() => stop.abort(), 100);
    return refusal(429, claude('rate_limit_error', 'Rate limited.'), { 'retry-after': '10' })(request);
  };
  const r = await ask(CLAUDE, busy, { signal: stop.signal });
  assert.deepEqual([r.stopReason, r.error, r.sent.length], ['aborted', 'Stopped.', 1]);
  assert.ok(Date.now() - from < 5000);
});

test('a refusal keeps the words so far, and isn’t asked again', async () => {
  for (const who of [CLAUDE, ROUTER, GEMINI]) {
    const r = await ask(who, answer({ text: 'Here is the first part. ', stop: 'refused', explanation: 'raw {words} of the service' }));
    assert.deepEqual([r.text, r.stopReason, r.failure.kind, r.sent.length], ['Here is the first part. ', 'error', 'refused', 1]);
    assert.match(r.error, /declined to answer this\. Ask it another way, or choose another model\.$/);
    plain(r.error);
  }
});

test('a chat that fills the model part-way keeps its words too', async () => {
  const full = (request) => {
    const said = answer({ text: 'Nearly all of it', cutDead: true })(request);
    return new Response(ReadableStream.from((async function* () {
      yield* said.body;
      yield new TextEncoder().encode('event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"model_context_window_exceeded"},"usage":{"output_tokens":9}}\n\n');
    })()), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  const r = await ask(CLAUDE, full);
  assert.deepEqual([r.text, r.failure.kind, r.error], ['Nearly all of it', 'too-long', LONG('Claude Opus 5.5')]);
});

test('a dropped connection: asked again while nothing has been read, never once some has', async () => {
  for (const who of [CLAUDE, OPENAI, ROUTER]) {
    const again = await ask(who, [answer({ before: ['drop'] }), answer({ text: 'Whole.' })]);
    assert.deepEqual([again.text, again.failure, again.sent.length], ['Whole.', undefined, 2], who[0].name);
    const read = await ask(who, (request) => answer({ text: 'Half an an', cutDead: true })(request));
    assert.deepEqual([read.text, read.failure.kind, read.failure.detail, read.sent.length], ['Half an an', 'other', 'cut-off', 1], who[0].name);
    assert.equal(read.error, `${who[0].name} stopped part way through the answer. Try again.`);
  }
  // Gemini ends a question it won't take without a word of why.
  const none = await ask(GEMINI, () => new Response('data: {"promptFeedback":{"blockReason":"OTHER"}}\n\n', { headers: { 'content-type': 'text/event-stream' } }));
  assert.equal(none.error, 'Google Gemini ended without an answer. Try again, or ask it another way.');
});

test('an error in the middle of a stream reads as the same thing said at the start', async () => {
  const mid = (body) => () => new Response(`event: error\ndata: ${JSON.stringify(body)}\n\n`, { headers: { 'content-type': 'text/event-stream' } });
  const busy = await ask(CLAUDE, mid(claude('overloaded_error', 'Overloaded')));
  assert.deepEqual([busy.failure.kind, busy.error, busy.sent.length], ['busy', BUSY('Anthropic'), 3]);
  const fault = await ask(OPENAI, mid({ type: 'error', code: 'server_error', message: 'The server had an error while processing your request.' }));
  assert.deepEqual([fault.failure.detail, fault.error], ['fault', FAULT('OpenAI')]);
});

test('no way through: why, where that is known, and one more try', async () => {
  const cause = (code) => () => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error(code), { code }) });
  for (const who of [CLAUDE, OPENAI]) {
    const r = await ask(who, cause('ENOTFOUND'));
    assert.deepEqual([r.failure.kind, r.sent.length], ['offline', 2]);
    assert.match(r.error, new RegExp(`^${who[0].name} couldn’t be reached: its address could not be found\\. Check that this PC is online`));
    plain(r.error);
  }
  const bare = await ask(CLAUDE, () => new TypeError('fetch failed'));
  assert.equal(bare.error, 'Anthropic couldn’t be reached. Check this PC’s internet connection and try again.');
});

test('turned down for its length alone, a shorter answer is asked for', async () => {
  const less = async (who, status, reply, opts = {}) => {
    const r = await ask(who, [refusal(status, reply), answer({ text: 'Done.' })], opts);
    return [r.text, ...r.sent.map((s) => s.body.max_tokens ?? s.body.max_completion_tokens ?? s.body.max_output_tokens)];
  };
  const router = (message, code = 400) => ({ error: { message, code } });
  const unknown = [{ id: 'a', name: 'Example', kind: 'custom', baseURL: 'https://models.example/v1', models: [{ id: 'm', contextWindow: 200_000, maxTokens: 50_000 }] }, 'm'];
  const full = { maxTokens: 50_000 };
  // An account with little credit, a model that writes less than was thought, a room fuller than was thought.
  assert.deepEqual(await less(ROUTER, 402, router('This request requires more credits, or fewer max_tokens. You requested up to 36000 tokens, but can only afford 3120.', 402)), ['Done.', 36_000, 3_120]);
  assert.deepEqual(await less(unknown, 400, openai('invalid_value', 'max_tokens is too large: 50000. This model supports at most 16384 completion tokens, whereas you provided 50000.'), full), ['Done.', 50_000, 16_384]);
  assert.deepEqual(await less(unknown, 400, openai(null, 'This model’s maximum context length is 32768 tokens. However, you requested 60000 tokens (10000 in the messages, 50000 in the completion).'), full), ['Done.', 50_000, 22_768]);
  // Some count all that was asked for, written or not, against one minute's allowance.
  assert.deepEqual(await less(unknown, 413, openai('rate_limit_exceeded', 'Request too large on tokens per min (TPM): Limit 30000, Requested 52000.', 'tokens'), full), ['Done.', 50_000, 28_000]);
  // Too little left to be worth having: said, not asked for.
  const poor = await ask(ROUTER, refusal(402, router('This request requires more credits, or fewer max_tokens. You requested up to 36000 tokens, but can only afford 90.', 402)));
  assert.deepEqual([poor.failure.kind, poor.sent.length], ['credit', 1]);
});

test('a keep-alive is a sign of life, though not for ever', async () => {
  const ping = 'event: ping\ndata: {"type":"ping"}\n\n';
  const pings = (n) => Array.from({ length: n }, () => [150, ping]).flat();
  // Claude's first words are waited for longer when it thinks (2.5 times): 750 ms here.
  const alive = await ask(CLAUDE, answer({ before: pings(7), text: 'After a good think.' }), { idleMs: 300 });
  assert.deepEqual([alive.text, alive.failure], ['After a good think.', undefined]);
  const silent = await ask(CLAUDE, answer({ before: [3000], text: 'Too late.' }), { idleMs: 300 });
  assert.deepEqual([silent.failure.detail, silent.error, silent.sent.length], ['quiet', 'Anthropic stopped sending anything, so Ironleaf ended the reply. Try again.', 1]);
  const forever = await ask(CLAUDE, answer({ before: pings(40), text: 'Far too late.' }), { idleMs: 300 });
  assert.equal(forever.failure.detail, 'quiet');
});

test('Ironleaf AI is asked once more when that can help, and only then', async () => {
  const no = (code, more = {}) => ({ ok: false, code, words: 'The plan’s own words.', partial: '', ...more });
  const yes = { ok: true, out: { text: 'Here.', done: true, stopReason: 'stop' } };
  const run = async (...answers) => {
    const plan = hosted(...answers);
    const service = await M.service([]);
    service.retryWaits = [1, 2];
    service.useIronleafAi(plan);
    const r = await service.stream({ provider: 'ironleaf', model: 'ironleaf-lite' }, 'Be brief.', [{ role: 'user', text: 'Hello' }], { signal: AbortSignal.timeout(5000) });
    service.stop();
    return [plan.asked.length, r.text, r.failure?.kind, r.failure?.detail, r.failure?.words, r.failure?.link?.place, r.failure?.retryAfter];
  };
  assert.deepEqual((await run(no('ai_provider_error'), yes)).slice(0, 3), [2, 'Here.', undefined]);
  assert.deepEqual(await run(no('ai_provider_error', { next: 'retry' })), [2, '', 'other', 'fault', 'The plan’s own words.', undefined, undefined]);
  assert.deepEqual((await run(no('offline'), yes)).slice(0, 2), [2, 'Here.']);
  assert.deepEqual((await run({ ok: true, out: { text: '', done: false } }, yes)).slice(0, 2), [2, 'Here.'], 'a stream that ended with nothing');
  assert.deepEqual(await run(no('ai_allowance_used', { next: 'topup' })), [1, '', 'limit', undefined, 'The plan’s own words.', 'settings:account', undefined]);
  assert.deepEqual(await run(no('ai_rate_limited', { next: 'retry', retryAfter: 600 })), [1, '', 'busy', undefined, 'The plan’s own words.', undefined, 600]);
  assert.deepEqual((await run(no('ai_paused', { next: 'settings' }))).slice(0, 6), [1, '', 'busy', undefined, 'The plan’s own words.', 'settings:models']);
  assert.deepEqual((await run(no('ai_too_large', { next: 'plans' }))).slice(0, 3), [1, '', 'too-long']);
  assert.deepEqual((await run(no('ai_provider_error', { partial: 'Half of' }), yes)).slice(0, 3), [1, 'Half of', 'other'], 'never started again once it has been read');
});
