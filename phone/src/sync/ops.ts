// SPDX-License-Identifier: AGPL-3.0-or-later
// A phone change applied to a note's latest text: a tick flips the one box (the PC's own rule, src/shared/tasks.ts), a
// capture goes under the note's Captured heading (src/shared/capture.ts), as the PC's quick capture writes it.

import { appendUnder } from '../../../src/shared/capture';
import { locateAnyTask, setTaskBox } from '../../../src/shared/tasks';
import type { Op } from './store';

export type Applied = { text: string } | { drop: string };

export function applyOp(current: string | null, op: Exclude<Op, { kind: 'create' }>): Applied {
  if (op.kind === 'write') return { text: op.text };
  if (op.kind === 'append') return { text: appendUnder(current ?? '', op.lines, op.heading) };
  if (current === null) return { drop: 'The note with that task is no longer there.' };
  const eol = current.includes('\r\n') ? '\r\n' : '\n';
  const lines = current.split(/\r?\n/);
  const at = locateAnyTask(lines, op.line, op.text);
  if (at < 0) return { drop: 'That task was changed on another device, so the tick wasn’t sent.' };
  lines[at] = setTaskBox(lines[at]!, op.done);
  return { text: lines.join(eol) };
}

/** A free name beside the one asked for: "Photo.jpg", then "Photo 2.jpg", "Photo 3.jpg"… (taken: lower-cased paths). */
export function freePath(path: string, taken: (lower: string) => boolean): string {
  if (!taken(path.toLowerCase())) return path;
  const slash = path.lastIndexOf('/');
  const dot = path.lastIndexOf('.');
  const cut = dot > slash ? dot : path.length;
  for (let n = 2; n < 10_000; n++) {
    const p = `${path.slice(0, cut)} ${n}${path.slice(cut)}`;
    if (!taken(p.toLowerCase())) return p;
  }
  return `${path.slice(0, cut)} ${Date.now()}${path.slice(cut)}`;
}
