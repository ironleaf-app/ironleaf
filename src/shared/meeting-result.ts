// SPDX-License-Identifier: AGPL-3.0-or-later
// Pure helpers for the designed After-Meeting result and rich waveform playback:
// auto-title from what was said, empty-template heading pruning, speaker talk shares,
// key figures & dates extraction with timestamps, bookmark & decision waveform markers,
// moment matching, and loose-weekday firming options.

import { addDays, dayLabel, isoDay, readDay } from './days';
import { parseSpeakerDisplay, shownWho, type SpeakerNames } from './meeting-speakers';
import { clockSeconds, type TranscriptLine } from './recorder';

const GENERIC_MEETING_TITLE = /^(?:\d{4}-\d{2}-\d{2}\s+)?(?:meeting|untitled(?:\s+meeting)?|new\s+meeting|call|sync|catch[\s-]?up|notes?)(?:\s+\d{1,2}\s+[a-z]{3,9}(?:\s+\d{2,4})?)?(?:\s+\d+)?$/i;

/** Whether a meeting title is still the default placeholder ("Meeting 11 Dec 2026", "Untitled meeting", etc.). */
export function isGenericMeetingTitle(title: string): boolean {
  return GENERIC_MEETING_TITLE.test(String(title || '').trim());
}

/**
 * Derives a short, plain, sentence-case meeting title (3–7 words) from the AI title hint, summary, or first decision.
 * Returns null if nothing meaningful can be derived.
 */
export function deriveMeetingTitle(summary: string, decisions: readonly string[], titleHint?: string): string | null {
  const cleanTitle = (raw: string): string =>
    raw
      .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
      .replace(/\[\[([^\]]+)\]\]/g, '$1')
      .replace(/["'“”‘’`#*_:;()[\]]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[.,!?]+$/, '')
      .trim();

  if (titleHint) {
    const t = cleanTitle(titleHint);
    if (t.length >= 4 && !isGenericMeetingTitle(t)) {
      const words = t.split(/\s+/).slice(0, 8).join(' ');
      return words.slice(0, 64).trim();
    }
  }
  const source = cleanTitle(summary || decisions[0] || '');
  if (!source) return null;
  const firstSentence = source.split(/[.!?]/)[0]?.trim() ?? '';
  const stripped = firstSentence
    .replace(/^(?:the\s+meeting|we|they|this\s+meeting|the\s+team|in\s+this\s+meeting)\s+(?:was\s+about|covered|discussed|reviewed|went\s+over|talked\s+about|focused\s+on)\s+/i, '')
    .trim();
  const words = (stripped || firstSentence).split(/\s+/).filter(Boolean);
  if (words.length < 2) return null;
  const chosen = words.slice(0, 7).join(' ').replace(/[,;:\-]+$/, '').trim();
  if (!chosen || isGenericMeetingTitle(chosen)) return null;
  return chosen[0].toUpperCase() + chosen.slice(1);
}

/**
 * Strips empty template headings (`## Agenda`, `## Notes`) above `## Summary` / `## Decisions` / `## Actions`
 * when a meeting has real content below them. Any heading with real text under it is left untouched.
 */
export function stripEmptyTemplateHeadings(markdown: string): string {
  if (!/(^|\n)##\s+(?:Summary|Decisions|Actions)\b/i.test(markdown)) return markdown;
  const lines = markdown.split(/\r?\n/);
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^##\s+(?:Agenda|Notes)\s*$/i.test(line.trim())) {
      let j = i + 1;
      let hasContent = false;
      while (j < lines.length && !/^#{1,2}\s+/.test(lines[j])) {
        const t = lines[j].trim();
        if (t && !/^[-*+]\s*(?:\[\s?\])?\s*$/.test(t)) {
          hasContent = true;
          break;
        }
        j++;
      }
      if (!hasContent) {
        i = j;
        continue;
      }
    }
    out.push(line);
    i++;
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

export interface SpeakerShare {
  id: string;
  name: string;
  seconds: number;
  percent: number;
  lines: number;
}

/** Computes how much each speaker spoke from the transcript lines (by estimated turn duration & word count). */
export function speakerTalkShares(lines: readonly TranscriptLine[], names: SpeakerNames, me?: string): SpeakerShare[] {
  if (!lines.length) return [];
  const totals = new Map<string, { id: string; name: string; seconds: number; lines: number }>();
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const shown = shownWho(l.who, names, me) || 'Speaker';
    const rawId = l.who ? parseSpeakerDisplay(l.who) ?? shown : shown;
    const nextAt = i + 1 < lines.length ? lines[i + 1].at : l.at + Math.max(2, l.text.split(/\s+/).length * 0.42);
    const estWordsSec = Math.max(1.2, l.text.split(/\s+/).filter(Boolean).length * 0.42);
    const gap = Math.max(1, Math.min(25, nextAt - l.at));
    const sec = gap > 0.5 ? Math.min(gap, estWordsSec * 1.4) : estWordsSec;
    const key = shown.toLowerCase();
    const cur = totals.get(key) ?? { id: rawId, name: shown, seconds: 0, lines: 0 };
    cur.seconds += sec;
    cur.lines += 1;
    totals.set(key, cur);
  }
  const all = [...totals.values()].sort((a, b) => b.seconds - a.seconds);
  const sum = all.reduce((s, x) => s + x.seconds, 0) || 1;
  return all.map((x) => ({
    ...x,
    seconds: Math.round(x.seconds),
    percent: Math.max(1, Math.round((x.seconds / sum) * 100)),
  }));
}

export interface KeyFigure {
  value: string;
  context: string;
  at: number;
}

const FIGURE_PATTERNS = [
  /(?:A|US|NZ)?\$\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:k|m|million|thousand|plus\s+GST|\+\s*GST))?/gi,
  /\b\d+(?:\.\d+)?%/g,
  /\b\d+(?:\.\d+)?\s*(?:mm|cm|m|km|kg|hours?|hrs?|weeks?|months?|days?)\b/gi,
  /\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+(?:the\s+)?\d{1,2}(?:st|nd|rd|th)\b/gi,
  /\b(?:the\s+)?\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:January|February|March|April|May|June|July|August|September|October|November|December)\b/gi,
  /\b(?:the\s+)?\d{1,2}(?:st|nd|rd|th)\b/gi,
  /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+(?:the\s+)?\d{1,2}(?:st|nd|rd|th)?\b/gi,
];

