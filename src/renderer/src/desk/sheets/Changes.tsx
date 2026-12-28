// Changes: what an assistant or another app would like to change, waiting for your word. Each file reads as it would,
// with what goes struck out and what comes underlined. And what was changed without asking, by a program working in the
// folder of notes itself: which notes, and what they lost (places/Visit.tsx).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { setAskWords, setFilesWords, staleWords, type ChangeSet, type ChangeSetEntry, type ChangeSetSummary } from '../../../../shared/change-sets';
import { renderMarkdown } from '../../lib/markdownRender';
import { noticeWhen } from '../../lib/noticeWhen';
import * as A from '../../state/actions';
import { showError, toast, useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { Begin, Lately } from '../kit/Begin';
import { Btn, None, Row, Rows, SheetPage, Wait } from '../kit/parts';
import { showMarks, weave } from './note/changes';
import { Beside } from './places/parts';
import { idOf, useVisits, VisitLook } from './places/Visit';
import { some } from './today/say';
import { aiHere } from '../../state/ai';
import { visitSaid } from '../../../../shared/visits';

const STATE: Record<ChangeSetEntry['state'], string> = { waiting: '', accepted: 'Changed', rejected: 'Left as it was', stale: 'Changed by someone since' };
const open = (e: Pick<ChangeSetEntry, 'state'>) => e.state === 'waiting' || e.state === 'stale';

function OneFile({ of, canAct, onAnswer }: { of: ChangeSetEntry; canAct: boolean; onAnswer(yes: boolean): void }) {
  const html = useMemo(() => (open(of) ? showMarks(renderMarkdown(weave(of.base ?? '', of.after).text, { from: of.path, interactive: false })) : ''), [of]);
  const word = STATE[of.state] || (of.base === null ? 'A new note' : '');
  return (
    <section className="pl-change">
      <header className="nv-protected">
        <h3><button type="button" className="d-link" title="Open it as it is now" onClick={(e) => A.openPath(of.path, { where: A.whereOf(e) })}>{of.name}</button></h3>
        {word && <span className="d-state" data-tone={of.state === 'accepted' ? 'ok' : of.state === 'stale' ? 'warn' : undefined}>{word}</span>}
        <span className="d-gap" />
        {open(of) && <><Btn kind="quiet" disabled={!canAct} onClick={() => onAnswer(false)}>Leave it</Btn><Btn disabled={!canAct} onClick={() => onAnswer(true)}>Change this one</Btn></>}
      </header>
      {of.state === 'stale' && <p className="d-said">{staleWords(of.name)}</p>}
      {of.changes.length > 0 && <ul className="pl-names">{of.changes.map((c, i) => <li key={i}>{c}</li>)}</ul>}
      {html && <div className="markdown pl-leafed pl-woven" inert dangerouslySetInnerHTML={{ __html: html }} />}
    </section>
  );
}

export function ChangesSheet({ tab }: { tab: TabState; focused: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const [sets, setSets] = useState<ChangeSetSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [full, setFull] = useState<ChangeSet | null>(null);
  const [chosen, setChosen] = useState<string | null>(tab.path ?? null);
  const [busy, setBusy] = useState(false);
  const [turn, setTurn] = useState(0);
  useEffect(() => setChosen(tab.path ?? null), [tab.path]);

  const load = useCallback(() => {
    window.nv.changeSets.list().then((l) => (setSets(l), setFailed(false)), () => setFailed(true));
    setTurn((n) => n + 1);
  }, []);
  useEffect(() => {
    load();
    return window.nv.on.changeSets(load);
  }, [load]);
  const visits = useVisits();
  const visit = visits?.find((v) => idOf(v) === chosen) ?? (sets && !sets.some((s) => s.id === chosen || s.waiting > 0) ? visits?.[0] : undefined);
  const at = visit ? undefined : (sets?.find((s) => s.id === chosen) ?? sets?.find((s) => s.waiting > 0) ?? sets?.[0])?.id;
  useEffect(() => {
    if (!at) return;
    let live = true;
    window.nv.changeSets.get(at).then((v) => live && setFull(v), (err) => live && (setFull(null), showError(err)));
    return () => void (live = false);
  }, [at, turn]);

  const answer = async (yes: boolean, entry?: string) => {
    if (!full || busy) return;
    setBusy(true);
    try {
      toast((await window.nv.changeSets[yes ? 'accept' : 'reject'](full.id, entry)).words);
    } catch (err) {
      showError(err);
    }
    setBusy(false);
    load();
  };
  const waiting = sets?.reduce((n, s) => n + s.waiting, 0) ?? 0;
  const look = visit ? <VisitLook key={idOf(visit)} of={visit} /> : !full || full.id !== at ? <Wait /> : (
    <>
      <h2>{setAskWords(full)}</h2>
      <p className="d-facts"><span>{full.askedBy}</span><span>{noticeWhen(full.at)}</span></p>
      {full.entries.some(open) && (
        <div className="pl-acts nv-protected">
          <Btn kind="main" disabled={!canEdit || busy} onClick={() => void answer(true)}>{full.entries.filter(open).length > 1 ? 'Make all these changes' : 'Make the change'}</Btn>
          <Btn disabled={!canEdit || busy} onClick={() => void answer(false)}>Leave {full.entries.length > 1 ? 'them' : 'it'} as {full.entries.length > 1 ? 'they are' : 'it is'}</Btn>
        </div>
      )}
      {full.entries.map((e) => <OneFile key={e.id} of={e} canAct={canEdit && !busy} onAnswer={(yes) => void answer(yes, e.id)} />)}
    </>
  );
  return (
    <SheetPage
      tab={tab}
      room="wide"
      title="Changes"
      lede={sets?.length ? (waiting ? `${some(waiting, 'note waits', 'notes wait', true)} for your word. Nothing changes until you say so.` : 'Nothing is waiting for you.') : undefined}
    >
      {failed && !sets ? (
        <None title="The changes can’t be read just now." act={<Btn onClick={load}>Try again</Btn>} />
      ) : !sets || !visits ? (
        <Wait name="Looking for changes" />
      ) : !sets.length && !visits.length ? (
        <Begin title="No changes to look over." say={`${aiHere() ? 'When an assistant or another app wants to change your notes, it asks here first.' : 'When a rule or another app wants to change your notes, it asks here first.'} Press a note to see what it said before, and to bring any of it back.`}>
          <Lately name="Changed lately" onOpen={(path, e) => A.openVersions(path, A.whereOf(e))} />
        </Begin>
      ) : sets.length + visits.length === 1 ? (
        <section className="pl-look pl-alone">{look}</section>
      ) : (
        <Beside
          name="The changes"
          read={{ open: !!chosen, onBack: () => setChosen(null) }}
          look={look}
        >
          <Rows name="Changes">
            {sets.map((s) => (
              <Row
                key={s.id}
                name={setAskWords(s)}
                facts={[s.askedBy, setFilesWords(s.files.length)].map((f) => <span key={f}>{f}</span>)}
                aside={s.waiting ? noticeWhen(s.at) : 'Settled'}
                done={!s.waiting}
                on={s.id === at}
                onOpen={() => setChosen(s.id)}
              />
            ))}
            {visits.map((v) => <Row key={v.at} name={visitSaid(v)} facts={<span>Without asking here first</span>} aside={noticeWhen(v.at)} on={v === visit} onOpen={() => setChosen(idOf(v))} />)}
          </Rows>
        </Beside>
      )}
    </SheetPage>
  );
}
