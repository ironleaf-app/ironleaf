// SPDX-License-Identifier: AGPL-3.0-or-later
// Pure helpers for the Team place: invite parsing, email validation, invite messages,
// policy document mapping (preserving unknown keys), relative times, space summaries,
// people table rows, and team task matching.

import type { ManagedPolicy, ManagedProviderKind } from '../main/policy';
import type { Role, TeamsMemberView, TeamsVaultView, TeamsView } from '../main/teams/view';
import { addDays, isoOf } from './hub';
import { splitLineIdentity } from './one-task';
import type { VaultTask } from './tasks';
import { personLabel, teamPerson } from './team-people';
import type { NoteMeta } from './types';
import { plural } from './words';

// ── Invite link & join code extraction ───────────────────────────────────────────────────────────────

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function normaliseJoinCode(raw: string): string {
  return raw
    .trim()
    .replace(/[\s-]+/g, '')
    .toLocaleUpperCase('en-AU')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
}

export function isValidJoinCode(raw: string): boolean {
  const norm = normaliseJoinCode(raw);
  return norm.length === 12 && [...norm].every((ch) => CROCKFORD.includes(ch));
}

export function formatJoinCode(raw: string): string {
  const norm = normaliseJoinCode(raw);
  if (norm.length !== 12) return raw.trim();
  return `${norm.slice(0, 4)}-${norm.slice(4, 8)}-${norm.slice(8)}`;
}

export interface ExtractedInvite {
  link: string;
  code: string;
  pair: boolean;
  hasLink: boolean;
  needsCode: boolean;
}

function isInviteUrl(url: URL): boolean {
  if (url.protocol === 'ironleaf:' && url.hostname === 'join') {
    const id = url.searchParams.get('invite') ?? url.searchParams.get('pair') ?? '';
    return UUID_RE.test(id);
  }
  if (url.protocol === 'https:' && /(?:^|\/)(?:invite|team-join\.html)\/?$/.test(url.pathname)) {
    const id = url.searchParams.get('invite') ?? '';
    if (UUID_RE.test(id)) return true;
    const frag = url.hash.slice(1);
    return /^[A-Za-z0-9_-]{20,80}\.[A-Za-z0-9_-]{43}$/.test(frag);
  }
  return false;
}

