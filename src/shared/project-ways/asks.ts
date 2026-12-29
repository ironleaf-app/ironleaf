// What a project's other views ask of the gathering (shared/noticed/asks), each about one project and maybe one thing in it.

import type { All } from '../noticed/types';
import type { Went } from '../decides';
import { isTicked, whenOf } from '../noticed/alike';
import { cutOf } from './cut';
import { filmOf } from './film';
import { handOver } from './hand-over';
import { planLike } from './like';
import { threadOf } from './thread';

/** Several things are asked about at once a line each. */
export const askOf = (...of: readonly string[]): string => of.join('\n');

export const WAYS_ASKS: Readonly<Record<string, (all: All, about: string) => unknown>> = {
  like: (all, about) => { const [job, ...but] = about.split('\n'); return planLike(all, job, but); },
  thread: (all, about) => { const [path, ...key] = about.split('\n'); return threadOf(all, path, key.join('\n')); },
  cut: (all, path) => cutOf(all, path),
  film: (all, path) => filmOf(all, path),
  'hand-over': (all, path) => handOver(all, path),
  // Whose things came when, in projects that are over: the task list leaves those out, and most of anybody's record is there.
  went: (all): Went[] => { const when = whenOf(all); return all.pastJobs().flatMap((j) => { const done = j.due && isTicked(j) ? when.done(j) : null; return done ? [{ who: j.who, due: j.due!, done }] : []; }); },
};
