// SPDX-License-Identifier: AGPL-3.0-or-later
// A block of somebody's own as it is kept. In a note it is a ```block with its name and a few plain lines, name: value.
// What draws it is a note too, in a folder called Blocks: a line on what it is, the lines it starts with, then its html,
// css and js, each in a ``` of its own. docs/FORMAT.md says it for people. Pure: no window, no files.

import { BLOCK_LIMITS, cleanName, cleanValue, type BlockChange, type BlockLine } from './block-frame';

export const BLOCKS_FOLDER = 'Blocks';

/** What draws a block. */
export interface BlockCode {
  html: string;
  css: string;
  js: string;
}
export interface BlockNote extends BlockCode {
  /** What it is for, in a sentence. */
  about: string;
  /** The lines a new one starts with. */
  starts: string;
}

/** A block as the window is told of it. */
export interface BlockFound {
  name: string;
  /** The note it is kept in; null for one that came with Ironleaf and hasn't been used yet. */
  path: string | null;
  about: string;
  starts: string;
  code: BlockCode;
  /** It may run on this PC. */
  may: boolean;
  /** Its code is just as it came with Ironleaf. */
  ready: boolean;
  /** Another version of it has run here: this one has changed since. */
  known: boolean;
}

const lf = (s: string): string => s.replace(/\r\n?/g, '\n');

// ── The lines of one in a note ──

const LINE = /^\s*([^:\n]{1,200}?)\s*:(?:\s+(.*))?$/;

/** Every name: value line, as written. Lines that are not one are left alone, and out of this. */
export function blockLines(source: string): BlockLine[] {
  const out: BlockLine[] = [];
  for (const line of lf(source).split('\n')) {
    if (line.length > BLOCK_LIMITS.value + 300) continue;
    const m = LINE.exec(line);
    if (m && cleanName(m[1])) out.push([cleanName(m[1]), (m[2] ?? '').trim()]);
    if (out.length >= BLOCK_LIMITS.lines) break;
  }
  return out;
}

/** The lines after a block has changed some of them: each keeps its place, a new one goes last, null takes one away.
 *  `indent` is what stands before its ``` marks, in a list say. */
export function changeLines(source: string, changes: readonly BlockChange[], indent = ''): string {
  const crlf = source.includes('\r\n');
  const lines = lf(source).split('\n');
  const end = lines.length > 1 && lines.at(-1) === '' ? lines.pop() : undefined;
  if (lines.length === 1 && !lines[0].trim()) lines.pop();
  for (const [rawName, rawValue, to] of changes) {
    const name = cleanName(rawName);
    if (!name) continue;
    const at = lines.findIndex((l) => cleanName(LINE.exec(l.length > 2300 ? '' : l)?.[1]).toLowerCase() === name.toLowerCase());
    if (rawValue === null) {
      if (at >= 0) lines.splice(at, 1);
      continue;
    }
    const value = cleanValue(rawValue);
    if (at >= 0) lines[at] = `${to ? `${indent}${to}:` : lines[at].slice(0, lines[at].indexOf(':') + 1)}${value ? ` ${value}` : ''}`;
    else if (lines.length < BLOCK_LIMITS.lines) lines.push(`${indent}${name}:${value ? ` ${value}` : ''}`);
  }
  if (end !== undefined) lines.push(end);
  return lines.join(crlf ? '\r\n' : '\n');
}

/** The ``` line that opens one: its marks and its name. */
const OPEN = /^( {0,3})(`{3,}|~{3,})[ \t]*block(?:[ \t]+([^`\n]*?))?[ \t]*$/i;
export function blockOpens(line: string): { mark: string; name: string } | null {
  const m = line.length > 300 ? null : OPEN.exec(line);
  return m ? { mark: m[2], name: (m[3] ?? '').trim() } : null;
}
/** The word after the ``` as a block's name; null when it is some other kind of block. */
export function blockNamed(info: string): string | null {
  const m = /^block(?:[ \t]+(.*))?$/i.exec(info.trim());
  return m ? (m[1] ?? '').trim() : null;
}

const shuts = (line: string, mark: string): boolean => {
  const t = line.trim();
  return t.length >= mark.length && t === mark[0].repeat(t.length);
};

