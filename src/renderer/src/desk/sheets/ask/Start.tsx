// The conversation before anything is asked: what it is for, what is waiting for a yes, something to begin with from the
// day as it stands, and the conversations from before.

import { useEffect, useState } from 'react';
import { moduleInfo, resolveModule } from '../../../../../shared/life-modules';
import { MODULE_TOOLS } from '../../../../../shared/module-tools';
import { lookOver, readPage } from '../../../../../shared/mould';
import { isPrivatePath } from '../../../../../shared/private';
import { isProjectProps } from '../../../../../shared/project-file';
import { suggestQuestions } from '../../../../../shared/search-ask-87';
import { plural } from '../../../../../shared/words';
import { AiSetup } from '../../../components/AiSetup';
import { confirm } from '../../../components/Dialogs';
import * as A from '../../../state/actions';
import { askInChat, forgetPastChats, openPastChat, pastChats, pastWhen, useChat } from '../../../state/chat';
import { useApp, usePrefs } from '../../../state/store';
import { begin } from '../../asks';
import { focusLine } from '../../lineFocus';
import { Btn, Part, Row, Rows } from '../../kit/parts';
import { openArrange } from '../arrange/tab';
import { openDesign } from '../design/tab';
import { useAlwaysAsks } from '../settings/Managed';
import { Waiting } from './Cards';
import { Starters } from './Starters';

/** Bigger jobs, asked for in plain words. Each goes away with the ability behind it. */
const JOBS: { ability: string; name: string; say: string; ask: string; needs?: 'note' | 'project' }[] = [
  { ability: 'workspace-briefing', name: 'Look back over the week', say: 'What changed, what was decided and who has the next move, each with where it came from.', ask: 'Review my past week: what changed, which decisions are due and who owns the next actions, with links to where each came from.' },
  { ability: 'dashboards-and-canvases', name: 'Plan a dashboard', say: 'Which panels would tell you the most about your project. Nothing is made yet.', ask: 'Suggest a live dashboard for my project: the panels to show and what each would tell me. Don’t make it yet.', needs: 'project' },
  { ability: 'designed-documents', name: 'Brief a document from this note', say: 'Who it is for, what they have to decide, and the order to tell it in.', ask: 'Draft a brief for a designed document from this note: the format, who will read it, the decision it supports and the order of the evidence. Don’t make the file yet.', needs: 'note' },
];

/** What the assistant can do in one pack. What needs no more said is asked at once; the rest waits in the line. */
function InPack({ id }: { id: string }) {
  const pack = moduleInfo(id);
  const canEdit = useApp((s) => s.canEdit);
  if (!pack) return null;
  const jobs = MODULE_TOOLS.filter((t) => resolveModule(t.module) === pack.id && (canEdit || t.readOnly));
  const words = (title: string) => `${pack.name}: ${title.charAt(0).toLocaleLowerCase('en-AU')}${title.slice(1)}`;
  const rows = (list: typeof jobs) => (
    <Rows name={pack.name} choices={2}>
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
      <Rows name="Earlier conversations" choices={2}>
        {(all ? list : list.slice(0, 8)).map((c) => (
          <Row key={c.id} name={c.title} aside={pastWhen(c.at)} onOpen={() => openPastChat(c.id)} menu={() => [{ label: 'Open', run: () => openPastChat(c.id) }, { separator: true }, { label: 'Forget it', danger: true, run: () => forgetPastChats(c.id) }]} />
        ))}
      </Rows>
      {!all && list.length > 8 && <p className="d-rows-more"><Btn kind="quiet" onClick={() => setAll(true)}>Show all {list.length}</Btn></p>}
    </Part>
  );
}

/** How many things a look over the note would put right; null until it is read. */
function useSeen(note?: string): number | null {
  const [seen, setSeen] = useState<number | null>(null);
  const at = useApp((s) => (note ? s.byPath.get(note)?.mtime : undefined));
  useEffect(() => {
    let on = true;
    setSeen(null);
    if (note && /\.md$/i.test(note)) void window.nv.notes.read(note).then((text) => on && setSeen(lookOver(readPage(text)).length), () => undefined);
    return () => void (on = false);
  }, [note, at]);
  return seen;
}

