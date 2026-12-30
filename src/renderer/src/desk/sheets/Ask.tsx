// The conversation with the assistant, on a sheet of its own. Each question heads its answer; the answer reads as a page
// of a book does, with a number after each fact and the line it came from beside it. The line at the foot of the window
// is where the next question is written.

import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type { ModelsView } from '../../../../shared/types';
import { aiCan, aiReady } from '../../../../shared/ironleaf-ai';
import { PlansNote, SlimMeter } from '../../components/ironleaf-ai/AiMeter';
import { TalkPanel } from '../../components/ironleaf-ai/TalkPanel';
import type { MenuItem } from '../../components/Menu';
import { chatModelWords } from '../../lib/assistantWords';
import { useIronleafAi } from '../../lib/ironleafAi';
import * as A from '../../state/actions';
import { attachFiles, dropQueued, noteBeside, openPastChat, pastChats, pastWhen, startAgain, useChat, type ChatMessage } from '../../state/chat';
import { useWorkspace } from '../../state/layout';
import { openModal } from '../../state/modals';
import { setState, showError, useApp } from '../../state/store';
import type { SheetProps } from '../sheet';
import { Pick, SheetPage, Tool, Word } from '../kit/parts';
import { After, Files } from './ask/After';
import { Did, Doing, From, Words, worthShowing } from './ask/Answer';
import { Changed, Folder, Pencil, Proposals, Stopped, Waiting, Wrong } from './ask/Cards';
import { Start } from './ask/Start';

interface Turn {
  id: string;
  q?: ChatMessage;
  answers: ChatMessage[];
}
/** The conversation as questions, each with what was said to it. */
function turnsOf(messages: readonly ChatMessage[]): Turn[] {
  const turns: Turn[] = [];
  for (const m of messages) {
    if (m.role === 'user' || !turns.length) turns.push({ id: m.id, answers: [], ...(m.role === 'user' ? { q: m } : {}) });
    if (m.role === 'assistant') turns[turns.length - 1].answers.push(m);
  }
  return turns;
}

function Question({ m }: { m: ChatMessage }) {
  const [whole, setWhole] = useState(false);
  const long = m.content.length > 180 || m.content.includes('\n');
  return (
    <header className="a-question">
      {!!m.attachments?.length && <Files files={m.attachments} />}
      {m.content && (long ? <div className="a-long" data-whole={whole || undefined}>{m.content}</div> : <h2>{m.content}</h2>)}
      {long && !whole && (m.content.length > 420 || m.content.split('\n').length > 6) && <button type="button" className="d-link" onClick={() => setWhole(true)}>Show all of it</button>}
      {m.only && m.note && <p className="d-said">Only from <Word onClick={(e) => A.openPath(m.note!, { where: A.whereOf(e) })}>{A.titleOf(m.note)}</Word></p>}
    </header>
  );
}

function Answered({ m, question, last, busy, note, waiting }: { m: ChatMessage; question: string; last: boolean; busy: boolean; note?: string; waiting: number }) {
  const [on, setOn] = useState<number | null>(null);
  const there = useApp((s) => s.byPath);
  const from = m.pending ? [] : worthShowing(m, (p) => there.has(p));
  return (
    <div className="a-answer" data-from={from.length > 0 || undefined}>
      <div className="a-body">
        {m.pending ? <Doing steps={m.steps ?? []} quiet={!!m.content} /> : <Did steps={m.steps ?? []} />}
        {m.content && <Words m={m} on={on} onMark={setOn} />}
        {!m.pending && (
          <>
            {m.folders?.map((f) => <Folder key={`${f.project}|${f.kind}|${f.path}`} card={f} />)}
            <Changed m={m} />
            {!!m.waiting?.length && <Waiting cards={m.waiting} />}
            <Pencil m={m} />
            <Proposals m={m} />
            {m.left && <p className="a-left">{m.left.words}</p>}
            <Wrong m={m} last={last && !busy} />
            {m.stopped && <Stopped waiting={last && !busy ? waiting : 0} />}
          </>
        )}
      </div>
      {from.length > 0 && <From list={from} on={on} onMark={setOn} />}
      {!m.pending && m.content && <After m={m} question={question} last={last} busy={busy} note={note} />}
    </div>
  );
}

