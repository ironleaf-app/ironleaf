// What the assistant remembers about the person, kept in Ironleaf's own data on this PC (the rules are
// src/shared/assistant-memory.ts). The last changes are kept beside the facts, so the Undo under an answer still works
// tomorrow. No Electron here, so tests drive it directly.

import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { forgetFact, rememberFact, saidByThem, undoMemory, type AssistantFact, type AssistantMemory as Facts, type MemoryChange, type MemoryHost, type MemoryView, type Remembered, type RememberOptions } from '../shared/assistant-memory';
import { renameWithRetry, writeFileAtomic } from './save-guard';

const CHANGES_KEPT = 100;

const isFact = (f: unknown): f is AssistantFact => !!f && typeof (f as AssistantFact).fact === 'string' && typeof (f as AssistantFact).updated === 'string';

function readChange(v: unknown): MemoryChange | null {
  const c = v as Partial<MemoryChange> | null;
  if (!c || typeof c.id !== 'string' || typeof c.at !== 'number' || typeof c.words !== 'string') return null;
  const added = isFact(c.added) ? { fact: c.added.fact, updated: c.added.updated } : undefined;
  const removed = Array.isArray(c.removed) ? c.removed.filter((f) => isFact(f) && typeof f.place === 'number').map((f) => ({ fact: f.fact, updated: f.updated, place: f.place })) : [];
  if (!added && !removed.length) return null;
  return { id: c.id, at: c.at, words: c.words, ...(added ? { added } : {}), ...(removed.length ? { removed } : {}), ...(c.undone ? { undone: true } : {}) };
}

export class AssistantMemory implements MemoryHost {
  private mem: Facts = { facts: [] };
  private changes: MemoryChange[] = [];
  private readonly file: string;
  private unread: string | null = null;
  private writing: Promise<void> = Promise.resolve();

  constructor(
    dataDir: string,
    private readonly o: { today(): string; log?(message: string): void },
  ) {
    this.file = path.join(dataDir, 'assistant-memory.json');
    let text: string;
    try {
      text = readFileSync(this.file, 'utf8');
    } catch {
      return; // None kept yet.
    }
    try {
      const kept = JSON.parse(text) as { facts?: unknown; changes?: unknown };
      if (!Array.isArray(kept.facts)) throw new Error('no facts in it');
      this.mem = { facts: kept.facts.filter(isFact).map((f) => ({ fact: f.fact, updated: f.updated })) };
      this.changes = (Array.isArray(kept.changes) ? kept.changes : []).flatMap((c) => readChange(c) ?? []);
    } catch (err) {
      // Never written over: it is put aside before the next save.
      this.unread = `${this.file.replace(/\.json$/, '')}.unreadable-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.json`;
      this.o.log?.(`The assistant’s memory couldn’t be read (${err instanceof Error ? err.message : String(err)}).`);
    }
  }

  facts(): AssistantFact[] {
    return this.mem.facts.map((f) => ({ ...f }));
  }

  /**
   * Keeps a fact the person stated. Not told what they typed (`said`), or told and it isn't there, it waits: the chat asks
   * them, and calls again with `agreed` when they say yes.
   */
  remember(fact: string, o: RememberOptions = {}): Remembered {
    const r = rememberFact(this.mem, fact, this.o.today(), o.replaces);
    if (r.change && !o.agreed && !saidByThem(fact, o.said)) return { kept: false, waits: true, words: 'Not kept: it isn’t something the person said in this chat, so it waits for their yes. Say in one line that it is ready for them to keep, never that it is remembered.' };
    return this.settle(r);
  }

  forget(topic: string): Remembered & { forgot: string[] } {
    const r = forgetFact(this.mem, topic);
    return { ...this.settle(r), forgot: r.forgot };
  }

  /** One line of Settings' list, by its own words. */
  drop(fact: string): Remembered {
    const place = this.mem.facts.findIndex((f) => f.fact === fact);
    if (place < 0) return { kept: false, words: 'That isn’t remembered any more.' };
    return this.settle({ mem: { facts: this.mem.facts.filter((_, i) => i !== place) }, kept: false, words: `Forgot: ${fact}`, change: { words: `Forgot: ${fact}`, removed: [{ ...this.mem.facts[place], place }] } });
  }

  /** A change taken back, by its id. */
  undo(id: string): { ok: boolean; words: string } {
    const change = this.changes.find((c) => c.id === id);
    if (!change) return { ok: false, words: 'That change is too old to undo.' };
    if (change.undone) return { ok: false, words: 'That was undone already.' };
    const r = undoMemory(this.mem, change);
    if (!r.ok) return { ok: false, words: r.words };
    this.mem = r.mem;
    change.undone = true;
    this.save();
    return { ok: true, words: r.words };
  }

  /** What is remembered, and the last changes, newest first. */
  view(): MemoryView {
    return { facts: this.facts(), changes: structuredClone(this.changes) };
  }

  private settle(r: { mem: Facts; kept: boolean; words: string; change?: Pick<MemoryChange, 'words' | 'added' | 'removed'> }): Remembered {
    this.mem = r.mem;
    if (!r.change) return { kept: r.kept, words: r.words };
    const change: MemoryChange = { id: randomUUID(), at: Date.now(), ...r.change };
    this.changes = [change, ...this.changes].slice(0, CHANGES_KEPT);
    this.save();
    return { kept: r.kept, words: r.words, change: structuredClone(change) };
  }

  private save(): void {
    const words = JSON.stringify({ facts: this.mem.facts, changes: this.changes });
    this.writing = this.writing.then(async () => {
      try {
        if (this.unread) await renameWithRetry(this.file, this.unread, undefined, 'put aside');
        this.unread = null;
        await writeFileAtomic(this.file, words);
      } catch (err) {
        // Kept while Ironleaf runs; recalled less after a restart.
        this.o.log?.(`The assistant’s memory couldn’t be saved (${err instanceof Error ? err.message : String(err)}).`);
      }
    });
  }

  /** Everything written so far is on the disk. */
  settled(): Promise<void> {
    return this.writing;
  }
}
