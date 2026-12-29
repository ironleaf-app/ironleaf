// A letter that is a note already, read as the email it was: its fields put back over its words, on the same lines, so what
// is read out of it opens where it stands. Pure; tests/find-more.test.mjs.

import { isoDay } from '../days';
import { readEmailFile } from '../email-file';
import { emailNoteText, fieldsOf, mailOf } from '../email-note';
import { frontEnd } from '../work-meetings';
import { heapOf, type Heap } from './what';

const said = (v: unknown): string => (typeof v === 'string' ? v : v instanceof Date ? isoDay(v) : '');
/** Who it is from, to, and the day it was sent, by either of the names those have been kept under. */
export function mailEnds(props: Record<string, unknown>): { from: string; to: string; cc: string; subject: string; day: string } {
  const { from, to, day } = mailOf(props);
  return { from, to, cc: said(props.email_cc ?? props.cc), subject: said(props.email_subject ?? props.subject), day: day ?? '' };
}

export function letterOf(text: string, props: Record<string, unknown>, now: Date): Heap {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const front = frontEnd(lines);
  const { from, to, day, subject } = mailEnds(props);
  if (!front || !from) return heapOf(text, now);
  const over = [`From: ${from}`, `To: ${to}`, `Date: ${day}`, `Subject: ${subject}`];
  const top = lines.findIndex((l, i) => i >= front && l.trim() && !/^#\s/.test(l) && !/^From\s+\S.{0,80}$/.test(l));
  const files = lines.findIndex((l, i) => i >= front && /^##\s+Attachments\s*$/.test(l));
  // The fields take the front's own lines, of which there are always more.
  return heapOf(lines.map((l, i) => (i < front ? over[i] ?? '' : i < top || (files > 0 && i >= files) ? '' : l)).join('\n'), now);
}

/** What was pasted, as a note of its own: an email with its fields, or the words as they are. */
export function keptText(text: string, of: { is: Heap['is']; from: string; subject: string }): string {
  if (of.is !== 'email') return text;
  const read = readEmailFile('pasted.eml', new TextEncoder().encode(text.trim()));
  return emailNoteText(read?.from ? { ...fieldsOf(read), files: [] } : { from: of.from, to: '', cc: '', date: '', id: '', subject: of.subject, words: text, files: [] });
}
