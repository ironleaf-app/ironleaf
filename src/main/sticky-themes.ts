// "Group stickies by theme" on a board: the stickies' own words, through the one door for jobs. Nothing is moved here: the
// board draws the themes it gets back, in one step that Undo takes back.

import { OTHER_THEME, readThemes, STICKIES_MOST, stickyLines, type Sticky, type StickyThemes } from '../shared/sticky-themes';
import type { Jobs } from './ai/jobs';

const SYSTEM = `You sort the sticky notes on a whiteboard into themes for Ironleaf, a notes app.

- Make 2 to 6 themes, or fewer when the notes are few. Put every note in exactly one, by its number.
- Name each theme in one to four plain words, in sentence case and Australian English, from what its notes are about. Never "Miscellaneous": notes that fit nowhere go in "${OTHER_THEME}".

Reply with JSON only, no other text, in exactly this shape:
{"themes":[{"name":"<the theme>","notes":[1,4]}]}`;

export async function stickyThemes(jobs: Pick<Jobs, 'job'>, board: string, all: readonly Sticky[]): Promise<StickyThemes> {
  // An empty one has nothing to go by: it stays where it is.
  const stickies = all.filter((s) => s.text.trim());
  if (stickies.length < 2) return { themes: [], error: 'Write something on at least two stickies first.' };
  if (stickies.length > STICKIES_MOST) return { themes: [], error: `Up to ${STICKIES_MOST} stickies can be grouped at once. Select fewer and try again.` };
  const { reply, error, left } = await jobs.job({
    kind: 'stickies',
    sources: [{ path: board, words: stickyLines(stickies), needed: true }],
    system: SYSTEM,
    user: `Sort these ${stickies.length} sticky notes.`,
    shape: (r) => readThemes(r, stickies),
    maxTokens: 3000,
  });
  return { themes: reply ?? [], ...(reply ? {} : { error: error ?? 'The model’s answer couldn’t be read. Try again.' }), ...(left ? { left } : {}) };
}
