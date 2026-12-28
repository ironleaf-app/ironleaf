// What a project is missing, told by the finished ones like it. Steps in much the same words are seen here; ones put
// another way each time are found by the AI when it is asked. Nothing is added to a project from here.

import path from 'node:path';
import { isFinished } from '../../shared/finished';
import { isIsoDay } from '../../shared/hub';
import { isPrivatePath } from '../../shared/private';
import { isProjectProps } from '../../shared/project-file';
import { parseTaskLine, itsWords } from '../../shared/tasks';
import { plainText } from '../../shared/plain-text';
import { missing, readUsual, usualAsk, usualSystem, type PastProject, type Usual, sameJob } from '../../shared/usual';
import type { PartHandle, PartHost } from './host';
import { KeptFile } from './kept-file';

export interface Missing {
  found: Usual[];
  /** How many finished projects there are to go by. */
  past: number;
}
/** What the AI found, and what somebody said no to, for each project. */
type Kept = Record<string, { found: Usual[]; no: string[] }>;
const isUsual = (v: unknown): v is Usual => !!v && typeof (v as Usual).key === 'string' && typeof (v as Usual).words === 'string' && Array.isArray((v as Usual).in) && (v as Usual).in.every((p) => typeof p?.path === 'string' && typeof p.name === 'string');
const DONE = /✅️?\s*(\d{4}-\d{2}-\d{2})/u;
/** The finished ones worth reading, newest first: enough to see what is usual, few enough to be weighed. */
const MOST = 24;

export function registerUsual(handle: PartHandle, host: PartHost): void {
  const { index } = host;
  const kept = new KeptFile<Kept>(() => path.join(host.dataDir, 'usual', `${host.libraryKey()}.json`), (v) => {
    const out: Kept = {};
    for (const [k, x] of Object.entries((v ?? {}) as Kept)) if (x && typeof x === 'object') out[k] = { found: Array.isArray(x.found) ? x.found.filter(isUsual) : [], no: Array.isArray(x.no) ? x.no.filter((n) => typeof n === 'string') : [] };
    return out;
  });
  let asking: AbortController | null = null;
  const nameOf = (m: { title: string; label?: string }): string => m.label || m.title;
  const stepsOf = (text: string) => text.split(/\r?\n/).flatMap((l) => {
    const t = parseTaskLine(l);
    const words = t && plainText(itsWords(t.words)).trim();
    if (!t || !words) return [];
    const done = DONE.exec(l)?.[1];
    return [{ words, ticked: t.done, ...(done && isIsoDay(done) ? { done } : {}) }];
  });
  const past = (but: string): PastProject[] => index.allMeta()
    .filter((m) => m.path !== but && isProjectProps(m.props) && isFinished(m.props.status) && !isPrivatePath(m.path) && !index.isExcluded(m.path) && !host.isTemplate(m.path))
    .sort((a, b) => b.mtime - a.mtime)
    .flatMap((m): PastProject[] => {
      const steps = stepsOf(index.content(m.path) ?? '').filter((s) => s.ticked).slice(0, 80);
      return steps.length > 2 ? [{ path: m.path, name: nameOf(m), steps }] : [];
    })
    .slice(0, MOST);
  const mineOf = (rel: string) => {
    const text = index.content(rel);
    const meta = index.get(rel);
    if (text === undefined || !meta || isPrivatePath(rel)) return null;
    return { name: nameOf(meta), steps: stepsOf(text).map((s) => s.words), said: text };
  };

  handle('usual:missing', async (rel): Promise<Missing> => {
    const mine = typeof rel === 'string' ? mineOf(rel) : null;
    const all = mine ? past(String(rel)) : [];
    if (!mine || all.length < 2) return { found: [], past: all.length };
    const was = (await kept.read())[String(rel)];
    const seen = missing(mine, all).found;
    // What the AI found stands until the project says it.
    const told = (was?.found ?? []).filter((u) => readUsual(u.in.map((_, i) => i + 1).join(', ') + ': ' + u.words, u.in.map((p) => ({ p: { ...p, steps: [{ words: u.words }] }, at: 0 })), mine).length > 0);
    // One job is said once, and what isn't wanted here isn't said in other words. The soonest is first.
    const found: Usual[] = [];
    for (const u of [...told, ...seen]) if (![...found.map((f) => f.key), ...(was?.no ?? [])].some((k) => sameJob(k, u.key))) found.push(u);
    return { found: found.slice(0, 6).toSorted((a, b) => (b.before ?? -1) - (a.before ?? -1)), past: all.length };
  });
  handle('usual:look', async (rel): Promise<number> => {
    const mine = typeof rel === 'string' ? mineOf(rel) : null;
    if (!mine) return 0;
    const may = new Set(host.aiMayRead([String(rel), ...past(String(rel)).map((p) => p.path)], 'usual'));
    const all = past(String(rel)).filter((p) => may.has(p.path));
    if (!may.has(String(rel)) || all.length < 2) return 0;
    asking?.abort();
    const signal = (asking = new AbortController()).signal;
    for (let tries = 0; ; tries++) {
      const { ask, steps } = usualAsk(mine, all, tries > 0);
      const said = await host.askAi({ system: usualSystem, words: ask, signal, maxTokens: 1500, of: [String(rel), ...all.map((p) => p.path)], job: 'usual' });
      const found = readUsual(said, steps, mine);
      if (!found.length && !tries && !/ANSWER\W*none\b/i.test(said)) continue;
      const no = (await kept.read())[String(rel)]?.no ?? [];
      await kept.change((k) => ({ ...k, [String(rel)]: { found, no: k[String(rel)]?.no ?? [] } }));
      return found.filter((u) => !no.some((k) => sameJob(k, u.key))).length;
    }
  });
  handle('usual:stop', () => asking?.abort());
  /** Not needed here. */
  handle('usual:leave', async (rel, key): Promise<void> => {
    if (typeof rel !== 'string' || typeof key !== 'string') return;
    await kept.change((k) => ({ ...k, [rel]: { found: k[rel]?.found ?? [], no: [...new Set([...(k[rel]?.no ?? []), key])].slice(-200) } }));
  });
}
