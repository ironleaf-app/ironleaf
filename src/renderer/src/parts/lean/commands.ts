// Leaning back from a note, by name and by key.

import type { Command, CommandContext } from '../../state/commands';
import { prefs } from '../../state/store';
import { leaningOf, leanFor, leanStep, leanTo, places } from './state';

/** On a note that is read or written as a page. */
const onPage = ({ tab, back }: CommandContext) => !back && !['source', 'page'].includes(tab.mode ?? prefs().defaultMode);
const back = (ctx: CommandContext) => onPage(ctx) && !!leaningOf(ctx.tab.id);
const to = (level: number) => ({ tab, path }: CommandContext) => path && leanTo(tab.id, path, level);
const minutes = (many: number) => ({ tab, path }: CommandContext) => path && leanFor(tab.id, path, many);
const kept = (what: 'copyLeft' | 'putLeft') => async ({ tab }: CommandContext) => {
  const at = places.get(tab.id)?.();
  if (at) await (await import('./keep'))[what](at);
};

export const LEAN_COMMANDS: Command[] = [
  { id: 'lean-back', lined: true, name: 'Lean back', keywords: 'shorten summary summarise tl;dr tldr short version zoom out key lines fold skim gist', hotkey: 'Alt+-', icon: 'collapse', note: true, when: onPage, run: ({ tab, path }) => path && leanStep(tab.id, path, 1) },
  { id: 'lean-in', name: 'Lean in', keywords: 'zoom in open up more words lean back', hotkey: 'Alt+=', icon: 'expand', note: true, when: back, run: ({ tab, path }) => path && leanStep(tab.id, path, -1) },
  { id: 'lean-all', name: 'Back to every word', keywords: 'lean in whole note unfold', icon: 'expand', note: true, when: back, run: to(0) },
  { id: 'lean-key', lined: true, name: 'Show just the key lines', keywords: 'lean back summary highlights skim', icon: 'collapse', note: true, when: onPage, run: to(1) },
  { id: 'lean-short', lined: true, name: 'Show the short version', keywords: 'lean back summary tl;dr tldr shorten', icon: 'collapse', note: true, when: onPage, run: to(2) },
  { id: 'lean-jobs', lined: true, name: 'Show headings and jobs', keywords: 'lean back outline tasks still open to do skeleton', icon: 'outline', note: true, when: onPage, run: to(3) },
  { id: 'lean-line', lined: true, name: 'Show it in one line', keywords: 'lean back summary gist one sentence', icon: 'collapse', note: true, when: onPage, run: to(4) },
  { id: 'lean-1', lined: true, name: 'I have 1 minute', keywords: 'lean back read quickly fit time short version one', icon: 'clock', note: true, when: onPage, run: minutes(1) },
  { id: 'lean-2', lined: true, name: 'I have 2 minutes', keywords: 'lean back read quickly fit time short version two', icon: 'clock', note: true, when: onPage, run: minutes(2) },
  { id: 'lean-5', lined: true, name: 'I have 5 minutes', keywords: 'lean back read quickly fit time short version five', icon: 'clock', note: true, when: onPage, run: minutes(5) },
  { id: 'lean-copy', lined: true, name: 'Copy the short version', keywords: 'lean back copy what’s left summary tl;dr', icon: 'copy', note: true, outward: true, when: onPage, run: kept('copyLeft') },
  { id: 'lean-top', lined: true, name: 'Put the short version at the top', keywords: 'lean back in short summary tl;dr tldr callout', icon: 'pin', note: true, editor: true, when: onPage, run: kept('putLeft') },
];

/** The ones the toolbar's Insert offers, by id. */
export const LEAN_INSERTS: string[] = ['lean-top'];
