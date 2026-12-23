// SPDX-License-Identifier: AGPL-3.0-or-later
// Floating Sticky Notes board backed by plain Markdown files in `Inbox/Stickies/<slug>.md`.
// Features hover-only colour dots & card controls, interactive checklist lines (`- [ ]` / `- [x]`),
// drag-and-drop card reordering, search & colour filters, compact colored sticky pop-out mode,
// and 1-click conversion to a full note or task.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isStickyPopout, stickyPopoutPath } from '../../../shared/popout';
import {
  isStickyPath,
  parseStickyMarkdown,
  serializeStickyMarkdown,
  STICKIES_DIR,
  STICKY_COLOR_LABELS,
  STICKY_COLORS,
  stickySlugFromText,
  stickyToNoteContent,
  stickyToTaskLine,
  type StickyColor,
  type StickyNote,
} from '../../../shared/stickies';
import { Icon } from '../components/Icon';
import { POPOUT } from '../lib/popout';
import * as A from '../state/actions';
import { docs } from '../state/docs';
import { openEntity } from '../state/entityNav';
import { showError, toast, useApp } from '../state/store';
import type { TabState } from '../state/workspace';
import { StickyPopoutView } from './StickyPopoutView';
import { ViewHeader } from './ViewHeader';

const CHECKLIST_LINE_RE = /^([ \t]*[-*+][ \t]+)\[([ xX])\]([ \t]*)(.*)$/;
const STICKIES_ORDER_KEY = 'nv-stickies-order';

export interface ParsedStickyLine {
  index: number;
  kind: 'task' | 'text';
  checked?: boolean;
  text: string;
}

/** Parses sticky text into interactive checklist lines (`- [ ]` / `- [x]`) and plain text lines. */
export function parseStickyLines(text: string): ParsedStickyLine[] {
  return text.split(/\r?\n/).map((raw, index) => {
    const m = CHECKLIST_LINE_RE.exec(raw);
    if (m) {
      return { index, kind: 'task', checked: m[2]!.toLowerCase() === 'x', text: m[4] ?? '' };
    }
    return { index, kind: 'text', text: raw };
  });
}

/** True when a sticky contains at least one Markdown checklist line (`- [ ]` or `- [x]`). */
export function hasStickyChecklist(text: string): boolean {
  return text.split(/\r?\n/).some((line) => CHECKLIST_LINE_RE.test(line));
}

/** Toggles `- [ ]` <-> `- [x]` on `lineIndex` (0-based), leaving all other lines untouched. */
export function toggleStickyChecklistLine(text: string, lineIndex: number): string {
  const lines = text.split(/\r?\n/);
  const cur = lines[lineIndex];
  if (cur === undefined) return text;
  const m = CHECKLIST_LINE_RE.exec(cur);
  if (!m) return text;
  const nextMark = m[2]!.toLowerCase() === 'x' ? ' ' : 'x';
  lines[lineIndex] = `${m[1]}[${nextMark}]${m[3]}${m[4]}`;
  return lines.join('\n');
}

/** Pure drag-and-drop reorder helper moving `fromPath` to the position of `toPath`. */
export function reorderStickyList<T extends { path: string }>(items: readonly T[], fromPath: string, toPath: string): T[] {
  if (!fromPath || !toPath || fromPath === toPath) return [...items];
  const fromIdx = items.findIndex((i) => i.path === fromPath);
  const toIdx = items.findIndex((i) => i.path === toPath);
  if (fromIdx < 0 || toIdx < 0) return [...items];
  const next = [...items];
  const [moved] = next.splice(fromIdx, 1);
  if (!moved) return [...items];
  next.splice(toIdx, 0, moved);
  return next;
}

