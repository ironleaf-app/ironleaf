// Settings, Look: light or dark, how big, and the letters. What it does is seen on the page as it changes.

import { INTERFACE_SIZES, nearestSize, sizeWords } from '../../../../../shared/interface-size';
import { usePrefs } from '../../../state/store';
import { formatHotkey } from '../../../lib/hotkeys';
import { Part, PickOne } from '../../kit/parts';
import { Box, Choice, More, OnOff, set, Setting } from './parts';
import { Snippets } from './Snippets';

const TEXT = [12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 26];

export function Look() {
  const prefs = usePrefs();
  const near = TEXT.reduce((a, b) => (Math.abs(b - prefs.fontSize) < Math.abs(a - prefs.fontSize) ? b : a));
  return (
    <>
      <Part name="Light and size">
        <Setting name="Theme" say="Match this PC follows its own light and dark.">
          <PickOne name="Theme" value={prefs.theme} of={[{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }, { id: 'system', label: 'Match this PC' }]} onChange={(theme) => set({ theme })} />
        </Setting>
        <Setting name="Interface size" say={`Everything in the window. ${formatHotkey('Mod')} with plus and minus does it from anywhere.`}>
          <Choice name="Interface size" value={String(nearestSize(prefs.zoom))} of={INTERFACE_SIZES.map((z) => [String(z), sizeWords(z)] as const)} onChange={(z) => set({ zoom: Number(z) })} />
        </Setting>
        <OnOff of="autoSize" name="Grow with the window" say="On a very wide screen, words and spacing get up to a third bigger." />
      </Part>
      <Part name="Reading">
        <Setting name="Text size in notes" below={<p className="set-sample" aria-hidden="true">This is how the words in your notes read at this size, in the letters you chose.</p>}>
          <Choice name="Text size in notes" value={String(near)} of={TEXT.map((n) => [String(n), `${n} px`] as const)} onChange={(n) => set({ fontSize: Number(n) })} />
        </Setting>
        <OnOff of="readableWidth" name="Comfortable line length" say="Lines stay easy to read, however wide the sheet." />
        <OnOff of="hoverPreview" name="Preview links on hover" say="Rest the pointer on a link to see the note it leads to. Off, hold Ctrl as well." />
        <OnOff of="chatSuggestions" name="Suggested questions in the chat" say="Shown while a chat is empty." />
      </Part>
      <Part name="Fonts">
        <Setting name="Names and buttons" say="Any font on this PC, by its name. Left empty, Ironleaf’s own."><Box name="Font for names and buttons" value={prefs.uiFont} placeholder="Besley" onSave={(uiFont) => set({ uiFont })} /></Setting>
        <Setting name="Words in notes"><Box name="Font for words in notes" value={prefs.textFont} placeholder="Source Serif" onSave={(textFont) => set({ textFont })} /></Setting>
        <Setting name="Code"><Box name="Font for code" value={prefs.codeFont} placeholder="iA Mono" onSave={(codeFont) => set({ codeFont })} /></Setting>
      </Part>
      <More><Snippets /></More>
    </>
  );
}
