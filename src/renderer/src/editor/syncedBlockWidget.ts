// SPDX-License-Identifier: AGPL-3.0-or-later
// Live inline-editable Synced Block widget for Live Preview.
// Renders `![[Synced blocks/<name>]]` inside a crisp emerald-framed card showing live usage count across
// notes, inline Markdown editing with instant write-back to the single source file, Copy reference,
// Open source, and Unsync here (replacing only the local embed with an independent editable copy).

import { EditorState } from '@codemirror/state';
import { WidgetType, type EditorView } from '@codemirror/view';
import { normalizeTarget } from '../../../shared/markdown';
import { stripRepeatHeading } from '../../../shared/notes-list';
import { isSyncedPath, makeSyncedFile, syncedPathOf, syncRefFor } from '../../../shared/synced-blocks';
import { iconMarkup } from '../components/Icon';
import { errorMessage } from '../lib/errors';
import { hydrate } from '../lib/hydrate';
import { renderMarkdown, sectionOf } from '../lib/markdownRender';
import { resolveNote } from '../lib/resolve';
import * as A from '../state/actions';
import { docs } from '../state/docs';
import { getState, toast } from '../state/store';

export interface SyncedNoteSummary {
  path: string;
  title: string;
  links?: readonly { target: string; embed?: boolean }[];
}

export interface SyncedUsageInfo {
  count: number;
  notes: string[];
}

/** Resolves an embed target (`Synced blocks/Client disclaimer` or `Client disclaimer`) to its synced-block path. */
export function resolveSyncedBlockTarget(
  target: string,
  notes: readonly { path: string; title: string }[],
): string | null {
  return syncedPathOf(target, notes);
}

/** Counts unique notes referencing `sourcePath` (excluding the synced block's own file). */
export function countSyncedBlockUsages(
  sourcePath: string,
  notes: readonly SyncedNoteSummary[],
  currentNotePath?: string,
): SyncedUsageInfo {
  if (!isSyncedPath(sourcePath)) return { count: 0, notes: [] };
  const normSource = normalizeTarget(sourcePath);
  const title = (sourcePath.split('/').pop() ?? sourcePath).replace(/\.md$/i, '').trim().toLowerCase();
  const matched = new Set<string>();

  for (const n of notes) {
    if (normalizeTarget(n.path) === normSource) continue;
    const links = n.links ?? [];
    for (const l of links) {
      const raw = (l.target ?? '').split('|')[0]!.split('#')[0]!.trim();
      if (!raw) continue;
      if (
        normalizeTarget(raw) === normSource ||
        raw.toLowerCase() === title ||
        syncedPathOf(raw, notes) === sourcePath
      ) {
        matched.add(n.path);
        break;
      }
    }
  }

  if (currentNotePath && normalizeTarget(currentNotePath) !== normSource) {
    matched.add(currentNotePath);
  }

  const list = [...matched].sort((a, b) => a.localeCompare(b));
  return { count: list.length, notes: list };
}

/** Human-readable sentence-case usage chip label (`Used in 1 note` / `Used in N notes`). */
export function formatSyncedUsageLabel(count: number): string {
  const safe = Math.max(0, Math.floor(count));
  return safe === 1 ? 'Used in 1 note' : `Used in ${safe} notes`;
}

/**
 * Pure local unsync helper: replaces ONLY the embed at 0-based `embedLine0` with `blockBody`, leaving
 * the synced block's own file and any other embeds untouched.
 */
export function expandSyncedBlockInline(noteText: string, embedLine0: number, blockBody: string): string | null {
  const lines = noteText.split('\n');
  if (embedLine0 < 0 || embedLine0 >= lines.length) return null;
  const line = lines[embedLine0]!;
  if (!/^!\[\[([^[\]\n]+)\]\]$/.test(line.trim())) return null;
  const expanded = blockBody.replace(/\s+$/, '');
  const next = [...lines];
  next.splice(embedLine0, 1, ...expanded.split('\n'));
  return next.join('\n');
}

// ── In-window live sync bus so edits inside one note propagate instantaneously to every other open widget ────────

