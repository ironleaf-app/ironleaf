// The ink of the notes that are open, one for each note however many sheets show it: read when one is opened, kept with
// its words as they change, undone and redone on its own, and saved a moment after the pen is lifted.

import { inkFileOf, readInk, writeInk, type InkGroup } from '../../../../shared/note-ink';
import { findTies, followTies, tieTo, type Found } from '../../../../shared/ink-tie';
import { docs } from '../../state/docs';
import { showError } from '../../state/store';

interface Step {
  out: InkGroup[];
  in: InkGroup[];
}

const plain = (text: string): string => text.replace(/\r\n?/g, '\n');

export class Ink {
  groups: readonly InkGroup[] = [];
  /** Where each group's words are now; the ones undone are followed too, for Redo. */
  found = new Map<string, Found>();
  text = '';
  /** Written by a later Ironleaf, so not to be changed by this one. */
  later = false;
  private done: Step[] = [];
  private undone: Step[] = [];
  private heard = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private onDisk: string | null = null;

  /** With no note of its own, it is only ever in memory. */
  constructor(public path: string) {}

  on(fn: () => void): () => void {
    this.heard.add(fn);
    return () => void this.heard.delete(fn);
  }
  private say(): void {
    for (const fn of [...this.heard]) fn();
  }

  async load(text: string): Promise<void> {
    const file = await window.nv.pen.read(this.path).catch(() => null);
    this.text = plain(text);
    this.take(file);
  }
  private take(file: string | null): void {
    const read = file ? readInk(file) : { groups: [], later: false };
    this.onDisk = file;
    this.groups = read.groups;
    this.later = read.later;
    this.done = [];
    this.undone = [];
    this.found = findTies(new Map(read.groups.map((g) => [g.id, g.tie])), this.text);
    this.say();
  }
  /** Read again when another app, or another PC, has changed the file. Ink not saved yet stays. */
  async again(): Promise<void> {
    if (this.timer) return;
    const file = await window.nv.pen.read(this.path).catch(() => this.onDisk);
    if (!this.timer && file !== this.onDisk) this.take(file);
  }

  /** The note's words are now these: the ink goes where its own have gone. */
  follow(text: string): void {
    const now = plain(text);
    if (now === this.text) return;
    if (this.found.size) {
      const next = followTies(this.found, this.text, now);
      const moved = [...next].some(([id, f]) => this.found.get(id) !== f);
      this.found = next;
      this.text = now;
      if (moved) {
        this.keep(3000);
        this.say();
      }
    } else this.text = now;
  }

  get lost(): InkGroup[] {
    return this.groups.filter((g) => this.found.get(g.id)?.lost);
  }

  /** One thing done with the pen: some groups go, some come. */
  change(out: readonly InkGroup[], put: readonly InkGroup[]): void {
    this.swap(out, put);
    this.done.push({ out: [...out], in: [...put] });
    if (this.done.length > 400) this.done.shift();
    this.undone = [];
    this.keep();
    this.say();
  }
  /** The last thing done and this one are undone together. */
  join(): void {
    const [a, b] = this.done.splice(-2);
    if (a && b) this.done.push({ out: [...a.out, ...b.out.filter((g) => !a.in.includes(g))], in: [...a.in.filter((g) => !b.out.includes(g)), ...b.in] });
    else if (a) this.done.push(a);
  }
  private swap(out: readonly InkGroup[], put: readonly InkGroup[]): void {
    const gone = new Set(out.map((g) => g.id));
    for (const g of put) if (!this.found.has(g.id)) this.found.set(g.id, { tie: g.tie, lost: false });
    // Something taken out and put back changed goes where it was, so what was drawn last still lies on top.
    const at = this.groups.findIndex((g) => gone.has(g.id));
    const left = this.groups.filter((g) => !gone.has(g.id));
    this.groups = at < 0 || !put.length ? [...left, ...put] : [...left.slice(0, at), ...put, ...left.slice(at)];
  }
  get canUndo(): boolean {
    return this.done.length > 0;
  }
  get canRedo(): boolean {
    return this.undone.length > 0;
  }
  undo(): boolean {
    const step = this.done.pop();
    if (!step) return false;
    this.undone.push(step);
    this.swap(step.in, step.out);
    this.keep();
    this.say();
    return true;
  }
  redo(): boolean {
    const step = this.undone.pop();
    if (!step) return false;
    this.done.push(step);
    this.swap(step.out, step.in);
    this.keep();
    this.say();
    return true;
  }

  /** Ink that lost its line is given one: the line it stands by. */
  settle(groups: readonly InkGroup[]): void {
    const lines = this.text.split('\n');
    const put = groups.map((g) => {
      const { tie } = this.found.get(g.id) ?? { tie: g.tie };
      const next = { ...g, id: `${g.id}+`, tie: tieTo(lines, tie.line, tie.from, tie.to, tie.on, tie.lines) };
      return next;
    });
    this.change(groups, put);
  }

  private keep(wait = 600): void {
    if (this.later || !this.path) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.save(), wait);
  }
  async save(): Promise<void> {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    const text = this.groups.length ? writeInk(this.groups.map((g) => ({ ...g, tie: this.found.get(g.id)?.tie ?? g.tie }))) : null;
    if (text === this.onDisk) return;
    const was = this.onDisk;
    this.onDisk = text;
    try {
      await window.nv.pen.write(this.path, text);
    } catch (err) {
      this.onDisk = was;
      showError(err);
    }
  }
}

const open = new Map<string, { ink: Ink; users: number; ready: Promise<Ink> }>();

/** The ink of a note, held until let go of. Null for a note that can have none. */
export function holdInk(path: string, text: string): Promise<Ink> | null {
  if (!inkFileOf(path)) return null;
  const has = open.get(path);
  if (has) {
    has.users++;
    return has.ready;
  }
  const ink = new Ink(path);
  const entry = { ink, users: 1, ready: ink.load(text).then(() => ink) };
  open.set(path, entry);
  return entry.ready;
}
export function letInkGo(path: string): void {
  const entry = open.get(path);
  if (!entry || --entry.users > 0) return;
  void entry.ready.then(async (ink) => {
    await ink.save();
    if (entry.users <= 0 && open.get(ink.path) === entry) open.delete(ink.path);
  });
}

docs.onRename((from, to) => {
  const entry = open.get(from);
  const file = inkFileOf(to);
  if (!entry) return;
  open.delete(from);
  if (!file) return;
  entry.ink.path = to;
  open.set(to, entry);
});
const saveAll = () => {
  for (const { ink } of open.values()) void ink.save();
};
window.addEventListener('pagehide', saveAll);
document.addEventListener('visibilitychange', () => document.hidden && saveAll());
window.addEventListener('focus', () => {
  for (const { ink } of open.values()) void ink.again();
});
