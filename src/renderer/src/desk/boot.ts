// Starting up, and staying in step: the vault opened, its lock, files changing on disk, settings, a word from outside
// the window, and everything saved before the window closes.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { VaultInfo, VaultLockView } from '../../../shared/types';
import { setVimSave } from '../editor/vimMode';
import { errorMessage } from '../lib/errors';
import { startIronleafAi } from '../lib/ironleafAi';
import { setLineBreaks } from '../lib/markdownRender';
import { matchHotkey } from '../lib/hotkeys';
import { SETTINGS_REVEAL } from '../lib/settingsSearch';
import { useSnippets } from '../lib/snippets';
import { wear } from '../lib/wear';
import { updateWindowButtons, watchWindowButtons } from '../lib/windowButtons';
import * as A from '../state/actions';
import { bookmarksRenamed, loadBookmarks } from '../state/bookmarks';
import { chatLibrary } from '../state/chat';
import { alsoKeys, available, commandContext, COMMANDS, hotkeyOf, runCommand } from '../state/commands';
import { resetComments } from '../state/comments';
import { docs } from '../state/docs';
import { POPOUT } from '../lib/popout';
import { openStartPage } from '../state/dashState';
import { getWorkspace, loadWorkspace, saveWorkspaceNow, setWorkspace } from '../state/layout';
import { looseSaves } from '../state/looseSaves';
import { openModal, requestSearch } from '../state/modals';
import { noteMoved } from '../state/noteEvents';
import { loadNoteTypes } from '../state/noteTypes';
import { loadPropBook } from '../state/propBook';
import { pendingNav } from '../state/pending-nav';
import { installRuleAppend } from '../state/ruleAppend';
import { getState, loadFiles, loadNotes, loadNotesFast, loadSettings, setState, showError, toast, useApp, usePrefs } from '../state/store';
import { startSuggestions } from '../state/suggestions';
import * as W from '../state/workspace';
import { onePress } from './press';
import { showWhole } from './whole';
import { takeDropped } from '../parts/send/dropped';

const api = window.nv;
// Vim's :w is the Save command itself.
setVimSave(() => runCommand('save'));

const saveEverything = async () => {
  await docs.flush();
  await looseSaves.flushAll();
  await saveWorkspaceNow();
  // A meeting still recording: its sound waiting in memory goes to disk first.
  await import('../state/recorder').then((m) => m.flushForClose()).catch(() => undefined);
};

export interface Boot {
  booting: boolean;
  failed: string | null;
  setFailed(words: string | null): void;
  lock: VaultLockView;
  /** The person said "just let me read": the notice is put away. */
  lockQuiet: boolean;
  readOnly(): void;
  openLibrary(info: VaultInfo | null): Promise<void>;
  deferNav(run: () => void): void;
}

