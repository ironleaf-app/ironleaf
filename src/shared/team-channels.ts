// SPDX-License-Identifier: AGPL-3.0-or-later
// Pure domain logic for Team Channels & threaded chat: channel/message models, inline token parsing
// (`[[Note]]`, `#tag`, `@Person` -> clickable EntityRef chips), task/decision/recap converters,
// and offline-friendly plain Markdown channel log serialization.

import type { EntityRef } from './entity-ref';

export type ChannelMessageKind = 'message' | 'recap' | 'decision' | 'task';

export type TeamPresenceStatus = 'online' | 'active' | 'away';

export interface TeamPresenceMember {
  accountId: string;
  name: string | null;
  role: string;
  status: TeamPresenceStatus;
  activeRoom: string | null;
  inMeeting?: boolean;
  connections: number;
  updatedAt: string;
}

export interface TeamChannel {
  id: string;
  slug: string;
  name: string;
  topic?: string;
  teamId: string;
  vaultId?: string;
  keyEpoch?: number;
  unread: number;
  lastMessageAt: number;
  lastReadAt?: number;
  lastReadId?: number;
  lastMessageId?: number;
  encrypted?: boolean;
  source: 'local' | 'cloud';
}

export interface ChannelMessage {
  id: string;
  channelId: string;
  parentId?: string | null;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: number;
  updatedAt?: number;
  editedAt?: number | null;
  deletedAt?: number | null;
  replyCount?: number;
  kind?: ChannelMessageKind;
  meetingPath?: string;
  encrypted?: boolean;
  hasMentions?: boolean;
  reactions?: Record<string, string[]>;
  pinned?: boolean;
}

export type TeamChannelLiveEvent =
  | { kind: 'message'; action: 'created' | 'updated'; teamId: string; channelId: string; entry: ChannelMessage }
  | { kind: 'message'; action: 'deleted'; teamId: string; channelId: string; messageId: string; deletedAt: string | null }
  | { kind: 'reaction'; teamId: string; channelId: string; messageId: string; reactions: Record<string, string[]> }
  | { kind: 'pin'; teamId: string; channelId: string; messageId: string; pinned: boolean };

export interface ChannelThread {
  root: ChannelMessage;
  replies: ChannelMessage[];
}

export type ChannelMessageToken =
  | { kind: 'text'; text: string }
  | { kind: 'note'; raw: string; target: string; label: string; ref: EntityRef }
  | { kind: 'tag'; raw: string; tag: string; ref: EntityRef }
  | { kind: 'mention'; raw: string; name: string; ref: EntityRef };

export interface MeetingRecapAction {
  text: string;
  owner?: string;
  due?: string;
  done?: boolean;
}

