// SPDX-License-Identifier: AGPL-3.0-or-later
// Always-on-top floating coloured desktop sticky note window (`?popout=sticky:<id>`).
// Reads and writes directly to the plain-Markdown sticky file (`Inbox/Stickies/<slug>.md`) via `window.nv.stickies`,
// keeping both the floating desktop sticky and Ironleaf live-synced in Light and Dark themes.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cleanStickyId, isStickyPopout, stickyPopoutPath } from '../../../shared/popout';
import {
  isStickyColor,
  parseStickyMarkdown,
  serializeStickyMarkdown,
  STICKY_COLOR_LABELS,
  STICKY_COLORS,
  type StickyColor,
  type StickyNote,
} from '../../../shared/stickies';
import { Icon } from '../components/Icon';
import { POPOUT } from '../lib/popout';
import { openEntity } from '../state/entityNav';
import { showError, toast, useApp } from '../state/store';

const CHECKLIST_LINE_RE = /^([ \t]*[-*+][ \t]+)\[([ xX])\]([ \t]*)(.*)$/;

interface ParsedLine {
  index: number;
  kind: 'task' | 'text';
  checked?: boolean;
  text: string;
}

function parseChecklistLines(text: string): ParsedLine[] {
  return text.split(/\r?\n/).map((raw, index) => {
    const m = CHECKLIST_LINE_RE.exec(raw);
    if (m) return { index, kind: 'task', checked: m[2]!.toLowerCase() === 'x', text: m[4] ?? '' };
    return { index, kind: 'text', text: raw };
  });
}

function hasChecklist(text: string): boolean {
  return text.split(/\r?\n/).some((line) => CHECKLIST_LINE_RE.test(line));
}

function toggleChecklistLine(text: string, lineIndex: number): string {
  const lines = text.split(/\r?\n/);
  const cur = lines[lineIndex];
  if (cur === undefined) return text;
  const m = CHECKLIST_LINE_RE.exec(cur);
  if (!m) return text;
  const nextMark = m[2]!.toLowerCase() === 'x' ? ' ' : 'x';
  lines[lineIndex] = `${m[1]}[${nextMark}]${m[3]}${m[4]}`;
  return lines.join('\n');
}

export interface StickyPopoutViewProps {
  /** Sticky note slug/id or vault-relative path inside `Inbox/Stickies/`. */
  stickyId?: string;
  /** Optional initial paper tint colour. */
  initialColor?: StickyColor;
  /** Optional initial always-on-top state (defaults to true). */
  initialAlwaysOnTop?: boolean;
}

interface ExtendedStickiesBridge {
  list?: () => Promise<StickyNote[]>;
  save?: (path: string, patch: { text?: string; color?: StickyColor; pinned?: boolean }) => Promise<StickyNote>;
  toggleOnTop?: (pinned?: boolean) => Promise<{ ok: boolean; alwaysOnTop: boolean }>;
  openInMain?: (path: string) => Promise<{ ok: boolean; path: string }>;
}

function getExtendedStickiesBridge(): ExtendedStickiesBridge | null {
  if (typeof window === 'undefined') return null;
  const nv = (window as unknown as { nv?: { stickies?: ExtendedStickiesBridge } }).nv;
  return nv?.stickies ?? null;
}

/** Splits a sticky's plain Markdown into an editable first-line title and remaining body lines (lossless). */
export function splitStickyTitleAndBody(text: string): { title: string; body: string } {
  const normalized = String(text ?? '').replace(/\r\n?/g, '\n');
  const firstBreak = normalized.indexOf('\n');
  if (firstBreak < 0) return { title: normalized, body: '' };
  return {
    title: normalized.slice(0, firstBreak),
    body: normalized.slice(firstBreak + 1),
  };
}

/** Rejoins the editable title and body back into the sticky's plain Markdown text. */
export function joinStickyTitleAndBody(title: string, body: string): string {
  const cleanTitle = title.replace(/\r?\n/g, ' ');
  const cleanBody = body.replace(/\r\n?/g, '\n');
  if (!cleanBody) return cleanTitle;
  return `${cleanTitle}\n${cleanBody}`;
}

function formatStickyStamp(ms: number): string {
  if (!ms) return '';
  return new Date(ms).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
}