export function useBoot(): Boot {
  const [booting, setBooting] = useState(true);
  const [failed, setFailed] = useState<string | null>(null);
  const [lock, setLock] = useState<VaultLockView>({ mode: 'write', words: null, otherApp: null });
  const [lockQuiet, setLockQuiet] = useState(false);

  const openLibrary = useCallback(async (info: VaultInfo | null) => {
    // Anywhere asked for while the vault loads waits for its notes (state/pending-nav.ts).
    pendingNav.begin();
    try {
      // The same notes again keep their open documents: the editors showing them stay mounted. Another vault starts clean.
      const same = !!info && getState().vault?.path === info.path;
      if (same) {
        await saveWorkspaceNow();
        await docs.reopened();
      } else {
        await docs.reset();
        resetComments();
      }
      setState({ vault: info });
      chatLibrary(info?.path ?? null);
      if (!info) return;
      // The desk stays as it lies when the same notes open again: what was pressed meanwhile, and the way back, are kept.
      await Promise.all([loadNotesFast(), loadFiles(), same || loadWorkspace(), loadBookmarks(), loadNoteTypes(), loadPropBook()]);
      setLockQuiet(false);
      void api.vaultLock.status().then((view) => view && setLock(view)).catch(() => {});
      const known = new Set(getState().files.map((f) => f.rel));
      setWorkspace((w) => W.removed(w, (p) => known.has(p) || docs.holds(p)));
      if (!same && !POPOUT) await openStartPage();
    } finally {
      pendingNav.end();
    }
  }, []);
  const deferNav = useCallback((run: () => void) => pendingNav.defer(run), []);

  useEffect(() => showWhole(), []);
  useEffect(() => onePress(), []);

  useEffect(() => {
    startSuggestions();
    void (async () => {
      try {
        await loadSettings();
        const info = await api.vault.current();
        if (info) await openLibrary(info);
      } catch (err) {
        setFailed(errorMessage(err));
      } finally {
        setBooting(false);
        pendingNav.started();
      }
    })();

    let changed = new Set<string>();
    let settle: ReturnType<typeof setTimeout> | undefined;
    installRuleAppend();
    startIronleafAi();
    const off = [
      api.on.vaultOpened((info) => void openLibrary(info)),
      api.on.vaultLockChanged((view) => {
        if (view) setLock(view);
        setLockQuiet(false);
      }),
      api.on.vaultChanged(({ paths, moves }) => {
        for (const p of paths) changed.add(p);
        // Moves the window did not start (a repair, a tidy, an agent): open documents, sheets, the bookmarks and the
        // recorder follow them at once, with unsaved words kept, before the file list is read again.
        if (moves?.length) {
          for (const pair of moves) for (const p of pair) changed.add(p);
          void (async () => {
            for (const [from, to] of moves) {
              await docs.renamed(from, to);
              setWorkspace((w) => W.renamed(w, from, to));
              bookmarksRenamed(from, to);
              noteMoved(from, to);
            }
          })();
        }
        clearTimeout(settle);
        settle = setTimeout(() => {
          const batch = [...changed];
          changed = new Set();
          void loadNotes();
          void docs.changedOnDisk(batch);
        }, 120);
      }),
      api.on.filesChanged(() => {
        void (async () => {
          await loadFiles();
          const listed = () => {
            const known = new Set(getState().files.map((f) => f.rel));
            return { stranded: docs.stranded(known), left: W.removed(getWorkspace(), (p) => known.has(p) || docs.holds(p)) };
          };
          const first = listed();
          if (!first.stranded.length && first.left === getWorkspace()) return;
          // A page is never put away on one reading: a list read while a note was being renamed has neither name in it.
          await new Promise((ends) => setTimeout(ends, 400));
          await loadFiles();
          const now = listed();
          // A note whose file has gone, with words only this window holds, stays: its banner offers to bring it back.
          for (const p of now.stranded) docs.markMissing(p);
          setWorkspace(() => now.left);
        })().catch(showError);
      }),
      api.on.noteShow((p) => deferNav(() => A.openPath(p, { reuse: true }))),
      api.on.noteReveal((w) => deferNav(() => A.openAtLine(w.path, w.line))),
      api.on.vaultOpenPlace((t) => deferNav(() => A.openPlace(t.place, t.folder || '', 'fresh', t.newNote === true))),
      api.on.vaultOpenSettings((t) => deferNav(() => A.openSettingsTab(t.section, 'current', t.row))),
      api.on.modelsChanged(() => void loadSettings()),
      api.on.settingsChanged((next) => setState({ settings: next })),
      api.on.agentsShow((section, row) => {
        if (section === 'teams') return A.openTeam(row === 'Join a team' ? 'join' : row === 'Start a team' ? 'start' : undefined);
        const door = section && !row ? SETTINGS_REVEAL[section] : undefined;
        openModal({ kind: 'settings', section: section ?? 'agents', row: row ?? door?.row });
      }),
      // Closing waits for this: everything saved, then the window may go.
      api.app.onCloseRequest(() => void saveEverything().finally(() => api.app.closeReady())),
    ];
    const onUnload = () => void saveEverything();
    // Leaving the window saves what it holds: a note open here and in another window never starts there from old words.
    const onLeave = () => void docs.flush();
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('blur', onLeave);
    return () => {
      clearTimeout(settle);
      for (const stop of off) stop?.();
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('blur', onLeave);
    };
  }, [openLibrary, deferNav]);

  const readOnly = useCallback(() => {
    setLockQuiet(true);
    void api.vaultLock.readOnly().then((view) => view && setLock(view)).catch(() => {});
  }, []);
  return { booting, failed, setFailed, lock, lockQuiet, readOnly, openLibrary, deferNav };
}

const hex = (color: string): string => {
  const m = /(\d+)[, ]+(\d+)[, ]+(\d+)/.exec(color);
  return m ? `#${[m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('')}` : color.trim();
};

/** Light or dark, the size of everything, the person's own fonts, and Windows' buttons in the desk's own colours. */
export function useLook(): void {
  const prefs = usePrefs();
  const vault = useApp((s) => s.vault?.path ?? null);
  useSnippets(prefs.snippets, prefs.snippetsOkHere, vault);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const root = document.documentElement;
    const chrome = () => {
      updateWindowButtons({ platform: api.window.platform, zoom: prefs.zoom });
      const style = getComputedStyle(root);
      const band = document.querySelector('.d-band');
      void api.window.chrome({ background: hex(style.getPropertyValue('--desk')), symbols: hex(style.getPropertyValue('--desk-ink-2')), height: band ? Math.round(band.getBoundingClientRect().height) : 38 }).catch(() => {});
    };
    const apply = () => {
      const { look, lookChanges, looks } = prefs;
      wear({ look: { look, lookChanges, looks }, dark: prefs.theme === 'dark' || (prefs.theme === 'system' && media.matches), fonts: { head: prefs.uiFont, prose: prefs.textFont, mono: prefs.codeFont } });
      root.style.setProperty('--note-size', `${prefs.fontSize + 1.5}px`);
      setLineBreaks(!prefs.strictBreaks);
      void api.window.zoom(prefs.zoom).catch(() => {});
      requestAnimationFrame(chrome);
    };
    apply();
    media.addEventListener('change', apply);
    let timer = 0;
    const later = () => {
      clearTimeout(timer);
      timer = window.setTimeout(chrome, 150);
    };
    window.addEventListener('resize', later);
    const stop = watchWindowButtons(later);
    return () => {
      clearTimeout(timer);
      stop();
      media.removeEventListener('change', apply);
      window.removeEventListener('resize', later);
    };
  }, [prefs.theme, prefs.look, prefs.lookChanges, prefs.looks, prefs.zoom, prefs.fontSize, prefs.uiFont, prefs.textFont, prefs.codeFont, prefs.strictBreaks]);
}

