// SPDX-License-Identifier: AGPL-3.0-or-later
// The client practice kit (4.0, 14 Dec 2026): one page per client for a small Australian accounting or bookkeeping
// practice, built on the note types (src/shared/note-types.ts: a Client is a built-in type) and the business setups
// (src/shared/setups/accounting.ts and bookkeeper.ts write client notes in this shape).
//
// A client is a plain note the person owns:
//
//   ---
//   type: client
//   contact: "[[Jess Carter]]"   email, phone          who to talk to
//   services: [BAS, Tax return]  fee: 4800            the engagement and the fee
//   engagement: Signed                                the engagement letter: To send, Sent or Signed
//   lodges: Tax agent                                 Tax agent (lodged electronically through the practice) or Self
//   payroll: Yes   ias: Monthly   payg: On the BAS   fbt: No   tpar: No
//   ---
//   ## Entities    | Name | ABN | Type | GST | BAS | Return |
//   ## Contacts    | Name | Role | Email | Phone |
//   ## Engagement  words
//   ## Documents   | Document | Asked | Received |      the document chase
//
// Its deadlines are never written into it: they come from those settings and the year of ATO dates
// (src/shared/ato-dates.ts), so changing "Quarterly" to "Monthly" moves every date at once. Tax file numbers are never
// asked for or kept: the template says so, and looksLikeTfn() lets the page warn when one is typed in.
//
// The older client notes the setups wrote (entity:, bas:, abn: as properties, no Entities table) still read: they are
// one entity named after the note. Pure: no files, no Node, no DOM.

import { ATO_DATES_2026_27, PAYDAY_SUPER, daysOn, dueDay, type AtoDate, type AtoKind, type ReturnGroup } from './ato-dates';
import { readTable, tableWithCell, tableWithRow, str, readDay, type TableSpec } from './personal-records';
import { formatDue, type DueTone } from './due-words';

export const CLIENT_TYPE = 'client';

export const ENTITY_TYPES = ['Company', 'Trust', 'Individual', 'Sole trader', 'Partnership', 'SMSF', 'Other'] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];
export const BAS_CYCLES = ['Quarterly', 'Monthly', 'Annual', 'None'] as const;
export type BasCycle = (typeof BAS_CYCLES)[number];
export const ENGAGEMENT_STATES = ['To send', 'Sent', 'Signed'] as const;
export const LODGES = ['Tax agent', 'Self'] as const;
export const PAYG_WAYS = ['None', 'On the BAS', 'By notice'] as const;
/** How a Return cell is written, and the lodgment program group it means. */
export const RETURN_WORDS: { words: string; group: ReturnGroup; hint: string }[] = [
  { words: '15 May', group: 'remaining', hint: 'most agent clients' },
  { words: '31 March', group: 'over-2m', hint: 'companies over $2 million income; individuals and trusts with $20,000 or more tax' },
  { words: '28 February', group: 'large-non-taxable', hint: 'large or medium, non-taxable or new' },
  { words: '31 January', group: 'large-taxable', hint: 'large or medium, taxable' },
  { words: '31 October', group: 'outstanding', hint: 'earlier returns outstanding, or lodged without an agent' },
];

export const ENTITIES: TableSpec = {
  id: 'entities',
  name: 'Entities',
  heading: /^(entities|entity|entities and lodgment|structure)$/i,
  fields: [
    { key: 'name', label: 'Name', col: /^(name|entity)$/i, kind: 'text' },
    { key: 'abn', label: 'ABN', col: /^abn$/i, kind: 'text' },
    { key: 'type', label: 'Type', col: /^(type|structure|kind)$/i, kind: 'text' },
    { key: 'gst', label: 'GST', col: /^gst$/i, kind: 'text' },
    { key: 'bas', label: 'BAS', col: /^(bas|bas cycle|activity statement)$/i, kind: 'text' },
    { key: 'ret', label: 'Return', col: /^(return|tax return|lodgment|due)$/i, kind: 'text' },
  ],
  title: 'name',
  one: 'entity',
};

export const CONTACTS: TableSpec = {
  id: 'contacts',
  name: 'Contacts',
  heading: /^(contacts?|people)$/i,
  fields: [
    { key: 'name', label: 'Name', col: /^(name|who)$/i, kind: 'text' },
    { key: 'role', label: 'Role', col: /^(role|title)$/i, kind: 'text' },
    { key: 'email', label: 'Email', col: /^(e-?mail)$/i, kind: 'text' },
    { key: 'phone', label: 'Phone', col: /^(phone|mobile)$/i, kind: 'text' },
  ],
  title: 'name',
  one: 'contact',
};

