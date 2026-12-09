// The thread find and replace matches in (3.1 review, 9 Dec 2026; src/main/replace-runner.ts starts it and stops it
// when a pattern is too slow). Built beside the app by tools/build-replace-worker.mjs.

import { parentPort } from 'node:worker_threads';
import { runReplaceJob, type ReplaceJob } from './replace-job';

parentPort?.on('message', (job: ReplaceJob) => {
  try {
    parentPort?.postMessage({ ok: true, answer: runReplaceJob(job) });
  } catch (err) {
    parentPort?.postMessage({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});
