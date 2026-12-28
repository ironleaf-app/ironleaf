// SPDX-License-Identifier: AGPL-3.0-or-later
// Find assistant work: the shapes the window and the main side share. An assistant that runs on its own saves what it
// did in a folder: Hermes in its own layout, any other assistant in a folder the person names. Ironleaf looks there,
// read-only, and brings in what the person ticks. Types only, no code. The engine is src/shared/assistant-work.ts, the
// main side src/main/assistant-work.ts and src/main/assistant-source.ts, the window components/AssistantWork.tsx.

import type { Level } from './sensitivity';

/** Where to look: a folder on this PC, or a folder on another computer reached with SSH. 'this-pc' is how an earlier
 *  version remembered the Hermes folder in the home folder; it still reads. */
export type AssistantFrom = 'this-pc' | 'folder' | 'ssh';

export interface FoundAssistant {
  from: AssistantFrom;
  /** A folder's full path on this PC, or for another computer "name@computer" or a name from the SSH settings. */
  address: string;
  /** Another computer only: the folder there, "~/.hermes" or a full path. */
  folder?: string;
  /** The person's own name for it ("Hermes", "Research bot"). What it made goes in Assistant work/<name>, and it is how
   *  one assistant reached two ways stays one. */
  name: string;
}

export interface WorkArea {
  id: string;
  /** '' when the folder has no areas, only groups. */
  name: string;
  /** Reports with something to say. */
  reports: number;
  files: number;
}

export interface WorkGroup {
  id: string;
  /** Its area's id. */
  area: string;
  /** "LP 2027"; "Reports" for reports about no one project. */
  name: string;
  updates: number;
  reports: number;
  files: number;
  /** The vault folders it looks like it belongs in, best first. */
  suggested: string[];
  /** Where it goes until the person says otherwise: a vault folder, or '' for the Assistant work folder. */
  place: string;
}

/** One thing to bring in: a note or a file. */
export interface WorkItem {
  id: string;
  group: string;
  /** 'updates' is everything said about one project, newest first. */
  kind: 'updates' | 'report' | 'note' | 'file';
  name: string;
  when: number;
  size: number;
  /** The start of it, to read before choosing; '' for a file with no words to show. */
  words: string;
  /** 'changed' is here already, with something newer to bring; 'removed' was brought in before and the person has
   *  since removed it, so it is never ticked by itself. */
  state: 'new' | 'changed' | 'here' | 'removed';
  /** Where it is in the vault now; '' when it isn't. */
  at: string;
  /** A Word, Excel, PowerPoint or PDF file: it can't be checked for passwords, so it is never ticked by itself. */
  unchecked: boolean;
}

/** A vault folder things can go in. */
export interface WorkPlace {
  path: string;
  /** A project's own folder. */
  project: boolean;
  /** How private the folder is now (its own default or the nearest above it). Nothing brought in goes below it. */
  level: Level;
}

export interface AssistantLook {
  lookId: string;
  assistant: FoundAssistant;
  areas: WorkArea[];
  groups: WorkGroup[];
  items: WorkItem[];
  places: WorkPlace[];
  /** How private the Assistant work folder is now. */
  looseLevel: Level;
  /** Questions and asks that aren't in the Inbox yet, by group. */
  asks: Record<string, number>;
  skipped: { silent: number; secretFiles: number; tooBig: number; tooMany: number; already: number; otherKinds: number };
  /** Files that can't be checked for passwords (Word, Excel, PowerPoint, PDF). */
  unchecked: number;
}

export interface AssistantBring {
  lookId: string;
  /** Item id → the folder it goes in, '' for the Assistant work folder. Only what's here is brought in. */
  items: Record<string, string>;
  /** Group id → its sensitivity; 'work' when missing. Never below the folder it goes in. */
  levels: Record<string, Level>;
  /** Put the questions and asks in the Inbox as tasks. */
  asks: boolean;
  /** Each group's folder as chosen, and the groups left out, for the next time. */
  remember: { places: Record<string, string>; skipped: string[] };
}

export interface AssistantBrought {
  notes: number;
  files: number;
  /** Already here, now in another folder. */
  moved: number;
  /** Questions and asks put in the Inbox as tasks. */
  asks: number;
  /** Passwords and keys left out of the words. */
  secrets: number;
  at: number;
  /** The folders things went to, with how many. */
  places: { path: string; count: number }[];
}

/** Where the last bring came from and how it was sorted, so the next time is one button. */
export interface AssistantRemembered {
  assistant: FoundAssistant;
  /** Every assistant looked at before, the newest first, one per name. */
  known: FoundAssistant[];
  places: Record<string, string>;
  levels: Record<string, Level>;
  skipped: string[];
  asks: boolean;
}

export interface AssistantStatus {
  last: AssistantBrought | null;
  canUndo: boolean;
  /** Null until a first look in this vault. */
  remembered: AssistantRemembered | null;
}

export interface AssistantUndone {
  removed: number;
  /** Left alone because they were changed since. */
  kept: number;
}

/** window.nv.assistantWork, over the channels 'assistant-work:<name>'. Errors are plain words for the person. */
export interface AssistantWorkApi {
  /** Hermes's folder in this PC's home folder, when there is one. Nothing is run and no other computer is asked. */
  find(): Promise<FoundAssistant[]>;
  /** The computer names in this PC's SSH settings (its Host lines), to choose from. None of them is contacted. */
  sshHosts(): Promise<string[]>;
  /** Opens the folder picker; null when cancelled. */
  pickFolder(): Promise<string | null>;
  look(assistant: FoundAssistant, days: number): Promise<AssistantLook>;
  bring(choice: AssistantBring): Promise<AssistantBrought>;
  undo(): Promise<AssistantUndone>;
  status(): Promise<AssistantStatus>;
}
