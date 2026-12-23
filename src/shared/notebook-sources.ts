// Universal Notebook sources (Phase 4A): pure URL classification, open-web safety guards, YouTube video id &
// timed-caption parsing, portable Markdown source formatting, and audio / meeting transcript source helpers.
// Zero Node dependencies so this runs in main, renderer and tests alike.

import { dayLabel, extOf, notebookDir, NOTEBOOK_FOLDER } from './notebook';

/** Folder inside `<folder>/Notebook` holding imported web and video source notes. */
export const NOTEBOOK_SOURCES_FOLDER = 'Sources';

/** Audio recording file extensions accepted directly as Notebook sources. */
export const AUDIO_SOURCE_EXTS = new Set(['mp3', 'wav', 'm4a', 'webm', 'ogg']);

export type WebSourceKind = 'web' | 'youtube';

export interface ClassifiedSourceUrl {
  kind: WebSourceKind;
  url: string;
  host: string;
  youtubeId?: string;
}

export interface CaptionCue {
  startSeconds: number;
  durationSeconds?: number;
  text: string;
}

export interface NotebookUrlImportResult {
  path: string;
  title: string;
  kind: WebSourceKind;
  url: string;
  hasTranscript?: boolean;
}

export const isAudioSourcePath = (rel: string): boolean => AUDIO_SOURCE_EXTS.has(extOf(rel));

/** Vault-relative folder where a notebook saves imported web and YouTube source notes. */
export const notebookSourcesDir = (folder: string): string => `${notebookDir(folder)}/${NOTEBOOK_SOURCES_FOLDER}`;