function cleanUrlToken(token: string): string {
  return token.replace(/^[<("']+/, '').replace(/[>)"'.,;!?]+$/, '');
}

/** Picks both an invite link and a join code out of any pasted text (a bare link, or an entire message). */
export function extractInvite(text: string): ExtractedInvite {
  const raw = String(text ?? '');
  const urlMatches = raw.match(/(?:ironleaf:\/\/join[^\s<>()"']+|https:\/\/[^\s<>()"']+)/gi) ?? [];
  let foundUrl: URL | null = null;
  let foundRaw = '';
  for (const match of urlMatches) {
    const cleaned = cleanUrlToken(match);
    try {
      const parsed = new URL(cleaned);
      if (isInviteUrl(parsed)) {
        foundUrl = parsed;
        foundRaw = cleaned;
        break;
      }
    } catch {
      // ignore non-URL token
    }
  }
  if (!foundUrl) {
    return { link: '', code: '', pair: false, hasLink: false, needsCode: false };
  }

  const pair = foundUrl.protocol === 'ironleaf:' && foundUrl.searchParams.has('pair');
  const fragment = foundUrl.hash.slice(1);
  const signedFragment = foundUrl.protocol === 'https:' && /^([A-Za-z0-9_-]{20,80})\.[A-Za-z0-9_-]{43}$/.test(fragment);
  let code = '';
  if (!signedFragment && fragment && isValidJoinCode(fragment)) {
    code = formatJoinCode(fragment);
  }

  if (!code) {
    // Strip the matched URL from the text so UUID segments inside the URL cannot be mistaken for a join code.
    const rest = raw.replace(foundRaw, ' ');
    const tryCode = (candidate: string) => {
      if (isValidJoinCode(candidate)) {
        code = formatJoinCode(candidate);
        return true;
      }
      return false;
    };
    // 1. Prefer hyphenated 4-4-4 codes (e.g. 4K7M-9P2Q-W8XY) — unambiguous even in prose.
    for (const candidate of rest.match(/(?<![A-Za-z0-9])[0-9A-Za-z]{4}-[0-9A-Za-z]{4}-[0-9A-Za-z]{4}(?![A-Za-z0-9])/g) ?? []) {
      if (tryCode(candidate)) break;
    }
    // 2. Explicitly labelled codes (e.g. "join code: 2345 6789 ABCD" or "code is 4k7m9p2qw8xy").
    if (!code) {
      for (const match of rest.matchAll(/\b(?:join\s+)?code\b(?:\s+is)?\s*[:=-]?\s*([0-9A-Za-z]{4}(?:[-\s]?[0-9A-Za-z]{4}){2})(?![A-Za-z0-9])/gi)) {
        if (tryCode(match[1]!)) break;
      }
    }
    // 3. Contiguous 12-char tokens that look like a code (contain a digit or are all-caps), avoiding English words.
    if (!code) {
      for (const candidate of rest.match(/(?<![A-Za-z0-9])[0-9A-Za-z]{12}(?![A-Za-z0-9])/g) ?? []) {
        if ((/\d/.test(candidate) || candidate === candidate.toLocaleUpperCase('en-AU')) && tryCode(candidate)) break;
      }
    }
    // 4. Space-separated 4-4-4 tokens where at least two groups look like code segments (contain a digit or are all-caps).
    if (!code) {
      const words = rest.match(/\b[0-9A-Za-z]{4}\b/g) ?? [];
      for (let i = 0; i + 2 < words.length; i++) {
        const triple = words.slice(i, i + 3);
        const codeLike = triple.filter((w) => /\d/.test(w) || w === w.toLocaleUpperCase('en-AU')).length;
        if (codeLike >= 2 && tryCode(triple.join(''))) break;
      }
    }
  }

  return {
    link: foundRaw,
    code,
    pair,
    hasLink: true,
    needsCode: !code,
  };
}

// ── Invite address list validation ───────────────────────────────────────────────────────────────────

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

export interface ParsedInviteAddress {
  raw: string;
  email: string;
  label: string;
  ok: boolean;
  reason?: string;
}

export function parseInviteAddresses(
  value: string,
  members: readonly { email: string }[] = [],
  invites: readonly { email: string; accepted?: boolean }[] = [],
): ParsedInviteAddress[] {
  const parts = String(value ?? '')
    .match(/(?:"[^"]*"|<[^>]*>|[^,;\r\n])+/g)
    ?.map((part) => part.trim())
    .filter(Boolean) ?? [];

  const memberEmails = new Set(members.map((m) => m.email.trim().toLowerCase()).filter(Boolean));
  const inviteEmails = new Set(invites.filter((i) => !i.accepted).map((i) => i.email.trim().toLowerCase()).filter(Boolean));
  const seen = new Set<string>();
  const out: ParsedInviteAddress[] = [];

  for (const raw of parts) {
    const angle = raw.match(/^(.*?)<([^<>]+)>$/);
    const email = (angle ? angle[2]! : raw).trim().toLowerCase();
    const display = angle ? angle[1]!.replace(/^["'\s]+|["'\s]+$/g, '') : '';
    const label = display ? `${display} (${email})` : raw;

    if (!email || !email.includes('@')) {
      out.push({ raw, email, label, ok: false, reason: 'Missing an @ and domain (for example, sam@example.com).' });
      continue;
    }
    if (!EMAIL_RE.test(email) || email.length > 320) {
      out.push({ raw, email, label, ok: false, reason: 'Enter a complete email address with a domain.' });
      continue;
    }
    if (seen.has(email)) {
      out.push({ raw, email, label, ok: false, reason: 'Listed twice: remove one copy.' });
      continue;
    }
    seen.add(email);
    if (memberEmails.has(email)) {
      out.push({ raw, email, label, ok: false, reason: 'Already in this team.' });
      continue;
    }
    if (inviteEmails.has(email)) {
      out.push({ raw, email, label, ok: false, reason: 'Already invited. Copy their message from People.' });
      continue;
    }
    out.push({ raw, email, label, ok: true });
  }
  return out;
}

// ── Friendly invite message & failure advice ─────────────────────────────────────────────────────────

export function formatInviteMessage(opts: {
  teamName: string;
  email: string;
  link?: string;
  website?: string;
  code?: string;
}): string {
  const lines: string[] = [
    `Hi, you’ve been invited to join ${opts.teamName} in Ironleaf.`,
    '',
  ];
  const primaryLink = opts.website || opts.link;
  if (primaryLink) lines.push(`Invite link: ${primaryLink}`);
  if (opts.link && opts.website && opts.link !== opts.website) {
    lines.push(`App link: ${opts.link}`);
  }
  if (opts.code) lines.push(`Join code: ${opts.code}`);
  lines.push(
    '',
    'To join:',
    '1. Open Ironleaf and go to Team → Join a team.',
    `2. Paste this message into the invite box and sign in with ${opts.email}.`,
  );
  return lines.join('\n');
}

export function inviteFailureWithFix(problem?: string): string {
  const text = String(problem ?? '').trim();
  if (!text) return 'Could not send this invite. Try again in a moment.';
  const lower = text.toLowerCase();
  if (lower.includes('seat')) return 'All seats are taken. Add seats in Team → Settings, then try again.';
  if (lower.includes('already in the team') || lower.includes('already_member')) return 'Already in the team. You can see them in the People tab.';
  if (lower.includes('already has an invite') || lower.includes('invite_exists')) return 'Already invited. Copy their invite message from the People tab.';
  if (lower.includes('complete email') || lower.includes('email address')) return 'Check the spelling of this email address and try again.';
  if (lower.includes('keyring')) return 'Set up your computer’s system keyring, then try again.';
  if (lower.includes('network') || lower.includes('reached') || lower.includes('offline')) return 'Check your internet connection and try again.';
  if (lower.includes('owner')) return 'Only the team owner can invite admins. Choose Member or Viewer instead.';
  return text.endsWith('.') ? text : `${text}.`;
}

// ── Initials, person tones, errors & relative times ──────────────────────────────────────────────────

export type PersonTone = 1 | 2 | 3 | 4 | 5 | 6;

/** One-letter initial for a single-word name ("Avery" -> "A"), first and last for two or more words ("Avery Moss" -> "AM"). */
export function personInitials(name?: string | null, email?: string | null): string {
  const clean = (name ?? '').trim();
  if (clean) {
    const words = clean.split(/\s+/u).filter(Boolean);
    if (words.length >= 2) return `${[...words[0]!][0] ?? ''}${[...words[words.length - 1]!][0] ?? ''}`;
    return [...words[0]!][0] ?? '?';
  }
  const local = (email ?? '').split('@')[0]?.replace(/[^a-zA-Z0-9]+/g, ' ').trim() ?? '';
  if (local) {
    const parts = local.split(/\s+/u).filter(Boolean);
    if (parts.length >= 2) return `${parts[0]![0]}${parts[parts.length - 1]![0]}`;
    return local[0] ?? '?';
  }
  return '?';
}

/** Deterministic colour tone (1..6) for a person, consistent across Team Home, People, Live notes, cursors and comments. */
export function personTone(seed: string): PersonTone {
  const clean = (seed ?? '').trim().toLowerCase();
  if (!clean) return 1;
  let h = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    h ^= clean.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((Math.abs(h) % 6) + 1) as PersonTone;
}

const DISTINCT_TONE_ORDER: readonly PersonTone[] = [1, 3, 4, 2, 5, 6];

/** Resolves a display name or member record to the person's one consistent tone across the app.
 *  When the team roster is provided, the first 6 members always receive distinct colours (no collisions). */
export function memberTone(
  who: string | { accountId?: string; name?: string | null; email?: string | null },
  members: readonly TeamsMemberView[] = [],
): PersonTone {
  const indexInRoster = (accountId: string): PersonTone | null => {
    if (!members.length) return null;
    const sorted = [...members].sort((a, b) => a.accountId.localeCompare(b.accountId));
    const idx = sorted.findIndex((m) => m.accountId === accountId);
    if (idx < 0) return null;
    return DISTINCT_TONE_ORDER[idx % DISTINCT_TONE_ORDER.length]!;
  };

  const matchMemberByLabel = (raw: string): { accountId: string; name: string; email: string; me: boolean } | undefined => {
    const direct = teamPerson(members, raw);
    if (direct) return direct;
    const clean = raw.trim().toLowerCase();
    if (!clean) return undefined;
    const firstMatches = members.filter((m) => {
      const first = (m.name ?? '').trim().toLowerCase().split(/\s+/)[0];
      return first && first === clean;
    });
    return firstMatches.length === 1 ? firstMatches[0] : undefined;
  };

  if (typeof who === 'string') {
    const matched = matchMemberByLabel(who);
    if (matched) return indexInRoster(matched.accountId) ?? personTone(matched.accountId || personLabel(matched));
    return personTone(who);
  }
  if (who.accountId) {
    return indexInRoster(who.accountId) ?? personTone(who.accountId);
  }
  const label = (who.name ?? '').trim() || (who.email ?? '').trim();
  const matched = label ? matchMemberByLabel(label) : undefined;
  if (matched) return indexInRoster(matched.accountId) ?? personTone(matched.accountId || personLabel(matched));
  return personTone(label);
}

/** Detects expired or rejected access tokens so we show one calm sentence instead of raw server details. */
export function isExpiredSignInError(message?: string | null): boolean {
  const text = String(message ?? '').trim();
  if (!text) return false;
  return /access token is not valid|sign-in has run out|token.*expired|wrong issuer|bad signature|invalid_token/i.test(text);
}

export function isOfflineError(message?: string | null): boolean {
  const text = String(message ?? '').trim();
  if (!text) return false;
  return /could not be reached|network didn’t answer|network didn't answer|offline|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|fetch failed/i.test(text);
}

export function cleanTeamError(message?: string | null): string {
  const text = String(message ?? '').trim();
  if (!text) return '';
  if (isExpiredSignInError(text)) return 'Your sign-in has run out.';
  if (isOfflineError(text)) return 'Could not reach the team service right now.';
  return text;
}

export const ROLE_INFO: Record<Role, { label: string; summary: string }> = {
  owner: { label: 'Owner', summary: 'Manages billing, roles, spaces and rules' },
  admin: { label: 'Admin', summary: 'Invites people, makes spaces and sets rules' },
  member: { label: 'Member', summary: 'Reads and edits notes in spaces' },
  viewer: { label: 'Viewer', summary: 'Reads notes in spaces' },
};

export const SPACE_ICONS = [
  { id: 'folder', label: 'Folder' },
  { id: 'book', label: 'Handbook' },
  { id: 'doc', label: 'Notes' },
  { id: 'task', label: 'Tasks' },
  { id: 'board', label: 'Board' },
  { id: 'calendar', label: 'Schedule' },
  { id: 'people', label: 'People' },
  { id: 'inbox', label: 'Counter' },
  { id: 'tag', label: 'Jobs' },
  { id: 'bookmark', label: 'Pinned' },
  { id: 'chat', label: 'Updates' },
  { id: 'clock', label: 'Rosters' },
] as const;

export const SPACE_COLOURS = [
  { id: 'sage', label: 'Sage' },
  { id: 'teal', label: 'Teal' },
  { id: 'sky', label: 'Sky' },
  { id: 'ochre', label: 'Ochre' },
  { id: 'plum', label: 'Plum' },
  { id: 'rose', label: 'Rose' },
  { id: 'clay', label: 'Clay' },
  { id: 'slate', label: 'Slate' },
] as const;

export function defaultSpaceIcon(name?: string | null): string {
  const lower = (name ?? '').trim().toLowerCase();
  if (/handbook|guide|manual|policy|policies/.test(lower)) return 'book';
  if (/workshop|build|site|tools|cut|job|project/.test(lower)) return 'board';
  if (/front|counter|desk|shop|client|customer|intake/.test(lower)) return 'inbox';
  if (/roster|schedule|calendar|shift/.test(lower)) return 'calendar';
  if (/task|todo|check/.test(lower)) return 'task';
  return 'folder';
}

export function defaultSpaceColour(seed: string): string {
  const lower = (seed ?? '').trim().toLowerCase();
  if (/workshop|build|site|tools|cut|job|project/.test(lower)) return 'ochre';
  if (/front|counter|desk|\bshop\b|client|customer/.test(lower)) return 'teal';
  if (/handbook|guide|manual|policy|policies/.test(lower)) return 'sky';
  if (/roster|schedule|calendar|shift/.test(lower)) return 'plum';
  const colours = ['sage', 'teal', 'ochre', 'sky', 'clay', 'slate'] as const;
  let sum = 0;
  for (let i = 0; i < lower.length; i++) sum = (sum * 31 + lower.charCodeAt(i)) >>> 0;
  return colours[sum % colours.length]!;
}

export function relativeWhen(timestamp: number, now = Date.now()): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '';
  const diff = Math.max(0, now - timestamp);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'Just now';
  if (mins === 1) return '1 minute ago';
  if (mins < 60) return `${mins} minutes ago`;
  const hours = Math.floor(mins / 60);
  if (hours === 1) return '1 hour ago';
  if (hours < 24) return `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return new Date(timestamp).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
}

export function shortDay(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
}

export function fullDay(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function shortClock(timestamp: number): string {
  return new Date(timestamp)
    .toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })
    .replace(/\s?([ap])\.?m\.?/i, ' $1m');
}

export function dueLabel(due: string, todayIso: string): { text: string; tone: 'late' | 'today' | 'soon' | 'normal' } {
  if (due < todayIso) {
    const yesterday = addDays(todayIso, -1);
    const dateWord = due === yesterday ? 'Yesterday' : shortDay(Date.parse(`${due}T00:00:00`));
    return { text: `Late, ${dateWord}`, tone: 'late' };
  }
  if (due === todayIso) return { text: 'Today', tone: 'today' };
  if (due === addDays(todayIso, 1)) return { text: 'Tomorrow', tone: 'soon' };
  const weekEnd = addDays(todayIso, 6);
  const ts = Date.parse(`${due}T00:00:00`);
  if (due <= weekEnd) {
    const wd = new Date(ts).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
    return { text: wd, tone: 'soon' };
  }
  return { text: shortDay(ts), tone: 'normal' };
}

// ── Space summaries & team tasks ─────────────────────────────────────────────────────────────────────

const foldPath = (rel: string) => rel.replace(/\\/g, '/').normalize('NFC').toLowerCase();

export function pathInSpace(rel: string, folder: string): boolean {
  const r = foldPath(rel);
  const f = foldPath(folder).replace(/\/+$/, '');
  return !f || r === f || r.startsWith(`${f}/`);
}

export interface SpaceRecentNote {
  path: string;
  title: string;
  mtime: number;
  who: string;
}

export interface SpaceSummary {
  noteCount: number;
  lastChanged: number | null;
  latestNotes: SpaceRecentNote[];
  openTaskCount: number;
  lateTaskCount: number;
}

export function spaceSummary(
  space: TeamsVaultView,
  notes: readonly NoteMeta[],
  liveChanges: readonly { path: string; at: number; who?: string; deleted?: boolean }[] = [],
  openTasks: readonly TeamTaskItem[] = [],
): SpaceSummary {
  if (!space.here) {
    return { noteCount: 0, lastChanged: null, latestNotes: [], openTaskCount: 0, lateTaskCount: 0 };
  }
  const folder = space.folder ?? '';
  const whoByPath = new Map<string, { who: string; at: number }>();
  let latest = 0;
  for (const change of liveChanges) {
    if (change.deleted || !pathInSpace(change.path, folder)) continue;
    if (change.at > latest) latest = change.at;
    const prev = whoByPath.get(foldPath(change.path));
    if (!prev || change.at > prev.at) {
      const cleanWho = (change.who ?? '').trim();
      whoByPath.set(foldPath(change.path), {
        who: cleanWho && cleanWho !== 'Someone' ? cleanWho : '',
        at: change.at,
      });
    }
  }

  const matchedNotes: SpaceRecentNote[] = [];
  for (const note of notes) {
    if (!pathInSpace(note.path, folder)) continue;
    const live = whoByPath.get(foldPath(note.path));
    const at = Math.max(note.mtime || 0, live?.at ?? 0);
    if (at > latest) latest = at;
    matchedNotes.push({
      path: note.path,
      title: note.label || note.title,
      mtime: at,
      who: live?.who ?? '',
    });
  }
  matchedNotes.sort((a, b) => b.mtime - a.mtime || a.title.localeCompare(b.title, 'en-AU'));

  let openTaskCount = 0;
  let lateTaskCount = 0;
  for (const item of openTasks) {
    if (item.spaceId === space.id || pathInSpace(item.task.path, folder)) {
      openTaskCount++;
      if (item.late) lateTaskCount++;
    }
  }

  return {
    noteCount: matchedNotes.length,
    lastChanged: latest || null,
    latestNotes: matchedNotes.slice(0, 3),
    openTaskCount,
    lateTaskCount,
  };
}

const OWNER_MARKER_RE = /<!-- team-owner:([a-f0-9-]{36}) -->/g;

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Resolves who a team task is assigned to: hidden owner mark, em-dash tail, or @Name mention. */
export function taskAssignee(task: Pick<VaultTask, 'text' | 'words'>, members: readonly TeamsMemberView[]): TeamsMemberView | null {
  const markers = [...task.text.matchAll(OWNER_MARKER_RE)];
  for (const match of markers) {
    const found = members.find((m) => m.accountId === match[1]);
    if (found) return found;
  }
  const identity = splitLineIdentity(task.words);
  if (identity.owner) {
    const matched = teamPerson(members, identity.owner);
    if (matched) {
      const found = members.find((m) => m.accountId === matched.accountId);
      if (found) return found;
    }
  }
  // Match @Name (longest member labels first so "Avery Moss" beats "Avery").
  const sorted = [...members].sort((a, b) => personLabel(b).length - personLabel(a).length);
  const plain = task.text.replace(/<!--[\s\S]*?-->/g, ' ');
  for (const member of sorted) {
    const label = personLabel(member);
    if (!label) continue;
    const re = new RegExp(`(?:^|[\\s(])@${escapeRegex(label)}(?=$|[^\\p{L}\\p{N}_@])`, 'iu');
    if (re.test(plain)) return member;
    if (member.email) {
      const emailRe = new RegExp(`(?:^|[\\s(])@${escapeRegex(member.email)}(?=$|[^\\p{L}\\p{N}_@])`, 'iu');
      if (emailRe.test(plain)) return member;
    }
  }
  // Fallback: match a unique first-name @mention (e.g. @Blair -> Blair Patel).
  const firstCounts = new Map<string, number>();
  for (const member of members) {
    const first = personLabel(member).split(/\s+/)[0]?.toLowerCase() ?? '';
    if (first.length >= 2) firstCounts.set(first, (firstCounts.get(first) ?? 0) + 1);
  }
  for (const member of sorted) {
    const first = personLabel(member).split(/\s+/)[0] ?? '';
    if (first.length < 2 || firstCounts.get(first.toLowerCase()) !== 1) continue;
    const firstRe = new RegExp(`(?:^|[\\s(])@${escapeRegex(first)}(?=$|[^\\p{L}\\p{N}_@])`, 'iu');
    if (firstRe.test(plain)) return member;
  }
  return null;
}

/** Strips trailing @Assignee or dash-Assignee from task words when shown inside that person's column. */
export function cleanTaskWords(words: string, assignee: TeamsMemberView | null): string {
  let out = words.trim();
  if (!assignee) return out;
  const label = personLabel(assignee);
  if (!label) return out;
  const atRe = new RegExp(`(?:^|\\s)@${escapeRegex(label)}(?=$|[^\\p{L}\\p{N}_@])`, 'giu');
  out = out.replace(atRe, ' ');
  const first = label.split(/\s+/)[0] ?? '';
  if (first && first.toLowerCase() !== label.toLowerCase()) {
    const firstAtRe = new RegExp(`(?:^|\\s)@${escapeRegex(first)}(?=$|[^\\p{L}\\p{N}_@])`, 'giu');
    out = out.replace(firstAtRe, ' ');
  }
  const dashRe = new RegExp(`\\s+[\u2014\u2013]\\s+${escapeRegex(label)}\\s*$`, 'iu');
  out = out.replace(dashRe, '');
  return out.replace(/\s+/g, ' ').trim() || words.trim();
}

export interface TeamTaskItem {
  task: VaultTask;
  assignee: TeamsMemberView | null;
  spaceId: string;
  spaceName: string;
  spaceFolder: string;
  late: boolean;
  dueToday: boolean;
  dueThisWeek: boolean;
}

/** Every open task inside this team's mounted spaces, sorted late first then soonest due date. */
export function teamOpenTasks(
  tasks: readonly VaultTask[],
  vaults: readonly TeamsVaultView[],
  members: readonly TeamsMemberView[],
  todayIso = isoOf(new Date()),
): TeamTaskItem[] {
  const mounted = vaults.filter((v) => v.here);
  if (!mounted.length) return [];
  const weekEnd = addDays(todayIso, 6);
  const out: TeamTaskItem[] = [];

  for (const task of tasks) {
    if (task.done) continue;
    const space = mounted.find((v) => pathInSpace(task.path, v.folder ?? ''));
    if (!space) continue;
    const assignee = taskAssignee(task, members);
    const late = !!task.due && task.due < todayIso;
    const dueToday = task.due === todayIso;
    const dueThisWeek = !!task.due && task.due >= todayIso && task.due <= weekEnd;
    out.push({
      task,
      assignee,
      spaceId: space.id,
      spaceName: space.name ?? 'Shared space',
      spaceFolder: space.folder ?? '',
      late,
      dueToday,
      dueThisWeek,
    });
  }

  return out.sort((a, b) => {
    if (a.late !== b.late) return a.late ? -1 : 1;
    if (a.task.due && b.task.due) return a.task.due.localeCompare(b.task.due) || a.task.words.localeCompare(b.task.words, 'en-AU');
    if (a.task.due) return -1;
    if (b.task.due) return 1;
    return a.task.words.localeCompare(b.task.words, 'en-AU');
  });
}

/** Tasks in this team's mounted spaces assigned to the current user (`me`). */
export function teamTasksForMe(
  tasks: readonly VaultTask[],
  vaults: readonly TeamsVaultView[],
  members: readonly TeamsMemberView[],
): VaultTask[] {
  const me = members.find((m) => m.me);
  if (!me) return [];
  return teamOpenTasks(tasks, vaults, members)
    .filter((item) => item.assignee?.accountId === me.accountId)
    .map((item) => item.task);
}

export interface PersonTaskColumn {
  key: string;
  member: TeamsMemberView | null;
  label: string;
  tasks: TeamTaskItem[];
  lateCount: number;
}

export function teamTasksByPerson(openTasks: readonly TeamTaskItem[], members: readonly TeamsMemberView[]): PersonTaskColumn[] {
  const byId = new Map<string, TeamTaskItem[]>();
  const unassigned: TeamTaskItem[] = [];
  for (const member of members) byId.set(member.accountId, []);
  for (const item of openTasks) {
    if (item.assignee && byId.has(item.assignee.accountId)) {
      byId.get(item.assignee.accountId)!.push(item);
    } else {
      unassigned.push(item);
    }
  }
  const cols: PersonTaskColumn[] = members.map((member) => {
    const list = byId.get(member.accountId) ?? [];
    return {
      key: member.accountId,
      member,
      label: personLabel(member),
      tasks: list,
      lateCount: list.filter((t) => t.late).length,
    };
  });
  if (unassigned.length > 0) {
    cols.push({
      key: 'unassigned',
      member: null,
      label: 'Unassigned',
      tasks: unassigned,
      lateCount: unassigned.filter((t) => t.late).length,
    });
  }
  return cols;
}

export interface TeamWeekDay {
  iso: string;
  weekday: string;
  dayNum: string;
  monthShort: string;
  heading: string;
  isToday: boolean;
  tasks: TeamTaskItem[];
}

export function teamWeekSchedule(openTasks: readonly TeamTaskItem[], today = new Date()): TeamWeekDay[] {
  const todayIso = isoOf(today);
  const days: TeamWeekDay[] = [];
  for (let offset = 0; offset < 7; offset++) {
    const iso = addDays(todayIso, offset);
    const d = new Date(`${iso}T00:00:00`);
    const weekday = d.toLocaleDateString('en-AU', { weekday: 'short' });
    const dayNum = String(d.getDate());
    const monthShort = d.toLocaleDateString('en-AU', { month: 'short' });
    const heading = offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : `${weekday} ${dayNum} ${monthShort}`;
    days.push({
      iso,
      weekday,
      dayNum,
      monthShort,
      heading,
      isToday: offset === 0,
      tasks: openTasks.filter((item) => item.task.due === iso),
    });
  }
  return days;
}

/** One plain Australian English sentence about the team's day, worked out from real facts. */
export function teamDaySummary(opts: {
  openTasks: readonly TeamTaskItem[];
  changedThisWeek: number;
  spaceCount: number;
  members: readonly TeamsMemberView[];
}): string {
  const late = opts.openTasks.filter((t) => t.late);
  const dueWeek = opts.openTasks.filter((t) => t.dueThisWeek);
  const byPerson = new Map<string, { name: string; count: number; late: number }>();
  for (const item of opts.openTasks) {
    if (!item.assignee) continue;
    const entry = byPerson.get(item.assignee.accountId) ?? { name: personLabel(item.assignee), count: 0, late: 0 };
    entry.count++;
    if (item.late) entry.late++;
    byPerson.set(item.assignee.accountId, entry);
  }
  const ranked = [...byPerson.values()].sort((a, b) => b.count - a.count || b.late - a.late || a.name.localeCompare(b.name, 'en-AU'));
  const busiest = ranked[0];
  const clearLeader = busiest && (ranked.length === 1 || busiest.count > ranked[1]!.count);

  const parts: string[] = [];
  if (late.length > 0) {
    parts.push(`${plural(late.length, 'task')} ${late.length === 1 ? 'is' : 'are'} late.`);
  } else if (dueWeek.length > 0) {
    parts.push(`${plural(dueWeek.length, 'task')} due this week.`);
  } else if (opts.openTasks.length > 0) {
    parts.push(`${plural(opts.openTasks.length, 'open task')} across ${plural(opts.spaceCount, 'space')}.`);
  }

  if (clearLeader && busiest.count >= 2) {
    parts.push(`${busiest.name} has the most on.`);
  } else if (parts.length === 0) {
    if (opts.changedThisWeek > 0) {
      parts.push(`${plural(opts.changedThisWeek, 'note')} changed this week across ${plural(opts.spaceCount, 'space')}.`);
    } else if (opts.spaceCount > 0) {
      parts.push(`All quiet across ${plural(opts.spaceCount, 'space')} today.`);
    } else {
      parts.push('Create your first shared space to start working together.');
    }
  }
  return parts.join(' ');
}

export interface TimelineEntry {
  key: string;
  path: string;
  title: string;
  who: string;
  at: number;
  spaceName: string;
  unread: boolean;
  deleted: boolean;
}

export interface TimelineDayGroup {
  dayIso: string;
  heading: string;
  items: TimelineEntry[];
}

export function groupActivityByDay(
  liveChanges: readonly { vaultId?: string; teamId?: string; seq: number; path: string; who: string; at: number; deleted?: boolean }[],
  notes: readonly NoteMeta[],
  vaults: readonly TeamsVaultView[],
  unreadSet: ReadonlySet<string>,
  today = new Date(),
  limit = 24,
): TimelineDayGroup[] {
  const mounted = vaults.filter((v) => v.here);
  const spaceFor = (rel: string) => mounted.find((v) => pathInSpace(rel, v.folder ?? ''))?.name ?? 'Shared space';
  const titleFor = (rel: string) => {
    const hit = notes.find((n) => foldPath(n.path) === foldPath(rel));
    if (hit) return hit.label || hit.title;
    return rel.split('/').at(-1)?.replace(/\.md$/i, '') ?? rel;
  };

  const seenPaths = new Set<string>();
  const entries: TimelineEntry[] = [];

  for (const ch of liveChanges) {
    const cleanWho = ch.who.trim();
    const who = cleanWho && cleanWho !== 'Someone' ? cleanWho : '';
    seenPaths.add(foldPath(ch.path));
    entries.push({
      key: `live:${ch.vaultId ?? ''}:${ch.seq}`,
      path: ch.path,
      title: titleFor(ch.path),
      who,
      at: ch.at,
      spaceName: spaceFor(ch.path),
      unread: unreadSet.has(ch.path),
      deleted: !!ch.deleted,
    });
  }

  for (const note of notes) {
    if (!mounted.some((v) => pathInSpace(note.path, v.folder ?? ''))) continue;
    if (seenPaths.has(foldPath(note.path))) continue;
    entries.push({
      key: `note:${note.path}`,
      path: note.path,
      title: note.label || note.title,
      who: '',
      at: note.mtime,
      spaceName: spaceFor(note.path),
      unread: unreadSet.has(note.path),
      deleted: false,
    });
  }

  entries.sort((a, b) => b.at - a.at);
  const trimmed = entries.slice(0, limit);
  const todayIso = isoOf(today);
  const yesterdayIso = addDays(todayIso, -1);
  const groups = new Map<string, TimelineDayGroup>();

  for (const item of trimmed) {
    const d = new Date(item.at || today.getTime());
    const dayIso = isoOf(d);
    let group = groups.get(dayIso);
    if (!group) {
      const heading = dayIso === todayIso
        ? 'Today'
        : dayIso === yesterdayIso
          ? 'Yesterday'
          : d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
      group = { dayIso, heading, items: [] };
      groups.set(dayIso, group);
    }
    group.items.push(item);
  }
  return [...groups.values()];
}

/** Reassigns a markdown task line to another team member (preserving checkbox, text, and due date). */
export function reassignTaskLine(
  rawLine: string,
  target: TeamsMemberView | null,
  members: readonly TeamsMemberView[],
): string {
  let line = rawLine.replace(/\s*<!-- team-owner:[a-f0-9-]{36} -->/g, '');
  const sorted = [...members].sort((a, b) => personLabel(b).length - personLabel(a).length);
  const firstCounts = new Map<string, number>();
  for (const m of members) {
    const first = personLabel(m).split(/\s+/)[0]?.toLowerCase() ?? '';
    if (first.length >= 2) firstCounts.set(first, (firstCounts.get(first) ?? 0) + 1);
  }
  for (const m of sorted) {
    const label = personLabel(m);
    if (!label) continue;
    line = line.replace(new RegExp(`(?:^|\\s)@${escapeRegex(label)}(?=$|[^\\p{L}\\p{N}_@])`, 'giu'), ' ');
    const first = label.split(/\s+/)[0] ?? '';
    if (first.length >= 2 && first.toLowerCase() !== label.toLowerCase() && firstCounts.get(first.toLowerCase()) === 1) {
      line = line.replace(new RegExp(`(?:^|\\s)@${escapeRegex(first)}(?=$|[^\\p{L}\\p{N}_@])`, 'giu'), ' ');
    }
    line = line.replace(new RegExp(`\\s+[\u2014\u2013]\\s+${escapeRegex(label)}(?=\\s|$|📅|⏰)`, 'giu'), '');
  }
  line = line.replace(/[ \t]{2,}/g, ' ').trimEnd();
  if (!target) return line;
  const mark = `@${personLabel(target).replace(/[<>\r\n]/g, '').trim()}`;
  const dueIdx = line.search(/\s+(?:[📅⏰]|@due\()/u);
  if (dueIdx >= 0) {
    return `${line.slice(0, dueIdx)} ${mark}${line.slice(dueIdx)}`;
  }
  return `${line} ${mark}`;
}

// ── People + Invites unified table ───────────────────────────────────────────────────────────────────

export interface TeamTableRow {
  key: string;
  kind: 'member' | 'invite';
  accountId?: string;
  inviteId?: string;
  name: string;
  email: string;
  initials: string;
  role: Role;
  me: boolean;
  waiting: boolean;
  expires?: number;
  statusText: string;
  canChangeRole: boolean;
  canRemove: boolean;
  canWithdraw: boolean;
  canLeave: boolean;
  canPairDevice: boolean;
  inviteMessage?: string;
  inviteLink?: string;
  inviteWebsite?: string;
}

const ROLE_ORDER: Record<Role, number> = { owner: 0, admin: 1, member: 2, viewer: 3 };

/** Effective role: the owner must never show as Member. */
export function effectiveMemberRole(member: TeamsMemberView, team: NonNullable<TeamsView['team']>): Role {
  if (member.role === 'owner') return 'owner';
  if (member.me && team.isOwner) return 'owner';
  return member.role;
}

export function buildPeopleRows(view: TeamsView): TeamTableRow[] {
  const team = view.team;
  if (!team) return [];
  const hasAnyVaultKey = view.vaults.some((v) => v.hasKey);
  const invitesByEmail = new Map<string, TeamsView['invites'][number]>();
  for (const inv of view.invites) {
    invitesByEmail.set(inv.email.trim().toLowerCase(), inv);
  }

  const memberEmails = new Set<string>();
  const memberRows: TeamTableRow[] = view.members
    .map((member) => {
      const role = effectiveMemberRole(member, team);
      const emailKey = member.email.trim().toLowerCase();
      if (emailKey) memberEmails.add(emailKey);
      const matchedInvite = emailKey ? invitesByEmail.get(emailKey) : undefined;
      const displayName = member.name.trim() || member.email || 'Team member';
      const inviteMessage = matchedInvite && (matchedInvite.link || matchedInvite.website || matchedInvite.code)
        ? formatInviteMessage({
            teamName: team.name,
            email: matchedInvite.email,
            link: matchedInvite.link,
            website: matchedInvite.website,
            code: matchedInvite.code,
          })
        : undefined;

      return {
        key: `member:${member.accountId}`,
        kind: 'member' as const,
        accountId: member.accountId,
        name: displayName,
        email: member.email,
        initials: personInitials(member.name, member.email),
        role,
        me: member.me,
        waiting: !!member.waiting,
        statusText: member.waiting ? 'Waiting' : 'In the team',
        // Nobody can change their own or the owner's role; only the owner can change others' roles.
        canChangeRole: team.isOwner && !member.me && role !== 'owner',
        canRemove: !member.me && role !== 'owner' && (team.isOwner || (team.canAdmin && role !== 'admin')),
        canWithdraw: false,
        canLeave: member.me && role !== 'owner',
        canPairDevice: member.me && hasAnyVaultKey,
        inviteMessage,
        inviteLink: matchedInvite?.link,
        inviteWebsite: matchedInvite?.website,
      };
    })
    .sort((a, b) => {
      const roleDiff = ROLE_ORDER[a.role] - ROLE_ORDER[b.role];
      if (roleDiff !== 0) return roleDiff;
      if (a.me !== b.me) return a.me ? -1 : 1;
      return a.name.localeCompare(b.name, 'en-AU');
    });

  const inviteRows: TeamTableRow[] = view.invites
    .filter((inv) => !inv.accepted && !memberEmails.has(inv.email.trim().toLowerCase()))
    .map((inv) => {
      const hasDetails = !!(inv.link || inv.website || inv.code);
      return {
        key: `invite:${inv.id}`,
        kind: 'invite' as const,
        inviteId: inv.id,
        name: inv.email,
        email: inv.email,
        initials: personInitials('', inv.email),
        role: inv.role,
        me: false,
        waiting: true,
        expires: inv.expires,
        statusText: inv.expires > 0 ? `Invited, expires ${shortDay(inv.expires)}` : 'Invited',
        canChangeRole: false,
        canRemove: false,
        canWithdraw: team.canAdmin,
        canLeave: false,
        canPairDevice: false,
        inviteMessage: hasDetails
          ? formatInviteMessage({
              teamName: team.name,
              email: inv.email,
              link: inv.link,
              website: inv.website,
              code: inv.code,
            })
          : undefined,
        inviteLink: inv.link,
        inviteWebsite: inv.website,
      };
    });

  return [...memberRows, ...inviteRows];
}

// ── Team policy UI state <-> JSON document (preserving unknown fields) ───────────────────────────────

export const POLICY_PROVIDERS: readonly { id: ManagedProviderKind; label: string }[] = [
  { id: 'anthropic', label: 'Anthropic' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'google', label: 'Google' },
  { id: 'ollama', label: 'Ollama (on this PC)' },
  { id: 'custom', label: 'Custom endpoint' },
];

export interface TeamPolicyFormState {
  restrictProviders: boolean;
  allowedProviders: ManagedProviderKind[];
  allowPersonalKeys: boolean;
  mcpAllowed: boolean;
  mcpMaxLevel: 'read' | 'edit';
  askBeforeChanges: boolean;
  recordAiAccess: boolean;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function policyDocToForm(doc: unknown): TeamPolicyFormState {
  const p = (isRecord(doc) ? doc : {}) as ManagedPolicy;
  const ai = isRecord(p.ai) ? p.ai : {};
  const mcp = isRecord(p.mcp) ? p.mcp : {};
  const ask = isRecord(p.askBeforeChanges) ? p.askBeforeChanges : {};
  const audit = isRecord(p.audit) ? p.audit : {};

  const validKinds = new Set<string>(POLICY_PROVIDERS.map((x) => x.id));
  const allowedRaw = Array.isArray(ai.allowedProviders)
    ? ai.allowedProviders.filter((k): k is ManagedProviderKind => typeof k === 'string' && validKinds.has(k))
    : null;

  return {
    restrictProviders: allowedRaw !== null,
    allowedProviders: allowedRaw ?? POLICY_PROVIDERS.map((x) => x.id),
    allowPersonalKeys: ai.allowPersonalKeys !== false,
    mcpAllowed: mcp.allowed !== false,
    mcpMaxLevel: mcp.maxLevel === 'read' ? 'read' : 'edit',
    askBeforeChanges: ask.forceOn === true,
    recordAiAccess: audit.uploadAgentAccess === true,
  };
}

/** Merges form choices into the existing team policy document while keeping all unknown keys intact. */
export function mergeTeamPolicy(existing: unknown, form: TeamPolicyFormState): Record<string, unknown> {
  const out: Record<string, unknown> = isRecord(existing) ? structuredClone(existing) : {};

  // ai
  const ai: Record<string, unknown> = isRecord(out.ai) ? { ...out.ai } : {};
  if (form.restrictProviders) ai.allowedProviders = [...form.allowedProviders];
  else delete ai.allowedProviders;
  if (!form.allowPersonalKeys) ai.allowPersonalKeys = false;
  else delete ai.allowPersonalKeys;
  if (Object.keys(ai).length) out.ai = ai;
  else delete out.ai;

  // mcp
  const mcp: Record<string, unknown> = isRecord(out.mcp) ? { ...out.mcp } : {};
  if (!form.mcpAllowed) {
    mcp.allowed = false;
    delete mcp.maxLevel;
  } else {
    delete mcp.allowed;
    if (form.mcpMaxLevel === 'read') mcp.maxLevel = 'read';
    else delete mcp.maxLevel;
  }
  if (Object.keys(mcp).length) out.mcp = mcp;
  else delete out.mcp;

  // askBeforeChanges
  const ask: Record<string, unknown> = isRecord(out.askBeforeChanges) ? { ...out.askBeforeChanges } : {};
  if (form.askBeforeChanges) ask.forceOn = true;
  else delete ask.forceOn;
  if (Object.keys(ask).length) out.askBeforeChanges = ask;
  else delete out.askBeforeChanges;

  // audit
  const audit: Record<string, unknown> = isRecord(out.audit) ? { ...out.audit } : {};
  if (form.recordAiAccess) audit.uploadAgentAccess = true;
  else delete audit.uploadAgentAccess;
  if (Object.keys(audit).length) out.audit = audit;
  else delete out.audit;

  return out;
}

// ── Join progress & inviter label ────────────────────────────────────────────────────────────────────

export function inviterLabel(view: TeamsView | null): string {
  if (!view?.team) return 'the inviter’s PC';
  const admin = view.members.find((m) => !m.me && (m.role === 'owner' || m.role === 'admin'));
  if (!admin) return 'the inviter’s PC';
  const name = personLabel(admin);
  return name ? `${name}’s PC` : 'the inviter’s PC';
}

export interface JoinStep {
  id: 'signed-in' | 'invite-found' | 'waiting-inviter' | 'spaces-ready';
  label: string;
  state: 'done' | 'active' | 'pending';
}

export function joinProgressSteps(view: TeamsView | null): { active: boolean; waitingForInviter: boolean; steps: JoinStep[] } {
  const signedIn = !!view && view.status !== 'signed-out';
  const inTeam = !!view?.team;
  const hasWaitingVaults = !!view?.vaults.some((v) => !v.hasKey);
  const isJoining = !!view?.joinPending || (!!view?.joining && (!inTeam || hasWaitingVaults));
  const waitingForInviter = isJoining && signedIn && (!inTeam || hasWaitingVaults);
  const inviter = inviterLabel(view);

  const step1Done = signedIn;
  const step2Done = !!view?.joinPending || !!view?.joining || inTeam;
  const step3Done = inTeam && !hasWaitingVaults;
  const step4Done = inTeam && !hasWaitingVaults && !view?.joinPending;

  const steps: JoinStep[] = [
    { id: 'signed-in', label: 'Signed in', state: step1Done ? 'done' : 'active' },
    { id: 'invite-found', label: 'Invite found', state: step2Done ? 'done' : step1Done ? 'active' : 'pending' },
    {
      id: 'waiting-inviter',
      label: `Waiting for ${inviter} to let you in`,
      state: step3Done ? 'done' : step1Done && step2Done ? 'active' : 'pending',
    },
    { id: 'spaces-ready', label: 'Spaces ready', state: step4Done ? 'done' : step3Done ? 'active' : 'pending' },
  ];

  return { active: isJoining, waitingForInviter, steps };
}
