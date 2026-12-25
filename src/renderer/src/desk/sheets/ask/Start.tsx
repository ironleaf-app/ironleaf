// The conversation before anything is asked: what it is for, what is waiting for a yes, something to begin with from the
// day as it stands, and the conversations from before.

import { useEffect, useState } from 'react';
import { moduleInfo, resolveModule } from '../../../../../shared/life-modules';
import { MODULE_TOOLS } from '../../../../../shared/module-tools';
import { isProjectProps } from '../../../../../shared/project-file';
import { ASK_SETUP, dayFacts, dayStarters, suggestQuestions, type DayFacts } from '../../../../../shared/search-ask-87';
import { AiSetup } from '../../../components/AiSetup';
import { confirm } from '../../../components/Dialogs';
import * as A from '../../../state/actions';
import { askInChat, forgetPastChats, openPastChat, pastChats, pastWhen, setUpProjectsFromFolder, useChat } from '../../../state/chat';
import { useApp, usePrefs } from '../../../state/store';
import { focusLine } from '../../lineFocus';
import { Btn, Part, Row, Rows } from '../../kit/parts';
import { Waiting } from './Cards';

/** Bigger jobs, asked for in plain words. Each goes away with the ability behind it. */
const JOBS: { ability: string; name: string; say: string; ask: string; needs?: 'note' | 'project' }[] = [
  { ability: 'workspace-briefing', name: 'Look back over the week', say: 'What changed, what was decided and who has the next move, each with where it came from.', ask: 'Review my past week: what changed, which decisions are due and who owns the next actions, with links to where each came from.' },
  { ability: 'dashboards-and-canvases', name: 'Plan a dashboard', say: 'Which panels would tell you the most about your project. Nothing is made yet.', ask: 'Suggest a live dashboard for my project: the panels to show and what each would tell me. Don’t make it yet.', needs: 'project' },
  { ability: 'designed-documents', name: 'Brief a document from this note', say: 'Who it is for, what they have to decide, and the order to tell it in.', ask: 'Draft a brief for a designed document from this note: the format, who will read it, the decision it supports and the order of the evidence. Don’t make the file yet.', needs: 'note' },
];

function useDay(on: boolean): DayFacts | null {
  const [day, setDay] = useState<DayFacts | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    void Promise.all([window.nv.today.data().catch(() => null), window.nv.calendar.today().catch(() => null)]).then(([today, calendar]) => live && setDay(dayFacts(today, calendar, Date.now())));
    return () => {
      live = false;
    };
  }, [on]);
  return day;
}

/** A question to begin with: asked as it stands, or put in the line when it wants finishing. */
const begin = (words: string, note?: string) => {
  if (words === ASK_SETUP) return void setUpProjectsFromFolder();
  if (words.endsWith('…')) return focusLine(words.slice(0, -1));
  askInChat(words, note);
};

/** What the assistant can do in one pack. What needs no more said is asked at once; the rest waits in the line. */
function InPack({ id }: { id: string }) {
  const pack = moduleInfo(id);
  const canEdit = useApp((s) => s.canEdit);
  if (!pack) return null;
  const jobs = MODULE_TOOLS.filter((t) => resolveModule(t.module) === pack.id && (canEdit || t.readOnly));
  const words = (title: string) => `${pack.name}: ${title.charAt(0).toLocaleLowerCase('en-AU')}${title.slice(1)}`;
  const rows = (list: typeof jobs) => (
    <Rows name={pack.name}>
      {list.map((t) => <Row key={t.name} name={t.title} onOpen={() => (t.readOnly && !t.required?.length ? askInChat(words(t.title)) : focusLine(`${words(t.title)} `))} />)}
    </Rows>
  );
  const reads = jobs.filter((t) => t.readOnly);
  const does = jobs.filter((t) => !t.readOnly);
  return (
    <>
      {reads.length > 0 && <Part name={`Ask about ${pack.name}`}>{rows(reads)}</Part>}
      {does.length > 0 && <Part name="Or have it done">{rows(does)}</Part>}
    </>
  );
}

function Earlier() {
  useChat();
  const [all, setAll] = useState(false);
  const list = pastChats();
  if (!list.length) return null;
  const forget = async () => {
    if (await confirm('Forget the earlier conversations?', { message: 'They are deleted from this computer. Your notes stay as they are.', ok: 'Forget them', danger: true })) forgetPastChats();
  };
  return (
    <Part name="Earlier" acts={<Btn kind="quiet" onClick={() => void forget()}>Forget them all</Btn>}>
      <Rows name="Earlier conversations">
        {(all ? list : list.slice(0, 8)).map((c) => (
          <Row key={c.id} name={c.title} aside={pastWhen(c.at)} onOpen={() => openPastChat(c.id)} menu={() => [{ label: 'Open', run: () => openPastChat(c.id) }, { separator: true }, { label: 'Forget it', danger: true, run: () => forgetPastChats(c.id) }]} />
        ))}
      </Rows>
      {!all && list.length > 8 && <p className="d-rows-more"><Btn kind="quiet" onClick={() => setAll(true)}>Show all {list.length}</Btn></p>}
    </Part>
  );
}

export function Start({ note }: { note?: string }) {
  const chat = useChat();
  const prefs = usePrefs();
  const canEdit = useApp((s) => s.canEdit);
  const ai = useApp((s) => s.settings?.ai);
  const kind = useApp((s) => (note ? s.byPath.get(note)?.props?.type : undefined));
  const hasProjects = useApp((s) => s.notes.some((n) => isProjectProps(n.props)));
  const ready = ai?.ready !== false;
  const suggest = ready && !!prefs.chatSuggestions && !chat.pack;
  const day = useDay(suggest && !note);
  const starters = note ? suggestQuestions({ title: A.titleOf(note), type: typeof kind === 'string' ? kind : undefined, hasProjects }) : dayStarters(day, hasProjects);
  const jobs = JOBS.filter((j) => canEdit && !prefs.skillsOff.includes(j.ability) && (!j.needs || (j.needs === 'note' ? note : hasProjects)));
  return (
    <>
      <header className="d-page-top">
        <div>
          <h1 className="d-title" tabIndex={-1}>Ask your notes</h1>
          <p className="d-lede">It reads them before it answers, and numbers each fact so you can see the line it came from.</p>
        </div>
      </header>
      {!ready && <AiSetup why={ai?.note} />}
      {chat.waiting.length > 0 && <Part name="Waiting for your yes"><Waiting cards={chat.waiting} /></Part>}
      {ready && chat.pack && <InPack id={chat.pack} />}
      {suggest && (
        <Part name={note ? `About “${A.titleOf(note)}”` : 'To start with'}>
          <Rows name="Questions to start with">{starters.map((s) => <Row key={s} name={s} onOpen={() => begin(s, note)} />)}</Rows>
        </Part>
      )}
      {suggest && jobs.length > 0 && (
        <Part name="Bigger jobs">
          <Rows name="Bigger jobs">{jobs.map((j) => <Row key={j.ability} name={j.name} say={j.say} onOpen={() => askInChat(j.ask, note)} />)}</Rows>
        </Part>
      )}
      <Earlier />
    </>
  );
}
