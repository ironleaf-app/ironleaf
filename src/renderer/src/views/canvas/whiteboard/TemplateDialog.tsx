// SPDX-License-Identifier: AGPL-3.0-or-later
// Native <dialog> whiteboard template picker: big, colourful, true SVG previews drawn directly
// from each template's real layout, categories, and the person's own saved boards as templates.

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { readBoardText, type CanvasBoard } from '../../../../../shared/project-canvas';
import { Icon } from '../../../components/Icon';
import { isEnterKey } from '../../../lib/enterKey';
import { useApp } from '../../../state/store';
import { isDashboardBoard } from './model';
import {
  boardPreview,
  templatePreview,
  WHITEBOARD_TEMPLATES,
  type TemplateCategory,
  type TemplatePreview,
  type WhiteboardTemplate,
} from './templates';

type PickerCategory = 'All' | 'My templates' | TemplateCategory;

const CATEGORIES: PickerCategory[] = ['All', 'My templates', 'Workshops', 'Diagrams', 'Planning', 'Strategy'];

const PRESET_VARS: Record<string, string> = {
  '1': 'var(--canvas-1)',
  '2': 'var(--canvas-2)',
  '3': 'var(--canvas-3)',
  '4': 'var(--canvas-4)',
  '5': 'var(--canvas-5)',
  '6': 'var(--canvas-6)',
};

interface SavedTemplateEntry {
  id: string;
  path: string;
  name: string;
  summary: string;
  preview: TemplatePreview;
  template: WhiteboardTemplate;
}

function cloneBoardNodes(board: CanvasBoard, makeId: () => string) {
  const idMap = new Map<string, string>();
  const nodes = board.nodes.map((n) => {
    const id = makeId();
    idMap.set(n.id, id);
    const copy = structuredClone(n);
    delete copy.nvLocked;
    return { ...copy, id };
  });
  const edges = board.edges
    .filter((e) => idMap.has(e.fromNode) && idMap.has(e.toNode))
    .map((e) => ({
      ...structuredClone(e),
      id: makeId(),
      fromNode: idMap.get(e.fromNode)!,
      toNode: idMap.get(e.toNode)!,
    }));
  return { nodes, edges };
}

function PreviewGraphic({ preview }: { preview: TemplatePreview }) {
  const arrowId = useId();
  return (
    <svg className="wb-tpl-svg" viewBox={preview.viewBox} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>
        <marker id={arrowId} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 1 1 L 9 5 L 1 9 z" className="wb-pv-arrowhead" />
        </marker>
      </defs>
      {/* Frames first */}
      {preview.items
        .filter((item) => item.kind === 'frame')
        .map((item, i) => {
          const tone = item.color ? PRESET_VARS[item.color] : undefined;
          return (
            <g key={`f-${i}`}>
              <rect
                x={item.x}
                y={item.y}
                width={item.width}
                height={item.height}
                rx={18}
                className="wb-pv-frame"
                style={tone ? { ['--pv-tone' as string]: tone } : undefined}
              />
              {item.hasLabel && (
                <rect
                  x={item.x + 14}
                  y={item.y - 16}
                  width={Math.min(item.width * 0.48, 180)}
                  height={18}
                  rx={6}
                  className="wb-pv-frame-pill"
                  style={tone ? { ['--pv-tone' as string]: tone } : undefined}
                />
              )}
            </g>
          );
        })}

      {/* Edges above frames, under nodes */}
      {preview.edges.map((e, i) => {
        const tone = e.color ? PRESET_VARS[e.color] : undefined;
        return (
          <line
            key={`e-${i}`}
            x1={e.x1}
            y1={e.y1}
            x2={e.x2}
            y2={e.y2}
            className={`wb-pv-edge${e.dashed ? ' is-dashed' : ''}`}
            style={tone ? { stroke: tone } : undefined}
            markerEnd={`url(#${arrowId})`}
          />
        );
      })}

      {/* Shapes, tables, stickies and cards */}
      {preview.items
        .filter((item) => item.kind !== 'frame')
        .map((item, i) => {
          const tone = item.color ? PRESET_VARS[item.color] : undefined;
          if (item.kind === 'shape' && item.path) {
            return (
              <g key={`s-${i}`} transform={`translate(${item.x} ${item.y})`}>
                <path
                  d={item.path}
                  className={`wb-pv-shape${tone ? ' has-tone' : ''}`}
                  style={tone ? { ['--pv-tone' as string]: tone } : undefined}
                />
                <rect
                  x={item.width * 0.24}
                  y={item.height * 0.45}
                  width={item.width * 0.52}
                  height={Math.max(8, item.height * 0.12)}
                  rx={4}
                  className="wb-pv-inkbar"
                />
              </g>
            );
          }
          if (item.kind === 'table') {
            const rows = item.rows ?? 3;
            const cols = item.cols ?? 3;
            const rowH = item.height / rows;
            return (
              <g key={`t-${i}`}>
                <rect x={item.x} y={item.y} width={item.width} height={item.height} rx={12} className="wb-pv-table" />
                <rect x={item.x} y={item.y} width={item.width} height={rowH} rx={10} className="wb-pv-table-head" />
                {Array.from({ length: rows - 1 }, (_, r) => (
                  <line
                    key={`r-${r}`}
                    x1={item.x}
                    y1={item.y + rowH * (r + 1)}
                    x2={item.x + item.width}
                    y2={item.y + rowH * (r + 1)}
                    className="wb-pv-rule"
                  />
                ))}
                {Array.from({ length: cols - 1 }, (_, c) => (
                  <line
                    key={`c-${c}`}
                    x1={item.x + (item.width / cols) * (c + 1)}
                    y1={item.y}
                    x2={item.x + (item.width / cols) * (c + 1)}
                    y2={item.y + item.height}
                    className="wb-pv-rule"
                  />
                ))}
              </g>
            );
          }
          if (item.kind === 'sticky') {
            return (
              <g key={`st-${i}`}>
                <rect
                  x={item.x}
                  y={item.y}
                  width={item.width}
                  height={item.height}
                  rx={12}
                  className="wb-pv-sticky"
                  style={tone ? { ['--pv-tone' as string]: tone } : undefined}
                />
                <rect
                  x={item.x + item.width * 0.14}
                  y={item.y + item.height * 0.28}
                  width={item.width * 0.68}
                  height={Math.max(8, item.height * 0.1)}
                  rx={4}
                  className="wb-pv-inkbar"
                />
                <rect
                  x={item.x + item.width * 0.14}
                  y={item.y + item.height * 0.48}
                  width={item.width * 0.46}
                  height={Math.max(7, item.height * 0.08)}
                  rx={3.5}
                  className="wb-pv-inkbar is-soft"
                />
              </g>
            );
          }
          return (
            <g key={`c-${i}`}>
              <rect
                x={item.x}
                y={item.y}
                width={item.width}
                height={Math.max(24, item.height)}
                rx={10}
                className={`wb-pv-card${tone ? ' has-tone' : ''}`}
                style={tone ? { ['--pv-tone' as string]: tone } : undefined}
              />
              <rect
                x={item.x + 14}
                y={item.y + Math.max(24, item.height) * 0.36}
                width={Math.max(24, item.width * 0.56)}
                height={Math.max(7, Math.max(24, item.height) * 0.16)}
                rx={4}
                className="wb-pv-inkbar is-soft"
              />
            </g>
          );
        })}
    </svg>
  );
}

