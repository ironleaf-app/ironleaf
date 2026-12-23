// SPDX-License-Identifier: AGPL-3.0-or-later
// End-to-end Meeting Hub pure helpers: safe HTTPS video call URL extraction (`parseMeetingJoinUrl`)
// and plain-English follow-up & client document chase email draft builders.

import type { ChaseRow, Client } from './client-practice';
import { requestTo, shortDay } from './client-practice';

export type MeetingPlatform = 'teams' | 'meet' | 'zoom' | 'webex';

export interface MeetingJoinInfo {
  url: string;
  platform: MeetingPlatform;
  label: string;
}

export interface MeetingJoinSource {
  onlineMeetingUrl?: string | null;
  meetingLink?: string | null;
  location?: string | null;
  where?: string | null;
  description?: string | null;
}

export interface EmailDraft {
  to: string[];
  subject: string;
  body: string;
}

export interface FollowUpMeetingInput {
  title: string;
  date?: string;
  attendees?: readonly string[];
  attendeeEmails?: readonly string[];
  summary?: string;
  decisions?: readonly string[];
  actions?: readonly { text: string; owner?: string; due?: string; done?: boolean }[];
  from?: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function dayWords(iso?: string): string {
  const s = String(iso ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const [y, m, d] = s.split('-').map(Number);
  return m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${d} ${MONTHS[m - 1]} ${y}` : '';
}

function classifyMeetingUrl(rawUrl: string): MeetingJoinInfo | null {
  const trimmed = rawUrl.trim().replace(/[),.;\]>"']+$/g, '');
  if (!trimmed || trimmed.length > 2048) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  // Strict HTTPS only, never credentials or javascript/data/http schemes.
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname;

  if (host === 'teams.microsoft.com' && /^\/(?:l\/meetup-join\/|meet\/)/i.test(pathname)) {
    return { url: parsed.toString(), platform: 'teams', label: 'Microsoft Teams' };
  }
  if (host === 'teams.live.com' && /^\/meet\/[A-Za-z0-9._-]+/i.test(pathname)) {
    return { url: parsed.toString(), platform: 'teams', label: 'Microsoft Teams' };
  }
  if (host === 'meet.google.com' && /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}(?:\/|$)|^\/lookup\/[A-Za-z0-9_-]+/i.test(pathname)) {
    return { url: parsed.toString(), platform: 'meet', label: 'Google Meet' };
  }
  if ((host === 'zoom.us' || host.endsWith('.zoom.us')) && /^\/(?:j|my|w|wc\/join|s)\/[A-Za-z0-9._-]+/i.test(pathname)) {
    return { url: parsed.toString(), platform: 'zoom', label: 'Zoom' };
  }
  if ((host === 'webex.com' || host.endsWith('.webex.com')) && /^\/(?:meet|join|wbxmjs|webappng|[a-z0-9_-]+\/(?:j|e)\.php)\b/i.test(pathname)) {
    return { url: parsed.toString(), platform: 'webex', label: 'Webex' };
  }
  return null;
}

/**
 * Extracts a safe HTTPS video-call join URL (Microsoft Teams, Google Meet, Zoom, Webex) from a
 * calendar event's `onlineMeetingUrl`, `meetingLink`, `location`, `where`, or `description`.
 * Rejects non-HTTPS, `javascript:`, credentialed, malformed, or unrecognised URLs.
 */
export function parseMeetingJoinUrl(event: MeetingJoinSource | null | undefined): MeetingJoinInfo | null {
  if (!event) return null;
  const fields = [event.onlineMeetingUrl, event.meetingLink, event.location, event.where, event.description];
  for (const field of fields) {
    if (typeof field !== 'string' || !field.trim()) continue;
    // Direct URL field first
    const direct = classifyMeetingUrl(field);
    if (direct) return direct;
    // Extract embedded HTTPS URLs from free-form text
    for (const match of field.matchAll(/https:\/\/[^\s<>"{}|\\^`[\]]+/gi)) {
      const info = classifyMeetingUrl(match[0]);
      if (info) return info;
    }
  }
  return null;
}

function cleanEmails(list: readonly string[] | undefined): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of list ?? []) {
    const email = String(raw ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || seen.has(email)) continue;
    seen.add(email);
    out.push(email);
  }
  return out;
}

