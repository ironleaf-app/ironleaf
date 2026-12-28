// A notebook's two columns: what it reads down the side, what was asked and answered to read in the middle.

import { useEffect, useState, type ReactNode } from 'react';
import type { NotebookState } from '../../../../../main/notebook';
import { buildAskHostsPayload, type ScriptLine } from '../../../../../shared/notebook';
import { TalkPanel } from '../../../components/ironleaf-ai/TalkPanel';
import { NOT_READY_WORDS } from '../../../lib/assistantWords';
import { errorMessage } from '../../../lib/errors';
import { pauseAudioBriefing, useAudioPlayer } from '../../../state/notebook';
import { useApp } from '../../../state/store';
import { Btn, None, Wait } from '../../kit/parts';
import { ToMake, ToMakeByName, useMaking } from './Make';
import { Answers, AskBox } from './Read';
import { Kept, Sources } from './Side';
import { useThread, type Thread } from './thread';

/** The notebook as it is on disk, read again a moment after its notes or files change. */
function useNotebook(folder: string) {
  const changed = useApp((s) => `${s.revision}:${s.filesRevision}`);
  const [nb, setNb] = useState<NotebookState | null>(null);
  const [failed, setFailed] = useState('');
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => window.nv.notebook.state(folder).then((s) => alive && (setNb(s), setFailed('')), (e) => alive && setFailed(errorMessage(e))), nb ? 250 : 0);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folder, changed, again]);
  return { nb: nb?.folder === folder ? nb : null, setNb, failed, retry: () => setAgain((n) => n + 1) };
}

/** `top`: the page's title and what stands beside it, given the notebook and its questions (none inside a project). */
export function NotebookColumns({ folder, top }: { folder: string; top?(nb: NotebookState, thread: Thread): ReactNode }) {
  const { nb, setNb, failed, retry } = useNotebook(folder);
  const thread = useThread(folder);
  const making = useMaking(folder);
  const canEdit = useApp((s) => s.canEdit);
  const ready = useApp((s) => !!s.settings?.ai.ready);
  const note = useApp((s) => s.settings?.ai.note);
  const turn = useAudioPlayer().currentTurn;
  const [talk, setTalk] = useState<{ turn: ScriptLine | null } | null>(null);
  if (failed) return <div className="d-page"><None title="The notebook couldn’t be read" act={<Btn kind="main" onClick={retry}>Try again</Btn>}>{failed}</None></div>;
  if (!nb) return <div className="d-page"><Wait lines={5} name="Opening the notebook" /></div>;
  const read = nb.sources.filter((s) => s.ticked && !s.missing);
  const why = !canEdit ? 'These notes are open for reading only.' : !ready ? (note ?? NOT_READY_WORDS) : !read.length ? 'Tick at least one source first.' : '';
  return (
    <div className="cv-notebook">
      <aside className="d-scroll" aria-label="Sources, and what is kept">
        <Sources nb={nb} onChange={setNb} />
        {thread.turns.length > 0 && <ToMakeByName of={making} why={why} />}
        <Kept nb={nb} why={why} onAsk={(about) => void thread.ask(`Explain ${about} based on these sources`, '')} />
      </aside>
      <div className="cv-reading">
        <div className="d-scroll" data-page-scroll>
          {top?.(nb, thread)}
          {talk && (
            <TalkPanel sourceContext={{ folder: nb.folder, activeTurn: talk.turn }} onClose={() => setTalk(null)} onAskFallback={why ? undefined : (userQuestion) => {
              const { question, previous } = buildAskHostsPayload({ turn: talk.turn, userQuestion });
              if (question) void thread.ask(question, previous);
            }} />
          )}
          <Answers thread={thread} />
          {!thread.turns.length && nb.sources.length > 0 && <ToMake of={making} why={why} />}
        </div>
        <AskBox thread={thread} why={why} talking={!!talk} onTalk={() => {
          pauseAudioBriefing();
          setTalk(talk ? null : { turn });
        }} />
      </div>
    </div>
  );
}
