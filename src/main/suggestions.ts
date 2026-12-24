// The assistant's words in a note, in pencil until the person keeps them. An edit of a note that is there is held here
// instead of being written: the note's words it was made against, and the note with it kept. The window shows each
// change in the note to keep or rub out (src/renderer/src/state/suggestions.ts), and the note's file isn't touched until
// then. What waits is kept in Ironleaf's own data on this computer, so closing the app loses none of it.

import { applyHunks, placeHunks } from '../shared/note-diff';
import { isPrivatePath } from '../shared/private';
import type { NoteSuggestionEvent } from '../shared/types';
import { pencilStore, type Kept, type Pencil } from './ai/keep';

interface Waiting {
  base: string;
  after: string;
}

export class NoteSuggestions {
  private waiting = new Map<string, Waiting>();
  private kept: Kept<Pencil> | null = null;

  constructor(private notify: (event: NoteSuggestionEvent) => void) {}

  /** Where they are kept on this computer. */
  keepIn(dataDir: string): void {
    this.kept = pencilStore(dataDir);
  }

  /** The library that is open now: what still waited in its notes waits again. */
  async opened(root: string): Promise<void> {
    this.reset();
    await this.kept?.use(root);
    for (const e of this.kept?.all() ?? []) {
      if (this.waiting.has(e.id)) continue;
      this.waiting.set(e.id, { base: e.base, after: e.after });
      this.notify({ path: e.id, base: e.base, after: e.after });
    }
  }

  /** What waits is on the disk: the app may close. */
  async saved(): Promise<void> {
    await this.kept?.settled();
  }

  private hold(rel: string, w: Waiting): void {
    this.waiting.set(rel, w);
    void this.kept?.put({ id: rel, at: Date.now(), ...w });
  }

  private drop(rel: string): boolean {
    void this.kept?.take(rel);
    return this.waiting.delete(rel);
  }

  /**
   * The note as the assistant should see it now: its words as they are (`current`) with every suggestion still waiting
   * put in (those the person has since changed under are left out), so a second edit builds on the first.
   */
  pending(rel: string, current: string): string | undefined {
    const w = this.waiting.get(rel);
    if (!w) return undefined;
    return applyHunks(current, placeHunks(w.base, w.after, current));
  }

  /** A change offered: the note as it is (`current`) and as the assistant would leave it. How many changes wait there. */
  offer(rel: string, current: string, after: string): number {
    // Locked notes never hold a waiting change (10.0 v2locked): the assistant cannot read them, so it cannot offer one.
    if (isPrivatePath(rel)) throw new Error('Private notes are never open to the assistant.');
    const count = placeHunks(current, after, current).length;
    if (!count) {
      this.clear(rel);
      return 0;
    }
    this.hold(rel, { base: current, after });
    this.notify({ path: rel, base: current, after });
    return count;
  }

  /** What still waits after the person kept or discarded some (from the window): the note as it is and with the rest
   *  kept; null when nothing waits. The window already shows it, so it isn't told again. */
  settle(rel: string, base: string, after: string | null): void {
    // Locked notes never hold a waiting change (10.0 v2locked): a stale call from the window is dropped, never kept.
    if (isPrivatePath(rel) || after === null || after === base) this.drop(rel);
    else this.hold(rel, { base, after });
  }

  /** How many changes wait in a note (against its words now). */
  count(rel: string, current: string): number {
    const w = this.waiting.get(rel);
    return w ? placeHunks(w.base, w.after, current).filter((h) => !h.stale).length : 0;
  }

  has(rel: string): boolean {
    return this.waiting.has(rel);
  }

  list(): NoteSuggestionEvent[] {
    return [...this.waiting].map(([path, w]) => ({ path, base: w.base, after: w.after }));
  }

  clear(rel: string): void {
    if (!this.drop(rel)) return;
    this.notify({ path: rel, base: '', after: null });
  }

  /** A note moved or renamed (or a folder it is in): its suggestions follow it. */
  renamed(from: string, to: string): void {
    for (const [rel, w] of [...this.waiting]) {
      const next = rel === from ? to : rel.startsWith(`${from}/`) ? to + rel.slice(from.length) : null;
      if (!next) continue;
      this.drop(rel);
      this.hold(next, w);
      this.notify({ path: rel, base: '', after: null });
      this.notify({ path: next, base: w.base, after: w.after });
    }
  }

  /** Another folder of notes is being opened: the window lets go of what waits in this one, which stays kept for it. */
  reset(): void {
    void this.kept?.use(null);
    for (const rel of [...this.waiting.keys()]) {
      this.waiting.delete(rel);
      this.notify({ path: rel, base: '', after: null });
    }
  }
}
