// A question put to a model, and its answer. One way for every model: what fits the question is found on this computer
// first and goes along with it, the model answers or uses its tools, and the answer comes back with each fact pointing
// at the line it came from. A model with little room gets fewer tools and shorter rules, one that can't use tools gets
// none, and an answer on the Search page may look but not touch. Nothing else differs.

import { ATTACH_RULE, modelTurns, type ModelTurn } from '../../shared/chat-attach';
import { leftOut, type LeftOut } from '../../shared/ai-jobs';
import { DEFAULT_LOCAL_CONTEXT, isLocalConnection, LOCAL_STARTING_WORDS } from '../../shared/biz-local-ai';
import { addStep } from '../../shared/chat-steps';
import { memoryWords } from '../../shared/assistant-memory';
import { IRONLEAF_AI_ID } from '../../shared/ironleaf-ai';
import { isPrivatePath } from '../../shared/private';
import { isProjectProps } from '../../shared/project-file';
import { isPersonNote } from '../../shared/tasks';
import { periodName } from '../../shared/periodic';
import type { ChatOptions, ChatSource, ChatStep, ChatTurn } from '../../shared/types';
import { webToolsOffered, WEB_OFF_WORDS, type AgentHost } from '../agent';
import { gateIndex, goesTo, type Gate } from '../agent-gate';
import { isGreetingOnly, questionRefersToOpenNote } from '../biz-local-ai';
import type { VaultIndex } from '../indexer';
import type { ModelsService } from '../models';
import { roomLeft, sizeOf } from '../providers/room';
import type { ChatMessageIn, ModelChoice } from '../providers/types';
import { Seen } from './cite';
import { APP_SAYS, cleanName, cleanWords, fenced, fenceTag, type Fenced } from './fence';
import { findPassages, type Passage } from './find';
import { guidesMeant } from './guides';
import { pastFor } from './history';
import { LIMITS, PAID_LIMITS, run, SMALL_LIMITS, type Ran } from './loop';
import { plainRules, rules, shortRules } from './rules';
import { fromOutside, Hands } from './tools';
import type { WaitingDraft } from './waiting';
import { asksForJob, leansBack, saysGo, asksWhatThisIs } from './words';
import { isoDay } from '../../shared/days';
import { fullDay } from '../../shared/noticed/say';
import { fromNoNote } from '../../shared/stood';

export interface Question {
  /** The conversation, the question last. */
  turns: ChatTurn[];
  options: ChatOptions;
  model: ModelChoice | null;
  modelName: string | null;
  models: ModelsService;
  index: VaultIndex;
  gate: Gate | null;
  /** The notes and what can be done with them, through the gate. */
  host: AgentHost;
  /** The person's own skills it may use, by name. */
  skills: readonly { name: string; about: string }[];
  /** Folders on this PC the person let the assistant into. */
  folders: string[];
  madeFiles: Set<string>;
  /** Something the model should know about what is open and why it can't be read. */
  held: string;
  /** What the person is called in their own notes, when that is known. */
  me?: string | null;
  /** The project a note is the page of, in words. */
  projectWords(rel: string): { place: string; says: string };
  hold(draft: WaitingDraft): void;
  signal: AbortSignal;
  onText(words: string): void;
  onStep(step: ChatStep, clearText: boolean): void;
  now?: Date;
}

export interface Answer {
  ran: Ran;
  hands: Hands;
  steps: ChatStep[];
  sources: ChatSource[];
  /** The paragraphs that stand on nothing it was given (src/shared/stood.ts). */
  none?: string[] | 'all';
  /** What it read and changed, by path. */
  did: { read: string[]; changed: string[] };
  /** What was taken out of the words on their way to the model. */
  left?: LeftOut;
}

/** A model that holds less than this gets the short rules and a few tools. */
const SMALL_WINDOW = 24_000;
/** The open note goes whole up to this many characters; a longer one goes as the pieces that fit. */
const OPEN_WHOLE = 40_000;
/** Asks what is open with somebody. */
const WITH_THEM = /\b(?:waiting (?:on|for)|wait(?:ing)? .{1,40} for|owes?|outstanding|working on|on .{1,40}\b(?:plate|list)|still (?:to do|open)|open (?:items|tasks|with)|promised|chase)\b/i;