/** Extracts consequential figures, money amounts, dates and measurements from the transcript with their exact timestamps. */
export function extractKeyFigures(lines: readonly TranscriptLine[], limit = 8): KeyFigure[] {
  const out: KeyFigure[] = [];
  const seen = new Set<string>();
  const snapSnippet = (text: string, idx: number, len: number): string => {
    let start = Math.max(0, idx - 34);
    let end = Math.min(text.length, idx + len + 46);
    // Prefer starting after a sentence break if one falls inside the prefix window.
    const prefix = text.slice(start, idx);
    const sentBreak = Math.max(prefix.lastIndexOf('. '), prefix.lastIndexOf('? '), prefix.lastIndexOf('! '));
    if (sentBreak >= 0) {
      start = start + sentBreak + 2;
    } else if (start > 0) {
      const sp = text.indexOf(' ', start);
      if (sp >= 0 && sp < idx) start = sp + 1;
    }
    const suffix = text.slice(idx + len, end);
    const endBreak = suffix.search(/[.!?](?:\s|$)/);
    if (endBreak >= 0) {
      end = idx + len + endBreak + 1;
    } else if (end < text.length) {
      const sp = text.lastIndexOf(' ', end);
      if (sp > idx + len) end = sp;
    }
    return text.slice(start, end).replace(/\s+/g, ' ').trim();
  };
  for (const l of lines) {
    const text = l.text || '';
    const lineSpans: [number, number][] = [];
    for (const re of FIGURE_PATTERNS) {
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(text)) !== null) {
        const from = m.index;
        const to = m.index + m[0].length;
        // Skip matches contained within an already-captured wider span on this line (e.g. "the 15th" inside "Tuesday the 15th").
        if (lineSpans.some(([a, b]) => from >= a && to <= b)) continue;
        const val = m[0].replace(/\s+/g, ' ').trim();
        const key = val.toLowerCase();
        if (!val || seen.has(key)) continue;
        seen.add(key);
        lineSpans.push([from, to]);
        out.push({ value: val, context: snapSnippet(text, from, m[0].length), at: l.at });
        if (out.length >= limit) return out;
      }
    }
  }
  return out;
}

