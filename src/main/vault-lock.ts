// One vault, one writer (the Neural Launcher contract, 16 Nov 2026: standalone Ironleaf opens the same vault
// folder the former host app's Vault uses). The app writing names itself in the vault; the other says so in
// plain words and reads only. A crash never leaves a stale lock: the heartbeat stops with the app, and a lock
// whose app is gone is taken over. One that only looks left over (its app quit a moment ago, or its process number
// is another program's now) is watched for a few beats before anything is said, and taken when it doesn't move.
// No Electron here, so the tests bundle this file as it stands.

import { promises as fsp, readFileSync, unlinkSync } from 'node:fs';
import { hostname } from 'node:os';
import path from 'node:path';

export type LockApp = 'neuralspark' | 'neuralvault';
export const LOCK_REL = path.join('.neuralvault', 'writer.json');
const APP_NAME: Record<LockApp, string> = { neuralspark: 'Another app', neuralvault: 'Ironleaf' };

export interface WriterLock {
  app: LockApp;
  pid: number;
  token: string;
  host: string;
  startedAt: string;
  heartbeat: string;
}

/** `unsure`: probably left over. Nobody is told, and a save waits, until it is certain. */
export type LockState = { held: false } | { held: true; lock: WriterLock; unsure?: true };
/** How often somebody else's lock is looked at, and how many looks in a row at the same beat make it nobody's. */
const LOOK_MS = 3000;
const STILL = 3;

/** The lock file's words as a lock, or null when missing, torn or for no app (never blocking). */
export function parseLock(text: string): WriterLock | null {
  try {
    const v = JSON.parse(String(text).replace(/^\uFEFF/, '')) as Partial<WriterLock>;
    if ((v.app !== 'neuralspark' && v.app !== 'neuralvault') || !Number.isSafeInteger(v.pid) || (v.pid as number) <= 0) return null;
    if (typeof v.token !== 'string' || !v.token || typeof v.heartbeat !== 'string' || !Number.isFinite(Date.parse(v.heartbeat))) return null;
    return { app: v.app, pid: v.pid as number, token: v.token, host: typeof v.host === 'string' ? v.host : '', startedAt: typeof v.startedAt === 'string' ? v.startedAt : v.heartbeat, heartbeat: v.heartbeat };
  } catch {
    return null;
  }
}

/** Whether the lock is left over: its app is gone and its heartbeat is old. An app still alive keeps it. */
export function lockStale(lock: WriterLock, o: { now?: number; alive?: (pid: number) => boolean; maxAgeMs?: number } = {}): boolean {
  const now = o.now ?? Date.now();
  const age = now - Date.parse(lock.heartbeat);
  if (Number.isFinite(age) && age < 0) return false;
  if (!Number.isFinite(age) || age <= (o.maxAgeMs ?? 20_000)) return false;
  try {
    return !(o.alive ?? defaultAlive)(lock.pid);
  } catch {
    return true;
  }
}

const defaultAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** Plain words for the app that found the vault held: who has it, and that this side reads only. */
export function holderWords(lock: WriterLock, self: LockApp): string {
  const other = APP_NAME[lock.app] ?? 'The other app';
  return self === lock.app ? `${other} has your vault open in another window, so this one reads only for now.` : `${other} has your vault open on this PC, so Ironleaf reads only here for now. Your notes still open and export.`;
}

export interface VaultLockOpts {
  app: LockApp;
  pid?: number;
  token?: string;
  now?: () => number;
  alive?: (pid: number) => boolean;
  heartbeatMs?: number;
  maxAgeMs?: number;
  /** Who has the notes changed, for certain: another app took them, or let them go. */
  changed?: () => void;
}