export function Start({ note }: { note?: string }) {
  const chat = useChat();
  const prefs = usePrefs();
  const canEdit = useApp((s) => s.canEdit);
  const ai = useApp((s) => s.settings?.ai);
  const kind = useApp((s) => (note ? s.byPath.get(note)?.props?.type : undefined));
  const hasProjects = useApp((s) => s.notes.some((n) => isProjectProps(n.props)));
  const ready = ai?.ready !== false;
  const always = useAlwaysAsks();
  const suggest = ready && !!prefs.chatSuggestions && !chat.pack;
  const seen = useSeen(note);
  const jobs = JOBS.filter((j) => canEdit && !prefs.skillsOff.includes(j.ability) && (!j.needs || (j.needs === 'note' ? note : hasProjects)));
  return (
    <>
      <header className="d-page-top">
        <div>
          <h1 className="d-title" tabIndex={-1}>Ask your notes</h1>
          <p className="d-lede">It reads them before it answers, and numbers each fact so you can see the line it came from.{ready && canEdit && <> {!prefs.askBeforeChanges ? 'It changes them without asking.' : always ? 'It asks before it changes one.' : 'What you tell it to do is done at once, with Undo. It asks before anything else.'} <button type="button" className="d-link" onClick={(e) => A.openSettings('models', A.whereOf(e), 'Ask before the assistant changes a note')}>{prefs.askBeforeChanges ? 'Change that' : 'Have it ask first'}</button></>}</p>
        </div>
      </header>
      {!ready && <AiSetup why={ai?.note} />}
      {!ready && (
        <Part name="Then you could ask it">
          <Rows name="Things to ask" choices={2}>
            {suggestQuestions({ hasProjects }).map((s) => <Row key={s} name={s} />)}
            {JOBS.filter((j) => !j.needs || hasProjects).map((j) => <Row key={j.ability} name={j.name} say={j.say} />)}
          </Rows>
        </Part>
      )}
      {chat.waiting.length > 0 && <Part name="Waiting for your yes"><Waiting cards={chat.waiting} /></Part>}
      {ready && chat.pack && <InPack id={chat.pack} />}
      {suggest && !note && <Starters hasProjects={hasProjects} />}
      {suggest && note && (
        <Part name={`About “${A.titleOf(note)}”`}>
          <Rows name="Questions to start with" choices={2}>{suggestQuestions({ title: A.titleOf(note), type: typeof kind === 'string' ? kind : undefined, hasProjects }).map((s) => <Row key={s} name={s} onOpen={() => begin(s, note)} />)}</Rows>
        </Part>
      )}
      {note && canEdit && /\.md$/i.test(note) && !isPrivatePath(note) && (
        <Part name="Or change what it is">
          <Rows name="What can be made of this note" choices={3}>
            <Row name="Look it over" say={seen === null ? 'What would make it easier to read and to work from.' : seen ? `${plural(seen, 'thing')} could be better, each with a button that puts it right.` : 'Nothing to put right: filled in, in order and easy to read.'} onOpen={() => openArrange(note, 'beside', 'look')} />
            <Row name="Rearrange it" say="Move its parts, show a list as a timeline, or make the whole of it a project." onOpen={() => openArrange(note, 'beside', 'add')} />
            <Row name="Make a document of it" say="A report, slides, a poster or a workbook, laid out for you." onOpen={() => openDesign(note)} />
          </Rows>
        </Part>
      )}
      {suggest && jobs.length > 0 && (
        <Part name="Bigger jobs">
          <Rows name="Bigger jobs" choices={3}>{jobs.map((j) => <Row key={j.ability} name={j.name} say={j.say} onOpen={() => askInChat(j.ask, note)} />)}</Rows>
        </Part>
      )}
      <Earlier />
    </>
  );
}
