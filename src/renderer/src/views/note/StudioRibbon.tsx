// SPDX-License-Identifier: AGPL-3.0-or-later
// Ironleaf 6.0 Studio 4-Tab Modern Command Ribbon (Write | Insert | Draw | AI & view).
// Compact, collapsible, 100% Look-harmonized, runs directly on the active CodeMirror EditorView
// without stealing focus, and wires live stylus ink directly into inline note sketches.

import { useState } from 'react';
import type { EditorView } from '@codemirror/view';
import type { NamedColour } from '../../../../shared/drawing';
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
import type { HighlightColour } from '../../lib/highlights';
import { layOutInColumns } from '../../editor/columns';
import {
  dispatchInlineSketchCmd,
  INLINE_INK_SWATCHES,
  INLINE_INK_WIDTHS,
  insertInlineSketch,
  type InlineInkTool,
} from '../../editor/sketchBlock';
import { makeSyncedBlock } from '../../editor/syncedBlocks';
import * as A from '../../state/actions';
import { showSide } from '../../state/fit';
import { setWorkspace } from '../../state/layout';
import { openMeetings } from '../../state/life';
import { openModal } from '../../state/modals';
import { openTemplates } from '../../state/templates';
import * as W from '../../state/workspace';

export type RibbonTabId = 'write' | 'insert' | 'draw' | 'ai';

const STORAGE_COLLAPSED = 'nv.studioRibbon.collapsed';
const STORAGE_TAB = 'nv.studioRibbon.tab';

const HIGHLIGHT_SWATCHES: { id: HighlightColour; label: string }[] = [
  { id: 'yellow', label: 'Yellow highlight' },
  { id: 'green', label: 'Green highlight' },
  { id: 'blue', label: 'Blue highlight' },
  { id: 'pink', label: 'Pink highlight' },
];

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(STORAGE_COLLAPSED) === '1';
  } catch {
    return false;
  }
}

function readTab(): RibbonTabId {
  try {
    const v = localStorage.getItem(STORAGE_TAB);
    if (v === 'write' || v === 'insert' || v === 'draw' || v === 'ai') return v;
  } catch {
    /* ignore */
  }
  return 'write';
}

export interface StudioRibbonProps {
  path: string;
  tabId: string;
  mode: 'live' | 'source' | 'reading' | 'page';
  canEdit: boolean;
  isPrivate: boolean;
  wikilinks: boolean;
  getView: () => EditorView | null;
  onDictate?: () => void;
  dictating?: boolean;
  onShareLink?: () => void;
  onToggleMode: () => void;
  onSwitchToEdit: () => void;
}

