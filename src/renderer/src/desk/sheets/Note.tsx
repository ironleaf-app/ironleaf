// A note on its sheet: its name, its tools (note/Toolbar.tsx), its facts, then the words. Select words for the bar over them,
// type / for anything that can be put in, take a paragraph by its handle. What the assistant would write stands in
// pencil until it is kept.

import { outOfTab } from '../../parts/make/readTabs';
import { NoteParts, NoteSays, NoteUnder } from '../../parts/note';
import type { NotePlace } from '../../parts/types';
import { createPortal } from 'react-dom';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EditorView } from '@codemirror/view';
import { blockOf, matchesHeading } from '../../../../shared/blocks';
import { isoDay } from '../../../../shared/days';
import { DOCS_FOLDER, isDocNote } from '../../../../shared/doc-file';
import { propsReadable, readProps } from '../../../../shared/frontmatter';
import { factsInWords } from '../../../../shared/inline-fields';
import { setTableLineCell, tableLineCell } from '../../../../shared/layouts';
import { displayTitle } from '../../../../shared/markdown';
import { withSpeakerNames } from '../../../../shared/meeting-speakers';
import { isMeetingNote } from '../../../../shared/meetings';
import { isFreePage } from '../../../../shared/notebooks';
import { fieldRows, isMeetingNote as isMeetingPageNote, meetingPeople, mentionedPeople, personPages, readType, stripTitleHeading } from '../../../../shared/note-page';
import { typeOfNote } from '../../../../shared/note-types';
import { dailyPageTitle, dailyTitleWords, hidesFirstLine, noteKindOf, retitleRepeatLine, stripRepeatHeading } from '../../../../shared/notes-list';
import { friendlyPeriodLine, periodStubTitle, weekSpan } from '../../../../shared/periodic';
import { paperBox } from '../../../../shared/paper';
import { isPrivatePath } from '../../../../shared/private';
import { isProjectProps } from '../../../../shared/project-file';
import { tickRepeatingIn, untickRepeatingIn } from '../../../../shared/task-plan';
import { setTaskBox } from '../../../../shared/tasks';
import { setNoteProp } from '../../../../shared/views';
import { Here } from './note/Here';
import { Under } from './note/Under';
import { DocFactsLine } from '../../components/DocFacts';
import type { MenuItem } from '../../components/Menu';
import { openMenu } from '../../components/Menu';
import { NoteFields } from '../../components/NoteFields';
import { NoteFoot } from '../../components/NoteFoot';
import { NotePageTop } from '../../components/NotePageTop';
import { PageConnections } from '../../components/PageConnections';
import { PublishedMark } from '../../components/PublishedMark';
import { ReadingView } from '../../components/ReadingView';
import { unifiedShareMenuItems } from '../../components/ShareButton';
import { ShareLinkDialog } from '../../components/ShareLinkDialog';
import { useTeamEditor } from '../../components/teams/TeamEntry';
import { TemplateLegend } from '../../components/TemplateLegend';
import { Comments } from './note/Comments';
import { MindMap } from './note/MindMap';
import { headerFor } from '../../editor/tabCache';
import { freeOn } from '../../editor/freeDesk';
import { typingIn } from '../../editor/onPage';
import { refreshPreview } from '../../editor/live-preview';
import { NoteEditor } from '../../editor/NoteEditor';
import { setNoteProp as setPropInEditor } from '../../editor/formatBar';
import { Toolbar, Words } from './note/Toolbar';
import { noteFootFor } from '../../editor/noteFoot';
import type { EditorHost } from '../../editor/setup';
import { dictate, editorTarget } from '../../lib/dictation';
import { errorMessage } from '../../lib/errors';
import { noteFontCss } from '../../lib/noteFont';
import { pageOf, paperOf } from '../../state/paper';
import { FirstTop, paperStyle, usePageEnds } from './note/OnPaper';
import { resolveNote } from '../../lib/resolve';
import * as A from '../../state/actions';
import { readLiveNote, useLiveAccessRemoved, useLiveActivity, useLiveReadOnly } from '../../state/biz-live';
import { docs, isMovedTo } from '../../state/docs';
import { editorFor, onReveal, setWorkspace, takeReveal } from '../../state/layout';
import { noteMenu } from '../../state/menus';
import { openModal } from '../../state/modals';
import { getNoteTypes, openTypePage } from '../../state/noteTypes';
import { usePerson } from '../../state/person';
import { getState, prefs, savePrefs, showError, toast, useApp, usePrefs } from '../../state/store';
import { reviewSuggestions } from '../../state/suggestions';
import * as W from '../../state/workspace';
import { ClientParts } from './note/Client';
import { DocHead } from '../../views/DocHead';
import { noteEditorHost } from '../../views/note/editorHost';
import { DayFoot, DayHead } from './note/Day';
import { SaveNoticeBar } from '../../views/SaveNoticeBar';
import { SuggestionBar } from '../../views/SuggestionBar';
import { ViewHeader } from '../../views/ViewHeader';
import { VoiceStrip } from './note/Voice';
import { Doors } from '../kit/doors';
import { Btn, None, Tool, Wait } from '../kit/parts';
import { useNotebookAt } from '../../state/notebooks';
import { Day } from '../notebook/Day';
import { MeetingHead } from './meeting/Head';
import { useMeetingNote } from './meeting/note';
import { asRead } from './meeting/say';
import { NoteSound } from './meeting/Player';
import { Transcript } from './meeting/Transcript';
import { Edge } from './note/Edge';
import { Past } from './note/Past';
import { LeftOut } from './notebook/LeftOut';
import { Project } from './projects/Project';
import { saidTitle } from '../work/notes';

