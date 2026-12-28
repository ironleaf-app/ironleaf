// SPDX-License-Identifier: AGPL-3.0-or-later
// The calls Ironleaf makes to Microsoft Graph (calendar, To Do, mail) and the Google Calendar API, each through the
// signed-in call it is handed (src/main/connect/service.ts adds the token, renews it quietly and retries once). Only
// what the connections need: nothing here reads contacts, files or anything else in the account.

import { googleCalendars, graphCalendars, type ProviderCalendar } from './convert';

/** One signed-in call: a path under the API's base (or a paging link the API itself gave), JSON in and out, or the
 *  raw bytes when asked. */
export type Call = <T = unknown>(method: string, pathOrLink: string, opts?: { body?: unknown; headers?: Record<string, string>; raw?: boolean }) => Promise<T>;

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const str = (v: unknown, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const enc = encodeURIComponent;
/** Pages followed at most for one read (each up to 250 events or 100 tasks). */
const MAX_PAGES = 6;

// ── Microsoft Graph ───────────────────────────────────────────────────────────────────────────────────────────────

const UTC = { Prefer: 'outlook.timezone="UTC"' };

export async function graphMe(call: Call): Promise<{ name: string; email: string }> {
  const me = obj(await call('GET', '/me?$select=displayName,mail,userPrincipalName'));
  const email = str(me.mail, 200) || str(me.userPrincipalName, 200);
  return { name: str(me.displayName, 200) || email, email };
}

export async function graphCalendarList(call: Call): Promise<ProviderCalendar[]> {
  return graphCalendars(await call('GET', '/me/calendars?$select=id,name,isDefaultCalendar,canEdit,hexColor&$top=50'));
}

const EVENT_FIELDS = 'id,subject,start,end,isAllDay,location,onlineMeeting,onlineMeetingUrl,webLink,showAs,attendees,lastModifiedDateTime,isCancelled,responseStatus';

/** Every event (each repeat its own) on one calendar between two moments (ISO, with offset). */
export async function graphEvents(call: Call, calendarId: string, from: string, to: string): Promise<unknown[]> {
  const out: unknown[] = [];
  let next: string | undefined = `/me/calendars/${enc(calendarId)}/calendarView?startDateTime=${enc(from)}&endDateTime=${enc(to)}&$top=250&$select=${EVENT_FIELDS}`;
  for (let page = 0; next && page < MAX_PAGES; page++) {
    const r = obj(await call('GET', next, { headers: UTC }));
    if (Array.isArray(r.value)) out.push(...r.value);
    next = str(r['@odata.nextLink'], 4000) || undefined;
  }
  return out;
}

export async function graphCreateEvent(call: Call, calendarId: string, body: Json): Promise<string> {
  const r = obj(await call('POST', `/me/calendars/${enc(calendarId)}/events`, { body }));
  const id = str(r.id, 400);
  if (!id) throw new Error('Outlook didn’t say which event it made.');
  return id;
}
export const graphUpdateEvent = async (call: Call, eventId: string, body: Json): Promise<void> => void (await call('PATCH', `/me/events/${enc(eventId)}`, { body }));
export const graphDeleteEvent = async (call: Call, eventId: string): Promise<void> => void (await call('DELETE', `/me/events/${enc(eventId)}`));

// To Do: one list, called Ironleaf, made the first time it is needed.

export const TODO_LIST = 'Ironleaf';
export const TODO_APP = 'Ironleaf';

export async function graphTodoList(call: Call): Promise<string> {
  let next: string | undefined = '/me/todo/lists?$top=100';
  for (let page = 0; next && page < MAX_PAGES; page++) {
    const r = obj(await call('GET', next));
    for (const l of Array.isArray(r.value) ? r.value : []) if (str(obj(l).displayName) === TODO_LIST && str(obj(l).id, 400)) return str(obj(l).id, 400);
    next = str(r['@odata.nextLink'], 4000) || undefined;
  }
  const made = obj(await call('POST', '/me/todo/lists', { body: { displayName: TODO_LIST } }));
  const id = str(made.id, 400);
  if (!id) throw new Error('Microsoft To Do didn’t make the Ironleaf list.');
  return id;
}

/** A To Do task as the sync reads it. */
export interface RemoteTask {
  id: string;
  title: string;
  /** Its due day (YYYY-MM-DD), or null. */
  due: string | null;
  done: boolean;
  /** The Ironleaf task id it was made for (its linked resource), '' when none. */
  externalId: string;
  /** When it last changed (ms). */
  modified: number;
}

export function todoFromGraph(raw: unknown): RemoteTask | null {
  const t = obj(raw);
  const id = str(t.id, 400);
  if (!id) return null;
  const dueRaw = str(obj(t.dueDateTime).dateTime, 40).slice(0, 10);
  let externalId = '';
  for (const l of Array.isArray(t.linkedResources) ? t.linkedResources : []) {
    const x = obj(l);
    if (str(x.applicationName) === TODO_APP && str(x.externalId, 80)) externalId = str(x.externalId, 80);
  }
  const modified = Date.parse(str(t.lastModifiedDateTime, 40));
  return { id, title: str(t.title, 400), due: /^\d{4}-\d{2}-\d{2}$/.test(dueRaw) ? dueRaw : null, done: t.status === 'completed', externalId, modified: Number.isFinite(modified) ? modified : 0 };
}

export async function graphTodoTasks(call: Call, listId: string): Promise<RemoteTask[]> {
  const out: RemoteTask[] = [];
  let next: string | undefined = `/me/todo/lists/${enc(listId)}/tasks?$top=100&$expand=linkedResources`;
  for (let page = 0; next && page < MAX_PAGES * 4; page++) {
    const r = obj(await call('GET', next));
    for (const t of Array.isArray(r.value) ? r.value : []) {
      const x = todoFromGraph(t);
      if (x) out.push(x);
    }
    next = str(r['@odata.nextLink'], 4000) || undefined;
  }
  return out;
}

/** A due day as To Do keeps it: the day at midnight (To Do shows the day only). */
const todoDue = (due: string | null) => (due ? { dateTime: `${due}T00:00:00.0000000`, timeZone: 'UTC' } : null);

export async function graphTodoCreate(call: Call, listId: string, t: { title: string; due: string | null; done: boolean; externalId: string }): Promise<string> {
  const r = obj(
    await call('POST', `/me/todo/lists/${enc(listId)}/tasks`, {
      body: {
        title: t.title,
        status: t.done ? 'completed' : 'notStarted',
        ...(t.due ? { dueDateTime: todoDue(t.due) } : {}),
        linkedResources: [{ applicationName: TODO_APP, externalId: t.externalId, displayName: 'Ironleaf' }],
      },
    }),
  );
  const id = str(r.id, 400);
  if (!id) throw new Error('Microsoft To Do didn’t say which task it made.');
  return id;
}

export async function graphTodoUpdate(call: Call, listId: string, taskId: string, patch: { title?: string; due?: string | null; done?: boolean }): Promise<void> {
  const body: Json = {};
  if (patch.title !== undefined) body.title = patch.title;
  if (patch.due !== undefined) body.dueDateTime = todoDue(patch.due);
  if (patch.done !== undefined) body.status = patch.done ? 'completed' : 'notStarted';
  if (Object.keys(body).length) await call('PATCH', `/me/todo/lists/${enc(listId)}/tasks/${enc(taskId)}`, { body });
}

/** A task made in To Do linked to the Ironleaf task it becomes (so it is matched by id from then on). */
export async function graphTodoLink(call: Call, listId: string, taskId: string, externalId: string): Promise<void> {
  await call('POST', `/me/todo/lists/${enc(listId)}/tasks/${enc(taskId)}/linkedResources`, { body: { applicationName: TODO_APP, externalId, displayName: 'Ironleaf' } });
}

// Mail: read only (Mail.Read). Recent mail, or mail matching some words; one message's whole MIME for filing.

export interface MailHit {
  id: string;
  subject: string;
  from: string;
  /** When it arrived (ISO). */
  received: string;
  attachments: boolean;
  preview: string;
}

const MAIL_FIELDS = 'id,subject,from,receivedDateTime,hasAttachments,bodyPreview';

export function mailHitsFrom(raw: unknown): MailHit[] {
  const out: MailHit[] = [];
  for (const m of Array.isArray(obj(raw).value) ? (obj(raw).value as unknown[]) : []) {
    const x = obj(m);
    const id = str(x.id, 400);
    if (!id) continue;
    const ea = obj(obj(x.from).emailAddress);
    const name = str(ea.name, 200);
    const address = str(ea.address, 200);
    out.push({ id, subject: str(x.subject, 300) || '(No subject)', from: name && address && name !== address ? `${name} <${address}>` : name || address, received: str(x.receivedDateTime, 40), attachments: x.hasAttachments === true, preview: str(x.bodyPreview, 200).replace(/\s+/g, ' ') });
  }
  return out;
}

/** Recent mail (newest first), or the mail Outlook finds for some words. */
export async function graphMailSearch(call: Call, words: string, top = 25): Promise<MailHit[]> {
  const q = words.replace(/["\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  const path = q ? `/me/messages?$search=${enc(`"${q}"`)}&$top=${top}&$select=${MAIL_FIELDS}` : `/me/messages?$top=${top}&$orderby=receivedDateTime%20desc&$select=${MAIL_FIELDS}`;
  return mailHitsFrom(await call('GET', path, q ? { headers: { ConsistencyLevel: 'eventual' } } : {}));
}

/** One message as it was sent (MIME, attachments inside), for the email-note filing. */
export async function graphMailRaw(call: Call, id: string): Promise<Uint8Array> {
  return call<Uint8Array>('GET', `/me/messages/${enc(id)}/$value`, { raw: true });
}

/** Creates an unsent draft message in the person's Outlook Drafts folder (`POST /me/messages` only — never sends). */
export async function graphCreateDraft(
  call: Call,
  draft: { to: readonly string[]; subject: string; body: string },
): Promise<{ id: string; webLink: string }> {
  const toRecipients = draft.to
    .map((addr) => addr.trim())
    .filter((addr) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr))
    .slice(0, 25)
    .map((address) => ({ emailAddress: { address } }));
  const r = obj(
    await call('POST', '/me/messages', {
      body: {
        subject: draft.subject.slice(0, 250),
        body: { contentType: 'Text', content: draft.body.slice(0, 60_000) },
        ...(toRecipients.length ? { toRecipients } : {}),
      },
    }),
  );
  const id = str(r.id, 400);
  if (!id) throw new Error('Outlook didn’t confirm the draft was created.');
  return { id, webLink: str(r.webLink, 1000) };
}

// ── Google Calendar ───────────────────────────────────────────────────────────────────────────────────────────────

export async function googleCalendarList(call: Call): Promise<ProviderCalendar[]> {
  return googleCalendars(await call('GET', '/users/me/calendarList?minAccessRole=reader&maxResults=100'));
}

/** Who is signed in: Google's primary calendar is named for the account's address. */
export function googleAccount(cals: ProviderCalendar[]): { name: string; email: string } {
  const primary = cals.find((c) => c.primary);
  const email = primary?.id.includes('@') ? primary.id : '';
  return { name: primary?.name || email || 'Google account', email };
}

export async function googleEvents(call: Call, calendarId: string, from: string, to: string): Promise<unknown[]> {
  const out: unknown[] = [];
  let token = '';
  for (let page = 0; page < MAX_PAGES; page++) {
    const r = obj(await call('GET', `/calendars/${enc(calendarId)}/events?timeMin=${enc(from)}&timeMax=${enc(to)}&singleEvents=true&orderBy=startTime&maxResults=250${token ? `&pageToken=${enc(token)}` : ''}`));
    if (Array.isArray(r.items)) out.push(...r.items);
    token = str(r.nextPageToken, 2000);
    if (!token) break;
  }
  return out;
}

export async function googleInsert(call: Call, calendarId: string, body: Json): Promise<string> {
  const r = obj(await call('POST', `/calendars/${enc(calendarId)}/events`, { body }));
  const id = str(r.id, 400);
  if (!id) throw new Error('Google Calendar didn’t say which event it made.');
  return id;
}
export const googlePatch = async (call: Call, calendarId: string, eventId: string, body: Json): Promise<void> => void (await call('PATCH', `/calendars/${enc(calendarId)}/events/${enc(eventId)}`, { body }));
export const googleDelete = async (call: Call, calendarId: string, eventId: string): Promise<void> => void (await call('DELETE', `/calendars/${enc(calendarId)}/events/${enc(eventId)}`));
