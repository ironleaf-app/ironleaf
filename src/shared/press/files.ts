// SPDX-License-Identifier: AGPL-3.0-or-later
// The files a design can be saved as, and which suit which kind of page. Pure.

import type { DocKind } from './kinds';
import type { Story } from './story';

export type FileKind = 'pdf' | 'docx' | 'pptx' | 'xlsx' | 'png';
export const FILES: Record<FileKind, { ext: string; name: string; line: string }> = {
  pdf: { ext: 'pdf', name: 'PDF', line: 'Looks the same everywhere, with words you can search and copy' },
  docx: { ext: 'docx', name: 'Word', line: 'To go on writing in, with real headings, contents and charts' },
  pptx: { ext: 'pptx', name: 'PowerPoint', line: 'Words, tables and charts you can change, with your notes under each' },
  xlsx: { ext: 'xlsx', name: 'Excel', line: 'Its tables, each on a sheet, with totals and charts' },
  png: { ext: 'png', name: 'Picture', line: 'A page as a picture, for a message or a slide' },
};
export const isFileKind = (v: unknown): v is FileKind => typeof v === 'string' && Object.hasOwn(FILES, v);

/** What a design saves as, the one it is made for first. */
export function savesAs(kind: DocKind, story: Story): FileKind[] {
  const cells = story.numbers.length > 0 || story.parts.some((p) => p.blocks.some((b) => b.k === 'table' || (b.k === 'figure' && !!b.table)));
  const sheets: FileKind[] = cells ? ['xlsx'] : [];
  if (kind.family === 'book') return sheets;
  if (kind.family === 'slides') return ['pptx', 'pdf', 'png', ...sheets];
  if (kind.family === 'sheet') return ['pdf', 'png', 'pptx', ...sheets];
  return ['pdf', 'docx', 'png', ...sheets];
}
