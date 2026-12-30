// What the assistant did on the way to an answer, kept short: the same thing done again counts on the line it already
// has, and a finished answer's steps read as one sentence. The main side and the window add steps the same way, so the
// live list and the finished one say the same.

import type { ChatStep } from './types';

/** How far back a step looks for the same thing. */
const LOOK_BACK = 12;

/** What a step is about: its own key when the tool gave one, else its kind and words. */
export function stepKey(s: ChatStep): string {
  return `${s.kind}|${s.about || s.words}`;
}

/** The list with one step added. A step about the same thing as a recent one adds to that one's count and moves it to
 *  the end; the assistant's own words are never merged, and nothing is merged across a change it made. */
export function addStep(list: ChatStep[], step: ChatStep): ChatStep[] {
  if (step.kind === 'say') return step.words ? [...list, step] : list;
  const key = stepKey(step);
  for (let i = list.length - 1, seen = 0; i >= 0 && seen < LOOK_BACK; i--) {
    const s = list[i];
    if (s.kind === 'say') continue;
    seen++;
    if (stepKey(s) === key) return [...list.slice(0, i), ...list.slice(i + 1), { ...step, times: (s.times ?? 1) + (step.times ?? 1) }];
    if (s.kind === 'write' || s.kind === 'move') break;
  }
  return [...list, step];
}

const often = (n: number) => (n === 2 ? 'twice' : `${n} times`);

/** The words a step shows, with how many times when more than once. */
export const stepWords = (s: ChatStep): string => (s.times && s.times > 1 ? `${s.words}, ${often(s.times)}` : s.words);

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const DID: [ChatStep['kind'], (n: number) => string][] = [
  ['search', (n) => (n === 1 ? 'searched your notes' : `searched ${often(n)}`)],
  ['read', (n) => `read ${many(n, 'note')}`],
  ['list', (n) => `looked through ${many(n, 'list')}`],
  ['pc', (n) => `looked in ${many(n, 'folder')} on this PC`],
  ['write', (n) => `made ${many(n, 'change')}`],
  ['move', (n) => `moved ${many(n, 'note')}`],
  ['error', (n) => `${many(n, 'thing')} didn’t work`],
];
const joined = (parts: string[]) => (parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`);
const sentence = (s: string) => s.charAt(0).toLocaleUpperCase('en-AU') + s.slice(1);

/** A finished answer's steps in one line: their own words when there are one or two, what they came to when there are
 *  more ("Searched twice, read 3 notes and made 1 change"). What it searched for is its own business: that is only said
 *  as a search. Thinking aloud isn't counted. */
export function foldSteps(steps: ChatStep[]): string {
  const did = steps.filter((s) => s.kind !== 'say');
  if (did.length <= 2 && !did.some((s) => s.kind === 'search')) return did.map((s, i) => (i ? `then ${stepWords(s).charAt(0).toLocaleLowerCase('en-AU')}${stepWords(s).slice(1)}` : stepWords(s))).join(', ');
  const count = (kind: ChatStep['kind']) => did.reduce((n, s) => (s.kind === kind ? n + (s.times ?? 1) : n), 0);
  return sentence(joined(DID.flatMap(([kind, say]) => (count(kind) ? [say(count(kind))] : []))));
}

/** A move in titles: the note by its name, and the folder it went to. Staying in its folder is a new name. */
export function moveWords(from: string, to: string): string {
  const title = (p: string) => p.split('/').pop()!.replace(/\.md$/i, '');
  const dir = (p: string) => p.split('/').slice(0, -1);
  if (dir(from).join('/') === dir(to).join('/')) return `Renamed ${title(from)} to ${title(to)}`;
  const folder = dir(to);
  if (!folder.length) return `Moved ${title(from)} to the top of your notes`;
  // A project is known by its name, not by the folder all projects are in.
  if (folder.length > 1 && folder[0] === 'Projects') folder.shift();
  return `Moved ${title(from)} to ${folder.slice(-2).join(' / ')}`;
}
