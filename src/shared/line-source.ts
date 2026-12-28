// Where a line came from: the web page its words were copied on, the note it was cut from, the e-mail or page a whole
// note was made of, or the minute of a recording it was said at. What was pasted is known again by its words, kept only
// as marks no one can read back. Nothing is ever fetched. Pure: no files, no window.

import { lastFootnote } from './ask-marks';
import { bareLine } from './line-story';
import { findMomentForText } from './meeting-result';
import { readTranscript } from './meeting-notes';
import { formatTimestamp } from './synced-audio';
import { readProps } from './frontmatter';

/** Something pasted, as kept in Ironleaf's own folder on this PC. */
export interface Pasted {
  at: number;
  /** The web page it was copied on. */
  url?: string;
  /** The note of yours it was copied in. */
  note?: string;
  /** The kind of thing it was copied from, when that is all the clipboard says: "a document". */
  from?: string;
  /** A mark for each line of it (`lineMark`). */
  lines: string[];
}

const TRACKING = /^(?:utm_\w+|(?:fb|g|ms|ttc|tw|yc|dc|gb|wb)?clid|clid|mc_[ce]id|igshid?|_hs\w+|hs[ac]\w*|mkt_tok|ref_src|ref_url|s_cid|cmpid|ito|spm|vero_\w+|oly_\w+|wt\.\w+|_ga|_gl|si)$/i;
/** Parts of an address that let somebody in. */
const KEYS = /(?:token|secret|passw|session|sess_?id|\bsid$|\bsig$|signature|api_?key|\bkey$|\bauth|\bcode$|\bstate$|jwt|credential)/i;

/** A page's address fit to keep: a web page's only, with what follows people round, signs them in or picks out words
 *  taken off. Null when it isn't one. */
export function pageAddress(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 4000) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || !url.hostname) return null;
  url.username = url.password = '';
  for (const name of [...url.searchParams.keys()]) if (TRACKING.test(name) || KEYS.test(name)) url.searchParams.delete(name);
  url.hash = url.hash.replace(/:~:.*$/, '').replace(/^#$/, '');
  if (KEYS.test(url.hash)) url.hash = '';
  const out = url.toString();
  return out.length > 1500 ? url.origin + url.pathname.slice(0, 1200) : out;
}

/** The address a clipboard says its words are from. `html` is Windows' own form, which opens with lines about itself. */
export function clipboardAddress(clip: { html?: string; page?: string }): string | null {
  const head = (clip.html ?? '').slice(0, 6000).split('<')[0];
  const said = /^SourceURL:([^\r\n]+)/im.exec(head)?.[1];
  // Chromium's own is the address with a length and noughts round it, in one or two bytes a letter.
  const page = /https?:\/\/[^\s"'<>]+/.exec((clip.page ?? '').replace(/[\0-\x1f\x7f]+/g, ''))?.[0];
  return pageAddress(said) ?? pageAddress(page);
}

/** "beanjournal.example" for an address. */
export const siteOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

/** A line's words as a mark they can be known again by and not read back from; '' for one too short to say. */
export function lineMark(line: string): string {
  const said = bareLine(line).toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ') ?? '';
  if (said.length < 8) return '';
  let a = 0x811c9dc5;
  let b = 0x1b873593;
  for (let i = 0; i < said.length; i++) {
    const c = said.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x85ebca6b) >>> 0;
  }
  return a.toString(36) + b.toString(36);
}

/** The paste each mark came in with, the first time it did. */
export function pastedBy(kept: readonly Pasted[]): Map<string, Pasted> {
  const out = new Map<string, Pasted>();
  for (const p of kept) for (const m of p.lines) if (m && !out.has(m)) out.set(m, p);
  return out;
}

export type Origin = { kind: 'page'; url: string; site: string; by?: string } | { kind: 'mail'; from: string; subject?: string; day?: string };

const text = (v: unknown): string => (typeof v === 'string' ? v.trim().slice(0, 300) : '');

/** What a whole note was made of, when it says so in its details: a saved web page, or an e-mail. */
export function originOf(props: Record<string, unknown>): Origin | null {
  if (text(props.type).toLowerCase() === 'email') {
    const from = text(props.email_from);
    if (!from) return null;
    const day = new Date(text(props.email_date) || NaN);
    return { kind: 'mail', from: from.replace(/\s*<[^>]*>\s*$/, '').replace(/^"|"$/g, '') || from, ...(text(props.subject) && { subject: text(props.subject) }), ...(!Number.isNaN(day.getTime()) && { day: day.toISOString() }) };
  }
  const url = props.clipped || props['clip-kind'] || props.site ? pageAddress(text(props.source)) : null;
  return url ? { kind: 'page', url, site: text(props.site) || siteOf(url), ...(text(props.author) && { by: text(props.author) }) } : null;
}

