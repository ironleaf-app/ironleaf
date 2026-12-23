// SPDX-License-Identifier: AGPL-3.0-or-later
// Unified Synced Audio-to-Notes parser & karaoke time lookup.
// Extracts audio attachments (`![[file.mp3|wav|m4a|webm|ogg]]` or `recording:` frontmatter)
// and `[mm:ss]` / `[h:mm:ss]` timestamped lines for live karaoke playback sync.

import { parseFrontMatter, trackFence, type Fence } from './markdown';

export const SYNCED_AUDIO_EXTS = new Set(['mp3', 'wav', 'm4a', 'webm', 'ogg', 'oga', 'flac', 'aac']);

export interface SyncedAudioMark {
  /** 0-based line index in the Markdown document. */
  line: number;
  /** Timestamp position in whole seconds. */
  seconds: number;
  /** Canonical formatted display label, e.g. "01:24" or "1:02:05". */
  label: string;
  /** Human-readable preview text for the karaoke bar. */
  text: string;
  /** 0-based character column where the bracketed timestamp begins. */
  column: number;
}

export interface SyncedAudioDoc {
  /** First audio attachment reference found in frontmatter or embeds, or null. */
  audioRef: string | null;
  /** Timestamped marks sorted by seconds ascending, then line ascending. */
  marks: SyncedAudioMark[];
}

