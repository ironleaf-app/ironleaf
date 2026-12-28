// SPDX-License-Identifier: AGPL-3.0-or-later
// Names the speech service should know (people, companies, the meeting invite and project): at most 100 names,
// each at most 60 characters, ordered most likely first. Never reads note body text; only structured names.

export const SPEECH_WORDS_MAX = 100;
export const SPEECH_WORD_MAX_LEN = 60;

const STRIP_WIKI = (raw: string): string => {
  const s = String(raw || '').trim();
  const m = /^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/.exec(s);
  if (m) return (m[2] || m[1] || '').trim();
  return s.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1').trim();
};

const CLEAN_ONE = (raw: unknown): string => {
  if (typeof raw !== 'string') return '';
  return STRIP_WIKI(raw)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, SPEECH_WORD_MAX_LEN)
    .trim();
};

/** Cleans, deduplicates (case-insensitively, keeping first casing), and caps a list of speech vocabulary names. */
export function cleanSpeechWords(list: readonly unknown[] | null | undefined, limit = SPEECH_WORDS_MAX): string[] {
  if (!Array.isArray(list)) return [];
  const cap = Math.max(0, Math.min(SPEECH_WORDS_MAX, Math.floor(limit)));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const w = CLEAN_ONE(item);
    if (!w || w.length < 2) continue;
    const key = w.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(w);
    if (out.length >= cap) break;
  }
  return out;
}

const GENERIC_TITLE = /^(meeting|untitled|notes?|call|sync|catch[\s-]?up|chat|standup|check[\s-]?in)(\s+\d{1,2}\s+[a-z]{3,9}\s+\d{2,4})?$/i;
const DATE_PREFIX = /^\d{4}-\d{2}-\d{2}\s*/;

/**
 * Builds the prioritised list of up to 100 names (max 60 letters each) for speech recognition.
 * Most likely first: meeting invite / attendees, named speakers, current project, remembered fixes,
 * vault people, vault companies/clients, other projects, and a meaningful meeting title.
 */
export function collectSpeechNames(opts: {
  invite?: readonly string[];
  speakers?: readonly string[];
  project?: string;
  fixes?: readonly string[];
  people?: readonly string[];
  companies?: readonly string[];
  projects?: readonly string[];
  title?: string;
}): string[] {
  const titleClean = CLEAN_ONE((opts.title ?? '').replace(DATE_PREFIX, ''));
  const titleNames = titleClean && !GENERIC_TITLE.test(titleClean) ? [titleClean] : [];
  return cleanSpeechWords([
    ...(opts.invite ?? []),
    ...(opts.speakers ?? []),
    ...(opts.project ? [opts.project] : []),
    ...(opts.fixes ?? []),
    ...titleNames,
    ...(opts.people ?? []),
    ...(opts.companies ?? []),
    ...(opts.projects ?? []),
  ]);
}
