// Wave B's live blocks (3.1), one door for Live Preview (editor/queryBlock.ts) and Reading (lib/hydrate.ts):
// ```query (lib/queryBlock.ts), ```journal (lib/journalBlock.ts) and ```button (lib/buttonBlock.ts). Blocks on
// screen are drawn again when the notes change (the revision moves), so a list stays live while the notes load and
// as they are edited.

import { getState } from '../state/store';

const live = new Map<HTMLElement, { lang: string; source: string }>();
let seen = -1;
let timer: number | null = null;

function watch(): void {
  if (timer !== null) return;
  seen = getState().revision;
  timer = window.setInterval(() => {
    for (const box of [...live.keys()]) if (!box.isConnected) live.delete(box);
    if (!live.size) {
      window.clearInterval(timer!);
      timer = null;
      return;
    }
    const rev = getState().revision;
    if (rev === seen) return;
    seen = rev;
    for (const [box, b] of live) void draw(box, b.lang, b.source, true);
  }, 1500);
}

async function draw(box: HTMLElement, lang: string, source: string, fresh = false): Promise<void> {
  if (lang === 'journal') return (await import('./journalBlock')).fillJournalBlock(box, source);
  if (lang === 'button') return (await import('./buttonBlock')).fillButtonBlock(box, source);
  return (await import('./queryBlock')).fillQueryBlock(box, source, fresh);
}

export async function fillWaveBlock(box: HTMLElement, lang: string, source: string): Promise<void> {
  if (lang !== 'button') {
    live.set(box, { lang, source });
    watch();
  }
  return draw(box, lang, source);
}