const SAID = ['created', 'parent'];

/** A dated head without its stamp ("2026-11-05 Supplier call" → "Supplier call"): the file keeps its date,
 *  the head shows the words (5 Nov 2026, the plan: no raw ISO anywhere). Daily notes keep DailyHead. */
const ISO_HEAD = /^(\d{4})-(\d{2})-(\d{2})\s+(.+)$/;
const bareHead = (title: string) => {
  const m = ISO_HEAD.exec(title.trim());
  if (!m) return title;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? m[4] : title;
};
/** A renamed head with its stamp kept ("Supplier call" → "2026-11-05 Supplier call"): the date stays on the file. */
const keepHeadStamp = (title: string, next: string) => {
  const m = ISO_HEAD.exec(title.trim());
  return m && bareHead(title) !== title && !/^\d{4}-\d{2}-\d{2}\s+/.test(next.trim()) ? `${m[1]}-${m[2]}-${m[3]} ${next}` : next;
};

// The last note's words, kept across opens (t146, 9 Nov 2026): returning to a note re-read it over the
// bridge before the editor could mount. The same path at the same revision is the same words; the open
// below still runs and puts right anything that moved meanwhile. Typing keeps it live while mounted.
let keptText: { path: string; revision: number; text: string } | null = null;

/** From the title into the words (3.1 QA, 10 Dec 2026): the caret is put down again where it stands, so the editor's
 *  rule that a caret never rests in the hidden title line moves it past (a renamed note's caret otherwise sat at the
 *  very top, inside that hidden line, and the words typed next went into it). */
function focusBodyStart(tabId: string, tries = 0): void {
  const ed = editorFor(tabId);
  const view = ed?.view();
  // A page just made can have its name before its words are there: they get the keys as soon as they are, unless
  // something else has taken them since.
  if (!view && tries < 90) {
    requestAnimationFrame(() => (document.activeElement === document.body || document.activeElement?.matches('.d-ahead')) && focusBodyStart(tabId, tries + 1));
    return;
  }
  if (view) view.dispatch({ selection: { anchor: view.state.selection.main.head } });
  ed?.focus();
}

