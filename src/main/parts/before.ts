// Before it goes: what the notes know that a page's reader would ask, and the one press that has the AI read it as they
// will. What is found is only ever given back to be shown: nothing is written from here but a copy that was asked for.

import { answerAsk, answerSystem, readAnswers } from '../../shared/answers';
import { asLine, closerAsk, closerSystem, HERE, likelyIn, readCloser, type Reads } from '../../shared/before/closer';
import { sentTo, whatIs } from '../../shared/before/people';
import { mailOf } from '../../shared/email-note';
import { readPage } from '../../shared/before/read';
import { readShorter, shorterAsks, shorterSystem, type Cut } from '../../shared/before/shorter';
import type { BackHit, BeforeAsk, BeforeCloser, BeforeKnows, BeforePage } from '../../shared/before/types';
import { isoOf } from '../../shared/hub';
import { namedIn } from '../../shared/named';
import { backOf, frontOf } from '../../shared/page-back';
import { isPrivatePath } from '../../shared/private';
import { itsWords, isPersonNote } from '../../shared/tasks';
import type { NoteMeta } from '../../shared/types';
import { projectOfNote } from '../one-task';
import { recordDay } from './carry';
import { saysAgain } from '../../shared/readers/own';
import type { PartHandle, PartHost } from './host';

const readIn = (raw: unknown): BeforePage | null => {
  const p = raw as BeforePage | null;
  if (!p || typeof p.path !== 'string' || typeof p.title !== 'string' || typeof p.text !== 'string' || p.text.length > 400_000 || isPrivatePath(p.path)) return null;
  return { path: p.path, title: p.title, text: p.text, who: typeof p.who === 'string' ? p.who.slice(0, 80) : p.who === null ? null : undefined };
};

