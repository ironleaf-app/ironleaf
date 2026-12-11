// SPDX-License-Identifier: AGPL-3.0-or-later
// A stand-in for Ironleaf Cloud's AI routes (the AI plans spec §6), for the checks and for looking at the screens. It
// never calls any AI and holds no key: answers are made up here, in memory. Not a test itself.
//
//   startAiStandin(o)  -> { origin, apiBase, state, close() }   its own server on the loopback address, any bearer
//   aiRoutes(state)    -> { handle(req, res, route), upgrade(req, socket, route) }   mounted by tools/cloud-fake.mjs --ai
//
// What it answers:
// The shapes are the cloud's own (its docs/CONTRACT.md v2), so what passes here passes against the real thing:
//   GET  /ai/usage                        state.usage (the cloud's field names: limits in seconds and characters)
//   POST /ai/chat                         server-sent events: start {requestId, lane, maxTokens}, delta (the answer in
//                                         pieces), tool_call {name, args} when tools are offered and the question
//                                         says "[[tool]]", usage {..., credits, lane}, done {remaining, lane}
//   POST /ai/transcribe                   multipart (field "audio", purpose, language?, seconds?, mimeType?)
//   PUT  /ai/transcribe/:id/chunks/:n     application/octet-stream only (415 otherwise) → {id, chunk, bytes}
//   POST /ai/transcribe/:id/finish        {purpose, language?, seconds?, mimeType?}; 400 upload_incomplete
//   POST /ai/speak                        a short audio/wav (24 kHz 16-bit mono), X-Ironleaf-Credits, X-Ironleaf-Remaining
//   POST /ai/topup                        { id, url } of a made-up Checkout page
//   GET  /ai/live (WebSocket)             ready, then echoes each audio frame back, a usage message a second,
//                                         ending {reason, in} / ended {reason, seconds, credits, remaining}; a refusal
//                                         is an error message then a close with 4000 + its status, the code as reason
// Every error code of the spec: set state.fail[<route>] = { status, code, lane?, retryAfter? } (route: usage, chat,
// transcribe, speak, topup, live), or state.failMidStream = code for an `error` event after the first words.
import { createHash, randomUUID } from 'node:crypto';
import http from 'node:http';

export const STANDIN_USAGE = () => ({
  plan: 'standard',
  period: { start: '2026-12-03T00:00:00.000Z', end: '2027-01-03T00:00:00.000Z' },
  allowance: 4000,
  used: 2140,
  topup: 0,
  remaining: 1860,
  overdraft: 0,
  state: 'ok',
  lane: 'normal',
  tier: 'standard',
  afterHours: { perDay: 20, left: 20, contextTokens: 16000 },
  limits: { requestsPerMinute: 30, requestsPerHour: 600, streams: 2, inputTokens: 64000, outputTokens: 8000, deepOutputTokens: 16000, liveSessions: 1, liveMaxSeconds: 1800, transcribeMaxSeconds: 10800, speakMaxChars: 10000, dayShare: 0.4, hourShare: 0.15 },
  equivalents: { question: 2, deep: 25, meetingHour: 70, dictationMinute: 1, voiceMinute: 15, readMinute: 18 },
  recent: [
    { at: '2026-12-10T09:12:00.000Z', feature: 'question', credits: 2.1 },
    { at: '2026-12-10T08:40:00.000Z', feature: 'meeting', credits: 64 },
    { at: '2026-12-09T16:05:00.000Z', feature: 'deep', credits: 23.5 },
    { at: '2026-12-09T11:30:00.000Z', feature: 'voice', credits: 41 },
    { at: '2026-12-08T14:02:00.000Z', feature: 'speak', credits: 9 },
    { at: '2026-12-08T10:15:00.000Z', feature: 'dictation', credits: 3 },
    { at: '2026-12-07T09:00:00.000Z', feature: 'question', credits: 1.8 },
  ],
});

export const ERROR_STATUS = { ai_not_in_plan: 402, ai_allowance_used: 402, ai_rate_limited: 429, ai_too_large: 413, ai_paused: 503, ai_provider_error: 502, ai_device_unknown: 403, upload_incomplete: 400, upload_finished: 400, upload_not_found: 404 };

/** 16-bit mono PCM in a WAV container (what the cloud's read aloud answers with). */
export function wavOf(pcm, rate = 24000) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0, 'ascii');
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write('WAVE', 8, 'ascii');
  h.write('fmt ', 12, 'ascii');
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36, 'ascii');
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