export function StudioRibbon({
  path,
  mode,
  canEdit,
  isPrivate,
  wikilinks,
  getView,
  onDictate,
  dictating,
  onShareLink,
  onToggleMode,
  onSwitchToEdit,
}: StudioRibbonProps) {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [activeTab, setActiveTab] = useState<RibbonTabId>(readTab);
  const [hlColour, setHlColour] = useState<HighlightColour>('yellow');
  const [inkTool, setInkTool] = useState<InlineInkTool>('pen');
  const [inkColour, setInkColour] = useState<NamedColour>('ink');
  const [inkWidth, setInkWidth] = useState<number>(4.5);

  const effectiveTab: RibbonTabId = mode === 'reading' ? 'ai' : activeTab;

  const chooseTab = (next: RibbonTabId) => {
    setActiveTab(next);
    try {
      localStorage.setItem(STORAGE_TAB, next);
    } catch {
      /* ignore */
    }
    if (collapsed) {
      setCollapsed(false);
      try {
        localStorage.setItem(STORAGE_COLLAPSED, '0');
      } catch {
        /* ignore */
      }
    }
    if (mode === 'reading' && next !== 'ai' && canEdit) {
      onSwitchToEdit();
    }
  };

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_COLLAPSED, next ? '1' : '0');
      } catch {
        /* ignore */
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

  const updateInk = (patch: { tool?: InlineInkTool; colour?: NamedColour; width?: number }) => {
    const nextTool = patch.tool ?? inkTool;
    const nextColour = patch.colour ?? inkColour;
    const nextWidth = patch.width ?? inkWidth;
    if (patch.tool) setInkTool(patch.tool);
    if (patch.colour) setInkColour(patch.colour);
    if (typeof patch.width === 'number') setInkWidth(patch.width);
    dispatchInlineSketchCmd({ action: 'config', tool: nextTool, colour: nextColour, width: nextWidth });
  };

  const folder = A.folderOf(path);

  return (
    <div className={`nv-studio-ribbon${collapsed ? ' is-collapsed' : ''}`} role="region" aria-label="Note command ribbon">
      <div className="nv-srb-head">
        <div className="nv-srb-tabs" role="tablist" aria-label="Ribbon tabs">
          {canEdit && (
            <>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveTab === 'write'}
                className={`nv-srb-tab${effectiveTab === 'write' ? ' is-active' : ''}`}
                onMouseDown={keepFocus}
                onClick={() => chooseTab('write')}
              >
                Write
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveTab === 'insert'}
                className={`nv-srb-tab${effectiveTab === 'insert' ? ' is-active' : ''}`}
                onMouseDown={keepFocus}
                onClick={() => chooseTab('insert')}
              >
                Insert
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveTab === 'draw'}
                className={`nv-srb-tab${effectiveTab === 'draw' ? ' is-active' : ''}`}
                onMouseDown={keepFocus}
                onClick={() => chooseTab('draw')}
              >
                <span>Draw</span>
                <span className="nv-srb-dot" aria-hidden="true" />
              </button>
            </>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={effectiveTab === 'ai'}
            className={`nv-srb-tab${effectiveTab === 'ai' ? ' is-active' : ''}`}
            onMouseDown={keepFocus}
            onClick={() => chooseTab('ai')}
          >
            AI &amp; view
          </button>
        </div>

        <div className="nv-srb-meta">
          <span className="nv-srb-status">{isPrivate ? 'Encrypted private note' : 'Plain Markdown'}</span>
          <button
            type="button"
            className="nv-srb-collapse"
            title={collapsed ? 'Show ribbon' : 'Hide ribbon'}
            onMouseDown={keepFocus}
            onClick={toggleCollapsed}
          >
            <span>{collapsed ? 'Show ribbon' : 'Hide ribbon'}</span>
            <Icon name={collapsed ? 'chevronDown' : 'chevronUp'} size={12} />
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="nv-srb-bar" role="toolbar" aria-label={`${effectiveTab} tools`}>
          {effectiveTab === 'write' && canEdit && (
            <>
              <div className="nv-srb-group" role="group" aria-label="Headings">
                <button type="button" className="nv-srb-tool is-strong" title="Heading 1" aria-label="Heading 1" onMouseDown={keepFocus} onClick={() => run((v) => setHeading(v, 1))}>
                  H1
                </button>
                <button type="button" className="nv-srb-tool is-strong" title="Heading 2" aria-label="Heading 2" onMouseDown={keepFocus} onClick={() => run((v) => setHeading(v, 2))}>
                  H2
                </button>
                <button type="button" className="nv-srb-tool is-strong" title="Heading 3" aria-label="Heading 3" onMouseDown={keepFocus} onClick={() => run((v) => setHeading(v, 3))}>
                  H3
                </button>
              </div>
              <span className="nv-srb-sep" aria-hidden="true" />
              <div className="nv-srb-group" role="group" aria-label="Text formatting">
                <button type="button" className="nv-srb-tool" title="Bold (Ctrl+B)" aria-label="Bold" onMouseDown={keepFocus} onClick={() => run((v) => toggleMark(v, '**'))}>
                  <Icon name="bold" size={14} />
                </button>
                <button type="button" className="nv-srb-tool" title="Italic (Ctrl+I)" aria-label="Italic" onMouseDown={keepFocus} onClick={() => run((v) => toggleMark(v, '*'))}>
                  <Icon name="italic" size={14} />
                </button>
                <button type="button" className="nv-srb-tool" title="Highlight" aria-label="Highlight" onMouseDown={keepFocus} onClick={() => run((v) => setHighlight(v, hlColour))}>
                  <Icon name="highlight" size={14} />
                  <span>Highlight</span>
                </button>
                <div className="nv-srb-swatches" role="group" aria-label="Highlight colour">
                  {HIGHLIGHT_SWATCHES.map((sw) => (
                    <button
                      key={sw.id}
                      type="button"
                      className={`nv-srb-swatch is-hl-${sw.id}${hlColour === sw.id ? ' is-on' : ''}`}
                      title={sw.label}
                      aria-label={sw.label}
                      aria-pressed={hlColour === sw.id}
                      onMouseDown={keepFocus}
                      onClick={() => {
                        setHlColour(sw.id);
                        run((v) => setHighlight(v, sw.id));
                      }}
                    />
                  ))}
                </div>
                <button type="button" className="nv-srb-tool" title="Inline code" aria-label="Inline code" onMouseDown={keepFocus} onClick={() => run((v) => toggleMark(v, '`'))}>
                  <Icon name="code" size={14} />
                </button>
                <button type="button" className="nv-srb-tool" title="Quote" aria-label="Quote" onMouseDown={keepFocus} onClick={() => run((v) => toggleQuote(v))}>
                  <Icon name="quote" size={14} />
                </button>
              </div>
              <span className="nv-srb-sep" aria-hidden="true" />
              <div className="nv-srb-group" role="group" aria-label="Lists and callouts">
                <button type="button" className="nv-srb-tool" title="Checklist item" onMouseDown={keepFocus} onClick={() => run((v) => cycleTask(v))}>
                  <Icon name="task" size={14} />
                  <span>Checklist</span>
                </button>
                <button type="button" className="nv-srb-tool" title="Bullet list" aria-label="Bullet list" onMouseDown={keepFocus} onClick={() => run((v) => toggleBullet(v))}>
                  <Icon name="list" size={14} />
                </button>
                <button type="button" className="nv-srb-tool" title="Numbered list" aria-label="Numbered list" onMouseDown={keepFocus} onClick={() => run((v) => toggleNumbered(v))}>
                  <Icon name="numbered" size={14} />
                </button>
                <button type="button" className="nv-srb-tool" title="Insert callout box" onMouseDown={keepFocus} onClick={() => run((v) => insertCallout(v, 'note'))}>
                  <Icon name="callout" size={14} />
                  <span>Callout</span>
                </button>
              </div>
              {onDictate && (
                <>
                  <span className="nv-srb-spacer" aria-hidden="true" />
                  <button
                    type="button"
                    className={`nv-srb-tool${dictating ? ' is-on' : ''}`}
                    title={dictating ? 'Stop dictating' : 'Dictate into this note'}
                    aria-pressed={!!dictating}
                    onMouseDown={keepFocus}
                    onClick={onDictate}
                  >
                    <Icon name="mic" size={14} />
                    <span>{dictating ? 'Listening' : 'Dictate'}</span>
                  </button>
                </>
              )}
            </>
          )}

          {effectiveTab === 'insert' && canEdit && (
            <>
              <div className="nv-srb-group" role="group" aria-label="Layout blocks">
                <button type="button" className="nv-srb-tool" title="Insert 2 side-by-side editable columns" onMouseDown={keepFocus} onClick={() => run((v) => layOutInColumns(v, 2))}>
                  <Icon name="splitRight" size={14} />
                  <span>2 columns</span>
                </button>
                <button type="button" className="nv-srb-tool" title="Turn selection into a live synced block" onMouseDown={keepFocus} onClick={() => run((v) => makeSyncedBlock(v))}>
                  <Icon name="copy" size={14} />
                  <span>Synced block</span>
                </button>
                <button type="button" className="nv-srb-tool" title="Insert table" onMouseDown={keepFocus} onClick={() => run((v) => insertTable(v, 3, 2))}>
                  <Icon name="table" size={14} />
                  <span>Table</span>
                </button>
                <button type="button" className="nv-srb-tool" title="Insert callout box" onMouseDown={keepFocus} onClick={() => run((v) => insertCallout(v, 'note'))}>
                  <Icon name="callout" size={14} />
                  <span>Callout</span>
                </button>
              </div>
              <span className="nv-srb-sep" aria-hidden="true" />
              <div className="nv-srb-group" role="group" aria-label="Links, ink and files">
                <button type="button" className="nv-srb-tool" title="Link another note" onMouseDown={keepFocus} onClick={() => run((v) => insertLink(v, wikilinks))}>
                  <Icon name="link" size={14} />
                  <span>Link note</span>
                </button>
                <button
                  type="button"
                  className="nv-srb-tool"
                  title="Insert inline stylus ink canvas right inside this note"
                  onMouseDown={keepFocus}
                  onClick={() => run((v) => insertInlineSketch(v, { tool: inkTool, colour: inkColour, width: inkWidth }))}
                >
                  <Icon name="pencil" size={14} />
                  <span>Ink sketch</span>
                </button>
                <button type="button" className="nv-srb-tool" title="Start from a template" onMouseDown={keepFocus} onClick={() => openTemplates()}>
                  <Icon name="template" size={14} />
                  <span>Template</span>
                </button>
                <button type="button" className="nv-srb-tool" title="Open Meetings and recorder" onMouseDown={keepFocus} onClick={() => openMeetings()}>
                  <Icon name="calendar" size={14} />
                  <span>Meeting</span>
                </button>
              </div>
            </>
          )}

          {effectiveTab === 'draw' && canEdit && (
            <>
              <div className="nv-srb-group" role="group" aria-label="Stylus tool">
                {(['pen', 'highlighter', 'eraser'] as const).map((tool) => (
                  <button
                    key={tool}
                    type="button"
                    className={`nv-srb-tool${inkTool === tool ? ' is-on' : ''}`}
                    aria-pressed={inkTool === tool}
                    onMouseDown={keepFocus}
                    onClick={() => updateInk({ tool })}
                  >
                    <Icon name={tool === 'highlighter' ? 'highlight' : tool === 'eraser' ? 'trash' : 'pencil'} size={14} />
                    <span>{tool === 'pen' ? 'Pen' : tool === 'highlighter' ? 'Highlighter' : 'Eraser'}</span>
                  </button>
                ))}
              </div>
              <span className="nv-srb-sep" aria-hidden="true" />
              <div className="nv-srb-swatches" role="group" aria-label="Ink colour">
                {INLINE_INK_SWATCHES.map((sw) => (
                  <button
                    key={sw.colour}
                    type="button"
                    className={`nv-srb-swatch is-ink-${sw.colour}${inkColour === sw.colour ? ' is-on' : ''}`}
                    title={sw.label}
                    aria-label={sw.label}
                    aria-pressed={inkColour === sw.colour}
                    onMouseDown={keepFocus}
                    onClick={() => updateInk({ colour: sw.colour, tool: inkTool === 'eraser' ? 'pen' : inkTool })}
                  />
                ))}
              </div>
              <span className="nv-srb-sep" aria-hidden="true" />
              <div className="nv-srb-group" role="group" aria-label="Stroke width">
                {INLINE_INK_WIDTHS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    className={`nv-srb-tool is-compact${inkWidth === w.width ? ' is-on' : ''}`}
                    aria-pressed={inkWidth === w.width}
                    onMouseDown={keepFocus}
                    onClick={() => updateInk({ width: w.width })}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
              <span className="nv-srb-sep" aria-hidden="true" />
              <div className="nv-srb-group" role="group" aria-label="Drawing actions">
                <button
                  type="button"
                  className="nv-srb-tool is-accent"
                  title="Start drawing right inside this note with pen or touch"
                  onMouseDown={keepFocus}
                  onClick={() => run((v) => insertInlineSketch(v, { tool: inkTool, colour: inkColour, width: inkWidth }))}
                >
                  <Icon name="pencil" size={14} />
                  <span>Draw inline</span>
                </button>
                <button
                  type="button"
                  className="nv-srb-tool"
                  title="Open a full-page drawing canvas"
                  onMouseDown={keepFocus}
                  onClick={() => void A.newDrawing()}
                >
                  <Icon name="canvas" size={14} />
                  <span>Full canvas</span>
                </button>
                <button
                  type="button"
                  className="nv-srb-tool"
                  title="Convert handwritten inline sketch into Markdown text"
                  onMouseDown={keepFocus}
                  onClick={() => dispatchInlineSketchCmd({ action: 'convert' })}
                >
                  <Icon name="sparkle" size={14} />
                  <span>Ink to Markdown</span>
                </button>
              </div>
            </>
          )}

          {effectiveTab === 'ai' && (
            <>
              <div className="nv-srb-group" role="group" aria-label="AI and research">
                {!isPrivate && (
                  <button
                    type="button"
                    className="nv-srb-tool is-accent"
                    title="Open this folder as a Research Notebook with citations and audio briefing"
                    onMouseDown={keepFocus}
                    onClick={() => void import('../../state/notebook').then((n) => n.openNotebook(folder, 'tab'))}
                  >
                    <Icon name="sparkle" size={14} />
                    <span>Research Notebook</span>
                  </button>
                )}
                <button
                  type="button"
                  className="nv-srb-tool"
                  title="Open AI chat beside this note (Ctrl+J)"
                  onMouseDown={keepFocus}
                  onClick={() => showSide('right', 'chat')}
                >
                  <Icon name="chat" size={14} />
                  <span>AI chat</span>
                </button>
                {!isPrivate && (
                  <button
                    type="button"
                    className="nv-srb-tool"
                    title="Design and export branded PDF"
                    onMouseDown={keepFocus}
                    onClick={() => openModal({ kind: 'design', path })}
                  >
                    <Icon name="palette" size={14} />
                    <span>Design &amp; PDF</span>
                  </button>
                )}
              </div>
              <span className="nv-srb-sep" aria-hidden="true" />
              <div className="nv-srb-group" role="group" aria-label="View and share">
                <button
                  type="button"
                  className="nv-srb-tool"
                  title="Split view side by side"
                  onMouseDown={keepFocus}
                  onClick={() => setWorkspace((ws) => W.split(ws, ws.activeGroup, 'row'))}
                >
                  <Icon name="splitRight" size={14} />
                  <span>Split view</span>
                </button>
                <button
                  type="button"
                  className={`nv-srb-tool${mode === 'reading' ? ' is-on' : ''}`}
                  title={mode === 'reading' ? 'Switch to edit mode (Ctrl+E)' : 'Switch to reading mode (Ctrl+E)'}
                  onMouseDown={keepFocus}
                  onClick={onToggleMode}
                >
                  <Icon name={mode === 'reading' ? 'pencil' : 'book'} size={14} />
                  <span>{mode === 'reading' ? 'Edit note' : 'Read mode'}</span>
                </button>
                {!isPrivate && onShareLink && (
                  <button
                    type="button"
                    className="nv-srb-tool"
                    title="Create encrypted share link"
                    onMouseDown={keepFocus}
                    onClick={onShareLink}
                  >
                    <Icon name="link" size={14} />
                    <span>Share link</span>
                  </button>
                )}
                <button
                  type="button"
                  className="nv-srb-tool"
                  title="Open Sticky notes board"
                  onMouseDown={keepFocus}
                  onClick={() => A.openStickies()}
                >
                  <Icon name="notes" size={14} />
                  <span>Stickies</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