export interface MeetingRecapInput {
  title: string;
  path: string;
  date?: string;
  summary?: string;
  decisions?: readonly string[];
  actions?: readonly MeetingRecapAction[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** Turns a channel display name into a safe lowercase slug for files and URLs. */
export function slugifyChannelName(raw: string): string {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'general';
}

/** Formats an ISO calendar day or epoch timestamp as calm day words ("14 Dec 2026"). */
export function channelDateWords(input?: string | number): string {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    const [y, m, d] = input.trim().split('-').map(Number);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return `${d} ${MONTHS[m - 1]} ${y}`;
  }
  const ms = typeof input === 'number' && Number.isFinite(input) ? input : Date.now();
  const dt = new Date(ms);
  return `${dt.getDate()} ${MONTHS[dt.getMonth()]} ${dt.getFullYear()}`;
}

function cleanSingleLine(raw: string, max = 320): string {
  return String(raw ?? '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Parses inline `[[Note]]` wikilinks, `#tags`, and `@Person` mentions into clickable EntityRef tokens. */
export function parseChannelTokens(text: string): ChannelMessageToken[] {
  const src = String(text ?? '');
  if (!src) return [];
  const tokens: ChannelMessageToken[] = [];
  // Match order: wikilinks `[[target|label]]`, quoted mentions `@"Full Name"`, plain mentions `@Name`, and `#tag`.
  const pattern = /\[\[([^\]\r\n]+)\]\]|@"([^"\r\n]{1,80})"|(?<![\w./:-])@([A-Za-z][A-Za-z0-9._'-]{0,60}(?:\s+[A-Z][a-zA-Z'-]{1,30})?)|(?<![\w/:&])#([A-Za-z][A-Za-z0-9/_-]{0,60})/g;
  let cursor = 0;
  for (const match of src.matchAll(pattern)) {
    const at = match.index ?? 0;
    if (at > cursor) tokens.push({ kind: 'text', text: src.slice(cursor, at) });
    const raw = match[0];
    if (match[1] !== undefined) {
      const inner = match[1].trim();
      const pipe = inner.indexOf('|');
      const targetPart = (pipe >= 0 ? inner.slice(0, pipe) : inner).trim();
      const alias = pipe >= 0 ? inner.slice(pipe + 1).trim() : '';
      const hash = targetPart.indexOf('#');
      const notePart = (hash >= 0 ? targetPart.slice(0, hash) : targetPart).trim();
      const heading = hash >= 0 ? targetPart.slice(hash + 1).trim() : '';
      const pathLike = notePart.includes('/') || /\.md$/i.test(notePart);
      const cleanPath = pathLike ? (/\.md$/i.test(notePart) ? notePart : `${notePart}.md`) : undefined;
      const baseTitle = notePart.split('/').pop()?.replace(/\.md$/i, '') || notePart;
      const label = alias || baseTitle;
      const ref: EntityRef = {
        kind: 'note',
        ...(cleanPath ? { path: cleanPath } : {}),
        title: baseTitle,
        ...(heading ? { heading } : {}),
      };
      tokens.push({ kind: 'note', raw, target: targetPart, label, ref });
    } else if (match[2] !== undefined || match[3] !== undefined) {
      const name = (match[2] ?? match[3] ?? '').trim().replace(/[.,;:!?]+$/, '');
      if (name) {
        const ref: EntityRef = { kind: 'person', name, title: name };
        tokens.push({ kind: 'mention', raw, name, ref });
      } else {
        tokens.push({ kind: 'text', text: raw });
      }
    } else if (match[4] !== undefined) {
      const tag = match[4].replace(/[.,;:!?]+$/, '');
      if (tag) {
        const ref: EntityRef = { kind: 'tag', tag, title: `#${tag}` };
        tokens.push({ kind: 'tag', raw, tag, ref });
      } else {
        tokens.push({ kind: 'text', text: raw });
      }
    }
    cursor = at + raw.length;
  }
  if (cursor < src.length) tokens.push({ kind: 'text', text: src.slice(cursor) });
  return tokens;
}

