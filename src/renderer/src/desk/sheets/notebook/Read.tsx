// The middle of a notebook: each question in ink, its answer under it in pencil, and in the margin the passages every
// paragraph rests on. Keep an answer and it is ink, and a note of its own. The box to ask in is at the foot.

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { todayIso } from '../../../../../shared/health';
import { answerNote, buildAskHostsPayload, formatClockSeconds, NOTEBOOK_REFUSAL, notebookDir, studioFileName, whereWords } from '../../../../../shared/notebook';
import { isEnterKey } from '../../../lib/enterKey';
import { wikilinkFromClick } from '../../../lib/markdownRender';
import * as A from '../../../state/actions';
import { cycleAudioSpeed, openBeside, openPassage, pauseAudioBriefing, seekAudioBriefing, stopReading, toggleAudioBriefing, useAudioPlayer, type Turn } from '../../../state/notebook';
import { showError, toast, useApp } from '../../../state/store';
import { Btn, Tool, Wait } from '../../kit/parts';
import { claims, type Thread } from './thread';

/** A kept answer is called what was asked, as far as a file name can be. */
const named = (question: string) => (question.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().match(/^.{1,80}(?=\s|$)/)?.[0] ?? studioFileName('answer', todayIso()).slice(0, -3));

/** Answers kept as notes since the app opened, by the answer they are. */
const kept = new Map<string, string>();

const Answer = memo(({ t, folder, busy, onRub }: { t: Turn; folder: string; busy: boolean; onRub(): void }) => {
  const canEdit = useApp((s) => s.canEdit);
  const a = t.answer!;
  const [note, setNote] = useState(kept.get(a.id));
  const parts = useMemo(() => claims(a), [a]);
  const press = (e: React.MouseEvent) => {
    const chip = (e.target as Element).closest<HTMLElement>('[data-cite]');
    const c = chip && a.citations.find((x) => x.n === Number(chip.dataset.cite));
    if (c) return openPassage(c);
    const link = wikilinkFromClick(e);
    if (link === null) return;
    e.preventDefault();
    void A.openLink(link, '', A.whereOf(e));
  };
  // Written from here, so an answer from an earlier day can be kept too (the engine only remembers this session's).
  const keep = () => window.nv.files.create(notebookDir(folder), named(t.question), '.md', answerNote(t.question, a, { folder, iso: todayIso() })).then((path) => {
    kept.set(a.id, path);
    setNote(path);
  }, showError);
  return (
    <div className="cv-answer" data-kept={note ? '' : undefined}>
      {parts.map((p, i) => (
        <div key={i} className="cv-claim">
          <div className="markdown" onClick={press} dangerouslySetInnerHTML={{ __html: p.html }} />
          {p.from.length > 0 && <ul aria-label="Where that comes from">{p.from.map((c) => <li key={c.n}><button type="button" title="Open it there" onClick={() => openPassage(c)}><b>{c.n}</b><span>{c.title}{whereWords(c) ? `, ${whereWords(c)}` : ''}</span><q>{c.quote}</q></button></li>)}</ul>}
        </div>
      ))}
      {a.left && <p className="cv-left">{a.left.words}</p>}
      <p className="cv-answer-acts">
        {note ? <Btn onClick={() => openBeside(note)}>Open the note</Btn> : canEdit && <Btn onClick={() => void keep()}>Keep</Btn>}
        {canEdit && <Btn kind="quiet" disabled={busy} onClick={onRub}>Rub out</Btn>}
        <Btn kind="quiet" onClick={() => void navigator.clipboard.writeText(a.text).then(() => toast('Copied.'), showError)}>Copy</Btn>
      </p>
    </div>
  );
});