/** Builds a clean plain-English follow-up email draft from a meeting's summary, decisions, and open actions. */
export function buildFollowUpDraft(meeting: FollowUpMeetingInput): EmailDraft {
  const title = String(meeting.title ?? '').trim() || 'Our meeting';
  const when = dayWords(meeting.date);
  const to = cleanEmails([
    ...(meeting.attendeeEmails ?? []),
    ...(meeting.attendees ?? []).filter((a) => a.includes('@')),
  ]);
  const names = (meeting.attendees ?? [])
    .map((a) => a.replace(/<[^>]+>/g, '').trim())
    .filter((a) => a && !a.includes('@'));
  const greeting = names.length === 1 ? `Hi ${names[0]!.split(/\s+/)[0]},` : 'Hi everyone,';
  const subject = when ? `Follow-up: ${title} (${when})` : `Follow-up: ${title}`;

  const lines: string[] = [
    greeting,
    '',
    when ? `Thanks for meeting on ${when}. Here is a quick recap of ${title}.` : `Thanks for meeting. Here is a quick recap of ${title}.`,
  ];

  const summary = String(meeting.summary ?? '').replace(/\s+/g, ' ').trim();
  if (summary) lines.push('', summary);

  const decisions = (meeting.decisions ?? []).map((d) => String(d).trim()).filter(Boolean);
  if (decisions.length) {
    lines.push('', 'Decisions:');
    for (const d of decisions) lines.push(`- ${d}`);
  }

  const actions = (meeting.actions ?? []).filter((a) => !a.done && String(a.text ?? '').trim());
  if (actions.length) {
    lines.push('', 'Next steps:');
    for (const a of actions) {
      const owner = String(a.owner ?? '').trim();
      const due = dayWords(a.due);
      const tail = [owner, due ? `by ${due}` : ''].filter(Boolean).join(', ');
      lines.push(`- ${a.text.trim()}${tail ? ` (${tail})` : ''}`);
    }
  }

  lines.push('', 'Please reply if anything needs adjusting.', '', meeting.from?.trim() ? `Kind regards,\n${meeting.from.trim()}` : 'Kind regards,');
  return { to, subject, body: lines.join('\n') };
}

/** Builds a clean plain-English client document chase email draft (`to`, `subject`, `body`). */
export function buildDocumentChaseDraft(
  client: Pick<Client, 'name' | 'contact' | 'email' | 'contacts'>,
  chaseItems: readonly Pick<ChaseRow, 'name' | 'asked' | 'done'>[],
  opts: { today?: string; from?: string; practice?: string } = {},
): EmailDraft {
  const waiting = chaseItems.filter((item) => !item.done && String(item.name ?? '').trim());
  const contactEmail = client.email || client.contacts.find((c) => c.email)?.email || '';
  const to = cleanEmails([contactEmail]);
  const recipient = requestTo(client as Client) || client.contact || client.name;
  const first = recipient.split(/\s+/)[0] || 'there';
  const today = opts.today ?? '';
  const docCount = waiting.length === 1 ? '1 document' : `${waiting.length} documents`;
  const subject =
    waiting.length > 0
      ? `${client.name}: ${docCount} still to come`
      : `${client.name}: all documents received`;

  const sign = [opts.from?.trim(), opts.practice?.trim()].filter(Boolean).join('\n');
  const closing = sign ? `Thank you,\n${sign}` : 'Thank you.';

  if (!waiting.length) {
    return {
      to,
      subject,
      body: `Hi ${first},\n\nThanks, everything we asked for has come in.\n\n${closing}`,
    };
  }

  const bullets = waiting.map((item) => {
    const askedLabel = item.asked && /^\d{4}-\d{2}-\d{2}$/.test(item.asked) && today ? ` (asked ${shortDay(item.asked, today)})` : '';
    return `- ${item.name.trim()}${askedLabel}`;
  });

  const body = [
    `Hi ${first},`,
    '',
    `Thanks for your help so far. To keep ${client.name} moving, we still need:`,
    '',
    ...bullets,
    '',
    'Reply with them attached or upload them to your shared folder. Let us know if anything is tricky to locate.',
    '',
    'Please do not send tax file numbers by email.',
    '',
    closing,
  ].join('\n');

  return { to, subject, body };
}
