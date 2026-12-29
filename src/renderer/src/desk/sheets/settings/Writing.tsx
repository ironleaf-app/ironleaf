// Settings, Writing: what the editor does as you type, and speaking instead of typing.

import { PAPERS, PAPER_SIZES } from '../../../../../shared/paper';
import { paperHere } from '../../../state/paper';
import { usePrefs } from '../../../state/store';
import { openMenu } from '../../../components/Menu';
import { Btn, Part, PickOne, Switch } from '../../kit/parts';
import { toolChoices } from '../note/Toolbar';
import { Choice, More, OnOff, set, Setting } from './parts';
import { WayFrom, WayWords } from '../../../parts/voice/Way';
import { useAi } from '../../../state/ai';

export function Writing() {
  const prefs = usePrefs();
  const ai = useAi();
  return (
    <>
      <Part name="Tools for writing">
        <Setting name="The bar along the top of a note" say="Styles, fonts, colours, lists and the rest, always there. Right-click it to choose which tools stand on it.">
          {prefs.toolbar && <Btn kind="quiet" onClick={(e) => openMenu(e.currentTarget, toolChoices(prefs.toolbarOff))}>Choose tools</Btn>}
          <Switch name="The bar along the top of a note" on={prefs.toolbar} onChange={(toolbar) => set({ toolbar })} />
        </Setting>
        <OnOff of="wordBar" name="The small bar over chosen words" say="Off, Alt+F10 still brings it." />
        <OnOff of="rightTools" name="Tools in the right-click menu" />
        <OnOff of="slashMenu" name="The list that / opens" say="Type / in a note to put something in." />
        <OnOff of="offerTasks" name="Offer to make a task" say="“Ring the plumber tomorrow at 3pm” offers to be one, with its day." />
        <OnOff of="dayWords" name="Say which day was meant" say="“Tomorrow”, read next month, says the day it was when you wrote it. Rest on the dotted words." />
        <OnOff of="offerAnswers" name="Answers after an =" say="“18500 + 4200 =” shows what it comes to. Tab or Space takes it." />
        <OnOff of="wordCount" name="How many words" say="At the top of the note." />
        <OnOff of="showMarks" name="Show the Markdown marks" say="The ** and ## come back where the caret is. Off, they are never on the page. The file is the same either way." />
      </Part>
      <Part name="Pages">
        <Setting name="Paper" say="What a note is printed on unless its own page set-up says another.">
          <Choice name="Paper" value={prefs.paper} of={[['', `${PAPERS[paperHere()].name}, as used here`], ...PAPER_SIZES.map((id): [typeof id, string] => [id, `${PAPERS[id].name}, ${PAPERS[id].say}`])]} onChange={(paper) => set({ paper })} />
        </Setting>
      </Part>
      <Part name="As you type">
        <OnOff of="spellcheck" name="Check spelling" say="Marks words spelt wrong." />
        <OnOff of="pasteLinkTitles" name="Name pasted links" say="A web address pasted on its own takes its page’s title. Ctrl+Shift+V pastes it plain." />
        <OnOff of="focusWriting" name="Focus writing" say="The paragraph you are in stays bright and mid-sheet, and the rest eases back. Ctrl+Shift+Enter." />
        <OnOff of="quietWriting" name="Quieter as you write" say="What lies around your words eases back while you are writing, and is back when you stop or move the pointer." />
        <OnOff of="foldHeadings" name="Fold headings" say="An arrow beside each heading folds what is under it." />
      </Part>
      {ai && (
        <Part name="How you write">
          <Setting name="What it learns from" say="“Put it my way” then says any message or page Ironleaf drafted the way you would." below={<WayFrom />} />
          <Setting name="What it has learnt" say="These lines go with a draft when you press, and are never sent otherwise." below={<WayWords />} />
        </Part>
      )}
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
