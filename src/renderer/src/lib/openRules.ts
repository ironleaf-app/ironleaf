// One rule per link (3.1 links, 9 Dec 2026): the pure parts of "open what this names", shared by every row, chip and
// pill. A plain click opens here; Ctrl or Cmd opens it beside. A person's name reaches their page; a day opens
// that day; a record note opens in its room. state/actions.ts, state/openRef.ts and state/modules.ts do the opening.

import { personKey } from '../../../shared/relations';
import { moduleOfType } from '../../../shared/module-records';
import { offsetIsoDay } from '../../../shared/days';

export type LinkWhere = 'current' | 'beside';

/** Where a click opens: Ctrl or Cmd held means beside this, anything else here. One rule everywhere. */
export function whereOf(e?: { ctrlKey?: boolean; metaKey?: boolean } | null): LinkWhere {
  return e && (e.ctrlKey || e.metaKey) ? 'beside' : 'current';
}

/** A person's card id by their name ("Dr Bettina Maddox (Tessaly)" → "person:bettina maddox"), or null for a group,
 *  a role or anything that is not someone (src/shared/relations.ts personKey). */
export function personCardId(name: string): string | null {
  const key = personKey(String(name ?? '').replace(/^@/, ''));
  return key ? `person:${key}` : null;
}

/** The day a daily note stands for (its title or file name, "2026-12-03"), or null for any other note. */
export function dayOfNote(title: string, path = ''): string | null {
  for (const s of [title, path.split('/').pop() ?? '']) {
    const m = /(\d{4}-\d{2}-\d{2})/.exec(s ?? '');
    if (m && offsetIsoDay(m[1], 0)) return m[1];
  }
  return null;
}

/** The day next to a day (Yesterday and Tomorrow on a daily note count from the note's own day, not from today). */
export function dayBeside(iso: string, days: number): string | null {
  return offsetIsoDay(iso, days) || null;
}

/** What Tasks is asked to show: a "when" group, whose, and a project, person or tag. Every count that opens Tasks
 *  passes what it counted, so the list opens on the very items it counted. */
export interface TasksAsk {
  when?: 'late' | 'today' | 'week' | 'later' | 'none' | 'stale' | 'earlier' | 'done';
  ownership?: 'mine' | 'others' | 'everyone';
  /** A project's file. */
  project?: string;
  /** A People note's path (a name is turned into its page's path before it reaches Tasks). */
  person?: string;
  /** A tag, without its #. */
  tag?: string;
  /** How they are laid out, and what they are gathered by, when that is what was asked for. */
  look?: 'list' | 'board' | 'month';
  by?: 'person';
}

/** How Tasks starts for an ask: the filter's narrowing, the "when" group and whose. A project, person or tag ask
 *  shows everyone's (the tasks of a project are not only yours); otherwise the ask's own, else Mine. */
