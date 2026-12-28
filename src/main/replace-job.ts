// Find and replace's matching, as one job (3.1 review, 9 Dec 2026): run in its own thread (src/main/replace-worker.ts,
// through src/main/replace-runner.ts) so a pattern that takes minutes on one line can be stopped, never holding up the
// app. Pure: notes in, matches or changed notes out.

import { findInNote, previewReplace, replaceInNote, type ReplacePreview, type ReplaceQuery } from '../shared/vault-replace';

export type ReplaceJob =
  | { kind: 'preview'; q: ReplaceQuery; notes: { path: string; title: string; text: string; skip: boolean }[] }
  | { kind: 'apply'; q: ReplaceQuery; files: { path: string; text: string; ids: number[] }[] };

export type ReplaceAnswer = { kind: 'preview'; preview: ReplacePreview } | { kind: 'apply'; files: { path: string; after: string; changes: number }[] };

export function runReplaceJob(job: ReplaceJob): ReplaceAnswer {
  if (job.kind === 'preview') {
    const skip = new Set(job.notes.filter((n) => n.skip).map((n) => n.path));
    return { kind: 'preview', preview: previewReplace(job.notes, job.q, (p) => skip.has(p)) };
  }
  return {
    kind: 'apply',
    files: job.files.map((f) => {
      const picked = new Set(f.ids);
      return { path: f.path, after: replaceInNote(f.text, job.q, f.ids), changes: findInNote(f.text, job.q).filter((m) => picked.has(m.id)).length };
    }),
  };
}
