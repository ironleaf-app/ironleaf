// A closer look at a picture by an AI that can see, asked for with a press. The picture goes to it once, made small enough
// to send, and nothing is written here.

import path from 'node:path';
import { isOcrImage } from '../../shared/ocr';
import { lookSystem, readLook, type PictureSays } from '../../shared/photo/what';
import { isPrivatePath } from '../../shared/private';
import type { PartHandle, PartHost } from './host';

export function registerPhoto(handle: PartHandle, host: PartHost): void {
  const { index } = host;
  const picture = (raw: unknown): string => {
    const rel = String(raw ?? '').replace(/\\/g, '/');
    if (!isOcrImage(path.extname(rel).slice(1)) || isPrivatePath(rel) || index.isExcluded(rel)) throw new Error('That picture can’t be read here.');
    return rel;
  };

  handle('photo:sees', () => host.seesPictures());
  let asking: AbortController | null = null;
  handle('photo:look', async (raw): Promise<PictureSays> => {
    const rel = picture(raw);
    if (!host.seesPictures()) throw new Error('The AI you’ve chosen can’t look at pictures. Settings, AI has others.');
    if (host.neverAi(rel) || !host.aiMayRead([rel]).length) throw new Error('This picture is kept from the AI you chose, so it can’t look at it.');
    asking?.abort();
    const mine = (asking = new AbortController());
    const seen = await host.pictureOf(rel);
    const said = await host.askAi({ system: lookSystem, words: 'What does this photo say?', signal: mine.signal, maxTokens: 1500, of: [rel], pictures: [seen] });
    const got = readLook(said, new Date());
    if (!got) throw new Error('The AI couldn’t read a receipt, a label or a list in it.');
    return got;
  });
  handle('photo:stop', () => asking?.abort());
}
