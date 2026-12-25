// Settings, Writing: what the editor does as you type, and speaking instead of typing.

import { usePrefs } from '../../../state/store';
import { Part, PickOne, Switch } from '../../kit/parts';
import { Choice, More, OnOff, set, Setting } from './parts';

export function Writing() {
  const prefs = usePrefs();
  return (
    <>
      <Part name="As you type">
        <OnOff of="spellcheck" name="Check spelling" say="Marks words spelt wrong." />
        <OnOff of="pasteLinkTitles" name="Name pasted links" say="A web address pasted on its own takes its page’s title. Ctrl+Shift+V pastes it plain." />
        <OnOff of="focusWriting" name="Focus writing" say="The paragraph you are in stays bright and mid-sheet, and the rest eases back. Ctrl+Shift+Enter." />
        <OnOff of="foldHeadings" name="Fold headings" say="An arrow beside each heading folds what is under it." />
      </Part>
      <Part name="Speaking">
        <OnOff of="dictation" name="Dictation microphone" say="Speak into any note, task, chat or box. Alt+Shift+D starts and finishes." />
        {prefs.dictation && (
          <>
            <OnOff of="dictationClean" name="Clean up fillers as you dictate" say="Drops um, ah and repeated words, and follows spoken punctuation and lists." />
            <Setting name="Push-to-talk key" say="Hold it to dictate, let go to finish.">
              <Choice name="Push-to-talk key" value={prefs.dictationPushToTalk} of={[['', 'None'], ['AltRight', 'Right Alt'], ['ControlRight', 'Right Ctrl'], ['F8', 'F8'], ['Alt+Space', 'Alt + Space']]} onChange={(dictationPushToTalk) => set({ dictationPushToTalk })} />
            </Setting>
          </>
        )}
      </Part>
      <More>
        <Setting name="Notes open for" say="Writing shows the note as it will read while you write. Source shows every mark.">
          <PickOne name="Notes open for" value={prefs.defaultMode} of={[{ id: 'live', label: 'Writing' }, { id: 'reading', label: 'Reading' }, { id: 'source', label: 'Source' }]} onChange={(defaultMode) => set({ defaultMode })} />
        </Setting>
        <OnOff of="inlineTitle" name="The note’s name as its title" say="Shown above the note. Type there to rename it." />
        <Setting name="A note’s properties" say="Its details at the top: tags, status, dates.">
          <PickOne name="A note’s properties" value={prefs.propertiesShow} of={[{ id: 'shown', label: 'Above the note' }, { id: 'hidden', label: 'Hidden' }, { id: 'source', label: 'As text' }]} onChange={(propertiesShow) => set({ propertiesShow })} />
        </Setting>
        <Setting name="One Enter starts a new line in Reading too" say="Off, lines run together until a blank line, as Markdown has it.">
          <Switch name="One Enter starts a new line in Reading too" on={!prefs.strictBreaks} onChange={(on) => set({ strictBreaks: !on })} />
        </Setting>
        <OnOff of="autoPair" name="Close brackets and marks" say="Typing ( [ { or a quote adds its pair." />
        <OnOff of="lineNumbers" name="Line numbers" />
        <OnOff of="vimMode" name="Vim keys" say="Vim’s keys and modes in the editor. The mode shows in the corner, and :w saves." />
        <OnOff of="indentWithTabs" name="Indent with tabs" say="Off indents with spaces." />
        <Setting name="Indent width">
          <PickOne name="Indent width" value={String(prefs.tabSize)} of={[{ id: '2', label: '2' }, { id: '4', label: '4' }, { id: '8', label: '8' }]} onChange={(v) => set({ tabSize: Number(v) })} />
        </Setting>
      </More>
    </>
  );
}