const TIMESTAMP_TOKEN_RE = /\[(\d{1,3}:\d{2}(?::\d{2})?)\]/;
const WIKI_EMBED_RE = /!\[\[([^\]|#\n]+?)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/g;
const MD_EMBED_RE = /!\[[^\]\n]*\]\(([^)\s]+)\)/g;

export function isSyncedAudioFile(target: string): boolean {
  const clean = String(target ?? '').split(/[?#]/)[0].trim();
  const dot = clean.lastIndexOf('.');
  if (dot < 0) return false;
  return SYNCED_AUDIO_EXTS.has(clean.slice(dot + 1).toLowerCase());
}

/** Parses `mm:ss` or `h:mm:ss` into whole seconds, or null if malformed. */
export function parseTimestampSeconds(raw: string): number | null {
  const s = String(raw ?? '').trim().replace(/^\[|\]$/g, '');
  const parts = s.split(':');
  if (parts.length !== 2 && parts.length !== 3) return null;
  if (!parts.every((p) => /^\d+$/.test(p))) return null;
  if (parts.length === 2) {
    const mins = Number(parts[0]);
    const secs = Number(parts[1]);
    if (secs >= 60 || !Number.isFinite(mins)) return null;
    return mins * 60 + secs;
  }
  const hrs = Number(parts[0]);
  const mins = Number(parts[1]);
  const secs = Number(parts[2]);
  if (mins >= 60 || secs >= 60 || !Number.isFinite(hrs)) return null;
  return hrs * 3600 + mins * 60 + secs;
}

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

/** Formats seconds into `mm:ss` (under one hour) or `h:mm:ss`. */
export function formatTimestamp(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hrs > 0 ? `${hrs}:${pad2(mins)}:${pad2(secs)}` : `${pad2(mins)}:${pad2(secs)}`;
}

function unwrapWikiTarget(raw: string): string {
  const s = raw.trim();
  const m = /^!?\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]$/.exec(s);
  return (m ? m[1] : s).trim();
}

function cleanLinePreview(line: string, tokenMatch: string): string {
  return line
    .replace(tokenMatch, ' ')
    .replace(/^\s*(?:[-*+]|\d+[.)]|>+|#{1,6})\s+/, '')
    .replace(/^\s*\[[ xX]\]\s+/, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Extracts the note's audio reference from `recording:` / `audio:` frontmatter or body embeds. */
export function extractSyncedAudioRef(markdown: string): string | null {
  const fm = parseFrontMatter(markdown);
  for (const key of ['recording', 'audio']) {
    const val = fm[key];
    const candidate = Array.isArray(val) ? val[0] : val;
    if (typeof candidate === 'string' && candidate.trim()) {
      const target = unwrapWikiTarget(candidate);
      if (target && (isSyncedAudioFile(target) || !/\.md$/i.test(target))) return target;
    }
  }

  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  let startLine = 0;
  if (lines[0]?.trim() === '---') {
    const close = lines.indexOf('---', 1);
    if (close > 0) startLine = close + 1;
  }

  let fence: Fence | null = null;
  for (let i = startLine; i < lines.length; i++) {
    const line = lines[i];
    const step = trackFence(line, fence);
    fence = step.fence;
    if (step.skip) continue;

    for (const m of line.matchAll(WIKI_EMBED_RE)) {
      const target = m[1].trim();
      if (isSyncedAudioFile(target)) return target;
    }
    for (const m of line.matchAll(MD_EMBED_RE)) {
      const href = m[1].trim();
      if (/^[a-z][a-z0-9+.-]*:/i.test(href)) continue;
      let decoded = href;
      try {
        decoded = decodeURI(href);
      } catch {
        // Keep raw href when not valid percent-encoding.
      }
      const clean = decoded.replace(/^\.\//, '');
      if (isSyncedAudioFile(clean)) return clean;
    }
  }
  return null;
}

/**
 * Parses `[mm:ss]` / `[h:mm:ss]` timestamp marks and audio embeds from plain Markdown.
 * Skips frontmatter and fenced code blocks.
 */
export function parseSyncedAudioMarks(markdown: string): SyncedAudioDoc {
  const normalized = String(markdown ?? '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const audioRef = extractSyncedAudioRef(normalized);
  const marks: SyncedAudioMark[] = [];

  let startLine = 0;
  if (lines[0]?.trim() === '---') {
    const close = lines.indexOf('---', 1);
    if (close > 0) startLine = close + 1;
  }

  let fence: Fence | null = null;
  for (let i = startLine; i < lines.length; i++) {
    const line = lines[i];
    const step = trackFence(line, fence);
    fence = step.fence;
    if (step.skip) continue;

    const m = TIMESTAMP_TOKEN_RE.exec(line);
    if (!m) continue;
    const seconds = parseTimestampSeconds(m[1]);
    if (seconds === null) continue;

    let preview = cleanLinePreview(line, m[0]);
    if (!preview && i + 1 < lines.length) {
      const next = lines[i + 1].trim();
      if (next && !TIMESTAMP_TOKEN_RE.test(next)) preview = next.replace(/^\s*(?:[-*+]|>+)\s+/, '').slice(0, 160);
    }

    marks.push({
      line: i,
      seconds,
      label: formatTimestamp(seconds),
      text: preview,
      column: m.index ?? 0,
    });
  }

  marks.sort((a, b) => a.seconds - b.seconds || a.line - b.line);
  return { audioRef, marks };
}

/**
 * Index in `marks` of the active mark at `seconds`, or -1 when `marks` is empty
 * or playback is before the first mark.
 */
export function activeMarkIndexAtTime(marks: readonly SyncedAudioMark[], seconds: number): number {
  if (!marks.length || !Number.isFinite(seconds) || seconds < marks[0].seconds) return -1;
  let lo = 0;
  let hi = marks.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (marks[mid].seconds <= seconds) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * Returns the 0-based Markdown line index currently being spoken at `seconds`,
 * or -1 when no timestamp mark applies yet.
 */
export function activeLineAtTime(marks: readonly SyncedAudioMark[], seconds: number): number {
  const idx = activeMarkIndexAtTime(marks, seconds);
  return idx >= 0 ? marks[idx].line : -1;
}

/** Extracts the first `[mm:ss]` or `[h:mm:ss]` timestamp from a clicked line of text, if present. */
export function timestampFromText(text: string): number | null {
  const m = TIMESTAMP_TOKEN_RE.exec(String(text ?? ''));
  return m ? parseTimestampSeconds(m[1]) : null;
}
