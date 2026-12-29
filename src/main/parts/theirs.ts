// What the notes know of somebody about to be written to, and a message to them kept until a better moment: a note of its
// own with the words in it and a reminder at the top. Private notes, templates and notes left out are never read for it.

import { isEmailProps, mailOf, namesIn } from '../../shared/email-note';
import { isIsoDay, isoOf } from '../../shared/hub';
import { linesOf } from '../../shared/line-story';
import { isMeetingNote, notePeople } from '../../shared/meetings';
import { isPrivatePath } from '../../shared/private';
import { isPersonNote } from '../../shared/tasks';
import { asLike, putLike } from '../../shared/theirs/likes';
import { keptMessage } from '../../shared/theirs/message';
import { theirsOf, type CalendarDay, type Read, type Theirs } from '../../shared/theirs/reader';
import { frontOf } from '../../shared/page-back';
import { recordDay } from './carry';
import type { PartHandle, PartHost } from './host';
import { LineStories } from './story-lines';

const TIMED = /\b(?:leave|away|back|holidays?|off|overseas|vacation|office)\b/i;
const text = (v: unknown, most: number): string => (typeof v === 'string' ? v.slice(0, most) : '');

export function registerTheirs(handle: PartHandle, host: PartHost): void {
  const { index } = host;
  const stories = new LineStories(host.recovery);

  function notes(who: string): Read[] {
    const first = who.split(/\s+/)[0];
    const mine = host.me()?.toLowerCase() ?? '';
    return index.allMeta().flatMap((m): Read[] => {
      if (!/\.md$/i.test(m.path) || isPrivatePath(m.path) || index.isExcluded(m.path) || host.isTemplate(m.path)) return [];
      const text = index.content(m.path);
      const title = m.label || m.title;
      const person = isPersonNote(m.path, m.props);
      const letter = isEmailProps(m.props);
      const mail = letter ? mailOf(m.props) : null;
      if (text === undefined || !(text.includes(first) || (person && title.toLowerCase() === who.toLowerCase()) || (!!mail && mail.from.includes(first)))) return [];
      const sent = !!mail && !!mine && mail.from.toLowerCase().includes(mine);
      const kept = mail?.day ?? recordDay(m) ?? (isIsoDay(String(m.props.date ?? '').slice(0, 10)) ? String(m.props.date).slice(0, 10) : null);
      const meeting = !letter && isMeetingNote(m.path, m.props);
      return [{
        path: m.path, title, text, props: m.props, ...(sent && { sent: true as const }),
        is: person ? 'person' : letter ? 'letter' : meeting ? 'meeting' : kept ? 'day' : 'note',
        people: mail ? namesIn(sent ? mail.to : mail.from) : meeting ? notePeople(text, m.props) : [],
        day: kept ?? isoOf(Math.min(m.mtime, m.born ?? m.mtime)), changed: isoOf(m.mtime),
      }];
    });
  }

  handle('theirs:of', async (raw, days): Promise<Theirs | null> => {
    const who = text(raw, 80).trim();
    if (!who || !host.root()) return null;
    const of = notes(who);
    // A line on their own page has no day of its own: its earlier copies say when it was written.
    const since = new Map<string, string>();
    for (const n of of) {
      if (n.is !== 'person' || n.title.toLowerCase() !== who.toLowerCase() || n.day === n.changed || !TIMED.test(n.text)) continue;
      const told = await stories.of(n.path, n.text, { text: n.text, at: index.get(n.path)?.mtime ?? 0 }).catch(() => null);
      told?.of.forEach((s, i) => s && !s.before && since.set(`${n.path}\n${i}`, isoOf(s.changes.findLast((c) => c.kind === 'words')?.at ?? s.since)));
    }
    const calendar = (Array.isArray(days) ? days : []).slice(0, 500).flatMap((d: Partial<CalendarDay>) => (typeof d?.title === 'string' && isIsoDay(d.from) && isIsoDay(d.to) ? [{ title: d.title, from: d.from, to: d.to }] : []));
    const view = host.tasks();
    const known = [...new Set([...index.allMeta().filter((m) => isPersonNote(m.path, m.props) && !isPrivatePath(m.path)).map((m) => m.label || m.title), ...view.known])];
    return theirsOf(of, who, { today: isoOf(Date.now()), me: host.me(), known, calendar, since: (p, line) => since.get(`${p}\n${line}`) ?? null });
  });

  /** A message kept until a day and a time. Gives back the note it is in. */
  handle('theirs:keep', async (letter, at, folder): Promise<{ path: string; text: string }> => {
    const l = (letter ?? {}) as { who?: unknown; subject?: unknown; words?: unknown };
    const who = text(l.who, 80).trim();
    const words = text(l.words, 200_000);
    if (!who || !words.trim() || typeof at !== 'number' || !Number.isFinite(at)) throw new Error('There was nothing to keep.');
    await host.mayWrite();
    const made = keptMessage({ who, subject: text(l.subject, 200), words }, at);
    const path = await host.freePath(text(folder, 400), made.name);
    await host.write(path, made.text);
    return { path, text: made.text };
  });
  /** Takes back a note made here, or a line put in one, when nobody has touched it since. */
  handle('theirs:unkeep', async (raw, was): Promise<boolean> => {
    const p = text(raw, 1000);
    const now = isPrivatePath(p) ? undefined : index.content(p);
    if (now === undefined || typeof was !== 'string') return false;
    if (now === was) return await host.remove(p), true;
    const lines = now.split('\n');
    const i = was.includes('\n') ? -1 : lines.lastIndexOf(was);
    if (i < 0) return false;
    lines.splice(i, 1);
    await host.write(p, lines.join('\n'));
    return true;
  });

  /** What somebody likes, put on their own page under its heading. */
  handle('theirs:like', async (raw, words): Promise<{ path: string; line: string } | null> => {
    const who = text(raw, 80).trim();
    const m = index.allMeta().find((x) => isPersonNote(x.path, x.props) && !isPrivatePath(x.path) && (x.label || x.title).toLowerCase() === who.toLowerCase());
    if (!m || !text(words, 400).trim()) return null;
    await host.mayWrite();
    const was = index.content(m.path) ?? '';
    const line = asLike(text(words, 400), m.label || m.title);
    if (linesOf(was).includes(line)) return null;
    await host.write(m.path, putLike(frontOf(was), line));
    return { path: m.path, line };
  });
}