function Title({ path, full, canEdit, autoFocus, onDone }: { path: string; full: string; canEdit: boolean; autoFocus: boolean; onDone(): void }) {
  const [value, setValue] = useState(() => bareHead(full));
  const ref = useRef<HTMLTextAreaElement>(null);
  const cancelled = useRef(false);
  useEffect(() => setValue(bareHead(full)), [path, full]);
  // A new page can still be hidden for a moment as it opens (its parts loading), and focus given to a hidden title is
  // lost (4.0): wait for it to show, a few frames at most, then give it the keys.
  useEffect(() => {
    if (!autoFocus) return;
    let frame = 0;
    let tries = 0;
    const give = () => {
      const el = ref.current;
      if (!el) return;
      if (el.offsetParent === null && tries++ < 120) {
        frame = requestAnimationFrame(give);
        return;
      }
      el.focus();
      el.select();
      A.takeTitleFocus(path);
    };
    give();
    return () => cancelAnimationFrame(frame);
  }, [autoFocus, path]);
  // A note whose name lives in its `title:` (a meeting's colon, a copy number on the file) is renamed there, with
  // Undo; the file keeps its safe name. Any other note is renamed as a file, as before.
  const stored = full !== A.titleOf(path);
  const commit = async () => {
    const next = value.replace(/\s+/g, ' ').trim();
    const shown = bareHead(full);
    if (!next || next === shown) {
      setValue(shown);
      return;
    }
    if (stored) {
      const current = docs.text(path);
      if (current === undefined) {
        setValue(shown);
        return;
      }
      const made = setNoteProp(current, 'title', keepHeadStamp(full, next));
      if (made === current) {
        setValue(shown);
        return;
      }
      docs.update(path, made, 'rename');
      setValue(next);
      toast(`Renamed to “${next}”.`, {
        label: 'Undo',
        run: () => {
          if (docs.text(path) !== made) {
            toast('The note changed since, so nothing was undone.');
            return;
          }
          docs.update(path, current, 'undo-rename');
          setValue(shown);
          toast('Undone.');
        },
      });
      return;
    }
    if (/[\\/:*?"<>|]/.test(next)) {
      toast('A note’s name can’t have \\ / : * ? " < > or |.');
      setValue(shown);
      return;
    }
    const name = keepHeadStamp(A.titleOf(path), next);
    // The hidden first heading follows the name (3.1 QA, 10 Dec 2026), saved before the move so the file moves with it.
    const before = docs.text(path);
    const retitled = before === undefined ? before : retitleRepeatLine(before, A.titleOf(path), name);
    if (before !== undefined && retitled !== undefined && retitled !== before) {
      docs.update(path, retitled, 'rename');
      await docs.flush(path);
    }
    const moved = await A.renamePath(path, name);
    if (!moved) {
      setValue(shown);
      if (before !== undefined && retitled !== before && docs.text(path) === retitled) docs.update(path, before, 'undo-rename');
    }
  };
  return (
    <h1><textarea
      ref={ref}
      className="d-title n-title"
      aria-label="Name of this note"
      value={value}
      rows={1}
      spellCheck={false}
      readOnly={!canEdit}
      onChange={(e) => {
        cancelled.current = false;
        setValue(e.target.value.replace(/\n/g, ''));
      }}
      onBlur={() => {
        if (cancelled.current) {
          cancelled.current = false;
          return;
        }
        void commit();
      }}
      onKeyDown={(e) => {
        // Into the words at once (3.1 QA, 10 Dec 2026): the move to the editor saves the name (on leaving the box),
        // so words typed straight after Enter go into the note, never into a box about to be reset by the rename.
        // The box is left here, not by the editor taking focus: in Reading mode there is no editor, so Enter saved
        // nothing and an Escape's "keep the old name" stayed armed and threw away the next rename (3.1 round 5).
        if (e.key === 'Enter' || e.key === 'ArrowDown') {
          e.preventDefault();
          e.currentTarget.blur();
          onDone();
        }
        if (e.key === 'Escape') {
          // Escape keeps the old name: leaving the box no longer saves the words typed in it.
          cancelled.current = true;
          setValue(bareHead(full));
          e.currentTarget.blur();
          cancelled.current = false;
          onDone();
        }
      }}
    /></h1>
  );
}


let again = 0;
/** The page a note is on: the same page while the note is only renamed or moved, so what is on it stays. */
function usePage(tabId: string, path: string) {
  const [page, setPage] = useState(() => ({ path, id: path, header: headerFor(tabId, path) }));
  if (page.path === path) return page;
  // A page made under the name another had until now is not that one: two new pages in a row are both "Untitled" at first.
  const next = isMovedTo(page.path, path) ? { ...page, path } : { path, id: page.id === path ? `${path}\n${++again}` : path, header: headerFor(tabId, path) };
  setPage(next);
  return next;
}

export function NoteSheet({ tab, focused }: { tab: W.TabState; focused: boolean }) {
  const path = tab.path!;
  const page = usePage(tab.id, path);
  const prefsNow = usePrefs();
  const isProject = useApp((s) => isProjectProps(s.byPath.get(path)?.props));
  const noteFont = useApp((s) => s.byPath.get(path)?.props?.font);
  const noteSize = useApp((s) => s.byPath.get(path)?.props?.['text size']);
  const { theme, look, lookChanges } = prefsNow;
  const isDoc = useApp((s) => isDocNote(path, s.byPath.get(path)?.props, DOCS_FOLDER));
  const isPrivate = isPrivatePath(path);
  const noteEntry = useApp((s) => s.byPath.get(path));
  const allNotes = useApp((s) => s.notes);
  const isDaily = useMemo(() => {
    const title = noteEntry?.title ?? A.titleOf(path);
    const typeId = noteEntry ? typeOfNote({ path, props: noteEntry.props }, getNoteTypes(), prefsNow.templatesFolder) : null;
    return noteKindOf({ path, title, typeId, props: noteEntry?.props }) === 'daily';
  }, [path, noteEntry, prefsNow.templatesFolder]);
  const dailyWords = isDaily ? dailyPageTitle(A.titleOf(path)) || dailyTitleWords(A.titleOf(path)) : '';
  const writable = useTeamEditor(path);
  const liveReadOnly = useLiveReadOnly(path);
  const accessRemoved = useLiveAccessRemoved(path);
  const canEdit = useApp((s) => s.canEdit) && writable && !liveReadOnly && !accessRemoved;
  const mode = !writable || liveReadOnly || accessRemoved ? 'reading' : tab.mode === 'page' && !isProject ? prefsNow.defaultMode : (tab.mode ?? prefsNow.defaultMode);
  const [loadedNote, setLoadedNote] = useState<{ page: string; text: string } | null>(() => (keptText && keptText.path === path && keptText.revision === getState().revision ? { page: page.id, text: keptText.text } : null));
  const text = loadedNote?.page === page.id ? loadedNote.text : null;
  const noteOpened = text !== null;
  const hasUnreadChange = useLiveActivity().unread.includes(path);
  useEffect(() => {
    if (focused && noteOpened && hasUnreadChange) readLiveNote(path);
  }, [focused, noteOpened, hasUnreadChange, path]);
  // A week, month or year note shows its friendly first heading ("Week 50, 2026") as its name, once.
  const periodHead = text !== null ? (friendlyPeriodLine(text, A.titleOf(path))?.head ?? null) : null;
  const pageTitle = periodHead ?? noteEntry?.title ?? A.titleOf(path);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [addKey, setAddKey] = useState(0);
  const [shareLinkOpen, setShareLinkOpen] = useState(false);
  const [past, setPast] = useState(false);
  const [facts, setFacts] = useState(false);
  const [dictateSaid, setDictateSaid] = useState<string | null>(null);
  useEffect(() => {
    setAddKey(0);
    setShareLinkOpen(false);
    setPast(false);
    setFacts(false);
  }, [page.id]);
  const meeting = useMeetingNote(path, mode === 'source' ? null : text, canEdit);
  const { header } = page;
  const inBook = !!useNotebookAt(path);
  // One mounting of this note's page: the kept editor state is shared across mountings, and a return starts fresh.
  const mount = useMemo(() => ({}), []);
  // Read on render, used up only when the title has the keys: a new note's page can be drawn more than once as it opens.
  const titleFocus = useMemo(() => A.hasTitleFocus(path), [path]);
  const readingScroll = useRef<HTMLDivElement>(null);
  const noteMainRef = useRef<HTMLDivElement>(null);
  // Pane-scoped comment-thread jump (tab.navParams.threadId): opens the comments panel and focuses that thread.
  const navThreadId = tab.navParams?.threadId;
  const navNonce = tab.navParams?.nonce;
  useEffect(() => {
    if (!navThreadId || isPrivate) return;
    let alive = true;
    void import('../../state/comments').then((c) => {
      if (!alive) return;
      c.openCommentsPanel(path, navThreadId);
      void c.loadComments(path).then((data) => {
        if (!alive) return;
        if (data.threads.some((t) => t.id === navThreadId && t.resolved)) c.setShowResolved(true);
      });
    });
    return () => {
      alive = false;
    };
  }, [path, navThreadId, navNonce, isPrivate]);

  // The name the open words are held under now: a rename moves it, and letting go must let go of this note.
  const held = useRef(path);
  useEffect(() => {
    if (keptText?.path === held.current && isMovedTo(held.current, path)) keptText = { ...keptText, path };
    held.current = path;
  }, [path]);
  // The note's text for the title, properties, Reading mode and the outline (shared with the editor).
  useEffect(() => {
    let alive = true;
    let acquired = false;
    let unsubscribe = () => {};
    const r0 = getState().revision;
    // The kept words stand until the open below confirms them; another note starts unopened, as before.
    if (!keptText || keptText.path !== path || keptText.revision !== r0) setLoadedNote(null);
    setFailed(null);
    void docs
      .acquire(path)
      .then((t) => {
        if (!alive) {
          docs.release(path);
          return;
        }
        acquired = true;
        if (getState().revision === r0) keptText = { path, revision: r0, text: t };
        setLoadedNote({ page: page.id, text: t });
        // Coalesced (fnv3 F25): the editor is the source of truth while typing, so the page around it
        // re-reads the text at most a few times a second instead of on every keystroke.
        let pending: string | null = null;
        let frame = 0;
        unsubscribe = docs.subscribe(path, (next) => {
          if (keptText && keptText.path === held.current) keptText.text = next;
          pending = next;
          if (frame) return;
          frame = requestAnimationFrame(() => {
            frame = 0;
            if (pending !== null) {
              setLoadedNote({ page: page.id, text: pending });
              pending = null;
            }
          });
        });
        const keepUnsubscribe = unsubscribe;
        unsubscribe = () => { if (frame) cancelAnimationFrame(frame); keepUnsubscribe(); };
      })
      .catch((err: unknown) => {
        // Why it wouldn't open, in plain words (F7: too big says so itself); the way back stays below.
        if (alive) setFailed(errorMessage(err));
      });
    return () => {
      alive = false;
      unsubscribe();
      if (acquired) docs.release(held.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a page, not a name
  }, [page.id, attempt]);

  useEffect(() => {
    const onAdd = (e: Event) => {
      if ((e as CustomEvent).detail !== tab.id || !canEdit) return;
      if (mode !== 'live') setWorkspace((ws) => W.updateTab(ws, tab.id, { mode: 'live' }));
      setAddKey((k) => k + 1);
    };
    const onField = (e: Event) => {
      if ((e as CustomEvent).detail === path && canEdit) setAddKey((k) => k + 1);
    };
    window.addEventListener('nv-add-property', onAdd);
    window.addEventListener('nv-add-field', onField);
    return () => {
      window.removeEventListener('nv-add-property', onAdd);
      window.removeEventListener('nv-add-field', onField);
    };
  }, [tab.id, path, canEdit, mode]);

  /** A change from the title area or properties: through the editor when it is open (so Ctrl+Z undoes it). */
  const applyText = useCallback(
    (next: string) => {
      const view = editorFor(tab.id)?.view();
      if (view) {
        const current = view.state.doc.toString();
        let start = 0;
        while (start < current.length && start < next.length && current[start] === next[start]) start++;
        let endA = current.length;
        let endB = next.length;
        while (endA > start && endB > start && current[endA - 1] === next[endB - 1]) {
          endA--;
          endB--;
        }
        view.dispatch({ changes: { from: start, to: endA, insert: next.slice(start, endB) }, userEvent: 'input.properties' });
      } else docs.update(path, next, 'properties');
    },
    [path, tab.id],
  );

  const openLink = useCallback((target: string, newTab: boolean) => void A.openLink(target, path, newTab ? 'tab' : 'current'), [path]);
  // A tag opens its page (3.1 links, #16): everything carrying it. Ctrl or Cmd opens it in a new tab.
  const openTag = useCallback((tag: string) => A.openTag(tag, A.whereNow()), []);

  // One editor host for every note (10.0 papercuts: the daily note the same everywhere): the tab and the day's
  // note on Today open links, tags, pictures and files the same way.
  const callbacks = useMemo<Omit<EditorHost, 'path' | 'version' | 'onChange'>>(() => noteEditorHost(path), [path]);

  const toggleTask = useCallback(
    (line: number) => {
      const current = docs.text(path);
      if (current === undefined || !canEdit) return;
      const lines = current.split('\n');
      const l = lines[line];
      if (l === undefined) return;
      // 3.1 (9 Dec 2026): a repeating task (🔁) ticked writes its next one above it (src/shared/task-plan.ts).
      const rolled = /^\s*(?:[-*+]|\d+[.)])\s+\[ \]/.test(l) && l.includes('🔁') ? tickRepeatingIn(lines, line, isoDay(new Date())) : null;
      if (rolled) return docs.update(path, rolled.lines.join('\n'), 'reading');
      // Its tick taken back (3.1 review): the next one written above goes again, as Today's and Tasks' Undo does.
      const back = l.includes('🔁') ? untickRepeatingIn(lines, line) : null;
      if (back) return docs.update(path, back.lines.join('\n'), 'reading');
      // Only the box moves; the words, owner and date stay as written (src/shared/tasks.ts setTaskBox).
      const next = setTaskBox(l, /^\s*(?:[-*+]|\d+[.)])\s+\[ \]/.test(l));
      if (next === l) return;
      lines[line] = next;
      docs.update(path, lines.join('\n'), 'reading');
    },
    [path, canEdit],
  );

  /** A Reading table cell's words as written, for its field (null when the cell has no source line to write). */
  const readTableCell = useCallback(
    (line: number, col: number): string | null => {
      if (!canEdit) return null;
      const current = docs.text(path);
      if (current === undefined) return null;
      const l = current.split('\n')[line];
      return l === undefined ? null : tableLineCell(l, col);
    },
    [path, canEdit],
  );

  /** A Reading table cell saved: spliced into its source line (pipes and padding kept), said once, with Undo. */
  const saveTableCell = useCallback(
    (line: number, col: number, value: string): boolean => {
      const current = docs.text(path);
      if (current === undefined || !canEdit) return false;
      const lines = current.split('\n');
      const l = lines[line];
      if (l === undefined || tableLineCell(l, col) === null) {
        showError(new Error('That cell cannot be changed here.'));
        return false;
      }
      lines[line] = setTableLineCell(l, col, value);
      const next = lines.join('\n');
      if (next === current) return true;
      // The column and row as the table names them, for the message ("Changed Status of Stalls.").
      let start = line;
      while (start > 0 && tableLineCell(lines[start - 1] ?? '', 0) !== null) start--;
      const head = tableLineCell(lines[start] ?? '', col) || 'the table';
      const name = tableLineCell(lines[line] ?? '', 0);
      docs.update(path, next, 'reading-table');
      toast(value.trim() ? `Changed ${head} of ${name || 'the row'}.` : `Emptied ${head} of ${name || 'the row'}.`, {
        label: 'Undo',
        run: () => {
          if (docs.text(path) !== next) toast('The note changed since, so nothing was undone.');
          else docs.update(path, current, 'reading-table-undo');
        },
      });
      return true;
    },
    [path, canEdit],
  );

  // The editor places the doc's head under its title; it is drawn again when the note becomes (or stops being) a doc.
  useEffect(() => {
    editorFor(tab.id)?.view()?.dispatch({ effects: refreshPreview.of(null) });
  }, [isDoc, tab.id, text === null]);
  const jumpLive = (line: number) => {
    const view = editorFor(tab.id)?.view();
    if (!view) return;
    const laid = freeOn(view);
    if (laid) return laid.show(line);
    const l = view.state.doc.line(Math.min(Math.max(line + 1, 1), view.state.doc.lines));
    view.dispatch({ effects: EditorView.scrollIntoView(l.from, { y: 'start', yMargin: 28 }) });
    // Lines not drawn yet are guessed at: once they are measured, once more so it lands exactly.
    requestAnimationFrame(() => requestAnimationFrame(() => view.dispatch({ effects: EditorView.scrollIntoView(l.from, { y: 'start', yMargin: 28 }) })));
  };
  /** To a line: in the editor, or the drawn line in Reading. */
  const jumpTo = useCallback(
    (line: number) => {
      if (mode === 'reading') outOfTab(readingScroll.current?.querySelector(`[data-line="${line}"]`))?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      else jumpLive(line);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, tab.id],
  );
  const readingTarget = useCallback((fragment: string) => {
    const box = readingScroll.current;
    if (!box) return null;
    const heading = [...box.querySelectorAll('h1, h2, h3, h4, h5, h6')].find((el) => matchesHeading(el.textContent ?? '', fragment));
    if (heading) return heading;
    const block = text && blockOf(text, fragment);
    return block ? box.querySelector(`[data-line="${block.line}"]`) : null;
  }, [text]);
  // A link to a named section goes there in Reading too (a5 doors, 6 Nov 2026: the tab keeps its mode, so a
  // heading link followed while reading opened in Reading and sat at the top — only the editor took its
  // reveal). A line lands on its drawn line, as the context rail's jumps do; at once, not gliding in.
  const jumpRevealReading = useCallback(() => {
    const box = readingScroll.current;
    if (!box) return;
    const where = takeReveal(path);
    if (!where) return;
    requestAnimationFrame(() => {
      if (readingScroll.current !== box) return;
      if (where.heading) {
        outOfTab(readingTarget(where.heading))?.scrollIntoView({ block: 'start' });
      } else if (where.line !== undefined) {
        outOfTab(box.querySelector(`[data-line="${where.line}"]`))?.scrollIntoView({ block: 'start' });
      }
    });
  }, [path, readingTarget]);
  useEffect(() => {
    if (mode === 'reading' && text !== null) jumpRevealReading();
  }, [mode, text, path, jumpRevealReading]);
  useEffect(() => {
    if (mode !== 'reading') return;
    // A section asked for in the note already open (a link to its own heading): gone to now, as the editor is.
    return onReveal((p) => {
      if (p === path) jumpRevealReading();
    });
  }, [mode, path, jumpRevealReading]);
  // Reading mode: a doc's Changes heading and what follows it are marked, to read as a quiet dated list.
  useEffect(() => {
    if (!isDoc || mode !== 'reading') return;
    const id = requestAnimationFrame(() => {
      const body = readingScroll.current?.querySelector('.reading-body');
      if (!body) return;
      let inChanges = false;
      for (const el of [...body.children]) {
        if (el.tagName === 'H2' || el.tagName === 'H1') inChanges = /^(changes|change log|changelog|history)$/i.test(el.textContent?.trim() ?? '');
        el.classList.toggle('doc-changes-head', inChanges && el.tagName === 'H2');
        el.classList.toggle('doc-changes', inChanges && el.tagName !== 'H2');
      }
    });
    return () => cancelAnimationFrame(id);
  }, [isDoc, mode, text]);

  const templatesFolder = prefsNow.templatesFolder?.trim() ?? '';
  const isTemplate = !!templatesFolder && (path === templatesFolder || path.startsWith(`${templatesFolder}/`));
  const foot = text !== null && <div className="n-foot"><LeftOut path={path} /><Under path={path} canEdit={canEdit} />{isTemplate && <TemplateLegend />}{meeting && <Transcript m={meeting} />}{dailyWords && <DayFoot title={A.titleOf(path)} />}<NoteFoot path={path} onOpen={(p, line, newTab) => A.openPath(p, { line, where: newTab ? 'tab' : 'current' })} /></div>;
  // A note whose words start with a heading that only repeats its name keeps the heading in the file; the page hides it.
  const headShown = bareHead(A.titleOf(path));
  const hideFirst = text !== null && (hidesFirstLine(text, A.titleOf(path)) || hidesFirstLine(text, headShown));
  // Properties that can't be read are always said, whether or not they are shown: their lines stand in the note.
  const legible = useMemo(() => text === null || propsReadable(text), [text]);
  // The day it was begun stands under a notebook page's name, and what it is under in the list beside it.
  const said = inBook && !meeting ? SAID : undefined;
  const hasFacts = useMemo(() => {
    if (text === null) return false;
    return fieldRows(readProps(text), [], { said }).some((r) => r.show !== 'add') || factsInWords(text).length > 0;
  }, [text, said]);
  const hasPageConnections = useMemo(() => {
    if (isPrivate || !noteEntry) return false;
    const kind = readType(noteEntry.props);
    if (kind === 'person') {
      const open = allNotes.filter((n) => !isPrivatePath(n.path));
      const res = personPages(path, open, (target, from) => resolveNote(target, from));
      return res.meetings.length > 0 || res.projects.length > 0;
    }
    if (isMeetingPageNote(noteEntry)) {
      const listed = new Set(
        [...meetingPeople(noteEntry.props), ...mentionedPeople(noteEntry.props)].map(
          (p) => resolveNote(p.target, path) ?? p.target.toLowerCase(),
        ),
      );
      return noteEntry.links.some((l) => {
        const p = resolveNote(l.target, path);
        return !!p && !listed.has(p) && readType(allNotes.find((n) => n.path === p)?.props) === 'person';
      });
    }
    return false;
  }, [isPrivate, noteEntry, allNotes, path]);

  const docType = String(noteEntry?.props?.type ?? '').trim().toLowerCase();
  const docKind = docType === 'contract' ? 'Contract' : docType === 'quote' ? 'Quote' : docType === 'order' ? 'Order' : 'Note';
  const editable = canEdit && mode !== 'reading';
  const plain = mode !== 'source' && !isProject;
  const free = useMemo(() => plain && text !== null && isFreePage(readProps(text) as Record<string, unknown>), [plain, text]);
  const access = accessRemoved ? 'Your access to this shared space was removed. Live editing has closed.' : !writable ? 'This shared space is read only on this PC. Ask a team admin for edit access.' : '';
  const paper = useMemo(() => (text === null || mode === 'source' || isProject || free ? null : paperOf(readProps(text) as Record<string, unknown>)), [text, mode, isProject, free, prefsNow.paper]);
  const size = typeof noteSize === 'number' && noteSize >= 10 && noteSize <= 40 ? noteSize : prefsNow.fontSize;
  const face = noteFontCss(noteFont);
  // The pages are found again when what they are drawn in changes.
  const dress = JSON.stringify([theme, look, lookChanges, size, face, prefsNow.strictBreaks]);
  const pageCount = usePageEnds(tab.id, path, text, paper, mode === 'live' && !past, dress);
  const name = dailyWords ? (
    <DayHead title={A.titleOf(path)} />
  ) : periodStubTitle(A.titleOf(path)) ? (
    <><h1 className="d-title n-title">{periodHead ?? saidTitle(A.titleOf(path))}</h1>{weekSpan(A.titleOf(path)) && <p className="d-lede">{weekSpan(A.titleOf(path))}.</p>}</>
  ) : (
    (prefsNow.inlineTitle || !!paper) && !(isDoc && mode === 'source') && <Title path={path} full={displayTitle(path, (noteEntry?.props ?? {}) as Record<string, unknown>)} canEdit={canEdit} autoFocus={titleFocus && focused} onDone={() => focusBodyStart(tab.id)} />
  );
  const day = inBook && !dailyWords && !meeting && !isDoc && mode !== 'source' && <Day path={path} />;
  const facing = text !== null && (
    <div className="n-head" data-doc={isDoc || undefined}>
      {access && <p className="n-access" role="status">{access}</p>}
      {mode !== 'source' && <NotePageTop path={path} text={text} canEdit={editable} onChange={applyText} />}
      {!paper && name}
      {!paper && day}
      {isDoc && mode !== 'source' && <DocHead path={path} text={text} canEdit={editable} withTitle={false} railOpen onChangeText={applyText} onJump={(line) => jumpTo(line)} onTag={openTag} />}
      <Here path={path} />
      {mode !== 'source' && (addKey > 0 || !legible || (meeting ? facts : prefsNow.propertiesShow === 'shown' && hasFacts)) && (
        <NoteFields path={path} text={text} readOnly={!editable} onChange={applyText} onOpenTag={openTag} onOpenLink={openLink} addKey={addKey} said={said} onSource={() => setWorkspace((ws) => W.updateTab(ws, tab.id, { mode: 'source' }))} />
      )}
      {plain && !isDoc && <DocFactsLine path={path} text={text} kind={docKind} canEdit={editable} showWhenPlain={docKind !== 'Note'} onChangeText={applyText} />}
      {mode !== 'source' && hasPageConnections && <PageConnections path={path} onOpen={(p, newTab) => A.openPath(p, { where: newTab ? 'tab' : 'current' })} onOpenLink={openLink} />}
      {meeting && <MeetingHead key={page.id} m={meeting} tabId={tab.id} live={mode === 'live'} onFacts={() => setFacts((f) => !f)} />}
      {plain && !isDoc && !isPrivate && (
        <ClientParts path={path} text={text} canEdit={editable} onChange={applyText} />
      )}
    </div>
  );
  // On paper, what is known about the note lies on the desk above its first page, and its name is the first thing on it.
  const head = !paper ? facing : mode === 'reading' ? facing : text !== null && (
    <>
      <div className="paper-over">{facing}</div>
      <FirstTop paper={paper} count={pageCount} title={pageTitle} />
      <div className="n-head paper-on">{name}{day}</div>
    </>
  );
  const me = usePerson();
  const readingText = useMemo(
    () => {
      if (mode !== 'reading' || text === null) return '';
      // 3.2: the friendly title strips the body's friendly heading, so Reading shows it once.
      const title = periodHead ?? A.titleOf(path);
      // Keep the source line anchors used by links, checkboxes and editable table cells.
      const body = isDoc
        ? text.replace(/^((?:---\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n)?\s*)#[ \t]+[^\r\n]*/, '$1')
        : isDaily && dailyWords
          ? stripRepeatHeading(text, title, true)
          : stripTitleHeading(stripTitleHeading(text, title, true), headShown, true);
      const cleaned = isMeetingNote(path, noteEntry?.props ?? {}) ? asRead(body) : body;
      return withSpeakerNames(cleaned, me ?? undefined);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, text, isDoc, isDaily, dailyWords, path, headShown, me, periodHead],
  );

  const speak = () => {
    const editor = editorFor(tab.id);
    if (editor) void dictate(editorTarget(typingIn(() => editor.view()), () => editor.focus()), setDictateSaid, undefined, isPrivate ? { windowsOnly: true } : undefined);
  };
  const toggleRead = () => setWorkspace((ws) => W.updateTab(ws, tab.id, { mode: mode === 'reading' ? (prefs().defaultMode === 'reading' ? 'live' : prefs().defaultMode) : 'reading' }));
  const publish: MenuItem = { label: 'Publish as a website…', icon: 'globe', run: () => openModal({ kind: 'publish', source: { kind: 'page', path } }) };
  const writing = mode !== 'reading' && canEdit && !past && text !== null;

  // The parts of version 10 (src/renderer/src/parts): each draws only what it has for this note.
  const place: NotePlace | null = text === null || isProject || mode === 'page' ? null : { path, tabId: tab.id, title: pageTitle, text, mode, canEdit, isPrivate, onPaper: !!paper, free, within: noteMainRef, jump: jumpTo, change: applyText };
  if (mode === 'page')
    return (
      <>
        {access && <p className="n-access" role="status">{access}</p>}
        <Project path={path} tab={tab} />
      </>
    );
  return (
    <article className="n-sheet" data-mode={mode} style={{ ['--note-size' as string]: `${size}px`, ...(face ? { ['--prose' as string]: face } : {}) }}>
      <ViewHeader tab={tab} hideCrumb={inBook} menu={() => [...(writing ? [{ label: prefsNow.toolbar ? 'Hide the toolbar' : 'Show the toolbar', icon: 'text' as const, run: () => void savePrefs({ toolbar: !prefsNow.toolbar }) }] : []), { label: 'Earlier versions', icon: 'history', run: () => setPast(true) }, { separator: true }, ...noteMenu(tab)]} title={pageTitle} hideName={mode !== 'source' && (!!dailyWords || prefsNow.inlineTitle)}>
        {isPrivate && <span className="n-private" title="Encrypted, and opened only here: not by search, the map, the assistant or any other app">Private</span>}
        {dictateSaid && (
          <button type="button" className="d-news" data-live data-tone="late" title="Press to stop" onClick={speak}>
            <i /> {dictateSaid}
          </button>
        )}
        {writing && prefsNow.wordCount && <Words tab={tab.id} />}
        {place && !past && <NoteParts slot="Head" at={place} />}
        {!isPrivate && <Doors path={path} />}
        {!isPrivate && <Tool icon="history" name="Earlier versions" aria-pressed={past} onClick={() => setPast((p) => !p)} />}
        <Tool icon={mode === 'reading' ? 'pencil' : 'book'} name={mode === 'reading' ? 'Write (Ctrl+E)' : 'Read (Ctrl+E)'} onClick={toggleRead} />
        {!isPrivate && <Tool icon="share" name="Share" onClick={(e) => openMenu(e.currentTarget, unifiedShareMenuItems(path, { publish, onShareLink: () => setShareLinkOpen(true) }))} />}
      </ViewHeader>
      {writing && prefsNow.toolbar && <Toolbar tab={tab.id} free={free} onPaper={!!paper} setNote={(key, value) => { const at = editorFor(tab.id)?.view(); if (at) setPropInEditor(at, key, value); }} />}
      {!isPrivate && <SuggestionBar path={path} reading={mode === 'reading'} canEdit={canEdit} onReview={() => void reviewSuggestions(path)} />}
      <SaveNoticeBar path={path} tabId={tab.id} />
      {!isPrivate && <PublishedMark path={path} />}
      {place && !past && <NoteParts slot="Above" at={place} />}
      {place && !past && <NoteSays at={place} />}
      <div className="n-body">
        <div ref={noteMainRef} className="n-page" data-wide={!prefsNow.readableWidth || undefined} data-free={(free && !past) || undefined} data-hide-first={hideFirst || undefined} data-paper={paper && !past ? (paperBox(paper).w > 900 ? 'wide' : 'tall') : undefined} style={past ? undefined : paperStyle(paper)}>
          {past && text !== null ? (
            <Past path={path} title={pageTitle} now={text} canEdit={canEdit} onPut={applyText} onClose={() => setPast(false)} />
          ) : (
            <>
              {text === null ? (
                failed ? (
                  <div className="d-page">
                    <None title="This note couldn’t be opened" act={<><Btn kind="main" onClick={() => setAttempt((a) => a + 1)}>Try again</Btn><Btn kind="quiet" onClick={() => openTypePage('note')}>Go to Notes</Btn></>}>{failed}</None>
                  </div>
                ) : (
                  <Wait lines={6} />
                )
              ) : mode === 'reading' ? (
                <ReadingView text={readingText} path={path} header={head} footer={foot} onOpenLink={openLink} onOpenTag={openTag} onToggleTask={canEdit ? toggleTask : undefined} onEditTableCell={canEdit ? readTableCell : undefined} onSaveTableCell={canEdit ? saveTableCell : undefined} scrollRef={readingScroll} className="d-scroll" free={free} pages={paper ? { of: { ...pageOf(path, text, paper), text: readingText }, dress } : null} />
              ) : (
                <>
                  <NoteEditor key={page.id} tabId={tab.id} path={path} page={page.id} mode={mode === 'source' ? 'source' : free ? 'free' : 'live'} header={header} mount={mount} canEdit={canEdit} focusOnOpen={focused && !titleFocus} callbacks={callbacks} />
                  {head && createPortal(head, header)}
                  {foot && createPortal(foot, noteFootFor(tab.id))}
                </>
              )}
              {!isPrivate && <VoiceStrip path={path} />}
              {text !== null && !isPrivate && !isProject && mode !== 'source' && <NoteSound path={path} text={text} meeting={meeting} page={noteMainRef} />}
              {place && <NoteParts slot="Over" at={place} />}
              {text !== null && mode !== 'source' && <Edge text={text} path={path} title={pageTitle} within={noteMainRef} reading={mode === 'reading'} onJump={jumpTo} />}
            </>
          )}
        </div>
        {text !== null && !isPrivate && !past && <><Comments path={path} /><MindMap tabId={tab.id} path={path} title={pageTitle} onJump={jumpTo} /></>}
      </div>
      {place && !past && <NoteUnder at={place} />}
      {shareLinkOpen && !isPrivate && <ShareLinkDialog path={path} title={pageTitle} markdown={text ?? ''} onClose={() => setShareLinkOpen(false)} />}
    </article>
  );
}