function readStickyOrder(): string[] {
  try {
    const raw = localStorage.getItem(STICKIES_ORDER_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveStickyOrder(paths: readonly string[]): void {
  try {
    localStorage.setItem(STICKIES_ORDER_KEY, JSON.stringify(paths));
  } catch {
    // Ignore storage quota errors.
  }
}

function applyStickyOrder(list: readonly StickyNote[], order: readonly string[]): StickyNote[] {
  if (!order.length) return [...list];
  const rank = new Map(order.map((p, i) => [p, i]));
  return list.toSorted((a, b) => {
    const ra = rank.get(a.path);
    const rb = rank.get(b.path);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return Number(b.pinned) - Number(a.pinned) || b.updated - a.updated;
  });
}

interface StickiesBridge {
  list(): Promise<StickyNote[]>;
  create(input: { text: string; color?: StickyColor; pinned?: boolean }): Promise<StickyNote>;
  save(path: string, patch: { text?: string; color?: StickyColor; pinned?: boolean }): Promise<StickyNote>;
  delete(path: string): Promise<{ ok: boolean; deleted: boolean; path: string }>;
}

function getStickiesBridge(): StickiesBridge | null {
  const nv = typeof window !== 'undefined' ? (window as unknown as { nv?: { stickies?: StickiesBridge } }).nv : undefined;
  return nv?.stickies && typeof nv.stickies.list === 'function' ? nv.stickies : null;
}

function formatStickyDate(ms: number): string {
  if (!ms) return '';
  return new Date(ms).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
}

export function StickiesBoard({ tab }: { tab?: TabState } = {}) {
  const canEdit = useApp((s) => s.canEdit);
  const filesRevision = useApp((s) => s.filesRevision);

  const [stickies, setStickies] = useState<StickyNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [draftColor, setDraftColor] = useState<StickyColor>('amber');
  const [filterColor, setFilterColor] = useState<StickyColor | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingPath, setEditingPath] = useState<string | null>(null);
  const [draggingPath, setDraggingPath] = useState<string | null>(null);
  const [dropOverPath, setDropOverPath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const saveTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const stickyPopout = isStickyPopout(POPOUT) ? POPOUT : null;
  const singlePopoutPath =
    (stickyPopout ? stickyPopoutPath(stickyPopout) : null) ??
    (POPOUT && !isStickyPopout(POPOUT) && POPOUT.type === 'stickies' && POPOUT.path && isStickyPath(POPOUT.path) ? POPOUT.path : null) ??
    (tab?.path && isStickyPath(tab.path) ? tab.path : null);

  const loadStickies = useCallback(async () => {
    const bridge = getStickiesBridge();
    const order = readStickyOrder();
    try {
      if (bridge) {
        const list = await bridge.list();
        setStickies(applyStickyOrder(list, order));
      } else {
        const listed = await window.nv.files.list();
        const candidates = listed.files.filter((f) => isStickyPath(f.rel));
        const loaded = await Promise.all(
          candidates.map(async (f) => {
            try {
              const raw = await window.nv.notes.read(f.rel);
              return parseStickyMarkdown(f.rel, raw, f.mtime);
            } catch {
              return null;
            }
          }),
        );
        const valid = loaded.filter((x): x is StickyNote => x !== null);
        valid.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated - a.updated);
        setStickies(applyStickyOrder(valid, order));
      }
    } catch (err) {
      showError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStickies();
  }, [loadStickies, filesRevision]);

  useEffect(() => {
    const timers = saveTimers.current;
    return () => {
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    };
  }, []);

  const visibleStickies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stickies.filter((s) => {
      if (filterColor !== 'all' && s.color !== filterColor) return false;
      if (q && !s.text.toLowerCase().includes(q) && !s.slug.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [stickies, filterColor, searchQuery]);

  const handleCreate = async () => {
    const text = draft.trim();
    if (!text || !canEdit || busy) return;
    setBusy(true);
    try {
      const bridge = getStickiesBridge();
      if (bridge) {
        const created = await bridge.create({ text, color: draftColor, pinned: true });
        setStickies((prev) => [created, ...prev.filter((s) => s.path !== created.path)]);
      } else {
        const slug = stickySlugFromText(text, 'sticky');
        const md = serializeStickyMarkdown({ text, color: draftColor, pinned: true, updated: Date.now() });
        const createdPath = await window.nv.files.create(STICKIES_DIR, slug, '.md', md);
        const parsed = parseStickyMarkdown(createdPath, md, Date.now());
        setStickies((prev) => [parsed, ...prev.filter((s) => s.path !== parsed.path)]);
      }
      setDraft('');
      toast('Sticky note added.');
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const persistSticky = useCallback(
    async (sticky: StickyNote, patch: { text?: string; color?: StickyColor; pinned?: boolean }) => {
      if (!canEdit) return;
      const bridge = getStickiesBridge();
      try {
        if (bridge) {
          const saved = await bridge.save(sticky.path, patch);
          setStickies((prev) => prev.map((s) => (s.path === sticky.path ? saved : s)));
        } else {
          const next: StickyNote = {
            ...sticky,
            ...patch,
            updated: Date.now(),
          };
          const md = serializeStickyMarkdown({
            text: next.text,
            color: next.color,
            pinned: next.pinned,
            updated: next.updated,
          });
          await window.nv.notes.write(sticky.path, md);
          setStickies((prev) => prev.map((s) => (s.path === sticky.path ? next : s)));
        }
      } catch (err) {
        showError(err);
      }
    },
    [canEdit],
  );

  const scheduleTextSave = (sticky: StickyNote, nextText: string) => {
    setStickies((prev) => prev.map((s) => (s.path === sticky.path ? { ...s, text: nextText } : s)));
    const prevTimer = saveTimers.current.get(sticky.path);
    if (prevTimer) clearTimeout(prevTimer);
    const timer = setTimeout(() => {
      saveTimers.current.delete(sticky.path);
      void persistSticky({ ...sticky, text: nextText }, { text: nextText });
    }, 350);
    saveTimers.current.set(sticky.path, timer);
  };

  const handleDelete = async (sticky: StickyNote) => {
    if (!canEdit) return;
    try {
      const bridge = getStickiesBridge();
      if (bridge) {
        await bridge.delete(sticky.path);
      } else {
        await window.nv.files.trash(sticky.path);
      }
      setStickies((prev) => prev.filter((s) => s.path !== sticky.path));
      toast('Sticky note removed.');
    } catch (err) {
      showError(err);
    }
  };

  const handlePopout = async (sticky: StickyNote) => {
    const open = window.nv?.popout?.open;
    if (!open) {
      openEntity({ kind: 'note', path: sticky.path, title: sticky.slug }, { where: 'tab' });
      return;
    }
    try {
      // Opens in compact colored sticky mode inside the dedicated pop-out window.
      await open({ type: 'stickies', path: sticky.path });
    } catch (err) {
      showError(err);
    }
  };

  const handlePinToDesktop = async (sticky: StickyNote) => {
    const stickiesBridge = (window.nv as unknown as {
      stickies?: { pinWindow?: (input: { id: string; color?: StickyColor; alwaysOnTop?: boolean }) => Promise<unknown> };
    })?.stickies;
    try {
      if (stickiesBridge && typeof stickiesBridge.pinWindow === 'function') {
        await stickiesBridge.pinWindow({ id: sticky.slug, color: sticky.color, alwaysOnTop: true });
        return;
      }
      const open = window.nv?.popout?.open;
      if (open) {
        await open({ kind: 'sticky', id: sticky.slug, color: sticky.color, alwaysOnTop: true });
        return;
      }
      openEntity({ kind: 'note', path: sticky.path, title: sticky.slug }, { where: 'tab' });
    } catch (err) {
      showError(err);
    }
  };

  const handleToggleChecklist = (sticky: StickyNote, lineIndex: number) => {
    if (!canEdit) return;
    const nextText = toggleStickyChecklistLine(sticky.text, lineIndex);
    if (nextText === sticky.text) return;
    setStickies((prev) => prev.map((s) => (s.path === sticky.path ? { ...s, text: nextText } : s)));
    void persistSticky({ ...sticky, text: nextText }, { text: nextText });
  };

  const handleAppendChecklistItem = (sticky: StickyNote) => {
    if (!canEdit) return;
    const base = sticky.text.replace(/\s+$/, '');
    const nextText = base ? `${base}\n- [ ] ` : '- [ ] ';
    setEditingPath(sticky.path);
    scheduleTextSave(sticky, nextText);
  };

  const handleDropReorder = (targetPath: string) => {
    if (!draggingPath || draggingPath === targetPath) {
      setDraggingPath(null);
      setDropOverPath(null);
      return;
    }
    setStickies((prev) => {
      const next = reorderStickyList(prev, draggingPath, targetPath);
      saveStickyOrder(next.map((s) => s.path));
      return next;
    });
    setDraggingPath(null);
    setDropOverPath(null);
  };

  const handlePromoteToNote = async (sticky: StickyNote) => {
    if (!canEdit) return;
    try {
      const { title, markdown } = stickyToNoteContent(sticky);
      const createdPath = await A.newNote('', 'current', markdown, title);
      if (createdPath) {
        toast(`Promoted to full note ${title}.`);
      }
    } catch (err) {
      showError(err);
    }
  };

  const handlePromoteToTask = async (sticky: StickyNote) => {
    if (!canEdit) return;
    const targetPath = 'Inbox/Tasks.md';
    const taskLine = stickyToTaskLine(sticky);
    try {
      let before = '';
      try {
        before = await docs.readThrough(targetPath);
      } catch {
        before = '# Tasks\n';
      }
      const next = `${before.replace(/\s*$/, '')}\n${taskLine}\n`;
      if (before === '# Tasks\n') {
        await window.nv.notes.create(targetPath, next);
      } else {
        await docs.writeThrough(targetPath, next, 'sticky-task');
      }
      toast('Added as a task in Inbox/Tasks.', {
        label: 'Open',
        run: () => openEntity({ kind: 'note', path: targetPath, title: 'Tasks' }, { where: 'current' }),
      });
    } catch (err) {
      showError(err);
    }
  };

  const renderStickyCard = (sticky: StickyNote, compactPopout = false) => {
    const checklistMode = hasStickyChecklist(sticky.text) && editingPath !== sticky.path;
    const parsedLines = checklistMode ? parseStickyLines(sticky.text) : [];
    return (
      <article
        key={sticky.path}
        className={`st-card${sticky.pinned ? ' is-pinned' : ''}${compactPopout ? ' is-popout' : ''}${draggingPath === sticky.path ? ' is-dragging' : ''}${dropOverPath === sticky.path ? ' is-drop-target' : ''}`}
        data-color={sticky.color}
        draggable={!compactPopout && canEdit && editingPath !== sticky.path}
        onDragStart={(e) => {
          if (compactPopout || !canEdit) return;
          setDraggingPath(sticky.path);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', sticky.path);
        }}
        onDragOver={(e) => {
          if (compactPopout || !draggingPath || draggingPath === sticky.path) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (dropOverPath !== sticky.path) setDropOverPath(sticky.path);
        }}
        onDragLeave={() => {
          if (dropOverPath === sticky.path) setDropOverPath(null);
        }}
        onDrop={(e) => {
          if (compactPopout) return;
          e.preventDefault();
          handleDropReorder(sticky.path);
        }}
        onDragEnd={() => {
          setDraggingPath(null);
          setDropOverPath(null);
        }}
      >
        <div className="st-card-top">
          <div className="st-swatches" role="group" aria-label="Change sticky colour">
            {STICKY_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`st-swatch${sticky.color === c ? ' is-active' : ''}`}
                data-color={c}
                title={STICKY_COLOR_LABELS[c]}
                aria-label={`Set sticky colour to ${STICKY_COLOR_LABELS[c]}`}
                aria-pressed={sticky.color === c}
                disabled={!canEdit}
                onClick={() => void persistSticky(sticky, { color: c })}
              />
            ))}
          </div>
          <div className="st-card-top-actions">
            {canEdit && (
              <button
                type="button"
                className="icon-button"
                title="Add checklist item"
                aria-label="Add checklist item"
                onClick={() => handleAppendChecklistItem(sticky)}
              >
                <Icon name="task" size={14} />
              </button>
            )}
            <button
              type="button"
              className={`icon-button${sticky.pinned ? ' is-active' : ''}`}
              title={sticky.pinned ? 'Unpin sticky' : 'Pin sticky'}
              aria-label={sticky.pinned ? 'Unpin sticky' : 'Pin sticky'}
              aria-pressed={sticky.pinned}
              disabled={!canEdit}
              onClick={() => void persistSticky(sticky, { pinned: !sticky.pinned })}
            >
              <Icon name="pin" size={14} />
            </button>
            {!compactPopout && (
              <button
                type="button"
                className="icon-button"
                title="Pop out into a compact floating sticky window"
                aria-label="Pop out into a compact floating sticky window"
                onClick={() => void handlePopout(sticky)}
              >
                <Icon name="external" size={14} />
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                className="icon-button"
                title="Delete sticky"
                aria-label="Delete sticky"
                onClick={() => void handleDelete(sticky)}
              >
                <Icon name="trash" size={14} />
              </button>
            )}
          </div>
        </div>

        {checklistMode ? (
          <div className="st-checklist-body" onDoubleClick={() => canEdit && setEditingPath(sticky.path)}>
            {parsedLines.map((line) =>
              line.kind === 'task' ? (
                <label key={line.index} className={`st-check-row${line.checked ? ' is-done' : ''}`}>
                  <input
                    type="checkbox"
                    checked={!!line.checked}
                    disabled={!canEdit}
                    onChange={() => handleToggleChecklist(sticky, line.index)}
                  />
                  <span className="st-check-text">{line.text || 'Untitled item'}</span>
                </label>
              ) : line.text.trim() ? (
                <p
                  key={line.index}
                  className="st-text-line"
                  onClick={() => canEdit && setEditingPath(sticky.path)}
                >
                  {line.text}
                </p>
              ) : (
                <div key={line.index} className="st-text-gap" />
              ),
            )}
            {canEdit && (
              <button
                type="button"
                className="st-edit-inline"
                onClick={() => setEditingPath(sticky.path)}
              >
                <Icon name="pencil" size={11} /> Edit text
              </button>
            )}
          </div>
        ) : (
          <textarea
            className="st-card-body"
            rows={compactPopout ? 10 : 4}
            aria-label="Sticky note content"
            value={sticky.text}
            readOnly={!canEdit}
            autoFocus={editingPath === sticky.path}
            onFocus={() => setEditingPath(sticky.path)}
            onBlur={() => setEditingPath((cur) => (cur === sticky.path ? null : cur))}
            onChange={(e) => scheduleTextSave(sticky, e.target.value)}
          />
        )}

        <div className="st-card-foot">
          <span className="st-card-date">{formatStickyDate(sticky.updated)}</span>
          <div className="st-card-convert">
            {!compactPopout && (
              <button
                type="button"
                className="st-action-btn st-pin-desktop-btn"
                title="Pin as a floating always-on-top desktop sticky window"
                onClick={() => void handlePinToDesktop(sticky)}
              >
                <Icon name="pin" size={12} />
                <span>Pin to desktop</span>
              </button>
            )}
            {canEdit && (
              <>
                <button
                  type="button"
                  className="st-action-btn"
                  title="Turn into a full note"
                  onClick={() => void handlePromoteToNote(sticky)}
                >
                  <Icon name="notes" size={12} />
                  <span>Full note</span>
                </button>
                <button
                  type="button"
                  className="st-action-btn"
                  title="Turn into a task"
                  onClick={() => void handlePromoteToTask(sticky)}
                >
                  <Icon name="task" size={12} />
                  <span>Make task</span>
                </button>
              </>
            )}
          </div>
        </div>
      </article>
    );
  };

  // Dedicated floating desktop sticky window when opened via ?popout=sticky:<id>.
  if (stickyPopout) {
    return (
      <StickyPopoutView
        stickyId={stickyPopout.id}
        initialColor={stickyPopout.color && (STICKY_COLORS as readonly string[]).includes(stickyPopout.color) ? (stickyPopout.color as StickyColor) : undefined}
        initialAlwaysOnTop={stickyPopout.alwaysOnTop}
      />
    );
  }

  // Compact colored sticky pop-out mode when opened in its own floating window.
  if (singlePopoutPath) {
    const single = stickies.find((s) => s.path === singlePopoutPath) ?? null;
    return (
      <div className="st-popout-shell" data-color={single?.color ?? 'amber'}>
        {loading ? (
          <p className="st-empty">Loading sticky…</p>
        ) : single ? (
          renderStickyCard(single, true)
        ) : (
          <p className="st-empty">This sticky note is no longer available.</p>
        )}
      </div>
    );
  }

  return (
    <>
      {tab && <ViewHeader tab={tab} title="Sticky notes" />}
      <div className="vscroll">
        <section className="st-board" aria-label="Sticky notes">
      <div className="st-head">
        <div className="st-head-copy">
          <h2>Sticky notes</h2>
          <span className="st-count">
            {stickies.length} {stickies.length === 1 ? 'note' : 'notes'} stored as Markdown in {STICKIES_DIR}
          </span>
        </div>

        <div className="st-head-controls">
          <div className="st-search-wrap">
            <Icon name="search" size={13} />
            <input
              type="search"
              className="st-search-input"
              placeholder="Search stickies…"
              aria-label="Search sticky notes"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="st-search-clear"
                aria-label="Clear sticky search"
                onClick={() => setSearchQuery('')}
              >
                <Icon name="close" size={11} />
              </button>
            )}
          </div>

          <div className="st-filters" role="group" aria-label="Filter stickies by colour">
            <button
              type="button"
              className={`st-filter-chip${filterColor === 'all' ? ' is-active' : ''}`}
              aria-pressed={filterColor === 'all'}
              onClick={() => setFilterColor('all')}
            >
              All
            </button>
            {STICKY_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`st-filter-chip${filterColor === c ? ' is-active' : ''}`}
                data-color={c}
                aria-pressed={filterColor === c}
                onClick={() => setFilterColor(c)}
              >
                <span className="st-filter-dot" data-color={c} aria-hidden="true" />
                <span>{STICKY_COLOR_LABELS[c]}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {canEdit && (
        <div className="st-composer" data-color={draftColor}>
          <textarea
            className="st-composer-input"
            rows={2}
            placeholder="Jot down a quick note, reminder, or - [ ] checklist..."
            aria-label="New sticky note text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleCreate();
              }
            }}
          />
          <div className="st-composer-foot">
            <div className="st-swatches" role="group" aria-label="New sticky colour">
              {STICKY_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`st-swatch${draftColor === c ? ' is-active' : ''}`}
                  data-color={c}
                  title={STICKY_COLOR_LABELS[c]}
                  aria-label={`Sticky colour ${STICKY_COLOR_LABELS[c]}`}
                  aria-pressed={draftColor === c}
                  onClick={() => setDraftColor(c)}
                />
              ))}
            </div>
            <button
              type="button"
              className="button primary"
              disabled={busy || !draft.trim()}
              onClick={() => void handleCreate()}
            >
              <Icon name="plus" size={14} />
              <span>Add sticky</span>
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <p className="st-empty">Loading sticky notes...</p>
      ) : visibleStickies.length === 0 ? (
        <p className="st-empty">
          {searchQuery.trim()
            ? `No sticky notes match “${searchQuery.trim()}”.`
            : filterColor === 'all'
              ? 'No sticky notes yet. Capture one above.'
              : 'No sticky notes in this colour.'}
        </p>
      ) : (
        <div className="st-grid">
          {visibleStickies.map((sticky) => renderStickyCard(sticky, false))}
        </div>
      )}
        </section>
      </div>
    </>
  );
}