export interface TemplateDialogProps {
  mode: 'create' | 'insert';
  hasExistingContent?: boolean;
  onSelect(choice: { template: WhiteboardTemplate | null; name: string; replace: boolean }): void;
  onClose(): void;
}

export function TemplateDialog({ mode, hasExistingContent = false, onSelect, onClose }: TemplateDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const pressedOutside = useRef(false);
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<PickerCategory>('All');
  const [replace, setReplace] = useState(!hasExistingContent);
  const [savedTemplates, setSavedTemplates] = useState<SavedTemplateEntry[]>([]);

  const files = useApp((s) => s.files);

  // Discover the person's own saved whiteboard templates in Templates/Whiteboards/ (or Templates/*.canvas).
  useEffect(() => {
    let alive = true;
    const candidates = files
      .filter((f) => /\.canvas$/i.test(f.rel) && /^Templates\//i.test(f.rel))
      .sort((a, b) => a.rel.localeCompare(b.rel));
    if (!candidates.length) {
      setSavedTemplates([]);
      return;
    }
    void Promise.all(
      candidates.map(async (f): Promise<SavedTemplateEntry | null> => {
        try {
          const text = await window.nv.files.readText(f.rel);
          const { board, damaged } = readBoardText(text);
          if (damaged || isDashboardBoard(f.rel, board)) return null;
          const title = f.rel.split('/').pop()?.replace(/\.canvas$/i, '') ?? 'Saved board';
          const count = board.nodes.filter((n) => (n.type as string) !== 'nv-ink').length;
          const tpl: WhiteboardTemplate = {
            id: `saved:${f.rel}`,
            name: title,
            category: 'Workshops',
            summary: count > 0 ? `Saved from your vault (${count} ${count === 1 ? 'item' : 'items'}).` : 'Saved blank template from your vault.',
            build: (makeId) => cloneBoardNodes(board, makeId),
          };
          return {
            id: tpl.id,
            path: f.rel,
            name: title,
            summary: tpl.summary,
            preview: boardPreview(board.nodes, board.edges),
            template: tpl,
          };
        } catch {
          return null;
        }
      }),
    ).then((entries) => {
      if (alive) setSavedTemplates(entries.filter((e): e is SavedTemplateEntry => !!e));
    });
    return () => {
      alive = false;
    };
  }, [files]);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg || dlg.open) return;
    dlg.showModal();
    // Focus the primary input after showModal() so initial focus lands on the name box (not the close button).
    const focusTarget = mode === 'create' ? nameInputRef.current : searchInputRef.current;
    focusTarget?.focus();
    const raf = requestAnimationFrame(() => focusTarget?.focus());
    return () => cancelAnimationFrame(raf);
  }, [mode]);

  const filteredSaved = useMemo(() => {
    if (category !== 'All' && category !== 'My templates') return [];
    const q = query.trim().toLowerCase();
    return savedTemplates.filter((s) => !q || `${s.name} ${s.summary}`.toLowerCase().includes(q));
  }, [savedTemplates, category, query]);

  const filtered = useMemo(() => {
    if (category === 'My templates') return [];
    const q = query.trim().toLowerCase();
    return WHITEBOARD_TEMPLATES.filter((t) => {
      if (category !== 'All' && t.category !== category) return false;
      if (!q) return true;
      return `${t.name} ${t.summary} ${t.category}`.toLowerCase().includes(q);
    });
  }, [query, category]);

  const finish = (template: WhiteboardTemplate | null) => {
    const trimmed = name.trim();
    const resolvedName = trimmed || (template ? template.name : 'Whiteboard');
    ref.current?.close();
    onSelect({ template, name: resolvedName, replace });
  };

  const isOutside = (clientX: number, clientY: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return false;
    return clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom;
  };

  return (
    <dialog
      ref={ref}
      className="wb-dialog wb-template-dialog"
      aria-labelledby="wb-tpl-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        pressedOutside.current = isOutside(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pressedOutside.current && isOutside(e.clientX, e.clientY)) onClose();
        pressedOutside.current = false;
      }}
    >
      <div className="wb-dialog-head">
        <div>
          <h2 id="wb-tpl-title">{mode === 'create' ? 'New whiteboard' : 'Choose a template'}</h2>
          <p className="wb-dialog-sub">
            {mode === 'create'
              ? 'Name your board, start blank, or pick a layout ready to edit.'
              : 'Drop a ready-made layout onto your whiteboard. Everything stays editable and undoable.'}
          </p>
        </div>
        <button type="button" className="wb-icon-btn" title="Close (Esc)" aria-label="Close" onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </div>

      {mode === 'create' && (
        <div className="wb-create-row">
          <label className="wb-field">
            <span>Board name</span>
            <input
              ref={nameInputRef}
              type="text"
              autoFocus
              value={name}
              placeholder="Leave blank to name it from the template"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (isEnterKey(e)) {
                  e.preventDefault();
                  finish(null);
                }
              }}
            />
          </label>
          <button type="button" className="btn pri" onClick={() => finish(null)}>
            Start blank
          </button>
        </div>
      )}

      <div className="wb-tpl-controls">
        <div className="wb-tpl-cats" role="tablist" aria-label="Template categories">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              role="tab"
              aria-selected={category === c}
              className={`wb-cat-btn${category === c ? ' active' : ''}`}
              onClick={() => setCategory(c)}
            >
              <span>{c}</span>
              {c === 'My templates' && savedTemplates.length > 0 && (
                <span className="wb-cat-count">{savedTemplates.length}</span>
              )}
            </button>
          ))}
        </div>
        <div className="wb-tpl-search">
          <Icon name="search" size={14} />
          <input
            ref={searchInputRef}
            type="search"
            value={query}
            placeholder="Filter templates"
            aria-label="Filter templates"
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {mode === 'insert' && hasExistingContent && (
        <label className="wb-check-row">
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
          <span>Replace current board contents (leave unticked to place beside your work)</span>
        </label>
      )}

      <div className="wb-tpl-scroll">
        {filteredSaved.length > 0 && (
          <div className="wb-tpl-section">
            {category === 'All' && <h3 className="wb-tpl-section-title">Your saved boards</h3>}
            <div className="wb-tpl-grid">
              {filteredSaved.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className="wb-tpl-card"
                  onClick={() => finish(entry.template)}
                >
                  <div className="wb-tpl-preview">
                    <PreviewGraphic preview={entry.preview} />
                  </div>
                  <div className="wb-tpl-info">
                    <span className="wb-tpl-name">{entry.name}</span>
                    <p className="wb-tpl-desc">{entry.summary}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {category === 'My templates' && filteredSaved.length === 0 && (
          <div className="wb-tpl-empty-box">
            <Icon name="template" size={24} />
            <strong>No saved board templates yet</strong>
            <p>
              {query.trim()
                ? `No saved template matches “${query.trim()}”.`
                : 'Open any whiteboard and choose More → Save as template to reuse your own layouts here.'}
            </p>
          </div>
        )}

        {filtered.length > 0 && (
          <div className="wb-tpl-section">
            {category === 'All' && filteredSaved.length > 0 && <h3 className="wb-tpl-section-title">Ready-made layouts</h3>}
            <div className="wb-tpl-grid">
              {filtered.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className="wb-tpl-card"
                  onClick={() => finish(tpl)}
                >
                  <div className="wb-tpl-preview">
                    <PreviewGraphic preview={templatePreview(tpl)} />
                  </div>
                  <div className="wb-tpl-info">
                    <span className="wb-tpl-name">{tpl.name}</span>
                    <p className="wb-tpl-desc">{tpl.summary}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {category !== 'My templates' && !filtered.length && !filteredSaved.length && (
          <p className="wb-tpl-empty">No templates match “{query.trim()}”. Try another word or pick All.</p>
        )}
      </div>
    </dialog>
  );
}