/** True when a vault-relative path sits inside any `<folder>/Notebook/Sources/` folder. */
export function isNotebookSourcesPath(rel: string): boolean {
  const segs = String(rel ?? '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .split('/');
  for (let i = 0; i < segs.length - 2; i++) {
    if (segs[i].toLowerCase() === NOTEBOOK_FOLDER.toLowerCase() && segs[i + 1].toLowerCase() === NOTEBOOK_SOURCES_FOLDER.toLowerCase()) {
      return true;
    }
  }
  return false;
}

/** True when a Markdown note looks like a meeting note or recording transcript. */
export function isMeetingTranscriptNote(text: string): boolean {
  const s = String(text ?? '');
  if (!s.trim()) return false;
  if (/^type:\s*["']?(?:meeting|meeting-recap|recording|transcript)["']?\s*$/im.test(s)) return true;
  if (/^#{1,6}\s+transcript\b/im.test(s)) return true;
  return /\[\d{1,2}:\d{2}(?::\d{2})?\]/.test(s);
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/** Extracts a valid 11-character YouTube video id from watch, share, embed, shorts or live addresses, or null. */
export function parseYouTubeId(raw: string | URL): string | null {
  let url: URL;
  try {
    url = raw instanceof URL ? raw : new URL(String(raw ?? '').trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  let candidate = '';
  if (host === 'youtu.be') {
    candidate = url.pathname.split('/').filter(Boolean)[0] ?? '';
  } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
    const segs = url.pathname.split('/').filter(Boolean);
    if (segs[0] === 'watch' || !segs.length) candidate = url.searchParams.get('v') ?? '';
    else if (segs[0] === 'shorts' || segs[0] === 'embed' || segs[0] === 'live' || segs[0] === 'v') candidate = segs[1] ?? '';
  } else {
    return null;
  }
  return YOUTUBE_ID_RE.test(candidate) ? candidate : null;
}

function isBlockedIpv4(host: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const nums = m.slice(1).map(Number);
  if (nums.some((n) => n < 0 || n > 255)) return true;
  const [a, b] = nums;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

function mappedIpv4FromV6(host: string): string | null {
  const dotted = /^(?:0{0,4}:){0,5}:?ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(host)?.[1];
  if (dotted) return dotted;
  const hex = /^(?:0{0,4}:){0,5}:?ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(host);
  if (!hex) return null;
  const n = (parseInt(hex[1], 16) << 16) | parseInt(hex[2], 16);
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

/** True when a hostname points to this machine, a private/local network, or an obfuscated numeric IP. */
export function isBlockedSourceHost(hostname: string): boolean {
  const host = String(hostname ?? '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localdomain')) {
    return true;
  }
  // Reject integer / hex / octal single-token IP obfuscations (e.g. 2130706433, 0x7f000001).
  if (/^(?:\d+|0x[0-9a-f]+)$/i.test(host)) return true;
  // Reject IPv4 literals in private, loopback, link-local, CGNAT, or reserved ranges (and octal-padded dotted quads).
  if (/^[0-9.]+$/.test(host)) {
    const parts = host.split('.');
    if (parts.length !== 4 || parts.some((p) => p.length > 1 && p.startsWith('0'))) return true;
    return isBlockedIpv4(host);
  }
  if (host.includes(':')) {
    const mapped = mappedIpv4FromV6(host);
    if (mapped) return isBlockedIpv4(mapped);
    if (host === '::' || host === '::1' || /^(?:0+:){7}0*1$/.test(host)) return true;
    const first = /^([0-9a-f]{1,4}):/.exec(host);
    // Only global unicast (2000::/3) is on the open web.
    return !first || (parseInt(first[1], 16) & 0xe000) !== 0x2000;
  }
  // Single-label hostnames without a public dot (e.g. "metadata", "intranet") are not open-web addresses.
  if (!host.includes('.')) return true;
  return false;
}

/** Classifies and validates an open-web or YouTube source address, rejecting non-HTTP(S), credentials and private hosts. */
export function classifySourceUrl(raw: unknown): ClassifiedSourceUrl {
  const input = String(raw ?? '').trim();
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error('That isn’t a valid web address. Give the full address starting with https://.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('Only web addresses starting with https:// or http:// can be added.');
  }
  if (url.username || url.password) {
    throw new Error('Web addresses with a username or password cannot be added.');
  }
  if (isBlockedSourceHost(url.hostname)) {
    throw new Error('Only pages on the open web can be added, never this PC or a local network.');
  }
  url.hash = '';
  const youtubeId = parseYouTubeId(url);
  if (youtubeId) {
    return {
      kind: 'youtube',
      url: `https://www.youtube.com/watch?v=${youtubeId}`,
      host: 'www.youtube.com',
      youtubeId,
    };
  }
  return {
    kind: 'web',
    url: url.href,
    host: url.hostname.toLowerCase(),
  };
}

/** Converts a page title or web address into a safe filename slug for Notebook/Sources. */
export function sourceSlug(raw: string, fallback = 'web-source'): string {
  const slug = String(raw ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  if (!slug || slug === '.' || slug === '..') return fallback;
  return slug;
}

/** Formats seconds as `[00:00]` (or `[1:02:03]` past one hour) for searchable transcript quotes. */
export function formatTimestamp(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `[${h}:${pad(m)}:${pad(s)}]` : `[${pad(m)}:${pad(s)}]`;
}

const CAPTION_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
};

function decodeEntities(raw: string): string {
  return raw.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : whole;
    }
    return CAPTION_ENTITIES[code.toLowerCase()] ?? whole;
  });
}

function cleanCueText(raw: string): string {
  return decodeEntities(raw.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Parses YouTube timed-text captions in JSON or markup format into ordered timestamped cues. */
export function parseCaptionXmlOrJson(raw: string): CaptionCue[] {
  const input = String(raw ?? '').trim();
  if (!input) return [];

  // 1. JSON formats (YouTube json3 `{ events: [...] }` or plain cue arrays `[{ start, text }]`).
  if (input.startsWith('{') || input.startsWith('[')) {
    try {
      const parsed = JSON.parse(input) as unknown;
      const cues: CaptionCue[] = [];
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Array.isArray((parsed as { events?: unknown }).events)) {
        for (const ev of (parsed as { events: unknown[] }).events) {
          if (!ev || typeof ev !== 'object') continue;
          const e = ev as { tStartMs?: unknown; dDurationMs?: unknown; segs?: unknown };
          const segs = Array.isArray(e.segs) ? e.segs : [];
          const joined = segs
            .map((s) => (s && typeof s === 'object' && typeof (s as { utf8?: unknown }).utf8 === 'string' ? (s as { utf8: string }).utf8 : ''))
            .join('');
          const text = cleanCueText(joined);
          if (!text) continue;
          const startSeconds = typeof e.tStartMs === 'number' && Number.isFinite(e.tStartMs) ? Math.max(0, e.tStartMs / 1000) : 0;
          const durationSeconds = typeof e.dDurationMs === 'number' && Number.isFinite(e.dDurationMs) ? Math.max(0, e.dDurationMs / 1000) : undefined;
          cues.push({ startSeconds, ...(durationSeconds !== undefined ? { durationSeconds } : {}), text });
        }
        return cues;
      }
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (!item || typeof item !== 'object') continue;
          const row = item as { start?: unknown; startSeconds?: unknown; duration?: unknown; dur?: unknown; text?: unknown };
          const text = cleanCueText(String(row.text ?? ''));
          if (!text) continue;
          const startRaw = typeof row.startSeconds === 'number' ? row.startSeconds : Number(row.start ?? 0);
          const durRaw = typeof row.duration === 'number' ? row.duration : typeof row.dur === 'number' ? row.dur : NaN;
          cues.push({
            startSeconds: Number.isFinite(startRaw) ? Math.max(0, startRaw) : 0,
            ...(Number.isFinite(durRaw) ? { durationSeconds: Math.max(0, durRaw) } : {}),
            text,
          });
        }
        return cues;
      }
    } catch {
      // Fall through to tag-based parser if input was not valid JSON.
    }
  }

  // 2. Classic timedtext `<text start="12.5" dur="3.1">...</text>` format.
  const cues: CaptionCue[] = [];
  for (const m of input.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi)) {
    const attrs = m[1];
    const text = cleanCueText(m[2]);
    if (!text) continue;
    const startMatch = /\bstart=["']([^"']+)["']/i.exec(attrs);
    const durMatch = /\bdur=["']([^"']+)["']/i.exec(attrs);
    const start = Number(startMatch?.[1] ?? 0);
    const dur = durMatch ? Number(durMatch[1]) : NaN;
    cues.push({
      startSeconds: Number.isFinite(start) ? Math.max(0, start) : 0,
      ...(Number.isFinite(dur) ? { durationSeconds: Math.max(0, dur) } : {}),
      text,
    });
  }
  if (cues.length) return cues;

  // 3. Timedtext format 3 `<p t="12500" d="3100"><s>...</s></p>`.
  for (const m of input.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi)) {
    const attrs = m[1];
    const text = cleanCueText(m[2]);
    if (!text) continue;
    const tMatch = /\bt=["']([^"']+)["']/i.exec(attrs);
    const dMatch = /\bd=["']([^"']+)["']/i.exec(attrs);
    const tMs = Number(tMatch?.[1] ?? 0);
    const dMs = dMatch ? Number(dMatch[1]) : NaN;
    cues.push({
      startSeconds: Number.isFinite(tMs) ? Math.max(0, tMs / 1000) : 0,
      ...(Number.isFinite(dMs) ? { durationSeconds: Math.max(0, dMs / 1000) } : {}),
      text,
    });
  }
  return cues;
}

/** Formats an imported web page as a portable Markdown note with YAML frontmatter. */
export function formatWebSourceMarkdown(o: {
  title: string;
  url: string;
  text: string;
  capturedIso: string;
  cut?: boolean;
}): string {
  const cleanTitle = (o.title || '').replace(/\s+/g, ' ').trim().slice(0, 180) || o.url;
  const body = (o.text || '').replace(/\r\n/g, '\n').trim();
  const lines = [
    '---',
    'type: web-source',
    `source_url: ${JSON.stringify(o.url)}`,
    `captured: ${o.capturedIso}`,
    '---',
    `# ${cleanTitle}`,
    '',
    `Source: ${o.url} · Captured ${dayLabel(o.capturedIso)}`,
    '',
    body || 'No readable text was found on this page.',
  ];
  if (o.cut) {
    lines.push('', '> [!note] This page was shortened to fit the Notebook source limit.');
  }
  lines.push('');
  return lines.join('\n');
}

/** Formats a YouTube video (metadata + timestamped cues or pasteable transcript slot) as portable Markdown. */
export function formatYouTubeTranscriptMarkdown(o: {
  title: string;
  url: string;
  videoId: string;
  channel?: string;
  description?: string;
  cues: readonly CaptionCue[];
  capturedIso: string;
}): string {
  const cleanTitle = (o.title || '').replace(/\s+/g, ' ').trim().slice(0, 180) || `YouTube video ${o.videoId}`;
  const lines = [
    '---',
    'type: youtube-source',
    `source_url: ${JSON.stringify(o.url)}`,
    `video_id: ${JSON.stringify(o.videoId)}`,
    `captured: ${o.capturedIso}`,
    '---',
    `# ${cleanTitle}`,
    '',
    `Source: ${o.url} · Captured ${dayLabel(o.capturedIso)}${o.channel ? ` · Channel: ${o.channel.replace(/\s+/g, ' ').trim()}` : ''}`,
    '',
  ];
  const desc = (o.description ?? '').replace(/\r\n/g, '\n').trim();
  if (desc) {
    lines.push('## Overview', '', desc.slice(0, 1500), '');
  }
  lines.push('## Transcript', '');
  if (o.cues.length) {
    for (const cue of o.cues) {
      const text = cue.text.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      lines.push(`${formatTimestamp(cue.startSeconds)} ${text}`);
    }
    lines.push('');
  } else {
    lines.push('No public captions were available for this video. Paste a transcript below to include it in Notebook answers.', '');
  }
  return lines.join('\n');
}