export const DOCUMENTS: TableSpec = {
  id: 'documents',
  name: 'Documents',
  heading: /^(documents|documents due|document chase|documents asked for|papers)$/i,
  fields: [
    { key: 'name', label: 'Document', col: /^(document|what|paper)$/i, kind: 'text' },
    { key: 'asked', label: 'Asked', col: /^(asked|requested|date asked)$/i, kind: 'date' },
    { key: 'received', label: 'Received', col: /^(received|in|got it)$/i, kind: 'text' },
  ],
  title: 'name',
  one: 'document',
};

export interface ClientEntity {
  name: string;
  abn: string;
  type: EntityType;
  gst: string;
  bas: BasCycle;
  /** The lodgment program group for its return (null: the kit gives no date for this type). */
  ret: ReturnGroup | null;
}

export interface ClientContact {
  name: string;
  role: string;
  email: string;
  phone: string;
}

export interface ChaseRow {
  /** Its place in the Documents table. */
  row: number;
  name: string;
  asked: string;
  /** The day it came in (YYYY-MM-DD), "Yes" when ticked without a day, or ''. */
  received: string;
  done: boolean;
}

export interface Client {
  path: string;
  name: string;
  contact: string;
  email: string;
  phone: string;
  services: string[];
  fee: number | null;
  engagement: string;
  agent: boolean;
  payroll: boolean;
  ias: boolean;
  payg: (typeof PAYG_WAYS)[number];
  fbt: boolean;
  tpar: boolean;
  entities: ClientEntity[];
  contacts: ClientContact[];
  documents: ChaseRow[];
  /** The ticked tasks on its page, with the day each was done: one that is the words of a date says that date is done. */
  ticked: { words: string; day: string }[];
}

export interface ClientNoteInput {
  path: string;
  title?: string;
  props?: Record<string, unknown>;
  content?: string;
}

const yes = (v: unknown) => /^(y|yes|true|on|1|monthly|quarterly|fortnightly|weekly)$/i.test(str(v));
const linkWords = (v: unknown) => str(v).replace(/^\[\[|\]\]$/g, '').replace(/\|.*$/, '').trim();
const listOf = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => str(x)).filter(Boolean) : str(v) ? str(v).split(/\s*,\s*/).filter(Boolean) : []);
const nameOf = (path: string) => path.split('/').pop()!.replace(/\.md$/i, '');

/** A client's name: its title, else its file's name. */
export const clientName = (n: ClientNoteInput) => (n.title && n.title.trim()) || nameOf(n.path);

export function entityType(v: unknown): EntityType {
  const s = str(v).toLowerCase();
  if (!s) return 'Company';
  if (/smsf|super fund/.test(s)) return 'SMSF';
  if (/sole|trader/.test(s)) return 'Sole trader';
  if (/trust/.test(s)) return 'Trust';
  if (/partner/.test(s)) return 'Partnership';
  if (/individual|person|personal/.test(s)) return 'Individual';
  if (/company|pty|ltd/.test(s)) return 'Company';
  return 'Other';
}

export function basCycle(v: unknown): BasCycle {
  const s = str(v).toLowerCase();
  if (/month/.test(s)) return 'Monthly';
  if (/quarter/.test(s)) return 'Quarterly';
  if (/annual|year/.test(s)) return 'Annual';
  if (!s) return 'Quarterly';
  return 'None';
}

/** The lodgment program group a Return cell names, or the usual one for the entity and how it lodges. */
export function returnGroup(cell: unknown, type: EntityType, agent: boolean): ReturnGroup | null {
  const individualLike = type === 'Individual' || type === 'Sole trader' || type === 'Trust';
  if (type !== 'Company' && !individualLike) return null;
  if (!agent) return individualLike ? 'self' : null;
  const s = str(cell).toLowerCase();
  if (/none|no return|n\/a/.test(s)) return null;
  for (const r of RETURN_WORDS) if (s.includes(r.words.toLowerCase())) return r.group === 'over-2m' && individualLike ? 'liability-20k' : r.group;
  return 'remaining';
}