export function tasksStart(ask: TasksAsk): { narrow: { project?: string; person?: string; tag?: string }; when: TasksAsk['when'] | 'any'; ownership: 'mine' | 'others' | 'everyone' } {
  const tag = ask.tag?.replace(/^#/, '').trim();
  const narrow = { ...(ask.project ? { project: ask.project } : {}), ...(ask.person ? { person: ask.person } : {}), ...(tag ? { tag } : {}) };
  const scoped = !!(narrow.project || narrow.person || narrow.tag);
  return { narrow, when: ask.when ?? 'any', ownership: ask.ownership ?? (scoped ? 'everyone' : 'mine') };
}

/** Whether an ask asks for anything (an empty ask leaves Tasks as it was). */
export const asksAnything = (ask: TasksAsk | null | undefined): ask is TasksAsk => !!ask && Object.values(ask).some((v) => v !== undefined && v !== '');

/** A room's page for a record of a note type: the room (a pack's page) and the kind of record page it opens, or null
 *  when no room holds that type. A type whose room has no page per record opens the room at its part. */
export interface RoomPlace {
  module: string;
  /** The record page's kind ("trip:<path>"); absent: the room opens at `part`. */
  kind?: string;
  part?: string;
  /** The room's name, for "Open in {room}". */
  name: string;
}

/** Types whose room page differs from their pack's name or id (Memories lives in Family; an application in Career). */
const ROOM_OF: Record<string, Omit<RoomPlace, 'name'> & { name?: string }> = {
  meeting: { module: 'meetings', kind: 'meeting', name: 'Meetings' },
  'meeting-series': { module: 'meetings', kind: 'series' },
  album: { module: 'family', kind: 'album', name: 'Memories' },
  'creative-project': { module: 'family', kind: 'creative', name: 'Memories' },
  'job-application': { module: 'career', kind: 'application' },
  'cover-letter': { module: 'career', part: 'letters' },
  'support-item': { module: 'business', kind: 'ticket' },
  'purchase-order': { module: 'vendors', kind: 'order' },
  upkeep: { module: 'house', kind: 'upkeep' },
  house: { module: 'house', part: 'house' },
  bill: { module: 'finance', part: 'bills' },
  'bank-account': { module: 'finance', part: 'accounts' },
  'budget-category': { module: 'finance', part: 'spending' },
  'spending-month': { module: 'finance', part: 'spending' },
  'id-document': { module: 'documents', kind: 'doc' },
  'weekly-update': { module: 'weekly' },
  habit: { module: 'goals' },
  'goal-review': { module: 'goals' },
};

/** Room pages that open one record by its path ("trip:<path>"): the type id is the kind. */
const OWN_KIND = new Set(['trip', 'vehicle', 'appliance', 'goal', 'list', 'site', 'device', 'vendor', 'quote', 'contract', 'machine', 'service', 'runbook', 'customer', 'release', 'campaign', 'website']);

export function roomOf(typeId: string | null | undefined): RoomPlace | null {
  const t = String(typeId ?? '').trim().toLowerCase();
  if (!t) return null;
  const mod = moduleOfType(t);
  const own = ROOM_OF[t];
  if (own) return { name: own.name ?? mod?.name ?? own.module.replace(/^./, (c) => c.toUpperCase()), module: own.module, ...(own.kind ? { kind: own.kind } : {}), ...(own.part ? { part: own.part } : {}) };
  if (!mod) return null;
  return { module: mod.id, name: mod.name, ...(OWN_KIND.has(t) ? { kind: t } : {}) };
}

/** The tab part that opens a record in its room ("trip:<encoded path>"), or the room's part, or undefined (its top). */
export function roomPart(place: RoomPlace, path: string): string | undefined {
  if (place.kind) return `${place.kind}:${encodeURIComponent(path)}`;
  return place.part;
}

// ── A tag's page (3.1 links, #16): everything carrying a tag, grouped by what it is ────────────────────────────────

/** A tag as written anywhere ("#Work", "work", " #work/clients ") in the one form the page and its tab use. */
export function tagName(tag: string): string {
  return String(tag ?? '').trim().replace(/^#+/, '').trim();
}

/** Whether a list of tags carries a tag or one below it (#work keeps #work/clients), ignoring case. */
export function hasTag(tags: readonly string[] | undefined, want: string): boolean {
  const w = tagName(want).toLowerCase();
  if (!w || !tags) return false;
  return tags.some((t) => {
    const x = tagName(t).toLowerCase();
    return x === w || x.startsWith(`${w}/`);
  });
}

export type TagKind = 'project' | 'meeting' | 'person' | 'record' | 'note';
/** The kinds a tag page groups by, in the order it shows them. */
export const TAG_KINDS: { id: TagKind; label: string; one: string }[] = [
  { id: 'project', label: 'Projects', one: 'project' },
  { id: 'meeting', label: 'Meetings', one: 'meeting' },
  { id: 'person', label: 'People', one: 'person' },
  { id: 'record', label: 'Records', one: 'record' },
  { id: 'note', label: 'Notes', one: 'note' },
];

/** What a note is, for its tag page: a project, a meeting, a person (or organisation), a record kept by a room, or a note. */
export function tagKindOf(props: Record<string, unknown> | undefined, isProject: boolean): TagKind {
  if (isProject) return 'project';
  const type = String(props?.type ?? '').trim().toLowerCase();
  if (type === 'meeting' || type === 'meeting-series') return 'meeting';
  if (type === 'person' || type === 'organisation' || type === 'organization') return 'person';
  if (type && type !== 'note' && type !== 'daily' && type !== 'doc' && roomOf(type)) return 'record';
  return 'note';
}

export interface TagNoteIn {
  path: string;
  title: string;
  tags: readonly string[];
  props?: Record<string, unknown>;
  mtime?: number;
}

/** A tag page's notes: every note carrying the tag (or one below it), grouped by kind in TAG_KINDS order, newest
 *  first in each; the tags below it that are in use, and the tags found beside it most often. */
export function tagPage<N extends TagNoteIn>(notes: readonly N[], want: string, isProject: (n: N) => boolean): { groups: { kind: TagKind; label: string; notes: N[] }[]; below: { tag: string; count: number }[]; beside: { tag: string; count: number }[]; total: number } {
  const w = tagName(want).toLowerCase();
  const by = new Map<TagKind, N[]>();
  const below = new Map<string, { tag: string; count: number }>();
  const beside = new Map<string, { tag: string; count: number }>();
  let total = 0;
  for (const n of notes) {
    if (!hasTag(n.tags, w)) continue;
    total++;
    const kind = tagKindOf(n.props, isProject(n));
    by.set(kind, [...(by.get(kind) ?? []), n]);
    for (const raw of n.tags) {
      const t = tagName(raw);
      const k = t.toLowerCase();
      if (k === w) continue;
      const into = k.startsWith(`${w}/`) ? below : beside;
      const e = into.get(k) ?? { tag: t, count: 0 };
      e.count++;
      into.set(k, e);
    }
  }
  const order = (a: { tag: string; count: number }, b: { tag: string; count: number }) => b.count - a.count || a.tag.localeCompare(b.tag);
  const groups = TAG_KINDS.filter((k) => by.has(k.id)).map((k) => ({ kind: k.id, label: k.label, notes: by.get(k.id)!.toSorted((a, b) => (b.mtime ?? 0) - (a.mtime ?? 0) || a.title.localeCompare(b.title)) }));
  return { groups, below: [...below.values()].sort(order), beside: [...beside.values()].sort(order).slice(0, 12), total };
}

/** A tag page's tasks: those that carry the tag themselves (not every task in a tagged note), open ones first. */
export function tasksWithTag<T extends { tags: readonly string[]; done: boolean }>(tasks: readonly T[], want: string): T[] {
  const kept = tasks.filter((t) => hasTag(t.tags, want));
  return [...kept.filter((t) => !t.done), ...kept.filter((t) => t.done)];
}

// ── A task's words with their links live (3.1 links, #17) ───────────────────────────────────────────────────────────

export type WordPart = { text: string; link?: string; tag?: string };

/** A task's shown words cut into plain runs, links and tags: each [[link]] of the written line (shown as its alias or
 *  its name) and each #tag become their own part, so a row keeps them live while it shows the plain words. */
export function wordParts(shown: string, written: string): WordPart[] {
  const finds: { label: string; link?: string; tag?: string }[] = [];
  for (const m of String(written ?? '').matchAll(/!?\[\[([^\]|#]+)(#[^\]|]*)?(?:\|([^\]]+))?\]\]/g)) {
    const target = m[1].trim();
    const label = (m[3] ?? target.split('/').pop() ?? target).trim();
    // The link keeps its #heading or #^block, so it opens there (A.openLink reads it).
    if (label) finds.push({ label, link: `${target}${(m[2] ?? '').trim()}` });
  }
  for (const m of String(shown ?? '').matchAll(/(^|[\s(])#([\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/gu)) finds.push({ label: `#${m[2]}`, tag: m[2] });
  const parts: WordPart[] = [];
  // Words shown as written ("[[Sam Okafor]] to send it") read as their names first.
  let rest = String(shown ?? '').replace(/!?\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_m, t: string, a?: string) => (a ?? t.split('/').pop() ?? t).trim());
  // Longest labels first, so "Sam Okafor" wins over "Sam"; each found once, left to right.
  const want = finds.toSorted((a, b) => b.label.length - a.label.length);
  const cuts: { at: number; end: number; f: (typeof finds)[number] }[] = [];
  const word = /[\p{L}\p{N}]/u;
  const place = (f: (typeof finds)[number], strict: boolean): boolean => {
    for (let from = 0; ; ) {
      const at = rest.indexOf(f.label, from);
      if (at < 0) return false;
      const end = at + f.label.length;
      const clash = cuts.some((c) => at < c.end && end > c.at);
      // A tag stands alone, as it was found: "#work" never inside "#workshop" or a web address's "/#work".
      // A link is a whole word first ("[[Al]]" never the start of "Always"), else where it is joined ("[[Plan]]s").
      const whole = f.tag
        ? !/[\p{L}\p{N}_/-]/u.test(rest[end] ?? '') && (at === 0 || /[\s(]/.test(rest[at - 1]))
        : !strict || ((!word.test(f.label[0]) || !word.test(rest[at - 1] ?? ' ')) && (!word.test(f.label[f.label.length - 1]) || !word.test(rest[end] ?? ' ')));
      if (!clash && whole) {
        cuts.push({ at, end, f });
        return true;
      }
      from = at + 1;
    }
  };
  for (const f of want) if (!place(f, true) && f.link) place(f, false);
  cuts.sort((a, b) => a.at - b.at);
  let i = 0;
  for (const c of cuts) {
    if (c.at > i) parts.push({ text: rest.slice(i, c.at) });
    parts.push({ text: rest.slice(c.at, c.end), ...(c.f.link ? { link: c.f.link } : {}), ...(c.f.tag ? { tag: c.f.tag } : {}) });
    i = c.end;
  }
  if (i < rest.length) parts.push({ text: rest.slice(i) });
  rest = '';
  return parts;
}

// ── A person in your rooms (3.1 links, #15): trips, career, albums, house jobs that name them ───────────────────────

/** Whether a value names one of a person's names: a whole-word match in its words, or a link to them. */
function valueNames(v: unknown, names: readonly string[]): boolean {
  if (typeof v === 'string') {
    const text = v.replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]+)?\]\]/g, (_m, t: string) => t.split('/').pop() ?? t).toLowerCase();
    return names.some((n) => {
      // Every place it appears, not only the first: "Samantha, Sam" names Sam.
      for (let at = text.indexOf(n); at >= 0; at = text.indexOf(n, at + 1)) {
        const before = text[at - 1] ?? ' ';
        const after = text[at + n.length] ?? ' ';
        if (!/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after)) return true;
      }
      return false;
    });
  }
  if (Array.isArray(v)) return v.some((x) => valueNames(x, names));
  return false;
}

/** The room records that name a person (a trip's travellers, an album's people, a job's who, a contact), grouped by
 *  room in the order first found, each newest first. Only notes kept by a room count; their properties and links are
 *  read, never their whole text, so a passing mention is not a place they belong. */
export function personInRooms<N extends { path: string; title: string; props?: Record<string, unknown>; links?: readonly { target: string }[]; mtime?: number }>(notes: readonly N[], names: readonly string[]): { room: string; module: string; notes: N[] }[] {
  const want = [...new Set(names.map((n) => String(n ?? '').trim().toLowerCase()).filter((n) => n.length >= 3))];
  if (!want.length) return [];
  const out = new Map<string, { room: string; module: string; notes: N[] }>();
  for (const n of notes) {
    const type = typeof n.props?.type === 'string' ? n.props.type : '';
    if (!type || type === 'person' || type === 'organisation' || type === 'meeting' || type === 'meeting-series' || type === 'project') continue;
    const place = roomOf(type);
    if (!place) continue;
    const props = Object.entries(n.props ?? {}).filter(([k]) => k !== 'type' && k !== 'title' && k !== 'tags');
    const linked = (n.links ?? []).some((l) => want.includes((l.target.split('#')[0].split('/').pop() ?? '').replace(/\.md$/i, '').trim().toLowerCase()));
    if (!linked && !props.some(([, v]) => valueNames(v, want))) continue;
    const g = out.get(place.module) ?? { room: place.name, module: place.module, notes: [] };
    g.notes.push(n);
    out.set(place.module, g);
  }
  for (const g of out.values()) g.notes.sort((a, b) => (b.mtime ?? 0) - (a.mtime ?? 0));
  return [...out.values()];
}
