// Whether there is any AI here (Settings › AI, "Use AI"). Off, the main side answers nobody (src/main/no-ai.ts), and
// nothing on screen offers it: its commands (state/commands.ts, `ai`), its lines in menus (components/Menu.tsx, `ai`),
// its pages (desk/Page.tsx) and its buttons (WithAi, desk/kit/doors.tsx).

import { prefs, usePrefs } from './store';

export const aiHere = (): boolean => prefs().useAi;
export const useAi = (): boolean => usePrefs().useAi;

/** Said of what is locked. */
export const neverRead = (): string => `Search${aiHere() ? ', the assistant' : ''} and other programs never read what is here.`;