/** A client note read: its settings, entities, contacts and document chase. */
export function readClient(n: ClientNoteInput): Client {
  const props = n.props ?? {};
  const text = n.content ?? '';
  const name = clientName(n);
  const agent = !/^self/i.test(str(props.lodges));
  const table = readTable(text, ENTITIES);
  const entities: ClientEntity[] = table.rows
    .filter((r) => Object.values(r.values).some(Boolean))
    .map((r) => {
      const type = entityType(r.values.type || props.entity);
      return { name: r.values.name || name, abn: r.values.abn, type, gst: r.values.gst, bas: basCycle(r.values.bas), ret: returnGroup(r.values.ret, type, agent) };
    });
  if (!entities.length) {
    // An older client note: one entity, its facts in the properties.
    const type = entityType(props.entity);
    entities.push({ name, abn: str(props.abn), type, gst: str(props.gst), bas: basCycle(props.bas), ret: returnGroup(props.return, type, agent) });
  }
  const contacts = readTable(text, CONTACTS)
    .rows.filter((r) => r.values.name)
    .map((r) => ({ name: r.values.name, role: r.values.role, email: r.values.email, phone: r.values.phone }));
  const payg = str(props.payg).toLowerCase();
  return {
    path: n.path,
    name,
    contact: linkWords(props.contact) || contacts[0]?.name || '',
    email: str(props.email) || contacts[0]?.email || '',
    phone: str(props.phone) || contacts[0]?.phone || '',
    services: listOf(props.services),
    fee: typeof props.fee === 'number' ? props.fee : Number.isFinite(Number(str(props.fee).replace(/[$,\s]/g, ''))) && str(props.fee) ? Number(str(props.fee).replace(/[$,\s]/g, '')) : null,
    engagement: str(props.engagement),
    agent,
    payroll: yes(props.payroll),
    ias: /month/i.test(str(props.ias)),
    payg: /notice/.test(payg) ? 'By notice' : /bas|yes|quarter/.test(payg) ? 'On the BAS' : 'None',
    fbt: yes(props.fbt),
    tpar: yes(props.tpar),
    entities,
    contacts,
    documents: readChase(text),
    ticked: [...text.matchAll(/^\s*[-*+]\s+\[[xX]\]\s+(.+)$/gm)].map(([, words]) => ({ words, day: /✅\uFE0F?\s*(\d{4}-\d{2}-\d{2})/u.exec(words)?.[1] ?? '' })),
  };
}

// ── Deadlines ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface Deadline {
  /** The day it can be met by (the listed date moved past a weekend or public holiday). */
  date: string;
  /** The date the ATO lists. */
  listed: string;
  what: string;
  /** Which entity it is for ('' when it is the client's as a whole). */
  entity: string;
  kind: AtoKind;
  source: string;
  id: string;
  /** The day its task was ticked on the client's page, or "Yes" when the tick has no day. */
  done?: string;
}