type SyncedListener = (body: string, originId: string) => void;
const syncedListeners = new Map<string, Set<SyncedListener>>();

/** Broadcasts an updated synced block body to every mounted `SyncedBlockWidget` showing `sourcePath`. */
export function notifySyncedBlockUpdated(sourcePath: string, nextBody: string, originId = ''): void {
  const set = syncedListeners.get(sourcePath);
  if (!set) return;
  for (const fn of set) fn(nextBody, originId);
}

/** Subscribes to instant in-window updates for `sourcePath`. */
export function subscribeSyncedBlock(sourcePath: string, fn: SyncedListener): () => void {
  let set = syncedListeners.get(sourcePath);
  if (!set) {
    set = new Set();
    syncedListeners.set(sourcePath, set);
  }
  set.add(fn);
  return () => {
    const cur = syncedListeners.get(sourcePath);
    if (!cur) return;
    cur.delete(fn);
    if (!cur.size) syncedListeners.delete(sourcePath);
  };
}

let widgetInstanceSeq = 0;

interface SyncedWidgetDomState {
  cleanup: () => void;
  saveTimer: ReturnType<typeof setTimeout> | null;
}

const widgetCleanup = new WeakMap<HTMLElement, SyncedWidgetDomState>();

async function readSyncedSource(sourcePath: string): Promise<string | null> {
  const open = docs.text(sourcePath);
  if (open !== undefined) return open;
  return window.nv.notes.read(sourcePath).catch(() => null);
}

async function writeSyncedSource(sourcePath: string, nextBody: string, originId: string): Promise<void> {
  const content = makeSyncedFile(sourcePath, nextBody);
  notifySyncedBlockUpdated(sourcePath, nextBody.replace(/\s+$/, ''), originId);
  if (docs.text(sourcePath) !== undefined) {
    await docs.writeThrough(sourcePath, content, 'synced-widget', { quietSync: true });
    return;
  }
  await window.nv.notes.write(sourcePath, content);
}

/** Live Preview block widget for embedded synced blocks (`![[Synced blocks/...]]`). */
export class SyncedBlockWidget extends WidgetType {
  constructor(
    readonly target: string,
    readonly heading: string,
    readonly sourcePath: string,
    readonly fromNote: string,
    readonly version: number,
  ) {
    super();
  }

  eq(other: SyncedBlockWidget): boolean {
    return (
      other.target === this.target &&
      other.heading === this.heading &&
      other.sourcePath === this.sourcePath &&
      other.fromNote === this.fromNote &&
      other.version === this.version
    );
  }

  get estimatedHeight(): number {
    return 144;
  }

  toDOM(view: EditorView): HTMLElement {
    const instanceId = `sb-${++widgetInstanceSeq}`;
    const readOnly = view.state.facet(EditorState.readOnly) || !getState().canEdit;
    const usage = countSyncedBlockUsages(this.sourcePath, getState().notes, this.fromNote);
    const usageLabel = formatSyncedUsageLabel(usage.count);
    const refText = syncRefFor(this.sourcePath);
    const blockTitle = (this.sourcePath.split('/').pop() ?? this.sourcePath).replace(/\.md$/i, '');

    const card = document.createElement('div');
    card.className = 'cm-nv-embed is-block is-synced nv-sync-card';
    card.dataset.syncedPath = this.sourcePath;
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', `Synced block: ${blockTitle}`);

    const head = document.createElement('div');
    head.className = 'nv-embed-head nv-sync-head';

    const meta = document.createElement('div');
    meta.className = 'nv-sync-meta';

    const chip = document.createElement('span');
    chip.className = 'nv-sync-chip';
    chip.innerHTML = `<span class="nv-sync-icon">${iconMarkup('link', 13)}</span><span>Synced block</span>`;

    const usagePill = document.createElement('span');
    usagePill.className = 'nv-sync-usage';
    usagePill.textContent = usageLabel;
    if (usage.notes.length) {
      const names = usage.notes.map((p) => (p.split('/').pop() ?? p).replace(/\.md$/i, '')).slice(0, 8);
      usagePill.title = `Referenced in: ${names.join(', ')}`;
    }

    meta.append(chip, usagePill);

    const actions = document.createElement('div');
    actions.className = 'nv-sync-actions';

    const mkBtn = (label: string, title: string, cls = '') => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `nv-sync-btn${cls ? ` ${cls}` : ''}`;
      btn.textContent = label;
      btn.title = title;
      btn.addEventListener('mousedown', (e) => e.preventDefault());
      return btn;
    };

