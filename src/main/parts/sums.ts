// Working numbers, on the side that reads and writes files. Which notes have any is known from the words the index already
// holds, kept in a small map and looked at again only where a note has changed; nothing is read from disk for it. Notes that
// aren't open are written here, once, through the guarded write, and only where the number is still the one that was seen.

import { namesIn } from '../../shared/expression';
import { changesFor } from '../../shared/sum-tables';
import { mayWork, readNote, readSheet, standsAs, type NumberText, type Sheet } from '../../shared/sums';
import { readNumber } from '../../shared/number-look';
import type { NamedNumber, Near, NoteSet, NumberSet, Written } from '../../shared/sums-api';
import type { PartHandle, PartHost } from './host';

/** The most notes one number is followed through. */
const MOST = 400;
const KEPT = 30;

export function registerSums(handle: PartHandle, host: PartHost): void {
  const { index } = host;
  const known = new Map<string, { content: string; sheet: Sheet | null }>();
  let at = -1;
  let root: string | null = null;
  /** The notes with working numbers in them, and which others each one asks. */
  let asks = new Map<string, Set<string>>();
  const targets = (s: Sheet) => new Set(s.marks.flatMap((m) => (m.tree ? namesIn(m.tree).flatMap((n) => (n.note === undefined ? [] : [n.note])) : [])));

  const fresh = () => {
    if (root !== host.root()) {
      known.clear();
      at = -1;
      root = host.root();
    }
    if (at === index.generation()) return;
    at = index.generation();
    const here = new Set<string>();
    for (const { path } of index.allMeta()) {
      here.add(path);
      const content = index.content(path) ?? '';
      if (known.get(path)?.content !== content) known.set(path, { content, sheet: content.includes('<!--') && mayWork(content) ? readSheet(content, path) : null });
    }
    asks = new Map();
    for (const [path, { sheet }] of known) {
      if (!here.has(path)) known.delete(path);
      else if (sheet) asks.set(path, new Set([...targets(sheet)].flatMap((t) => index.resolve(t, path) ?? [])));
    }
  };

  /** The sheets a note's numbers stand on or are used by, near and far. `extra` are notes its unsaved words name. */
  handle('sums:near', (path, extra): Near => {
    fresh();
    const usedBy = new Map<string, string[]>();
    for (const [p, to] of asks) for (const t of to) usedBy.set(t, [...(usedBy.get(t) ?? []), p]);
    const from = String(path);
    const seen = new Set([from]);
    const queue = [from, ...(Array.isArray(extra) ? extra.map(String) : [])];
    while (queue.length && seen.size < MOST) {
      const p = queue.shift()!;
      seen.add(p);
      for (const next of [...(asks.get(p) ?? []), ...(usedBy.get(p) ?? [])]) if (!seen.has(next)) queue.push(next);
    }
    return [...seen].flatMap((p) => known.get(p)?.sheet ?? []);
  });

  /** Named numbers anywhere, for a sum that asks another note. */
  handle('sums:named', (): NamedNumber[] => {
    fresh();
    return [...asks.keys()].flatMap((path) => known.get(path)!.sheet!.marks.flatMap((m) => (m.name ? [{ path, title: index.get(path)?.title ?? path, name: m.name, written: m.written }] : []))).slice(0, 2000);
  });

  const batches = new Map<string, NoteSet[]>();
  let made = 0;
  const write = async (sets: NoteSet[]): Promise<Written> => {
    const id = `sums-${++made}`;
    const did: NoteSet[] = [];
    const left: Written['left'] = [];
    for (const { path, numbers } of sets) {
      try {
        const text = index.content(path);
        if (text === undefined) throw new Error('It is no longer there.');
        const sheet = readSheet(text, path);
        if (numbers.some((n) => !standsAs(sheet.marks[n.i], n.was))) throw new Error('It has been changed since.');
        await host.write(path, changesFor(text, sheet, new Map(numbers.map((n) => [n.i, n.now]))).text);
        did.push({ path, numbers });
      } catch (e) {
        left.push({ path, why: e instanceof Error ? e.message : 'It couldn’t be written.' });
      }
    }
    batches.set(id, did);
    while (batches.size > KEPT) batches.delete(batches.keys().next().value!);
    return { id, done: did.map((d) => d.path), left };
  };
  handle('sums:write', (sets) => write(asSets(sets)));
  handle('sums:back', async (id): Promise<Written> => {
    const did = batches.get(String(id)) ?? [];
    batches.delete(String(id));
    return write(did.map((d) => ({ path: d.path, numbers: d.numbers.map((n) => ({ i: n.i, was: n.now, now: n.was })) })));
  });
}

/** Only what the window can mean: a note, and numbers by their place in it. */
function asSets(v: unknown): NoteSet[] {
  if (!Array.isArray(v)) return [];
  const number = (t: Partial<NumberText> | undefined): t is NumberText => typeof t?.text === 'string' && !!readNumber(t.text) && (t.note === undefined || (typeof t.note === 'string' && !/\n|-->|<!--/.test(t.note) && !!readNote(t.note)));
  return v.slice(0, MOST).flatMap((x: Partial<NoteSet> | null) => {
    const numbers = Array.isArray(x?.numbers) ? x.numbers.filter((n: Partial<NumberSet> | null): n is NumberSet => Number.isInteger(n?.i) && number(n?.was) && number(n?.now)) : [];
    return typeof x?.path === 'string' && numbers.length ? [{ path: x.path, numbers }] : [];
  });
}
