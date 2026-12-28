// Asking the AI for a block: what it is told about how one is made, and its answer read as a block or as words. It is
// given the block being changed and what the person typed, nothing of their notes.

import { readBlockNote, writeBlockNote, type BlockNote } from '../../../../../shared/block-note';

const HOW = `You are writing one small block for a page of notes. Answer with only these, in this order, and no other words around them:
one plain sentence saying what it is for, then four fenced code blocks: \`\`\`block (its starting lines, each "Name: value"), \`\`\`html, \`\`\`css and \`\`\`js.

How a block works:
- It runs alone in a sealed frame. No network, no imports, no pictures from elsewhere, no forms, links, iframes, storage or timers it doesn't need.
- The html goes in the page as it is. The js runs once after it. The page's width is given; its height follows what is in it.
- What it keeps is its lines, nothing else: block.get('Name', 'otherwise') reads one as words, block.set('Name', value) writes one (null takes it away), block.rename('Name', 'New name'), block.lines() gives them all as [name, value]. block.onChange(fn) runs fn now and after every change, whoever made it: draw everything from it.
- block.canEdit is false when the note can only be read. block.locale, block.dark and block.calm say the language, the dark look and less movement.
- Keep the lines few and readable: somebody will read them in a plain text file. A day is written 2026-12-24.
- Put words in with textContent, never innerHTML.

How it looks: like a printed page, quiet. Use only these: colours var(--ink) var(--ink-2) var(--ink-3) var(--leaf) var(--on-leaf) var(--wash) var(--rule) var(--rule-2) var(--red); type var(--head) for names and large figures, var(--prose) for words, var(--fact) for small facts; sizes var(--f-0) to var(--f-7); spaces var(--s-0) to var(--s-7); corners var(--r). Buttons and boxes are styled already: class "main" for the one that matters, "quiet" for the rest, "plain" for a box that looks like words. No gradients, shadows, round pills or emoji. For a narrow page use @container block (width < 480px). Everything works from the keyboard. Words are plain Australian English, sentence case.`;

export const askWords = (want: string, from?: { name: string; note: BlockNote }): string =>
  from
    ? `${HOW}\n\nThis is the block "${from.name}" as it is now:\n\n${writeBlockNote(from.name, from.note)}\nChange it as they ask and answer with the whole block again. They say:\n${want}`
    : `${HOW}\n\nThey say:\n${want}`;

/** The block in an answer; null when there is none, and then what it said is shown instead. */
export function blockIn(answer: string): BlockNote | null {
  const note = readBlockNote(answer);
  return note && (note.html.trim() || note.js.trim()) ? note : null;
}
/** A name for it from what was asked: "a counter for my glasses of water" is "Counter for my glasses of water". */
export function nameFrom(want: string): string {
  const s = want.trim().replace(/^(?:please\s+)?(?:(?:can|could) you\s+)?(?:(?:make|build|create|give|i want|i need|i’d like|i'd like)\s+)?(?:me\s+)?(?:an?|the|some)?\s*/i, '').split(/[.,;:\n]/)[0].trim();
  const short = s.length > 34 ? s.slice(0, 34).replace(/\s+\S*$/, '') : s;
  return short.replace(/^\p{L}/u, (c) => c.toUpperCase()) || 'My block';
}
