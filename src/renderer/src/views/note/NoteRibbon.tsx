// SPDX-License-Identifier: AGPL-3.0-or-later
// Enterprise OneNote-inspired Formatting & Insert Ribbon for NoteView.
// Runs directly on the active CodeMirror EditorView via editor/commands.ts without stealing focus,
// follows the active Look & Accent everywhere, and folds cleanly to one compact button when hidden.

import { useState } from 'react';
import type { EditorView } from '@codemirror/view';
import { Icon } from '../../components/Icon';
import {
  cycleTask,
  insertCallout,
  insertLink,
  insertTable,
  setHeading,
  setHighlight,
  toggleBullet,
  toggleMark,
  toggleNumbered,
  toggleQuote,
} from '../../editor/commands';
import { layOutInColumns } from '../../editor/columns';
import { insertSketch } from '../../editor/sketchBlock';
import { makeSyncedBlock } from '../../editor/syncedBlocks';

const STORAGE_KEY = 'nv.noteRibbon.collapsed';

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function NoteRibbon({
  getView,
  wikilinks,
  onDictate,
  dictating,
}: {
  getView: () => EditorView | null;
  wikilinks: boolean;
  onDictate?: () => void;
  dictating?: boolean;
}) {
  const [collapsed, setCollapsed] = useState(readCollapsed);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
      } catch {
        /* ignore storage failures */
      }
      return next;
    });
  };

  const run = (fn: (v: EditorView) => unknown) => {
    const view = getView();
    if (!view) return;
    void fn(view);
    view.focus();
  };

  const keepFocus = (e: React.MouseEvent) => e.preventDefault();

  if (collapsed) {
    return (
      <div className="nv-note-ribbon is-collapsed" role="toolbar" aria-label="Note formatting toolbar">
        <button
          type="button"
          className="nv-ribbon-btn is-pill"
          title="Show formatting toolbar"
          onMouseDown={keepFocus}
          onClick={toggleCollapsed}
        >
          <Icon name="chevronDown" size={13} />
          <span>Toolbar</span>
        </button>
      </div>
    );
  }

  return (
    <div className="nv-note-ribbon" role="toolbar" aria-label="Note formatting toolbar">
      <div className="nv-ribbon-group" role="group" aria-label="Headings and text style">
        <button type="button" className="nv-ribbon-btn" title="Heading 1" aria-label="Heading 1" onMouseDown={keepFocus} onClick={() => run((v) => setHeading(v, 1))}>
          H1
        </button>
        <button type="button" className="nv-ribbon-btn" title="Heading 2" aria-label="Heading 2" onMouseDown={keepFocus} onClick={() => run((v) => setHeading(v, 2))}>
          H2
        </button>
        <button type="button" className="nv-ribbon-btn" title="Heading 3" aria-label="Heading 3" onMouseDown={keepFocus} onClick={() => run((v) => setHeading(v, 3))}>
          H3
        </button>
        <button type="button" className="nv-ribbon-btn" title="Bold (Ctrl+B)" aria-label="Bold" onMouseDown={keepFocus} onClick={() => run((v) => toggleMark(v, '**'))}>
          <Icon name="bold" size={14} />
        </button>
        <button type="button" className="nv-ribbon-btn" title="Italic (Ctrl+I)" aria-label="Italic" onMouseDown={keepFocus} onClick={() => run((v) => toggleMark(v, '*'))}>
          <Icon name="italic" size={14} />
        </button>
        <button type="button" className="nv-ribbon-btn" title="Highlight" aria-label="Highlight" onMouseDown={keepFocus} onClick={() => run((v) => setHighlight(v, 'yellow'))}>
          <Icon name="highlight" size={14} />
        </button>
        <button type="button" className="nv-ribbon-btn" title="Inline code" aria-label="Inline code" onMouseDown={keepFocus} onClick={() => run((v) => toggleMark(v, '`'))}>
          <Icon name="code" size={14} />
        </button>
        <button type="button" className="nv-ribbon-btn" title="Quote" aria-label="Quote" onMouseDown={keepFocus} onClick={() => run((v) => toggleQuote(v))}>
          <Icon name="quote" size={14} />
        </button>
      </div>

      <span className="nv-ribbon-sep" aria-hidden="true" />

      <div className="nv-ribbon-group" role="group" aria-label="Lists and tasks">
        <button type="button" className="nv-ribbon-btn" title="Checklist item" aria-label="Checklist item" onMouseDown={keepFocus} onClick={() => run((v) => cycleTask(v))}>
          <Icon name="task" size={14} />
        </button>
        <button type="button" className="nv-ribbon-btn" title="Bullet list" aria-label="Bullet list" onMouseDown={keepFocus} onClick={() => run((v) => toggleBullet(v))}>
          <Icon name="list" size={14} />
        </button>
        <button type="button" className="nv-ribbon-btn" title="Numbered list" aria-label="Numbered list" onMouseDown={keepFocus} onClick={() => run((v) => toggleNumbered(v))}>
          <Icon name="numbered" size={14} />
        </button>
      </div>

      <span className="nv-ribbon-sep" aria-hidden="true" />

      <div className="nv-ribbon-group" role="group" aria-label="Insert blocks">
        <button type="button" className="nv-ribbon-btn is-pill" title="Link note" onMouseDown={keepFocus} onClick={() => run((v) => insertLink(v, wikilinks))}>
          <Icon name="link" size={14} />
          <span>Link</span>
        </button>
        <button type="button" className="nv-ribbon-btn is-pill" title="Insert table" onMouseDown={keepFocus} onClick={() => run((v) => insertTable(v, 3, 2))}>
          <Icon name="table" size={14} />
          <span>Table</span>
        </button>
        <button type="button" className="nv-ribbon-btn is-pill" title="Insert side-by-side columns" onMouseDown={keepFocus} onClick={() => run((v) => layOutInColumns(v, 2))}>
          <Icon name="splitRight" size={14} />
          <span>Columns</span>
        </button>
        <button type="button" className="nv-ribbon-btn is-pill" title="Make selection a synced block" onMouseDown={keepFocus} onClick={() => run((v) => makeSyncedBlock(v))}>
          <Icon name="copy" size={14} />
          <span>Synced</span>
        </button>
        <button type="button" className="nv-ribbon-btn is-pill" title="Insert inline stylus sketch" onMouseDown={keepFocus} onClick={() => run((v) => insertSketch(v))}>
          <Icon name="pencil" size={14} />
          <span>Ink</span>
        </button>
        <button type="button" className="nv-ribbon-btn is-pill" title="Insert callout box" onMouseDown={keepFocus} onClick={() => run((v) => insertCallout(v, 'note'))}>
          <Icon name="callout" size={14} />
          <span>Callout</span>
        </button>
      </div>

      <span className="nv-ribbon-spacer" aria-hidden="true" />

      <div className="nv-ribbon-group" role="group" aria-label="Toolbar actions">
        {onDictate && (
          <button
            type="button"
            className={`nv-ribbon-btn is-pill${dictating ? ' is-accent' : ''}`}
            title={dictating ? 'Stop dictating' : 'Dictate into this note'}
            aria-pressed={!!dictating}
            onMouseDown={keepFocus}
            onClick={onDictate}
          >
            <Icon name="mic" size={14} />
            <span>{dictating ? 'Listening' : 'Dictate'}</span>
          </button>
        )}
        <button
          type="button"
          className="nv-ribbon-btn"
          title="Hide formatting toolbar"
          aria-label="Hide formatting toolbar"
          onMouseDown={keepFocus}
          onClick={toggleCollapsed}
        >
          <Icon name="chevronUp" size={13} />
        </button>
      </div>
    </div>
  );
}
