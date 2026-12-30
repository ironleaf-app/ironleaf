// Settings, Look: light or dark, how big, and the letters. What it does is seen on the page as it changes.

import { INTERFACE_SIZES, nearestSize, sizeWords } from '../../../../../shared/interface-size';
import { LETTERS } from '../../../../../shared/looks';
import { usePrefs } from '../../../state/store';
import { formatHotkey } from '../../../lib/hotkeys';
import { setWorkspace } from '../../../state/layout';
import { open } from '../../../state/workspace';
import { Btn, Part, PickOne } from '../../kit/parts';
import { useLook } from '../look/worn';
import { Box, Choice, More, OnOff, set, Setting } from './parts';
import { Snippets } from './Snippets';
import { WithAi } from '../../kit/doors';

/** The font a look asks for first. */
const first = (family: string): string => family.split(',')[0].replace(/'/g, '');
const TEXT = [12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 26];

export function Look() {
  const prefs = usePrefs();
  const { base, changed, parts } = useLook();
  const letters = LETTERS.find((l) => l.id === parts.letters) ?? LETTERS[0];
  const near = TEXT.reduce((a, b) => (Math.abs(b - prefs.fontSize) < Math.abs(a - prefs.fontSize) ? b : a));
  return (
    <>
      <Part name="Light and size">
        <Setting name="Look" say={`${base.name}${changed ? ', with your changes' : ''}. Twelve to start from, each yours to change: its colours, letters, corners and space.`}>
          <Btn onClick={() => setWorkspace((w) => open(w, { type: 'look' }, 'tab'))}>Choose a look</Btn>
        </Setting>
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
        <OnOff of="pushOut" name="Every page pushed out" say="Pages fill the window: nothing beside them, and words run the whole way across. The arrows at the top of a page do the same." />
        <OnOff of="beside" name="What is beside a page" say="One column at the right, where there is room: what a note is linked to, or the row under the pointer in a list." />
        <OnOff of="hoverPreview" name="Preview links on hover" say="Rest the pointer on a link to see the note it leads to, or on a short form for what it stands for. Off, hold Ctrl as well." />
        <WithAi><OnOff of="chatSuggestions" name="Questions to ask the AI" say="A few that suit the day or the note, beside it and in an empty conversation." /></WithAi>
      </Part>
      <Part name="Fonts">
        <Setting name="Names and buttons" say="Any font on this PC, by its name. Left empty, the look’s own."><Box name="Font for names and buttons" value={prefs.uiFont} placeholder={first(letters.head)} onSave={(uiFont) => set({ uiFont })} /></Setting>
        <Setting name="Words in notes"><Box name="Font for words in notes" value={prefs.textFont} placeholder={first(letters.prose)} onSave={(textFont) => set({ textFont })} /></Setting>
        <Setting name="Code"><Box name="Font for code" value={prefs.codeFont} placeholder={first(letters.mono)} onSave={(codeFont) => set({ codeFont })} /></Setting>
      </Part>
      <More><Snippets /></More>
    </>
  );
}
