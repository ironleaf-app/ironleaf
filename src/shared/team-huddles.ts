// SPDX-License-Identifier: AGPL-3.0-or-later
// Pure domain models and helpers for Encrypted Channel Huddles and E2EE Channel File Attachments.
// Zero Node or Electron dependencies so both main and renderer import this safely.

import { channelDateWords, slugifyChannelName, type ChannelMessage } from './team-channels';

export type HuddleSignalType = 'offer' | 'answer' | 'ice';

export interface HuddleParticipant {
  accountId: string;
  name: string;
  muted: boolean;
  screenSharing: boolean;
  speaking?: boolean;
  joinedAt: string;
}

export interface ActiveHuddle {
  teamId: string;
  channelId: string;
  startedAt: string;
  participants: HuddleParticipant[];
}

export interface HuddleSignalMessage {
  teamId: string;
  channelId: string;
  fromUserId: string;
  fromName?: string;
  toUserId: string;
  signalType: HuddleSignalType;
  payload: unknown;
  ts?: string;
}

export type HuddleLiveEvent =
  | {
      type: 'huddle.joined';
      teamId: string;
      channelId: string;
      participant: HuddleParticipant;
      startedAt?: string;
    }
  | {
      type: 'huddle.left';
      teamId: string;
      channelId: string;
      accountId: string;
    }
  | {
      type: 'huddle.state';
      teamId: string;
      channelId: string;
      accountId: string;
      muted?: boolean;
      screenSharing?: boolean;
      speaking?: boolean;
    }
  | {
      type: 'huddle.signal';
      teamId: string;
      channelId: string;
      fromUserId: string;
      fromName?: string;
      toUserId: string;
      signalType: HuddleSignalType;
      payload: unknown;
      ts?: string;
    };

export interface ChannelAttachmentMeta {
  id: string;
  name: string;
  mime: string;
  sizeBytes: number;
  sha256: string;
  isImage: boolean;
  keyEpoch?: number;
}

export interface ChannelAttachmentEnvelope {
  v: 1;
  /** Base64url-encoded 12-byte random IV (prepended to ciphertext + auth tag in binary form). */
  iv: string;
  /** Optional AES-256-GCM encrypted JSON metadata (`ChannelAttachmentMeta`). */
  metaCiphertext?: string;
  /** Base64-encoded AES-256-GCM encrypted blob (`iv(12) || ciphertext || authTag(16)`). */
  blobCiphertext?: string;
  keyEpoch: number;
  sizeBytes: number;
}

export interface ChannelAttachmentDownloadResult {
  attachmentId: string;
  name: string;
  mime: string;
  sizeBytes: number;
  sha256: string;
  bytesBase64: string;
  dataUrl?: string;
  savedPath?: string;
}

export interface ChannelAttachmentSaveResult {
  attachmentId: string;
  savedPath: string;
  relativePath?: string;
  opened: boolean;
}

export type ChannelMessageWithAttachments = ChannelMessage & {
  attachments?: ChannelAttachmentMeta[];
};

export interface HuddleNoteTask {
  text: string;
  owner?: string;
  due?: string;
}

export interface HuddleNoteInput {
  channelName: string;
  startedAt: number | string;
  endedAt?: number | string;
  durationSeconds?: number;
  participants: readonly (string | Pick<HuddleParticipant, 'accountId' | 'name'>)[];
  summary?: string;
  bullets?: readonly string[];
  transcript?: string;
  tasks?: readonly HuddleNoteTask[];
}

/** 25 MB maximum size per encrypted channel file attachment. */
export const MAX_CHANNEL_ATTACHMENT_BYTES = 25 * 1024 * 1024;

/** Strictly safe raster image MIME types allowed inside inline `data:` image previews (never SVG). */
const SAFE_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif']);
const SAFE_IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif)$/i;

