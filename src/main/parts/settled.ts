// Every decision in the notes, read once for all who ask and again only where a note changed; and which words are rare
// enough in the notes to say what something is about.

import { dayInTitle } from '../../shared/again/runs';
import { readDay, isoDay } from '../../shared/days';
import { isEmailProps, mailOf } from '../../shared/email-note';
import { decisionsIn, weighed, type Weighed } from '../../shared/decided';
import { isIsoDay, isoOf } from '../../shared/hub';
import { isMeetingNote, notePeople } from '../../shared/meetings';
import { isPrivatePath } from '../../shared/private';
import { nothingOfItsOwn } from '../../shared/readers/own';
import type { NoteMeta } from '../../shared/types';
import { recordDay } from './carry';
import type { PartHost } from './host';

/** Any word that something settled has in it. */
export const DECIDES = /\b(?:decisions?|decided|agreed|settled|chose|went with|going with)\b/i;
export const nameOf = (m: NoteMeta): string => m.label || m.title;
const dayOf = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const day = isIsoDay(v.slice(0, 10)) ? null : readDay(v);
  return isIsoDay(v.slice(0, 10)) ? v.slice(0, 10) : day && isoDay(day);
};
/** The day a note was written: what it says, or what its name says, or when its file was made. */
export const writtenOn = (m: NoteMeta): string => (isEmailProps(m.props) ? mailOf(m.props).day : null) ?? recordDay(m) ?? dayOf(m.props.date) ?? dayInTitle(m.title, isoOf(m.mtime))?.day ?? dayOf(m.props.created) ?? isoOf(Math.min(m.mtime, m.born ?? m.mtime));

export class Settled {
  private now: { at: number; of: Weighed[] } = { at: -1, of: [] };
  private read = new Map<string, { mtime: number; size: number; of: Weighed[] }>();
  private seenIn = new Map<string, number>();
  constructor(private readonly host: PartHost) {}

  readable(m: NoteMeta): boolean {
    return /\.md$/i.test(m.path) && !isPrivatePath(m.path) && !this.host.index.isExcluded(m.path) && !this.host.isTemplate(m.path) && !nothingOfItsOwn(m.props, this.host.index.content(m.path));
  }
  all(): readonly Weighed[] {
    const { index } = this.host;
    if (this.now.at === index.generation()) return this.now.of;
    const of: Weighed[] = [];
    for (const m of index.allMeta()) {
      if (!this.readable(m) || m.props.source || m.props.url) continue;
      let was = this.read.get(m.path);
      if (!was || was.mtime !== m.mtime || was.size !== m.size) {
        const text = index.content(m.path);
        if (text === undefined) continue;
        const met = isMeetingNote(m.path, m.props);
        this.read.set(m.path, (was = { mtime: m.mtime, size: m.size, of: DECIDES.test(text) ? decisionsIn({ path: m.path, title: nameOf(m), text, day: recordDay(m) ?? writtenOn(m), with: met ? notePeople(text, m.props) : [] }).map(weighed) : [] }));
      }
      of.push(...was.of);
    }
    for (const p of this.read.keys()) if (!index.get(p)) this.read.delete(p);
    this.seenIn.clear();
    this.now = { at: index.generation(), of };
    return of;
  }
  /** Not a word found all over the notes. Among notes of one project more may have it. */
  rare(root: string, share = 0.06): boolean {
    const { index } = this.host;
    let n = this.seenIn.get(root);
    if (n === undefined) {
      const is = new RegExp(`(?<!\\p{L})${root.replace(/[^\p{L}\p{N}]/gu, '.')}`, 'iu');
      n = 0;
      for (const m of index.allMeta()) if (is.test(index.content(m.path) ?? '')) n++;
      this.seenIn.set(root, n);
    }
    return n <= Math.max(12, index.allMeta().length * share);
  }
}

const made = new WeakMap<PartHost, Settled>();
/** The one of these for a library's host. */
export function settledOf(host: PartHost): Settled {
  let it = made.get(host);
  if (!it) made.set(host, (it = new Settled(host)));
  return it;
}
