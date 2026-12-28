import { minimalChange, splitLines } from './note-diff';
import { liveLineDiff } from './biz-live-lines';

export interface TextEdit {
  from: number;
  to: number;
  insert: string;
}

/** Separate distant edits so editor history, cursor positions and peer changes between them survive. */
export function liveEdits(before: string, after: string): TextEdit[] {
  if (before === after) return [];
  const out: TextEdit[] = [];
  let at = 0;
  let removed = '';
  let inserted = '';
  const flush = () => {
    let change = minimalChange(removed, inserted);
    if (change) {
      const breaksPair = (value: string, at: number) => /[\uD800-\uDBFF]/.test(value[at - 1] ?? '') && /[\uDC00-\uDFFF]/.test(value[at] ?? '');
      if (breaksPair(removed, change.from) || breaksPair(removed, change.to)) {
        const from = change.from - Number(breaksPair(removed, change.from));
        const to = change.to + Number(breaksPair(removed, change.to));
        change = { from, to, insert: removed.slice(from, change.from) + change.insert + removed.slice(change.to, to) };
      }
      out.push({ from: at + change.from, to: at + change.to, insert: change.insert });
    }
    at += removed.length;
    removed = inserted = '';
  };
  for (const [op, line] of liveLineDiff(splitLines(before), splitLines(after))) {
    if (op === 'same') {
      flush();
      at += line.length;
    } else if (op === 'add') inserted += line;
    else removed += line;
  }
  flush();
  return out;
}

/** Replay local typing onto received text. A competing replacement keeps both insertions. */
export function rebaseLiveEdits(before: string, typed: string, current: string): TextEdit[] {
  if (typed === current) return [];
  if (before === current) return liveEdits(before, typed);
  const theirs = liveEdits(before, current);
  const result: TextEdit[] = [];
  for (const edit of liveEdits(before, typed)) {
    if (theirs.some((peer) => peer.from === edit.from && peer.to === edit.to && peer.insert === edit.insert)) continue;
    const put = (from: number, to: number, insert: string) => {
      if (from === to && !insert) return;
      const previous = result.at(-1);
      if (previous?.to === from) {
        previous.to = to;
        previous.insert += insert;
      } else result.push({ from, to, insert });
    };
    let offset = 0;
    let start = edit.from;
    let insert = edit.insert;
    // Only delete ranges that are still the same. Remote insertions and replacements keep their words.
    for (const peer of theirs) {
      if (peer.from >= edit.to && (peer.from > edit.to || edit.from < edit.to)) break;
      const drift = peer.insert.length - (peer.to - peer.from);
      if (peer.to <= start) {
        offset += drift;
        continue;
      }
      if (peer.from > start) {
        put(start + offset, peer.from + offset, insert);
        insert = '';
      }
      start = peer.to;
      offset += drift;
      if (start >= edit.to) break;
    }
    put(start + offset, Math.max(start, edit.to) + offset, insert);
  }
  return result;
}