export function StickyPopoutView({ stickyId, initialColor, initialAlwaysOnTop }: StickyPopoutViewProps) {
  const canEdit = useApp((s) => s.canEdit);
  const filesRevision = useApp((s) => s.filesRevision);
  const revision = useApp((s) => s.revision);

  const popoutSticky = isStickyPopout(POPOUT) ? POPOUT : null;
  const resolvedId = useMemo(
    () => cleanStickyId(stickyId ?? popoutSticky?.id ?? '') ?? '',
    [stickyId, popoutSticky?.id],
  );
  const targetPath = useMemo(() => (resolvedId ? stickyPopoutPath(resolvedId) : ''), [resolvedId]);

  const fallbackColor: StickyColor =
    initialColor ?? (popoutSticky?.color && isStickyColor(popoutSticky.color) ? popoutSticky.color : 'amber');
  const [sticky, setSticky] = useState<StickyNote | null>(null);
  const [loading, setLoading] = useState(true);
  const [color, setColor] = useState<StickyColor>(fallbackColor);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [editingBody, setEditingBody] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState<boolean>(
    initialAlwaysOnTop ?? (popoutSticky ? popoutSticky.alwaysOnTop !== false : true),
  );
  const [saveLabel, setSaveLabel] = useState<'Saved' | 'Saving...'>('Saved');

  const dirtyRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);

  const loadSticky = useCallback(async () => {
    if (!targetPath) {
      setLoading(false);
      return;
    }
    try {
      const bridge = getExtendedStickiesBridge();
      let found: StickyNote | null = null;
      if (bridge?.list) {
        const list = await bridge.list();
        found = list.find((s) => s.path.toLowerCase() === targetPath.toLowerCase() || s.slug.toLowerCase() === resolvedId.toLowerCase()) ?? null;
      }
      if (!found && window.nv?.notes?.read) {
        const raw = await window.nv.notes.read(targetPath).catch(() => null);
        if (raw !== null) found = parseStickyMarkdown(targetPath, raw, Date.now());
      }
      if (found) {
        setSticky(found);
        setColor(found.color);
        if (!dirtyRef.current) {
          const split = splitStickyTitleAndBody(found.text);
          setTitle(split.title);
          setBody(split.body);
        }
      } else {
        setSticky(null);
      }
    } catch (err) {
      showError(err);
    } finally {
      setLoading(false);
    }
  }, [targetPath, resolvedId]);

  useEffect(() => {
    void loadSticky();
  }, [loadSticky, filesRevision, revision]);

  useEffect(() => {
    const clean = title.replace(/^#+\s*/, '').trim() || 'Sticky note';
    try {
      document.title = `${clean} · Ironleaf`;
    } catch {
      // Window keeps its existing title.
    }
  }, [title]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const persistNow = useCallback(
    async (patch: { text?: string; color?: StickyColor; pinned?: boolean }) => {
      if (!canEdit || !targetPath) return;
      setSaveLabel('Saving...');
      try {
        const bridge = getExtendedStickiesBridge();
        if (bridge?.save) {
          const saved = await bridge.save(targetPath, patch);
          setSticky(saved);
          setColor(saved.color);
        } else {
          const nextText = patch.text ?? joinStickyTitleAndBody(title, body);
          const nextColor = patch.color ?? color;
          const nextPinned = patch.pinned ?? sticky?.pinned ?? true;
          const now = Date.now();
          const md = serializeStickyMarkdown({ text: nextText, color: nextColor, pinned: nextPinned, updated: now });
          await window.nv.notes.write(targetPath, md);
          setSticky(parseStickyMarkdown(targetPath, md, now));
        }
        dirtyRef.current = false;
        setSaveLabel('Saved');
      } catch (err) {
        setSaveLabel('Saved');
        showError(err);
      }
    },
    [canEdit, targetPath, title, body, color, sticky?.pinned],
  );

  const scheduleTextPersist = useCallback(
    (nextTitle: string, nextBody: string) => {
      dirtyRef.current = true;
      setSaveLabel('Saving...');
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      const combined = joinStickyTitleAndBody(nextTitle, nextBody);
      saveTimerRef.current = setTimeout(() => {
        saveTimerRef.current = null;
        void persistNow({ text: combined });
      }, 260);
    },
    [persistNow],
  );

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle);
    scheduleTextPersist(nextTitle, body);
  };

  const handleBodyChange = (nextBody: string) => {
    setBody(nextBody);
    scheduleTextPersist(title, nextBody);
  };

  const handleColorPick = (nextColor: StickyColor) => {
    if (!canEdit) return;
    setColor(nextColor);
    void persistNow({ color: nextColor });
    if (resolvedId && window.nv?.popout?.report) {
      void window.nv.popout
        .report({ kind: 'sticky', id: resolvedId, color: nextColor, alwaysOnTop }, title.trim() || 'Sticky note')
        .catch(() => undefined);
    }
  };

  const handleToggleOnTop = async () => {
    const next = !alwaysOnTop;
    setAlwaysOnTop(next);
    const bridge = getExtendedStickiesBridge();
    try {
      if (bridge?.toggleOnTop) {
        const res = await bridge.toggleOnTop(next);
        if (typeof res?.alwaysOnTop === 'boolean') setAlwaysOnTop(res.alwaysOnTop);
      }
      if (resolvedId && window.nv?.popout?.report) {
        await window.nv.popout
          .report({ kind: 'sticky', id: resolvedId, color, alwaysOnTop: next }, title.trim() || 'Sticky note')
          .catch(() => undefined);
      }
    } catch (err) {
      showError(err);
    }
  };

  const handleOpenInIronleaf = async () => {
    if (!targetPath) return;
    const bridge = getExtendedStickiesBridge();
    try {
      if (bridge?.openInMain) {
        await bridge.openInMain(targetPath);
        return;
      }
      openEntity({ kind: 'note', path: targetPath, title: title.trim() || resolvedId }, { where: 'tab' });
      toast('Opened sticky note in Ironleaf.');
    } catch (err) {
      showError(err);
    }
  };

  const handleAddChecklistItem = () => {
    if (!canEdit) return;
    const trimmed = body.replace(/\s+$/, '');
    const nextBody = trimmed ? `${trimmed}\n- [ ] ` : '- [ ] ';
    setBody(nextBody);
    setEditingBody(true);
    scheduleTextPersist(title, nextBody);
    setTimeout(() => {
      const ta = bodyRef.current;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
      }
    }, 0);
  };

  const handleToggleChecklistLine = (lineIndex: number) => {
    if (!canEdit) return;
    const nextBody = toggleChecklistLine(body, lineIndex);
    if (nextBody === body) return;
    setBody(nextBody);
    const combined = joinStickyTitleAndBody(title, nextBody);
    void persistNow({ text: combined });
  };

  const checklistMode = hasChecklist(body) && !editingBody;
  const parsedBodyLines = useMemo(() => (checklistMode ? parseChecklistLines(body) : []), [checklistMode, body]);

  return (
    <div className="sp-window" data-color={color} role="main" aria-label="Floating sticky note">
      <header className="sp-topbar">
        <div className="sp-swatches" role="group" aria-label="Sticky colour">
          {STICKY_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={`sp-swatch${color === c ? ' is-active' : ''}`}
              data-color={c}
              title={STICKY_COLOR_LABELS[c]}
              aria-label={`Set colour to ${STICKY_COLOR_LABELS[c]}`}
              aria-pressed={color === c}
              disabled={!canEdit}
              onClick={() => handleColorPick(c)}
            />
          ))}
        </div>

        <div className="sp-actions">
          {canEdit && (
            <button
              type="button"
              className="sp-icon-btn"
              title="Add checklist item"
              aria-label="Add checklist item"
              onClick={handleAddChecklistItem}
            >
              <Icon name="task" size={14} />
            </button>
          )}
          <button
            type="button"
            className={`sp-pin-btn${alwaysOnTop ? ' is-active' : ''}`}
            title={alwaysOnTop ? 'Always on top (click to unpin)' : 'Keep always on top'}
            aria-label="Always on top"
            aria-pressed={alwaysOnTop}
            onClick={() => void handleToggleOnTop()}
          >
            <Icon name="pin" size={13} />
            <span>Always on top</span>
          </button>
          <button
            type="button"
            className="sp-icon-btn"
            title="Open in Ironleaf"
            aria-label="Open in Ironleaf"
            onClick={() => void handleOpenInIronleaf()}
          >
            <Icon name="external" size={14} />
          </button>
        </div>
      </header>

      {loading ? (
        <div className="sp-empty">Loading sticky note...</div>
      ) : !sticky && !resolvedId ? (
        <div className="sp-empty">This sticky note could not be found.</div>
      ) : (
        <div className="sp-content">
          <input
            type="text"
            className="sp-title"
            value={title}
            placeholder="Sticky title..."
            aria-label="Sticky note title"
            readOnly={!canEdit}
            onChange={(e) => handleTitleChange(e.target.value)}
            onBlur={() => {
              if (dirtyRef.current) void persistNow({ text: joinStickyTitleAndBody(title, body) });
            }}
          />

          {checklistMode ? (
            <div className="sp-checklist">
              {parsedBodyLines.map((line) =>
                line.kind === 'task' ? (
                  <label key={line.index} className={`sp-check-row${line.checked ? ' is-done' : ''}`}>
                    <input
                      type="checkbox"
                      checked={!!line.checked}
                      disabled={!canEdit}
                      onChange={() => handleToggleChecklistLine(line.index)}
                    />
                    <span className="sp-check-text">{line.text || 'Untitled item'}</span>
                  </label>
                ) : line.text.trim() ? (
                  <button
                    key={line.index}
                    type="button"
                    className="sp-text-btn"
                    onClick={() => canEdit && setEditingBody(true)}
                  >
                    {line.text}
                  </button>
                ) : (
                  <div key={line.index} className="sp-text-gap" />
                ),
              )}
              {canEdit && (
                <button type="button" className="sp-mode-btn" onClick={() => setEditingBody(true)}>
                  <Icon name="pencil" size={12} />
                  <span>Edit text</span>
                </button>
              )}
            </div>
          ) : (
            <textarea
              ref={bodyRef}
              className="sp-body"
              value={body}
              placeholder="Write a quick note or - [ ] checklist..."
              aria-label="Sticky note body"
              readOnly={!canEdit}
              onChange={(e) => handleBodyChange(e.target.value)}
              onBlur={() => {
                setEditingBody(false);
                if (dirtyRef.current) void persistNow({ text: joinStickyTitleAndBody(title, body) });
              }}
            />
          )}
        </div>
      )}

      <footer className="sp-foot">
        <span className="sp-status">{saveLabel}</span>
        {sticky?.updated ? <span className="sp-date">{formatStickyStamp(sticky.updated)}</span> : null}
      </footer>
    </div>
  );
}
