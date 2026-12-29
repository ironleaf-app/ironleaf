// Empty your head: the lines somebody typed, put where they go. Each note is written once however many lines go in it, and
// Undo takes all of it back: a note as it was, or, where it was changed since, only the lines that were put in.

import { groupHead, groupWords, headAsk, headSystem, readHead, putWords, sizeOf, withLines, type HeadHomes, type HeadItem } from '../../shared/head';
import { formatDate } from '../../shared/dates';
import { isoOf } from '../../shared/hub';
import { INBOX_FOLDER, INBOX_NOTE } from '../../shared/inbox';
import { kindOf } from '../../shared/lists';
import { cardText } from '../../shared/people';
import { isPrivatePath } from '../../shared/private';
import { withFacts, type PictureFact } from '../../shared/photo/what';
import { joinNames } from '../../shared/words';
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
  /** `keep`: words the lines were taken out of, kept whole as a note of their own first. `label`: what the label in a
   *  picture says, for the page of the thing it is on, or a page of its own. */
  handle('head:put', async (raw, keep, label): Promise<PutAway> => {
    await host.mayWrite();
    const all = (Array.isArray(raw) ? raw : []).filter((i): i is HeadItem => !!i && typeof i.words === 'string' && !!i.words.trim()).slice(0, 500);
    const whole = keep as { title?: unknown; text?: unknown } | undefined;
    const kept = typeof whole?.text === 'string' && whole.text.trim() ? { title: String(whole.title ?? '').trim() || 'Pasted words', text: whole.text } : null;
    const on = label as { path?: unknown; title?: unknown; picture: string; facts: PictureFact[] } | undefined;
    if (!all.length && !kept && !on?.facts?.length) throw new Error('There is nothing to put away yet.');
    let items = all.filter((i) => !i.card);
    const where = homes();
    const date = new Date();
    const now = { date, iso: isoOf(date), time: formatDate('HH:mm', date) };
    const did: Done[] = [];
    let groups = groupHead(items, where);
    const more: PutAway['places'] = [];
    try {
      if (kept) {
        const rel = await host.freePath(INBOX_FOLDER, kept.title);
        await host.write(rel, kept.text);
        did.push({ path: rel, before: null, after: kept.text });
        const title = rel.split('/').pop()!.replace(/\.md$/i, '');
        more.push({ path: rel, name: title, n: 1 });
        items = items.map((i) => ({ ...i, from: { ...i.from, title } }));
        groups = groupHead(items, where);
      }
      if (on?.facts?.length) {
        if (typeof on.path === 'string' && isPrivatePath(on.path)) throw new Error('Private notes stay private: nothing is put into them from here.');
        const before = typeof on.path === 'string' ? host.index.content(on.path) : undefined;
        if (typeof on.path === 'string' && before === undefined) throw new Error('That page isn’t there any more.');
        const rel = typeof on.path === 'string' ? on.path : await host.freePath(INBOX_FOLDER, String(on.title ?? '').trim() || 'What the label says');
        const after = withFacts(before ?? `# ${rel.split('/').pop()!.replace(/\.md$/i, '')}\n`, String(on.picture), on.facts);
        await host.write(rel, after);
        did.push({ path: rel, before: before ?? null, after });
        more.push({ path: rel, name: rel.split('/').pop()!.replace(/\.md$/i, ''), n: on.facts.length });
      }
      for (const { card, from } of all) {
        if (!card?.name) continue;
        const rel = await host.freePath('People', card.name);
        const said = [card.phone && `- Phone: ${card.phone}`, (from ?? (kept && { title: more[0].name })) && `- From [[${from?.title ?? more[0].name}]]`].filter(Boolean).join('\n');
        const text = cardText({ name: card.name, type: 'person', ...(card.email && { email: card.email }) }).replace('## About\n', `## About\n\n${said}\n`).replace(/\n{3,}/g, '\n\n');
        await host.write(rel, text);
        did.push({ path: rel, before: null, after: text });
        more.push({ path: rel, name: card.name, n: 1 });
      }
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
    if (on) return { id, words: `Written on ${more[0].name}.`, places: more };
    const cards = more.slice(kept ? 1 : 0);
    const words = [...(groups.length ? [putWords(groups)] : []), ...(cards.length ? [`${cards.length === 1 ? 'a page' : 'pages'} for ${joinNames(cards.map((c) => c.name))}`] : [])];
    return { id, words: words.length ? `Put away: ${words.join(', and ')}.` : 'Kept as a note in your Inbox.', places: [...groups.map((g) => ({ path: g.where.path, name: groupWords(g, where), n: sizeOf(g) })), ...more] };
  });
  const back = async (did: readonly Done[]) => {
    for (const d of [...did].reverse()) {
      const now = host.index.content(d.path);
      if (now === undefined || now === d.before) continue;
      if (now === d.after) await (d.before === null ? host.remove(d.path) : host.write(d.path, d.before));
      else await host.write(d.path, takenBack(now, d.before ?? '', d.after));
    }
  };
  handle('head:undo', async (id) => {
    const did = done.get(String(id));
    if (!did) throw new Error('That can’t be taken back any more.');
    // One of them changed on the disk this moment is read again first; until all of it is back, Undo stands.
    await back(did).catch(() => new Promise((r) => setTimeout(r, 700)).then(() => back(did)));
    done.delete(String(id));
  });
}
