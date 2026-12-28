// The first minute: one sheet on an empty desk. What this is, the ways to start, and then you are writing. Shown when no
// notes could be opened (desk/Desk.tsx), and over Today while a new set of notes has nothing in it (today/FirstDays.tsx).

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { FoundVault } from '../../../../../shared/vault-place';
import { IMPORT_APPS, type ImportApp } from '../../../components/FirstRun';
import { useTeams } from '../../../components/teams/TeamEntry';
import * as A from '../../../state/actions';
import { errorMessage } from '../../../lib/errors';
import { pendingNav } from '../../../state/pending-nav';
import { Leaf, Row, Rows } from '../../kit/parts';

const APPS = IMPORT_APPS.filter((a) => a.id !== 'vault');
const parts = (path: string) => path.split(/[\\/]/).filter(Boolean);

function Way({ name, say, run, open }: { name: ReactNode; say: ReactNode; run(): void; open?: boolean }) {
  return (
    <button type="button" className="d-row-main tm-way" aria-expanded={open} onClick={run}>
      <b>{name}</b>
      <span>{say}</span>
    </button>
  );
}

export function Welcome({ recent, error, found, onFound, onPick, onOpenRecent, onDemo, onBring, onTeams, onFresh, onShut }: {
  recent: string[];
  error: string | null;
  /** Notes waiting in a synced folder, on a new computer. */
  found?: FoundVault | null;
  onFound?(): void;
  onPick(): void;
  onOpenRecent(path: string): void;
  onDemo(): void;
  onBring(app: ImportApp): void;
  onTeams(): void;
  /** With no notes open yet, a new library is made first. */
  onFresh?(): void;
  onShut?(): void;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const [apps, setApps] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const invited = useTeams()?.joinPending;
  useEffect(() => {
    sheet.current?.showModal();
    head.current?.focus();
  }, []);
  useEffect(() => {
    if (invited) onTeams();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invited]);
  const fresh = onFresh ?? (() => void window.nv.vault.library().then(() => pendingNav.defer(() => void A.newNote()), (err) => setFailed(errorMessage(err))));
  const lost = recent.length > 0;
  const wrong = failed ?? error;

  return (
    <dialog
      ref={sheet}
      className="tm-first"
      aria-label="Start here"
      onCancel={(e) => {
        e.preventDefault();
        onShut?.();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'ArrowDown' && e.target === head.current) sheet.current?.querySelector<HTMLElement>('.d-row-main')?.focus();
      }}
    >
      <div className="tm-first-drag" />
      <div className="tm-first-sheet">
        <p className="tm-first-mark"><Leaf size={24} /> Ironleaf</p>
        <h1 ref={head} className="d-title" tabIndex={-1}>{lost ? 'Your notes can’t be reached' : 'Write things down here, and find them again'}</h1>
        {!lost && <p className="d-lede">Ironleaf keeps your notes, tasks, people and projects together as ordinary files on this computer. You don’t need an account.</p>}
        {wrong && <p className="d-lede tm-first-wrong" role="alert">{wrong}</p>}
        {lost && (
          <Rows className="tm-before" name="Opened before">
            {recent.map((path) => <Row key={path} name={parts(path).pop()} facts={parts(path).slice(0, -1).join(' / ')} onOpen={() => onOpenRecent(path)} />)}
          </Rows>
        )}
        <Rows className="tm-ways" name="Ways to start">
          {found && <li><Way name={`Open your notes in ${found.name}`} say={`${found.notes.toLocaleString('en-AU')} notes are waiting there, as you left them on your other computer.`} run={() => onFound?.()} /></li>}
          <li><Way name={lost ? 'Open another folder of notes' : 'Open a folder of notes you have'} say="Markdown notes from any app, left where they are. Nothing is moved or changed." run={onPick} /></li>
          <li>
            <Way name="Bring notes from another app" say="Notion, Evernote, OneNote, Apple Notes and others. You see what is coming before anything is added." open={apps} run={() => setApps(!apps)} />
            {apps && (
              <div className="tm-apps">
                {APPS.map((app, i) => (
                  <button key={app.id} type="button" className="d-row-main" autoFocus={i === 0} onClick={() => onBring(app)}>
                    <b>{app.name}</b>
                    <small>{app.what}</small>
                  </button>
                ))}
              </div>
            )}
          </li>
          <li><Way name="Start fresh" say="A clean page, ready to type on." run={fresh} /></li>
        </Rows>
        <p className="tm-first-also">
          <button type="button" className="d-link" onClick={onDemo}>Look around some made-up notes first</button>
          <button type="button" className="d-link" onClick={onTeams}>Join a team that invited you</button>
        </p>
      </div>
    </dialog>
  );
}
