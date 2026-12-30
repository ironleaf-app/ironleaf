// Every command Ironleaf has, with its default keys: the command list (Ctrl+K), the keys (changeable in Settings ›
// Keys), and the menus all run the same commands.

import { popOut } from '../lib/popout';
import { draftInChat, newChat } from './chat';
import { markNow, startVoice, voiceLive } from './voiceNote'; // wave C
import { isDocPath } from '../lib/docPath';
import { resolveNote } from '../lib/resolve';
import { getAreas } from './areas';
import { pdfChoices } from '../../../shared/pdf-highlights';
import { isProjectProps } from '../../../shared/project-file';
import { isPrivatePath } from '../../../shared/private';
import { fitTypedName } from '../../../shared/paths';
import { stepSize } from '../../../shared/interface-size';
import { writeLink } from '../lib/links';
import type { DictateEvent } from '../lib/dictation';
import { closeSearchPanel, searchPanelOpen } from '@codemirror/search';
import { copyLineDown, copyLineUp, deleteLine, moveLineDown, moveLineUp, selectLine, undo } from '@codemirror/commands';
import { foldAll, unfoldAll } from '@codemirror/language';
import type { EditorView } from '@codemirror/view';
import { focusLine } from '../desk/lineFocus';
import { prompt } from '../components/Dialogs';
import type { IconName } from '../components/Icon';
import { pick, pickFile } from '../components/Pickers';
import { goToNoteFoot } from '../components/NoteFoot';
import { goToHeadings } from '../desk/sheets/note/Edge';
import { TEXT_COLOURS } from '../../../shared/text-style';
import { LEADS, alignLines, clearLooks, colourAgain, colourText, highlightAgain, pickUpLook, setLineKind, setLines, stepWords, toggleUnderline } from '../editor/looks';
import { focusToolbar } from '../editor/nowEditing';
import { insertContents, insertFold, insertPageBreak, pickPictures } from '../editor/pageParts';
import { addCursor, cycleTask, insertBlock, insertCallout, insertCodeBlock, insertDate, insertFootnote, insertLink, insertMathBlock, insertMermaid, insertRule, setHeading, tableAt, tableCommand, type TableAction, toggleBullet, toggleMark, toggleNumbered, toggleQuote } from '../editor/commands';
import { deskIn, newTable, putTable } from '../editor/tableDesk';
import { openFind } from '../editor/findBar';
import { wordsIn } from '../editor/freeDesk';
import { typingIn } from '../editor/onPage';
import { wholeOf } from '../editor/within';
import { focusFormatBar } from '../editor/formatBar';
import { propWords } from '../../../shared/views';
import { joinNames } from '../../../shared/words';
import { noteFromTemplate, placeFor, splitFront, templateOnto } from '../../../shared/templates';
import { takeCursor } from '../../../shared/template-fields';
import { moduleInfo } from '../../../shared/life-modules';
import { askTemplateAnswers } from './templateFields';
import { openAboutPage } from '../components/about/aboutState';
import { openAccountPage, signInFromAnywhere } from '../components/account/accountState';
import { CAPTURE_COMMANDS } from './captureFlows';
import { fuzzyFilter } from '../lib/fuzzy';
import { readRecent, survivorId, withRecentUsed } from '../lib/commandAliases';
import { currentProject, newNoteFromTemplate, newProject, noteTemplates, openTemplates, saveAsTemplate } from './templates';
import { chooseType, newNoteOfType, newNoteWriteFirst, openTypePage } from './noteTypes';
import { recorderView, startRecording } from './recorder';
import { isBusy } from '../../../shared/recorder';
import { isMeetingNote } from '../../../shared/meetings';
import { meetingName } from '../../../shared/hub';
import * as A from './actions';
import { addBookmark, isBookmarked, toggleBookmark } from './bookmarks';
import { docs } from './docs';
import { openTaskDialog } from './taskDialogs';
import { backEditors, editorFor, getWorkspace, goBack, goForward, setWorkspace } from './layout';
import { openModal, requestSearch } from './modals';
import { openBizSetup } from './bizSetups';
import { getState, loadNotes, prefs, savePrefs, showError, toast } from './store';
import * as W from './workspace';
import { openDesign } from '../desk/sheets/design/tab';
import { openArrange } from '../desk/sheets/arrange/tab';
import { openTalk, showSide, toggleChat, toggleSide } from './fit';
import { flashSaved } from './saveNotice';
import { discardSuggestion, keepSuggestion, moveSuggestion, suggestionsOf } from './suggestions';
import { openTour } from './moduleFills';
import { moduleOfTab } from './module-tabs';
import { aiHere } from './ai';
import { bookBeside, isFree, notebookAt, showBookBeside } from './notebooks';
import { pushOut } from '../desk/push';
/* wave A */ import { WAVE_A_COMMANDS } from './waveACommands';
import { PART_COMMANDS } from '../parts/commands';
/* wave A */ import { outlineMove } from '../editor/outliner';

export interface CommandContext {
  tab: W.TabState;
  path?: string;
  view?: EditorView | null;
  /** The page is turned over: `view` is its back. */
  back?: boolean;
}

export interface Command {
  id: string;
  name: string;
  /** Extra search words matched in Ctrl+K without cluttering the command's label. */
  keywords?: string;
  /** An alias of another command (8 Nov 2026, the quiet More): it still runs by its id and its keys still fire,
   *  but the browsing lists (search, Settings › Keys, Settings search, Ctrl+K with nothing typed) show the
   *  named command once instead. Ctrl+K with words typed matches it by its own name (t21: search finding the
   *  door). The value names the survivor. */
  aliasOf?: string;
  hotkey?: string;
  /** Second default combos that also run it (the person's own choice replaces the first, never these;
   *  5 Nov 2026, one search door: the panel answers to Ctrl+K, Ctrl+O and Ctrl+P, so one string no longer holds them). */
  also?: string | string[];
  icon?: IconName;
  /** Needs a note open for editing (Live Preview or Source). */
  editor?: boolean;
  /** Needs a note in the active tab. */
  note?: boolean;
  /** Only for a page of lines: not one laid out freely, which has no sheets, rules or order to its lines. */
  lined?: boolean;
  /** Needs a file (note, canvas, picture…) in the active tab. */
  file?: boolean;
  /** Copies or sends the note out of where it is kept (a copy, an export, a link, the AI, the former host app): never for
   *  a private note (src/main/private-notes.ts). */
  outward?: boolean;
  /** The AI does it, or it is about the AI: gone from every list while the AI is switched off (state/ai.ts). */
  ai?: boolean;
  /** Only when this is true. */
  when?(ctx: CommandContext): boolean;
  run(ctx: CommandContext): unknown;
}

export function commandContext(): CommandContext {
  const ws = getWorkspace();
  const tab = W.activeTab(ws);
  const editor = editorFor(tab.id);
  const mode = tab.mode ?? prefs().defaultMode;
  const back = backEditors.get(tab.id);
  if (back) return { tab, path: tab.path, view: back, back: true };
  const whole = editor?.view();
  return { tab, path: tab.path, view: tab.type === 'note' && mode !== 'reading' && whole ? wordsIn(whole) : null };
}

const vaultFileTabs = new Set<W.ViewType>(['note', 'canvas', 'drawing', 'view', 'media']);

export function available(cmd: Command, ctx: CommandContext = commandContext()): boolean {
  if (cmd.ai && !aiHere()) return false;
  // No AI writes on the back of a page, or reads it.
  if (ctx.back && cmd.ai && cmd.editor) return false;
  if (cmd.editor && !ctx.view) return false;
  if (cmd.note && ctx.tab.type !== 'note') return false;
  if (cmd.lined && isFree(ctx.path)) return false;
  if (cmd.file && (!ctx.path || !vaultFileTabs.has(ctx.tab.type))) return false;
  if (cmd.outward && isPrivatePath(ctx.path)) return false;
  if (cmd.when && !cmd.when(ctx)) return false;
  return true;
}

/** The keys a command uses now (the person's choice, else its default). */
export function hotkeyOf(cmd: Command): string | undefined {
  const own = prefs().hotkeys[cmd.id];
  if (own !== undefined) return own || undefined;
  return cmd.hotkey;
}

/** Every extra default combo that also runs it (one string or a list, read the same way). */
export function alsoKeys(cmd: Command): string[] {
  if (!cmd.also) return [];
  return Array.isArray(cmd.also) ? cmd.also : [cmd.also];
}

/** The commands the browsing lists show (8 Nov 2026, the quiet More): every command except the aliases, which
 *  still run by id and by their keys. Search and Settings › Keys read this, never COMMANDS; Ctrl+K reads it
 *  with nothing typed, and every command once words are typed. */
export function listedCommands(): Command[] {
  return COMMANDS.filter((c) => !c.aliasOf && (!c.ai || aiHere()));
}

const inTable = (c: CommandContext) => !!c.view && (!!deskIn(c.view) || !!tableAt(c.view));
/** On the table the caret is in: the drawn one, or its lines when they show (Source, Vim's keys). */
const onTable = (what: string) => (c: CommandContext) => void (c.view && (deskIn(c.view)?.act(what) || (/^(?:sort|total|tick|to-notes|delete$)/.test(what) ? false : tableCommand(c.view, what as TableAction))));
const ed = (fn: (view: EditorView) => unknown) => (ctx: CommandContext) => {
  if (!ctx.view) return;
  fn(ctx.view);
  // A command that puts the focus somewhere of its own (Find opens its box) keeps it there (t136, 9 Nov 2026:
  // focusing back here left the Find box open but typing in the note). Everything else takes the keys back.
  const at = document.activeElement;
  if (at && at !== ctx.view.contentDOM && !ctx.view.contentDOM.contains(at) && (ctx.view.dom.contains(at) || wholeOf(ctx.view).dom.contains(at.closest('.cm-panels')))) return;
  ctx.view.focus();
};


function setMode(tabId: string, mode: W.TabState['mode']): void {
  setWorkspace((ws) => W.updateTab(ws, tabId, { mode }));
}

/** The project a note belongs to (its path): the project file itself, or the project whose folder the note is
 *  in. Paths end to end (9.2 uplift F64): the name is read off the resolved file, never matched through. */
function projectOfNote(path: string): string | undefined {
  const notes = getState().notes.filter((n) => isProjectProps(n.props));
  const own = notes.find((n) => n.path === path);
  if (own) return own.path;
  return notes.filter((n) => A.folderOf(n.path) && path.startsWith(`${A.folderOf(n.path)}/`)).sort((a, b) => b.path.length - a.path.length)[0]?.path;
}

