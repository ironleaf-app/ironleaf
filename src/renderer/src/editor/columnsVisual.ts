// SPDX-License-Identifier: AGPL-3.0-or-later
// Visual side-by-side editable multi-column blocks for Live Preview.
// Pure parsing/ratio/serialization helpers live in `./columns` (re-exported here) so standalone editor tests
// bundle `./columns` without DOM/asset dependencies.

import { EditorSelection, EditorState } from '@codemirror/state';
import { WidgetType, type EditorView } from '@codemirror/view';
import { MAX_COLUMNS, MIN_COLUMNS } from '../../../shared/page-columns';
import { iconMarkup } from '../components/Icon';
import { hydrate } from '../lib/hydrate';
import { renderMarkdown } from '../lib/markdownRender';
import {
  addVisualColumnText,
  adjustColumnRatios,
  buildVisualColumns,
  columnsGridTemplate,
  equalRatios,
  formatColumnRatios,
  isDefaultRatios,
  isVisualColumnMarker,
  MIN_COLUMN_PERCENT,
  normalizeColumnRatios,
  parseColumnRatios,
  parseVisualColumns,
  removeVisualColumnText,
  unwrapVisualColumnsText,
  updateVisualColumnCellText,
  updateVisualColumnRatiosText,
  visualColumnBlockAt,
  type VisualColumnBlock,
} from './columns';

export {
  addVisualColumnText,
  adjustColumnRatios,
  buildVisualColumns,
  columnsGridTemplate,
  equalRatios,
  formatColumnRatios,
  isDefaultRatios,
  isVisualColumnMarker,
  MIN_COLUMN_PERCENT,
  normalizeColumnRatios,
  parseColumnRatios,
  parseVisualColumns,
  removeVisualColumnText,
  unwrapVisualColumnsText,
  updateVisualColumnCellText,
  updateVisualColumnRatiosText,
  visualColumnBlockAt,
  type VisualColumnBlock,
};

// ── CodeMirror 6 Interactive Visual Columns Block Widget ─────────────────────────────────────────────────────────

interface PaneDom {
  wrap: HTMLElement;
  preview: HTMLElement;
  editor: HTMLTextAreaElement;
}

interface WidgetDomState {
  block: VisualColumnBlock;
  notePath: string;
  view: EditorView;
  grid: HTMLElement;
  panes: PaneDom[];
  dividers: HTMLElement[];
  ratioBadge: HTMLElement;
  addBtn: HTMLButtonElement;
  removeBtn: HTMLButtonElement;
  activeCol: number | null;
  saveTimer: ReturnType<typeof setTimeout> | null;
  pendingCols: string[] | null;
}

const domStates = new WeakMap<HTMLElement, WidgetDomState>();

function locateLiveBlock(view: EditorView, hintStart: number, expectedCount: number): VisualColumnBlock | null {
  const blocks = parseVisualColumns(view.state.doc.toString());
  const exact = blocks.find((b) => b.start === hintStart);
  if (exact) return exact;
  let best: VisualColumnBlock | null = null;
  let bestDist = Infinity;
  for (const b of blocks) {
    const dist = Math.abs(b.start - hintStart);
    if (b.count === expectedCount && dist < bestDist) {
      bestDist = dist;
      best = b;
    }
  }
  return best ?? blocks[0] ?? null;
}

function dispatchBlockReplacement(view: EditorView, block: VisualColumnBlock, insert: string, userEvent: string): void {
  if (view.state.facet(EditorState.readOnly)) return;
  const from = view.state.doc.line(block.start + 1).from;
  const to = view.state.doc.line(block.end + 1).to;
  if (view.state.sliceDoc(from, to) === insert) return;
  view.dispatch({ changes: { from, to, insert }, userEvent });
}

function renderPanePreview(pane: PaneDom, markdown: string, index: number, notePath: string, view: EditorView): void {
  if (!markdown.trim()) {
    pane.preview.innerHTML = `<span class="nv-vcols-placeholder">Write in column ${index + 1}...</span>`;
    return;
  }
  pane.preview.innerHTML = renderMarkdown(markdown, { from: notePath });
  void hydrate(pane.preview, 1).then(() => view.requestMeasure());
}

