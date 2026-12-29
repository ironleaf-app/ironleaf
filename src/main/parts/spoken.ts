// A talk put in order by the AI somebody chose, asked for with a press. It is sent the sentences with their numbers, and what
// comes back is numbers: the window holds them to what was said.

import { MOST_SAID, orderSystem } from '../../shared/spoken/ask';
import { isPrivatePath } from '../../shared/private';
import type { PartHandle, PartHost } from './host';

export function registerSpoken(handle: PartHandle, host: PartHost): void {
  let asking: AbortController | null = null;
  handle('spoken:order', async (path, raw): Promise<string> => {
    const rel = String(path ?? '');
    const words = String(raw ?? '');
    if (!words.trim() || words.split('\n').length > MOST_SAID || words.length > 120_000) throw new Error('This is too long to put in order with AI.');
    if (isPrivatePath(rel) || host.neverAi(rel) || !host.aiMayRead([rel]).length) throw new Error('This note is kept from the AI you chose, so it can’t read it.');
    asking?.abort();
    const mine = (asking = new AbortController());
    return host.askAi({ system: orderSystem, words, signal: mine.signal, maxTokens: 700 + words.split('\n').length * 12, of: [rel] });
  });
  handle('spoken:stop', () => asking?.abort());
}
