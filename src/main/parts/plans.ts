// Each project's plan as each day left it, for as long as there is a project. Earlier versions go after a week or so; what
// was first agreed is wanted months later. Only the steps, the dates and the last day are kept, in Ironleaf's own folder on
// this PC, a line when they change. It begins with whatever Earlier versions still has.

import path from 'node:path';
import { isoOf } from '../../shared/hub';
import { isPrivatePath } from '../../shared/private';
import { isProjectProps } from '../../shared/project-file';
import { planOnly, type PlanCopy } from '../../shared/then-now';
import type { PartHost } from './host';
import { KeptFile } from './kept-file';
import { readInLots } from './story-copies';

type Kept = Record<string, PlanCopy[]>;
/** Days kept of one project: its first, and the latest of the rest. */
const DAYS = 240;
const PROJECTS = 500;
const EVERY = 10 * 60_000;

const isCopy = (c: unknown): c is PlanCopy => !!c && typeof (c as PlanCopy).at === 'number' && typeof (c as PlanCopy).text === 'string';
const thin = (days: PlanCopy[]): PlanCopy[] => (days.length > DAYS ? [...days.slice(0, 10), ...days.slice(10 - DAYS)] : days);
/** The plan put after the days before it: the last of a day stands for it, and one that says the same adds nothing. */
function then(days: readonly PlanCopy[], next: PlanCopy): PlanCopy[] {
  if (days.at(-1)?.text === next.text) return [...days];
  const before = days.filter((d) => isoOf(d.at) !== isoOf(next.at));
  return before.at(-1)?.text === next.text ? before : thin([...before, next]);
}

const each = new WeakMap<PartHost, PlanDays>();
/** The one that keeps them, for every part that asks. */
export function planDays(host: PartHost): PlanDays {
  const had = each.get(host) ?? new PlanDays(host);
  each.set(host, had);
  return had;
}

class PlanDays {
  private file: KeptFile<Kept>;
  /** When each was last looked at, and in which library. */
  private seen = new Map<string, number>();
  private of_ = '';
  /** The library whose projects have all been looked at once. */
  private begun = '';

  constructor(private readonly host: PartHost) {
    this.file = new KeptFile<Kept>(
      () => path.join(host.dataDir, 'plans', `${host.libraryKey()}.json`),
      (v) => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).flatMap(([p, days]) => (Array.isArray(days) && days.some(isCopy) ? [[p, days.filter(isCopy)]] : []))),
    );
    const sweep = () => void this.sweep().catch((e) => host.log(`Plans: ${String(e)}`));
    setTimeout(sweep, 45_000).unref();
    setInterval(sweep, EVERY).unref();
  }

  /** The days of one project, oldest first, with today's as it is now. */
  async of(rel: string): Promise<PlanCopy[]> {
    return (await this.sweep(rel))[rel] ?? [];
  }

  /** Every project's days as they are kept, looked for first when nothing has been yet. */
  async kept(): Promise<Kept> {
    const library = this.host.root() ? this.host.libraryKey() : '';
    if (library && this.begun === library) return this.file.read();
    const all = await this.sweep();
    this.begun = library;
    return all;
  }

  /** Looks at every project that has changed since the last look, or at one. */
  async sweep(only?: string): Promise<Kept> {
    const { host } = this;
    if (!host.root()) return {};
    const library = host.libraryKey();
    if (this.of_ !== library) (this.seen.clear(), (this.of_ = library));
    const due = host.index.allMeta().filter((m) => (!only || m.path === only) && isProjectProps(m.props) && !isPrivatePath(m.path) && !host.isTemplate(m.path) && !host.index.isExcluded(m.path) && this.seen.get(m.path) !== m.mtime);
    if (!due.length) return this.file.read();
    const had = await this.file.read();
    const begun = new Map<string, PlanCopy[]>();
    for (const m of due) {
      if (had[m.path]) continue;
      const ends = [...new Map((await host.recovery.versions(m.path)).toReversed().map((v) => [isoOf(v.time), v])).values()];
      const days: PlanCopy[] = [];
      await readInLots(ends, (v) => host.recovery.read(m.path, v.id).catch(() => null), (v, text) => days.push({ at: v.time, text: planOnly(text) }));
      begun.set(m.path, days.sort((a, b) => a.at - b.at).reduce<PlanCopy[]>(then, []));
    }
    if (host.libraryKey() !== library) return {};
    let same = true;
    const next = { ...had };
    for (const m of due) {
      const text = host.index.content(m.path);
      if (text === undefined) continue;
      this.seen.set(m.path, m.mtime);
      const plan: PlanCopy = { at: Math.min(Date.now(), Math.max(m.mtime, begun.get(m.path)?.at(-1)?.at ?? 0)), text: planOnly(text) };
      // Under a new name: the one gone that said the same.
      const was = next[m.path] ? m.path : Object.keys(next).find((p) => !host.index.get(p) && next[p].at(-1)?.text === plan.text);
      const days = then(was ? next[was] : begun.get(m.path) ?? [], plan);
      if (was === m.path && days.length === next[was].length && days.at(-1)?.text === next[was].at(-1)?.text) continue;
      same = false;
      if (was && was !== m.path) delete next[was];
      next[m.path] = days;
    }
    if (same) return had;
    return this.file.change((v) => Object.fromEntries(Object.entries({ ...v, ...next }).filter(([p]) => p in next).sort((a, b) => (a[1].at(-1)?.at ?? 0) - (b[1].at(-1)?.at ?? 0)).slice(-PROJECTS)));
  }
}
