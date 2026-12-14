// SPDX-License-Identifier: AGPL-3.0-or-later
// Put an email in a client's file (4.0; src/main/connect/, src/shared/email-note.ts): recent Outlook mail, or the
// mail Outlook finds for some words; pick one, pick the client's folder, and it is saved there as an email note with
// its attachments beside it. The same email saved twice is kept once. A native modal dialog (Esc closes it, focus
// comes back to where it was opened).

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { MailHit } from '../../../main/connect/service';
import { errorMessage } from '../lib/errors';
import * as A from '../state/actions';
import { connectedOf, useConnections } from '../state/connections';
import { openModal } from '../state/modals';
import { getState, toast, useApp } from '../state/store';
import { Icon } from './Icon';

const when = (iso: string) => {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  const today = new Date();
  return d.toDateString() === today.toDateString() ? d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) });
};

export function MailToFileDialog({ folder: startFolder, onClose }: { folder?: string; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const listId = useId();
  const folderId = useId();
  const searchId = useId();
  const connections = useConnections();
  const outlook = connectedOf(connections).find((c) => c.provider === 'microsoft');
  const folders = useApp((s) => s.folders);
  const [words, setWords] = useState('');
  const [hits, setHits] = useState<MailHit[] | null>(null);
  const [picked, setPicked] = useState('');
  const [folder, setFolder] = useState(startFolder ?? '');
  const [busy, setBusy] = useState<'search' | 'save' | ''>('');
  const [error, setError] = useState('');
  const known = useMemo(() => new Set(folders), [folders]);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    d.showModal();
    // The search box (or the only way on) has the focus, not the close button the dialog would pick first.
    d.querySelector<HTMLElement>('[data-first]')?.focus();
  }, []);
  const search = (q: string) => {
    setBusy('search');
    setError('');
    void window.nv.connect
      .mailSearch(q)
      .then((h) => {
        setHits(h);
        setPicked((p) => (h.some((x) => x.id === p) ? p : ''));
      })
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setBusy(''));
  };
  const hasOutlook = !!outlook;
  useEffect(() => {
    if (hasOutlook) search('');
  }, [hasOutlook]);

  const close = () => {
    dialog.current?.close();
    onClose();
  };
  const cleanFolder = folder.trim().replace(/^\/+|\/+$/g, '');
  const folderOk = cleanFolder === '' || known.has(cleanFolder);
  const save = async () => {
    if (!picked || !folderOk || busy) return;
    setBusy('save');
    setError('');
    try {
      const r = await window.nv.connect.mailSave(picked, cleanFolder);
      close();
      const where = cleanFolder ? cleanFolder.split('/').pop() : 'your notes';
      toast(r.kept ? `That email was already in your notes.` : `Saved in ${where}${r.attachments ? ` with ${r.attachments === 1 ? 'its attachment' : `${r.attachments} attachments`}` : ''}.`, { label: 'Open', run: () => A.openPath(r.path, { where: 'tab' }) });
    } catch (e) {
      setError(errorMessage(e));
      setBusy('');
    }
  };

  return (
    <dialog ref={dialog} className="mtf-dialog" aria-labelledby={titleId} aria-busy={!!busy} onClose={onClose} onCancel={(e) => busy === 'save' && e.preventDefault()}>
      <button type="button" className="icon-button mtf-x" aria-label="Close" disabled={busy === 'save'} onClick={close}>
        <Icon name="close" size={14} />
      </button>
      <h2 id={titleId}>Put an email in a client’s file</h2>
      {!outlook ? (
        <>
          <p className="mtf-lead">Sign in to Microsoft 365 first, in Settings under Today and journal, Calendars. Then your recent Outlook mail shows here.</p>
          <div className="dialog-actions">
            <button type="button" className="btn" onClick={close}>
              Close
            </button>
            <button type="button" className="btn primary" data-first onClick={() => openModal({ kind: 'settings', section: 'home', row: 'Microsoft 365 / Outlook' })}>
              Open Settings
            </button>
          </div>
        </>
      ) : (
        <form
          className="mtf-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <p className="mtf-lead">From {outlook.account?.email || 'Outlook'}. It is saved as an email note, with its attachments beside it.</p>
          <div className="mtf-search" role="search">
            <label htmlFor={searchId} className="mtf-label">
              Find an email
            </label>
            <div className="mtf-search-row">
              <input
                id={searchId}
                type="search"
                className="setting-input"
                value={words}
                data-first
                placeholder="Who it’s from, or words in it"
                onChange={(e) => setWords(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    search(words.trim());
                  }
                }}
              />
              <button type="button" className="btn" disabled={busy === 'search'} onClick={() => search(words.trim())}>
                {busy === 'search' ? 'Looking…' : 'Find'}
              </button>
            </div>
          </div>
          <fieldset className="mtf-list" aria-busy={busy === 'search'}>
            <legend className="mtf-label">{words.trim() && hits ? `What Outlook found (${hits.length})` : 'Recent mail'}</legend>
            {hits === null ? (
              <p className="mtf-empty">{busy === 'search' ? 'Reading your mail…' : ''}</p>
            ) : hits.length === 0 ? (
              <p className="mtf-empty">{words.trim() ? 'Nothing matched. Try fewer words, or the sender’s name.' : 'No mail in your inbox yet.'}</p>
            ) : (
              <ul>
                {hits.map((h) => (
                  <li key={h.id}>
                    <label className={`mtf-mail${picked === h.id ? ' is-picked' : ''}`}>
                      <input type="radio" name={listId} value={h.id} checked={picked === h.id} onChange={() => setPicked(h.id)} />
                      <span className="mtf-mail-main">
                        <span className="mtf-subject">{h.subject}</span>
                        <span className="mtf-from">{h.from}</span>
                        {h.preview && <span className="mtf-preview">{h.preview}</span>}
                      </span>
                      <span className="mtf-when">
                        {h.attachments && <Icon name="paperclip" size={12} />}
                        {when(h.received)}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </fieldset>
          <label className="mtf-folder" htmlFor={folderId}>
            <span className="mtf-label">Client’s folder</span>
            <input id={folderId} className="setting-input" list={`${folderId}-list`} value={folder} spellCheck={false} placeholder="Clients/Harbour Bakery" aria-invalid={!folderOk} onChange={(e) => setFolder(e.target.value)} />
            <datalist id={`${folderId}-list`}>
              {getState()
                .folders.slice(0, 2000)
                .map((f) => (
                  <option key={f} value={f} />
                ))}
            </datalist>
            {!folderOk && <span className="cl-problem">There’s no folder by that name. Pick one from the list.</span>}
          </label>
          {error && (
            <p className="cl-problem" role="alert">
              {error}
            </p>
          )}
          <div className="dialog-actions">
            <button type="button" className="btn" disabled={busy === 'save'} onClick={close}>
              Cancel
            </button>
            <button type="submit" className="btn primary" disabled={!picked || !folderOk || !!busy}>
              {busy === 'save' ? 'Saving…' : 'Save in this folder'}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
