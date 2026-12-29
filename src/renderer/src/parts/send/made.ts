// From a note and what the person chose, the pages to save: the note read for its gaps, its pictures made small enough to
// travel, and one page for each person.

import { isPrivatePath } from '../../../../shared/private';
import { displayTitle } from '../../../../shared/markdown';
import { oneLine } from '../../../../shared/send-safe';
import { readNote, unitPieces, type GapsAsked, type SentNote } from '../../../../shared/send-note';
import { sendPage, type MayDo, type PageIn } from '../../../../shared/send-page';
import type { SendRecord } from '../../../../shared/send-say';
import { fileUrl, isImage, resolveAny } from '../../lib/resolve';
import { docs } from '../../state/docs';
import { getState, prefs } from '../../state/store';

export interface Choices {
  may: MayDo;
  gaps: GapsAsked;
  /** One a line; none is one file for anybody. */
  names: string;
  from: string;
  says: string;
  by: string;
  embeds: boolean;
}

type Pictures = NonNullable<PageIn['pictures']>;

/** A phone's camera makes a picture ten times what a page can use. */
const WIDEST = 1400;

export async function small(url: string): Promise<{ src: string; w: number; h: number } | null> {
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    return null;
  }
  const w = img.naturalWidth || 600;
  const scale = Math.min(1, WIDEST / w);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round((img.naturalHeight || 400) * scale));
  canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { src: canvas.toDataURL('image/webp', 0.82), w: canvas.width, h: canvas.height };
}

const isKept = (path: string) => (target: string): boolean => isPrivatePath(target) || isPrivatePath(resolveAny(target, path));

export interface Ready {
  note: SentNote;
  title: string;
  pictures: Pictures;
  /** Pictures that can't go: on the web, or not found. */
  lost: number;
  embeds: Record<string, SentNote>;
}

/** Everything the page needs that doesn't depend on who it is for. */
export async function readyNote(path: string, c: Pick<Choices, 'gaps' | 'embeds'>, known: Pictures): Promise<Ready> {
  const text = docs.text(path) ?? (await window.nv.notes.read(path));
  const isPrivate = isKept(path);
  const note = readNote(text, { gaps: c.gaps, isPrivate });
  const embeds: Record<string, SentNote> = {};
  if (c.embeds)
    for (const b of note.blocks) {
      if (b.kind !== 'embed' || embeds[b.target]) continue;
      const at = resolveAny(b.target, path);
      if (at && /\.md$/i.test(at) && !isPrivatePath(at)) embeds[b.target] = readNote(docs.text(at) ?? (await window.nv.notes.read(at)), { gaps: { blanks: false, cells: false }, isPrivate });
    }
  const pictures: Pictures = { ...known };
  let lost = 0;
  for (const n of [note, ...Object.values(embeds)])
    for (const u of n.units) {
      if (!n.text.slice(u.from, u.to).includes('![')) continue;
      for (const p of unitPieces(n, u, { isPrivate })) {
        const target = p.picture?.target;
        if (!target || pictures[target]) continue;
        const at = /^[a-z][a-z0-9+.-]*:/i.test(target) ? null : resolveAny(target, path);
        const pic = at && isImage(at) && !isPrivatePath(at) ? await small(fileUrl(at)) : null;
        if (pic) pictures[target] = pic;
        else lost++;
      }
    }
  const props = getState().byPath.get(path)?.props as Record<string, unknown> | undefined;
  return { note, title: oneLine(displayTitle(path, props), 200) || 'Untitled', pictures, lost, embeds };
}

export const namesIn = (written: string): string[] => {
  const out: string[] = [];
  for (const line of written.split('\n')) {
    const name = oneLine(line, 60);
    if (name && !out.some((n) => n.toLowerCase() === name.toLowerCase())) out.push(name);
  }
  return out.slice(0, 200);
};

const newId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) => (n % 36).toString(36)).join('');
const fileTitle = (s: string): string => s.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Note';

export async function pageFor(path: string, r: Ready, c: Choices, to: string, id: string, more: Partial<PageIn> = {}): Promise<string> {
  return sendPage({
    id, note: r.note, title: r.title, file: fileTitle(r.title), from: oneLine(c.from, 60), to, says: c.says, by: c.by, may: c.may,
    pictures: r.pictures, embeds: r.embeds, breaks: !prefs().strictBreaks, isPrivate: isKept(path), ...more,
  });
}

/** The pages, and what to keep of them on this PC. */
export async function makeAll(path: string, r: Ready, c: Choices): Promise<{ record: SendRecord; pages: string[] }> {
  const { lettersFor } = await import('./letters');
  const names = namesIn(c.names);
  const people = (names.length ? names : ['']).map((name) => ({ id: newId(), name, file: name ? `${fileTitle(r.title)} (for ${fileTitle(name)})` : fileTitle(r.title) }));
  const letters = lettersFor(`${r.note.text} ${c.names} ${c.from} ${c.says}`);
  const pages: string[] = [];
  for (const p of people) pages.push(await pageFor(path, r, c, p.name, p.id, { letters }));
  const record: SendRecord = { v: 1, id: newId(), note: path, title: r.title, sent: new Date().toISOString(), by: c.by, may: c.may, gaps: c.gaps, text: r.note.text, people, back: [] };
  return { record, pages };
}