export class VaultLock {
  private timer: NodeJS.Timeout | undefined;
  private readonly token: string;
  /** What acquire() last found. */
  state: LockState = { held: false };
  private asking: Promise<LockState> | null = null;
  private over = false;
  /** Somebody else's beat as last seen, how many looks in a row it hasn't moved, and whether it ever has. */
  private seen = { token: '', beat: '', at: 0, still: 0, moved: false };
  constructor(
    private readonly root: string,
    private readonly opts: VaultLockOpts,
  ) {
    this.token = opts.token ?? `${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  private get file(): string {
    return path.join(this.root, LOCK_REL);
  }

  private wall(): number {
    return (this.opts.now ?? Date.now)();
  }

  private async read(): Promise<WriterLock | null> {
    return fsp.readFile(this.file, 'utf8').then((t) => parseLock(t), () => null);
  }

  /** Takes the lock when free, left over or already ours; otherwise says who holds it, and asks again until they let go. */
  acquire(): Promise<LockState> {
    this.over = false;
    return (this.asking ??= this.ask().finally(() => {
      this.asking = null;
    }));
  }

  /** The answer once it is certain. */
  async settled(): Promise<LockState> {
    for (;;) {
      const s = await this.acquire();
      if (!s.held || !s.unsure || this.over) return s;
      await new Promise((r) => setTimeout(r, LOOK_MS));
      if (this.over) return this.state;
    }
  }

  private async ask(): Promise<LockState> {
    const current = await this.read();
    if (this.over) return this.state;
    const next: LockState = current && current.token !== this.token ? this.judge(current) : { held: false };
    if (!next.held) await this.take();
    const told = (s: LockState) => s.held && !s.unsure;
    const news = told(next) !== told(this.state);
    this.state = next;
    if (next.held && !this.over) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => void this.acquire().catch(() => {}), LOOK_MS);
      this.timer.unref?.();
    }
    if (news) this.opts.changed?.();
    return next;
  }

  /** Whose somebody else's lock is: theirs, probably nobody's, or nobody's. */
  private judge(lock: WriterLock): LockState {
    const now = this.wall();
    if (lockStale(lock, { now, alive: this.opts.alive, maxAgeMs: this.opts.maxAgeMs })) return { held: false };
    const gap = now - this.seen.at;
    if (this.seen.token !== lock.token) this.seen = { token: lock.token, beat: lock.heartbeat, at: now, still: 0, moved: false };
    else if (this.seen.beat !== lock.heartbeat) this.seen = { ...this.seen, beat: lock.heartbeat, at: now, still: 0, moved: true };
    // The PC slept: its beat did too, so the count starts again.
    else if (gap < 0 || gap > LOOK_MS * 5) this.seen = { ...this.seen, at: now, still: 0 };
    else if (gap >= LOOK_MS * 0.9) this.seen = { ...this.seen, at: now, still: this.seen.still + 1 };
    const young = now - Date.parse(lock.heartbeat) <= (this.opts.maxAgeMs ?? 20_000);
    const there = lock.host !== hostname() || (this.opts.alive ?? defaultAlive)(lock.pid);
    if (this.seen.still >= STILL && !(young && there)) return { held: false };
    return this.seen.moved || (young && there) ? { held: true, lock } : { held: true, lock, unsure: true };
  }

  private async take(): Promise<void> {
    const at = new Date(this.wall()).toISOString();
    const lock: WriterLock = { app: this.opts.app, pid: this.opts.pid ?? process.pid, token: this.token, host: hostname(), startedAt: at, heartbeat: at };
    await fsp.mkdir(path.dirname(this.file), { recursive: true });
    await this.write(lock);
    this.beat();
  }

  private beat(): void {
    clearTimeout(this.timer);
    if (this.over) return;
    this.timer = setTimeout(() => void this.pulse().finally(() => this.beat()), this.opts.heartbeatMs ?? 5000);
    this.timer.unref?.();
  }

  /** For tests: the heartbeat a crash stops. */
  stopHeartbeatForTest(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private async pulse(): Promise<void> {
    const current = await this.read();
    if (!current || current.token !== this.token) return;
    await this.write({ ...current, heartbeat: new Date(this.wall()).toISOString() }).catch(() => {});
  }

  /** Beside its place first, so nobody reads half of it. */
  private get temp(): string {
    return `${this.file}.${process.pid}.tmp`;
  }

  /** Puts the lock in its place, unless it was let go meanwhile. */
  private async write(lock: WriterLock): Promise<void> {
    try {
      await fsp.writeFile(this.temp, JSON.stringify(lock));
      if (this.over) await fsp.unlink(this.temp);
      else await fsp.rename(this.temp, this.file);
    } catch (e) {
      if (!this.over) throw e;
    }
  }

  /** Takes away what a beat on its way to the disk would put in place, so it can't bring back a lock just let go. */
  private halt(): void {
    try {
      unlinkSync(this.temp);
    } catch {
      // Nothing on its way.
    }
  }

  /** Lets go, but only of a lock this holder took. */
  async release(): Promise<void> {
    this.stop();
    this.halt();
    const current = await this.read();
    if (current && current.token === this.token) await fsp.unlink(this.file).catch(() => {});
  }

  /** release(), done before the next line runs: nothing started while the app quits is sure to finish. */
  releaseNow(): void {
    this.stop();
    this.halt();
    try {
      if (parseLock(readFileSync(this.file, 'utf8'))?.token === this.token) unlinkSync(this.file);
    } catch {
      // Already gone.
    }
  }

  private stop(): void {
    this.over = true;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.state = { held: false };
  }
}
