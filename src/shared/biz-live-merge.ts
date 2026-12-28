import { isMap, isScalar, parseDocument } from 'yaml';
import { frontMatterRange } from './frontmatter';
import { splitLines } from './note-diff';
import { liveLineDiff } from './biz-live-lines';
import { mergeEdits } from './merge-text';

interface LineEdit {
  from: number;
  to: number;
  lines: string[];
}

function edits(base: string[], next: string[]): LineEdit[] {
  const result: LineEdit[] = [];
  let at = 0;
  let edit: LineEdit | undefined;
  const flush = () => {
    if (!edit) return;
    if (edit.to - edit.from === edit.lines.length) {
      edit.lines.forEach((line, index) => {
        const from = edit!.from + index;
        if (line !== base[from]) result.push({ from, to: from + 1, lines: [line] });
      });
    } else result.push(edit);
    edit = undefined;
  };
  for (const [op, line] of liveLineDiff(base, next)) {
    if (op === 'same') {
      flush();
      at++;
    } else {
      edit ??= { from: at, to: at, lines: [] };
      if (op === 'del') edit.to = ++at;
      else edit.lines.push(line);
    }
  }
  flush();
  return result;
}

function mergeLines(base: string, mine: string, theirs: string): string | null {
  if (mine === theirs || theirs === base) return mine;
  if (mine === base) return theirs;
  const lines = splitLines(base);
  const a = edits(lines, splitLines(mine));
  const b = edits(lines, splitLines(theirs));
  const out: string[] = [];
  let at = 0;
  let i = 0;
  let j = 0;
  const put = (edit: LineEdit) => {
    for (; at < edit.from; at++) out.push(lines[at]);
    for (const line of edit.lines) out.push(line);
    at = edit.to;
  };
  while (i < a.length || j < b.length) {
    const one = a[i];
    const two = b[j];
    if (!two) put(a[i++]);
    else if (!one) put(b[j++]);
    else if (one.from === two.from && one.to === two.to) {
      if (one.lines.join('') === two.lines.join('')) put(one);
      else if (one.from === one.to && two.lines.at(-1)?.endsWith('\n')) {
        put(two);
        put(one);
      } else if (one.to === one.from + 1 && one.lines.length === 1 && two.lines.length === 1) {
        const merged = mergeEdits(lines[one.from], one.lines[0], two.lines[0]);
        if (merged === null) return null;
        put({ ...one, lines: [merged] });
      } else return null;
      i++;
      j++;
    } else if (one.to <= two.from) put(a[i++]);
    else if (two.to <= one.from) put(b[j++]);
    else if (!one.lines.length && !two.lines.length) {
      const end = Math.min(one.to, two.to);
      put({ from: Math.min(one.from, two.from), to: end, lines: [] });
      if (one.to === end) i++;
      else one.from = end;
      if (two.to === end) j++;
      else two.from = end;
    } else return null;
  }
  return out.join('') + lines.slice(at).join('');
}

function fields(text: string) {
  const range = frontMatterRange(text);
  const yaml = range?.yaml ?? '';
  const doc = parseDocument(yaml, { prettyErrors: false, logLevel: 'error' });
  if (doc.errors.length || (doc.contents && (!isMap(doc.contents) || doc.contents.flow))) return null;
  const entries = new Map<string, string>();
  const items = isMap(doc.contents) ? doc.contents.items : [];
  const offsets: number[] = [];
  const keys: string[] = [];
  for (const { key } of items) {
    if (!isScalar(key) || !key.range) return null;
    const name = String(key.value);
    if (keys.includes(name)) return null;
    keys.push(name);
    offsets.push(yaml.lastIndexOf('\n', key.range[0] - 1) + 1);
  }
  for (let i = 0; i < keys.length; i++) entries.set(keys[i], yaml.slice(offsets[i], offsets[i + 1]));
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const opening = range ? text.slice(0, text.indexOf('\n') + 1) : `---${eol}`;
  return {
    entries, preamble: yaml.slice(0, offsets[0]), opening,
    closing: range ? text.slice(opening.length + yaml.length, range.to) : `---${eol}`,
    body: range ? text.slice(range.to) : text, has: !!range,
  };
}

/** Keep each top-level field as written, including fields the app does not recognise. */
export function mergeNote(base: string, mine: string, theirs: string): string | null {
  if (mine === theirs || theirs === base) return mine;
  if (mine === base) return theirs;
  const bom = '\uFEFF';
  if (base.startsWith(bom) && mine.startsWith(bom) && theirs.startsWith(bom)) {
    const merged = mergeNote(base.slice(1), mine.slice(1), theirs.slice(1));
    return merged === null ? null : bom + merged;
  }
  const b = fields(base);
  const a = fields(mine);
  const t = fields(theirs);
  if (!b || !a || !t || (!b.has && !a.has && !t.has)) return mergeLines(base, mine, theirs);
  const body = mergeLines(b.body, a.body, t.body);
  const preamble = mergeLines(b.preamble, a.preamble, t.preamble);
  if (body === null || preamble === null) return null;
  const parts: string[] = [];
  for (const key of new Set([...b.entries.keys(), ...t.entries.keys(), ...a.entries.keys()])) {
    const before = b.entries.get(key);
    const mine = a.entries.get(key);
    const theirs = t.entries.get(key);
    if (mine !== theirs && mine !== before && theirs !== before) return null;
    const value = mine === before ? theirs : mine;
    if (value !== undefined) parts.push(value);
  }
  const frame = t.has ? t : a;
  if (!parts.length && !preamble && !(a.has && t.has)) return body;
  return frame.opening + preamble + parts.join('') + frame.closing + body;
}