/** Whether a task on a client's page is one of its dates: the date's own words, then nothing but a name, a day or marks. */
export function isDateTask(task: string, d: Pick<Deadline, 'what' | 'entity'>): boolean {
  const said = task.trim().toLowerCase();
  const is = (words: string, after: RegExp) => said.startsWith(words.toLowerCase()) && after.test(said.slice(words.length));
  // Without its entity in brackets it is from when the client had only one; with another's, it is that one's.
  return is(deadlineWords(d), /^(?:\s*$|[.,;:]|\s+[^\p{L}\p{N}])/u) || (!!d.entity && is(d.what, /^(?:\s*$|[.,;:]|\s+[^\p{L}\p{N}(])/u));
}

const pick = (d: AtoDate, agent: boolean) => d.via === 'all' || d.via === (agent ? 'agent' : 'self');

/** Every deadline a client's settings give, from `from` to `to` (inclusive, YYYY-MM-DD), soonest first. */
export function clientDeadlines(client: Client, from = '2026-07-01', to = '2027-08-31', dates: readonly AtoDate[] = ATO_DATES_2026_27): Deadline[] {
  const out: Deadline[] = [];
  const several = client.entities.length > 1;
  const add = (d: AtoDate, entity: string) => {
    const date = dueDay(d.listed);
    if (date < from || date > to) return;
    out.push({ date, listed: d.listed, what: d.what, entity: several ? entity : '', kind: d.kind, source: d.source, id: `${d.id}:${entity}` });
  };
  let monthlyBas = false;
  for (const e of client.entities) {
    if (e.bas === 'Quarterly') for (const d of dates) if (d.kind === 'bas-quarterly' && pick(d, client.agent)) add(d, e.name);
    if (e.bas === 'Monthly') {
      monthlyBas = true;
      for (const d of dates) if (d.kind === 'bas-monthly' && pick(d, client.agent)) add(d, e.name);
    }
    if (e.ret) {
      const kind: AtoKind = e.type === 'Company' ? 'return-company' : 'return-individual';
      const trust = e.type === 'Trust';
      for (const d of dates) {
        if (d.kind !== kind || d.group !== e.ret || !pick(d, client.agent)) continue;
        // The large and medium trust dates are for trusts only; the 31 March individual date is not for large trusts.
        if (kind === 'return-individual' && (d.id.startsWith('ret-trust-') ? !trust : false)) continue;
        add(d, e.name);
      }
    }
  }
  const whole = client.name;
  // Monthly withholding on its own statement, when the BAS isn't already monthly.
  if (client.ias && !monthlyBas) for (const d of dates) if (d.kind === 'ias') add(d, whole);
  if (client.payg === 'By notice') for (const d of dates) if (d.kind === 'payg-notice') add(d, whole);
  if (client.payroll) for (const d of dates) if (d.kind === 'stp' || d.kind === 'super') add(d, whole);
  if (client.fbt) for (const d of dates) if (d.kind === 'fbt' && pick(d, client.agent)) add(d, whole);
  if (client.tpar) for (const d of dates) if (d.kind === 'tpar') add(d, whole);
  const seen = new Set<string>();
  return out
    .filter((d) => (seen.has(d.id) ? false : (seen.add(d.id), true)))
    .map((d) => ((t) => (t ? { ...d, done: t.day || 'Yes' } : d))(client.ticked.find((t) => isDateTask(t.words, d))))
    .sort((a, b) => a.date.localeCompare(b.date) || a.what.localeCompare(b.what));
}

/** The next deadline on or after `today` that isn't done. */
export function nextDeadline(client: Client, today: string): Deadline | null {
  return clientDeadlines(client, today).find((d) => !d.done) ?? null;
}

/** Each deadline with its words: "Quarterly BAS for July to September 2026 (Harbour Bakery Pty Ltd)". */
export const deadlineWords = (d: Pick<Deadline, 'what' | 'entity'>) => (d.entity ? `${d.what} (${d.entity})` : d.what);

/** Whether a deadline was moved past a weekend or public holiday (the listed day is shown beside it then). */
export const movedDeadline = (d: Pick<Deadline, 'date' | 'listed'>) => d.date !== d.listed;

/** The Payday Super line, for a client with payroll. */
export const paydaySuperWords = (client: Pick<Client, 'payroll'>) => (client.payroll ? PAYDAY_SUPER.words : '');

/** Deadlines across every client between `from` and `to` (inclusive, YYYY-MM-DD) that aren't done, soonest first. */
export function deadlinesInRange(clients: readonly Client[], from: string, to: string): (Deadline & { client: string; path: string })[] {
  return clients
    .flatMap((c) => clientDeadlines(c, from, to).filter((d) => !d.done).map((d) => ({ ...d, client: c.name, path: c.path })))
    .sort((a, b) => a.date.localeCompare(b.date) || a.client.localeCompare(b.client));
}

/** Deadlines across every client from `today` for `days` days, with late ones of the last `lateDays` days first. */
export function deadlinesAcross(clients: readonly Client[], today: string, days = 14, lateDays = 0): (Deadline & { client: string; path: string })[] {
  return deadlinesInRange(clients, addDays(today, -lateDays), addDays(today, days));
}

const localDay = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));

/** A day in the app's one voice (src/shared/due-words.ts): "Mon 21 Dec · in 7 days", "Tomorrow", "2 days late". */
export function dayDue(iso: string, today: string): { words: string; tone: DueTone } {
  const offset = Math.round((localDay(iso).getTime() - localDay(today).getTime()) / 86_400_000);
  return formatDue(offset, localDay(iso), localDay(today));
}

export const addDays = daysOn;

// ── The document chase ───────────────────────────────────────────────────────────────────────────────────────────────

