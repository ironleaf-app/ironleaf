// Empty your head: the lines somebody typed, put where they go. Each note is written once however many lines go in it, and
// Undo takes all of it back: a note as it was, or, where it was changed since, only the lines that were put in.

import { groupHead, groupWords, headAsk, headSystem, readHead, putWords, sizeOf, withLines, type HeadHomes, type HeadItem } from '../../shared/head';
import { formatDate } from '../../shared/dates';
import { isoOf } from '../../shared/hub';
import { INBOX_NOTE } from '../../shared/inbox';
import { kindOf } from '../../shared/lists';
import { isPrivatePath } from '../../shared/private';
import type { PartHandle, PartHost } from './host';

export interface PutAway {
  id: string;
  words: string;
  places: { path: string; name: string; n: number }[];
}
interface Done {
  path: string;
  before: string | null;
  after: string;
}
const KEEP = 20;

/** `now` without the lines that were put in, wherever they stand now. */
export function takenBack(now: string, before: string, after: string): string {
  const count = (t: string) => {
    const n = new Map<string, number>();
    for (const l of t.split('\n')) n.set(l, (n.get(l) ?? 0) + 1);
    return n;
  };
  const was = count(before);
  const added = new Map([...count(after)].flatMap(([l, n]) => (l.trim() && n > (was.get(l) ?? 0) ? [[l, n - (was.get(l) ?? 0)] as const] : [])));
  return now.split('\n').filter((l) => {
    const n = added.get(l) ?? 0;
    if (n) added.set(l, n - 1);
    return !n;
  }).join('\n');
}

export function registerHead(handle: PartHandle, host: PartHost): void {
  const done = new Map<string, Done[]>();
  let last = 0;

  const homes = (): HeadHomes => {
    const open = host.index.allMeta().filter((m) => !isPrivatePath(m.path) && !host.index.isExcluded(m.path) && !host.isTemplate(m.path));
    const named = (name: string) => open.filter((m) => m.title.toLowerCase() === name).sort((a, b) => a.path.split('/').length - b.path.split('/').length || b.mtime - a.mtime)[0]?.path;
    const lists = open.filter((m) => String(m.props.type ?? '').toLowerCase() === 'list');
    const shopping = lists.filter((m) => kindOf(m.props.kind) === 'Shopping').sort((a, b) => b.mtime - a.mtime)[0]?.path;
    const beside = lists[0]?.path.split('/').slice(0, -1).join('/');
    const day = host.dayPlace();
    return {
      day: day === 'inbox' ? INBOX_NOTE : host.dayPath(),
      dayIs: day,
      ideas: named('ideas') ?? 'Ideas.md',
      questions: named('questions') ?? 'Questions.md',
      shopping: shopping ?? named('shopping') ?? named('shopping list') ?? `${beside ?? 'Lists'}/Shopping.md`,
    };
  };

  handle('head:homes', homes);
  let asking: AbortController | null = null;
  handle('head:check', async (raw) => {
    const lines = (Array.isArray(raw) ? raw : []).flatMap((l): { line: number; text: string }[] => (l && typeof l.line === 'number' && typeof l.text === 'string' && l.text.trim() ? [{ line: l.line, text: l.text.slice(0, 600) }] : [])).slice(0, 200);
    if (!lines.length) return {};
    asking?.abort();
    const mine = (asking = new AbortController());
    for (let tries = 0; ; tries++) {
      const said = readHead(await host.askAi({ system: headSystem(), words: headAsk(lines, new Date(), tries > 0), signal: mine.signal, maxTokens: Math.min(8000, 600 + lines.length * 60) }), lines);
      if (said) return said;
      if (tries) throw new Error('The AI’s answer couldn’t be used, so nothing was changed.');
    }
  });
  handle('head:stop', () => asking?.abort());
  handle('head:put', async (raw): Promise<PutAway> => {
    await host.mayWrite();
    const items = (Array.isArray(raw) ? raw : []).filter((i): i is HeadItem => !!i && typeof i.words === 'string' && !!i.words.trim()).slice(0, 500);
    if (!items.length) throw new Error('There is nothing to put away yet.');
    const where = homes();
    const date = new Date();
    const now = { date, iso: isoOf(date), time: formatDate('HH:mm', date) };
    const did: Done[] = [];
    const groups = groupHead(items, where);
    try {
      for (const g of groups) {
        const rel = g.where.path;
        if (isPrivatePath(rel)) throw new Error('Private notes stay private: nothing is put into them from here.');
        // Today's note is begun from its template, as opening it does.
        if (rel === where.day && where.dayIs === 'daily' && host.index.content(rel) === undefined) await host.dayNote();
        const before = host.index.content(rel) ?? null;
        const after = withLines(before, g, where, now);
        if (after === before) continue;
        await host.write(rel, after);
        did.push({ path: rel, before, after });
      }
    } catch (e) {
      // All of it or none of it: what was typed is still on the page.
      await back(did);
      throw e;
    }
    const id = `${Date.now()}-${++last}`;
    done.set(id, did);
    for (const old of [...done.keys()].slice(0, -KEEP)) done.delete(old);
    return { id, words: `Put away: ${putWords(groups)}.`, places: groups.map((g) => ({ path: g.where.path, name: groupWords(g, where), n: sizeOf(g) })) };
  });
  const back = async (did: readonly Done[]) => {
    for (const d of [...did].reverse()) {
      const now = host.index.content(d.path);
      if (now === undefined) continue;
      if (now === d.after) await (d.before === null ? host.remove(d.path) : host.write(d.path, d.before));
      else await host.write(d.path, takenBack(now, d.before ?? '', d.after));
    }
  };
  handle('head:undo', async (id) => {
    const did = done.get(String(id));
    if (!did) throw new Error('That can’t be taken back any more.');
    done.delete(String(id));
    await back(did);
  });
}