function useModels(): [ModelsView | null, () => MenuItem[]] {
  const chosen = useApp((s) => s.settings?.model);
  const [view, setView] = useState<ModelsView | null>(null);
  useEffect(() => {
    void window.nv.models.view().then(setView, showError);
    return window.nv.on.modelsChanged(setView);
  }, [chosen]);
  const choose = (model: { provider: string; model: string } | null) => void window.nv.settings.update({ model }).then((settings) => setState({ settings }), showError);
  return [
    view,
    () => [
      { label: 'Recommended', checked: !chosen, run: () => choose(null) },
      ...(view?.connections ?? []).flatMap((c): MenuItem[] => [
        { heading: c.name },
        ...c.models.map((m) => ({ label: m.name, checked: chosen?.provider === c.id && chosen.model === m.id, run: () => choose({ provider: c.id, model: m.id }) })),
      ]),
      { separator: true },
      { label: 'Assistant settings…', run: () => openModal({ kind: 'settings', section: 'models' }) },
    ],
  ];
}

const carriesFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files');

export function AskSheet({ tab }: SheetProps) {
  const chat = useChat();
  const note = noteBeside(useWorkspace());
  const canEdit = useApp((s) => s.canEdit);
  const ready = useApp((s) => s.settings?.ai.ready !== false);
  const ai = useIronleafAi();
  const [view, models] = useModels();
  const [aloud, setAloud] = useState(false);
  const [over, setOver] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const turns = useMemo(() => turnsOf(chat.messages), [chat.messages]);
  const busy = chat.requestId !== null;
  const latest = turns.at(-1)?.id;

  // A new question goes to the top of the sheet and its answer is written under it, so it can be read as it comes.
  const shown = useRef<string | undefined>(undefined);
  useEffect(() => {
    const was = shown.current;
    shown.current = latest;
    if (!latest) return void scroll.current?.scrollTo({ top: 0 });
    const still = !was || matchMedia('(prefers-reduced-motion: reduce)').matches;
    scroll.current?.querySelector(`[data-turn="${latest}"]`)?.scrollIntoView({ block: 'start', behavior: still ? 'instant' : 'smooth' });
  }, [latest]);

  const canTalk = ready && aiCan(ai, 'live');
  const menu = (): MenuItem[] => {
    const past = pastChats().slice(0, 8);
    return [
      { label: 'Start a new conversation', disabled: !turns.length, run: startAgain },
      ...(canTalk ? [{ label: 'Talk out loud', run: () => setAloud(true) }] : []),
      ...(past.length ? [{ heading: 'Earlier' }, ...past.map((c) => ({ label: c.title, hint: pastWhen(c.at), run: () => openPastChat(c.id) }))] : []),
    ];
  };
  return (
    <div
      className="a-whole"
      onDragOver={(e) => {
        if (!carriesFiles(e) || !ready || !canEdit) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (!carriesFiles(e) || !ready || !canEdit) return;
        e.preventDefault();
        attachFiles([...e.dataTransfer.files]);
      }}
    >
      <SheetPage
        tab={tab}
        className="a-page"
        scroll={scroll}
        crumb={ready && view ? <Pick name="The model that answers" menu={models}>{chatModelWords(view)}</Pick> : <span />}
        tools={<>{canTalk && <Tool icon="mic" name="Talk out loud" aria-pressed={aloud} onClick={() => setAloud(!aloud)} />}<Tool icon="plus" name="New conversation" disabled={!turns.length} onClick={startAgain} /></>}
        menu={menu}
      >
        {aloud && canTalk ? <TalkPanel onClose={() => setAloud(false)} /> : <SlimMeter view={ai} />}
        {turns.length ? <h1 className="d-vh">Your conversation</h1> : <Start note={note} />}
        {turns.map((t, i) => (
          <section key={t.id} className="a-turn" data-turn={t.id}>
            {t.q && <Question m={t.q} />}
            {t.answers.map((m, n) => (
              <Answered key={m.id} m={m} question={t.q?.content ?? ''} last={i === turns.length - 1 && n === t.answers.length - 1} busy={busy} note={note} waiting={chat.queued.length} />
            ))}
            {i === turns.length - 1 && chat.queued.length > 0 && (
              <ol className="a-next" aria-label="Asked next">
                {chat.queued.map((q) => (
                  <li key={q.id}>
                    <span>{q.question || q.attachments.map((a) => a.name).join(', ')}</span>
                    <Tool icon="close" size={13} name="Don’t ask it" onClick={() => dropQueued(q.id)} />
                  </li>
                ))}
              </ol>
            )}
          </section>
        ))}
        {!turns.length && ready && !aiReady(ai) && <PlansNote />}
        <p className="a-heard" role="status">{busy ? 'Writing an answer' : turns.length ? 'Answered' : ''}</p>
      </SheetPage>
      {over && <div className="a-over"><b>Let go to send it with your question</b><span>Pictures, PDFs, Word, Excel, PowerPoint and text files.</span></div>}
    </div>
  );
}