export interface TimelineMarker {
  at: number;
  kind: 'decision' | 'bookmark';
  label: string;
}

/** Extracts bookmark lines (`- **0:24** ...` or `- [0:24] ...`) from the meeting note. */
export function extractBookmarks(markdown: string): TimelineMarker[] {
  const out: TimelineMarker[] = [];
  for (const line of markdown.split(/\r?\n/)) {
    const m = /^[-*+]\s+(?:\*\*(\d{1,2}:\d{2}(?::\d{2})?)\*\*|\[(\d{1,2}:\d{2}(?::\d{2})?)\]|\[\[[^\]|#]+#(\d{1,2}:\d{2}(?::\d{2})?)(?:\|[^\]]+)?\]\])\s*(.*)$/.exec(line.trim());
    if (!m) continue;
    const stampStr = m[1] || m[2] || m[3] || '';
    const sec = clockSeconds(stampStr);
    if (sec === null) continue;
    const label = (m[4] || 'Bookmark').replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1').trim() || 'Bookmark';
    out.push({ at: sec, kind: 'bookmark', label });
  }
  return out;
}

const STOP = new Set(['the', 'and', 'for', 'that', 'with', 'this', 'from', 'have', 'will', 'they', 'them', 'your', 'about', 'into', 'been', 'were', 'what', 'when', 'then', 'than', 'also', 'just', 'some', 'more', 'need', 'send', 'make']);

/** Finds the closest transcript line timestamp for a decision, action, or question when no explicit moment link was stored. */
export function findMomentForText(text: string, lines: readonly TranscriptLine[]): number | null {
  if (!text || !lines.length) return null;
  // Explicit embedded timestamp link [[rec#0:18|0:18]] or (0:18)
  const linked = /#(\d{1,2}:\d{2}(?::\d{2})?)\b/.exec(text) || /\((\d{1,2}:\d{2}(?::\d{2})?)\)/.exec(text);
  if (linked) {
    const sec = clockSeconds(linked[1]);
    if (sec !== null) return sec;
  }
  const tokens = text
    .toLowerCase()
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .split(/[^a-z0-9$]+/)
    .filter((w) => w.length >= 3 && !STOP.has(w));
  if (!tokens.length) return null;
  let bestAt: number | null = null;
  let bestScore = 0;
  for (const l of lines) {
    const hay = l.text.toLowerCase();
    let score = 0;
    for (const tok of tokens) if (hay.includes(tok)) score += tok.length >= 6 ? 2 : 1;
    if (score > bestScore) {
      bestScore = score;
      bestAt = l.at;
    }
  }
  return bestScore >= 2 ? bestAt : null;
}

/** Extracts decision markers with timestamps for the waveform scrubber. */
export function extractDecisionMarkers(decisions: readonly { text: string; raw?: string }[], lines: readonly TranscriptLine[]): TimelineMarker[] {
  const out: TimelineMarker[] = [];
  for (const d of decisions) {
    const at = findMomentForText(d.raw || d.text, lines);
    if (at !== null) out.push({ at, kind: 'decision', label: d.text });
  }
  return out;
}

/**
 * Concrete date options for a loose weekday phrase like "Friday" said on a Friday:
 * offers the same-day date and next week's date so one click firms it into a real task date.
 */
const WEEKDAY_INDEX: Record<string, number> = { sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3, wed: 3, thursday: 4, thu: 4, thur: 4, thurs: 4, friday: 5, fri: 5, saturday: 6, sat: 6 };

export function firmDateOptions(whenWords: string, ref: Date = new Date()): { label: string; iso: string }[] {
  const clean = String(whenWords || '').trim().replace(/^(?:by|on|due)\s+/i, '');
  if (!clean) return [];
  const wd = WEEKDAY_INDEX[clean.toLowerCase()];
  if (wd !== undefined && wd === ref.getDay()) {
    const nextWeek = addDays(ref, 7);
    return [
      { label: `Today (${dayLabel(ref, ref)})`, iso: isoDay(ref) },
      { label: `Next ${dayLabel(nextWeek, ref)}`, iso: isoDay(nextWeek) },
    ];
  }
  const d = readDay(clean, ref);
  if (!d) return [];
  return [{ label: dayLabel(d, ref), iso: isoDay(d) }];
}
