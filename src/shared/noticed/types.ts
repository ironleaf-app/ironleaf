// What is noticed in the notes without being asked: one kind of line for every finder, so Today, a project, a person and a
// meeting each show theirs the same way, a few at a time, each with the one thing to do about it. A finder is a small pure
// file in finders/, given everything the notes know. Nothing a finder says is written anywhere until somebody presses.

import type { CalendarEvent } from '../calendar';
import type { Priority } from '../tasks';
import type { CarryChange } from '../carry';
import type { Span } from '../day-hours';
import type { HeadItem } from '../head/sort';
import type { Letter } from '../letters';
import type { Finished } from '../pace';
import type { Forecast } from '../weather';
import type { PersonCard } from '../people';
import type { PlanStory, PutOff } from './plan-story';

export type NoteIs = 'project' | 'person' | 'meeting' | 'letter' | 'day' | 'note';
export interface SeenNote {
  path: string;
  title: string;
  text: string;
  props: Record<string, unknown>;
  is: NoteIs;
  /** The day it is about, or was written. */
  day: string;
  /** The day it was last changed. */
  changed: string;
  /** Who it is with: who came to a meeting, who a letter went to or came from. */
  people: string[];
  /** A letter you wrote. */
  sent?: true;
  /** The project it belongs to (its file); a project's own file is its own. */
  project: string | null;
}
export interface SeenJob {
  key: string;
  path: string;
  line: number;
  /** The words after its box, as written. */
  text: string;
  /** The whole line as it stands: what a change to it is made from. */
  raw: string;
  /** Its words, clean. */
  words: string;
  done: boolean;
  due: string | null;
  time: string | null;
  planned: string | null;
  start: string | null;
  /** Minutes said, and minutes spent. */
  length: number | null;
  spent: number | null;
  repeats: boolean;
  reminder: boolean;
  someday: boolean;
  /** Whoever has it when that is somebody else; '' when it is yours or nobody is named. */
  who: string;
  /** Whether anybody at all is named against it, you included. */
  named: boolean;
  /** Whoever it waits for. */
  waitsFor: string;
  ids: readonly string[];
  waits: readonly string[];
  project: string | null;
  priority?: Priority;
  /** The line of the task it is a part of, and its own parts. */
  parentLine?: number;
  parts?: { done: number; total: number };
  /** When its note last changed (ms). */
  mtime: number;
}
/** A meeting on its day, from its note, the calendar, or a regular one's next turn. */
export interface SeenMeet {
  /** The same while it is the same meeting. */
  key: string;
  name: string;
  day: string;
  /** Minutes past midnight; null when nobody said. */
  at: Span | null;
  /** Its end is known, not supposed. */
  ends: boolean;
  where: string;
  /** It is on a call. */
  join: boolean;
  people: readonly string[];
  /** Its note, once one is written. */
  path?: string;
  /** What stands on the calendar for it. */
  event?: CalendarEvent;
  project: string | null;
}
/** How much time somebody has, as they said it on Ahead; what they haven't said is worked out. */
export interface Hours {
  day?: number;
  works?: number[];
  away?: { from: string; to: string }[];
}
export interface SeenProject {
  path: string;
  name: string;
  status: string;
  /** Finished or set aside. */
  over: boolean;
  resting: boolean;
  started: string | null;
  due: string | null;
  owner: string;
  text: string;
  props: Record<string, unknown>;
}
export interface All {
  today: string;
  /** Minutes since midnight. */
  minute: number;
  me: string | null;
  notes: readonly SeenNote[];
  jobs: readonly SeenJob[];
  projects: readonly SeenProject[];
  /** Everybody the notes know by name. */
  known: readonly string[];
  /** The forecast, once somebody has turned it on and chosen their town. */
  weather?: Forecast | null;
  /** Meetings from twelve weeks ago to four weeks on, the soonest first. */
  meets: readonly SeenMeet[];
  hours?: Hours;
  /** Work ticked in the last year, the oldest first. */
  finished: readonly Finished[];
  /** Tasks on the day they were written down, for as long as that has been noted. */
  added: readonly Finished[];
  /** The tasks of projects that are over or set aside, which `jobs` leaves out. */
  pastJobs(): readonly SeenJob[];
  /** How a project's plan went from day to day, as far back as that is kept. */
  plan(path: string): PlanStory | null;
  /** Each time a task's day was put off, as far back as that is known. */
  putOff(job: SeenJob): readonly PutOff[];
  /** Everybody's card, without what family and health notes say of people from work. Some minutes old: what a finder says from
   *  one, it checks in the notes. */
  cards: readonly PersonCard[];
  /** Who has a sealed copy of some of the notes, the day it was sealed, and how many of theirs changed since. */
  wills?: readonly { id: string; name: string; day: string; changed: number }[];
  note(path: string): SeenNote | undefined;
  project(path: string | null): SeenProject | undefined;
  /** Whether somebody said to leave this out, by a key of the finder's own. */
  left?(key: string): boolean;
  /** What a finder read out of one note, read again only when that note changes. `whose`: a reading several share. */
  kept<T>(note: SeenNote, read: (n: SeenNote) => T, whose?: string): T;
}

/** A line it stands on: pressed, it opens there. */
export interface From {
  path: string;
  line?: number;
  title: string;
  words?: string;
  day?: string;
}
export type Act =
  | { is: 'open'; label: string; path: string; line?: number }
  /** Changes lines where they stand, all or none said, with one Undo. `did` is what the corner then says. */
  | { is: 'put'; label: string; changes: CarryChange[]; did: string }
  /** A message to somebody, to read and change and send yourself. */
  | { is: 'letter'; label: string; of: Letter; /** Once it is copied or opened in the mail, this isn't brought up again. */ once?: true }
  /** A task of yours, under a project's next steps or in the inbox. */
  | { is: 'task'; label: string; words: string; project?: string | null; due?: string }
  | { is: 'command'; label: string; command: string }
  /** Marks a note as right today, good for a year. */
  | { is: 'checked'; label: string; path: string }
  /** The other answer to a question it asks: "It is right". It is put away, as "Not this" does. */
  | { is: 'not'; label: string }
  /** What somebody likes, put on their own page. */
  | { is: 'like'; label: string; who: string; words: string }
  /** Lines put away where each goes, as "Empty your head" does, with one Undo. */
  | { is: 'catch'; label: string; items: HeadItem[] }
  /** A slip of the finder's own (parts/noticed/slips.tsx), given `with`. */
  | { is: 'slip'; label: string; slip: string; with: unknown };
export type On = 'today' | 'project' | 'person' | 'meeting' | 'note';
export interface Noticed {
  /** The same while it is the same thing: "Not this" puts away the key. */
  key: string;
  /** Keys put away with it: what it asks about several things at once. */
  also?: readonly string[];
  words: string;
  say?: string;
  /** The same on its project's own page, whose name stands over it already. */
  here?: { words: string; say?: string };
  late?: true;
  /** 0 to 1: what it costs to miss it. Above 0.8 only for what is lost if it isn't seen today. */
  rank: number;
  on: readonly On[];
  /** The projects, people's notes, meetings or notes it is about (their paths): it stands on their pages. */
  about: readonly string[];
  from: readonly From[];
  acts: readonly Act[];
}
export interface Finder {
  id: string;
  /** What it looks for, as Settings lists it: "Steps nobody owns". */
  name: string;
  /** What reads every note the first time, a piece at a time: nothing pressed meanwhile waits for all of it. */
  first?(all: All): Iterable<void>;
  find(all: All): Noticed[];
}
export interface NoticedBy extends Noticed {
  by: string;
}
