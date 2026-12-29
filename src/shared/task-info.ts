// Whose a task is, its clean title and the group its day puts it in, read one way by every page and by what is noticed in
// the background. Pure.

import { isPerson, ownerOf, readDay } from './today';
import { extractAtMentions, isKnownOwner, leadOwner, isOwnText, isStaleOffset } from './today-count';
import { taskTail } from './task-tail';

export type PlanGroup = 'late' | 'today' | 'week' | 'later' | 'earlier' | 'stale' | 'none';

const groupOf = (offset: number | null, done: boolean): PlanGroup => (offset === null ? 'none' : offset < 0 ? (done ? 'earlier' : isStaleOffset(offset) ? 'stale' : 'late') : offset === 0 ? 'today' : offset <= 7 ? 'week' : 'later');
const dateOfIso = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };

/** A task's title and owner, split as Today splits a project step (29 Oct 2026, ITEMS 3): "Post on Facebook (5 min)
 *  — Jesse Arlow" is the post, with Jesse as its owner. The tail after its dash is read through ownerOf, so
 *  "from [[a note]] — Mia" is Mia's and a day written there ("— Fri 23 Oct") is its day, not a person. */
export function splitTaskOwner(words: string, now: Date): { title: string; owner?: string; when?: string } {
  const tail = taskTail(words);
  if (!tail) {
    const at = extractAtMentions(words);
    return {
      title: at.title,
      ...(at.mentions[0] ? { owner: at.mentions[0] } : {}),
    };
  }
  const head = extractAtMentions(words.slice(0, tail.index).trim());
  let who: string | undefined;
  let when: string | undefined;
  const others: string[] = [];
  for (const part of tail[1].split(/\s+·\s+/)) {
    const by = /^by\s+(.+)$/i.exec(part.trim());
    if (by && when === undefined) when = by[1].trim();
    else if (part.trim()) others.push(part.trim());
  }
  if (others.length) who = others.join(' · ');
  const split = ownerOf(who, when, now);
  const owner = split.who ?? head.mentions[0];
  return {
    title: head.title,
    ...(owner ? { owner } : {}),
    ...(split.when ? { when: split.when } : {}),
  };
}

export interface TaskInfo { title: string; owner?: string; owners: string[]; ownership: 'mine' | 'others'; offset: number | null; group: PlanGroup }

/** A task's words cleaned for reading (Tasks' own cleaning, in one place): tags out, links as their names,
 *  Markdown marks left out. The Tasks page and the left side's badge read a task through this and taskInfo
 *  together, so their counts of late can never be two readings (sweep 001/008: 15 beside 16). */
export function cleanTaskWords(words: string): string {
  // Plain words skip the patterns (t102, 9 Nov 2026): with no tag, link, mark or doubled space, trimming
  // is the whole job — the same string the patterns below would leave.
  if (!/[#\[(*_`~=]/.test(words) && !/\s{2}/.test(words)) return words.trim();
  const plain = (s: string) =>
    s
      .replace(/!?\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
      .replace(/!?\[\[([^\]|#]+)(?:#[^\]]*)?\]\]/g, (_m, t: string) => t.split('/').pop() ?? t)
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/(\*\*|__|==|~~|`)(.+?)\1/g, '$2')
      .replace(/(^|[\s(“"'])\*(?=\S)([^*]+?)(?<=\S)\*(?=$|[\s).,;:!?”"'])/g, '$1$2')
      .replace(/\s{2,}/g, ' ')
      .trim();
  return plain(words.replace(/(^|\s)#[\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*/gu, '$1')) || plain(words);
}

/** Tasks read the Today's way, in order: whose each is and which group its day puts it in. */
export function taskInfos(tasks: readonly { words: string; due: string | null; done: boolean; people?: string[] }[], me: string | null, todayIso: string, known?: readonly string[] | null): TaskInfo[] {
  const now = dateOfIso(todayIso);
  // One known-people memo for the list (t102, 9 Nov 2026): the same tails asked down thousands of tasks.
  const memo = new Map<string, boolean>();
  return tasks.map((t) => taskInfo({ words: cleanTaskWords(t.words), due: t.due, done: t.done, people: t.people ?? [] }, me, now, known, memo));
}

/** One task read the way Today reads it (isOwnText, readDay): whose it is, its clean title, and its group.
 *  Whose is the words alone (5 Nov 2026, one counting query: linking to a person never made it theirs, so
 *  Tasks and Today disagreed by twenty; people links stay for display, never for ownership) — except with
 *  `known`, where a tail naming a stranger is a mention, never debt, and a linked known person stays linked
 *  (5 Nov 2026, u3 moving-in: the one owner confidence; a link to someone known is deliberate). Its day is its
 *  written due day, else the day ownerOf found in its tail. A done task whose day went by is earlier, never
 *  late (dates that went by are not late work, as on Today). */
export function taskInfo(t: { words: string; due: string | null; done: boolean; people?: string[] }, me: string | null, now: Date, known?: readonly string[] | null, memo?: Map<string, boolean>): TaskInfo {
  const split = splitTaskOwner(t.words, now);
  const atMentions = extractAtMentions(t.words).mentions;
  const tailOwner = split.owner && (atMentions.includes(split.owner) || !known || isPerson(split.owner, me ?? undefined) || isKnownOwner(split.owner, known, memo)) ? split.owner : undefined;
  const owners = [...new Set([tailOwner, ...atMentions, tailOwner || atMentions.length ? undefined : leadOwner(t.words, known, memo), ...(t.people ?? [])].filter((x): x is string => !!x?.trim()).map((x) => x.trim()))];
  const linkedKnown = !!known && owners.some((n) => !isPerson(n, me ?? undefined) && isKnownOwner(n, known, memo));
  const ownership: 'mine' | 'others' = !isOwnText(t.words, me, now, known, memo) || linkedKnown ? 'others' : 'mine';
  const offset = (t.due ? readDay(t.due, now)?.offset : undefined) ?? (split.when ? readDay(split.when, now)?.offset : undefined) ?? null;
  return { title: split.title, ...(tailOwner ? { owner: tailOwner } : owners[0] ? { owner: owners[0] } : {}), owners, ownership, offset, group: groupOf(offset, t.done) };
}
