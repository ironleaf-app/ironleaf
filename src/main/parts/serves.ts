// Which open steps of a project do nothing towards the sentence that says when it is done. The AI reads the steps by their
// numbers when somebody asks, never before; what it found is kept until the steps or the sentence change, and a step said
// to belong is not pointed at again.

import { createHash } from 'node:crypto';
import path from 'node:path';
import { bothSay, doneWhenOf, firstFive, readServes, servesAsk, servesSystem, tooMany, type Strays } from '../../shared/done-when';
import { thingsIn } from '../../shared/noticed/alike';
import { stepKey } from '../../shared/noticed/plan-story';
import { plainText } from '../../shared/plain-text';
import { isPrivatePath } from '../../shared/private';
import { itsWords } from '../../shared/tasks';
import type { PartHandle, PartHost } from './host';
import { KeptFile } from './kept-file';

interface Kept { as: string; marks: { key: string; why: string }[]; most: boolean; ok: string[] }
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
/** Fewer than this are read at a glance. */
const FEW = 3;
const MANY = 120;
/** A step about something the sentence names is for it, whatever an AI makes of it. */
function namesIt(step: string, doneWhen: string): boolean {
  const things = thingsIn(doneWhen);
  return thingsIn(step).some((t) => things.includes(t));
}

export function registerServes(handle: PartHandle, host: PartHost): void {
  const { index } = host;
  const kept = new KeptFile<Record<string, Kept>>(() => path.join(host.dataDir, 'serves', `${host.libraryKey()}.json`), (v) => {
    const out: Record<string, Kept> = {};
    for (const [k, x] of Object.entries((v ?? {}) as Record<string, Kept>)) if (x && typeof x === 'object') out[k] = { as: String(x.as ?? ''), most: x.most === true, ok: strings(x.ok), marks: Array.isArray(x.marks) ? x.marks.filter((m) => typeof m?.key === 'string' && typeof m.why === 'string') : [] };
    return out;
  });
  let asking: AbortController | null = null;

  handle('serves:look', async (rel): Promise<Strays> => {
    const meta = typeof rel === 'string' && !isPrivatePath(rel) ? index.get(rel) : undefined;
    const done = doneWhenOf(meta?.props);
    if (!meta || !done) return { marks: [], of: 0 };
    const project = meta.path;
    const mine = host.tasks().tasks.filter((t) => t.project === project && !t.done && !t.someday && !t.reminder);
    const may = new Set(host.aiMayRead([...new Set([project, ...mine.map((t) => t.path)])], 'usual'));
    if (!may.has(project)) throw new Error('This project is kept from the AI, so it can’t be asked about it.');
    const steps = mine.filter((t) => may.has(t.path)).map((t) => ({ path: t.path, line: t.line, words: plainText(itsWords(t.words)).trim() })).filter((s) => s.words)
      .sort((a, b) => Number(b.path === project) - Number(a.path === project) || a.path.localeCompare(b.path) || a.line - b.line).slice(0, MANY);
    if (steps.length < FEW) return { marks: [], of: steps.length };
    const as = createHash('sha256').update([done, ...steps.map((s) => stepKey(s.words)).sort()].join('\n')).digest('hex').slice(0, 24);
    let was: Kept | undefined = (await kept.read())[project];
    if (was?.as !== as) {
      asking?.abort();
      const signal = (asking = new AbortController()).signal;
      const name = meta.label || meta.title;
      const read = async (words: string[]) => {
        for (const again of [false, true]) {
          const ask = servesAsk(name, done, words, again);
          const got = readServes(await host.askAi({ system: servesSystem, words: ask, signal, maxTokens: 900, of: [...new Set([project, ...steps.map((s) => s.path)])], job: 'usual' }), ask, words.length);
          if (got) return got.filter((m) => !namesIt(words[m.at], done));
        }
        throw new Error('What the AI said couldn’t be read. Ask it again.');
      };
      const words = steps.map((s) => s.words);
      // Read once more from the other end: a step it only happens to point at is not pointed at twice.
      const one = await read(words);
      const found = one.length ? bothSay(one, (await read(words.toReversed())).map((m) => ({ at: words.length - 1 - m.at }))) : one;
      const most = tooMany(found.length, steps.length);
      was = { as, most, marks: most ? [] : firstFive(found).map((f) => ({ key: stepKey(steps[f.at].words), why: f.why })), ok: was?.ok ?? [] };
      const now = was;
      await kept.change((k) => ({ ...k, [project]: { ...now, ok: k[project]?.ok ?? [] } }));
    }
    const { marks, ok, most } = was;
    return {
      of: steps.length,
      ...(most && { most: true as const }),
      marks: marks.flatMap((m) => {
        const s = ok.includes(m.key) ? undefined : steps.find((x) => stepKey(x.words) === m.key);
        return s ? [{ ...m, ...s, raw: (index.content(s.path) ?? '').split(/\r?\n/)[s.line] ?? '' }] : [];
      }),
    };
  });
  handle('serves:stop', () => asking?.abort());
  /** It belongs, or doesn't after all (`back`). */
  handle('serves:belongs', async (rel, key, back): Promise<void> => {
    if (typeof rel !== 'string' || typeof key !== 'string') return;
    await kept.change((k) => (k[rel] ? { ...k, [rel]: { ...k[rel], ok: [...k[rel].ok.filter((x) => x !== key), ...(back ? [] : [key])].slice(-200) } } : k));
  });
}
