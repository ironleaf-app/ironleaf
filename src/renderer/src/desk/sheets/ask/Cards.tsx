// What came with an answer besides its words: what it would like to do and is waiting for a yes on, what it wrote in
// pencil, what it changed, the folders it listed, and what went wrong. Each says what it is and what can be done.

import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { changeWords } from '../../../../../shared/search-ask-87';
import type { ChatChanges, ChatFolderCard, ChatWaiting } from '../../../../../shared/types';
import { sizeWords, whenAgo } from '../../../lib/projectLook';
import * as A from '../../../state/actions';
import { acceptAllProposals, acceptProposal, choseFor, dismissProposal, doEvery, doWaiting, goOn, leaveWaiting, retryChat, undoAnswer, undoProposal, undoWaiting, type ChatMessage } from '../../../state/chat';
import { openModal } from '../../../state/modals';
import { showError } from '../../../state/store';
import { canTakeBack, discardAllSuggestions, keepAllFromChat, onSuggestions, reviewSuggestions, suggestionsOf, takeBackKept } from '../../../state/suggestions';
import { kindWords } from '../../../views/project/fileModel';
import { Btn, Row, Rows } from '../../kit/parts';

/** Runs what a button does with the button put out until it is done, so nothing is done twice. */
function useBusy(): [boolean, (what: () => Promise<unknown>) => void] {
  const [busy, setBusy] = useState(false);
  return [busy, (what) => { setBusy(true); void what().catch(showError).finally(() => setBusy(false)); }];
}

const NoteLink = ({ path, line }: { path: string; line?: number }) => (
  <button type="button" className="d-link" onClick={(e) => A.openPath(path, { where: A.whereOf(e), ...(line === undefined ? {} : { line, span: 0 }) })}>{A.titleOf(path)}</button>
);
const listed = (parts: ReactNode[]) => parts.flatMap((p, i) => (i ? [i === parts.length - 1 ? ' and ' : ', ', p] : [p]));

/** One line of what was done, with a way back. */
const Done = ({ children, act }: { children: ReactNode; act?: ReactNode }) => <p className="a-done">{children}{act}</p>;
const Undo = ({ run }: { run(): Promise<unknown> }) => {
  const [busy, go] = useBusy();
  return <button type="button" className="d-link" data-undo disabled={busy} onClick={() => go(run)}>Undo</button>;
};

