// Things a note says to have along: "Bring the samples", "Bring: tape, chalk", "- [ ] Print the plans", or a list under a
// heading that says so. Taking minutes, bringing something up and returning a call are not things. Pure.

import { plainText } from '../../plain-text';
import { upper } from '../say';

export interface Thing {
  line: number;
  raw: string;
  /** What to do with it, small: "bring", "print". */
  verb: string;
  /** Each thing by itself: "The samples". */
  what: string[];
  /** The line's words, clean. */
  words: string;
  /** Its box: open, ticked, or it has none. */
  box: 'open' | 'done' | null;
}
/** What goes with you, and what has to be made ready first. */
export const ALONG = new Set(['bring', 'take', 'pack', 'return', 'hand in', 'hand over', 'show', 'carry', 'drop off', 'don’t forget', 'grab']);
export const READY = new Set(['print', 'charge', 'load', 'collect', 'pick up', 'sign']);
const VERB = /^(?:please\s+|remember to\s+|need to\s+|must\s+|you\s+)?(bring along|bring|take along|take with (?:you|us|me)|take|pack|return|hand in|hand over|show|carry|drop off|don[’']t forget(?: to (?:bring|take|pack))?|grab|print(?: out)?|charge|load|collect|pick up|sign)\b\s*(:|[–—-](?=\s))?\s*(.+)$/iu;
const HEAD = /^(?:what to |things to |to )?(?:bring|pack|take)(?: along| with (?:you|us))?\s*:?$/i;
/** After "take", "bring" and the rest: said of something that isn't a thing in the hand. */
const NOT = /^(?:notes?|the notes|(?:the )?minutes|(?:some |a |the )?(?:photos?|pictures?|measurements?|readings?|look|break|walk|seat|note|vote|moment|step|breath|call)|stock|turns?|care|part|place|time|action|over|off|out|down|on|up|forward|back|it|that|this|them|him|her|me|us|everyone|how|why|what|where|that|to|in|for|with|at|from|a turn|the lead|the train|the bus|the tram|the ferry|the lift|the stairs|the dogs?)\b/i;
const CHORE = /\b(?:out|down|off|apart|away|up|calls?|e-?mails?|messages?)$/i;
const bare = (s: string): string => s.replace(/\s+(?:to|on|at|by|before|when|so that|because|if|from)\s.*$/i, '').replace(/[.;,:\s]+$/, '').trim();

function split(rest: string, listed: boolean): string[] {
  const byComma = rest.split(/\s*[,;]\s*/).filter(Boolean);
  const many = listed || byComma.length > 1;
  return byComma.flatMap((p) => (many ? p.split(/^and\s+|\s+and\s+/i) : p.split(/\s+and\s+(?=(?:the|a|an|my|our|your|his|her|their|two|three|some|spare)\s)/i))).map((p) => bare(p.trim())).filter((p) => p && p.length < 90);
}

/** One line of its own: what it says to have along, or null. */
export function thingOf(words: string): { verb: string; what: string[] } | null {
  const m = VERB.exec(words.trim());
  if (!m) return null;
  const verb = m[1].toLowerCase().replace(/'/g, '’').replace(/^(bring|take) (?:along|with \w+)$/, '$1').replace(/^print out$/, 'print').replace(/^don’t forget.*$/, 'don’t forget');
  const rest = m[3];
  if (NOT.test(rest) || CHORE.test(bare(rest)) || /\?\s*$/.test(rest)) return null;
  // "Show Ola the drawings", "Return the ladder": who it is for is not a thing.
  const said = verb === 'show' ? rest.replace(/^\p{Lu}\p{L}+(?:\s+\p{Lu}\p{L}+)?\s+(?=(?:the|a|my|our)\b)/u, '') : rest;
  if (verb === 'show' && !/^(?:the|a|my|our)\b/i.test(said)) return null;
  const what = split(said, !!m[2]);
  return what.length ? { verb, what: what.map(upper) } : null;
}

/** Every one in a note, in its order. */
export function thingsIn(text: string): Thing[] {
  if (!/\b(?:bring|take|pack|return|hand (?:in|over)|show|carry|drop off|forget|grab|print|charge|load|collect|pick up|sign)\b/i.test(text)) return [];
  const out: Thing[] = [];
  const lines = text.split(/\r?\n/);
  let under = false;
  let code = false;
  let front = lines[0]?.trim() === '---';
  lines.forEach((raw, line) => {
    if (front) { if (line && raw.trim() === '---') front = false; return; }
    if (/^\s*(?:```|~~~)/.test(raw)) { code = !code; return; }
    if (code || !raw.trim()) return;
    const head = /^#{1,6}\s+(.+)$/.exec(raw);
    if (head) { under = HEAD.test(plainText(head[1]).trim()); return; }
    const item = /^\s*(?:[-*+]|\d{1,3}[.)])\s+(?:\[([^\]])\]\s+)?(.+)$/.exec(raw);
    const words = plainText(item?.[2] ?? raw).trim().replace(/\s+/g, ' ');
    const box = item?.[1] === undefined ? null : /[xX-]/.test(item[1]) ? 'done' : 'open';
    if (HEAD.test(words)) { under = true; return; }
    if (!item) under = false;
    const got = thingOf(words) ?? (under && item && words.length < 90 ? { verb: 'bring', what: [upper(bare(words))] } : null);
    if (got) out.push({ line, raw, words, box, ...got });
  });
  return out;
}