export function newState(o = {}) {
  const usage = { ...STANDIN_USAGE(), ...(o.usage ?? {}) };
  if (o.usage && o.usage.used !== undefined) {
    usage.remaining = o.usage.remaining ?? Math.max(0, usage.allowance + usage.topup - usage.used);
    usage.state = o.usage.state ?? (usage.used >= usage.allowance + usage.topup ? 'after-hours' : usage.used >= usage.allowance * 0.9 ? 'warn90' : usage.used >= usage.allowance * 0.75 ? 'warn75' : 'ok');
  }
  return { usage, fail: {}, failMidStream: '', calls: [], uploads: new Map(), live: [], liveEndAfterMs: o.liveEndAfterMs ?? 0, requireDevice: o.requireDevice ?? true };
}

const readBody = (req) =>
  new Promise((resolve) => {
    const parts = [];
    req.on('data', (d) => parts.push(d));
    req.on('end', () => resolve(Buffer.concat(parts)));
  });

export function aiRoutes(state) {
  const json = (res, status, v) => res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(v));
  const failWith = (res, f) => {
    const status = f.status ?? ERROR_STATUS[f.code] ?? 400;
    const headers = { 'content-type': 'application/json' };
    if (f.retryAfter) headers['retry-after'] = String(f.retryAfter);
    res.writeHead(status, headers).end(JSON.stringify({ error: f.code, message: `stand-in ${f.code}`, ...(f.lane ? { lane: f.lane } : {}), ...(f.retryAfter ? { retryAfter: f.retryAfter } : {}) }));
  };
  const spend = (credits) => {
    const u = state.usage;
    u.used = Math.round((u.used + credits) * 10) / 10;
    u.remaining = Math.max(0, u.allowance + u.topup - u.used);
    const pct = u.used / u.allowance;
    u.state = u.used >= u.allowance + u.topup ? 'after-hours' : pct >= 0.9 ? 'warn90' : pct >= 0.75 ? 'warn75' : 'ok';
  };

  async function handle(req, res, route) {
    const body = await readBody(req);
    state.calls.push({ method: req.method, route, device: req.headers['x-ironleaf-device'] ?? '', auth: !!req.headers.authorization, bytes: body.length, type: req.headers['content-type'] ?? '' });
    if (state.requireDevice && !req.headers['x-ironleaf-device'] && route !== '/ai/usage' && route !== '/ai/topup') return json(res, 403, { error: 'ai_device_unknown', message: 'register this device first' });
    const name = route === '/ai/usage' ? 'usage' : route === '/ai/chat' ? 'chat' : route.startsWith('/ai/transcribe') ? 'transcribe' : route === '/ai/speak' ? 'speak' : route === '/ai/topup' ? 'topup' : '';
    if (name && state.fail[name]) return failWith(res, state.fail[name]);
    if (route === '/ai/usage' && req.method === 'GET') return json(res, 200, state.usage);
    if (route === '/ai/chat' && req.method === 'POST') {
      let b = {};
      try {
        b = JSON.parse(body.toString('utf8') || '{}');
      } catch {}
      state.lastChat = b;
      if (b.role !== 'ironleaf-lite' && b.role !== 'ironleaf-deep') return json(res, 400, { error: 'invalid_request', message: 'role' });
      const last = [...(b.messages ?? [])].reverse().find((m) => m.role === 'user')?.content ?? '';
      const answer = `Stand-in answer (${b.role === 'ironleaf-deep' ? 'deep' : 'lite'}): you asked “${String(last).slice(0, 80)}”.`;
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      const lane = state.usage.state === 'after-hours' ? 'after-hours' : 'normal';
      res.write(`event: start\ndata: ${JSON.stringify({ requestId: randomUUID(), lane, maxTokens: b.maxTokens ?? 8000 })}\n\n`);
      const pieces = answer.match(/.{1,12}/gs) ?? [];
      for (const [i, p] of pieces.entries()) {
        res.write(`event: delta\ndata: ${JSON.stringify({ text: p })}\n\n`);
        if (i === 1 && state.failMidStream) {
          res.write(`event: error\ndata: ${JSON.stringify({ code: state.failMidStream, message: 'stand-in', ...(state.failMidStream === 'ai_allowance_used' ? { lane: 'after-hours' } : {}) })}\n\n`);
          return res.end();
        }
        await new Promise((r) => setTimeout(r, 5));
      }
      if (b.tools?.length && String(last).includes('[[tool]]')) res.write(`event: tool_call\ndata: ${JSON.stringify({ name: b.tools[0].name, args: { q: 'stand-in' }, signature: 'stand-in-mark' })}\n\n`);
      const credits = b.role === 'ironleaf-deep' ? 25 : 2;
      spend(credits);
      res.write(`event: usage\ndata: ${JSON.stringify({ inputTokens: 1200, outputTokens: 80, credits, lane })}\n\n`);
      res.write(`event: done\ndata: ${JSON.stringify({ remaining: state.usage.remaining, lane })}\n\n`);
      return res.end();
    }
    if (route === '/ai/transcribe' && req.method === 'POST') {
      const text = body.toString('latin1');
      const purpose = /name="purpose"\r\n\r\n([a-z]+)/.exec(text)?.[1] ?? '';
      const wordsMatch = /name="words"\r\n\r\n([^\r\n]+)/.exec(text);
      try {
        state.lastTranscribeWords = wordsMatch ? JSON.parse(wordsMatch[1]) : undefined;
      } catch {
        state.lastTranscribeWords = undefined;
      }
      const hasAudio = /name="audio"; filename="audio\.[a-z0-9]+"/.test(text);
      if (!hasAudio || !purpose) return json(res, 400, { error: 'invalid_request', message: 'audio and purpose' });
      spend(1);
      return json(res, 200, { text: `Stand-in transcript for ${purpose}.`, segments: [{ start: 0, end: 1.5, speaker: 'Speaker 1', text: 'Stand-in transcript' }, { start: 1.5, end: 3, text: `for ${purpose}.` }], credits: 1, remaining: state.usage.remaining });
    }
    const chunk = /^\/ai\/transcribe\/([\w-]+)\/chunks\/(\d+)$/.exec(route);
    if (chunk && req.method === 'PUT') {
      if (!/^application\/octet-stream\b/.test(req.headers['content-type'] ?? '')) return json(res, 415, { error: 'bad_request', message: 'pieces are application/octet-stream' });
      const up = state.uploads.get(chunk[1]) ?? [];
      up[Number(chunk[2])] = body.length;
      state.uploads.set(chunk[1], up);
      return json(res, 200, { id: chunk[1], chunk: Number(chunk[2]), bytes: up.reduce((a, n) => a + (n ?? 0), 0) });
    }
    const finish = /^\/ai\/transcribe\/([\w-]+)\/finish$/.exec(route);
    if (finish && req.method === 'POST') {
      const up = state.uploads.get(finish[1]);
      const b = JSON.parse(body.toString('utf8') || '{}');
      state.lastFinishBody = b;
      if (!up) return json(res, 404, { error: 'upload_not_found', message: 'no such upload' });
      if ([...up].some((n) => !n)) return json(res, 400, { error: 'upload_incomplete', message: 'missing pieces' });
      if (b.purpose !== 'dictation' && b.purpose !== 'meeting') return json(res, 400, { error: 'invalid_request', message: 'purpose' });
      state.finished = b;
      spend(5);
      return json(res, 200, { text: `Stand-in transcript of ${up.reduce((a, n) => a + n, 0)} bytes in ${up.length} pieces for ${b.purpose}.`, segments: [], credits: 5, remaining: state.usage.remaining });
    }
    if (route === '/ai/speak' && req.method === 'POST') {
      const b = JSON.parse(body.toString('utf8') || '{}');
      if (typeof b.text !== 'string' || !b.text) return json(res, 400, { error: 'invalid_request', message: 'text' });
      const credits = Math.max(1, Math.round(b.text.length / 50));
      spend(credits);
      res.writeHead(200, { 'content-type': 'audio/wav', 'x-ironleaf-credits': String(credits), 'x-ironleaf-remaining': String(state.usage.remaining) });
      return res.end(wavOf(Buffer.alloc(4800)));
    }
    if (route === '/ai/topup' && req.method === 'POST') return json(res, 200, { id: 'cs_test_standin', url: `${state.origin ?? ''}/standin-checkout?product=topup` });
    return json(res, 404, { error: 'not_found', message: route });
  }

  /** The live session: a WebSocket by hand (RFC 6455, enough for the checks: unfragmented frames, client masks). */
  function upgrade(req, socket, route) {
    if (route !== '/ai/live' || !/websocket/i.test(req.headers.upgrade ?? '')) return socket.destroy();
    const key = req.headers['sec-websocket-key'];
    const accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write(['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${accept}`, '', ''].join('\r\n'));
    const session = { id: randomUUID(), device: req.headers['x-ironleaf-device'] ?? '', auth: !!req.headers.authorization, framesIn: 0, bytesIn: 0, texts: [], closed: false };
    state.live.push(session);
    const frame = (op, payload) => {
      const len = payload.length;
      const head = len < 126 ? Buffer.from([0x80 | op, len]) : len < 65536 ? Buffer.from([0x80 | op, 126, len >> 8, len & 255]) : null;
      if (!head || session.closed) return;
      socket.write(Buffer.concat([head, payload]));
    };
    const text = (v) => frame(1, Buffer.from(JSON.stringify(v)));
    let tick = null;
    const close = (code, reason) => {
      if (session.closed) return;
      const r = Buffer.from(reason ?? '');
      frame(8, Buffer.concat([Buffer.from([code >> 8, code & 255]), r]));
      session.closed = true;
      clearInterval(tick);
      setTimeout(() => socket.end(), 20);
    };
    if (state.fail.live) {
      const f = state.fail.live;
      const status = f.status ?? ERROR_STATUS[f.code] ?? 400;
      setTimeout(() => (text({ type: 'error', code: f.code, message: `stand-in ${f.code}`, status, ...(f.lane ? { lane: f.lane } : {}) }), close(4000 + status, f.code)), 10);
      socket.on('error', () => {});
      return;
    }
    text({ type: 'ready', maxSeconds: 1800, silenceSeconds: 120 });
    let seconds = 0;
    tick = setInterval(() => {
      seconds++;
      spend(0.25);
      text({ type: 'usage', credits: Math.round(seconds * 0.25 * 100) / 100, seconds });
    }, 1000);
    if (state.liveEndAfterMs) {
      setTimeout(() => text({ type: 'ending', reason: 'silence', in: 1 }), Math.max(0, state.liveEndAfterMs - 1000));
      setTimeout(() => (text({ type: 'ended', reason: 'silence', seconds, credits: 1, remaining: state.usage.remaining }), close(1000, 'silence')), state.liveEndAfterMs);
    }
    let buf = Buffer.alloc(0);
    socket.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 2) {
        const op = buf[0] & 15;
        let len = buf[1] & 127;
        let at = 2;
        if (len === 126) {
          if (buf.length < 4) return;
          len = buf.readUInt16BE(2);
          at = 4;
        } else if (len === 127) {
          if (buf.length < 10) return;
          len = Number(buf.readBigUInt64BE(2));
          at = 10;
        }
        const masked = (buf[1] & 128) !== 0;
        const need = at + (masked ? 4 : 0) + len;
        if (buf.length < need) return;
        const mask = masked ? buf.subarray(at, at + 4) : null;
        const payload = Buffer.from(buf.subarray(at + (masked ? 4 : 0), need));
        if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
        buf = buf.subarray(need);
        if (op === 2) {
          session.framesIn++;
          session.bytesIn += payload.length;
          // The echo: the voice answers with what it heard (the app plays it at its output rate).
          frame(2, payload);
        } else if (op === 1) {
          const m = JSON.parse(payload.toString('utf8'));
          session.texts.push(m);
          if (m.type === 'end') {
            text({ type: 'ended', reason: 'client', seconds, credits: 1, remaining: state.usage.remaining });
            close(1000, 'client');
          }
        } else if (op === 8) {
          close(1000, '');
        } else if (op === 9) frame(10, payload);
      }
    });
    socket.on('error', () => {});
    socket.on('close', () => {
      session.closed = true;
      clearInterval(tick);
    });
  }

  return { handle, upgrade };
}

/** Its own server (the checks): any bearer token is taken; the device header is required unless told otherwise. */
export async function startAiStandin(o = {}) {
  const state = newState(o);
  const routes = aiRoutes(state);
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://stand-in');
    if (url.pathname === '/standin-checkout') return res.writeHead(200, { 'content-type': 'text/html' }).end('<h1>Top-up (stand-in)</h1>');
    if (!url.pathname.startsWith('/api/v1/')) return res.writeHead(404).end();
    if (!/^Bearer .+/.test(req.headers.authorization ?? '')) return res.writeHead(401, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'unauthorised' }));
    void routes.handle(req, res, url.pathname.slice('/api/v1'.length));
  });
  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url, 'http://stand-in');
    if (!/^Bearer .+/.test(req.headers.authorization ?? '')) return socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n');
    routes.upgrade(req, socket, url.pathname.slice('/api/v1'.length));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  state.origin = origin;
  return { origin, apiBase: origin + '/api/v1', state, close: () => new Promise((r) => (server.closeAllConnections?.(), server.close(() => r()))) };
}