/** The documents asked for, as the Documents table holds them. */
export function readChase(text: string): ChaseRow[] {
  return readTable(text, DOCUMENTS)
    .rows.filter((r) => r.values.name)
    .map((r) => {
      const received = r.values.received.trim();
      const day = readDay(received);
      const done = !!day || /^(y|yes|✓|x|done|received|in)$/i.test(received);
      return { row: r.row, name: r.values.name, asked: readDay(r.values.asked) ?? r.values.asked, received: day ?? (done ? 'Yes' : ''), done };
    });
}

/** The documents still to come in. */
export const outstanding = (rows: readonly ChaseRow[]) => rows.filter((r) => !r.done);

/** The note with a document asked for today (the Documents section and table made when missing). */
export function chaseWithNew(text: string, name: string, asked: string): string {
  const words = str(name).replace(/\|/g, '/');
  if (!words) throw new Error('Say which document you asked for.');
  return tableWithRow(text, DOCUMENTS, { name: words, asked, received: '' });
}

/** The note with a document ticked as received on `day`, or unticked (null). The row must still be the one shown. */
export function chaseWithReceived(text: string, row: ChaseRow, day: string | null): string {
  return tableWithCell(text, DOCUMENTS, row.row, row.name, 'received', day ?? '');
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "1 Dec" (with the year when it isn't this year's). */
export function shortDay(iso: string, today: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const words = `${Number(iso.slice(8, 10))} ${SHORT_MONTHS[Number(iso.slice(5, 7)) - 1]}`;
  return iso.slice(0, 4) === today.slice(0, 4) ? words : `${words} ${iso.slice(0, 4)}`;
}

/** Where a request goes: the main contact's own email from the Contacts table, else the client's. */
export function requestTo(client: Pick<Client, 'contact' | 'contacts' | 'email'>): string {
  const main = client.contact.trim().toLowerCase();
  return (main && client.contacts.find((c) => c.name.trim().toLowerCase() === main)?.email) || client.email;
}

/** A polite request for the documents still to come, for the person to copy into their own email. Nothing is sent. */
export function chaseEmail(client: Pick<Client, 'name' | 'contact'>, rows: readonly ChaseRow[], opts: { today: string; from?: string; practice?: string }): { subject: string; body: string } {
  const waiting = outstanding(rows);
  const first = client.contact.split(/\s+/)[0] || 'there';
  const lines = waiting.map((r) => `- ${r.name}${r.asked && /^\d{4}-/.test(r.asked) ? ` (asked ${shortDay(r.asked, opts.today)})` : ''}`);
  const sign = [opts.from?.trim(), opts.practice?.trim()].filter(Boolean).join('\n');
  const thanks = sign ? `Thank you,\n${sign}` : 'Thank you.';
  const subject = waiting.length === 1 ? `${client.name}: one document still to come` : `${client.name}: ${waiting.length} documents still to come`;
  const body = waiting.length
    ? [
        `Hi ${first},`,
        '',
        `Thanks for your help so far. To keep ${client.name} on track, we still need:`,
        '',
        ...lines,
        '',
        'Reply to this email with them attached, or drop them into the shared folder. If something is hard to find, let us know and we can work it out together.',
        '',
        'Please don’t send tax file numbers by email.',
        '',
        thanks,
      ].join('\n')
    : `Hi ${first},\n\nThanks, everything we asked for has come in.\n\n${thanks}`;
  return { subject, body };
}

// ── Tax file numbers ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Whether the words look like they hold a tax file number: "TFN" or "tax file number" near 8 or 9 digits. */
export function looksLikeTfn(text: string): boolean {
  return /\b(?:tfn|tax file (?:number|no\.?))\b[^\n\d]{0,24}\d(?:[\s-]?\d){7,8}\b/i.test(String(text ?? ''));
}

// ── Links: a client's meetings and tasks ─────────────────────────────────────────────────────────────────────────────

/** The words a link to this client may be written as (lower case): its name and its path without .md. */
export function clientKeys(client: Pick<Client, 'path' | 'name'>): Set<string> {
  const path = client.path.replace(/\.md$/i, '').toLowerCase();
  return new Set([client.name.toLowerCase(), path, nameOf(client.path).toLowerCase()]);
}

/** Whether any of the link targets (as written) point at this client. */
export function linksTo(targets: readonly string[], keys: Set<string>): boolean {
  return targets.some((t) => keys.has(String(t).replace(/^\[\[|\]\]$/g, '').replace(/[|#].*$/, '').replace(/\.md$/i, '').trim().toLowerCase()));
}

// ── The Clients view ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface ClientRow {
  path: string;
  name: string;
  /** "Company", "Company and Trust". */
  entities: string;
  bas: string;
  next: Deadline | null;
  outstanding: number;
  openTasks: number;
  /** How far its engagement letter is, by its place in ENGAGEMENT_STATES; null when its page doesn't say. */
  letter: number | null;
  fee: number | null;
}

export type ClientSort = 'name' | 'next' | 'outstanding' | 'openTasks' | 'letter' | 'fee';

export function clientRow(client: Client, today: string, openTasks: number): ClientRow {
  const types = [...new Set(client.entities.map((e) => e.type))];
  const cycles = [...new Set(client.entities.map((e) => e.bas).filter((b) => b !== 'None'))];
  const letter = ENGAGEMENT_STATES.findIndex((s) => s.toLowerCase() === client.engagement.toLowerCase());
  return {
    path: client.path,
    name: client.name,
    entities: types.join(' and '),
    bas: cycles.join(' and ') || 'None',
    next: nextDeadline(client, today),
    outstanding: outstanding(client.documents).length,
    openTasks,
    letter: letter < 0 ? null : letter,
    fee: client.fee,
  };
}

/** The rows sorted by one column; ties go by name. Empty values (no next date, no letter, no fee) go last either way. */
export function sortClientRows(rows: readonly ClientRow[], by: ClientSort, dir: 'asc' | 'desc' = 'asc'): ClientRow[] {
  const sign = dir === 'asc' ? 1 : -1;
  const val = (r: ClientRow): string | number | null => (by === 'name' ? r.name.toLowerCase() : by === 'next' ? (r.next?.date ?? null) : r[by]);
  return [...rows].sort((a, b) => {
    const x = val(a);
    const y = val(b);
    if (x === null && y !== null) return 1;
    if (y === null && x !== null) return -1;
    if (x !== null && y !== null && x !== y) return (x < y ? -1 : 1) * sign;
    return a.name.localeCompare(b.name);
  });
}

// ── For the assistant ────────────────────────────────────────────────────────────────────────────────────────────────

/** What the assistant reads after a client note's words: its next deadlines and the documents still to come, worked
 *  out from the page (src/main/agent.ts read_note), so "Get ready for <client>" needs no tool of its own. */
export function clientFactsWords(client: Client, today: string, count = 5): string {
  const next = clientDeadlines(client, today).filter((d) => !d.done).slice(0, count);
  const waiting = outstanding(client.documents);
  return [
    `(Worked out by Ironleaf from this client page on ${today}, from the ATO's 2026-27 dates and the page's settings.)`,
    `Next deadlines: ${next.length ? next.map((d) => `${d.date}: ${deadlineWords(d)}${movedDeadline(d) ? ` (listed ${d.listed}, moved past a weekend or holiday)` : ''}`).join('; ') : 'none in the 2026-27 year'}.`,
    `Documents still to come: ${waiting.length ? waiting.map((r) => `${r.name}${r.asked ? ` (asked ${r.asked})` : ''}`).join('; ') : 'none'}.`,
    client.payroll ? PAYDAY_SUPER.words : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/** What "Get ready for <client>" asks the assistant (the chat's starter and the command). */
export const getReadyPrompt = (name: string) => `Get ready for ${name}`;

// ── A new client ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** The Client type's first words (src/shared/note-types.ts uses it as the template). */
export const CLIENT_TEMPLATE = [
  '> Never write a tax file number here or anywhere in your notes. Keep TFNs in your practice software and the ATO’s systems.',
  '',
  '## Entities',
  '',
  '| Name | ABN | Type | GST | BAS | Return |',
  '| --- | --- | --- | --- | --- | --- |',
  '|  |  | Company | Registered | Quarterly | 15 May |',
  '',
  '## Contacts',
  '',
  '| Name | Role | Email | Phone |',
  '| --- | --- | --- | --- |',
  '',
  '## Engagement',
  '',
  'What you do for them, what is not included, and how the fee is billed.',
  '',
  '## Documents',
  '',
  '| Document | Asked | Received |',
  '| --- | --- | --- |',
  '',
  '## Notes',
  '',
].join('\n');
