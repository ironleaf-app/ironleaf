// What can be made of a page: ask about it, or design something from it. The same two words in the same place on every
// note and project.

import type { ReactNode } from 'react';
import { useAi } from '../../state/ai';
import { openAsk } from '../../state/fit';
import { formatHotkey } from '../../lib/hotkeys';
import { openDesign } from '../sheets/design/tab';

/** What the AI does, gone while the AI is switched off. */
export const WithAi = ({ children }: { children: ReactNode }) => (useAi() ? children : null);

export const AskAi = ({ about, onPress = openAsk }: { about?: string; onPress?(): void }) => (
  <WithAi><button type="button" className="d-word" title={`Ask AI about ${about ?? `this (${formatHotkey('Mod+J')})`}`} onClick={() => onPress()}>Ask AI</button></WithAi>
);

export const Doors = ({ path }: { path: string }) => (
  <WithAi><span className="d-doors">
    <AskAi />
    <button type="button" className="d-word" title="Make a report, slides or a poster of this" onClick={() => openDesign(path)}>Design</button>
  </span></WithAi>
);
