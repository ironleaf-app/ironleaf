// What can be made of a page: ask about it, take it apart, or design something from it. The same words in the same place
// on every note and project.

import type { ReactNode } from 'react';
import { useAi } from '../../state/ai';
import { openAsk } from '../../state/fit';
import { formatHotkey } from '../../lib/hotkeys';
import { openArrange } from '../sheets/arrange/tab';
import { openDesign } from '../sheets/design/tab';

/** What the AI does, gone while the AI is switched off. */
export const WithAi = ({ children }: { children: ReactNode }) => (useAi() ? children : null);

export const AskAi = ({ about, onPress = openAsk }: { about?: string; onPress?(): void }) => (
  <WithAi><button type="button" className="d-word" title={`Ask AI about ${about ?? `this (${formatHotkey('Mod+J')})`}`} onClick={() => onPress()}>Ask AI</button></WithAi>
);

export const Doors = ({ path }: { path: string }) => (
  <span className="d-doors">
    <AskAi />
    <button type="button" className="d-word" title="Move its parts, show them another way, or make it into something else" onClick={() => openArrange(path)}>Arrange</button>
    <button type="button" className="d-word" title="Make a report, slides or a poster of this" onClick={() => openDesign(path)}>Design</button>
  </span>
);
