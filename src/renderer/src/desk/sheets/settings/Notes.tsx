// Settings, Notes and files: where they are kept, where new ones and their files go, how links are written, what a note
// can be, and what is read for search.

import { useCallback, useEffect, useState } from 'react';
import { FILE_INDEX_LIMITS } from '../../../../../shared/file-index';
import { OCR_LIMITS, ocrProgressWords } from '../../../../../shared/ocr';
import { formatDate } from '../../../../../shared/dates';
import type { TidyStatus } from '../../../../../main/weekly-tidy';
import { tidyKindCountWords } from '../../../../../shared/weekly-tidy';
import { URI_WRITES } from '../../../../../shared/uri';
import { plural } from '../../../../../shared/words';
import { VarWords } from '../../../components/TemplateVar';
import * as A from '../../../state/actions';
import { openBizSetup } from '../../../state/bizSetups';
import { progressWords, useFileIndexStatus } from '../../../state/fileSearch';
import { openModal } from '../../../state/modals';
import { ocrProgressLine, useOcrStatus } from '../../../state/ocr';
import { loadSettings, showError, toast, useApp, usePrefs } from '../../../state/store';
import { openTemplates } from '../../../state/templates';
import { Btn, Part, PickOne, Switch } from '../../kit/parts';
import { Box, Choice, Folders, More, OnOff, set, Setting, useRead } from './parts';
import { Types } from './Types';
import { usePlace, vaultChanged } from './vault';
import { LeftBehind, Vaults } from './Vaults';

const mb = (n: number) => `${Math.round(n / (1024 * 1024))} MB`;

function Kept() {
  const { status, failed, refresh } = usePlace();
  const vault = useApp((s) => s.vault);
  const place = status?.place;
  const where = place ? `${place.words.replace(' — ', ': ')}${/[.!?]$/.test(place.words) ? '' : '.'}` : failed ? 'Where it is couldn’t be checked just now.' : 'Looking…';
  const adopt = async () => {
    const info = await window.nv.place.adoptOpen();
    await loadSettings();
    refresh(true);
    toast(`“${info.name}” is your vault now.`);
  };
  return (
    <>
      <Setting name="Where your notes are kept" say={<><span className="set-path">{status?.folder ?? vault?.path}</span>{where}</>}>
        <Btn onClick={() => void window.nv.files.reveal('')}>Show</Btn>
        <Btn disabled={!status} onClick={() => openModal({ kind: 'move-vault', from: 'settings' })}>Move…</Btn>
      </Setting>
      {status?.adoptable && (
        <Setting name="These notes aren’t in a vault yet" say="Ironleaf would keep its settings and templates here. Your notes stay as they are.">
          <Btn onClick={() => void adopt().catch(showError)}>Make this folder my vault</Btn>
        </Setting>
      )}
      {vault?.library === false && (
        <Setting name="Back to your notes" say="This is another folder you opened for a look, not your vault.">
          <Btn kind="main" onClick={() => void window.nv.vault.library().catch(showError)}>Back to your notes</Btn>
        </Setting>
      )}
    </>
  );
}

function Tidy() {
  const [status, setStatus] = useState<TidyStatus | null>(null);
  useEffect(() => {
    void window.nv.tidy.status().then(setStatus, () => undefined);
    return window.nv.on.tidyChanged(setStatus);
  }, []);
  return (
    <Setting name="Tidy up" say={status?.waiting ? `${plural(status.waiting, 'small fix', 'small fixes')} ${status.waiting === 1 ? 'waits' : 'wait'} for a look: ${tidyKindCountWords(status.byKind)}.` : 'Broken links, empty notes and doubles, once a week. Everything is tidy.'}>
      <Btn onClick={() => A.openTidy()}>Open</Btn>
    </Setting>
  );
}

const elsewhere = async () => {
  const opened = await window.nv.place.openFolder();
  if (!opened) return;
  await loadSettings();
  vaultChanged();
  toast(opened.library ? `Your vault is open from ${opened.path}.` : `“${opened.name}” is open for a look. Nothing was added to it.`);
};

