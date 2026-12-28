// Run accounting / firm benchmark jobs against a running Ironleaf app over its DevTools port.
// Usage: node tools/local-ai-check.mjs <app port> <jobs.json> [--out results.json]
// Connects to the renderer via Chrome DevTools Protocol, calls window.nv.ai.chat for each job,
// marks each answer against its `must` and `not` patterns, and prints a concise scorecard.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
let outPath = '';
const positional = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out' && args[i + 1]) {
    outPath = args[++i];
  } else {
    positional.push(args[i]);
  }
}

const [portArg, jobsArg] = positional;
if (!portArg || !jobsArg) {
  console.error('Usage: node tools/local-ai-check.mjs <app port> <jobs.json> [--out results.json]');
  process.exit(2);
}

const port = Number(portArg);
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  console.error(`Invalid DevTools port: ${portArg}`);
  process.exit(2);
}

const jobsFile = path.resolve(jobsArg);
const jobs = JSON.parse(readFileSync(jobsFile, 'utf8'));
if (!Array.isArray(jobs) || !jobs.length) {
  console.error(`No jobs found in ${jobsFile}`);
  process.exit(2);
}

/**
 * Compiles a pattern from jobs.json (which may start with Python inline flags like (?i), (?m), (?s))
 * into a JavaScript RegExp matching case-insensitively like run.py's re.search(..., re.I).
 */
function compilePattern(raw) {
  let pattern = String(raw);
  let flags = 'i';
  const inline = /^\(\?([imsx]+)\)/.exec(pattern);
  if (inline) {
    pattern = pattern.slice(inline[0].length);
    for (const ch of inline[1]) {
      if ((ch === 'm' || ch === 's') && !flags.includes(ch)) flags += ch;
    }
  }
  return new RegExp(pattern, flags);
}

/** Normalises Markdown bold and non-breaking spaces before matching, matching tests/fixtures/small-firm/run.py. */
function normaliseAnswer(text) {
  return String(text ?? '')
    .replace(/\*\*/g, '')
    .replace(/\u202f/g, ' ')
    .replace(/\u00a0/g, ' ');
}

async function connectCdp(devtoolsPort) {
  const res = await fetch(`http://127.0.0.1:${devtoolsPort}/json/list`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`DevTools list returned HTTP ${res.status}`);
  const targets = await res.json();
  const page =
    targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl && !String(t.url ?? '').startsWith('devtools://')) ??
    targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
  if (!page) throw new Error(`No inspectable renderer page found on port ${devtoolsPort}`);

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = (err) => reject(new Error(`WebSocket error: ${err?.message ?? 'failed to connect'}`));
  });

  let nextId = 1;
  const pending = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(String(event.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  };
  ws.onclose = () => {
    for (const { reject } of pending.values()) reject(new Error('DevTools WebSocket closed'));
    pending.clear();
  };

  const send = (method, params = {}, timeoutMs = 240_000) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timed out after ${Math.round(timeoutMs / 1000)}s waiting for ${method}`));
      }, timeoutMs);
      pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      ws.send(JSON.stringify({ id, method, params }));
    });

  const evaluate = async (expression, timeoutMs = 240_000) => {
    const out = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, timeoutMs);
    if (out?.exceptionDetails) {
      throw new Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text || 'Renderer exception');
    }
    return out?.result?.value;
  };

  await send('Runtime.enable', {}, 15_000);
  return { ws, evaluate };
}

const { ws, evaluate } = await connectCdp(port);
const results = [];
let passed = 0;

try {
  const ready = await evaluate(`typeof window?.nv?.ai?.chat === 'function'`, 10_000);
  if (!ready) {
    throw new Error('window.nv.ai.chat is not available on this page.');
  }

  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    const num = i + 1;
    const requestId = `local-ai-check-${num}-${Date.now()}`;
    const started = Date.now();
    let res;
    let errText = '';
    try {
      res = await evaluate(
        `window.nv.ai.chat(${JSON.stringify(requestId)}, [{ role: 'user', content: ${JSON.stringify(job.q)} }], { scope: 'all' })`,
        240_000,
      );
    } catch (err) {
      errText = err instanceof Error ? err.message : String(err);
      res = { text: '', error: errText, sources: [], steps: [] };
    }
    const seconds = Math.round((Date.now() - started) / 100) / 10;
    const answer = typeof res?.text === 'string' ? res.text : '';
    const error = errText || (typeof res?.error === 'string' ? res.error : '');
    const norm = normaliseAnswer(answer);
    const must = Array.isArray(job.must) ? job.must : [];
    const not = Array.isArray(job.not) ? job.not : [];
    const miss = must.filter((p) => !compilePattern(p).test(norm));
    const bad = not.filter((p) => compilePattern(p).test(norm));
    const good = !error && miss.length === 0 && bad.length === 0;
    if (good) passed++;

    const sources = Array.isArray(res?.sources) ? res.sources.map((s) => s.title || s.path) : [];
    const steps = Array.isArray(res?.steps) ? res.steps.length : 0;
    results.push({ n: num, q: job.q, a: answer, error: error || undefined, good, miss, bad, sources, steps, s: seconds });

    const detail = good
      ? `ok (${sources.length} sources)`
      : `CHECK${error ? ` error=${JSON.stringify(error)}` : ''}${miss.length ? ` miss=${JSON.stringify(miss)}` : ''}${bad.length ? ` bad=${JSON.stringify(bad)}` : ''}`;
    console.log(`${String(num).padStart(2)}  ${detail}  ${seconds}s`);
  }
} finally {
  try {
    ws.close();
  } catch {}
}

if (outPath) {
  writeFileSync(path.resolve(outPath), JSON.stringify({ passed, total: jobs.length, results }, null, 2));
}

console.log(`\n${passed} / ${jobs.length}`);
process.exit(passed === jobs.length ? 0 : 1);