/** The one person a question names, by their whole name or a first name only one of them has. */
export function personMeant(question: string, notes: readonly { path: string; title: string; props?: Record<string, unknown> }[]): string | null {
  // "In June", "by May" are months, not people.
  const plain = question.replace(/['’]s\b/g, '').replace(/\b(?:in|by|for|since|until|till|this|next|last|of|from|before|after)\s+(?:April|May|June|August)\b/g, '');
  const said = new Set(plain.match(/[\p{L}-]{2,}/gu) ?? []);
  const people = notes.filter((m) => isPersonNote(m.path, m.props) && !m.path.startsWith('Templates/'));
  const whole = people.filter((m) => question.toLowerCase().includes(m.title.toLowerCase()));
  if (whole.length) return whole.length === 1 ? whole[0].title : null;
  const first = people.filter((m) => said.has(m.title.split(/\s+/)[0]));
  return first.length === 1 ? first[0].title : null;
}

const DAY = /\b(?:on my plate|(?:left|still|yet) to do|outstanding|next (?:few |two |three |four |five |\d+ )?(?:actions?|steps?|tasks?|jobs?)|what(?:'|’)?s next|today|tonight|tomorrow|this (?:week|morning|afternoon|evening)|due|overdue|to-?dos?|calendar|agenda|schedule|what(?:'|’)?s on|my (?:day|tasks|week)|(?:do|start|tackle|focus)\b.{0,20}\b(?:first|on|next)|priorit(?:y|ies|ise|ize)|chas(?:e|ing)|follow(?:ing)? up|waiting (?:on|for)|owes? me|late|behind)\b/i;

/** The most one turn's words are asked to be, in tokens. Thinking has its own room on top. */
const ANSWER = 16_000;

/** What a model holds and may write in one turn, in tokens. */
async function roomOf(q: Question, picked: ModelChoice | null, local: boolean): Promise<{ window: number; answer: number; thinking: number }> {
  const r = await q.models.room(picked);
  return { ...r, window: !r.known && local ? Math.min(r.window, DEFAULT_LOCAL_CONTEXT) : r.window };
}

const asMessage = (t: ModelTurn, text = t.text): ChatMessageIn => (t.role === 'user' ? { role: 'user', text, ...(t.images ? { images: t.images } : {}) } : { role: 'assistant', text });

export async function answer(q: Question): Promise<Answer> {
  const question = q.turns.at(-1)!;
  const words = question.content.trim();
  const { options, host, gate } = q;
  const now = q.now ?? host.now?.() ?? new Date();
  const picked = q.models.effectiveChoice(q.model);
  const conn = picked ? q.models.view().connections.find((c) => c.id === picked.provider) : undefined;
  const entry = conn?.models.find((m) => m.id === picked?.model);
  const local = isLocalConnection(conn);
  const paid = picked?.provider === IRONLEAF_AI_ID;
  const to = goesTo(q.models, q.model);
  let steps: ChatStep[] = [];
  const onStep = (s: ChatStep, clearText = false) => {
    steps = addStep(steps, s);
    q.onStep(s, clearText);
  };
  if (local) onStep({ kind: 'say', words: LOCAL_STARTING_WORDS });
  const room = await roomOf(q, picked, local);
  const small = room.window < SMALL_WINDOW;
  const most = Math.min(ANSWER, room.answer, Math.floor(room.window * 0.3));

  // Looking through the notes leaves no line in the privacy record; what is shown to the model does.
  const through = gate ? gateIndex(q.index, { ...gate, note: () => undefined, listed: () => undefined }) : q.index;
  const open = options.note && !isPrivatePath(options.note) ? options.note : undefined;
  const openMeta = open ? through.get(open) : undefined;
  const board = open && !openMeta && /\.canvas$/i.test(open) && (!gate || gate.sees(open)) ? open : null;
  const project = openMeta && isProjectProps(openMeta.props) ? open! : null;
  const previous = q.turns.slice(0, -1).filter((t) => t.role === 'user').at(-1)?.content;

  const go = saysGo(words) && q.turns.length > 1;
  const chatting = isGreetingOnly(words) && !question.attachments?.length;
  const job = go || asksForJob(words);
  // "Add those as tasks": what it is about is in the question and the answer before it, so that is what is looked up.
  const back = !go && q.turns.length > 1 && !!previous && leansBack(words);
  const wholeNote = !!openMeta && (options.scope === 'note' || questionRefersToOpenNote(words, openMeta.title));

  /** One try: everything the model is sent, and what came of it. `half`: it held less than it said. */
  const attempt = async (o: { tools: boolean; half?: boolean }): Promise<Answer> => {
    const window = o.half ? Math.floor(room.window / 2) : room.window;
    const seen = new Seen();
    // Every block of one answer ends the same way, made up for it alone (fence.ts).
    const tag = fenceTag();
    let secrets = 0;
    const fence = (text: string, f: Pick<Fenced, 'from' | 'kind' | 'id'>): string => {
      const r = fenced(text, { ...f, to, tag });
      secrets += r.secrets;
      return r.text;
    };
    const hands = new Hands({
      host,
      fence,
      typed: q.turns.filter((t) => t.role === 'user').map((t) => t.content),
      allowed: q.folders,
      openProject: project,
      ...(open && openMeta ? { open: { path: open, ...(options.noteText ? { text: options.noteText } : {}) } } : {}),
      madeFiles: q.madeFiles,
      skills: q.skills,
      question: words,
      me: q.me,
      previous,
      answered: q.turns.filter((t) => t.role === 'assistant').at(-1)?.content,
      seen,
      through,
      shown: (path) => gate?.note(path, 'read', 'for a question in the chat'),
      answerOnly: options.answerOnly,
      few: small,
      emit: (s) => onStep(s),
      hold: q.hold,
      now,
    });
    // Files the person attached may be somebody else's words.
    if (question.attachments?.some((a) => a.kind !== 'image')) hands.wary = true;

    const system = !o.tools
      ? plainRules(q.modelName, { memory: remembered(host) })
      : small
        ? shortRules(q.modelName, { memory: remembered(host) })
        : rules(q.modelName, { memory: remembered(host), web: webToolsOffered(host) && !options.answerOnly, links: !!host.givenPage && !options.answerOnly });

    // ── What goes along with the question ──
    const said: string[] = [];
    const place = board
      ? ` They have the canvas or dashboard “${cleanName(board, to)}” open: “it”, “this board” or “the canvas” means that one.`
      : openMeta
        ? ` They have the note “${cleanName(openMeta.title, to)}” (${cleanName(open!, to)}) open${options.scope === 'note' ? ', and are asking about it' : ''}.`
        : '';
    said.push(
      `${APP_SAYS} it is ${host.today()}. ${weekWords(now)}${q.me ? ` The person you are talking to is ${cleanName(q.me, to)}: where a note has that name, it is them, so say “you”.` : ''}${place}${q.folders.length ? ` Folders on this PC they let you into: ${q.folders.join(', ')}.` : ''}${q.held ? ` ${q.held.trim()}` : ''}${host.web && !webToolsOffered(host) ? ` ${WEB_OFF_WORDS}` : ''}${options.answerOnly ? ' This is a look only: nothing can be made or changed here.' : ''}`,
    );
    if (project && o.tools && !small) {
      const { place: where, says } = q.projectWords(project);
      said.push(`${APP_SAYS} ${cleanWords(where, to).text}`);
      if (says) said.push(fence(says, { from: openMeta!.title, kind: 'note' }));
    }

    // Characters of notes that may go along: a quarter of what the model holds, never more than is useful.
    const letters = Math.max(2_000, Math.min(paid ? 14_000 : 20_000, Math.floor(window * 0.25 * 3)));
    const passages: Passage[] = [];
    let onProject = '';
    if (!chatting && !go) {
      if (wholeNote && open && openMeta) {
        const text = options.noteText ?? through.content(open) ?? '';
        if (text.trim() && text.length <= Math.min(OPEN_WHOLE, letters * 2)) passages.push({ path: open, title: openMeta.title, line: 0, endLine: text.split('\n').length - 1, text, open: true, score: 1 });
        else if (text.trim()) passages.push(...(await findPassages({ index: through, question: words, previous, open: { path: open, text }, within: open, now, passages: 8, chars: letters })).passages);
      }
      const inHand = new Set(passages.map((p) => p.path));
      // "What is this?" is about the one note, which is there whole: the words name nothing to look for, so whatever came
      // up would only be other notes to get it mixed up with.
      const found = inHand.size && !job && asksWhatThisIs(words) ? { passages: [], named: [] } : await findPassages({
        index: through,
        question: back ? `${previous} ${words}` : words,
        previous,
        ...(open && openMeta ? { open: { path: open, ...(options.noteText ? { text: options.noteText } : {}) } } : {}),
        now,
        passages: job ? 5 : options.scope === 'note' ? 4 : small ? 5 : 10,
        chars: job ? Math.min(6_000, letters) : options.scope === 'note' ? Math.min(5_000, letters) : letters,
      });
      const about = found.named.map((p) => through.get(p)).find((m) => m && isProjectProps(m.props));
      if (about) onProject = about.title;
      // For something to be done, words from outside stay out unless it looks for them: they could be asking for things.
      for (const p of found.passages) if (!inHand.has(p.path) && !(job && fromOutside(p.path, through.get(p.path)?.props))) passages.push(p);
    }
    if (passages.length) said.push(`From their notes, the pieces that seem to fit:\n\n${hands.show(passages)}`);
    else if (!chatting && !go) said.push(o.tools ? 'Nothing in their notes plainly fits these words.' : 'Nothing in their notes fits these words.');

    // A canvas or a dashboard they mean by name: its words aren't in the index, so it is named here.
    const boards = chatting ? [] : await hands.boards(go ? (previous ?? '') : back ? `${previous} ${words}` : words);
    if (boards.length) said.push(`Their canvases and dashboards that fit (read opens one):\n${fence(boards.join('\n'), { from: 'their canvases', kind: 'note' })}`);

    // What is on, when that is what they ask: read here, so it costs no turn.
    if (DAY.test(words) && !go) {
      const day = await hands.run({ id: 'day', name: 'whats_on', arguments: JSON.stringify(onProject ? { show: 'tasks', when: 'any', project: onProject } : /\btasks?\b|to-?dos?/i.test(words) && !/calendar|meeting|schedule|agenda/i.test(words) ? { show: 'tasks', when: /overdue/i.test(words) ? 'overdue' : /today/i.test(words) ? 'today' : 'any' } : { show: 'today' }) }, q.signal);
      if (!day.isError && day.text) said.push(`What is on:\n${small ? day.text.slice(0, 4_000) : day.text.slice(0, 12_000)}`);
    }
    // Somebody named, and what is open with them: every task with their name on it, wherever it is written.
    const who = o.tools && !small && !go && !job && WITH_THEM.test(words) ? personMeant(words, through.allMeta()) : null;
    if (who) {
      const open = await hands.run({ id: 'who', name: 'about', arguments: JSON.stringify({ name: who, only: 'open items' }) }, q.signal);
      if (!open.isError && open.text) said.push(`Every open task and wait with ${who}'s name on it. A task of somebody else's that waits on them counts the same as one of their own. Asked what they are waited on for, say every one in one list:\n${open.text.slice(0, 6_000)}`);
    }
    // What was done the last time, when that is what they ask: its lines as they went, gathered here so it costs no turn.
    const once = !chatting && !go ? await host.lastTime?.(words).catch(() => null) : null;
    const went = once?.steps.filter((s) => !isPrivatePath(s.path) && through.content(s.path) !== undefined) ?? [];
    if (went.length > 1) said.push(`The last time, line by line in the order it went. Answer in short numbered steps in this order, each pointing at its line, then say what put it right, if a line does. Add no step of your own:\n\n${hands.show(went.map((s): Passage => ({ path: s.path, title: s.title, heading: fullDay(s.day, isoDay(now)), line: s.line ?? 0, endLine: s.line ?? 0, text: s.words, score: 1 })))}`);
    if (host.snapshot && !small && !chatting) {
      const stands = await host.snapshot((p) => !isPrivatePath(p) && (!gate || gate.sees(p))).catch(() => '');
      if (stands) said.push(`Where things stand:\n${fence(stands, { from: 'their projects and calendar', kind: 'note' })}`);
    }
    // How to do the jobs it plainly asks for (or that the go-ahead is for).
    if (o.tools && !small && !options.answerOnly) for (const g of guidesMeant(go ? `${previous ?? ''}\n${lastAnswer(q.turns)}` : back ? `${words}\n${previous}` : words)) said.push(hands.guide(g.id) ?? '');

    if (go) said.push('What they say next is a yes to your last answer, above: do what it offered or, if it listed things missing or wrong, put right each one their notes let you, and name what only they know. If all of it is done already, say so in one short sentence and ask nothing.');
    if (back) said.push('What they say next points at your last answer, above: “that”, “those”, “it” and “the first two” are the things you said there.');

    // ── The conversation ──
    const past = pastFor(q.turns.slice(0, -1), Math.min(paid ? 12_000 : 40_000, Math.floor(window * 0.25)));
    if (past.earlier || past.did) said.push(fence([past.earlier, past.did].filter(Boolean).join('\n'), { from: 'this chat so far', kind: 'chat' }));
    const attached = [...past.turns, question].some((t) => t.attachments?.length);
    if (attached) said.push(ATTACH_RULE);
    const shaped = modelTurns([...past.turns, question], entry ? entry.images !== false : true, (a) => fence(a.text ?? '', { from: `${a.name}${a.cut ? ' (only its first part)' : ''}`, kind: 'file' }));
    const last = shaped.at(-1)!;
    const messages: ChatMessageIn[] = shaped.slice(0, -1).map((t) => asMessage(t));
    messages.push(asMessage(last, `${said.filter(Boolean).join('\n\n')}\n\nThey say:\n${last.text}`));

    const offered = o.tools ? hands.specs() : undefined;
    const conversation = crypto.randomUUID();
    let sent: ChatMessageIn[] = [];
    const ran = await run({
      messages,
      hands: o.tools ? hands : null,
      ask: (msgs, onText) => { sent = msgs; return q.models.stream(q.model, system, msgs, { signal: q.signal, onText, conversation, ...(offered ? { tools: offered } : {}), maxTokens: most }); },
      seen,
      asked: words,
      limits: small ? SMALL_LIMITS : paid ? { ...PAID_LIMITS, ...(job ? {} : { looks: 8 }) } : { ...LIMITS, ...(job ? {} : { looks: 16 }) },
      room: roomLeft({ ...room, window }, '', [], most),
      size: (msgs) => sizeOf(system, offered, msgs).plan,
      signal: q.signal,
      onText: q.onText,
      onStep,
      small,
      today: now,
    });
    const a = hands.acts;
    const cited = seen.sources(ran.text, small || !o.tools);
    // What it says that nothing it was given does: neither the pieces of notes sent along nor what its tools came back with.
    const none = fromNoNote(ran.text, [...said, ...sent.flatMap((m) => (m.role === 'tool' ? [m.text] : []))]);
    const decisions = a.meetingSources.filter((s) => s.meetingDecision && ran.text.includes(s.meetingDecision.text));
    return {
      ran,
      hands,
      steps,
      ...(none.length ? { none } : {}),
      sources: [...cited, ...decisions.filter((d) => !cited.some((s) => s.path === d.path && s.line === d.meetingDecision?.line))].slice(0, 24),
      did: { read: [...hands.read].slice(0, 24), changed: changedPaths(hands).slice(0, 24) },
      left: leftOut([], [], secrets),
    };
  };

  let done = await attempt({ tools: true });
  if (done.ran.again === 'shorter' && !q.signal.aborted) done = await attempt({ tools: true, half: true });
  if (done.ran.again === 'without-tools' && !q.signal.aborted) done = await attempt({ tools: false });
  return done;
}

/** This week by its number, and it and next in days, so "this week" is the whole of it and "Monday" is the right one. */
function weekWords(now: Date): string {
  const day = (n: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + n).toLocaleDateString('en-AU', { day: 'numeric', month: 'long' });
  return `This week is ${periodName('week', now, 'GGGG-[W]ww')}, Monday ${day(0)} to Sunday ${day(6)}, next week Monday ${day(7)} to Sunday ${day(13)}.`;
}

const lastAnswer = (turns: ChatTurn[]): string => turns.filter((t) => t.role === 'assistant').at(-1)?.content.slice(-1_500) ?? '';

const remembered = (host: AgentHost): string => (host.memory ? memoryWords({ facts: host.memory.facts() }) : '');

function changedPaths(hands: Hands): string[] {
  const out = new Set<string>();
  for (const c of hands.acts.changes) {
    if (c.kind === 'made' || c.kind === 'edited' || c.kind === 'restored') out.add(c.path);
    else if (c.kind === 'moved') out.add(c.to);
    else if (c.kind === 'vault-file') out.add(c.file.path);
  }
  for (const p of hands.acts.suggested.keys()) out.add(p);
  return [...out];
}