export function registerBefore(handle: PartHandle, host: PartHost): void {
  const { index } = host;
  let asking: AbortController | null = null;
  const start = (): AbortSignal => (asking?.abort(), (asking = new AbortController()).signal);
  const readable = (m: NoteMeta): boolean => /\.md$/i.test(m.path) && !isPrivatePath(m.path) && !index.isExcluded(m.path) && !host.isTemplate(m.path);
  const nameOf = (m: NoteMeta): string => m.label || m.title;

  function know(p: BeforePage): BeforeKnows {
    const view = host.tasks();
    const today = isoOf(Date.now());
    const me = host.me();
    const page = readPage(p.text);
    const persons = index.allMeta().filter((m) => readable(m) && isPersonNote(m.path, m.props));
    const known = [...new Set([...persons.map(nameOf), ...view.known])].filter((n) => n.toLowerCase() !== me?.toLowerCase()).toSorted((a, b) => a.localeCompare(b, 'en-AU'));
    const said = p.who !== undefined ? p.who : sentTo(mailOf(index.get(p.path)?.props).to)[0] ?? (saysAgain(index.get(p.path)?.props) ? sentTo(index.get(p.path)?.props?.for)[0] : undefined) ?? page.greets;
    const reader = said ? namedIn(`To ${said}`, known, me)[0] ?? said : null;
    return {
      today, me, reader, known, letter: !p.path || !!page.greets,
      people: persons.map((m) => ({ name: nameOf(m), is: whatIs(m.props) })),
      jobs: view.tasks.filter((t) => !t.done && !!t.due && t.due >= today && !isPrivatePath(t.path)).slice(0, 600).map((t) => ({ words: itsWords(t.text), due: t.due! })),
    };
  }
  /** Backs with every one of these words on them. The rest of Find is only given fronts, so a back is never mistaken for one. */
  handle('before:backs', (raw): BackHit[] => {
    const words = typeof raw === 'string' ? raw.slice(0, 300).toLowerCase().split(/[\s"“”]+/).filter(Boolean) : [];
    if (!words.length) return [];
    return index.backs().flatMap((p): BackHit[] => {
      const back = backOf(p.whole) ?? '';
      const low = back.toLowerCase();
      if (!words.every((w) => low.includes(w))) return [];
      const lines = back.split('\n').filter((l) => words.some((w) => l.toLowerCase().includes(w))).slice(0, 3);
      return [{ path: p.path, title: p.title, lines }];
    }).toSorted((a, b) => a.title.localeCompare(b.title, 'en-AU') || (a.path < b.path ? -1 : 1)).slice(0, 40);
  });
  handle('before:know', (raw): BeforeKnows | null => { const p = readIn(raw); return p && know(p); });

  /** Every note the AI may read, with only its front: what is on the back of one is never put on another. */
  function notesFor(p: BeforePage): Reads[] {
    const all = index.allMeta().filter((m) => readable(m) && m.path !== p.path);
    const may = new Set(host.aiMayRead(all.map((m) => m.path)));
    const rels = index.relations();
    const project = p.path ? projectOfNote(index, p.path, rels) : null;
    return all.flatMap((m): Reads[] => {
      const text = may.has(m.path) ? index.content(m.path) : undefined;
      return text === undefined ? [] : [{ path: m.path, title: nameOf(m), day: recordDay(m) ?? isoOf(m.mtime), text: frontOf(text), near: !!project && projectOfNote(index, m.path, rels) === project }];
    }).toSorted((a, b) => (a.path < b.path ? -1 : 1));
  }
  const mayRead = (p: BeforePage): string[] => {
    if (!p.path) return [];
    if (!host.aiMayRead([p.path]).length) throw new Error('This note is kept from the AI you chose, so it can’t read it.');
    return [p.path];
  };

  handle('before:closer', async (raw): Promise<BeforeCloser> => {
    const p = readIn(raw);
    if (!p) return { first: null, asks: [] };
    const signal = start();
    const of = mayRead(p);
    const page = readPage(p.text);
    const k = know(p);
    const said = await host.askAi({ system: closerSystem, words: closerAsk(page, { title: p.title, reader: k.reader, is: k.people.find((x) => x.name === k.reader)?.is, letter: k.letter }), signal, maxTokens: 900, of });
    const { first, asks } = readCloser(said, page);
    if (!asks.length) return { first, asks: [] };
    const { asked, likely } = likelyIn(asks, page, notesFor(p), k.known, k.today);
    const ask = answerAsk(asked, likely);
    const got = ask.asked.length
      ? readAnswers(await host.askAi({ system: answerSystem, words: ask.ask, signal, maxTokens: 300, of: [...new Set([...of, ...ask.lines.map((l) => l.path).filter((x) => x !== HERE)])] }), ask, likely)
      : new Map<string, never>();
    return {
      first,
      asks: asks.flatMap((a, i): BeforeAsk[] => {
        const by = got.get(String(i));
        // The page says it already.
        if (by?.path === HERE) return [];
        return [{ ...a, answer: by ? { path: by.path, title: by.title, day: by.day, line: by.line, words: by.words, put: asLine(by.words) } : null }];
      }),
    };
  });

  handle('before:shorter', async (raw): Promise<Cut[]> => {
    const p = readIn(raw);
    if (!p) return [];
    const signal = start();
    const of = mayRead(p);
    const page = readPage(p.text);
    const out: Cut[] = [];
    for (const words of shorterAsks(page, { title: p.title, reader: know(p).reader })) out.push(...readShorter(await host.askAi({ system: shorterSystem, words, signal, maxTokens: 4000, of }), page));
    return out;
  });
  handle('before:stop', () => asking?.abort());

  /** A page made from another, beside it. */
  handle('before:copy', async (raw, name): Promise<string | null> => {
    const p = readIn(raw);
    if (!p?.path || typeof name !== 'string' || !name.trim()) return null;
    await host.mayWrite();
    const at = await host.freePath(p.path.includes('/') ? p.path.slice(0, p.path.lastIndexOf('/')) : '', name.trim().slice(0, 120));
    await host.write(at, p.text);
    return at;
  });
}
