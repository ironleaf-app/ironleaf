// The picture on a note's card, or the band of calm colour its page has. A note with neither starts with its name.

import { useState } from 'react';
import { readCover } from '../../../../../shared/note-page';
import { valueOf, type ViewRow } from '../../../../../shared/views';
import { fileUrl, resolveFile } from '../../../lib/resolve';

export function Cover({ row, prop }: { row: ViewRow; prop: string }) {
  const [broken, setBroken] = useState(false);
  const cover = readCover([valueOf(row, prop)].flat()[0]);
  if (cover?.kind === 'colour') return <span className="rc-cover n-cover" data-cover={cover.colour} aria-hidden="true" />;
  return cover?.kind === 'picture' && !broken && <img className="rc-cover" src={fileUrl(resolveFile(cover.path, row.path) ?? cover.path)} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBroken(true)} />;
}
