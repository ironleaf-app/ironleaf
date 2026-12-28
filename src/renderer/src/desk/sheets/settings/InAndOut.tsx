// Notes kept in step with another app, and the whole lot taken away in one zip.

import { useEffect, useState } from 'react';
import { LIVE_HOW, SOURCE_APPS, type LiveKind, type PairListed } from '../../../../../shared/pairing/types';
import { INCLUDE_PRIVATE_LABEL, PRIVATE_WARNING, type PortableProgress } from '../../../../../shared/portable-export';
import { sizeWords } from '../../../../../shared/vault-place';
import { plural } from '../../../../../shared/words';
import type { MenuItem } from '../../../components/Menu';
import { errorMessage } from '../../../lib/errors';
import * as A from '../../../state/actions';
import { showError, toast } from '../../../state/store';
import { Btn, Row, Rows, Switch } from '../../kit/parts';
import { Ask, Setting, useAct, useRead, when } from './parts';

type Held = { kind: LiveKind; check: string; fresh: number };

/** Notion and Todoist by the person's own token, and everything brought in before, each brought in again or taken back. */
export function KeptInStep() {
  const api = window.nv.pairing;
  const [turn, setTurn] = useState(0);
  const [saved] = useRead(() => api.liveStatus(), turn);
  const [pairs] = useRead(() => api.list(), turn);
  const [asking, setAsking] = useState<LiveKind | null>(null);
  const [held, setHeld] = useState<Held | null>(null);
  const [busy, act] = useAct();
  const run = (work: () => Promise<{ words?: string } | void>, done?: string) => act(async () => (toast((await work())?.words ?? done ?? ''), setTurn((n) => n + 1)));
  const sync = (kind: LiveKind, check?: string) =>
    void run(async () => {
      const out = await api.liveSync(kind, check);
      setHeld(out.held && out.check ? { kind, check: out.check, fresh: out.fresh ?? 0 } : null);
      return out;
    });
  const live = (kind: LiveKind) =>
    held?.kind === kind ? <Btn kind="main" disabled={busy} onClick={() => sync(kind, held.check)}>Bring in {plural(held.fresh, 'note')}</Btn> : <Btn disabled={busy} onClick={() => sync(kind)}>Bring in and send back</Btn>;
  const more = (p: PairListed): MenuItem[] => [
    ...(p.undoable?.notes ? [{ label: 'Take back the last lot', run: () => void run(() => api.undoPair(p.id)) }] : []),
    { label: p.paused ? 'Carry on' : 'Pause', run: () => void run(() => api.setPaused(p.id, !p.paused), p.paused ? 'Carrying on.' : 'Paused.') },
    { label: 'Forget where these came from', run: () => void run(() => api.disconnect(p.id), 'Forgotten. The notes stay.') },
  ];
  return (
    <>
      {(['notion', 'todoist'] as const).map((kind) => (
        <Setting
          key={kind}
          name={`Keep ${SOURCE_APPS[kind]} in step`}
          say={saved?.[kind] ? 'Connected on this PC. Where both changed, yours is kept and theirs is put beside it.' : asking === kind ? LIVE_HOW[kind].steps : `Your ${SOURCE_APPS[kind]} ${kind === 'todoist' ? 'tasks' : 'pages'} here, with changes going both ways.`}
          below={
            asking === kind && !saved?.[kind] && (
              <Ask ok="Connect" boxes={[{ id: 'token', name: `${SOURCE_APPS[kind]} token`, secret: true, help: `${LIVE_HOW[kind].get} It is kept in this PC’s secret store, never in your notes, and never shown again.` }]} run={async (t) => {
                await api.liveConnect(kind, t.token);
                toast('Connected.');
                setTurn((n) => n + 1);
              }}>
                <Btn kind="quiet" data-esc-cancel onClick={() => setAsking(null)}>Cancel</Btn>
              </Ask>
            )
          }
        >
          {saved?.[kind] ? <><Btn kind="quiet" disabled={busy} onClick={() => void run(() => api.liveDisconnect(kind), 'Disconnected. Your notes stay as they are.')}>Disconnect</Btn>{live(kind)}</> : asking !== kind && <Btn onClick={() => setAsking(kind)}>Connect…</Btn>}
        </Setting>
      ))}
      {!!pairs?.length && (
        <Setting
          name="Brought in before"
          say="Each remembers where it came from, so bringing in a newer export never writes over what you changed here."
          below={
            <Rows name="Brought in before">
              {pairs.map((p) => (
                <Row key={p.id} name={p.name && p.name !== p.app ? `${p.app}, ${p.name}` : p.app} facts={<><span>{plural(p.notes, 'note')}, into {p.into}</span><span>{when(p.lastRun)}</span>{p.paused && <span>Paused</span>}</>} menu={() => more(p)} acts={p.live ? live(p.kind as LiveKind) : <Btn kind="quiet" onClick={() => A.openImport()}>Bring in again…</Btn>} />
              ))}
            </Rows>
          }
        />
      )}
    </>
  );
}

export function Export() {
  const [secret, setSecret] = useState(false);
  const [at, setAt] = useState<PortableProgress | 'starting' | null>(null);
  const [said, setSaid] = useState<{ words: string; file?: string; unlock?: boolean } | null>(null);
  useEffect(() => window.nv.portable.onProgress((p) => setAt((was) => was && p)), []);
  const run = async () => {
    setAt('starting');
    setSaid(null);
    try {
      const done = await window.nv.portable.exportAll({ includePrivate: secret });
      setSaid(done && { words: done.words, file: done.file });
    } catch (err) {
      const words = errorMessage(err);
      setSaid({ words: words === 'Export cancelled' ? 'Stopped. Nothing was saved.' : words, unlock: !!(err as { needUnlock?: boolean })?.needUnlock });
    } finally {
      setAt(null);
    }
  };
  return (
    <>
      <Setting
        name="Export everything"
        say="One zip any other app can open: every note as Markdown with its pictures and files, and tables of your projects, tasks, meetings and people."
        below={
          at ? (
            <p className="d-said" aria-live="polite">{at !== 'starting' && at.total ? `Packing ${sizeWords(at.done)} of ${sizeWords(at.total)}.` : 'Listing your notes.'} <button type="button" className="d-link" onClick={() => void window.nv.portable.cancel()}>Stop</button></p>
          ) : (
            said && <p className="d-said" role="status">{said.words} {said.file && <button type="button" className="d-link" onClick={() => void window.nv.exports.reveal(said.file!).catch(showError)}>Show it</button>}{said.unlock && <button type="button" className="d-link" onClick={() => A.openLocked('notes')}>Unlock them first</button>}</p>
          )
        }
      >
        <Btn disabled={!!at} onClick={() => void run()}>Choose where…</Btn>
      </Setting>
      <Setting name={INCLUDE_PRIVATE_LABEL} say={secret ? PRIVATE_WARNING : 'Left out of that zip unless you say. They go in as plain words, after unlocking.'}>
        <Switch on={secret} name={INCLUDE_PRIVATE_LABEL} onChange={setSecret} />
      </Setting>
    </>
  );
}