export function Answers({ thread }: { thread: Thread }) {
  const end = useRef<HTMLDivElement>(null);
  const { turns, busy } = thread;
  useEffect(() => {
    if (busy) end.current?.lastElementChild?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [busy, turns.length]);
  if (!turns.length) return <p className="cv-ask-first">Ask something, and the answer comes only from the ticked sources, with the passage each part rests on beside it. When they don’t say, you’re told so.</p>;
  return (
    <div ref={end} className="cv-turns" aria-live="polite">
      {turns.map((t, i) => (
        <article key={t.answer?.id ?? `${i} ${t.question}`}>
          <h2>{t.question}</h2>
          {t.answer && !t.answer.refused ? <Answer t={t} folder={thread.folder} busy={busy} onRub={() => thread.rubOut(t)} /> : t.answer || t.error ? (
            <div className="cv-answer"><p className="cv-said">{t.error ?? `${NOTEBOOK_REFUSAL} Try other words, or tick more sources.`}</p>{t.answer?.left && <p className="cv-left">{t.answer.left.words}</p>}<p className="cv-answer-acts"><Btn kind="quiet" disabled={busy} onClick={() => thread.rubOut(t)}>Rub out</Btn></p></div>
          ) : <Wait lines={3} name="Reading the ticked sources" />}
        </article>
      ))}
    </div>
  );
}

/** The recording being listened to. A question asked now is asked of the people talking. */
function Playing() {
  const p = useAudioPlayer();
  // Nothing to hear (no voice on this PC, no lines in the note) has been said already; it leaves no bar behind.
  if (!p.path || !(p.loading || p.lines.length || p.duration)) return null;
  const at = p.mode === 'audio' ? `${formatClockSeconds(p.currentTime)} of ${formatClockSeconds(p.duration)}` : `${Math.min(p.lines.length, p.activeTurnIndex + 1)} of ${p.lines.length}`;
  return (
    <div className="cv-playing" role="group" aria-label={`Listening to ${A.titleOf(p.path)}`}>
      <Tool icon={p.playing ? 'pause' : 'play'} name={p.playing ? 'Pause' : 'Listen'} disabled={p.loading} onClick={() => void toggleAudioBriefing(p.path!).catch(showError)} />
      <input type="range" min={0} max={1000} value={Math.round(p.progress * 1000)} aria-label="How far in" aria-valuetext={at} onChange={(e) => seekAudioBriefing(Number(e.target.value) / 1000)} />
      <span className="cv-say">{at}</span>
      <button type="button" className="d-tool cv-word" title="How fast" aria-label={`How fast: ${p.speed} times`} onClick={() => cycleAudioSpeed()}>{p.speed}×</button>
      <Tool icon="close" name="Stop listening" onClick={stopReading} />
      {(p.loading ? p.statusText : p.currentTurn) && <p>{p.loading ? p.statusText : <><b>{p.currentTurn!.voice}</b> {p.currentTurn!.text}</>}</p>}
      {!p.loading && p.mode === 'speech' && p.fallbackNotice && <small>{p.fallbackNotice}</small>}
    </div>
  );
}

export function AskBox({ thread, why, talking, onTalk }: { thread: Thread; why: string; talking: boolean; onTalk(): void }) {
  const ready = useApp((s) => !!s.settings?.ai.ready);
  const player = useAudioPlayer();
  const [draft, setDraft] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const send = () => {
    const words = draft.trim();
    if (!words || thread.busy || why) return;
    setDraft('');
    if (player.path && player.currentTurn) {
      if (player.playing) pauseAudioBriefing();
      const { question, previous } = buildAskHostsPayload({ turn: player.currentTurn, userQuestion: words });
      void thread.ask(question, previous);
    } else void thread.ask(words);
  };
  if (!ready) return <div className="cv-ask" data-off><p>{why}</p><Btn kind="main" onClick={() => A.openSettings('models')}>Set it up</Btn></div>;
  return (
    <div className="cv-ask-foot">
      <Playing />
      <form className="cv-ask" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea ref={box} rows={1} value={draft} disabled={!!why} placeholder={why || (player.currentTurn ? 'Ask the two of them about that' : 'Ask the ticked sources')} aria-label="Ask the ticked sources" onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => {
          if (!isEnterKey(e) || e.shiftKey) return;
          e.preventDefault();
          send();
        }} />
        <Tool icon="mic" size={17} name={talking ? 'Stop talking' : 'Talk it over out loud'} aria-pressed={talking} disabled={!!why} onClick={onTalk} />
        <Btn kind="main" type="submit" disabled={!draft.trim() || thread.busy || !!why}>Ask</Btn>
      </form>
    </div>
  );
}
