// SPDX-License-Identifier: AGPL-3.0-or-later
// What a practice's clients have ahead of them, for the Clients page and a client's own: each date with how it stands, the
// months they are drawn over, the line a date is kept as on its client's page, and the papers still to come. A date is done
// when its task is ticked there; from the first one ticked on, one that goes by without a tick is late. Pure.

import type { AtoKind } from './ato-dates';
import { addDays, clientDeadlines, deadlineWords, outstanding, type ChaseRow, type Client, type Deadline } from './client-practice';

/** Due soon: in the next two weeks. */
export const SOON = 14;

/** `past`: it went by before anything was ticked, so nothing is known of it. */
export type DateStands = 'done' | 'late' | 'soon' | 'ahead' | 'past';
export interface ClientDate extends Deadline {
  client: Client;
  is: DateStands;
}

/** The day the first date was ticked on any of their pages, or was due when its tick has no day: from then on a tick can be
 *  looked for. */
export function tickedSince(clients: readonly Client[]): string | null {
  const days = clients.flatMap((c) => clientDeadlines(c).flatMap((d) => (d.done ? [d.done === 'Yes' ? d.date : d.done] : [])));
  return days.sort()[0] ?? null;
}

function standing(d: Deadline, today: string, since: string | null): DateStands {
  if (d.done) return 'done';
  if (d.date < today) return since && d.date >= since ? 'late' : 'past';
  return d.date <= addDays(today, SOON) ? 'soon' : 'ahead';
}

/** Every date of these clients in the tax office's year, soonest first. `since` is when ticking began (`tickedSince`). */
export function clientDates(clients: readonly Client[], today: string, since: string | null): ClientDate[] {
  return clients
    .flatMap((client) => clientDeadlines(client).map((d) => ({ ...d, client, is: standing(d, today, since) })))
    .sort((a, b) => a.date.localeCompare(b.date) || a.client.name.localeCompare(b.client.name));
}

/** Late, or still to come. */
export const isOpenDate = (d: Pick<ClientDate, 'is'>): boolean => d.is === 'late' || d.is === 'soon' || d.is === 'ahead';

/** The months they are drawn over: from this one, or the first with a date done or late, to the last with a date. */
export function monthsOver(dates: readonly ClientDate[], today: string): { from: string; to: string } | null {
  const known = dates.filter((d) => d.is !== 'past').map((d) => d.date).sort();
  if (!known.length) return null;
  const [first, last] = [known[0] < today ? known[0] : today, known.at(-1)! > today ? known.at(-1)! : today];
  const after = new Date(Number(last.slice(0, 4)), Number(last.slice(5, 7)), 1);
  return { from: `${first.slice(0, 7)}-01`, to: `${after.getFullYear()}-${String(after.getMonth() + 1).padStart(2, '0')}-01` };
}

const YEARLY: readonly AtoKind[] = ['return-company', 'return-individual', 'fbt', 'tpar', 'stp'];
/** How seldom a kind of date comes: 1 each month, 2 each quarter, 3 once a year. */
export const seldom = (kind: AtoKind): 1 | 2 | 3 => (YEARLY.includes(kind) ? 3 : kind === 'ias' || kind === 'bas-monthly' ? 1 : 2);

/** A client's dates by what they are for ("Quarterly BAS", "Company tax return"), the kind that is due next first. */
export function dateKinds(dates: readonly ClientDate[]): { id: string; name: string; entity: string; dates: ClientDate[]; next: ClientDate | null }[] {
  const by = new Map<string, ClientDate[]>();
  for (const d of dates) if (d.is !== 'past') by.set(`${d.kind}:${d.entity}`, [...(by.get(`${d.kind}:${d.entity}`) ?? []), d]);
  return [...by]
    .map(([id, of]) => ({ id, name: of[0].what.replace(/ for .*$| \(.*$/, ''), entity: of[0].entity, dates: of, next: of.find(isOpenDate) ?? null }))
    .sort((a, b) => (a.next?.date ?? '9').localeCompare(b.next?.date ?? '9'));
}

/** The line that keeps a date on its client's page: still to do by its day, or done on `day`. */
export const dateLine = (d: Pick<Deadline, 'what' | 'entity' | 'date'>, day?: string): string => (day ? `- [x] ${deadlineWords(d)} ✅ ${day}` : `- [ ] ${deadlineWords(d)} 📅 ${d.date}`);

/** A business as people say it: "Harbour Bakery" for "Harbour Bakery Pty Ltd". */
export const saidName = (name: string): string => name.replace(/,?\s+(?:pty\.?\s+)?(?:ltd|limited)\.?$/i, '') || name;

/** The papers still to come, the one asked for longest first; those not asked for yet stand last. */
export const papersWaiting = (client: Pick<Client, 'documents'>): ChaseRow[] => outstanding(client.documents).sort((a, b) => (a.asked || '9').localeCompare(b.asked || '9'));