function InsideFiles() {
  const prefs = usePrefs();
  const status = useFileIndexStatus();
  const on = status?.projects.filter((p) => p.on) ?? [];
  const say = progressWords(status) || (status?.files ? `${plural(status.withText, 'file')} read, across ${plural(on.length, 'project')}.` : on.length ? 'Nothing read yet.' : 'Give a project its folder on this PC and its files are searched.');
  return (
    <>
      <Setting name="Search inside project files" say={`Words inside the Word, Excel, PowerPoint, PDF, text and CSV files in your projects’ folders. ${prefs.fileSearch ? say : ''}`}>
        {prefs.fileSearch && on.length > 0 && <Btn kind="quiet" disabled={status!.busy} onClick={() => void window.nv.fileIndex.rebuild().catch(showError)}>Read again</Btn>}
        <Switch name="Search inside project files" on={prefs.fileSearch} onChange={(fileSearch) => set({ fileSearch })} />
      </Setting>
      {prefs.fileSearch &&
        status?.projects.map((p) => {
          // The switch follows the setting at once; the index catches up a moment later.
          const searched = !prefs.fileSearchOff.some((o) => o.toLowerCase() === p.path.toLowerCase());
          return (
            <Setting key={p.path} name={p.name} say={!p.exists ? 'Its folder isn’t on this PC now.' : !searched ? 'Not searched inside.' : p.files ? `${p.withText} of ${plural(p.files, 'file')} read.` : 'Waiting to be read.'}>
              <Switch name={`Search inside ${p.name}’s files`} on={searched} onChange={(yes) => set({ fileSearchOff: yes ? prefs.fileSearchOff.filter((o) => o.toLowerCase() !== p.path.toLowerCase()) : [...prefs.fileSearchOff, p.path] })} />
            </Setting>
          );
        })}
      <Setting
        name="What is read"
        say={`Office files and PDFs up to ${mb(FILE_INDEX_LIMITS.docBytes)}, a PDF’s first ${FILE_INDEX_LIMITS.pages} pages, and text up to ${mb(FILE_INDEX_LIMITS.textBytes)}, the newest ${FILE_INDEX_LIMITS.files.toLocaleString('en-AU')} files a project. It stays in Ironleaf’s own data on this PC, and nothing in a folder is changed.`}
      />
    </>
  );
}

const WHY: Record<string, string> = {
  starting: 'Checking what this PC has for reading.',
  'not-windows': 'This PC can’t read pictures, so they are found by their names.',
  'no-ocr': 'This copy of Windows has no text reader, so pictures are found by their names.',
  'no-languages': 'Windows has no reading language yet. Add one in Windows Settings, under Time and language, then read again.',
};

function Pictures() {
  const prefs = usePrefs();
  const status = useOcrStatus();
  const said = !status?.available ? (WHY[status?.reason ?? 'starting'] ?? 'Pictures are found by their names for now.') : ocrProgressLine(status) || (status.files ? `${ocrProgressWords(status.withWords, status.files)}.`.replace('..', '.') : 'No pictures or PDFs among the notes yet.');
  return (
    <>
      <Setting name="Read words in pictures and PDFs" say={`Search finds the words in photos, scans and PDFs, read on this PC and never sent anywhere. ${prefs.ocrRead ? said : ''}`}>
        {prefs.ocrRead && (status?.available || status?.reason === 'no-languages') && <Btn kind="quiet" disabled={status.busy} onClick={() => void window.nv.ocr.rebuild().catch(showError)}>Read again</Btn>}
        <Switch name="Read words in pictures and PDFs" on={prefs.ocrRead} onChange={(ocrRead) => set({ ocrRead })} />
      </Setting>
      {prefs.ocrRead && status?.available && (
        <Setting name="Language" say={`The language they are read in. Pictures up to ${mb(OCR_LIMITS.imageBytes)}, and a PDF’s first ${OCR_LIMITS.pages} pages. Private notes are never read.`}>
          <Choice name="Language" value={prefs.ocrLang} disabled={!status.languages} of={[['', 'Automatic'], ...(status.languages ?? []).map((l) => [l.tag, l.name] as const)]} onChange={(ocrLang) => set({ ocrLang })} />
        </Setting>
      )}
    </>
  );
}

