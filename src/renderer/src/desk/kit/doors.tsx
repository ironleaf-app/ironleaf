// What can be made of a page: ask about it, or design something from it. The same two words in the same place on every
// note and project.

import { openAsk } from '../../state/fit';
import { formatHotkey } from '../../lib/hotkeys';
import { openDesign } from '../sheets/design/tab';

export const AskAi = ({ about, onPress = openAsk }: { about?: string; onPress?(): void }) => (
  <button type="button" className="d-word" title={`Ask AI about ${about ?? `this (${formatHotkey('Mod+J')})`}`} onClick={() => onPress()}>Ask AI</button>
);

export const Doors = ({ path }: { path: string }) => (
  <span className="d-doors">
    <AskAi />
    <button type="button" className="d-word" title="Make a report, slides or a poster of this" onClick={() => openDesign(path)}>Design</button>
  </span>
);
