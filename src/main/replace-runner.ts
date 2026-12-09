// Find and replace's matching off the main thread (3.1 review, 9 Dec 2026): each preview or apply runs in a worker
// thread (src/main/replace-worker.ts) that is stopped after about two seconds, so no pattern, however slow on however
// long a line, can freeze the app. Without the worker file (a dev run before `npm run build`) it runs here, still
// guarded by the pattern check and the preview's time budget (src/shared/vault-replace.ts).

import { existsSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { runReplaceJob, type ReplaceAnswer, type ReplaceJob } from './replace-job';

export const REPLACE_TIMEOUT_MS = 2000;
export const PATTERN_TOO_SLOW = 'That pattern is too slow. Write it more simply.';

export function runReplace(job: ReplaceJob, workerFile: string | null, timeoutMs = REPLACE_TIMEOUT_MS): Promise<ReplaceAnswer> {
  if (!workerFile || !existsSync(workerFile)) return Promise.resolve().then(() => runReplaceJob(job));
  return new Promise((resolve, reject) => {
    const w = new Worker(workerFile);
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void w.terminate();
      fn();
    };
    const timer = setTimeout(() => finish(() => reject(new Error(PATTERN_TOO_SLOW))), timeoutMs);
    w.once('message', (m: { ok: boolean; answer?: ReplaceAnswer; error?: string }) => finish(() => (m.ok && m.answer ? resolve(m.answer) : reject(new Error(m.error || 'Find and replace stopped.')))));
    w.once('error', (err) => finish(() => reject(err)));
    w.once('exit', () => finish(() => reject(new Error('Find and replace stopped.'))));
    w.postMessage(job);
  });
}