function toggleCheckboxInMarkdown(markdown: string, checkboxIndex: number): string | null {
  const lines = markdown.split('\n');
  let seen = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = /^([ \t]*(?:[-*+]|\d+[.)])[ \t]+\[)([ xX])(\])/.exec(lines[i]!);
    if (!m) continue;
    if (seen === checkboxIndex) {
      const next = m[2]!.toLowerCase() === 'x' ? ' ' : 'x';
      lines[i] = `${m[1]}${next}${m[3]}${lines[i]!.slice(m[0].length)}`;
      return lines.join('\n');
    }
    seen++;
  }
  return null;
}

export class VisualColumnsWidget extends WidgetType {
  constructor(
    readonly block: VisualColumnBlock,
    readonly notePath: string,
  ) {
    super();
  }

  eq(other: VisualColumnsWidget): boolean {
    if (
      other.notePath !== this.notePath ||
      other.block.start !== this.block.start ||
      other.block.count !== this.block.count ||
      other.block.hasCustomRatios !== this.block.hasCustomRatios
    ) {
      return false;
    }
    for (let i = 0; i < this.block.count; i++) {
      if (other.block.columns[i] !== this.block.columns[i] || other.block.ratios[i] !== this.block.ratios[i]) {
        return false;
      }
    }
    return true;
  }

  get estimatedHeight(): number {
    const longest = Math.max(3, ...this.block.columns.map((c) => c.split('\n').length));
    return Math.min(480, Math.max(120, longest * 24 + 44));
  }

  updateDOM(dom: HTMLElement, view: EditorView): boolean {
    const st = domStates.get(dom);
    if (!st || st.block.count !== this.block.count) return false;
    st.block = this.block;
    st.notePath = this.notePath;
    st.view = view;
    st.grid.style.setProperty('--nv-vcols-template', columnsGridTemplate(this.block.ratios));
    st.addBtn.disabled = this.block.count >= MAX_COLUMNS;
    st.removeBtn.disabled = this.block.count <= MIN_COLUMNS;
    st.ratioBadge.textContent = formatColumnRatios(this.block.ratios);
    st.panes.forEach((pane, idx) => {
      const colMd = this.block.columns[idx] ?? '';
      const isFocused = document.activeElement === pane.editor;
      if (!isFocused) {
        if (pane.editor.value !== colMd) pane.editor.value = colMd;
        renderPanePreview(pane, colMd, idx, this.notePath, view);
      }
    });
    return true;
  }

  toDOM(view: EditorView): HTMLElement {
    const readOnly = view.state.facet(EditorState.readOnly);
    const root = document.createElement('div');
    root.className = 'nv-vcols';
    root.dataset.cols = String(this.block.count);
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', `Multi-column layout (${this.block.count} columns)`);

    // Quiet hover toolbar on top-right edge.
    const bar = document.createElement('div');
    bar.className = 'nv-vcols-bar';

    const ratioBadge = document.createElement('span');
    ratioBadge.className = 'nv-vcols-ratio-badge';
    ratioBadge.textContent = formatColumnRatios(this.block.ratios);

    const mkBtn = (label: string, title: string, extraCls = '') => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `nv-vcols-btn${extraCls ? ` ${extraCls}` : ''}`;
      btn.textContent = label;
      btn.title = title;
      btn.addEventListener('mousedown', (e) => e.preventDefault());
      return btn;
    };

    const addBtn = mkBtn('+ Column', this.block.count >= MAX_COLUMNS ? 'Maximum of four columns' : 'Add a column');
    addBtn.disabled = readOnly || this.block.count >= MAX_COLUMNS;
    const removeBtn = mkBtn(
      'Remove column',
      this.block.count <= MIN_COLUMNS ? 'Two columns is the minimum; unwrap to paragraphs instead' : 'Remove the last column',
    );
    removeBtn.disabled = readOnly || this.block.count <= MIN_COLUMNS;
    const unwrapBtn = mkBtn('Unwrap to paragraphs', 'Convert columns back to plain paragraphs');
    unwrapBtn.disabled = readOnly;
    const rawBtn = mkBtn('Edit raw markdown', 'Edit raw markdown source');

    if (readOnly) {
      bar.append(ratioBadge, rawBtn);
    } else {
      bar.append(ratioBadge, addBtn, removeBtn, unwrapBtn, rawBtn);
    }

    const grid = document.createElement('div');
    grid.className = 'nv-vcols-grid';
    grid.style.setProperty('--nv-vcols-template', columnsGridTemplate(this.block.ratios));

    const panes: PaneDom[] = [];
    const dividers: HTMLElement[] = [];