/** After "came": "from The Bean Journal", "in an e-mail from June Park". */
export const originSaid = (o: Origin): string => (o.kind === 'mail' ? `in an e-mail from ${o.from}` : `from ${o.site}`);

const SPOKEN = /^>\s*\*\*(\d{1,2}:\d{2}(?::\d{2})?)\*\*\s*(?:\*([^*:\n][^*\n]{0,79}):\*\s*)?\S/;
/** A line of a transcript: said, not written. */
export const spoken = (line: string): { at: string; who?: string } | null => {
  const m = SPOKEN.exec(line);
  return m && { at: m[1].replace(/^0(?=\d:)/, ''), ...(m[2] && { who: m[2] }) };
};

export interface Moment {
  /** Seconds into the recording, and as said: "12:41". */
  at: number;
  says: string;
  /** The recording's name as the note writes it, when it names one. */
  recording: string | null;
  /** The line says the time itself. Otherwise these are the nearest words that were said. */
  exact: boolean;
  heard?: { who?: string; words: string };
}

const seconds = (clock: string): number => clock.split(':').reduce((n, x) => n * 60 + Number(x), 0);
const LINKED = /\[\[([^\]|#\n]{1,300})#(\d{1,3}:\d{2}(?::\d{2})?)(?:\|[^\]\n]{0,300})?\]\]/;
const STAMPED = /^[\s>]*(?:[-*+]\s+)?(?:\*\*|\[)(\d{1,3}:\d{2}(?::\d{2})?)(?:\*\*|\])/;

/** The moment of a recording a line was said at, or the nearest words to it in a meeting's transcript. */
export function momentOf(line: string, note: string): Moment | null {
  const parts = /##\s+transcript/i.test(note) ? readTranscript(note) : [];
  const linked = LINKED.exec(line);
  if (linked) return { at: seconds(linked[2]), says: linked[2], recording: linked[1].trim(), exact: true };
  const recording = parts.find((p) => p.recording)?.recording ?? null;
  const own = STAMPED.exec(line);
  if (own) return { at: seconds(own[1]), says: own[1], recording, exact: true };
  if (!parts.length || /^\s*#/.test(line)) return null;
  const words = bareLine(line).toLowerCase().match(/[\p{L}\p{N}$]{4,}/gu) ?? [];
  if (words.length < 3) return null;
  for (const p of parts) {
    const at = findMomentForText(bareLine(line).slice(0, 600), p.lines);
    const heard = at === null ? undefined : p.lines.find((l) => l.at === at);
    if (!heard) continue;
    const said = heard.text.toLowerCase();
    // Two words in common are any two lines of one meeting: a good part of them says it is this one.
    const same = new Set(words.filter((w) => said.includes(w)));
    if (same.size < 3 || same.size / new Set(words).size < 0.34) continue;
    return { at: heard.at, says: formatTimestamp(heard.at).replace(/^0(?=\d:)/, ''), recording: p.recording ?? recording, exact: false, heard: { ...(heard.who && { who: heard.who }), words: heard.text } };
  }
  return null;
}

/** The note with a footnote on one line saying where it is from. */
export function withSource(note: string, line: number, said: { url: string; day: string }): string {
  const eol = note.includes('\r\n') ? '\r\n' : '\n';
  const lines = note.split(/\r?\n/);
  if (lines[line] === undefined) return note;
  const n = lastFootnote(note) + 1;
  // Before a line's own name (^k3x9) and a table's last bar, so both go on working.
  const [, words, tail] = /^([\s\S]*?)((?:\s+\^[\w-]{1,60}|\s*\|)?\s*)$/.exec(lines[line].slice(-400)) ?? ['', lines[line].slice(-400), ''];
  lines[line] = `${lines[line].slice(0, -400)}${words}[^${n}]${tail}`;
  while (lines.length && !lines.at(-1)!.trim()) lines.pop();
  const listed = /^\[\^\d{1,3}\]:/.test(lines.at(-1) ?? '');
  return [...lines, ...(listed ? [] : ['']), `[^${n}]: [${siteOf(said.url)}](${said.url.replace(/[()\s]/g, (c) => encodeURIComponent(c).replace('(', '%28').replace(')', '%29'))}), copied on ${said.day}`, ''].join(eol);
}

/** The details at the top of a note, for `originOf`. */
export const detailsOf = (note: string): Record<string, unknown> => {
  try {
    return readProps(note) as Record<string, unknown>;
  } catch {
    return {};
  }
};