/** Inserts a note template (the Templates page lists them) at the cursor, its {{title}}, {{date}} and {{project}} filled:
 * into an empty note with its details, onto one with words already the details it doesn't have (nothing it says is
 * changed) and the template's words. Report layouts and project shapes
 * aren't offered (they aren't a note's words); the person's own come first, the ones changed lately first. */
export async function insertTemplate(view: EditorView, path: string): Promise<void> {
  const templates = await noteTemplates().catch(() => []);
  if (!templates.length) {
    const folder = prefs().templatesFolder;
    toast(folder ? `No note templates yet: notes in the “${folder}” folder are your templates.` : 'No templates yet.', { label: 'Templates', run: () => openTemplates() });
    return;
  }
  const chosen = await pick({
    placeholder: 'Which template?',
    items: (q) => fuzzyFilter(templates, q, (t) => `${t.name} ${t.description}`).map((t) => ({ id: t.path, label: t.name, detail: t.description || A.folderOf(t.path), icon: 'template' as const })),
  });
  if (!chosen) return;
  const text = docs.text(chosen) ?? (await window.nv.notes.read(chosen));
  const { dateFormat, timeFormat } = prefs();
  // Its prompts asked for and its AI fields written (state/templateFields.ts; 21 Oct 2026, gap G27), then the cursor
  // put where its {{cursor}} was.
  const project = projectOfNote(path);
  const answers = await askTemplateAnswers(text, { template: chosen, name: templates.find((t) => t.path === chosen)?.name ?? A.titleOf(chosen), title: A.titleOf(path), project, target: path });
  if (!answers) return view.focus();
  const vars = { title: A.titleOf(path), dateFormat, timeFormat, project: project ? getState().byPath.get(project)?.title : undefined, answers: { ...answers, cursor: true } };
  const empty = !view.state.doc.toString().trim();
  if (empty) {
    const made = takeCursor(noteFromTemplate(text, vars));
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: made.text } });
    if (made.cursor) view.dispatch({ selection: { anchor: made.cursor.offset }, scrollIntoView: true });
    return view.focus();
  }
  const note = view.state.doc.toString();
  const { front, added, body } = templateOnto(note, text, vars);
  const words = takeCursor(body);
  const at = placeFor(note, view.state.selection.main.to, words.text);
  const changes = view.state.changes([...(front ? [front] : []), ...(words.text ? [{ from: at.from, insert: at.before + words.text + at.after }] : [])]);
  const start = changes.mapPos(at.from, -1) + at.before.length;
  view.dispatch({ changes, selection: { anchor: start + (words.cursor?.offset ?? 0) }, scrollIntoView: true, userEvent: 'input.template' });
  view.focus();
  const name = templates.find((t) => t.path === chosen)?.name ?? A.titleOf(chosen);
  toast(`“${name}” is on this note.${added.length ? ` New details: ${joinNames(added.map(propWords))}.` : ''}`, { label: 'Undo', run: () => void undo(view) }, 9000);
}