    const editBtn = mkBtn('Edit inline', 'Edit this synced block right here');
    const copyBtn = mkBtn('Copy reference', `Copy ${refText} to paste in another note`);
    const openBtn = mkBtn('Open source', `Open ${blockTitle}`);
    const unsyncBtn = mkBtn('Unsync here', 'Replace this embed with a local editable copy', 'nv-sync-unsync');

    if (readOnly) {
      actions.append(copyBtn, openBtn);
    } else {
      actions.append(editBtn, copyBtn, openBtn, unsyncBtn);
    }

    head.append(meta, actions);

    const bodyWrap = document.createElement('div');
    bodyWrap.className = 'nv-sync-body';

    const preview = document.createElement('div');
    preview.className = 'nv-embed-body nv-sync-preview markdown';

    const editWrap = document.createElement('div');
    editWrap.className = 'nv-sync-edit-wrap';

    const editor = document.createElement('textarea');
    editor.className = 'nv-sync-editor';
    editor.rows = 3;
    editor.setAttribute('aria-label', `Edit synced block ${blockTitle}`);

    const editFoot = document.createElement('div');
    editFoot.className = 'nv-sync-edit-foot';

    const status = document.createElement('span');
    status.className = 'nv-sync-status';
    status.textContent = `Live synced (${usageLabel.toLowerCase()})`;

    const doneBtn = mkBtn('Done', 'Finish inline editing', 'is-primary');
    editFoot.append(status, doneBtn);
    editWrap.append(editor, editFoot);
    bodyWrap.append(preview, editWrap);
    card.append(head, bodyWrap);

    let editing = false;
    let currentRaw = '';
    let alive = true;
    const domState: SyncedWidgetDomState = { cleanup: () => {}, saveTimer: null };
    widgetCleanup.set(card, domState);

    const renderBody = (raw: string) => {
      currentRaw = raw;
      const shown = this.heading ? (sectionOf(raw, this.heading) ?? '') : stripRepeatHeading(raw, blockTitle);
      if (!shown.trim()) {
        preview.innerHTML = '<span class="nv-embed-missing">Empty synced block. Select Edit inline to write.</span>';
      } else {
        preview.innerHTML = renderMarkdown(shown, { from: this.sourcePath });
        void hydrate(preview, 1).then(() => view.requestMeasure());
      }
      if (!editing && editor.value !== raw.replace(/\s+$/, '')) {
        editor.value = raw.replace(/\s+$/, '');
      }
      view.requestMeasure();
    };

    const flushSave = async () => {
      if (domState.saveTimer) {
        clearTimeout(domState.saveTimer);
        domState.saveTimer = null;
      }
      if (readOnly) return;
      const next = editor.value;
      if (next.replace(/\s+$/, '') === currentRaw.replace(/\s+$/, '')) {
        status.textContent = 'Synced';
        return;
      }
      status.textContent = 'Saving...';
      try {
        currentRaw = next;
        await writeSyncedSource(this.sourcePath, next, instanceId);
        if (alive) status.textContent = `Synced (${usageLabel.toLowerCase()})`;
      } catch (err) {
        if (alive) status.textContent = 'Save failed';
        toast(errorMessage(err) || 'Could not save the synced block.');
      }
    };

    const setEditing = (on: boolean) => {
      if (readOnly && on) return;
      if (on && this.heading) {
        // Section-scoped embed opens source directly so partial text never overwrites the full file.
        A.openPath(this.sourcePath, { where: 'tab' });
        return;
      }
      editing = on;
      if (on) {
        card.classList.add('is-editing');
        editBtn.textContent = 'Done editing';
        editor.value = currentRaw.replace(/\s+$/, '');
        status.textContent = `Editing source (${usageLabel.toLowerCase()})`;
        editor.focus();
        editor.setSelectionRange(editor.value.length, editor.value.length);
      } else {
        void flushSave();
        card.classList.remove('is-editing');
        editBtn.textContent = 'Edit inline';
        renderBody(editor.value);
      }
      view.requestMeasure();
    };

    editBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      setEditing(!editing);
    });

    doneBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      setEditing(false);
    });

    preview.addEventListener('click', (e) => {
      if (readOnly) return;
      if ((e.target as HTMLElement | null)?.closest('a, button, input')) return;
      e.preventDefault();
      e.stopPropagation();
      setEditing(true);
    });

    editor.addEventListener('input', () => {
      status.textContent = 'Saving...';
      if (domState.saveTimer) clearTimeout(domState.saveTimer);
      domState.saveTimer = setTimeout(() => {
        void flushSave();
      }, 240);
    });

    editor.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
        e.preventDefault();
        e.stopPropagation();
        setEditing(false);
      }
    });

    editor.addEventListener('blur', () => {
      if (editing) {
        // Allow clicking the Done button cleanly without double-toggling.
        setTimeout(() => {
          if (alive && editing && document.activeElement !== editor) setEditing(false);
        }, 80);
      }
    });

    copyBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      void navigator.clipboard?.writeText(refText).then(
        () => toast(`Copied ${refText}`),
        () => toast('Could not copy reference to clipboard.'),
      );
    });

    openBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      A.openPath(this.sourcePath, { where: 'tab' });
    });

    unsyncBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      void (async () => {
        if (editing) await flushSave();
        const pos = view.posAtDOM(card);
        const line = view.state.doc.lineAt(pos);
        const raw = currentRaw || (await readSyncedSource(this.sourcePath));
        if (raw === null) {
          toast('Could not load the synced block source.');
          return;
        }
        const localCopy = (this.heading ? (sectionOf(raw, this.heading) ?? '') : stripRepeatHeading(raw, blockTitle)).replace(/\s+$/, '');
        const expanded = expandSyncedBlockInline(view.state.doc.toString(), line.number - 1, localCopy);
        if (expanded === null) return;
        view.dispatch({
          changes: { from: line.from, to: line.to, insert: localCopy },
          selection: { anchor: line.from + localCopy.length },
          userEvent: 'input.synced-unsync',
        });
        view.focus();
        toast('Unsynced into a local copy.');
      })();
    });

    // Subscribe to live updates from other open notes or tabs editing the same synced block.
    const offBus = subscribeSyncedBlock(this.sourcePath, (nextBody, fromOrigin) => {
      if (!alive || fromOrigin === instanceId) return;
      renderBody(nextBody);
    });
    const offDoc = docs.subscribe(this.sourcePath, (nextText) => {
      if (!alive || editing) return;
      renderBody(nextText);
    });

    domState.cleanup = () => {
      alive = false;
      if (domState.saveTimer) {
        clearTimeout(domState.saveTimer);
        domState.saveTimer = null;
      }
      offBus();
      offDoc();
    };

    void readSyncedSource(this.sourcePath).then((raw) => {
      if (!alive) return;
      if (raw === null) {
        preview.innerHTML = '<span class="nv-embed-missing">Could not load this synced block.</span>';
        view.requestMeasure();
        return;
      }
      renderBody(raw);
    });

    return card;
  }

  destroy(dom: HTMLElement): void {
    const st = widgetCleanup.get(dom);
    st?.cleanup();
    widgetCleanup.delete(dom);
  }

  ignoreEvent(event: Event): boolean {
    if ((event.target as HTMLElement | null)?.closest('a')) return false;
    return true;
  }
}

/** Returns a `SyncedBlockWidget` when a block embed targets a synced block under `Synced blocks/`, else `null`. */
export function syncedBlockWidget(
  target: string,
  heading: string,
  fromNote: string,
  version: number,
): SyncedBlockWidget | null {
  const resolved = resolveNote(target, fromNote) ?? syncedPathOf(target, getState().notes);
  if (!resolved || !isSyncedPath(resolved)) return null;
  return new SyncedBlockWidget(target, heading, resolved, fromNote, version);
}