/** Returns true when a MIME type is safe to render inline as a `data:` image thumbnail. */
export function isSafeDataUrlImageMime(mime: string): boolean {
  const clean = String(mime ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  return SAFE_IMAGE_MIMES.has(clean);
}

/** Returns true when a file's MIME type (or filename fallback for generic binary MIME) is an inline-safe raster image. */
export function isImageMime(mime: string, fileName?: string): boolean {
  const clean = String(mime ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (SAFE_IMAGE_MIMES.has(clean)) return true;
  if ((!clean || clean === 'application/octet-stream') && fileName) {
    return SAFE_IMAGE_EXT_RE.test(fileName.trim());
  }
  return false;
}

/** Normalizes a MIME type for safe data URL rendering (`image/jpg` -> `image/jpeg`). */
export function normalizeImageMime(mime: string, fileName?: string): string | null {
  const clean = String(mime ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (clean === 'image/jpg') return 'image/jpeg';
  if (SAFE_IMAGE_MIMES.has(clean)) return clean;
  if ((!clean || clean === 'application/octet-stream') && fileName) {
    const ext = fileName.trim().toLowerCase().split('.').pop() ?? '';
    if (ext === 'png') return 'image/png';
    if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
    if (ext === 'webp') return 'image/webp';
    if (ext === 'gif') return 'image/gif';
  }
  return null;
}

/** Formats a byte length into a concise human-readable file size (e.g. "840 B", "14.2 KB", "3.4 MB"). */
export function formatFileSize(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? Math.floor(bytes) : 0;
  if (safe < 1024) return `${safe} B`;
  const kb = safe / 1024;
  if (kb < 1024) return `${kb >= 100 ? Math.round(kb) : Number(kb.toFixed(1))} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb >= 100 ? Math.round(mb) : Number(mb.toFixed(1))} MB`;
  const gb = mb / 1024;
  return `${Number(gb.toFixed(2))} GB`;
}

/** Formats a huddle elapsed duration in seconds as `MM:SS` or `H:MM:SS`. */
export function formatHuddleDuration(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

/** Formats a huddle duration in plain words (e.g. "45 seconds", "12 minutes", "1 hour 5 minutes"). */
export function formatHuddleDurationWords(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
  if (safe < 60) return safe === 1 ? '1 second' : `${safe} seconds`;
  const totalMinutes = Math.round(safe / 60);
  if (totalMinutes < 60) return totalMinutes === 1 ? '1 minute' : `${totalMinutes} minutes`;
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  const hWords = hrs === 1 ? '1 hour' : `${hrs} hours`;
  if (mins === 0) return hWords;
  return `${hWords} ${mins === 1 ? '1 minute' : `${mins} minutes`}`;
}

/** Pure immutable reducer applying a live huddle event (`huddle.joined`, `huddle.left`, `huddle.state`, `huddle.signal`). */
export function mergeHuddleEvent(huddles: readonly ActiveHuddle[], event: HuddleLiveEvent): ActiveHuddle[] {
  if (event.type === 'huddle.signal') {
    return [...huddles];
  }

  const idx = huddles.findIndex((h) => h.teamId === event.teamId && h.channelId === event.channelId);

  if (event.type === 'huddle.joined') {
    const incoming: HuddleParticipant = {
      accountId: event.participant.accountId,
      name: event.participant.name || 'Teammate',
      muted: Boolean(event.participant.muted),
      screenSharing: Boolean(event.participant.screenSharing),
      ...(typeof event.participant.speaking === 'boolean' ? { speaking: event.participant.speaking } : {}),
      joinedAt: event.participant.joinedAt || new Date().toISOString(),
    };
    if (idx < 0) {
      return [
        ...huddles,
        {
          teamId: event.teamId,
          channelId: event.channelId,
          startedAt: event.startedAt || incoming.joinedAt,
          participants: [incoming],
        },
      ];
    }
    const current = huddles[idx]!;
    const existingIdx = current.participants.findIndex((p) => p.accountId === incoming.accountId);
    const participants =
      existingIdx >= 0
        ? current.participants.map((p, i) => (i === existingIdx ? { ...p, ...incoming } : p))
        : [...current.participants, incoming];
    return huddles.map((h, i) => (i === idx ? { ...h, participants } : h));
  }

  if (idx < 0) return [...huddles];
  const current = huddles[idx]!;

  if (event.type === 'huddle.left') {
    const remaining = current.participants.filter((p) => p.accountId !== event.accountId);
    if (remaining.length === 0) {
      return huddles.filter((_, i) => i !== idx);
    }
    return huddles.map((h, i) => (i === idx ? { ...h, participants: remaining } : h));
  }

  // huddle.state
  const hasParticipant = current.participants.some((p) => p.accountId === event.accountId);
  if (!hasParticipant) return [...huddles];
  const participants = current.participants.map((p) =>
    p.accountId === event.accountId
      ? {
          ...p,
          ...(typeof event.muted === 'boolean' ? { muted: event.muted } : {}),
          ...(typeof event.screenSharing === 'boolean' ? { screenSharing: event.screenSharing } : {}),
          ...(typeof event.speaking === 'boolean' ? { speaking: event.speaking } : {}),
        }
      : p,
  );
  return huddles.map((h, i) => (i === idx ? { ...h, participants } : h));
}

function cleanLine(raw: string, max = 320): string {
  return String(raw ?? '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function localIsoDay(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Builds a clean plain Markdown meeting note from a finished channel huddle. */
export function buildHuddleNoteMarkdown(input: HuddleNoteInput): string {
  const channelSlug = slugifyChannelName(input.channelName || 'general');
  const startedMs =
    typeof input.startedAt === 'number' && Number.isFinite(input.startedAt)
      ? input.startedAt
      : Date.parse(String(input.startedAt ?? '')) || Date.now();
  const endedMs =
    input.endedAt !== undefined
      ? typeof input.endedAt === 'number' && Number.isFinite(input.endedAt)
        ? input.endedAt
        : Date.parse(String(input.endedAt)) || startedMs
      : startedMs + Math.max(0, input.durationSeconds ?? 0) * 1000;

  const durationSeconds =
    typeof input.durationSeconds === 'number' && Number.isFinite(input.durationSeconds)
      ? Math.max(0, Math.round(input.durationSeconds))
      : Math.max(0, Math.round((endedMs - startedMs) / 1000));

  const seenNames = new Set<string>();
  const participantNames: string[] = [];
  for (const item of input.participants) {
    const rawName = typeof item === 'string' ? item : item.name || item.accountId;
    const clean = cleanLine(rawName, 80);
    if (!clean || seenNames.has(clean.toLowerCase())) continue;
    seenNames.add(clean.toLowerCase());
    participantNames.push(clean);
  }

  const dayWords = channelDateWords(startedMs);
  const durationWords = formatHuddleDurationWords(durationSeconds);
  const dateField = localIsoDay(startedMs);

  const lines: string[] = [
    '---',
    'type: meeting',
    `date: ${dateField}`,
    `channel: ${JSON.stringify(`#${channelSlug}`)}`,
    `duration: ${JSON.stringify(durationWords)}`,
    ...(participantNames.length > 0
      ? ['participants:', ...participantNames.map((n) => `  - ${JSON.stringify(n)}`)]
      : []),
    '---',
    '',
    `# Huddle in #${channelSlug} (${dayWords})`,
    '',
    `**Channel:** #${channelSlug}`,
    `**Duration:** ${durationWords}`,
    `**Participants:** ${participantNames.length > 0 ? participantNames.join(', ') : 'Just you'}`,
    '',
    '## Summary',
    '',
    cleanLine(input.summary ?? '', 600) || `Voice huddle held in #${channelSlug} on ${dayWords}.`,
  ];

  const bullets = (input.bullets ?? []).map((b) => cleanLine(b, 400)).filter(Boolean);
  if (bullets.length > 0) {
    lines.push('', '## Notes', '');
    for (const bullet of bullets) {
      lines.push(`- ${bullet}`);
    }
  }

  const tasks = (input.tasks ?? [])
    .map((t) => ({
      text: cleanLine(t.text, 280),
      owner: cleanLine(t.owner ?? '', 60).replace(/^@+/, ''),
      due: (t.due ?? '').trim(),
    }))
    .filter((t) => Boolean(t.text));
  if (tasks.length > 0) {
    lines.push('', '## Tasks', '');
    for (const task of tasks) {
      const suffixParts: string[] = [];
      if (task.owner) suffixParts.push(`(@${task.owner})`);
      if (/^\d{4}-\d{2}-\d{2}$/.test(task.due)) suffixParts.push(`due ${channelDateWords(task.due)}`);
      lines.push(`- [ ] ${task.text}${suffixParts.length ? ` ${suffixParts.join(' ')}` : ''}`);
    }
  }

  const transcript = String(input.transcript ?? '').replace(/\r\n/g, '\n').trim();
  if (transcript) {
    lines.push('', '## Transcript', '', transcript);
  }

  lines.push('');
  return lines.join('\n');
}

// ── Lossless attachment metadata markers for local Markdown channel logs ─────────────────────────────────────────

const ATTACH_MARKER_RE = /\n?<!-- nv-channel-attachments (\[[^\r\n]*\]) -->\s*$/;

/** Validates and sanitizes an unknown value into a clean `ChannelAttachmentMeta[]` array. */
export function sanitizeAttachmentMetaList(raw: unknown): ChannelAttachmentMeta[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: ChannelAttachmentMeta[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const id = typeof o.id === 'string' ? o.id.trim().slice(0, 160) : '';
    const name = typeof o.name === 'string' ? o.name.trim().slice(0, 240) : '';
    const mime = typeof o.mime === 'string' ? o.mime.trim().slice(0, 140) : 'application/octet-stream';
    const sizeBytes = typeof o.sizeBytes === 'number' && Number.isFinite(o.sizeBytes) && o.sizeBytes >= 0 ? Math.floor(o.sizeBytes) : 0;
    const sha256 = typeof o.sha256 === 'string' ? o.sha256.trim().slice(0, 128) : '';
    if (!id || !name) continue;
    out.push({
      id,
      name,
      mime: mime || 'application/octet-stream',
      sizeBytes,
      sha256,
      isImage: typeof o.isImage === 'boolean' ? o.isImage : isImageMime(mime, name),
      ...(typeof o.keyEpoch === 'number' && Number.isInteger(o.keyEpoch) && o.keyEpoch >= 1 ? { keyEpoch: o.keyEpoch } : {}),
    });
  }
  return out.length > 0 ? out : undefined;
}

/** Appends a compact comment marker to a local Markdown message body so attachments survive offline round-trips. */
export function embedAttachmentsInBody(body: string, attachments?: readonly ChannelAttachmentMeta[]): string {
  const cleanBody = String(body ?? '').replace(ATTACH_MARKER_RE, '').trimEnd();
  if (!attachments || attachments.length === 0) return cleanBody;
  const marker = `<!-- nv-channel-attachments ${JSON.stringify(attachments)} -->`;
  return cleanBody ? `${cleanBody}\n${marker}` : marker;
}

/** Extracts any local Markdown attachment marker from a message body and returns the clean text + attachment metadata. */
export function extractAttachmentsFromBody(body: string): { body: string; attachments?: ChannelAttachmentMeta[] } {
  const src = String(body ?? '');
  const match = ATTACH_MARKER_RE.exec(src);
  if (!match) return { body: src };
  let attachments: ChannelAttachmentMeta[] | undefined;
  try {
    attachments = sanitizeAttachmentMetaList(JSON.parse(match[1]!));
  } catch {
    attachments = undefined;
  }
  const cleanBody = src.slice(0, match.index).trimEnd();
  return attachments ? { body: cleanBody, attachments } : { body: cleanBody };
}

/** Returns attachments attached to a channel message (type-safe helper). */
export function getMessageAttachments(msg: ChannelMessage | ChannelMessageWithAttachments): ChannelAttachmentMeta[] {
  const candidate = (msg as ChannelMessageWithAttachments).attachments;
  return Array.isArray(candidate) ? candidate : [];
}