/** Double-click a Markdown file on the PC and it opens in Ironleaf (9.0). Not there in a copy that can't be the one. */
function Opens({ opens, changed }: { opens: 'ironleaf' | 'other' | 'nobody'; changed: () => void }) {
  const [chosen, setChosen] = useState(false);
  // The choice is made in Windows' own page, so it is read again when the person comes back.
  useEffect(() => {
    window.addEventListener('focus', changed);
    return () => window.removeEventListener('focus', changed);
  }, [changed]);
  const say = opens === 'ironleaf' ? 'Double-click a .md file and it opens here.' : chosen ? 'In the Windows page that opened, choose Ironleaf beside .md.' : opens === 'other' ? 'Another app opens them now.' : 'No app opens them yet.';
  return (
    <Setting name="Open Markdown files with Ironleaf" say={say}>
      {opens !== 'ironleaf' && (
        <Btn onClick={() => void window.nv.external.openMarkdown().then((r) => { setChosen(r.asked); changed(); }, showError)}>Use Ironleaf</Btn>
      )}
    </Setting>
  );
}

function Outside() {
  const [turn, setTurn] = useState(0);
  const [state, setState] = useRead(() => window.nv.external.state(), turn);
  const again = useCallback(() => setTurn((n) => n + 1), []);
  if (!state) return null;
  const allowed = new Set<string>(state.allow);
  return (
    <>
      <Setting
        name="Links that change notes"
        say="An ironleaf:// link in another app can open a note or search. One that would change a note asks first, unless you allow that kind."
        below={URI_WRITES.map((w) => (
          <label key={w.kind} className="set-allow">
            <Switch name={`${w.label} without asking`} on={allowed.has(w.kind)} onChange={(on) => void window.nv.external.allow(URI_WRITES.map((x) => x.kind).filter((k) => (k === w.kind ? on : allowed.has(k)))).then(setState, showError)} />
            <span>{w.label} without asking</span>
            <code>{w.words}</code>
          </label>
        ))}
      />
      <Setting name="The ironleaf command" say={state.cli ? <>Type <code>ironleaf help</code> in a terminal to see what it does.{state.pathAdded && ' Open a new terminal first.'} It is at <code>{state.cli}</code>.</> : state.windows ? 'Set up when Ironleaf is installed, not in a trial copy.' : 'Set up on Windows only.'} />
      {state.opens && <Opens opens={state.opens} changed={again} />}
      <Setting name="Markdown files from outside your notes" say={`${state.registered ? 'Open with, then Ironleaf, in File Explorer. Or drag' : 'Drag'} a .md file onto the window. It is saved where it is.`}>
        <Btn onClick={() => void A.pickLooseFiles()}>Open one…</Btn>
      </Setting>
    </>
  );
}

