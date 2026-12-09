// Find and replace across the notes (3.1, 9 Dec 2026; src/shared/vault-replace.ts, src/main/app.ts replace:*): the
// words to find (plain or a pattern, match case, whole words, one folder), every change shown line by line with its own
// tick, Replace for the ticked ones, and one Undo that puts every changed note back. Opened from Commands (Ctrl+K).

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReplaceFile, ReplacePreview, ReplaceQuery } from '../../../shared/vault-replace';
import { useEscape } from '../lib/useEscape';
import { openPath } from '../state/actions';
import { showError, toast, useApp } from '../state/store';
import { Icon } from './Icon';

const key = (path: string, id: number) => `${path}\u0000${id}`;

function Line({ text, col, found, replacement }: { text: string; col: number; found: string; replacement: string }) {
  // The line around the change, trimmed to a readable window so long lines still show the change.
  const start = Math.max(0, col - 60);
  const end = Math.min(text.length, col + found.length + 80);
  return (
    <span className="fr-line">
      {start > 0 && '…'}
      {text.slice(start, col)}
      <del className="fr-del">{found}</del>
      {replacement && <ins className="fr-ins">{replacement}</ins>}
      {text.slice(col + found.length, end)}
      {end < text.length && '…'}
    </span>
  );
}

export function FindReplacePanel({ onClose, initial }: { onClose(): void; initial?: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const notes = useApp((s) => s.notes);
  const [q, setQ] = useState<ReplaceQuery>({ find: initial ?? '', replace: '', regex: false, matchCase: false, wholeWord: false, folder: '' });
  const [preview, setPreview] = useState<ReplacePreview | null>(null);
  // The query the preview shown was made from: Replace applies exactly that, never words typed since (3.1 review).
  const [shownQ, setShownQ] = useState<ReplaceQuery>(q);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const findRef = useRef<HTMLInputElement>(null);
  useEscape(() => {
    if (!busy) onClose();
  });
  useEffect(() => findRef.current?.focus(), []);
  // The preview follows the typing, a moment after it stops.
  useEffect(() => {
    if (!q.find) {
      setPreview(null);
      return;
    }
    let live = true;
    setSearching(true);
    const t = setTimeout(() => {
      window.nv.replace
        .preview(q)
        .then((p) => live && (setPreview(p), setShownQ(q), setOff(new Set())))
        .catch((err) => live && showError(err))
        .finally(() => live && setSearching(false));
    }, 220);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);
  const folders = useMemo(() => {
    const set = new Set<string>();
    for (const n of notes) {
      const parts = n.path.split('/').slice(0, -1);
      for (let i = 1; i <= Math.min(parts.length, 3); i++) set.add(parts.slice(0, i).join('/'));
    }
    return [...set].sort().slice(0, 400);
  }, [notes]);
  const files = preview?.files ?? [];
  const all = files.reduce((n, f) => n + f.matches.length, 0);
  const ticked = files.reduce((n, f) => n + f.matches.filter((m) => !off.has(key(f.path, m.id))).length, 0);
  const tickedNotes = files.filter((f) => f.matches.some((m) => !off.has(key(f.path, m.id)))).length;
  const set = (patch: Partial<ReplaceQuery>) => setQ((x) => ({ ...x, ...patch }));
  const flip = (keys: string[], on: boolean) =>
    setOff((was) => {
      const next = new Set(was);
      for (const k of keys) on ? next.delete(k) : next.add(k);
      return next;
    });
  const fileOn = (f: ReplaceFile) => f.matches.every((m) => !off.has(key(f.path, m.id)));
  const apply = () => {
    const picks = files.map((f) => ({ path: f.path, version: f.version ?? '', ids: f.matches.filter((m) => !off.has(key(f.path, m.id))).map((m) => m.id) })).filter((p) => p.ids.length);
    if (!picks.length) return;
    setBusy(true);
    void window.nv.replace
      .apply(shownQ, picks)
      .then((r) => {
        onClose();
        const undo = r.undo;
        toast(r.words, undo ? { label: 'Undo', run: () => void window.nv.replace.undo(undo).then((w) => toast(w), showError) } : undefined, 15000);
      })
      .catch((err) => {
        setBusy(false);
        showError(err);
      });
  };
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="dlg fr-dialog" role="dialog" aria-label="Find and replace in all notes">
        <header className="fr-head">
          <h2>
            <Icon name="search" size={16} />
            Find and replace in all notes
          </h2>
          <button className="icon-button" aria-label="Close" title="Close" onClick={onClose} disabled={busy}>
            <Icon name="close" size={14} />
          </button>
        </header>
        <div className="fr-form">
          <label className="fr-field">
            <span>Find</span>
            <input ref={findRef} className="setting-input" value={q.find} spellCheck={false} placeholder={q.regex ? 'A pattern, e.g. Acme( Ltd)?' : 'Words to find'} onChange={(e) => set({ find: e.target.value })} />
          </label>
          <label className="fr-field">
            <span>Replace with</span>
            <input className="setting-input" value={q.replace} spellCheck={false} placeholder={q.regex ? 'New words ($1 for a group)' : 'New words (empty removes them)'} onChange={(e) => set({ replace: e.target.value })} />
          </label>
          <div className="fr-options" role="group" aria-label="How to match">
            <label className="fr-chip">
              <input type="checkbox" checked={q.matchCase} onChange={(e) => set({ matchCase: e.target.checked })} />
              Match case
            </label>
            <label className="fr-chip">
              <input type="checkbox" checked={q.wholeWord} onChange={(e) => set({ wholeWord: e.target.checked })} />
              Whole words
            </label>
            <label className="fr-chip">
              <input type="checkbox" checked={q.regex} onChange={(e) => set({ regex: e.target.checked })} />
              Pattern
            </label>
            <label className="fr-folder">
              <span>In</span>
              <input className="setting-input" list="fr-folders" value={q.folder} placeholder="All notes" spellCheck={false} onChange={(e) => set({ folder: e.target.value })} />
              <datalist id="fr-folders">
                {folders.map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
            </label>
          </div>
        </div>
        <div className="fr-summary" aria-live="polite">
          {preview?.error ? (
            <span className="fr-error">{preview.error}</span>
          ) : !q.find ? (
            <span>Type what to find. Every change shows here first, and nothing changes until you choose Replace.</span>
          ) : searching && !preview ? (
            <span>Looking…</span>
          ) : files.length === 0 ? (
            <span>Not found in any note{q.folder ? ` in ${q.folder}` : ''}.</span>
          ) : (
            <>
              <strong>{all}</strong> {all === 1 ? 'match' : 'matches'} in <strong>{files.length}</strong> {files.length === 1 ? 'note' : 'notes'}
              {preview && preview.total > all && <span className="fr-more"> · {preview.total - all} more not shown; narrow the search</span>}
              {!!preview?.skipped && <span className="fr-more"> · private notes are left alone</span>}
              <span className="fr-space" />
              <button className="link-button" onClick={() => setOff(new Set())}>
                Tick all
              </button>
              <button className="link-button" onClick={() => setOff(new Set(files.flatMap((f) => f.matches.map((m) => key(f.path, m.id)))))}>
                Untick all
              </button>
            </>
          )}
        </div>
        <div className="fr-results" role="list" aria-label="Changes">
          {files.map((f) => (
            <section key={f.path} className="fr-file" role="listitem">
              <header className="fr-file-head">
                <input type="checkbox" aria-label={`Every change in ${f.title}`} checked={fileOn(f)} onChange={(e) => flip(f.matches.map((m) => key(f.path, m.id)), e.target.checked)} />
                <button className="fr-file-name" onClick={() => openPath(f.path)} title={`Open ${f.path}`}>
                  {f.title}
                </button>
                <span className="fr-file-path">{f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : ''}</span>
                <span className="fr-count">{f.matches.length}</span>
              </header>
              <ul className="fr-matches">
                {f.matches.map((m) => {
                  const k = key(f.path, m.id);
                  return (
                    <li key={m.id} className={`fr-match${off.has(k) ? ' is-off' : ''}`}>
                      <label>
                        <input type="checkbox" aria-label={`Change line ${m.line + 1}`} checked={!off.has(k)} onChange={(e) => flip([k], e.target.checked)} />
                        <span className="fr-ln">{m.line + 1}</span>
                        <Line text={m.before} col={m.col} found={m.found} replacement={m.replacement} />
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
        <footer className="fr-foot">
          <span className="fr-foot-words">{ticked > 0 ? `${ticked} ${ticked === 1 ? 'change' : 'changes'} in ${tickedNotes} ${tickedNotes === 1 ? 'note' : 'notes'}. One Undo puts them all back.` : 'Nothing ticked.'}</span>
          <button className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn primary" onClick={apply} disabled={busy || !canEdit || ticked === 0 || !!preview?.error}>
            {busy ? 'Replacing…' : ticked > 0 ? `Replace ${ticked}` : 'Replace'}
          </button>
        </footer>
      </div>
    </div>
  );
}
