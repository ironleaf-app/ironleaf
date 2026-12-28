// What the parts of version 10 are given on the side that reads and writes files.

import type { OpenDialogOptions, OpenDialogReturnValue, SaveDialogOptions, SaveDialogReturnValue } from 'electron';
import type { VersionAuthor } from '../../shared/versions';
import type { VaultIndex } from '../indexer';
import type { Recovery } from '../recovery';
import type { OfferEntry } from '../change-sets';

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
  askAi(o: { system: string; words: string; signal: AbortSignal; maxTokens: number; of?: readonly string[]; job?: 'answers' | 'usual' }): Promise<string>;
  /** The notes among these the chosen AI may read for it. */
  aiMayRead(paths: readonly string[], job?: 'answers' | 'usual'): string[];
  /** Your own name, when your notes say it. */
  me(): string | null;
  log(words: string): void;
}