/** Something it would like to do. */
export function WaitingCard({ card }: { card: ChatWaiting }) {
  const [busy, go] = useBusy();
  if (card.state !== 'waiting') return <Done act={card.state === 'done' && card.changes ? <Undo run={() => undoWaiting(card)} /> : undefined}>{card.result ?? (card.state === 'left' ? `Left: ${card.words}.` : `${card.words}.`)}</Done>;
  return (
    <article className="a-card" aria-label={card.words}>
      <h3>{card.words}</h3>
      {card.facts.length > 0 && <dl>{card.facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>}
      {card.paths.length > 0 && <p className="a-card-look">Look first at {listed(card.paths.slice(0, 3).map((p) => <NoteLink key={p} path={p} />))}</p>}
      <footer>
        <Btn kind="quiet" disabled={busy} onClick={() => go(() => leaveWaiting(card.id))}>Leave it</Btn>
        <Btn kind="main" disabled={busy} onClick={() => go(() => doWaiting(card.id))}>Do it</Btn>
      </footer>
    </article>
  );
}

export function Waiting({ cards }: { cards: readonly ChatWaiting[] }) {
  const [busy, go] = useBusy();
  const open = cards.filter((c) => c.state === 'waiting');
  return (
    <div className="a-cards">
      {cards.map((c) => <WaitingCard key={c.id} card={c} />)}
      {open.length > 1 && (
        <div className="a-all">
          <Btn kind="quiet" disabled={busy} onClick={() => go(async () => { for (const c of open) await leaveWaiting(c.id); })}>Leave them all</Btn>
          <Btn disabled={busy} onClick={() => go(() => doEvery(open.map((c) => c.id)))}>Do all {open.length}</Btn>
        </div>
      )}
    </div>
  );
}

/** Changes to projects it proposes, to make or leave one by one. */
export function Proposals({ m }: { m: ChatMessage }) {
  const [busy, go] = useBusy();
  const list = m.proposals ?? [];
  if (!list.length) return null;
  const open = list.filter((p) => !p.state).length;
  return (
    <div className="a-cards">
      {list.map((p) =>
        p.state ? (
          <Done key={p.id} act={p.state === 'accepted' && p.turnId ? <Undo run={() => undoProposal(m.id, p.id)} /> : undefined}>
            <NoteLink path={p.path} />{': '}{p.words}
          </Done>
        ) : (
          <article key={p.id} className="a-card" aria-label={`Changes to ${p.name}`}>
            <h3><button type="button" onClick={(e) => A.openPath(p.path, { where: A.whereOf(e) })}>{p.name}</button></h3>
            <ul>{p.changes.map((c, i) => <li key={i}>{c}</li>)}</ul>
            <footer>
              <Btn kind="quiet" disabled={busy} onClick={() => dismissProposal(m.id, p.id)}>Leave it</Btn>
              <Btn kind="main" disabled={busy} onClick={() => go(() => acceptProposal(m.id, p.id))}>{p.changes.length === 1 ? 'Make this change' : `Make these ${p.changes.length} changes`}</Btn>
            </footer>
          </article>
        ),
      )}
      {open > 1 && (
        <div className="a-all">
          {m.changeSetId && <Btn kind="quiet" onClick={() => A.openChanges(m.changeSetId)}>Look through them together</Btn>}
          <Btn disabled={busy} onClick={() => go(() => acceptAllProposals(m.id))}>Make them all</Btn>
        </div>
      )}
    </div>
  );
}

const changesIn = (n: number) => (n === 1 ? '1 change' : `${n} changes`);

/** What it wrote into notes in pencil: kept or rubbed out from here, or looked at where it stands. */
export function Pencil({ m }: { m: ChatMessage }) {
  const [busy, go] = useBusy();
  const list = m.suggested ?? [];
  const now = useSyncExternalStore(onSuggestions, () => list.map((s) => suggestionsOf(s.path)?.hunks.length ?? 0).join());
  if (!list.length) return null;
  const left = now.split(',').map(Number);
  const keep = async (path: string) => {
    if (!(await keepAllFromChat(path))) choseFor(m.id, path, 'kept');
  };
  const rub = (path: string) => {
    discardAllSuggestions(path);
    choseFor(m.id, path, 'discarded');
  };
  const open = list.filter((_, i) => left[i]);
  return (
    <div className="a-cards">
      {list.map((s, i) => {
        const chose = m.chose?.[s.path];
        if (!left[i])
          return (
            <Done key={s.path} act={chose === 'kept' && canTakeBack(s.path) ? <Undo run={async () => void ((await takeBackKept(s.path)) && choseFor(m.id, s.path, 'undone'))} /> : undefined}>
              {chose === 'kept' ? 'Kept' : chose === 'undone' ? 'Took back' : chose === 'discarded' ? 'Rubbed out' : 'Looked through'} {changesIn(s.count)} in <NoteLink path={s.path} />.
            </Done>
          );
        return (
          <article key={s.path} className="a-card" data-pencil aria-label={`Written in pencil in ${A.titleOf(s.path)}`}>
            <h3>{changesIn(left[i])} in pencil in <button type="button" onClick={() => void reviewSuggestions(s.path)}>{A.titleOf(s.path)}</button></h3>
            <footer>
              <Btn kind="quiet" disabled={busy} onClick={() => void reviewSuggestions(s.path)}>Look</Btn>
              <Btn kind="quiet" disabled={busy} onClick={() => rub(s.path)}>Rub out</Btn>
              <Btn kind="main" disabled={busy} onClick={() => go(() => keep(s.path))}>Keep</Btn>
            </footer>
          </article>
        );
      })}
      {open.length > 1 && (
        <div className="a-all">
          <Btn kind="quiet" disabled={busy} onClick={() => open.forEach((s) => rub(s.path))}>Rub them all out</Btn>
          <Btn disabled={busy} onClick={() => go(async () => { for (const s of open) await keep(s.path); })}>Keep them all</Btn>
        </div>
      )}
    </div>
  );
}

/** Whether an answer changed anything worth saying. */
export const changedAny = (c?: ChatChanges): c is ChatChanges => !!c && (c.paths.length > 0 || c.made + c.changed + c.moved + (c.binned ?? 0) + (c.binnedFolders?.length ?? 0) + (c.restoredFolders?.length ?? 0) + (c.filesMade ?? 0) + (c.filesChanged ?? 0) + (c.remembered?.length ?? 0) > 0);

/** What it changed, said once, with the notes to open and one Undo for all of it. */
export function Changed({ m }: { m: ChatMessage }) {
  if (!changedAny(m.changes)) return null;
  if (m.undone) return <Done>{m.undone}</Done>;
  const { remembered = [], ...notes } = m.changes;
  const paths = [...new Set(notes.paths)];
  return (
    <Done act={m.undoGone ? undefined : <Undo run={() => undoAnswer(m.id)} />}>
      {remembered.map((w) => `${w} `)}
      {changedAny(notes) && <>{changeWords(notes)}{paths.length ? ': ' : '. '}</>}
      {listed(paths.slice(0, 6).map((p) => <NoteLink key={p} path={p} />))}
      {paths.length > 6 && ` and ${paths.length - 6} more`}
      {paths.length ? '. ' : ''}
    </Done>
  );
}

/** What it found in a project's folder, to walk into and open from here. */
export function Folder({ card }: { card: ChatFolderCard }) {
  const [at, setAt] = useState('');
  const [all, setAll] = useState(false);
  const inside = at ? card.entries.filter((e) => e.path.startsWith(`${at}/`)) : card.entries;
  const shown = all ? inside : inside.slice(0, 8);
  const name = (path: string) => { const base = at || card.path; return base && path.startsWith(`${base}/`) ? path.slice(base.length + 1) : path; };
  const step = (to: string) => { setAt(to); setAll(false); };
  return (
    <section className="a-folder" aria-label={card.title}>
      <header>
        <h3>{at ? name(at) || at.split('/').pop() : card.title}</h3>
        {at ? <button type="button" className="d-link" onClick={() => step('')}>Back to {card.title}</button> : <span>{card.place}</span>}
      </header>
      {inside.length ? (
        <Rows name={card.title}>
          {shown.map((e) =>
            e.kind === 'folder' ? (
              <Row key={e.path} name={name(e.path)} facts="Folder" aside={e.modified ? whenAgo(e.modified) : undefined} onOpen={() => step(e.path)} />
            ) : (
              <Row key={e.path} name={name(e.path)} facts={<><span>{kindWords(e.ext ?? '')}</span><span>{sizeWords(e.size ?? 0)}</span></>} aside={e.modified ? whenAgo(e.modified) : undefined} onOpen={(ev) => A.openFolderFile(card.project, e.path, A.whereOf(ev))} />
            ),
          )}
        </Rows>
      ) : (
        <p className="d-said">{at ? 'Nothing is listed in this folder.' : card.kind === 'changed' ? 'Nothing in the folder has changed since then.' : 'The folder is empty.'}</p>
      )}
      {(shown.length < inside.length || (!at && card.more > 0)) && (
        <p className="d-rows-more">
          {shown.length < inside.length && <Btn kind="quiet" onClick={() => setAll(true)}>Show all {inside.length}</Btn>}
          {!at && card.more > 0 && <span className="d-count">and {card.more} more in the folder</span>}
        </p>
      )}
    </section>
  );
}

/** Opens the place where what went wrong can be put right: a web page, or a page of Settings. */
export function openMend(place: string): void {
  if (/^https:\/\//.test(place)) window.open(place, '_blank', 'noopener');
  else openModal({ kind: 'settings', section: place.replace(/^settings:/, '') });
}

/** What went wrong, and what to do about it. */
export function Wrong({ m, last }: { m: ChatMessage; last: boolean }) {
  if (!m.error) return null;
  return (
    <div className="a-wrong" role="alert">
      <p>{m.error}</p>
      <div>
        {m.mend && <Btn onClick={() => openMend(m.mend!.place)}>{m.mend.label}</Btn>}
        {last && <Btn kind="quiet" onClick={() => void retryChat()}>Try again</Btn>}
      </div>
    </div>
  );
}

/** An answer that was stopped, and the questions still waiting behind it. */
export const Stopped = ({ waiting }: { waiting: number }) => (
  <p className="a-done">Stopped here.{waiting > 0 && <button type="button" className="d-link" data-undo onClick={goOn}>{waiting === 1 ? 'Ask the next question' : `Ask the ${waiting} questions waiting`}</button>}</p>
);