    const state: WidgetDomState = {
      block: this.block,
      notePath: this.notePath,
      view,
      grid,
      panes,
      dividers,
      ratioBadge,
      addBtn,
      removeBtn,
      activeCol: null,
      saveTimer: null,
      pendingCols: null,
    };
    domStates.set(root, state);

    const flushPending = () => {
      if (state.saveTimer) {
        clearTimeout(state.saveTimer);
        state.saveTimer = null;
      }
      if (!state.pendingCols) return;
      const colsToSave = state.pendingCols;
      state.pendingCols = null;
      const live = locateLiveBlock(state.view, state.block.start, state.block.count);
      if (!live) return;
      const md = buildVisualColumns(colsToSave, live.hasCustomRatios ? live.ratios : undefined);
      state.block = { ...live, columns: colsToSave };
      dispatchBlockReplacement(state.view, live, md, 'input.columns-visual');
    };

    const scheduleColumnSync = (colIdx: number, nextValue: string) => {
      const base = state.pendingCols ? [...state.pendingCols] : [...state.block.columns];
      base[colIdx] = nextValue;
      state.pendingCols = base;
      if (state.saveTimer) clearTimeout(state.saveTimer);
      state.saveTimer = setTimeout(flushPending, 180);
    };

    const enterEdit = (idx: number) => {
      if (readOnly) return;
      const pane = state.panes[idx];
      if (!pane) return;
      state.activeCol = idx;
      pane.wrap.classList.add('is-editing');
      pane.editor.value = state.pendingCols?.[idx] ?? state.block.columns[idx] ?? '';
      pane.editor.focus();
      pane.editor.setSelectionRange(pane.editor.value.length, pane.editor.value.length);
      state.view.requestMeasure();
    };

    const exitEdit = (idx: number) => {
      const pane = state.panes[idx];
      if (!pane) return;
      flushPending();
      pane.wrap.classList.remove('is-editing');
      if (state.activeCol === idx) state.activeCol = null;
      const text = state.block.columns[idx] ?? pane.editor.value;
      renderPanePreview(pane, text, idx, state.notePath, state.view);
      state.view.requestMeasure();
    };

    addBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      flushPending();
      const live = locateLiveBlock(state.view, state.block.start, state.block.count);
      if (!live || live.count >= MAX_COLUMNS) return;
      dispatchBlockReplacement(state.view, live, buildVisualColumns([...live.columns, '']), 'input.columns-add');
    });

    removeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      flushPending();
      const live = locateLiveBlock(state.view, state.block.start, state.block.count);
      if (!live || live.count <= MIN_COLUMNS) return;
      dispatchBlockReplacement(state.view, live, buildVisualColumns(live.columns.slice(0, -1)), 'input.columns-remove');
    });

    unwrapBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      flushPending();
      const live = locateLiveBlock(state.view, state.block.start, state.block.count);
      if (!live) return;
      const words = live.columns.filter((c) => c.trim()).join('\n\n');
      dispatchBlockReplacement(state.view, live, words, 'input.columns-unwrap');
    });

    rawBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      flushPending();
      const live = locateLiveBlock(state.view, state.block.start, state.block.count);
      if (!live) return;
      const targetLine = Math.min(state.view.state.doc.lines, live.start + 2);
      const pos = state.view.state.doc.line(targetLine).from;
      state.view.dispatch({
        selection: EditorSelection.cursor(pos),
        scrollIntoView: true,
        userEvent: 'select.columns-raw',
      });
      state.view.focus();
    });

    for (let i = 0; i < this.block.count; i++) {
      const colMd = this.block.columns[i] ?? '';
      const wrap = document.createElement('div');
      wrap.className = 'nv-vcols-pane';
      wrap.dataset.colIndex = String(i);

      const preview = document.createElement('div');
      preview.className = 'nv-vcols-preview markdown';
      renderPanePreview({ wrap, preview, editor: null as unknown as HTMLTextAreaElement }, colMd, i, this.notePath, view);

      const editor = document.createElement('textarea');
      editor.className = 'nv-vcols-editor';
      editor.value = colMd;
      editor.rows = 3;
      editor.placeholder = `Write in column ${i + 1}...`;
      editor.setAttribute('aria-label', `Column ${i + 1} markdown`);

      const pane: PaneDom = { wrap, preview, editor };
      panes.push(pane);

      preview.addEventListener('click', (e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest('a')) return;
        const checkbox = target?.closest('input[type="checkbox"]') as HTMLInputElement | null;
        if (checkbox && !readOnly) {
          e.stopPropagation();
          const allBoxes = [...preview.querySelectorAll('input[type="checkbox"]')];
          const boxIdx = allBoxes.indexOf(checkbox);
          if (boxIdx >= 0) {
            const live = locateLiveBlock(state.view, state.block.start, state.block.count);
            const toggled = live ? toggleCheckboxInMarkdown(live.columns[i] ?? '', boxIdx) : null;
            if (live && toggled !== null) {
              const nextCols = [...live.columns];
              nextCols[i] = toggled;
              const md = buildVisualColumns(nextCols, live.hasCustomRatios ? live.ratios : undefined);
              state.block = { ...live, columns: nextCols };
              dispatchBlockReplacement(state.view, live, md, 'input.columns-check');
              renderPanePreview(pane, toggled, i, state.notePath, state.view);
            }
          }
          return;
        }
        if (!readOnly) {
          e.preventDefault();
          e.stopPropagation();
          enterEdit(i);
        }
      });

      editor.addEventListener('input', () => {
        scheduleColumnSync(i, editor.value);
      });

      editor.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
          e.preventDefault();
          e.stopPropagation();
          editor.blur();
        }
      });

      editor.addEventListener('blur', () => {
        exitEdit(i);
      });

      wrap.append(preview, editor);
      grid.appendChild(wrap);

      // Draggable vertical divider handle between adjacent columns.
      if (i < this.block.count - 1) {
        const dividerIndex = i;
        const divider = document.createElement('div');
        divider.className = 'nv-vcols-divider';
        divider.setAttribute('role', 'separator');
        divider.setAttribute('aria-orientation', 'vertical');
        divider.setAttribute('aria-label', `Resize columns ${i + 1} and ${i + 2}`);
        divider.tabIndex = readOnly ? -1 : 0;
        divider.title = 'Drag to resize columns. Double-click to reset equal widths.';
        divider.innerHTML = `<span class="nv-vcols-divider-grip">${iconMarkup('grip', 12)}</span>`;

        const commitRatios = (nextRatios: number[]) => {
          flushPending();
          const live = locateLiveBlock(state.view, state.block.start, state.block.count);
          if (!live) return;
          const md = buildVisualColumns(live.columns, nextRatios);
          state.block = { ...live, ratios: nextRatios, hasCustomRatios: !isDefaultRatios(nextRatios) };
          grid.style.setProperty('--nv-vcols-template', columnsGridTemplate(nextRatios));
          ratioBadge.textContent = formatColumnRatios(nextRatios);
          dispatchBlockReplacement(state.view, live, md, 'input.columns-resize');
        };

        if (!readOnly) {
          divider.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            divider.setPointerCapture?.(e.pointerId);
            const startX = e.clientX;
            const startRatios = [...state.block.ratios];
            const totalWidth = Math.max(120, grid.getBoundingClientRect().width);
            let latest = startRatios;
            root.classList.add('is-resizing');

            const onMove = (ev: PointerEvent) => {
              const deltaPct = ((ev.clientX - startX) / totalWidth) * 100;
              latest = adjustColumnRatios(startRatios, dividerIndex, deltaPct);
              grid.style.setProperty('--nv-vcols-template', columnsGridTemplate(latest));
              ratioBadge.textContent = formatColumnRatios(latest);
            };

            const onUp = () => {
              root.classList.remove('is-resizing');
              divider.removeEventListener('pointermove', onMove);
              divider.removeEventListener('pointerup', onUp);
              divider.removeEventListener('pointercancel', onUp);
              commitRatios(latest);
            };

            divider.addEventListener('pointermove', onMove);
            divider.addEventListener('pointerup', onUp);
            divider.addEventListener('pointercancel', onUp);
          });

          divider.addEventListener('dblclick', (e) => {
            e.preventDefault();
            e.stopPropagation();
            commitRatios(equalRatios(state.block.count));
          });

          divider.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              commitRatios(adjustColumnRatios(state.block.ratios, dividerIndex, -5));
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              commitRatios(adjustColumnRatios(state.block.ratios, dividerIndex, 5));
            }
          });
        }

        dividers.push(divider);
        grid.appendChild(divider);
      }
    }

    root.append(bar, grid);
    return root;
  }

  destroy(dom: HTMLElement): void {
    const st = domStates.get(dom);
    if (st?.saveTimer) {
      clearTimeout(st.saveTimer);
      st.saveTimer = null;
    }
    domStates.delete(dom);
  }

  ignoreEvent(): boolean {
    return true;
  }
}