export interface BlockPlace {
  name: string;
  /** Its first and last line, marks included, from 0. */
  start: number;
  end: number;
  source: string;
  indent: string;
}
/** Every block of somebody's own in a note, outside other code. */
export function blocksIn(text: string): BlockPlace[] {
  if (!/block/i.test(text)) return [];
  const lines = lf(text).split('\n');
  const out: BlockPlace[] = [];
  let open: { mark: string; name: string | null; start: number; indent: string } | null = null;
  lines.forEach((line, i) => {
    if (open) {
      if (!shuts(line, open.mark)) return;
      if (open.name !== null) out.push({ name: open.name, start: open.start, end: i, source: lines.slice(open.start + 1, i).join('\n'), indent: open.indent });
      open = null;
      return;
    }
    const m = /^( {0,3})(`{3,}|~{3,})/.exec(line);
    if (m) open = { mark: m[2], name: blockOpens(line)?.name ?? null, start: i, indent: m[1] };
  });
  return out;
}

/** A block put in a note: its name and the lines it starts with. */
export const blockWords = (name: string, starts: string): string => `\`\`\`block ${name}\n${lf(starts).replace(/\n+$/, '')}${starts.trim() ? '\n' : ''}\`\`\``;

/** What a copy that can't run anything says of one: its name, and its lines as a small list. */
export function blockAsWords(name: string, source: string): string {
  const safe = (s: string) => s.replace(/([\\`*_[\]<>#|])/g, '\\$1');
  const lines = blockLines(source);
  return `**${safe(name) || 'Block'}**\n${lines.length ? `\n${lines.map(([n, v]) => `- ${safe(n)}${v ? `: ${safe(v)}` : ''}`).join('\n')}\n` : ''}`;
}

// ── The note that draws it ──

const FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*([\w-]*)/;
const KIND: Record<string, keyof BlockCode | 'starts'> = { html: 'html', css: 'css', js: 'js', javascript: 'js', block: 'starts' };

/** What a note in Blocks holds; null when it draws nothing. */
export function readBlockNote(text: string): BlockNote | null {
  const all = lf(text);
  const body = all.startsWith('---\n') ? all.replace(/^---\n[\s\S]*?\n---[ \t]*(?:\n|$)/, '') : all;
  const lines = body.split('\n');
  const found: Partial<Record<keyof BlockCode | 'starts', string>> = {};
  const said: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = FENCE.exec(lines[i]);
    if (!m) {
      if (!Object.keys(found).length) said.push(lines[i]);
      continue;
    }
    const inside: string[] = [];
    for (i++; i < lines.length && !shuts(lines[i], m[1]); i++) inside.push(lines[i]);
    const kind = KIND[m[2].toLowerCase()];
    if (kind && found[kind] === undefined) found[kind] = inside.join('\n');
  }
  if (found.html === undefined && found.js === undefined) return null;
  const about = said.filter((l) => l.trim() && !/^\s*(?:#|<!--)/.test(l)).join(' ').trim().slice(0, 400);
  return { about, starts: found.starts ?? '', html: found.html ?? '', css: found.css ?? '', js: found.js ?? '' };
}

const fenced = (kind: string, code: string): string => {
  const longest = Math.max(2, ...[...code.matchAll(/^\s*(`{3,})/gm)].map((m) => m[1].length));
  const mark = '`'.repeat(longest + 1);
  return `${mark}${kind}\n${lf(code).replace(/\n+$/, '')}\n${mark}`;
};
/** The note for a block, as Ironleaf writes it. */
export const writeBlockNote = (name: string, b: BlockNote): string =>
  `${b.about.trim()}\n\n${fenced(`block ${name}`, b.starts)}\n\n${fenced('html', b.html)}\n\n${fenced('css', b.css)}\n\n${fenced('js', b.js)}\n`;

/** What is hashed to know a block again: what it runs, and none of its words. */
export const codeWords = (c: BlockCode): string => JSON.stringify([c.html, c.css, c.js].map((s) => lf(s).replace(/\s+$/, '')));

/** A name a block can have: it is a file's name, and stands on the ``` line. */
export const blockTitle = (name: string): string => name.replace(/[\p{Cc}\\/:*?"<>|`#^[\]]+/gu, ' ').replace(/ {2,}/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 60).trim();

/** Where a block may be kept for a note, the nearest first: a Blocks folder beside it, or in any folder above it. */
export function blockHomes(note: string, name: string): string[] {
  const parts = note.replace(/\\/g, '/').split('/').slice(0, -1);
  const out: string[] = [];
  for (let i = parts.length; i >= 0; i--) out.push([...parts.slice(0, i), BLOCKS_FOLDER, `${name}.md`].join('/'));
  return out;
}

/** The block a note in a Blocks folder is, by its place; null for any other note. */
export const blockOfPath = (path: string): string | null => /(?:^|\/)Blocks\/([^/]+)\.md$/.exec(path)?.[1] ?? null;
