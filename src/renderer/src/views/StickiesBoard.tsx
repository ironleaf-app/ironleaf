// SPDX-License-Identifier: AGPL-3.0-or-later
// Floating Sticky Notes board backed by plain Markdown files in `Inbox/Stickies/<slug>.md`.
// Supports quick capture, colour swatches, pin/unpin, 1-click pop-out window, and conversion to a full note or task.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import * as A from '../state/actions';
import { docs } from '../state/docs';
import { openEntity } from '../state/entityNav';
import { showError, toast, useApp } from '../state/store';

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

export function StickiesBoard() {
  const canEdit = useApp((s) => s.canEdit);
  const filesRevision = useApp((s) => s.filesRevision);

  const [stickies, setStickies] = useState<StickyNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [draftColor, setDraftColor] = useState<StickyColor>('amber');
  const [filterColor, setFilterColor] = useState<StickyColor | 'all'>('all');
  const [busy, setBusy] = useState(false);
  const saveTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const loadStickies = useCallback(async () => {
    const bridge = getStickiesBridge();
    try {
      if (bridge) {
        const list = await bridge.list();
        setStickies(list);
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
        setStickies(valid);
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
    if (filterColor === 'all') return stickies;
    return stickies.filter((s) => s.color === filterColor);
  }, [stickies, filterColor]);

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
      await open({ type: 'note', path: sticky.path });
    } catch (err) {
      showError(err);
    }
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

  return (
    <section className="st-board" aria-label="Sticky notes">
      <div className="st-head">
        <div className="st-head-copy">
          <h2>Sticky notes</h2>
          <span className="st-count">
            {stickies.length} {stickies.length === 1 ? 'note' : 'notes'} stored as Markdown in {STICKIES_DIR}
          </span>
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

      {canEdit && (
        <div className="st-composer" data-color={draftColor}>
          <textarea
            className="st-composer-input"
            rows={2}
            placeholder="Jot down a quick note, reminder, or idea..."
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
          {filterColor === 'all' ? 'No sticky notes yet. Capture one above.' : 'No sticky notes in this colour.'}
        </p>
      ) : (
        <div className="st-grid">
          {visibleStickies.map((sticky) => (
            <article key={sticky.path} className={`st-card${sticky.pinned ? ' is-pinned' : ''}`} data-color={sticky.color}>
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
                  <button
                    type="button"
                    className="icon-button"
                    title="Pop out into a floating window"
                    aria-label="Pop out into a floating window"
                    onClick={() => void handlePopout(sticky)}
                  >
                    <Icon name="external" size={14} />
                  </button>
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

              <textarea
                className="st-card-body"
                rows={4}
                aria-label="Sticky note content"
                value={sticky.text}
                readOnly={!canEdit}
                onChange={(e) => scheduleTextSave(sticky, e.target.value)}
              />

              <div className="st-card-foot">
                <span className="st-card-date">{formatStickyDate(sticky.updated)}</span>
                <div className="st-card-convert">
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
          ))}
        </div>
      )}
    </section>
  );
}
