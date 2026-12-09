// Writing in place (3.1 wave A, #10): the selected words rewritten by the person's own model, offered as a suggested
// change in the note (keep or discard, as the assistant's other edits are), never written over unseen. The choices,
// the words sent to the model, and how its answer is cleaned and placed back are here; src/main/writing.ts runs it.

export const WRITE_ACTIONS = [
  { id: 'rewrite', label: 'Rewrite', ask: 'Rewrite this so it reads clearly and naturally. Keep the meaning, the facts and the voice.' },
  { id: 'shorter', label: 'Make shorter', ask: 'Make this shorter: about half the length, keeping every fact that matters.' },
  { id: 'longer', label: 'Expand', ask: 'Expand this a little: add the detail or explanation a reader would want, in the same voice. Add no new facts that are not implied.' },
  { id: 'spelling', label: 'Fix spelling and grammar', ask: 'Fix the spelling, grammar and punctuation only. Change nothing else.' },
  { id: 'translate', label: 'Translate', ask: 'Translate this into {language}. Keep the formatting.' },
  { id: 'continue', label: 'Continue writing', ask: 'Continue writing from where this ends: one or two more sentences or list items in the same voice and format. Give only the new words.' },
] as const;
export type WriteActionId = (typeof WRITE_ACTIONS)[number]['id'];

export const isWriteAction = (id: unknown): id is WriteActionId => typeof id === 'string' && WRITE_ACTIONS.some((a) => a.id === id);

export const WRITE_SYSTEM =
  'You edit a passage of a person’s Markdown note in place. Answer with the new passage only: no preamble, no quotes around it, no explanation. ' +
  'Keep Markdown as it is (links like [[Note]], tags, list markers, tick-boxes, bold). Write in the same language as the passage unless asked to translate. Australian English spelling when writing English.';

/** The words sent to the model for one action over one passage. */
export function writeAsk(action: WriteActionId, passage: string, language = 'English', title = ''): string {
  const a = WRITE_ACTIONS.find((x) => x.id === action)!;
  const ask = a.ask.replace('{language}', language.trim() || 'English');
  return `${ask}${title ? `\n\nThe note is called “${title}”.` : ''}\n\n<passage>\n${passage}\n</passage>`;
}

/** The model's answer made fit to put in the note: wrappers, fences and a leading "Here is…" line taken off. */
export function cleanAnswer(text: string): string {
  let t = text.replace(/\r\n/g, '\n').trim();
  t = t.replace(/^<passage>\s*/i, '').replace(/\s*<\/passage>$/i, '');
  t = t.replace(/^(here(?:'s| is)[^\n]*:)\s*\n+/i, '');
  const fence = /^```[a-z]*\n([\s\S]*?)\n```$/i.exec(t);
  if (fence) t = fence[1];
  if (/^“[^”]*”$/.test(t) || /^"[^"]*"$/.test(t)) t = t.slice(1, -1);
  return t.trim();
}

/**
 * The note with the answer placed: over the selection, or after it for Continue (on a new line when the selection
 * ended a line, else after a space). The selection's own leading and trailing white space is kept.
 */
export function placeAnswer(note: string, from: number, to: number, action: WriteActionId, answer: string): string {
  const passage = note.slice(from, to);
  if (action === 'continue') {
    const endsLine = note[to] === undefined || note[to] === '\n';
    const list = /^(\s*)([-*+]|\d+[.)])\s/.exec(note.slice(note.lastIndexOf('\n', to - 1) + 1, to));
    const joiner = list && endsLine ? '\n' : passage.endsWith('\n') || passage.endsWith(' ') ? '' : ' ';
    return note.slice(0, to) + joiner + answer + note.slice(to);
  }
  const lead = /^\s*/.exec(passage)![0];
  const trail = /\s*$/.exec(passage)![0];
  return note.slice(0, from) + lead + answer + trail + note.slice(to);
}