/** Merges the open note into another: its text added at the end, links to it pointed there, then it goes to the bin. */
async function mergeInto(path: string): Promise<void> {
  const others = getState().notes.filter((n) => n.path !== path).map((n) => n.path);
  const target = await pickFile('Merge this note into which note?', others, A.titleOf);
  if (!target) return;
  try {
    await docs.settle();
    const [mine, theirs] = await Promise.all([window.nv.notes.read(path), docs.text(target) ?? window.nv.notes.read(target)]);
    // The merged note's properties come along (9.2 uplift F63): what the target lacks is added; where both say a
    // thing differently the target's stays and the clash is said.
    const mineFront = splitFront(mine);
    const theirsFront = splitFront(theirs);
    const have = new Map((theirsFront.lines ?? []).map((l) => [l.split(':')[0].trim().toLowerCase(), l.slice(l.indexOf(':') + 1).trim()]));
    const carry: string[] = [];
    const clashes: string[] = [];
    for (const line of mineFront.lines ?? []) {
      const key = line.split(':')[0].trim();
      if (!key || key.startsWith('#') || /^\s/.test(line) || key.startsWith('-') || !line.includes(':')) continue;
      if (!have.has(key.toLowerCase())) {
        carry.push(line);
        have.set(key.toLowerCase(), line.slice(line.indexOf(':') + 1).trim());
      } else if (have.get(key.toLowerCase()) !== line.slice(line.indexOf(':') + 1).trim()) {
        clashes.push(key);
      }
    }
    const frontLines = theirsFront.lines ? [...theirsFront.lines, ...carry] : carry;
    const front = frontLines.length ? `---\n${frontLines.join('\n')}\n---\n` : '';
    const joined = `${front}${(theirsFront.lines ? theirsFront.body : theirs).replace(/\s*$/, '')}\n\n${mineFront.body.trim()}\n`;
    await window.nv.notes.write(target, joined);
    await docs.changedOnDisk([target]);
    if (clashes.length) toast(`Merged into “${A.titleOf(target)}”, but ${clashes.map((k) => `“${k}”`).join(', ')} differed; the target’s was kept.`, undefined, 7000);
    // Links to the merged note now reach the note it went into.
    const moved = await window.nv.files.move(path, `${A.folderOf(path) ? `${A.folderOf(path)}/` : ''}${A.titleOf(path)} (merged ${Date.now()}).md`, false);
    docs.forget(path);
    // Links to the merged note now reach the note it went into, matched by resolved path (same-titled strangers untouched).
    for (const n of getState().notes) {
      if (n.path === path || !n.links.some((l) => resolveNote(l.target, n.path) === path)) continue;
      const text = await window.nv.notes.read(n.path);
      const next = text.replace(/(!?)\[\[([^[\]|#\n]+)((?:#[^[\]|\n]*)?)((?:\|[^[\]\n]*)?)\]\]/g, (all, bang: string, name: string, heading: string, alias: string) => (resolveNote(name.trim(), n.path) === path ? `${bang}[[${A.titleOf(target)}${heading}${alias}]]` : all));
      if (next !== text) {
        await window.nv.notes.write(n.path, next);
        await docs.changedOnDisk([n.path]);
      }
    }
    await window.nv.files.trash(moved.path);
    setWorkspace((ws) => W.renamed(ws, path, target));
    await loadNotes();
    toast(`Merged into “${A.titleOf(target)}”. The old note is in Recently deleted.`);
  } catch (err) {
    showError(err);
  }
}

/** Find tasks: in the selection when there is one, else the whole note (3.1, 9 Dec 2026). */
async function findTasksIn(path: string, view: EditorView | null): Promise<void> {
  const sel = view?.state.selection.main;
  const picked = sel && !sel.empty ? view!.state.sliceDoc(sel.from, sel.to) : '';
  const text = picked || (docs.text(path) ?? (await window.nv.notes.read(path)));
  openTaskDialog({ kind: 'find', path, title: A.titleOf(path), text, ...(picked ? { selection: true } : {}) });
}

/** The selection becomes a note of its own, linked (or embedded) where it was. */
async function extractSelection(view: EditorView, path: string): Promise<void> {
  const sel = view.state.selection.main;
  if (sel.empty) {
    toast('Select the words to move into a new note first.');
    return;
  }
  const text = view.state.sliceDoc(sel.from, sel.to);
  const firstLine = text.split('\n')[0].replace(/^#+\s*/, '').replace(/[\\/:*?"<>|#^[\]]/g, '').trim().slice(0, 60);
  const name = await prompt('Move the selection to a new note', { value: firstLine || 'New note', ok: 'Make the note' });
  if (!name) return;
  // A typed name past what a file keeps is fitted to leading words, said aloud (t207 pass 2: it cut silently).
  const fit = fitTypedName(name);
  try {
    const created = await window.nv.files.create(A.folderOf(path), fit.name, '.md', text.replace(/^#+\s.*\n?/, (h) => (h.replace(/^#+\s*/, '').trim() === name ? '' : h)));
    view.dispatch({ changes: { from: sel.from, to: sel.to, insert: writeLink(created, path) } });
    await loadNotes();
    toast(`Moved to “${A.titleOf(created)}”.${fit.cut ? ' That name was shortened to fit.' : ''}`, { label: 'Open', run: () => A.openPath(created, { where: 'tab' }) });
  } catch (err) {
    showError(err);
  }
}

/** Whether the assistant's suggested changes wait in the note in the active tab. */
const waitingHere = () => !!suggestionsOf(W.activeTab(getWorkspace()).path);

/** The project shown directly in the active tab. */
function activeProjectPath(): string | null {
  const tab = W.activeTab(getWorkspace());
  return tab.type === 'templates' ? null : currentProject() ?? null;
}

export const COMMANDS: Command[] = [
  // Finding and making notes
  // One line for all of it. Over a chat, plain words are asked: Ctrl+O and Ctrl+P still open what they name.
  { id: 'switcher', name: 'Open a note…', hotkey: 'Mod+O', also: ['Mod+P'], icon: 'search', run: () => focusLine('', true) },
  { id: 'palette', name: 'Write, find or ask', hotkey: 'Mod+K', also: ['Mod+T'], icon: 'command', run: () => focusLine(undefined, true) },
  // New note writes first (5 Nov 2026, one rule): no kind or folder asked; the same filing proposes
  // a home after. "What is it?" stays on the other New commands for those who want it.
  { id: 'new-note', name: 'New note', hotkey: 'Mod+N', icon: 'filePlus', run: () => void newNoteWriteFirst() },
  { id: 'new-page-under', name: 'New page under this one', keywords: 'subpage child nested', icon: 'plus', file: true, when: (c) => getState().canEdit && c.tab.type === 'note', run: (c) => c.path && void A.newPageUnder(c.path) },
  // New is one door (8 Nov 2026, the quiet More): the note's kind, tab and template are chosen inline,
  // so the one-off note commands below are aliases of New note. Each still runs by its id.
  { id: 'new-note-tab', name: 'New note beside this', aliasOf: 'new-note', hotkey: 'Mod+Shift+N', icon: 'filePlus', run: () => void newNoteWriteFirst('tab') },
  { id: 'new-plain-note', name: 'New blank note', aliasOf: 'new-note', icon: 'filePlus', run: () => void newNoteOfType('note') },
  { id: 'new-person', name: 'New person', aliasOf: 'new-note', icon: 'person', when: () => getState().canEdit, run: () => void newNoteOfType('person') },
  { id: 'new-meeting', name: 'New meeting', keywords: 'meetings', aliasOf: 'new-note', icon: 'calendar', when: () => getState().canEdit, run: () => void newNoteOfType('meeting') },
  // Record a meeting (21 Oct 2026, gap G18): the meeting note open now, else a new one for today, recording at once.
  { id: 'record-meeting', name: 'Record a meeting', keywords: 'recording', icon: 'mic', when: () => getState().canEdit && !isBusy(recorderView()), run: () => void recordMeetingNow() },
  { id: 'new-resource', name: 'New resource', keywords: 'link book pdf article', aliasOf: 'new-note', icon: 'book', when: () => getState().canEdit, run: () => void newNoteOfType('resource') },
  { id: 'new-idea', name: 'New idea', aliasOf: 'new-note', icon: 'bulb', when: () => getState().canEdit, run: () => void newNoteOfType('idea') },
  { id: 'open-note-type', name: 'Open a note type…', keywords: 'people meetings ideas kinds', icon: 'layers', run: () => void chooseType({ open: true }).then((id) => id && openTypePage(id)) },
  { id: 'new-note-from-template', name: 'New note from a template…', aliasOf: 'new-note', icon: 'template', when: () => getState().canEdit, run: () => void newNoteFromTemplate() },
  /* wave B */
  { id: 'journal', name: 'Open the journal', keywords: 'prompt streak diary', icon: 'book', run: () => void window.nv.waveB.journalOpen().then(async (p) => (await loadNotes(), A.openPath(p, { reuse: true })), showError) },
  /* end wave B */
  /* wave B2: the wave B blocks and rules from the palette (and so the abilities page and Settings search) */
  { id: 'insert-query', name: 'Insert a query', keywords: 'live list notes tasks typed lines block', icon: 'table', editor: true, run: ed((v) => insertBlock(v, '```query\nfrom notes\nwhere status exists\nsort by modified desc\nshow table\n```', 9)) },
  { id: 'insert-ai-field', ai: true, name: 'Insert an AI field', keywords: 'query column filled', icon: 'sparkle', editor: true, run: ed((v) => insertBlock(v, '```query\nfrom notes\nwhere status exists\nai summary: summary in 12 words\n```', 9)) },
  { id: 'insert-button', name: 'Insert a button…', keywords: 'run a command template add a task line several steps press', icon: 'command', editor: true, run: ed((v) => void import('../editor/insertButton').then((m) => m.insertButton(v))) },
  { id: 'insert-typed-line', name: 'Insert a typed line', keywords: 'idea decision quote', icon: 'list', editor: true, run: ed((v) => insertBlock(v, '- idea:: ', 9)) },
  { id: 'rules', name: 'Rules and automations', keywords: 'when a task is ticked or a note is made', aliasOf: 'rules-page', icon: 'flow', run: () => A.openRules() },
  { id: 'templates-gallery', name: 'Browse the templates', keywords: 'gallery sets', icon: 'template', run: () => openTemplates(currentProject()) },
  /* end wave B2 */
  { id: 'templates', name: 'Open Templates', keywords: 'starters', icon: 'template', run: () => openTemplates(currentProject()) },
  // Starter templates (8.8, src/shared/starter-templates.ts): ten one-click starts, each in a folder the person names.
  { id: 'starter-template', name: 'Start from a template…', keywords: 'crm invoice invoices invoce invoicing', icon: 'template', when: () => getState().canEdit, run: () => openModal({ kind: 'starter-picker' }) },
  // Business setups (src/shared/biz-setups.ts): ready-made starts for a business, seen before anything is made.
  { id: 'business-setup', name: 'Set up for a business…', icon: 'briefcase', when: () => getState().canEdit, run: () => openBizSetup() },
  // The client practice kit (4.0, src/shared/client-practice.ts): the assistant sums up a client before a meeting or a call.
  { id: 'open-clients', name: 'Open Clients', keywords: 'deadlines documents tasks', icon: 'briefcase', run: () => openTypePage('client') },
  { id: 'get-ready-client', ai: true, name: 'Get ready for a client…', icon: 'sparkle', run: () => void import('./clients').then((c) => c.getReadyChoose()) },
  // A project and a doc are kinds the New door offers (8 Nov 2026, the quiet More): the window and the
  // steps are the same ones, reached inline, so these are aliases of New note. Projects home and the Files
  // panel's Docs keep their own New buttons too.
  { id: 'new-project', name: 'New project…', aliasOf: 'new-note', icon: 'layers', when: () => getState().canEdit, run: () => newProject() },
  // Docs (src/shared/doc-file.ts): how something is set up and run.
  { id: 'new-doc', name: 'New doc…', aliasOf: 'new-note', icon: 'doc', when: () => getState().canEdit, run: () => void import('./docKind').then((d) => d.newDoc()) },
  { id: 'doc-canvas', name: 'Show this doc as a canvas', icon: 'canvas', when: () => isDocPath(W.activeTab(getWorkspace()).path), run: () => void import('./docKind').then((d) => d.showDocCanvas(W.activeTab(getWorkspace()).path!)) },
  { id: 'doc-canvas-update', name: 'Update canvas from doc', icon: 'refresh', when: () => getState().canEdit && isDocPath(W.activeTab(getWorkspace()).path), run: () => void import('./docKind').then((d) => d.updateDocCanvas(W.activeTab(getWorkspace()).path!)) },
  { id: 'project-to-doc', name: 'Turn this project into a doc…', icon: 'doc', when: () => getState().canEdit && !!activeProjectPath(), run: async () => {
    const project = activeProjectPath();
    if (project) await (await import('./docKind')).turnIntoDoc(project);
  } },
  { id: 'doc-to-project', name: 'Turn this doc into a project…', icon: 'layers', when: () => getState().canEdit && isDocPath(W.activeTab(getWorkspace()).path), run: async (c) => {
    if (c.tab.path) await (await import('./docKind')).turnIntoProject(c.tab.path);
  } },
  { id: 'new-canvas', name: 'New canvas', icon: 'canvas', run: () => void A.newCanvas() },
  { id: 'new-whiteboard', name: 'New canvas from a template…', keywords: 'whiteboard canvas board draw brainstorm diagram flowchart sticky whitebord whitebaord', icon: 'canvas', when: () => getState().canEdit, run: () => void import('../views/canvas/whiteboard/newWhiteboard').then((m) => m.openNewWhiteboard()) },
  // Drawings (src/shared/drawing.ts; 21 Oct 2026, gap G23): freehand, shapes, arrows and labels.
  { id: 'new-drawing', name: 'New drawing', icon: 'pencil', when: () => getState().canEdit, run: () => void A.newDrawing() },
  // A Markdown file from anywhere on this PC, opened where it is (21 Oct 2026, gap G26).
  { id: 'open-file', name: 'Open a Markdown file from this PC…', hotkey: 'Mod+Shift+O', icon: 'file', run: () => void A.pickLooseFiles() },
  // A PDF among the notes, in the Vault's own reader (31 Oct 2026, 8.9 read and highlight PDFs in the Vault).
  { id: 'open-pdf', name: 'Open a PDF in the reader…', icon: 'pdf', run: () => void openPdf() },
  // Views over notes (src/shared/views.ts): a table, a board or a calendar of notes by their properties.
  { id: 'dashboards', name: 'Open dashboards', keywords: 'dashboard dashbord dashbaord', icon: 'grid', run: () => A.openDashboards() },
  { id: 'build-dashboard', name: 'Build a dashboard…', keywords: 'dashboards chart charts', icon: 'grid', when: () => getState().canEdit, run: () => void import('./dashboardBuilder').then(m => m.buildDashboard()) },
  { id: 'new-view', name: 'New view of notes…', keywords: 'table cards list board calendar form forms', icon: 'views', when: () => getState().canEdit, run: () => void import('./savedViews').then((v) => v.newView()) },
  // One view command (8 Nov 2026, the quiet More): a view's layout is switched where it is shown, so the
  // layout's own commands are aliases of New view. Each still makes its layout straight away by its id.
  { id: 'new-view-board', name: 'New board view of notes…', keywords: 'kanban kanben kanaban boards', aliasOf: 'new-view', icon: 'board', when: () => getState().canEdit, run: () => void import('./savedViews').then((v) => v.newView({ layout: 'board' })) },
  { id: 'new-board', name: 'New kanban board', icon: 'board', when: () => getState().canEdit, run: () => void import('./bizBoards').then((m) => m.newBoard()) },
  { id: 'new-view-calendar', name: 'New calendar of notes…', keywords: 'calender calander calenders', aliasOf: 'new-view', icon: 'calendar', when: () => getState().canEdit, run: () => void import('./savedViews').then((v) => v.newView({ layout: 'calendar' })) },
  { id: 'import-csv', name: 'Import a CSV…', keywords: 'spreadsheet table each row a note importing', aliasOf: 'import', icon: 'table', when: () => getState().canEdit, run: () => void import('./importCsv').then((m) => m.importCsv()) },
  { id: 'new-view-cards', name: 'New cards of notes…', aliasOf: 'new-view', icon: 'grid', when: () => getState().canEdit, run: () => void import('./savedViews').then((v) => v.newView({ layout: 'cards' })) },
  { id: 'open-views-folder', name: 'Open the Views folder', icon: 'folder', run: async () => (await import('./savedViews')).openViewsFolder() },
  // Made where folders are (8 Nov 2026, the quiet More): every folder menu and the Files panel keep their
  // own New folder, so this is an alias of Show your files.
  { id: 'new-folder', name: 'New folder', icon: 'folderPlus', run: async () => { const f = await A.newFolder(A.newNoteFolder()); if (f) A.revealInExplorer(f); } },
  { id: 'daily', name: 'Open the daily note', hotkey: 'Mod+Shift+D', icon: 'calendar', run: () => void A.openDaily() },
  // Week, month and year notes (3.1, 9 Dec 2026; src/shared/periodic.ts).
  { id: 'week-note', name: 'Open this week’s note', icon: 'calendar', run: () => void A.openPeriod('week') },
  { id: 'month-note', name: 'Open this month’s note', icon: 'calendar', run: () => void A.openPeriod('month') },
  { id: 'year-note', name: 'Open this year’s note', icon: 'calendar', run: () => void A.openPeriod('year') },
  // Quick capture (src/main/capture.ts): the box the Windows-wide key opens, from inside Ironleaf too.
  { id: 'quick-capture', name: 'Quick capture', keywords: 'new task add a task new to-do', icon: 'inbox', when: () => getState().canEdit, run: () => void window.nv.capture.show() },
  // "Capture to…" a project's log, the Inbox or a note, with the time (state/captureFlows.ts; 21 Oct 2026, gap G27).
  ...CAPTURE_COMMANDS,
  ...PART_COMMANDS,
  { id: 'random', name: 'Open a random note', icon: 'dice', run: () => A.openRandom() },
  { id: 'unique-note', name: 'New note named by the date and time', icon: 'filePlus', run: () => void A.uniqueNote() },
  // Find and replace across the notes (3.1, 9 Dec 2026; components/FindReplacePanel.tsx).
  { id: 'replace-all', name: 'Find and replace in all notes', hotkey: 'Mod+Shift+H', icon: 'search', when: () => getState().canEdit, run: () => openModal({ kind: 'replace' }) },
  { id: 'search', name: 'Search inside notes', keywords: 'project files find', hotkey: 'Mod+Shift+F', icon: 'search', run: () => requestSearch('') },
  // Words in pictures and scans (9.0 w123ocr): Settings › Notes and files, where the switch, the language and Read again are.
  { id: 'ocr-settings', name: 'Read words in pictures and PDFs', icon: 'text', run: () => openModal({ kind: 'settings', section: 'general' }) },
  { id: 'graph', name: 'Open the Map', keywords: 'graph links', hotkey: 'Mod+G', icon: 'graph', run: () => A.openGraph() },
  // Home folded into Today (5 Nov 2026, one morning place): old links open Today, so this is an alias of it.
  { id: 'home', name: 'Open Today', keywords: 'home', aliasOf: 'today', icon: 'home', run: () => A.openHome() },
  { id: 'today', name: 'Open Today', icon: 'sun', run: () => A.openToday() },
  // Notes in one step (one product step 2, 8 Nov 2026: the bar is gone in the former host app's window, so the picker is
  // two steps too many).
  { id: 'notes', name: 'Open Notes', icon: 'notes', run: () => openTypePage('note') },
  // What the Vault can do (8.8, src/shared/abilities.ts): every ability in one place, each with its Show me.
  { id: 'abilities', name: 'Open the Index', keywords: 'see what Ironleaf can do help features abilities', icon: 'sparkle', run: () => A.openAbilities() },
  { id: 'tour-pack', name: 'Show me around this pack', icon: 'sparkle', when: () => moduleInfo(moduleOfTab(W.activeTab(getWorkspace())) ?? '') != null, run: () => openTour(moduleOfTab(W.activeTab(getWorkspace())) ?? '') },
  { id: 'projects', name: 'Open Projects', keywords: 'home', icon: 'layers', run: () => A.openProjects() },
  { id: 'meetings', name: 'Open Meetings', keywords: 'meeting meating meetting', icon: 'calendar', run: () => void import('./life').then((l) => l.openMeetings()) },
  { id: 'open-questions', ai: true, name: 'Open questions, and what may answer them', keywords: 'asked waiting unanswered find answers', icon: 'help', run: () => void import('../desk/sheets/meetings/open').then((m) => m.openMeetingsAt('questions')) },
  // How each pack works, as in its own menu.
  { id: 'tour-finance', name: `Show me around ${moduleInfo('finance')?.name ?? 'Money'}`, icon: 'help', run: () => openTour('finance') },
  { id: 'tour-documents', name: `Show me around ${moduleInfo('documents')?.name ?? 'Papers'}`, icon: 'help', run: () => openTour('documents') },
  { id: 'tour-business', name: `Show me around ${moduleInfo('business')?.name ?? 'Business'}`, icon: 'help', run: () => openTour('business') },
  { id: 'tour-vendors', name: `Show me around ${moduleInfo('vendors')?.name ?? 'Suppliers'}`, icon: 'help', run: () => openTour('vendors') },
  { id: 'tour-systems', name: `Show me around ${moduleInfo('systems')?.name ?? 'Systems'}`, icon: 'help', run: () => openTour('systems') },
  { id: 'tour-sites', name: `Show me around ${moduleInfo('sites')?.name ?? 'Sites'}`, icon: 'help', run: () => openTour('sites') },
  { id: 'tour-publications', name: `Show me around ${moduleInfo('publications')?.name ?? 'Publications'}`, icon: 'help', run: () => openTour('publications') },
  { id: 'tour-career', name: `Show me around ${moduleInfo('career')?.name ?? 'Career'}`, icon: 'help', run: () => openTour('career') },
  { id: 'weekly-review', name: 'Start the weekly review', icon: 'review', run: () => A.openWeeklyReview() },
  { id: 'notices', name: 'Open notices', keywords: 'notifications alerts reminders', icon: 'bell', run: () => void window.dispatchEvent(new CustomEvent('nv-notices')) },
  { id: 'changes', name: 'Open Changes', keywords: 'changes waiting assistant rules keep undo', icon: 'review', run: () => A.openChanges() },
  { id: 'ahead', name: 'Ahead', keywords: 'plan week weeks coming capacity workload fits late start by last day overload spread room hours', icon: 'calendar', run: () => A.openSingle('ahead', 'current') },
  { id: 'ai-seen', name: 'What the AI has seen', keywords: 'ai read history privacy log which notes keep from ai trail', icon: 'eye', ai: true, run: () => A.openSingle('seen', 'current') },
  { id: 'will', name: 'A will for your notes', keywords: 'legacy death die emergency access family next of kin inherit sealed envelope who gets', icon: 'key', run: () => A.openSingle('will', 'current') },
  { id: 'margins', name: 'Margins', keywords: 'margin notes annotate annotations scribble beside gather', icon: 'pencil', run: () => A.openSingle('margins', 'current') },
  { id: 'away', name: 'Going away', keywords: 'holiday leave vacation handover hand over cover out of office time off days off away trip', icon: 'calendar', run: () => A.openSingle('away', 'current') },
  { id: 'head', name: 'Empty your head', keywords: 'brain dump braindump capture many lines list sort everything out of my head jot tasks ideas shopping gtd', icon: 'inbox', run: () => A.openSingle('head', 'current') },
  { id: 'timeline', name: 'Open the Timeline', keywords: 'timeline roadmap schedule gantt dates gant gannt', icon: 'timeline', run: () => A.openTimeline() },
  // Tasks (views/TasksView.tsx; 21 Oct 2026, gap G24): every tick-box in the notes.
  { id: 'tasks', name: 'Open Tasks', keywords: 'tick boxes to do task taks todo todos to-do tudu', icon: 'task', run: () => A.openTasks() },
  // The vault as a life OS (Wave 4): the Inbox, people's cards, tags and the areas of life.
  { id: 'inbox', name: 'Open the Inbox', keywords: 'captures waiting to be filed', icon: 'inbox', run: () => void import('./life').then((l) => l.openInbox()) },
  { id: 'people', name: 'Open People', keywords: 'organisations contacts crm client clients', icon: 'people', run: () => void import('./life').then((l) => l.openPeople()) },
  { id: 'carrying', name: 'Who is carrying too much', keywords: 'workload capacity busy load overloaded balance team weeks room pace', icon: 'chart', run: () => void import('./life').then((l) => l.openPeople(undefined, 'weeks')) },
  { id: 'tags', name: 'Manage tags', keywords: 'rename merge take off', icon: 'tag', run: () => void import('./life').then((l) => l.openLife({ kind: 'tags' })) },
  { id: 'areas', name: 'Organise areas', keywords: 'areas of life rename reorder', icon: 'layers', run: () => void import('./life').then(async (l) => l.openLife({ kind: (await import('./areas')).getAreas() ? 'areas' : 'migration' })) },
  // Legacy household bot spaces only exist in host-app (embedded) mode; standalone Ironleaf uses Ironleaf Teams.
  { id: 'shared-spaces', name: 'Open Shared spaces', keywords: 'team teams share sharing', icon: 'people', when: () => (getState().settings?.about?.host ?? getState().settings?.host) === 'embedded', run: () => A.openSharedSpaces() },
  { id: 'packs', name: 'Choose packs…', icon: 'layers', run: () => openModal({ kind: 'settings', section: 'packs' }) },
  { id: 'bin', name: 'Open Recently deleted', keywords: 'the bin trash deleted restore', icon: 'trash', run: () => A.openBin() },
  { id: 'import', name: 'Import…', keywords: 'open import migrate notion evernote onenote markdown csv emails pdfs csv spreadsheets notes folders importing', icon: 'download', run: () => A.openImport() },
  // Export everything (31 Oct 2026: portable export to prove no lock-in): the palette opens the same Settings
  // place, so the private tick, warning, progress and Cancel are one implementation.
  { id: 'export-everything', name: 'Export everything as a zip', keywords: 'notes files tables backup backups bakup sync syncing exporting', icon: 'download', run: () => A.openSettings('backups') },
  // Publish as a website (9.0 w122publish): the open page when one is open, else a site of the person's choosing.
  { id: 'publish', outward: true, name: 'Publish as a website…', keywords: 'share sharing', icon: 'globe', run: (c) => openModal({ kind: 'publish', ...(c.tab.type === 'note' && c.path ? { source: { kind: 'page', path: c.path } } : {}) }) },
  // Studying a folder (desk/sheets/Notebook.tsx): the folder of the page on show, asked with cited answers.
  { id: 'notebook', ai: true, name: 'Study this folder with AI', keywords: 'research notebook ai studio sources citations flashcards ask questions', icon: 'book', when: () => !!W.activeTab(getWorkspace()).path && !W.activeTab(getWorkspace()).path!.includes(':'), run: () => void import('./notebook').then((n) => n.openNotebook(A.folderOf(W.activeTab(getWorkspace()).path!), 'tab')) },
  { id: 'project-workspace', name: 'Open the project this belongs to', keywords: 'project workspace page', icon: 'layers', when: () => !!activeProjectPath() && activeProjectPath() !== W.activeTab(getWorkspace()).path, run: () => A.openPath(activeProjectPath()!, { where: 'tab', mode: 'page' }) },
  { id: 'records-actions', name: 'All actions across projects', icon: 'views', run: () => void import('./recordsTab').then((m) => m.openRecordsView('all-actions.json')) },
  { id: 'records-meetings', name: 'All meetings', icon: 'views', run: () => void import('./recordsTab').then((m) => m.openRecordsView('all-meetings.json')) },
  { id: 'records-people', name: 'People across projects', keywords: 'client clients', icon: 'views', run: () => void import('./recordsTab').then((m) => m.openRecordsView('people.json')) },
  { id: 'records-files', name: 'All files across projects', keywords: 'every file by what it is for', icon: 'files', run: () => void import('./recordsTab').then((m) => m.openRecordsView('all-files.json')) },
  { id: 'files-move-attachments', name: 'Put files beside their notes', keywords: 'move attachments folder', icon: 'files', run: () => void import('../components/FilesMove').then((m) => m.openFilesMove()) },
  { id: 'records-new', name: 'New view of records across projects…', keywords: 'chart charts', icon: 'views', run: () => void import('./recordsTab').then((m) => m.newRecordsView()) },
  { id: 'project-canvas', name: 'Open this project as a canvas', icon: 'canvas', when: () => !!activeProjectPath(), run: async () => {
    const project = activeProjectPath();
    if (project) await (await import('../views/canvas/projectBoards')).openProjectCanvas(project);
  } },
  { id: 'portfolio-board', name: 'Open the portfolio board', icon: 'canvas', run: () => void import('../views/canvas/projectBoards').then((m) => m.openPortfolioBoard()) },
  { id: 'private', name: 'Open Locked', icon: 'lock', run: () => A.openLocked('notes') },
  { id: 'secrets', name: 'Open Locked secrets', keywords: 'passwords password logins keys', icon: 'key', run: () => A.openLocked('secrets') },
  { id: 'secrets-scan', name: 'Find secrets in notes', icon: 'search', run: () => A.openLocked('scan') },
  { id: 'secrets-activity', name: 'Who read what', keywords: 'audit trail secrets', icon: 'history', run: () => A.openLocked('activity') },
  { id: 'privacy-settings', name: 'Who can read each level', keywords: 'privacy secrets assistant', icon: 'lock', run: () => openModal({ kind: 'settings', section: 'privacy' }) },
  { id: 'assets', name: 'Open Files and pictures', keywords: 'your assets files and assets images pdfs media attachments gallery', icon: 'assets', run: () => A.openAssets() },
  { id: 'brand-kit', name: 'Open your brand kit', icon: 'palette', run: () => void import('../views/assets/insert').then((m) => m.openBrandKit()) },
  { id: 'insert-asset', name: 'Insert a picture or file from your assets', icon: 'assets', editor: true, run: (c) => c.view && c.path && void import('../views/assets/insert').then((m) => m.insertFromAssets(c.view!, c.path!)) },
  { id: 'dictate', name: 'Dictate', hotkey: 'Alt+Shift+D', icon: 'mic', when: () => getState().canEdit && !!window.nv.dictation?.available && prefs().dictation, run: (c) => {
    const onEvent = (e: DictateEvent) => {
      if (e.words && e.kind !== 'phase') toast(e.words);
    };
    void import('../lib/dictation').then((d) => {
      if (d.isDictating()) {
        d.finishDictation();
        return;
      }
      const editor = editorFor(c.tab.id);
      const activeEl = document.activeElement as HTMLElement | null;
      const inField = activeEl && (activeEl instanceof HTMLTextAreaElement || (activeEl instanceof HTMLInputElement && /^(text|search|email|url|tel|)$/i.test(activeEl.type)));
      const found = inField ? d.activeDictationTarget() : editor ? { target: d.editorTarget(typingIn(() => editor.view()), () => editor.focus(), c.tab.path ?? null), notePath: c.tab.path ?? null } : d.activeDictationTarget();
      if (!found) {
        toast('Click inside a note, task or text box to dictate there.');
        return;
      }
      const priv = !!found.notePath && isPrivatePath(found.notePath);
      void d.dictate(found.target, undefined, undefined, { ...(priv ? { windowsOnly: true } : {}), onEvent });
    });
  } },
  { id: 'private-lock', name: 'Lock private notes', icon: 'lock', run: () => void import('./private').then((m) => m.lockPrivate()) },
  { id: 'local-graph', name: 'Show this note on the Map', icon: 'localGraph', note: true, run: (c) => void setWorkspace((ws) => W.open(ws, { type: 'graph', path: c.path }, 'current')) },
  // Sheets
  { id: 'new-tab', name: 'Clear the desk', icon: 'newTab', run: () => setWorkspace((ws) => W.open(ws, { type: 'empty' }, 'fresh')) },
  { id: 'close-tab', name: 'Put this sheet away', hotkey: 'Mod+W', icon: 'close', run: (c) => setWorkspace((ws) => W.closeTab(ws, c.tab.id)) },
  { id: 'reopen-tab', name: 'Bring back the sheet put away last', hotkey: 'Mod+Shift+T', icon: 'undo', run: () => setWorkspace((ws) => W.reopenClosed(ws)) },
  { id: 'close-others', name: 'Put the other sheets away', icon: 'close', run: (c) => setWorkspace((ws) => W.closeOthers(ws, c.tab.id)) },
  // 3.2: every row keeps its icon slot, so the names line up.
  { id: 'next-tab', name: 'Next sheet', icon: 'forward', hotkey: 'Ctrl+Tab', run: () => cycleTabs(1) },
  { id: 'prev-tab', name: 'Previous sheet', icon: 'back', hotkey: 'Ctrl+Shift+Tab', run: () => cycleTabs(-1) },
  { id: 'split-right', name: 'Lay a second copy of this sheet beside it', icon: 'splitRight', run: () => setWorkspace(W.twice) },
  /* wave C */
  { id: 'pop-out', name: 'Open this sheet in its own window', icon: 'external', run: (c) => popOut(c.tab) },
  { id: 'voice-note', name: 'Record a voice note in this note', icon: 'mic', editor: true, when: () => getState().canEdit, run: (c) => c.path && void startVoice(c.path) },
  { id: 'voice-mark', name: 'Mark the time in the voice note', hotkey: 'Mod+Alt+M', icon: 'clock', when: () => voiceLive(), run: () => markNow() },
  /* end wave C */
  { id: 'pin-tab', name: 'Pin or unpin this sheet', icon: 'pin', run: (c) => setWorkspace((ws) => W.setPinned(ws, c.tab.id, !c.tab.pinned)) },
  { id: 'back', name: 'Go back', hotkey: 'Mod+Alt+Left', also: ['Alt+Left'], icon: 'back', run: () => void goBack() },
  { id: 'forward', name: 'Go forward', hotkey: 'Mod+Alt+Right', also: ['Alt+Right'], icon: 'forward', run: () => void goForward() },
  // Panels
  { id: 'toggle-left', name: 'Show the contents, or put them away', hotkey: 'Mod+\\', icon: 'sidebarLeft', run: () => toggleSide('left') },
  { id: 'files', name: 'Show your folders', aliasOf: 'toggle-left', icon: 'files', run: () => showSide('left') },
  { id: 'bookmarks', name: 'Open Bookmarks', keywords: 'show bookmarks pinned favourites favorites saved', icon: 'bookmark', run: () => A.openBookmarks() },
  /* wave D */
  { id: 'highlights', name: 'Open Highlights', keywords: 'highlights quotes clippings readwise', icon: 'highlight', run: () => A.openHighlights() },
  { id: 'book-highlights', name: 'Bring in book highlights…', icon: 'book', run: () => A.openHighlights() },
  { id: 'reading-list', name: 'Open the Reading list', keywords: 'reading list articles rss feeds web', icon: 'newspaper', run: () => A.openReading() },
  { id: 'follow-feed', name: 'Follow a site’s feed…', icon: 'newspaper', run: () => A.openReading() },
  { id: 'scan-page', name: 'Scan a page', keywords: 'scanner photo', icon: 'receipt', run: () => A.openScanner() },
  { id: 'stickies', name: 'Open sticky notes', icon: 'notes', run: () => A.openStickies() },
  { id: 'rules-page', name: 'Open Rules', keywords: 'automations', icon: 'sparkle', run: () => A.openRules() },
  { id: 'insert-sketch', name: 'Insert a sketch', keywords: 'drawing in this note', icon: 'pencil', editor: true, run: ed((v) => void import('../editor/sketchBlock').then((m) => m.insertSketch(v))) },
  /* end wave D */
  { id: 'weekly-tidy', name: 'Open Tidy up', keywords: 'weekly tidy', icon: 'sparkle', run: () => A.openTidy() },
  { id: 'backlinks', name: 'Show links to this note', hotkey: 'Mod+Shift+B', icon: 'backlinks', note: true, run: () => goToNoteFoot() },
  { id: 'outline', name: 'Go to a heading', keywords: 'show the outline contents', icon: 'outline', note: true, run: () => void (goToHeadings() || toast('This note has no headings to go to.')) },
  // No second 'tags' entry (9.2 uplift F5): the shadowed twin, unreachable by id, is gone — the tags panel opens
  // from the side panel itself, and 'tags' always means Manage tags. (A replacement id would need a shared
  // abilities-registry entry, outside this uplift's slice.)
  { id: 'chat', ai: true, name: 'Talk with your notes', hotkey: 'Mod+Shift+L', icon: 'chat', run: () => openTalk() },
  { id: 'new-chat', ai: true, name: 'New conversation', icon: 'plus', run: () => { newChat(); draftInChat(''); } },
  // Ironleaf Calm (20 Oct 2026): the chat starts closed; Ask on a page's header and these keys open or close it.
  { id: 'ask', ai: true, name: 'Ask AI', hotkey: 'Mod+J', icon: 'chat', run: () => toggleChat() },
  { id: 'autolink', name: 'Suggest links for this note', hotkey: 'Mod+Shift+K', icon: 'sparkle', editor: true, when: () => getState().canEdit, run: (c) => c.path && openModal({ kind: 'links', path: c.path }) },
  // Related notes (21 Oct 2026, gap G25; t22-note-once, 8 Nov 2026: they read in the foot's Linked list now,
  // so both doors land on the foot instead of the side).
  { id: 'related-notes', name: 'Show related notes', icon: 'link', note: true, run: () => goToNoteFoot() },
  // This note
  { id: 'toggle-mode', name: 'Switch between reading and editing', hotkey: 'Mod+E', icon: 'book', note: true, run: (c) => setMode(c.tab.id, (c.tab.mode ?? prefs().defaultMode) === 'reading' ? (prefs().defaultMode === 'reading' ? 'live' : prefs().defaultMode) : 'reading') },
  { id: 'read-aloud', name: 'Read aloud', keywords: 'selection whole note voice', icon: 'audio', note: true, run: (c) => void import('../lib/ironleafAi').then((r) => r.readAloudHere(c.path, c.view ?? null, c.path ? docs.text(c.path) : undefined)) },
  { id: 'push-out', name: 'Push the page out to fill the window, or back', keywords: 'full width wide widen fill gaps fullscreen full screen stretch expand maximise', hotkey: 'Mod+Shift+\\', icon: 'pushOut', run: () => pushOut() },
  { id: 'beside', name: 'Show or hide what is beside a page', keywords: 'nearby side column right panel wide full width', icon: 'sidebarRight', run: (c) => (notebookAt(c.path) ? showBookBeside(!bookBeside()) : void savePrefs({ beside: !prefs().beside })) },
  { id: 'focus-writing', name: 'Focus writing on or off', hotkey: 'Mod+Shift+Enter', icon: 'pencil', run: () => { const on = !prefs().focusWriting; void savePrefs({ focusWriting: on }); toast(on ? 'Focus writing on: the paragraph you write stays bright.' : 'Focus writing off.'); } },
  { id: 'toggle-source', name: 'Show or hide the Markdown', keywords: 'source live preview', icon: 'code', note: true, run: (c) => setMode(c.tab.id, (c.tab.mode ?? prefs().defaultMode) === 'source' ? 'live' : 'source') },
  // Notes save themselves as you type; Ctrl+S saves straight away and says so (the status line is off by default).
  { id: 'save', name: 'Save now', hotkey: 'Mod+S', icon: 'check', run: (c) => void docs.flush(c.tab.path).then(() => { const s = c.tab.path ? docs.saveState(c.tab.path) : 'saved'; if (s === 'saved' || s === 'saving') flashSaved(); }) },
  { id: 'rename', name: 'Rename', hotkey: 'F2', icon: 'edit', file: true, run: (c) => c.path && void A.askRename(c.path) },
  { id: 'move', outward: true, name: 'Move to another folder…', icon: 'folder', file: true, run: (c) => c.path && void A.askMove(c.path) },
  { id: 'fold-area', outward: true, name: 'Move into another area…', icon: 'folder', when: () => (getAreas()?.areas.length ?? 0) > 1, run: (c) => void import('./areaFold').then((m) => m.foldFromCommand(c.path)) },
  { id: 'fold-area-undo', name: 'Undo the last area move', icon: 'history', run: () => void import('./areaFold').then((m) => m.undoFold()) },
  { id: 'duplicate', outward: true, name: 'Make a copy', icon: 'copy', file: true, run: (c) => c.path && void A.duplicatePath(c.path) },
  { id: 'delete', name: 'Delete', icon: 'trash', file: true, run: (c) => c.path && void A.trashPath(c.path) },
  { id: 'bookmark', outward: true, name: 'Bookmark or unbookmark', icon: 'bookmark', file: true, run: (c) => { if (!c.path) return; const on = toggleBookmark(c.path); toast(on ? 'Bookmarked.' : 'Bookmark removed.'); } },
  { id: 'reveal-explorer', outward: true, name: 'Show in the file list', icon: 'files', file: true, run: (c) => c.path && A.revealInExplorer(c.path) },
  { id: 'reveal-system', outward: true, name: A.REVEAL, icon: 'reveal', file: true, run: (c) => c.path && void A.revealInSystem(c.path) },
  { id: 'open-default', outward: true, name: 'Open in its default app', icon: 'external', file: true, run: (c) => c.path && void A.openInDefaultApp(c.path) },
  { id: 'copy-path', outward: true, name: 'Copy its path', icon: 'copy', file: true, run: (c) => c.path && void A.copyPath(c.path) },
  { id: 'export-pdf', outward: true, name: 'Export to PDF', keywords: 'exporting', icon: 'download', note: true, run: (c) => c.path && void exportPdf(c.path) },
  // The note on paper (9.0, state/paper.ts): its pages as they will print.
  { id: 'page-view', lined: true, name: 'Pages: show or put away', keywords: 'page view print layout paper a4 letter sheets', icon: 'file', note: true, when: () => getState().canEdit, run: (c) => c.path && void import('./paper').then((m) => m.turnPages(c.path!)) },
  { id: 'page-setup', name: 'Page set-up…', keywords: 'paper size a4 letter margins landscape portrait sideways upright header footer page numbers', icon: 'settings', note: true, when: () => getState().canEdit, run: (c) => c.path && void import('./paper').then((m) => m.setUpPages(c.path!)) },
  { id: 'print', outward: true, name: 'Print…', keywords: 'printer paper pages hard copy', icon: 'present', note: true, run: (c) => c.path && void import('./paper').then((m) => m.printNote(c.path!)) },
  { id: 'pages-pdf', outward: true, name: 'Save the pages as a PDF…', keywords: 'export pdf print pages', icon: 'pdf', note: true, run: (c) => c.path && void import('./paper').then((m) => m.savePages(c.path!)) },
  { id: 'save-word', outward: true, name: 'Save as a Word file…', keywords: 'export docx microsoft word document', icon: 'doc', note: true, run: (c) => c.path && void import('./paper').then((m) => m.saveWord(c.path!)) },
  // A note's parts moved about (desk/sheets/Arrange.tsx), and a finished document made of it (desk/sheets/design).
  { id: 'arrange-note', name: 'Arrange the parts of this note', keywords: 'rearrange reorder move sections split restructure turn into project report checklist mould', icon: 'layers', note: true, when: () => getState().canEdit, run: (c) => c.path && openArrange(c.path) },
  { id: 'arrange', name: 'Open Arrange', keywords: 'rearrange parts sections restructure', icon: 'layers', run: () => openArrange() },
  { id: 'design-note', outward: true, name: 'Make a report, slides or a poster of this note', icon: 'palette', note: true, run: (c) => c.path && openDesign(c.path) },
  { id: 'design', outward: true, name: 'Open Design', keywords: 'templates brand report proposal one-pager handout poster slides pdf powerpoint', icon: 'palette', run: () => openDesign() },
  { id: 'present', outward: true, name: 'Present as slides', icon: 'present', note: true, run: (c) => c.path && openModal({ kind: 'slides', path: c.path }) },
  { id: 'merge', outward: true, name: 'Merge into another note…', icon: 'merge', note: true, run: (c) => c.path && void mergeInto(c.path) },
  // 3.1 (9 Dec 2026): tasks found in any note, a selection or pasted text, reviewed before they are written
  // (components/tasks/TaskDialogs.tsx); planning the day and finishing it.
  { id: 'find-tasks', name: 'Find tasks in this note', icon: 'task', note: true, when: () => getState().canEdit, run: (c) => c.path && void findTasksIn(c.path, c.view ?? null) },
  { id: 'find-tasks-paste', name: 'Find tasks in pasted text', icon: 'task', when: () => getState().canEdit, run: () => openTaskDialog({ kind: 'find', text: '' }) },
  { id: 'plan-my-day', name: 'Plan my day', keywords: 'reminder reminders remider', icon: 'sun', when: () => getState().canEdit, run: () => openTaskDialog({ kind: 'plan' }) },
  { id: 'shut-down', name: 'Finish the day', keywords: 'shut down', icon: 'check', when: () => getState().canEdit, run: () => openTaskDialog({ kind: 'shutdown' }) },
  { id: 'extract', outward: true, name: 'Move the selection to a new note', icon: 'scissors', editor: true, run: (c) => c.view && c.path && void extractSelection(c.view, c.path) },
  { id: 'add-property', name: 'Add a property', icon: 'properties', note: true, when: () => getState().canEdit, run: (c) => window.dispatchEvent(new CustomEvent('nv-add-property', { detail: c.tab.id })) },
  { id: 'history', outward: true, name: 'Earlier versions of this note', icon: 'history', note: true, run: (c) => openModal({ kind: 'recovery', path: c.path }) },
  { id: 'insert-template', name: 'Put a template on this note', keywords: 'insert template apply use snippet', icon: 'template', editor: true, run: (c) => c.view && c.path && void insertTemplate(c.view, c.path) },
  { id: 'synced-block', name: 'Insert a synced block', icon: 'copy', editor: true, run: (c) => c.view && void import('../editor/syncedBlocks').then((m) => m.insertSyncedBlock(c.view!)) },
  { id: 'make-synced-block', name: 'Make the selection a synced block', icon: 'copy', editor: true, run: (c) => c.view && void import('../editor/syncedBlocks').then((m) => m.makeSyncedBlock(c.view!)) },
  ...[2, 3, 4].map((n): Command => ({ id: `columns-${n}`, name: `Lay out in ${n} columns`, icon: 'splitRight', editor: true, run: (c) => c.view && void import('../editor/columns').then((m) => m.layOutInColumns(c.view!, n)) })),
  { id: 'save-as-template', outward: true, name: 'Save as template…', icon: 'template', note: true, when: () => getState().canEdit, run: (c) => c.path && void saveAsTemplate(c.path) },
  // Writing
  { id: 'bold', name: 'Bold', keywords: 'thick heavy strong darker', hotkey: 'Mod+B', icon: 'bold', editor: true, run: ed((v) => toggleMark(v, '**')) },
  { id: 'italic', name: 'Italic', keywords: 'slanted lean emphasis', hotkey: 'Mod+I', icon: 'italic', editor: true, run: ed((v) => toggleMark(v, '*')) },
  { id: 'strike', name: 'Strikethrough', keywords: 'cross out strike line through', icon: 'strike', editor: true, run: ed((v) => toggleMark(v, '~~')) },
  { id: 'underline', name: 'Underline', keywords: 'line under', hotkey: 'Mod+U', icon: 'underline', editor: true, run: ed(toggleUnderline) },
  { id: 'highlight', name: 'Highlight', keywords: 'marker mark yellow background', hotkey: 'Mod+Shift+Y', icon: 'highlight', editor: true, run: ed(highlightAgain) },
  { id: 'text-colour', name: 'Text colour: the last one again', keywords: 'color red blue green ink font', hotkey: 'Mod+Shift+C', icon: 'inkA', editor: true, run: ed(colourAgain) },
  ...TEXT_COLOURS.map((c): Command => ({ id: `text-${c.id}`, name: `Text colour: ${c.label.toLowerCase()}`, keywords: 'color ink font', icon: 'inkA', editor: true, run: ed((v) => colourText(v, c.hex)) })),
  { id: 'text-default', name: 'Text colour: none', keywords: 'color black normal remove', icon: 'inkA', editor: true, run: ed((v) => colourText(v, undefined)) },
  { id: 'bigger-words', name: 'Make the words bigger', keywords: 'text size font larger increase grow', icon: 'zoomIn', editor: true, run: ed((v) => stepWords(v, 1)) },
  { id: 'smaller-words', name: 'Make the words smaller', keywords: 'text size font decrease shrink reduce', icon: 'zoomOut', editor: true, run: ed((v) => stepWords(v, -1)) },
  { id: 'align-left', name: 'Left', keywords: 'align alignment line up text', icon: 'alignLeft', editor: true, run: ed((v) => alignLines(v, 'left')) },
  { id: 'align-center', name: 'Centre', keywords: 'center align alignment middle text', hotkey: 'Mod+Shift+E', icon: 'alignCenter', editor: true, run: ed((v) => alignLines(v, 'center')) },
  { id: 'align-right', name: 'Right', keywords: 'align alignment text', hotkey: 'Mod+Shift+R', icon: 'alignRight', editor: true, run: ed((v) => alignLines(v, 'right')) },
  { id: 'align-justify', name: 'Justify', keywords: 'align alignment both sides block text', icon: 'alignBoth', editor: true, run: ed((v) => alignLines(v, 'justify')) },
  ...LEADS.map((l): Command => ({ id: `lines-${l.id}`, name: `Line spacing: ${l.name.toLowerCase()}`, keywords: 'space between lines room double single', icon: 'lead', editor: true, run: ed((v) => setLines(v, { lead: l.lead })) })),
  { id: 'copy-look', name: 'Copy a look to other words', keywords: 'format painter brush paint formatting style', icon: 'brush', editor: true, run: ed((v) => pickUpLook(v)) },
  { id: 'clear-looks', name: 'Clear formatting', keywords: 'remove plain reset normal unformat', hotkey: 'Mod+Shift+X', icon: 'clearA', editor: true, run: ed(clearLooks) },
  { id: 'small-print', name: 'Small print', keywords: 'fine tiny caption', icon: 'text', editor: true, run: ed((v) => setLineKind(v, 'small')) },
  { id: 'inline-code', name: 'Code', icon: 'code', editor: true, run: ed((v) => toggleMark(v, '`')) },
  { id: 'comment', name: 'Hide as a comment', hotkey: 'Mod+/', icon: 'eye', editor: true, run: ed((v) => toggleMark(v, '%%')) },
  { id: 'link', name: 'Make a link', keywords: 'hyperlink url web address', hotkey: 'Mod+Shift+U', icon: 'link', editor: true, run: ed((v) => insertLink(v, prefs().wikilinks)) },
  { id: 'task', name: 'Tick-box: add, tick or untick', hotkey: 'Mod+L', icon: 'task', editor: true, run: ed(cycleTask) },
  // The formatting bar for the keys (19 Oct 2026, 5.0.0): Alt+F10, the usual key for "go to the toolbar", free here.
  { id: 'format-bar', name: 'Go to the bar of tools', keywords: 'toolbar formatting bar ribbon', hotkey: 'Alt+F10', icon: 'bold', editor: true, run: (c) => c.view && !focusToolbar(c.tab.id) && focusFormatBar(c.view) },
  { id: 'toolbar', name: 'Show or hide the toolbar', keywords: 'ribbon formatting bar tools buttons', icon: 'expand', run: () => void savePrefs({ toolbar: !prefs().toolbar }) },
  { id: 'show-marks', name: 'Show or hide the Markdown marks', keywords: 'markdown asterisks hashes stars symbols raw', icon: 'code', run: () => void savePrefs({ showMarks: !prefs().showMarks }) },
  // The assistant's suggested changes waiting in the note (19 Oct 2026, 5.0.0). Ctrl+Enter and Ctrl+Backspace were the
  // first thought, but in the editor they are the person's own typing keys (a new line below; delete a word), so they
  // would throw away a suggestion mid-sentence: Alt+Enter and Alt+Backspace are free, beside Alt+] and Alt+[ to move.
  { id: 'suggestion-next', name: 'Suggested changes: next', hotkey: 'Alt+]', icon: 'forward', editor: true, when: waitingHere, run: (c) => c.path && moveSuggestion(c.path, 1) },
  { id: 'suggestion-prev', name: 'Suggested changes: previous', hotkey: 'Alt+[', icon: 'back', editor: true, when: waitingHere, run: (c) => c.path && moveSuggestion(c.path, -1) },
  { id: 'suggestion-keep', name: 'Suggested changes: keep this one', hotkey: 'Alt+Enter', icon: 'check', editor: true, when: waitingHere, run: (c) => c.path && keepSuggestion(c.path) },
  { id: 'suggestion-discard', name: 'Suggested changes: rub this one out', hotkey: 'Alt+Backspace', icon: 'close', editor: true, when: waitingHere, run: (c) => c.path && discardSuggestion(c.path) },
  ...[1, 2, 3, 4, 5, 6].map((n): Command => ({ id: `heading-${n}`, name: `Heading ${n}`, keywords: ['title big main', 'section', 'small section', '', '', ''][n - 1], icon: 'heading', editor: true, run: ed((v) => setHeading(v, n)) })),
  { id: 'paragraph', name: 'Plain text (no heading)', icon: 'text', editor: true, run: ed((v) => setHeading(v, 0)) },
  { id: 'bullets', name: 'Bulleted list', icon: 'list', editor: true, run: ed(toggleBullet) },
  { id: 'numbers', name: 'Numbered list', icon: 'numbered', editor: true, run: ed(toggleNumbered) },
  { id: 'quote', name: 'Quote', icon: 'quote', editor: true, run: ed(toggleQuote) },
  { id: 'callout', name: 'Callout', icon: 'callout', editor: true, run: ed((v) => insertCallout(v)) },
  { id: 'table', name: 'Table', icon: 'table', keywords: 'grid rows columns cells spreadsheet', editor: true, run: ed((v) => putTable(v, newTable())) },
  { id: 'code-block', name: 'Code block', icon: 'code', editor: true, run: ed((v) => insertCodeBlock(v)) },
  { id: 'math-block', name: 'Maths block', icon: 'math', editor: true, run: ed(insertMathBlock) },
  // Diagrams (8.8): a Mermaid block with three boxes to start from, drawn in the reading view.
  { id: 'insert-mermaid', name: 'Mermaid diagram', icon: 'flow', editor: true, run: ed((v) => insertMermaid(v)) },
  { id: 'picture-pc', name: 'Picture from this PC', keywords: 'image photo insert file upload', icon: 'image', editor: true, run: (c) => c.view && pickPictures(c.view) },
  { id: 'link-note', name: 'Link to a note', keywords: 'wikilink connect', icon: 'link', editor: true, run: (c) => c.view && insertLink(c.view, true) },
  { id: 'page-break', lined: true, name: 'Page break', keywords: 'new page print sheet split', icon: 'pageBreak', editor: true, run: ed(insertPageBreak) },
  { id: 'contents-list', name: 'Contents list', keywords: 'table of contents toc headings index outline', icon: 'outline', editor: true, run: ed(insertContents) },
  { id: 'fold-section', name: 'Fold-away section', keywords: 'toggle collapse hide accordion details spoiler', icon: 'collapse', editor: true, run: ed(insertFold) },
  { id: 'divider', name: 'Divider', keywords: 'horizontal line rule', icon: 'divider', editor: true, run: ed(insertRule) },
  { id: 'footnote', name: 'Footnote', icon: 'text', editor: true, run: ed(insertFootnote) },
  { id: 'date', name: "Insert today's date", icon: 'calendar', editor: true, run: ed((v) => insertDate(v, prefs().dateFormat)) },
  { id: 'time', name: 'Insert the time', icon: 'calendar', editor: true, run: ed((v) => insertDate(v, prefs().timeFormat)) },
  { id: 'fold-all', name: 'Fold every heading', icon: 'collapse', editor: true, run: ed(foldAll) },
  { id: 'unfold-all', name: 'Unfold everything', icon: 'expand', editor: true, run: ed(unfoldAll) },
  { id: 'cursor-above', name: 'Add a cursor above', hotkey: 'Mod+Alt+Up', editor: true, run: ed((v) => addCursor(v, -1)) },
  { id: 'cursor-below', name: 'Add a cursor below', hotkey: 'Mod+Alt+Down', editor: true, run: ed((v) => addCursor(v, 1)) },
  // Lines, from the installed editor (5 Nov 2026, the audit: the stock keymap already answered these keys, but the
  // jobs were missing from the command list and unchangeable in Settings › Keys).
  { id: 'move-line-up', name: 'Move line up', hotkey: 'Alt+Up', icon: 'chevronUp', editor: true, run: ed((v) => /* wave A */ outlineMove(v, -1) || moveLineUp(v)) },
  { id: 'move-line-down', name: 'Move line down', hotkey: 'Alt+Down', icon: 'chevronDown', editor: true, run: ed((v) => /* wave A */ outlineMove(v, 1) || moveLineDown(v)) },
  { id: 'copy-line-up', name: 'Copy line up', hotkey: 'Alt+Shift+Up', icon: 'copy', editor: true, run: ed(copyLineUp) },
  { id: 'copy-line-down', name: 'Copy line down', hotkey: 'Alt+Shift+Down', icon: 'copy', editor: true, run: ed(copyLineDown) },
  { id: 'delete-line', name: 'Delete line', icon: 'trash', editor: true, run: ed(deleteLine) },
  { id: 'select-line', name: 'Select line', icon: 'text', editor: true, run: ed(selectLine) },
  { id: 'find', name: 'Find in this note', hotkey: 'Mod+F', icon: 'search', editor: true, run: ed((v) => openFind(wholeOf(v))) },
  { id: 'replace', name: 'Find and replace', hotkey: 'Mod+H', icon: 'search', editor: true, run: ed((v) => openFind(wholeOf(v), true)) },
  { id: 'close-find', name: 'Close find', editor: true, when: (c) => !!c.view && searchPanelOpen(wholeOf(c.view).state), run: ed((v) => closeSearchPanel(wholeOf(v))) },
  { id: 'table-row-below', name: 'Table: add a row below', icon: 'table', editor: true, when: inTable, run: onTable('row-below') },
  { id: 'table-row-above', name: 'Table: add a row above', icon: 'table', editor: true, when: inTable, run: onTable('row-above') },
  { id: 'table-col-right', name: 'Table: add a column to the right', icon: 'table', editor: true, when: inTable, run: onTable('col-right') },
  { id: 'table-col-left', name: 'Table: add a column to the left', icon: 'table', editor: true, when: inTable, run: onTable('col-left') },
  { id: 'table-delete-row', name: 'Table: delete this row', icon: 'table', editor: true, when: inTable, run: onTable('delete-row') },
  { id: 'table-delete-col', name: 'Table: delete this column', icon: 'table', editor: true, when: inTable, run: onTable('delete-col') },
  { id: 'table-align-left', name: 'Table: align the column left', icon: 'table', editor: true, when: inTable, run: onTable('align-left') },
  { id: 'table-align-center', name: 'Table: centre the column', icon: 'table', editor: true, when: inTable, run: onTable('align-center') },
  { id: 'table-align-right', name: 'Table: align the column right', icon: 'table', editor: true, when: inTable, run: onTable('align-right') },
  { id: 'table-format', name: 'Table: line up the columns', icon: 'table', editor: true, when: inTable, run: onTable('format') },
  { id: 'table-sort-up', name: 'Table: sort by this column, smallest or A first', keywords: 'order ascending arrange a to z', icon: 'sort', editor: true, when: inTable, run: onTable('sort-up') },
  { id: 'table-sort-down', name: 'Table: sort by this column, largest or Z first', keywords: 'order descending arrange z to a', icon: 'sort', editor: true, when: inTable, run: onTable('sort-down') },
  { id: 'table-total', name: 'Table: total this column', keywords: 'sum add up count amount', icon: 'sum', editor: true, when: inTable, run: onTable('total') },
  { id: 'table-to-notes', name: 'Table: turn it into a table of notes', keywords: 'database rows notes convert', icon: 'notes', editor: true, when: inTable, run: onTable('to-notes') },
  { id: 'table-delete', name: 'Table: delete it', keywords: 'remove', icon: 'trash', editor: true, when: inTable, run: onTable('delete') },
  // Ironleaf
  { id: 'open-team', name: 'Open Team', keywords: 'team teams invite spaces members colleagues invites inviting', icon: 'people', run: () => A.openTeam() },
  { id: 'start-team', name: 'Start a team', keywords: 'team invite join share colleagues create new', icon: 'people', run: () => A.openTeam('start') },
  { id: 'join-team', name: 'Join a team', keywords: 'team invite join share colleagues', icon: 'people', run: () => A.openTeam('join') },
  { id: 'settings', name: 'Open Settings', hotkey: 'Mod+,', icon: 'settings', run: () => openModal({ kind: 'settings' }) },
  { id: 'check-updates', name: 'Check for updates…', icon: 'download', run: () => openAboutPage({ check: true }) },
  { id: 'whats-new', name: 'New in 10', keywords: 'whats new in ironleaf features changes try play tour version 10', icon: 'sparkle', run: () => A.openSingle('new', 'current') },
  { id: 'about-ironleaf', name: 'About Ironleaf (version and updates)', icon: 'info', run: () => openAboutPage() },
  { id: 'account-sign-in', name: 'Sign in to Ironleaf', keywords: 'sso signin sign-in log login log-in', icon: 'person', run: () => signInFromAnywhere() },
  { id: 'account-plan', name: 'Manage plan', icon: 'wallet', run: () => openAccountPage() },
  { id: 'ai-agents', ai: true, name: 'Other AI apps on this PC, and what they did', icon: 'agent', run: () => openModal({ kind: 'settings', section: 'agents' }) },
  { id: 'hotkeys', name: 'Change keyboard shortcuts', icon: 'keyboard', run: () => openModal({ kind: 'settings', section: 'keys' }) },
  { id: 'recovery', name: 'Earlier versions of notes', keywords: 'history recovery backup backups', icon: 'history', run: () => openModal({ kind: 'recovery' }) },
  { id: 'look', name: 'Change the look', keywords: 'theme themes appearance customise customize colours fonts letters skin template paper desk accent dark light', icon: 'palette', run: () => setWorkspace((ws) => W.open(ws, { type: 'look' }, 'tab')) },
  { id: 'theme', name: 'Switch between light and dark', keywords: 'theme mode night day', icon: 'sun', run: () => void savePrefs({ theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' }) },
  // The six interface sizes (src/shared/interface-size.ts). With their usual keys the main side steps the size before
  // the page sees the keys; these run from Commands, and from keys the person gave them in Settings › Keys.
  { id: 'zoom-in', name: 'Make everything bigger', hotkey: 'Mod+=', icon: 'zoomIn', run: () => void savePrefs({ zoom: stepSize(prefs().zoom, 1) }) },
  { id: 'zoom-out', name: 'Make everything smaller', hotkey: 'Mod+-', icon: 'zoomOut', run: () => void savePrefs({ zoom: stepSize(prefs().zoom, -1) }) },
  { id: 'zoom-reset', name: 'Everything at normal size', hotkey: 'Mod+0', icon: 'fit', run: () => void savePrefs({ zoom: 1 }) },
  { id: 'reveal-library', name: 'Show the folder your notes are in', icon: 'reveal', run: () => void A.revealInSystem('') },
  { id: 'open-folder', name: 'Open another folder of notes…', icon: 'folderOpen', run: () => void openFolder() },
  { id: 'bookmark-search', name: 'Bookmark the current search', icon: 'bookmark', when: () => !!lastSearch, run: () => lastSearch && addBookmark({ type: 'search', query: lastSearch }) },
  { id: 'assistant-work', ai: true, name: 'Find assistant work: bring in what your assistant made', icon: 'agent', run: () => openModal({ kind: 'assistant-work' }) },
  // 4.0: an Outlook email into a client's folder (components/MailToFileDialog.tsx; Microsoft 365 connected in Settings).
  { id: 'mail-to-file', name: 'Put an email in a client’s file…', icon: 'mail', run: () => openModal({ kind: 'mail-to-file' }) },
  /* wave A */ ...WAVE_A_COMMANDS,
];

let lastSearch = '';
export function rememberSearch(query: string): void {
  lastSearch = query.trim();
}

function cycleTabs(delta: 1 | -1): void {
  setWorkspace((ws) => {
    const g = W.activeGroup(ws);
    const at = g.tabs.findIndex((t) => t.id === g.active);
    const next = g.tabs[(at + delta + g.tabs.length) % g.tabs.length];
    return W.activate(ws, g.id, next.id);
  });
}

async function openFolder(): Promise<void> {
  try {
    await docs.settle();
    await window.nv.vault.pick();
  } catch (err) {
    showError(err);
  }
}

/** A PDF among the notes, picked and opened in the Vault's own reader (views/pdf). */
export async function openPdf(): Promise<void> {
  const pdfs = pdfChoices(getState().files);
  if (!pdfs.length) {
    toast('No PDFs among your notes yet. Drop one into the file list to read it here.');
    return;
  }
  const picked = await pickFile('Open which PDF?', pdfs, (p) => A.titleOf(p));
  if (picked) A.openPath(picked);
}

/** Export to PDF: the note as its branded document (the same one Share prints), to a file the person names. */
export async function exportPdf(path: string): Promise<void> {
  const { brandHtmlAndKit, isKeepNote, keepWithNote } = await import('./share');
  const { kitWords } = await import('../../../shared/brand-kits');
  try {
    await docs.settle();
    const text = docs.text(path) ?? (await window.nv.notes.read(path));
    const { shareBody } = await import('../../../shared/share');
    if (!shareBody(text).trim()) {
      toast('There is nothing to print.');
      return;
    }
    const printed = await brandHtmlAndKit(path, A.titleOf(path), text);
    const file = await window.nv.exports.brandPdf(A.titleOf(path), printed.html);
    if (!file) return;
    const words = printed.multi ? `Saved ${file.split(/[\\/]/).pop()} ${kitWords(printed.kit)}.` : `Saved ${file.split(/[\\/]/).pop()}.`;
    if (isKeepNote(path, text)) toast(words, { label: 'Keep with this note', run: () => void keepWithNote(path, file) });
    else toast(words, { label: 'Show', run: () => void window.nv.exports.reveal(file) });
  } catch (err) {
    showError(err);
  }
}

/** Commands used lately, newest first (the command list shows them first). An alias's use counts as its
 *  survivor's (t28 follow-up, 8 Nov 2026, lib/commandAliases.ts): a person who uses the old name sees the
 *  survivor in recents, never a row the browsing lists hide. */
export function recentCommands(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem('nv-recent-commands') || '[]') as unknown;
    const ids = Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string').slice(0, 8) : [];
    return readRecent(ids, COMMANDS);
  } catch {
    return [];
  }
}

export function noteCommandUsed(id: string): void {
  try {
    localStorage.setItem('nv-recent-commands', JSON.stringify(withRecentUsed(recentCommands(), survivorId(id, COMMANDS))));
  } catch {
    // Remembering is a convenience; nothing breaks without it.
  }
}

/** With the caret in a table's cell: what works on words works on the words there, what works on whole lines has none to
 *  work on, and what puts something in puts it after the table. */
const CELL_WORDS = /^(?:bold|italic|underline|strike|highlight|text-|bigger-words|smaller-words|copy-look|clear-looks|inline-code|comment$|link$|link-note|picture-pc|date$|time$)/;
const NOT_IN_CELL = /^(?:heading-|paragraph$|bullets$|numbers$|quote$|small-print$|lines-|align-justify$|move-line-|copy-line-|delete-line$|select-line$|cursor-)/;
const PUTS_IN = /^(?:insert-|table$|callout$|code-block$|math-block$|divider$|page-break$|contents-list$|fold-section$|footnote$|synced-block$|voice-note$)/;
for (const c of COMMANDS) {
  if (!c.editor) continue;
  const { run, when, id } = c;
  const lines = NOT_IN_CELL.test(id);
  if (lines) c.when = (ctx) => !(ctx.view && deskIn(ctx.view)) && (!when || when(ctx));
  c.run = (ctx) => {
    const desk = ctx.view && deskIn(ctx.view);
    if (!desk) return run(ctx);
    if (/^align-/.test(id)) return void desk.act(id);
    if (id === 'task') return void desk.act('tick');
    if (CELL_WORDS.test(id)) return run({ ...ctx, view: desk.typing ?? ctx.view });
    if (PUTS_IN.test(id)) desk.leave(1);
    return run(ctx);
  };
}
/** The words the tools work on: a table cell's, when the caret is in one. */
export function wordsView(): EditorView | null {
  const view = commandContext().view ?? null;
  return (view && deskIn(view)?.typing) ?? view;
}

/** Commands by id (9.2 uplift F5): one registry, so a remap or run by key can never open the wrong command.
 *  Ids are unique by the test in tests/uplift-92-commands.test.mjs. */
const commandById = new Map(COMMANDS.map((c) => [c.id, c]));

export function runCommand(id: string): void {
  const cmd = commandById.get(id);
  if (!cmd) return;
  const ctx = commandContext();
  if (!available(cmd, ctx)) return;
  void Promise.resolve(cmd.run(ctx)).catch(showError);
}

export { isBookmarked };

/** Record a meeting from the command list: the meeting note in front, else today's meeting note (found first,
 *  never a "… 2"), else a new one for today. */
async function recordMeetingNow(): Promise<void> {
  const tab = W.activeTab(getWorkspace());
  const path = tab?.path;
  if (path && !isPrivatePath(path) && isMeetingNote(path, getState().byPath.get(path)?.props ?? {})) return startRecording(path);
  const d = new Date();
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const name = meetingName(iso);
  const todays = getState().notes.find((n) => isMeetingNote(n.path, n.props ?? {}) && n.title === name && !isPrivatePath(n.path));
  if (todays) return startRecording(todays.path);
  const made = await newNoteOfType('meeting', { where: 'tab', title: name, values: { date: iso } });
  if (made) await startRecording(made);
}