/** Every command's keys, from anywhere in the window (Settings › Keys changes them). */
export function useKeys(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!getState().vault || document.querySelector('.keys-recording')) return;
      const at = e.target as Element | null;
      // A question on the desk has the keys until it is answered.
      if (document.querySelector('dialog[open], .overlay')) return;
      if (!e.ctrlKey && !e.metaKey && !e.altKey && at?.closest?.('[data-own-keys]')) return;
      // A date or a card keeps Alt with the arrows, which move it; Ctrl+Alt still goes back and forward.
      if (e.altKey && !e.ctrlKey && !e.metaKey && /^Arrow(Left|Right)$/.test(e.key) && at?.matches?.('[data-movable]')) return;
      const inEditor = !!document.activeElement?.closest('.cm-editor');
      const ownZoom = !!at?.closest?.('[data-own-zoom]') && !at.closest('.cm-editor, input, textarea, [contenteditable="true"]');
      for (const cmd of COMMANDS) {
        const combo = hotkeyOf(cmd);
        const main = !!combo && matchHotkey(e, combo);
        const also = !main && alsoKeys(cmd).some((k) => matchHotkey(e, k) && !COMMANDS.some((c) => c !== cmd && hotkeyOf(c) === k));
        if (!main && !also) continue;
        if ((ownZoom && cmd.id.startsWith('zoom-')) || (cmd.editor && !inEditor)) continue;
        const ctx = commandContext();
        if (!available(cmd, ctx)) continue;
        e.preventDefault();
        e.stopPropagation();
        void Promise.resolve(cmd.run(ctx)).catch(showError);
        return;
      }
    };
    window.addEventListener('keydown', onKey, true);
    // A canvas with the keys keeps Ctrl with plus, minus and 0 for its own zoom: the main side is told when one has them.
    let own = false;
    const onFocus = () => {
      const here = document.activeElement;
      const next = !!here?.closest?.('[data-own-zoom]') && !here.closest('.cm-editor, input, textarea, [contenteditable="true"]');
      if (next === own) return;
      own = next;
      void api.window.ownZoom(next).catch(() => {});
    };
    const onOut = () => requestAnimationFrame(onFocus);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', onOut);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', onOut);
    };
  }, []);
}

/** A link, "Open with", File › Open file, or Markdown files dropped on the window. */
export function useOutside(deferNav: Boot['deferNav']): void {
  const taken = useRef(false);
  useEffect(() => {
    const take = () =>
      void api.external.take().then((items) => {
        for (const item of items) {
          if (item.kind === 'search') deferNav(() => requestSearch(item.query));
          else if (item.kind === 'loose') deferNav(() => A.openLoose({ kind: 'loose', file: item.file }));
          else toast(item.words);
        }
      }).catch(showError);
    if (!taken.current) take();
    taken.current = true;
    const offItems = api.on.externalItems(take);
    const offPick = api.on.loosePick(() => void A.pickLooseFiles());
    const OWN = '.cm-editor, .canvas-surface, .canvas-view, .nvd-view, [data-own-drop]';
    const onOver = (e: DragEvent) => {
      if (e.defaultPrevented || !e.dataTransfer?.types.includes('Files') || (e.target as Element | null)?.closest?.(OWN)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    };
    const onDrop = (e: DragEvent) => {
      if (e.defaultPrevented || !e.dataTransfer?.files.length || (e.target as Element | null)?.closest?.(OWN)) return;
      const files = [...e.dataTransfer.files].filter((f) => /\.(md|markdown|mdown|mkd)$/i.test(f.name));
      if (!files.length) return;
      e.preventDefault();
      for (const f of files) {
        const p = api.files.pathOf(f);
        if (p) void api.loose.open(p).then((opened) => A.openLoose(opened)).catch(showError);
      }
    };
    window.addEventListener('dragover', onOver);
    window.addEventListener('drop', onDrop);
    const offAnswers = takeDropped();
    return () => {
      offAnswers();
      offItems();
      offPick();
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('drop', onDrop);
    };
  }, [deferNav]);
}
