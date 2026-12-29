// What a picture among the notes says, read from the words this PC found in it, and the slip that puts it where it goes.

import { isoDay } from '../../../../shared/days';
import type { PhotoIn } from '../../../../shared/noticed/find/photo';
import { fullDay, inWords, joinNames, money } from '../../../../shared/noticed/say';
import { boardLines, whatPicture, type PictureSays } from '../../../../shared/photo/what';
import { moduleOn } from '../../../../shared/life-modules';
import { modulesNow } from '../../state/modules';
import { readHeap } from '../heap/read';
import { openSlip } from '../noticed/open';

/** Lines somebody wrote, each a line of its own to be read. */
export const listed = (lines: readonly string[]): string => boardLines(lines).map((l) => `- ${l}`).join('\n');

/** null: it hasn't been read, or not here. */
export async function pictureSays(path: string): Promise<PictureSays | null> {
  const lines = await window.nv.ocr.lines(path).catch(() => null);
  return lines ? whatPicture(lines.map((l) => l.text), new Date()) : null;
}
export const photoIn = (path: string, s: PictureSays): Promise<PhotoIn | null> =>
  window.nv.noticed.ask<PhotoIn>('photo', JSON.stringify({ rel: path, lines: boardLines(s.text.split('\n')).slice(0, 6).map((l) => l.slice(0, 80)), facts: s.is === 'label' ? s.facts.slice(0, 13) : [] }));

/** In one line, with what a press does about it. Nothing when it isn't plain, or is put away already. */
export async function offerOf(path: string): Promise<{ says: string; press: string; of: PictureSays } | null> {
  const of = await pictureSays(path);
  if (!of?.is) return null;
  if (of.is === 'receipt') {
    if (!moduleOn(modulesNow(), 'finance')) return null;
    const known = await window.nv.recmod.receiptPreview(of.text);
    const at = await photoIn(path, of);
    return !known || known.duplicate || at?.left ? null : { of, press: 'Put it in Money', says: `A receipt from ${of.who}, ${money(of.total!)}${of.day ? `, ${fullDay(of.day, isoDay(new Date()))}` : ''}.` };
  }
  const at = await photoIn(path, of);
  if (!at || at.written || at.left) return null;
  if (of.is === 'label') return { of, press: 'Write it down', says: `A label: ${joinNames(of.facts.slice(0, 3).map((f) => `${f.name.toLowerCase()} ${f.value}`))}.` };
  const apart = readHeap(listed(of.text.split('\n')));
  const jobs = apart.pieces.filter((p) => p.is === 'ask').length;
  return jobs > 1 ? { of, press: 'Take it apart', says: `This has ${inWords(jobs)} things to do on it.` } : null;
}

export interface PhotoWith { path: string; says?: PictureSays }
export function openPicture(path: string, says?: PictureSays): void {
  const words = 'What this picture says';
  openSlip({ key: `photo\n${path}`, by: 'photo', words, rank: 0, on: [], about: [], from: [], acts: [] }, { is: 'slip', label: words, slip: 'photo', with: { path, says } satisfies PhotoWith }, document.activeElement instanceof HTMLElement ? document.activeElement : null);
}
