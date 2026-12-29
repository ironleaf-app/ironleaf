// What the parts of version 10 are given on the side that reads and writes files.

import type { OpenDialogOptions, OpenDialogReturnValue, SaveDialogOptions, SaveDialogReturnValue } from 'electron';
import type { SeenBy } from '../../shared/ai-seen';
import type { Area, AreaPlaces } from '../../shared/areas';
import type { CalendarEvent } from '../../shared/calendar';
import type { VersionAuthor } from '../../shared/versions';
import type { VaultIndex } from '../indexer';
import type { Recovery } from '../recovery';
import type { OfferEntry } from '../change-sets';
import type { PastWork } from '../../shared/pace';
import type { PersonCard } from '../../shared/people';
import type { ChatImage } from '../providers/types';
import type { TasksView } from '../tasks';

export type PartHandle = (channel: string, fn: (...args: unknown[]) => unknown) => void;

export interface PartHost {
  /** The folder the notes are in, or null when none is open. */
  root(): string | null;
  index: VaultIndex;
  recovery: Recovery;
  /** The guarded write every note goes through: indexed, shown in open sheets, kept in Earlier versions. A new path makes the note. */
  write(rel: string, text: string, by?: VersionAuthor): Promise<void>;
  /** A free path in a folder, as New note gives. */
  freePath(folder: string, name: string, ext?: string): Promise<string>;
  /** Changes shown in pencil and waiting for a yes, as one set. Gives back its id. */
  offer(from: string, words: string, entries: OfferEntry[]): Promise<string>;
  /** Throws, in words, when notes can't be changed now. Call it before any write that isn't `write`. */
  mayWrite(): Promise<void>;
  /** Files in the notes folder changed by something other than `write`. */
  changed(paths: string[]): void;
  /** Ironleaf's own folder on this PC, never in the notes. */
  dataDir: string;
  /** The open library's own name in that folder. */
  libraryKey(): string;
  openDialog(o: OpenDialogOptions): Promise<OpenDialogReturnValue>;
  saveDialog(o: SaveDialogOptions): Promise<SaveDialogReturnValue>;
  send(channel: string, payload?: unknown): void;
  /** Where the notes keep a pasted or added file for a note. */
  attach(name: string, data: Uint8Array, forNote: string): Promise<string>;
  /** Whether a note is a template: never changed for what a note made from it says. */
  isTemplate(rel: string): boolean;
  /** Where something with no project is put, as Settings says. */
  dayPlace(): 'daily' | 'inbox';
  /** Today's note, whether or not it has been begun. */
  dayPath(): string;
  /** Today's note, begun from its template if it wasn't. */
  dayNote(): Promise<string>;
  /** Takes away a note a part made itself and nobody has touched since. */
  remove(rel: string): Promise<void>;
  /** One question to the AI the person has chosen, of words they typed for it, or of lines out of the notes in `of` (which
   *  must be ones `aiMayRead` let through). Throws, in words, when there is none. */
  askAi(o: { system: string; words: string; signal: AbortSignal; maxTokens: number; of?: readonly string[]; job?: 'answers' | 'usual'; pictures?: ChatImage[] }): Promise<string>;
  /** Whether the AI chosen can look at a picture. */
  seesPictures(): boolean;
  /** A picture in the notes, made small enough to send. Throws, in words, when it can't be. */
  pictureOf(rel: string): Promise<ChatImage>;
  /** The notes among these the chosen AI may read for it. */
  aiMayRead(paths: readonly string[], job?: 'answers' | 'usual'): string[];
  /** Hears every question put to an AI, whoever asked it, and what it answered. */
  hearAi(fn: (q: { rules: string; given: string[]; said: string; of?: string }) => void): void;
  /** Every tick box in the notes, read once for all who ask. */
  tasks(): TasksView;
  /** What was ticked in the last `days` days. */
  finished(days: number): Promise<PastWork>;
  /** Everybody's card, as the People page is given them. */
  people(): PersonCard[];
  /** Your own name, when your notes say it. */
  me(): string | null;
  /** One plain request to the web, with no sign-in and no cookies. Only for something the person has turned on. */
  fetch?(url: string, init: RequestInit): Promise<Response>;
  /** Told of everything an assistant or another program read, as it reads it. */
  onSeen(fn: (s: SeenBy) => void): void;
  /** Whether the person keeps a note or file from every AI. */
  neverAi(rel: string): boolean;
  /** The parts of life as they are set up, and the folders that belong to them wherever they lie. */
  areas(): Promise<{ of: readonly Area[]; places: AreaPlaces }>;
  /** This PC's own protected store: `ready` says whether there is one, and the other two throw when there isn't. */
  protect: { ready(): Promise<boolean>; seal(plain: string): Promise<Buffer>; open(sealed: Buffer): Promise<string> };
  /** Ironleaf's own version, as it names itself to a service that asks for one. */
  version: string;
  /** False once the release list has said to stop looking towns up by name. */
  mayFindPlaces?(): Promise<boolean>;
  /** What is on the connected calendars from one day to another; nothing when none is. */
  events?(from: string, to: string): Promise<CalendarEvent[]>;
  /** One notice on the desktop, for somebody who is in another window; pressing it opens the note. */
  tell?(note: { title: string; body: string; path?: string }): void;
  /** The time, where a test says what it is. */
  now?(): Date;
  log(words: string): void;
}