export function Notes() {
  const prefs = usePrefs();
  const folders = useApp((s) => s.folders);
  const quiet = prefs.quietFolders ?? [];
  return (
    <>
      <Part name="Where they are">
        <Kept />
        <LeftBehind />
      </Part>
      <Part name="New notes and their files">
        <Setting name="New notes go" say="Until you file them.">
          <Choice name="New notes go" value={prefs.newNotePlace} of={[['root', 'At the top of your notes'], ['current', 'Beside the open note'], ['folder', 'In a folder I choose']]} onChange={(newNotePlace) => set({ newNotePlace })} />
        </Setting>
        {prefs.newNotePlace === 'folder' && (
          <Setting name="Folder for new notes">
            <Choice name="Folder for new notes" value={prefs.newNoteFolder} of={[['', 'The top of your notes'], ...folders.map((f) => [f, f] as const)]} onChange={(newNoteFolder) => set({ newNoteFolder })} />
          </Setting>
        )}
        <Setting name="Files you add to a note go">
          <PickOne name="Files you add to a note go" value={prefs.filesWithRecord === false ? 'folder' : 'record'} of={[{ id: 'record', label: 'Beside the note' }, { id: 'folder', label: 'All in one folder' }]} onChange={(v) => set({ filesWithRecord: v === 'record' })} />
        </Setting>
        {prefs.filesWithRecord === false && (
          <Setting name="That folder" say="Start with ./ for a folder beside the note.">
            <Box name="That folder" value={prefs.attachmentsFolder} placeholder="Attachments" onSave={(attachmentsFolder) => set({ attachmentsFolder })} />
          </Setting>
        )}
        <OnOff of="confirmDelete" name="Ask before deleting" say="For folders, pictures and other files. A note goes at once, with Undo. Either way it waits 30 days in Recently deleted." />
        <Tidy />
      </Part>
      <Part name="Types and templates">
        <Types />
        <Setting name="Templates" say={`Starting points for notes, kept in ${prefs.templatesFolder || 'Templates'}.`}>
          <Btn onClick={() => openTemplates()}>Open</Btn>
        </Setting>
        <Setting name="Set up for a business" say="Ready-made folders, templates, boards and checklists for your kind of business.">
          <Btn onClick={() => openBizSetup()}>Choose one…</Btn>
        </Setting>
      </Part>
      <Part name="Links">
        <Setting name="When a note is renamed or moved" say="The links to it, in your other notes.">
          <Choice name="When a note is renamed or moved" value={prefs.linkUpdate} of={[['always', 'Change the links'], ['ask', 'Ask me first'], ['never', 'Leave the links']]} onChange={(linkUpdate) => set({ linkUpdate })} />
        </Setting>
      </Part>
      <Part name="Words in pictures and PDFs">
        <Pictures />
      </Part>
      {quiet.length > 0 && (
        <Part name="Out of view">
          <Setting name="Kept out of view" say="Left out of Notes, Today, the map and the chat. Search still finds them." below={<Folders list={quiet} back={(f) => set({ quietFolders: quiet.filter((x) => x !== f) })} />} />
        </Part>
      )}
      <More>
        <Setting name="Your vault is somewhere else?" say="Open its folder, and Ironleaf keeps your notes there from now on.">
          <Btn onClick={() => void elsewhere().catch(showError)}>Use another folder…</Btn>
        </Setting>
        <Setting name="Another folder of notes" say="Look at a folder of Markdown notes where it is. Nothing in it changes unless you edit a note.">
          <Btn onClick={() => void window.nv.vault.pick().catch(showError)}>Open a folder…</Btn>
        </Setting>
        <Vaults />
        <OnOff of="wikilinks" name="Write new links as [[Note name]]" say="Off writes ordinary Markdown links." />
        <Setting name="A new link names its note by" say="The short name finds it while names are different. A path always finds the one meant.">
          <Choice name="A new link names its note by" value={prefs.linkFormat} of={[['shortest', 'The shortest name'], ['relative', 'The path from the note'], ['absolute', 'The path from the top']]} onChange={(linkFormat) => set({ linkFormat })} />
        </Setting>
        <Setting name="Files already in one folder" say={`Moves the files in ${prefs.attachmentsFolder || 'Attachments'} beside the notes that link to them. You see where each goes first, and can undo it.`}>
          <Btn onClick={() => void import('../../../components/FilesMove').then((m) => m.openFilesMove())}>Review the move…</Btn>
        </Setting>
        <Setting name="Your assets are kept in" say="Logos, pictures and documents you use again. Changing it moves nothing.">
          <Box name="Your assets are kept in" value={prefs.assetsFolder} placeholder="Assets" onSave={(v) => set({ assetsFolder: v || 'Assets' })} />
        </Setting>
        <OnOff of="showAllFiles" name="Show pictures, PDFs and other files" say="In the folders at the side. Off shows only notes and canvases." />
        <Setting name="Folders left out of search, the graph and suggestions" say="They stay in the folder list and open as usual." below={<Folders list={prefs.excluded} back={(f) => set({ excluded: prefs.excluded.filter((x) => x !== f) })} add={(f) => set({ excluded: [...prefs.excluded, f] })} name="Leave out a folder…" />} />
        <Setting name="Templates folder" say="Every note in it is a template."><Box name="Templates folder" value={prefs.templatesFolder} placeholder="Templates" onSave={(templatesFolder) => set({ templatesFolder })} /></Setting>
        <Setting name="Date" say={<VarWords text={`In a template, {{date}} becomes “${formatDate(prefs.dateFormat)}”.`} />}><Box name="Date" value={prefs.dateFormat} placeholder="YYYY-MM-DD" onSave={(dateFormat) => set({ dateFormat })} /></Setting>
        <Setting name="Time" say={<VarWords text={`{{time}} becomes “${formatDate(prefs.timeFormat)}”.`} />}><Box name="Time" value={prefs.timeFormat} placeholder="HH:mm" onSave={(timeFormat) => set({ timeFormat })} /></Setting>
        <InsideFiles />
        <Outside />
      </More>
    </>
  );
}