/** Extracts deduplicated clickable EntityRefs referenced in a channel message. */
export function extractChannelRefs(text: string): EntityRef[] {
  const seen = new Set<string>();
  const refs: EntityRef[] = [];
  for (const token of parseChannelTokens(text)) {
    if (token.kind === 'text') continue;
    const key = `${token.ref.kind}:${token.ref.path ?? ''}:${token.ref.title ?? ''}:${token.ref.tag ?? ''}:${token.ref.name ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    refs.push(token.ref);
  }
  return refs;
}

/** Groups flat channel messages into root messages and threaded replies. */
export function groupChannelThreads(messages: readonly ChannelMessage[]): {
  roots: ChannelMessage[];
  repliesByRoot: Record<string, ChannelMessage[]>;
  threads: ChannelThread[];
} {
  const ordered = [...messages].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  const repliesByRoot: Record<string, ChannelMessage[]> = {};
  const rawRoots: ChannelMessage[] = [];
  for (const msg of ordered) {
    if (msg.parentId) {
      (repliesByRoot[msg.parentId] ??= []).push(msg);
    } else {
      rawRoots.push(msg);
    }
  }
  const roots = rawRoots.map((root) => ({
    ...root,
    replyCount: (repliesByRoot[root.id] ?? []).length,
  }));
  const threads: ChannelThread[] = roots.map((root) => ({
    root,
    replies: repliesByRoot[root.id] ?? [],
  }));
  return { roots, repliesByRoot, threads };
}

/** Formats a channel message as a Markdown task line with assignee, optional due date, and `#channel` backlink. */
export function messageToTaskLine(
  msg: Pick<ChannelMessage, 'body' | 'authorName' | 'id'>,
  opts: { channelName?: string; assignee?: string; due?: string; noteLink?: string } = {},
): string {
  const text = cleanSingleLine(msg.body, 280) || 'Follow up on channel message';
  const parts: string[] = [`- [ ] ${text}`];
  const assignee = cleanSingleLine(opts.assignee ?? '', 80).replace(/^@+/, '');
  if (assignee && !text.toLowerCase().includes(`@${assignee.toLowerCase()}`)) {
    parts.push(`(@${assignee})`);
  }
  const due = (opts.due ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(due)) {
    parts.push(`📅 ${due}`);
  }
  const channelSlug = opts.channelName ? slugifyChannelName(opts.channelName) : '';
  const noteLink = cleanSingleLine(opts.noteLink ?? '', 180);
  if (channelSlug && noteLink) {
    parts.push(`(from #${channelSlug}, [[${noteLink}]])`);
  } else if (channelSlug) {
    parts.push(`(from #${channelSlug})`);
  } else if (noteLink) {
    parts.push(`([[${noteLink}]])`);
  }
  return parts.join(' ');
}

/** Formats a channel message as a dated Markdown decision bullet ready for a project or meeting note. */
export function messageToDecisionLine(
  msg: Pick<ChannelMessage, 'body' | 'authorName' | 'createdAt'>,
  opts: { channelName?: string; date?: string } = {},
): string {
  const text = cleanSingleLine(msg.body, 320) || 'Recorded team decision';
  const dateWords = channelDateWords(opts.date || msg.createdAt);
  const channelSlug = opts.channelName ? slugifyChannelName(opts.channelName) : '';
  const author = cleanSingleLine(msg.authorName, 80);
  const meta = [author ? `by ${author}` : '', channelSlug ? `#${channelSlug}` : ''].filter(Boolean).join(', ');
  return `- **${dateWords}**: ${text}${meta ? ` (${meta})` : ''}`;
}

/** Builds a crisp Team Channel recap message from a completed meeting note. */
export function formatMeetingRecapCard(meeting: MeetingRecapInput): string {
  const title = cleanSingleLine(meeting.title, 160) || 'Meeting';
  const linkTarget = meeting.path.replace(/\.md$/i, '');
  const dateLabel = meeting.date ? ` (${channelDateWords(meeting.date)})` : '';
  const lines: string[] = [`**Meeting recap:** [[${linkTarget}|${title}]]${dateLabel}`];
  const summary = cleanSingleLine(meeting.summary ?? '', 360);
  if (summary) lines.push('', summary);

  const decisions = (meeting.decisions ?? []).map((d) => cleanSingleLine(d, 220)).filter(Boolean);
  if (decisions.length) {
    lines.push('', '**Key decisions:**');
    for (const d of decisions.slice(0, 8)) lines.push(`- ${d}`);
  }

  const openActions = (meeting.actions ?? []).filter((a) => !a.done && cleanSingleLine(a.text, 220));
  if (openActions.length) {
    lines.push('', '**Open actions:**');
    for (const a of openActions.slice(0, 10)) {
      const owner = cleanSingleLine(a.owner ?? '', 60).replace(/^@+/, '');
      const due = a.due ? channelDateWords(a.due) : '';
      const suffix = [owner ? `@${owner}` : '', due ? `due ${due}` : ''].filter(Boolean).join(', ');
      lines.push(`- ${cleanSingleLine(a.text, 220)}${suffix ? ` (${suffix})` : ''}`);
    }
  }

  if (!summary && !decisions.length && !openActions.length) {
    lines.push('', 'Notes recorded in the linked meeting page.');
  }
  return lines.join('\n');
}

// ── Local plain-Markdown channel log serializer & parser ─────────────────────────────────────────────────────────────

const MSG_MARKER_PREFIX = '<!-- nv-channel-msg ';
const MSG_MARKER_SUFFIX = ' -->';

interface SerializedMsgMeta {
  id: string;
  at: number;
  authorId: string;
  authorName: string;
  parentId?: string | null;
  kind?: ChannelMessageKind;
  meetingPath?: string;
  editedAt?: number;
  reactions?: Record<string, string[]>;
  pinned?: boolean;
}

/** Serializes a channel and its messages to a human-readable plain Markdown log file. */
export function serializeChannelMarkdown(
  channel: Pick<TeamChannel, 'id' | 'slug' | 'name' | 'topic'>,
  messages: readonly ChannelMessage[],
): string {
  const front = [
    '---',
    `channel: ${slugifyChannelName(channel.slug || channel.name)}`,
    `id: ${cleanSingleLine(channel.id, 120) || slugifyChannelName(channel.name)}`,
    `name: ${JSON.stringify(cleanSingleLine(channel.name, 80) || 'general')}`,
    ...(channel.topic ? [`topic: ${JSON.stringify(cleanSingleLine(channel.topic, 200))}`] : []),
    '---',
    '',
    `# #${slugifyChannelName(channel.slug || channel.name)}`,
    ...(channel.topic ? ['', channel.topic.trim()] : []),
    '',
  ];
  const ordered = [...messages].filter((m) => !m.deletedAt).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  const blocks: string[] = [];
  for (const msg of ordered) {
    const reactions =
      msg.reactions && Object.keys(msg.reactions).length > 0
        ? Object.fromEntries(Object.entries(msg.reactions).filter(([, users]) => Array.isArray(users) && users.length > 0))
        : undefined;
    const meta: SerializedMsgMeta = {
      id: msg.id,
      at: msg.createdAt,
      authorId: msg.authorId,
      authorName: msg.authorName,
      ...(msg.parentId ? { parentId: msg.parentId } : {}),
      ...(msg.kind && msg.kind !== 'message' ? { kind: msg.kind } : {}),
      ...(msg.meetingPath ? { meetingPath: msg.meetingPath } : {}),
      ...(typeof msg.editedAt === 'number' && Number.isFinite(msg.editedAt) ? { editedAt: msg.editedAt } : {}),
      ...(reactions && Object.keys(reactions).length > 0 ? { reactions } : {}),
      ...(msg.pinned ? { pinned: true } : {}),
    };
    const metaLine = `${MSG_MARKER_PREFIX}${JSON.stringify(meta)}${MSG_MARKER_SUFFIX}`;
    const heading = `### ${cleanSingleLine(msg.authorName, 80) || 'Member'} · ${channelDateWords(msg.createdAt)}`;
    blocks.push([metaLine, heading, msg.body.replace(/\r\n/g, '\n').trimEnd()].join('\n'));
  }
  return `${front.join('\n')}${blocks.join('\n\n')}${blocks.length ? '\n' : ''}`;
}

/** Parses a plain Markdown channel log back into channel metadata and structured messages. */
export function parseChannelMarkdown(
  raw: string,
  fallback: { id: string; slug: string; name?: string; teamId?: string },
): { channel: Pick<TeamChannel, 'id' | 'slug' | 'name' | 'topic'>; messages: ChannelMessage[] } {
  const src = String(raw ?? '').replace(/\r\n/g, '\n');
  let id = fallback.id || slugifyChannelName(fallback.slug);
  let slug = slugifyChannelName(fallback.slug || fallback.name || 'general');
  let name = fallback.name || slug;
  let topic: string | undefined;
  let body = src;

  const fm = /^---\n([\s\S]*?)\n---\n?/.exec(src);
  if (fm) {
    body = src.slice(fm[0].length);
    for (const line of fm[1].split('\n')) {
      const m = /^([a-z]+):\s*(.+)$/.exec(line.trim());
      if (!m) continue;
      const key = m[1];
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        try {
          val = JSON.parse(val) as string;
        } catch {
          val = val.slice(1, -1);
        }
      }
      if (key === 'id' && val) id = val;
      else if (key === 'channel' && val) slug = slugifyChannelName(val);
      else if (key === 'name' && val) name = val;
      else if (key === 'topic' && val) topic = val;
    }
  }

  const messages: ChannelMessage[] = [];
  const markerRe = /<!-- nv-channel-msg (\{[^\r\n]*\}) -->\n?/g;
  const matches = [...body.matchAll(markerRe)];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i]!;
    const start = (m.index ?? 0) + m[0].length;
    const end = i + 1 < matches.length ? (matches[i + 1]!.index ?? body.length) : body.length;
    let meta: Partial<SerializedMsgMeta>;
    try {
      meta = JSON.parse(m[1]!) as Partial<SerializedMsgMeta>;
    } catch {
      continue;
    }
    if (!meta.id || typeof meta.id !== 'string') continue;
    let chunk = body.slice(start, end).trim();
    if (chunk.startsWith('### ')) {
      const nl = chunk.indexOf('\n');
      chunk = nl >= 0 ? chunk.slice(nl + 1).trim() : '';
    }
    const reactions: Record<string, string[]> | undefined =
      meta.reactions && typeof meta.reactions === 'object' && !Array.isArray(meta.reactions)
        ? Object.fromEntries(
            Object.entries(meta.reactions)
              .filter(([k, v]) => typeof k === 'string' && k && Array.isArray(v))
              .map(([k, v]) => [k, (v as unknown[]).filter((u): u is string => typeof u === 'string' && !!u)])
              .filter(([, v]) => v.length > 0),
          )
        : undefined;
    messages.push({
      id: meta.id,
      channelId: id,
      parentId: meta.parentId ?? null,
      authorId: typeof meta.authorId === 'string' ? meta.authorId : 'local',
      authorName: typeof meta.authorName === 'string' && meta.authorName ? meta.authorName : 'Member',
      body: chunk,
      createdAt: typeof meta.at === 'number' && Number.isFinite(meta.at) ? meta.at : 0,
      ...(typeof meta.editedAt === 'number' && Number.isFinite(meta.editedAt) ? { editedAt: meta.editedAt, updatedAt: meta.editedAt } : {}),
      kind: meta.kind ?? 'message',
      ...(typeof meta.meetingPath === 'string' && meta.meetingPath ? { meetingPath: meta.meetingPath } : {}),
      ...(reactions && Object.keys(reactions).length > 0 ? { reactions } : {}),
      ...(meta.pinned ? { pinned: true } : {}),
    });
  }

  return {
    channel: { id, slug, name, ...(topic ? { topic } : {}) },
    messages,
  };
}
