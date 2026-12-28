// SPDX-License-Identifier: AGPL-3.0-or-later
// Vim keys in the editor (3.1, 10 Dec 2026, plan row #30; @replit/codemirror-vim, MIT). Off by default
// (Settings › Notes and files › Writing, prefs.vimMode). While on: the mode (Normal, Insert, Visual, Replace) shows in the
// status line, or in the bottom corner when the status line is off; :w saves the note as Ctrl+S does; and Esc in Insert
// or Visual mode goes to Vim (back to Normal) instead of closing the panel or page around the editor. In Normal mode
// Esc does what it always did.

import { closeCompletion, completionStatus } from '@codemirror/autocomplete';
import { getCM, Vim, vim } from '@replit/codemirror-vim';
import { Prec, type Extension } from '@codemirror/state';
import { EditorView, ViewPlugin } from '@codemirror/view';
import { useSyncExternalStore } from 'react';

export type VimModeName = 'normal' | 'insert' | 'visual' | 'replace';

let current: VimModeName | null = null;
const subs = new Set<() => void>();
function publish(mode: VimModeName | null): void {
  if (mode === current) return;
  current = mode;
  for (const s of subs) s();
}

/** The mode of the Vim editor with focus (null when none has it). */
export function useVimMode(): VimModeName | null {
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    () => current,
  );
}

/** The words the status line shows for a mode. */
export const vimModeWords = (mode: VimModeName): string =>
  ({
    normal: 'Normal',
    insert: 'Insert',
    visual: 'Visual',
    replace: 'Replace',
  })[mode];

const modeOf = (raw: unknown): VimModeName => {
  const m = String(raw ?? 'normal');
  return m.startsWith('insert') ? 'insert' : m.startsWith('visual') ? 'visual' : m.startsWith('replace') ? 'replace' : 'normal';
};

/** How :w saves (App.tsx sets it to the Save command, so the two never differ). */
let saveNow: (() => void) | null = null;
export function setVimSave(fn: () => void): void {
  saveNow = fn;
}

let defined = false;
function defineCommands(): void {
  if (defined) return;
  defined = true;
  Vim.defineEx('write', 'w', (_cm: unknown, params?: { argString?: string }) => vimWrite(params));
  Vim.defineEx('update', 'up', (_cm: unknown, params?: { argString?: string }) => vimWrite(params));
}

/** :w and :up save this note, and only bare: `:w backup` saved the note and said nothing, while the person expected a
 *  copy named backup (3.1 round 5). Anything after it is turned down, in Vim's own red line, and nothing is saved. */
export function vimWrite(params?: { argString?: string }): void {
  if ((params?.argString ?? '').trim()) throw new Error(':w saves this note as it is. A name after it isn’t used here: nothing was saved.');
  saveNow?.();
}

/** The editor whose words have the keys (the typing area itself): never its panels (find, the : line) or anything
 *  else inside the editor's frame, which keep their own Esc (3.1 round 5). */
export function typingEditor(target: EventTarget | null): Element | null {
  const t = target as { closest?(sel: string): Element | null } | null;
  if (!t || typeof t.closest !== 'function') return null;
  if (!t.closest('.cm-content') || t.closest('.cm-panels') || t.closest('.cm-vim-panel')) return null;
  return t.closest('.cm-editor');
}

/** Whether Vim should take this Esc (Insert, Visual, Replace, or keys half-typed), and the editor's Vim if so. */
function vimTakesEscape(target: EventTarget | null): { cm: NonNullable<ReturnType<typeof getCM>>; view: EditorView } | null {
  const el = typingEditor(target);
  if (!el) return null;
  const view = EditorView.findFromDOM(el as HTMLElement);
  const cm = view ? getCM(view) : null;
  const st = cm?.state?.vim as
    | {
        insertMode?: boolean;
        visualMode?: boolean;
        mode?: string;
        inputState?: { keyBuffer?: unknown[]; operator?: unknown };
      }
    | undefined;
  if (!cm || !st || !view) return null;
  const pending = !!st.inputState && ((st.inputState.keyBuffer?.length ?? 0) > 0 || !!st.inputState.operator);
  return st.insertMode || st.visualMode || modeOf(st.mode) === 'replace' || pending ? { cm, view } : null;
}

let guarded = false;
/** One listener for the whole window, first in line (window, capture): an Esc meant for Vim never reaches the panels'
 *  own Esc. Installed when this file loads, before any panel's Esc listener (round 5: installed on the first Vim
 *  editor, it could come after a panel's and lose the Esc to it). An open suggestion list takes the Esc first and
 *  closes, as without Vim; the typing stays in Insert. */
function guardEscape(): void {
  if (guarded || typeof window === 'undefined') return;
  guarded = true;
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const hit = vimTakesEscape(e.target);
      if (!hit) return;
      e.preventDefault();
      if (completionStatus(hit.view.state) === 'active') {
        e.stopImmediatePropagation();
        closeCompletion(hit.view);
        return;
      }
      e.stopImmediatePropagation();
      Vim.handleKey(hit.cm, '<Esc>', 'user');
    },
    true,
  );
}
guardEscape();

const reporter = ViewPlugin.fromClass(
  class {
    private readonly cm: ReturnType<typeof getCM>;
    mode: VimModeName = 'normal';
    private readonly onMode = (e: { mode?: string }) => {
      this.mode = modeOf(e.mode);
      if (this.view.hasFocus) publish(this.mode);
    };
    constructor(private readonly view: EditorView) {
      this.cm = getCM(view);
      this.cm?.on('vim-mode-change', this.onMode);
      if (view.hasFocus) publish(this.mode);
    }
    destroy(): void {
      this.cm?.off('vim-mode-change', this.onMode);
      if (this.view.hasFocus) publish(null);
    }
  },
  {
    eventHandlers: {
      focus() {
        publish(this.mode);
      },
      blur() {
        publish(null);
      },
    },
  },
);

/** The editor's Vim keys: first in line among the keymaps (CodeMirror's own keys answer only what Vim leaves). */
export function vimExtension(on: boolean): Extension {
  if (!on) return [];
  defineCommands();
  guardEscape();
  return [Prec.highest(vim({ status: false })), reporter];
}
