// What two lines are both about, told by words that say something: not the doing ("order", "ring"), not who, and not a word
// that turns up in step after step. One thing in common is chance; most finders ask for two. Pure.

import { stem } from '../answers';
import { taskWords } from '../day-story';
import { looksLikeAction } from '../meetings';
import { nameInLine } from '../notes-list';
import { bareWords } from '../plain-text';
import { remember } from '../remember';
import { rootsOf } from '../usual';
import { stepKey } from './plan-story';
import type { All, SeenJob, SeenNote } from './types';

const DOES = 'accept add agree approve arrange ask assign attach bring book build buy call cancel carry change chase check choose clean clear collect come compare complete confirm contact copy count cover cut decide deliver design dig do draft drop email explain fill find finish fit fix follow gather get give go hand hang help hire hold install invite invoice keep lay leave let list load look make mark measure meet mend mount move need notify open order organise organize pack paint pay phone photograph pick plan post prepare present price print pull put quote read receive record remind remove rent repair replace reply report respond return review ring run save schedule sell send serve set settle share show sign sort start stop store strip submit swap take talk tell test tidy trial try turn update upload use visit wait walk want wash weigh work write'.split(' ');
const DOING: ReadonlySet<string> = new Set([...DOES, ...'job thing step task list people person everyone somebody way back front side final total number item answer question date time hour minute morning afternoon first second third half other same new old good right left ready late early big small whole main part piece bit lot who whose what when where which why how whether many much long soon sure know need still again'.split(' ')].map(stem));

/** What a line is about, without the doing: "Order the glass for the porch" is glass and porch. */
export const thingsIn: (words: string) => readonly string[] = remember((words) => rootsOf(bareWords(words)).filter((r) => !DOING.has(r)));
const DOES_SET = new Set(DOES);
/** Whether a line says to do something, so it can follow "Could you". */
export const isDoing = (words: string): boolean => DOES_SET.has((/^\p{L}+/u.exec(words.trim())?.[0] ?? '').toLowerCase()) || looksLikeAction(words);

export interface Rare {
  /** All a line is about, but for names. */
  all(words: string): string[];
  /** What a line is about that few steps are, and that is nobody's name. `less`: steps that don't count, being the thing itself. */
  in(words: string, less?: readonly SeenJob[]): string[];
  /** What two lines are both about, by that. */
  both(a: string, b: string): string[];
}
const kept = new WeakMap<object, Rare>();
export function rareIn(all: All): Rare {
  const had = kept.get(all.jobs);
  if (had) return had;
  const seen = new Map<string, number>();
  const every = [...all.jobs, ...all.pastJobs()];
  for (const j of every) for (const r of thingsIn(j.words)) seen.set(r, (seen.get(r) ?? 0) + 1);
  const most = Math.max(4, Math.min(12, Math.round(every.length / 100)));
  const names = new Set([...all.known, all.me ?? '', ...all.projects.map((p) => p.owner)].flatMap((n) => n.split(/[^\p{L}'’]+/u)).filter((w) => w.length > 1).map(stem));
  const of = (words: string, less?: readonly SeenJob[]) => thingsIn(words).filter((r) => !names.has(r) && (seen.get(r) ?? 0) - (less?.filter((j) => thingsIn(j.words).includes(r)).length ?? 0) <= most);
  const rare: Rare = { all: (words) => thingsIn(words).filter((r) => !names.has(r)), in: of, both: (a, b) => { const has = new Set(of(b)); return of(a).filter((r) => has.has(r)); } };
  kept.set(all.jobs, rare);
  return rare;
}

/** Done, not let go. */
export const isTicked = (j: SeenJob): boolean => j.done && !/^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[-\]/.test(j.raw);
const DONE_ON = /✅️?\s*(\d{4}-\d{2}-\d{2})/u;
const MADE_ON = /➕️?\s*(\d{4}-\d{2}-\d{2})/u;
/** Days read once for every finder that asks when something was written down or done. */
export interface When {
  done(job: SeenJob): string | null;
  /** The day it was written down or asked for, where the notes say. */
  asked(job: SeenJob): string | null;
}
const whens = new WeakMap<object, When>();
export function whenOf(all: All): When {
  const had = whens.get(all.jobs);
  if (had) return had;
  const key = (path: string, words: string) => `${path}\n${stepKey(bareWords(words))}`;
  const ticked = new Map(all.finished.map((f) => [key(f.path, f.words), f.iso]));
  const added = new Map(all.added.map((f) => [key(f.path, f.words), f.iso]));
  const day = (from: ReadonlyMap<string, string>, j: SeenJob) => from.get(key(j.path, taskWords(j.text))) ?? from.get(key(j.path, j.words));
  const step = (j: SeenJob) => (j.project === j.path ? all.plan(j.path)?.steps.get(stepKey(bareWords(j.words))) : undefined);
  const when: When = {
    done: (j) => (isTicked(j) ? DONE_ON.exec(j.raw)?.[1] ?? day(ticked, j) ?? step(j)?.done ?? null : null),
    asked: (j) => {
      const on = all.note(j.path);
      return MADE_ON.exec(j.raw)?.[1] ?? day(added, j) ?? step(j)?.first ?? (on && (on.is === 'meeting' || on.is === 'letter' || on.is === 'day') ? on.day : null);
    },
  };
  whens.set(all.jobs, when);
  return when;
}

/** Whether a note says something about a thing, by the lines of it: some line has what the words are about. */
export function linesAbout(note: SeenNote, words: string, all: All, least = 2): { line: number; words: string }[] {
  const want = rareIn(all).in(words);
  if (!want.length) return [];
  const text = note.text.toLowerCase();
  if (want.filter((r) => text.includes(r)).length < Math.min(least, want.length)) return [];
  return note.text.split(/\r?\n/).flatMap((l, line) => {
    if (!l.trim() || l.length > 600) return [];
    const has = new Set(thingsIn(l));
    return want.filter((r) => has.has(r)).length >= Math.min(least, want.length) ? [{ line, words: bareWords(l) }] : [];
  });
}
/** A note as it is spoken of: without the day its file name opens with, and with the day it was held where that tells it from the rest. */
export const noteName = (title: string): string => nameInLine(title);
export const lastChange = (n: SeenNote): string => (n.changed > n.day ? n.changed : n.day);
