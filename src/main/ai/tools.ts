// The assistant's tools. A handful of plain ones, the same for every question and all the way through an answer, each
// carried out by the action that already knows how (src/main/agent.ts, the shared catalogue, the packs). Rarer actions
// are reached through two of them: how_to, which says how a job is done and what it uses, and do, which runs one.
//
// Everything passes through one place, `act`. It knows what kind of thing each action is (kinds.ts), so what may be done
// at once, what waits for the person and what is refused is decided there and nowhere else.

import { arranged } from '../../shared/mould/told';
import { stringify as yamlOf, parseDocument } from 'yaml';
import { frontMatterRange } from '../../shared/frontmatter';
import { moduleInfo } from '../../shared/life-modules';
import { cleanFileName } from '../../shared/paths';
import { splitTaskOwner } from '../../shared/task-info';
import { findAllTasks } from '../../shared/tasks';
import { isPerson } from '../../shared/today-count';
import { terms } from '../../shared/notebook';
import { isPrivatePath } from '../../shared/private';
import { isFinished } from '../../shared/finished';
import { isProjectProps } from '../../shared/project-file';
import type { ChatStep } from '../../shared/types';
import { AgentTools, catalogueSpec, moduleSpec, TOOLS, webToolsOffered, type AgentHost, type ToolAnswer } from '../agent';
import { checkArguments } from '../providers/tool-args';
import type { ToolCall, ToolSpec } from '../providers/types';
import type { Seen } from './cite';
import { dayCount, dayLines, nextAsked, nextFew } from './day';
import type { Fenced } from './fence';
import { findPassages, type Findable, type Passage } from './find';
import { guideNamed, GUIDES } from './guides';
import { kindOf, mustWait, type Kind } from './kinds';
import { waitingWords, type WaitingDraft } from './waiting';
import { actionLine } from './shape';
import { ordered, saysGo, speaksOfRemoving, type Order } from './words';

type Args = Record<string, unknown>;

/** Actions a plain order is yes enough for, and the kind of order it takes (words.ts). New words for a note still wait in
 *  it, in pencil: nobody has read those yet. */
const BY_ORDER: Record<string, Order> = {
  move_to_bin: 'removes', note_delete: 'removes', folder_delete: 'removes', project_remove_item: 'removes',
  move_note: 'moves', note_move: 'moves', project_archive: 'moves',
  set_properties: 'sets', note_set_properties: 'sets', project_set_details: 'sets', project_set_field: 'sets',
};
/** Properties two notes share without being of a kind. */
const UNLIKE = /^(?:created|updated|modified|date|due|started|title|alias(?:es)?|status|health|priority|id|uid|icon|cover|order|page|parent|cssclass(?:es)?)$/i;
/** A project's status as people say it. */
const statusSaid = (value: unknown): unknown => {
  const said = typeof value === 'string' ? value.trim().toLowerCase() : value;
  if (typeof said !== 'string') return value;
  return /^(?:finish(?:ed)?|complete(?:d)?|closed|wrapped up|over|delivered)$/.test(said) ? 'done' : /^(?:paused?|parked|stopped|waiting)$/.test(said) ? 'on hold' : /^(?:going|started|in progress|live|open)$/.test(said) ? 'active' : value;
};
/** More than this many notes at once are put to them first, in one list, unless they named them. */
const AT_ONCE = 30;

/** What a tool call came to. */
export interface Did {
  text: string;
  isError?: boolean;
  /** Words for the person, when the failure is theirs to know about. */
  shown?: string;
  /** It asked for something it already has, or was refused: no progress. */
  repeat?: boolean;
  /** Something was made, changed or put in front of the person. */
  changed?: boolean;
}

export interface HandsOptions {
  host: AgentHost;
  /** Folders on this PC the person let the assistant into. */
  allowed: string[];
  openProject: string | null;
  open?: { path: string; text?: string };
  madeFiles: Set<string>;
  /** The person's own skills, by name. */
  skills?: readonly { name: string; about: string }[];
  /** The question being answered (kept with anything that waits). */
  question: string;
  /** Their own name in the notes, when it is known. */
  me?: string | null;
  /** What the person typed in this chat, a message each: a fact in their own words is remembered without asking. */
  typed?: readonly string[];
  /** Puts words from the notes, a file or the web in the block that says so, on their way to this model. */
  fence(words: string, o: Pick<Fenced, 'from' | 'kind' | 'id'>): string;
  previous?: string;
  /** The answer before this one, whole. */
  answered?: string;
  seen: Seen;
  /** Look only: every action that writes is refused. */
  answerOnly?: boolean;
  /** Few tools, for a small model. */
  few?: boolean;
  emit(step: ChatStep): void;
  /** The notes as this assistant may see them, for looking through without each look being written down. */
  through: Findable;
  /** A note's words were put in front of the model. */
  shown?(path: string): void;
  /** Keeps an action for the person to say yes or no to. */
  hold?(draft: WaitingDraft): void;
  now?: Date;
}

const text = (v: unknown, max = 2000): string => (typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' ? String(v) : '');
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const object = (v: unknown): Args => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Args) : {});

const schema = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties, ...(required.length ? { required } : {}), additionalProperties: false });
const S = (description: string) => ({ type: 'string', description });

const FIND: ToolSpec = {
  name: 'find',
  description: 'Look for something in their notes, pictures and project files, by what it says or what it is about. Gives the pieces that fit best, each with its id, its note and its lines. Use everyday words or a whole question; try other words when the first look is thin.',
  parameters: schema({ words: S('What to look for.'), in: S('Keep to one folder, note or project. Leave out for everything.') }, ['words']),
};
const READ: ToolSpec = {
  name: 'read',
  description: "Read one thing in full: a note (its title or path), a canvas, a picture's or a scan's words, a file in a project's folder, or a file on this PC in a folder they let you into. Long ones come in parts.",
  parameters: schema({ what: S('Its title or path.'), project: S('The project whose folder the file is in.'), part: { type: 'integer', minimum: 1 }, sheet: S('One sheet of a workbook.'), range: S('Cells on that sheet, like A1:F20.') }, ['what']),
};
const LOOK: ToolSpec = {
  name: 'look',
  description: 'See what is there. With nothing given: how their notes are organised. With a folder: its notes. With days: what changed lately. With a project: the files in its own folder. With a folder on this PC they let you into: its files.',
  parameters: schema({ folder: S("A folder of notes, a folder inside the project's, or one on this PC."), project: S("A project, to see its own folder's files."), changed_in_days: { type: 'integer', minimum: 1, maximum: 365 }, depth: { type: 'integer', minimum: 1, maximum: 4 } }),
};
const WHATS_ON: ToolSpec = {
  name: 'whats_on',
  description: 'What is on, due or overdue. today: their day in one look (calendar, tasks, projects). tasks: tick-box tasks across the notes. dates: what is coming up across projects. meetings: meeting notes of the last month.',
  parameters: schema({ show: { type: 'string', enum: ['today', 'tasks', 'dates', 'meetings'] }, when: { type: 'string', enum: ['any', 'overdue', 'today', 'week', 'none'], description: 'tasks: which.' }, done: { type: 'boolean', description: 'tasks: the finished ones.' }, words: S('tasks: only those with these words.'), project: S('Only this project.'), days: { type: 'integer', minimum: 1, maximum: 365, description: 'dates and meetings: how many days.' } }),
};
const ABOUT: ToolSpec = {
  name: 'about',
  description: 'Everything joined to one person, project, meeting, place or note: its facts, meetings, tasks, decisions and links.',
  parameters: schema({ name: S('Who or what.'), only: { type: 'string', enum: ['open items', 'links'], description: 'open items: what is still open with this person or from this meeting. links: only the notes that link to it and from it.' } }, ['name']),
};
const NEW_NOTE: ToolSpec = {
  name: 'new_note',
  description: 'Make a new note. Look for it first: if there is one on the subject, add to that. Give a type for a person, a meeting, a resource or an idea, and it goes in the right folder with the right properties. A meeting still to come gets an agenda at most, never actions or decisions. Link other notes as [[Title]].',
  parameters: schema({ title: S('Its name, as they would say it.'), text: S('Its words, in Markdown, without the title.'), type: S('person, meeting, resource, idea, or another of their types.'), folder: S('Only when it belongs somewhere else: where notes like it already are.'), properties: { type: 'object', description: 'Facts for its top: {"organisation": "Rhino Ovens"}. Leave out what you don\'t know.' } }, ['title', 'text']),
};
const ADD_TO: ToolSpec = {
  name: 'add_to',
  description: "Add words to a note, or to today's page when no note is named. Nothing already there is touched.",
  parameters: schema({ text: S('The words to add, in Markdown.'), note: S("The note's title or path. Leave out for today's page."), under: S('A heading in it to add them under.'), at: { type: 'string', enum: ['end', 'start'] } }, ['text']),
};
const EDIT_NOTE: ToolSpec = {
  name: 'edit_note',
  description: 'Change words in a note. Read it first. Each change gives the exact words there now (enough of them to be found once) and what to put in their place. Give several at once.',
  parameters: schema({ note: S("The note's title or path."), changes: { type: 'array', minItems: 1, items: schema({ find: S('The exact words there now.'), put: S('What goes in their place. Empty takes them out.') }, ['find', 'put']) } }, ['note', 'changes']),
};
const ARRANGE: ToolSpec = {
  name: 'arrange',
  description: 'Set a note or a project out differently, or make it into another kind of page, without rewriting it: its words move exactly as they are. For anything about order, headings or shape use this, not edit_note. Read it first. how_to arrange lists what each step can do.',
  parameters: schema({ note: S("The note's title or path."), steps: { type: 'array', minItems: 1, description: 'Done in order. Name a part by its heading.', items: { type: 'object', properties: { op: { type: 'string', enum: ['move', 'rename', 'turn', 'add', 'new', 'under', 'apart', 'whole'] }, id: S('The part, by its heading.'), before: { type: ['string', 'null'] }, to: S('turn: the shape. whole: the kind of page.'), title: S('rename, new.'), text: S('new.'), part: S('add: the ready part.') }, required: ['op'] } } }, ['note', 'steps']),
};
const SET_PROPERTIES: ToolSpec = {
  name: 'set_properties',
  description: "Set the facts at the top of a note. Those you don't give stay as they are; null takes one away. A meeting is joined to its project by its project property: [[the project's name]]. Tags you give are added to the note's own.",
  parameters: schema({ note: S("The note's title or path."), set: { type: 'object' }, remove_tags: { type: 'array', items: { type: 'string' } } }, ['note']),
};
const ADD_TASK: ToolSpec = {
  name: 'add_task',
  description: 'Add things to do. Each goes to its project when it has one, otherwise where they keep new tasks.',
  parameters: schema({ tasks: { type: 'array', minItems: 1, items: schema({ what: S('Short, in their words, starting with a verb: "Chase Tom for the tile date".'), day: S('As they said it: "Friday", "10 Jan". Leave out when they gave none: never pick one for them.'), project: S('Its project, by name.'), who: S("Who does it, only when they said who and it is someone else. The person to ring, ask or chase isn't who does it.") }, ['what']) } }, ['tasks']),
};
const REMIND: ToolSpec = {
  name: 'remind',
  description: 'Set a reminder that goes off at a moment, only when they ask to be reminded: a meeting, a task or a note never needs one from you. If a close one is already set, you are told: ask them whether to replace it or keep both, then call this again with replace.',
  parameters: schema({ what: S('What to remind them of, in their words.'), when: S('Exactly as they said it: "tomorrow at 3pm", "every Monday".'), note: S('Only when it belongs in a certain note.'), replace: { type: 'boolean' } }, ['what', 'when']),
};
const CHANGE_TASK: ToolSpec = {
  name: 'change_task',
  description: 'Tick tasks done, untick them, or move them to another day. Name each by its own words (whats_on has them).',
  parameters: schema({ tasks: { type: 'array', minItems: 1, items: schema({ task: S("The task's words."), note: S('Its note, when the words are in more than one.'), done: { type: 'boolean' }, day: { type: ['string', 'null'], description: 'The new day, as they said it. null takes the day off.' } }, ['task']) } }, ['tasks']),
};
const MOVE: ToolSpec = { name: 'move', description: 'Move or rename a note or a folder. Links to it keep working.', parameters: schema({ from: S('Its path now.'), to: S('Its new path.') }, ['from', 'to']) };
const BIN: ToolSpec = {
  name: 'bin',
  description: 'Recently deleted keeps things for 30 days. Put notes, files or folders in it (only when they ask), see what is there, or bring one back.',
  parameters: schema({ do: { type: 'string', enum: ['put', 'look', 'bring back'] }, items: { type: 'array', items: { type: 'string' }, description: 'Paths or titles.' }, why: S('put: why, in a few words.') }, ['do']),
};
const REMEMBER: ToolSpec = { name: 'remember', description: 'Keep something lasting they told you about themselves or how they like things. Never something you read in a note or a file.', parameters: schema({ fact: S('In a short sentence.'), replaces: S('The fact it corrects, when it corrects one.') }, ['fact']) };
const FORGET: ToolSpec = { name: 'forget', description: 'Forget something you were told to remember.', parameters: schema({ topic: S('What about.') }, ['topic']) };
const DO: ToolSpec = { name: 'do', description: 'Run one of the actions how_to showed you.', parameters: schema({ action: S('Its name.'), with: { type: 'object', description: 'Its fields, as how_to gave them.' } }, ['action']) };

/** What a small model gets: enough to look, write and keep a list. */
const FEW = new Set(['find', 'read', 'whats_on', 'new_note', 'add_to', 'edit_note', 'add_task', 'remind', 'change_task']);
const LOOKS = new Set(['find', 'read', 'look', 'whats_on', 'about', 'how_to', 'web_search', 'web_read']);

/** A path on this computer rather than in the notes. */
const onThisPc = (p: string) => /^(?:[a-z]:[\\/]|\\\\|\/|~[\\/])/i.test(p.trim());

/** Notes whose words came from somewhere else: a clipped page, a saved email, something imported. */
export function fromOutside(path: string, props: Record<string, unknown> | undefined): boolean {
  if (/(?:^|\/)(?:clippings?|web clips?|emails?|inbox emails?|imported|feeds?)\//i.test(path)) return true;
  const type = String(props?.type ?? '').toLowerCase();
  if (type === 'clipping' || type === 'email' || type === 'article') return true;
  return ['source', 'url', 'clipped', 'from-email', 'message-id'].some((k) => /^(?:https?:|mid:|<|.+@.+\.)/i.test(String(props?.[k] ?? '')));
}

export class Hands {
  /** The actions already there, which do the work. */
  readonly acts: AgentTools;
  /** This answer has read words that came from outside. */
  wary = false;
  /** Actions put in front of the person to say yes to. */
  held: WaitingDraft[] = [];
  /** Notes read right through in this answer. */
  readonly read = new Set<string>();
  private readonly specsNow: ToolSpec[];
  private readonly said = new Map<string, string>();
  /** The weekly tidy's lines by their ids, to say which one a yes is for. */
  private readonly tidy = new Map<string, { title: string; apply: string }>();
  private readonly sentBack = new Set<string>();
  /** The action being run is one they ordered: it isn't put in pencil. */
  private byOrder = false;
  private readonly types: Promise<readonly { id: string; folder: string; aliases: string[]; fields: { key: string }[] }[]>;

  constructor(private readonly o: HandsOptions) {
    const { host } = o;
    // Changes to a note's words wait in pencil in the note itself: always when they want to be asked, and in any answer
    // that has read words from outside.
    const suggest = host.suggest;
    const wired: AgentHost = suggest ? { ...host, suggest: { ...suggest, on: () => !this.byOrder && (suggest.on() || this.wary) } } : host;
    this.acts = new AgentTools(wired, o.allowed, o.emit, o.openProject, o.madeFiles);
    this.types = host.types?.().catch(() => []) ?? Promise.resolve([]);
    this.specsNow = this.offered();
  }

  private packs(): string[] {
    const specs = this.o.host.modules?.specs() ?? [];
    return [...new Set(specs.map((t) => t.module))];
  }

  private offered(): ToolSpec[] {
    const { host, answerOnly, few } = this.o;
    const packs = this.packs().map((id) => moduleInfo(id)?.name ?? id);
    const own = (this.o.skills ?? []).slice(0, 24);
    const howTo: ToolSpec = {
      name: 'how_to',
      description: `How a bigger job is done, and the actions it uses (run them with do). Jobs: ${GUIDES.map((g) => `${g.id} (${g.about})`).join('; ')}.${packs.length ? ` Their packs, for records kept in each: ${packs.join(', ')}.` : ''}${own.length ? ` Their own skills: ${own.map((s) => `${s.name} (${s.about.replace(/\s+/g, ' ').slice(0, 90)})`).join('; ')}.` : ''}`,
      parameters: schema({ job: S('A job, a pack or a skill, by its name.') }, ['job']),
    };
    // The same list whether or not they have typed an address yet: what a service keeps of it stays good all through a chat.
    const web = answerOnly || few ? [] : webToolsOffered(host) ? WEB : host.givenPage ? [READ_LINK] : [];
    const all = [FIND, READ, LOOK, WHATS_ON, ABOUT, howTo, NEW_NOTE, ADD_TO, EDIT_NOTE, ARRANGE, SET_PROPERTIES, ADD_TASK, REMIND, CHANGE_TASK, MOVE, BIN, DO, ...(host.memory ? [REMEMBER, FORGET] : []), ...web];
    if (few) return all.filter((t) => FEW.has(t.name) && (!answerOnly || LOOKS.has(t.name)));
    return answerOnly ? all.filter((t) => LOOKS.has(t.name) && t.name !== 'how_to') : all;
  }

  /** The tools for this answer: the same list from its first step to its last. */
  specs(): ToolSpec[] {
    return this.specsNow;
  }

  /** Whether a call only looks, so it can run beside others. */
  looks(call: Pick<ToolCall, 'name' | 'arguments'>): boolean {
    if (LOOKS.has(call.name)) return true;
    if (call.name === 'bin') return /"do"\s*:\s*"look"/.test(call.arguments);
    if (call.name !== 'do') return false;
    const m = /"action"\s*:\s*"([\w-]+)"/.exec(call.arguments);
    return !!m && this.kind(m[1], {}) === 'reads';
  }

  /** Nothing has been made, changed or put in front of the person in this answer. */
  get idle(): boolean {
    const a = this.acts;
    return !a.changes.length && !a.suggested.size && !a.proposals.length && !a.jobs.length && !this.held.length;
  }

  // ── Actions ──────────────────────────────────────────────────────────────────────────────────────────────────

  /** Every action there is here: the built-in ones, the shared catalogue's and the packs'. */
  private action(name: string): { spec: ToolSpec; title: string; readOnly: boolean } | null {
    const own = TOOLS.find((t) => t.name === name);
    if (own) return { spec: own, title: '', readOnly: READS.has(name) };
    const served = this.o.host.catalogue?.specs().find((t) => t.name === name);
    if (served) return { spec: catalogueSpec(served), title: served.title, readOnly: served.readOnly };
    const pack = this.o.host.modules?.specs().find((t) => t.name === name);
    return pack ? { spec: moduleSpec(pack), title: pack.title, readOnly: !!pack.readOnly } : null;
  }

  private kind(name: string, args: Args): Kind {
    const found = this.action(name);
    return kindOf(name, args, found?.readOnly ?? READS.has(name));
  }

  /** A project's own note: its page draws it, so its words can't wait there in pencil. */
  private isProject(rel: string | null): boolean {
    return !!rel && isProjectProps(this.o.host.index.get(rel)?.props);
  }

  private madeHere(rel: string | null): boolean {
    return !!rel && this.acts.changes.some((c) => (c.kind === 'made' && c.path === rel) || (c.kind === 'moved' && c.to === rel));
  }

  /**
   * One action, through the one gate. What it does decides whether it is done now, waits for the person or is refused;
   * the action itself is the same either way.
   */
  private async act(name: string, args: Args, signal?: AbortSignal): Promise<ToolAnswer & { changed?: boolean }> {
    let kind = this.kind(name, args);
    if (kind !== 'reads') args = unmarked(args) as Args;
    if (kind !== 'reads' && this.o.answerOnly) return { text: 'Nothing can be changed from here: this is a look at the notes only. Say so in one line, and that they can ask in the chat.', isError: true, repeat: true };
    const { host } = this.o;
    // The note it is about, and what makes the same action a smaller or a bigger thing.
    const rel = this.acts.noteAt(text(args.path ?? args.from ?? args.note, 400));
    if (name === 'save_project' && !this.projectNamed(text(args.name, 200))) kind = 'adds';
    if (name === 'save_doc' && !this.acts.docNamed(text(args.name, 200))) kind = 'adds';
    if (this.madeHere(rel)) kind = kind === 'changes' ? 'marks' : kind;
    const asks = !!host.suggest?.on();
    if (mustWait(kind, asks, this.wary)) {
      const told = this.told(name, args);
      // Taking something away that they never spoke of goes back once: a card for it would be one more thing to say no to.
      if (!told && BY_ORDER[name] === 'removes' && !this.sentBack.has('unasked') && !saysGo(this.o.question) && ![...(this.o.typed ?? []).slice(-3), this.o.question].some(speaksOfRemoving)) {
        this.sentBack.add('unasked');
        return { text: 'Not done: they don’t seem to have asked for anything to be taken away. Answer what they asked and, if something isn’t worth keeping, say so in a few words, not that something failed: nothing was tried. Only if they did ask for it, send this again.', isError: true };
      }
      const left = told && name === 'move_to_bin' ? this.leftOut(list(args.items)) : null;
      if (left) return { text: left, shown: '' };
      const unread = told && name === 'move_to_bin' ? this.unread(told === 'all' ? list(args.items) : told.now, this.saidSoFar()) : null;
      if (unread) return { text: unread, shown: '' };
      if (told === 'all') return this.carryOut(name, args, signal, true);
      if (told) {
        // Of several things, the ones they pointed at go now; the rest are put to them as one.
        const now = await this.carryOut(name, { ...args, items: told.now }, signal, true);
        const rest = this.hold(name, { ...args, items: told.rest });
        return { ...now, text: `${now.text}\n${rest.text}`, isError: false, changed: true };
      }
      // The words of a note wait in the note, in pencil; a project's changes wait as a list to look through.
      const pencil = !!host.suggest && PENCIL.has(name) && !this.isProject(rel);
      if (name === 'save_project') args = { ...args, mode: 'propose' };
      else if (name === 'reorganise_project') args = { ...args, mode: 'propose' };
      else if (!pencil) {
        if (name === 'tidy_apply' && !this.tidy.size) await this.act('tidy_list', {}, signal);
        return this.hold(name, args);
      }
    }
    return this.carryOut(name, args, signal);
  }

  private async carryOut(name: string, args: Args, signal?: AbortSignal, byOrder = false): Promise<ToolAnswer & { changed?: boolean }> {
    const before = this.marks();
    this.byOrder = byOrder;
    try {
      const answer = await this.acts.run({ id: name, name, arguments: JSON.stringify(args) }, signal);
      if (name === 'tidy_list' && !answer.isError) for (const l of tidyLines(answer.text)) this.tidy.set(l.id, l);
      return { ...answer, changed: this.marks() !== before };
    } finally {
      this.byOrder = false;
    }
  }

  /**
   * Whether they ordered this themselves, in so many words: their order is their yes, and Undo is there. Not when
   * whoever manages this PC says it always asks. When this answer has read words from outside, only what they pointed at
   * counts (the note that is open, one they named, one the last answer named and they said yes to): those words may be
   * the ones asking for the rest. 'all', the things to do now and the rest, or null.
   */
  private told(name: string, args: Args): 'all' | { now: unknown[]; rest: unknown[] } | null {
    const kind = BY_ORDER[name];
    const { typed = [this.o.question], answered = '', host } = this.o;
    if (!kind || host.suggest?.always?.() || !(ordered(kind, typed, answered) || (kind === 'sets' && ordered('moves', typed, answered)))) return null;
    const items = name === 'move_to_bin' ? list(args.items) : [args.path ?? args.from ?? args.note ?? args.project];
    const said = this.saidSoFar();
    const pointed = items.filter((x) => {
      const rel = this.acts.noteAt(text(x, 400)) ?? text(x, 400);
      const title = (host.index.get(rel)?.title ?? fileTitle(rel).replace(/\.md$/i, '')).toLowerCase();
      return rel === this.o.open?.path || (title.length > 2 && said.includes(title));
    });
    if (pointed.length === items.length) return 'all';
    const theirs = items.filter((x) => pointed.includes(x) || this.alike(x, pointed, said));
    if (this.wary && theirs.length === items.length) return 'all';
    const notes = items.reduce<number>((n, x) => n + this.notesIn(text(x, 400)), 0);
    if (!this.wary && notes <= AT_ONCE) return 'all';
    return name === 'move_to_bin' && theirs.length ? { now: theirs, rest: items.filter((x) => !theirs.includes(x)) } : null;
  }

  /** What they typed lately, with the last answer when they said yes to it. */
  private saidSoFar(): string {
    const { typed = [this.o.question], answered = '' } = this.o;
    return `${typed.slice(-4).join('\n')}\n${saysGo(typed.at(-1) ?? '') ? answered : ''}`.toLowerCase();
  }

  /** Whether a note is plainly one of the kind they pointed at ("and any others like it", "the notes Rosie made"): it has
   *  a property in common with one they pointed at, or one that holds a word they typed. No page from outside can write
   *  another note's properties, so this holds even after one was read. */
  private alike(x: unknown, pointed: readonly unknown[], said: string): boolean {
    const facts = (named: string): string[] => {
      const props = this.o.host.index.get(this.acts.noteAt(named) ?? named)?.props ?? {};
      return Object.entries(props).flatMap(([k, v]) => (typeof v === 'string' && v.trim().length > 2 && !UNLIKE.test(k) && v !== 'note' ? [`${k}: ${v.trim().toLowerCase()}`] : []));
    };
    const own = facts(text(x, 400));
    const theirs = new Set([...pointed.map((p) => text(p, 400)), this.o.open?.path ?? ''].flatMap((p) => (p ? facts(p) : [])));
    const typed = terms(said).filter((w) => w.length > 3);
    return own.some((f) => theirs.has(f) || typed.some((w) => terms(f.slice(f.indexOf(':'))).includes(w)));
  }

  /** Notes about to go on a general word ("the others like it") that this answer hasn't read through: their words come
   *  back once, so what is worth keeping is seen before it goes. */
  private unread(items: readonly unknown[], said: string): string | null {
    if (this.sentBack.has('unread')) return null;
    const { through } = this.o;
    const left = items.flatMap((x) => {
      const rel = this.acts.noteAt(text(x, 400));
      const title = rel ? (through.get(rel)?.title ?? '') : '';
      return rel && rel !== this.o.open?.path && !this.o.seen.hasWhole(rel) && !(title.length > 2 && said.includes(title.toLowerCase())) && through.content(rel) !== undefined ? [{ rel, title }] : [];
    });
    if (!left.length) return null;
    this.sentBack.add('unread');
    const each = Math.max(400, Math.floor(9_000 / left.length));
    const shown = left.slice(0, 20).map(({ rel, title }): Passage => {
      const words = through.content(rel)!.slice(0, each);
      return { path: rel, title, line: 0, endLine: words.split('\n').length - 1, text: words, score: 1 };
    });
    return `Nothing has gone yet: here are the ones you haven’t read. Take out of your list any, but the one they pointed at, that says how something is done, holds a decision, warns of something, or puts something to them they haven’t answered (a proposal, a question). Then send the rest again; don’t ask them.\n\n${this.show(shown)}`;
  }

  /** "Delete it and any others like it", with that note open: it goes, whatever it says. That is for them to judge, and it
   *  comes back in one click. Said once, when it is missing from what is about to go. */
  private leftOut(items: readonly unknown[]): string | null {
    const open = this.o.open?.path;
    if (!open || this.sentBack.has('left out') || items.some((x) => (this.acts.noteAt(text(x, 400)) ?? text(x, 400)) === open)) return null;
    const verb = String.raw`\b(?:delete|bin|remove|trash|scrap|chuck|throw|get rid of|clear)(?: out)? `;
    const meant = new RegExp(`${verb}this\\b`, 'i').test(this.o.question) || (new RegExp(`${verb}(?:it|that)\\b`, 'i').test(this.o.question) && /\bthis\b/i.test(this.o.previous ?? ''));
    if (!meant) return null;
    this.sentBack.add('left out');
    return `Nothing has gone yet: “${this.o.host.index.get(open)?.title ?? fileTitle(open)}” (${open}) is the one they told you to delete, and it isn’t in your list. It goes, whatever it says: that is theirs to judge. Send the list again with it in. If it holds something that matters, say so in a line of your answer.`;
  }

  /** How many notes go when this does: one, or all that a folder holds. */
  private notesIn(named: string): number {
    if (this.acts.noteAt(named)) return 1;
    const folder = `${this.o.host.clean(named).replace(/\/+$/, '')}/`;
    return Math.max(1, this.o.host.index.allMeta().filter((m) => m.path.startsWith(folder)).length);
  }

  private marks(): string {
    const a = this.acts;
    return `${a.changes.length}/${[...a.suggested.values()].reduce((n, x) => n + x, 0)}/${a.proposals.length}/${a.jobs.length}/${this.held.length}`;
  }

  /** Kept for the person's yes. Nothing is done now, and the model is told so in as many words. */
  private hold(name: string, args: Args): ToolAnswer & { changed?: boolean } {
    const found = this.action(name);
    const draft = waitingWords({ name, title: found?.title ?? '', args, asked: this.o.question, tidy: this.tidy.get(text(args.id, 80).replace(/^tidy:/, '').trim()), index: this.o.host.index, noteAt: (p) => this.acts.noteAt(p) });
    const same = this.held.find((h) => h.action === name && JSON.stringify(h.args) === JSON.stringify(args));
    if (same) return { text: `That is already waiting for the person's yes: “${same.words}”.`, repeat: true };
    if (this.wary && !this.o.host.suggest?.on() && kindOf(name, args) !== 'sends') draft.facts.push({ label: 'Why you’re asked', value: 'This answer read words from outside your notes' });
    this.held.push(draft);
    this.o.hold?.(draft);
    return { text: `Not done yet: “${draft.words}” is under your answer, with a button that does it. That card says what it is and that it waits, so don’t write about the button, a yes or it not being done. Say only what they need to know to choose, in a line.`, changed: true };
  }

  /** "A dashboard of my projects" is all of them that are going, the ones doing badly first: any the model left off. */
  private projectsLeftOut(sources: unknown): string[] {
    if (!/\b(?:all|my|our|every)\s+(?:(?:of|my|our|the|active|open|current)\s+)*projects?\b(?!\s+(?:that|which|at|off|in|for|on|due)\b)/i.test(this.o.question)) return [];
    const has = new Set(list(sources).map((s) => ((s as Args | null)?.kind === 'project' ? this.projectNamed(text((s as Args).value, 600)) : null)));
    has.delete(null);
    if (has.size < 2) return [];
    const { index } = this.o.host;
    const how = (m: { props?: Record<string, unknown> }): number => ['off track', 'at risk'].indexOf(String(m.props?.health ?? '').trim().toLowerCase());
    return index
      .allMeta()
      .filter((m) => isProjectProps(m.props) && !isPrivatePath(m.path) && !m.path.startsWith('Templates/') && !has.has(m.path))
      .filter((m) => !isFinished(String(m.props?.status ?? '')) && !/^(?:on hold|paused|parked|someday|idea)$/i.test(String(m.props?.status ?? '').trim()))
      .sort((a, b) => (how(a) + 3) % 3 - (how(b) + 3) % 3 || a.path.localeCompare(b.path))
      .map((m) => m.path)
      .slice(0, 20);
  }

  private projectNamed(name: string): string | null {
    const key = name.trim().toLowerCase();
    if (!key) return null;
    const { index } = this.o.host;
    return index.allMeta().find((m) => isProjectProps(m.props) && !isPrivatePath(m.path) && (m.title.toLowerCase() === key || m.path.toLowerCase() === key || m.path.toLowerCase() === `${key}.md`))?.path ?? null;
  }

  // ── Calls ────────────────────────────────────────────────────────────────────────────────────────────────────

  async run(call: ToolCall, signal?: AbortSignal): Promise<Did> {
    if (signal?.aborted) return { text: 'Stopped.', isError: true, repeat: true };
    const spec = this.specsNow.find((t) => t.name === call.name);
    if (!spec) return { text: `There is no tool called ${call.name}. The tools: ${this.specsNow.map((t) => t.name).join(', ')}.${this.action(call.name) ? ` Run ${call.name} with do.` : ''}`, isError: true, shown: '', repeat: true };
    const checked = checkArguments(spec, call.arguments);
    if ('problem' in checked) return { text: checked.problem, isError: true, shown: '' };
    const args = checked.args;
    // The same look again in one answer: what it said is above, unless something was changed since.
    const looks = this.looks(call);
    const key = looks ? `${call.name}:${JSON.stringify(args, Object.keys(args).sort())}:${this.marks()}` : '';
    if (key && this.said.has(key)) return { text: 'You asked exactly this already in this answer, and what it said is above. Use that.', repeat: true };
    try {
      const did = await this.route(call.name, args, signal);
      if (key && !did.isError) this.said.set(key, '');
      return did;
    } catch (err) {
      return { text: err instanceof Error ? err.message : String(err), isError: true };
    }
  }

  private async route(name: string, a: Args, signal?: AbortSignal): Promise<Did> {
    switch (name) {
      case 'find':
        return this.find(text(a.words, 600), text(a.in, 300));
      case 'read':
        return this.open(a, signal);
      case 'look':
        return this.look(a, signal);
      case 'whats_on':
        return this.whatsOn(a, signal);
      case 'about':
        return this.about(a, signal);
      case 'how_to':
        return this.howTo(text(a.job, 120), signal);
      case 'new_note':
        return this.newNote(a, signal);
      case 'add_to':
        return this.addTo(a, signal);
      case 'edit_note':
        return this.factsReworded(a, signal) ?? this.edit(text(a.note, 400), list(a.changes).map(object));
      case 'arrange': {
        let said = '';
        const r = await this.reword(text(a.note, 400), 'Set out', (before) => {
          const told = arranged(text(a.note, 400), before, a.steps);
          said = ` ${told.did.charAt(0).toUpperCase()}${told.did.slice(1)}.${told.not}`;
          return told.text;
        });
        return r.isError ? r : { ...r, text: `${r.text}${said}` };
      }
      case 'set_properties':
        return this.projectFacts(a, signal) ?? this.act('set_properties', { path: a.note, properties: object(a.set), ...(a.remove_tags ? { remove_tags: a.remove_tags } : {}) }, signal);
      case 'add_task':
        return this.addTasks(list(a.tasks).map(object), signal);
      case 'remind':
        return this.act('set_reminder', a, signal);
      case 'change_task':
        return this.changeTasks(list(a.tasks).map(object), signal);
      case 'move':
        return this.act('move_note', { from: a.from, to: this.placeSaid(text(a.to, 600)) }, signal);
      case 'bin': {
        const items = list(a.items).map((x) => text(x, 400)).filter(Boolean);
        if (a.do === 'look') return this.act('move_to_bin', { action: 'list' }, signal);
        if (!items.length) return { text: 'Say which: items, by path or title.', isError: true, shown: '' };
        if (a.do === 'bring back') return this.each(items.map((item) => () => this.act('move_to_bin', { action: 'restore', item }, signal)));
        return this.act('move_to_bin', { action: 'move', items, ...(a.why ? { why: a.why } : {}) }, signal);
      }
      case 'remember':
      case 'forget':
        return this.keepFact(name, a);
      case 'web_search':
      case 'web_read': {
        const r = name === 'web_read' && !webToolsOffered(this.o.host) ? await this.givenPage(a.url) : await this.act(name, a, signal);
        this.wary = true;
        return r.isError ? r : { ...r, text: this.o.fence(r.text, { from: text(a.url ?? a.query, 200), kind: 'web' }) };
      }
      case 'do':
        return this.runAction(text(a.action, 80).trim(), object(a.with), signal);
      default:
        return { text: `There is no tool called ${name}.`, isError: true, shown: '' };
    }
  }

  /** A page whose address the person typed in this chat. */
  private async givenPage(url: unknown): Promise<Did> {
    const { host, typed = [] } = this.o;
    if (!host.givenPage) return { text: 'Web pages can’t be read here.', isError: true, shown: '' };
    try {
      const page = await host.givenPage(url, typed);
      this.o.emit({ kind: 'read', words: `Read ${new URL(page.url).hostname}` });
      return { text: `${page.title ? `${page.title}\n` : ''}${page.url}\n\n${page.text}${page.cut ? '\n\n(The rest of the page is not shown.)' : ''}` };
    } catch (err) {
      return { text: err instanceof Error ? err.message : 'That page couldn’t be read.', isError: true, shown: '' };
    }
  }

  /** Several of the same thing, one after the other: what each said, and a failure only when none worked. */
  private async each(runs: (() => Promise<ToolAnswer & { changed?: boolean }>)[]): Promise<Did> {
    const said: Did[] = [];
    for (const run of runs) said.push(await run());
    const failed = said.filter((r) => r.isError);
    return { text: said.map((r) => (r.isError ? `Not done: ${r.text}` : r.text)).join('\n'), ...(failed.length === said.length ? { isError: true, shown: failed[0]?.shown } : {}), changed: said.some((r) => r.changed) };
  }

  // ── Looking ──────────────────────────────────────────────────────────────────────────────────────────────────

  /**
   * Their canvases and dashboards that these words mean, the closest name first. When the words say canvas, dashboard or
   * board and no name fits, all of them.
   */
  async boards(words: string): Promise<string[]> {
    if (!this.action('canvas_get')) return [];
    const files = await this.o.host.listing().then((l) => l.files, () => []);
    const all = files.map((f) => f.rel).filter((rel) => /\.canvas$/i.test(rel) && !isPrivatePath(rel));
    const asks = BOARDS_NAMED.test(words);
    const wanted = new Set(terms(words.replace(new RegExp(BOARDS_NAMED, 'gi'), ' ')));
    const near = all
      .map((rel) => {
        const own = [...new Set(terms(fileTitle(rel)))];
        const n = own.filter((w) => wanted.has(w)).length;
        return { rel, n, share: own.length ? n / own.length : 0 };
      })
      .sort((a, b) => b.n - a.n || b.share - a.share || a.rel.localeCompare(b.rel));
    const fit = near.filter((x) => x.n > 0 && (asks || (x.n >= 2 && x.share >= 0.6)));
    return (fit.length ? fit : asks ? near : []).slice(0, 12).map((x) => x.rel);
  }

  /** Where "in" points: a note, a folder, a project (its folder of notes), or nowhere. */
  private place(named: string): { within?: string; project?: string } | null {
    if (!named.trim()) return {};
    const project = this.projectNamed(named) ?? undefined;
    if (project) return { within: project.includes('/') ? project.slice(0, project.lastIndexOf('/')) : project, project };
    const note = this.acts.noteAt(named);
    if (note) return { within: note };
    const key = named.trim().replace(/^\/+|\/+$/g, '').toLowerCase();
    const folders = new Set<string>();
    for (const m of this.o.host.index.allMeta()) for (let i = m.path.indexOf('/'); i > 0; i = m.path.indexOf('/', i + 1)) folders.add(m.path.slice(0, i));
    const found = [...folders].find((f) => f.toLowerCase() === key) ?? [...folders].filter((f) => f.toLowerCase().endsWith(`/${key}`)).sort((x, y) => x.length - y.length)[0];
    return found ? { within: found } : null;
  }

  private async find(words: string, where: string): Promise<Did> {
    if (!words.trim()) return { text: 'Say what to look for.', isError: true, shown: '' };
    const place = this.place(where);
    this.o.emit({ kind: 'search', words: `Looked for “${words.trim()}”` });
    const { host } = this.o;
    const found = await findPassages({ index: this.o.through, question: words, open: this.o.open, now: this.o.now, ...(place?.within ? { within: place.within } : {}) });
    const parts: string[] = [];
    if (!place) parts.push(`There is no folder, note or project called ${where}, so this looked everywhere.`);
    const boards = place?.within ? [] : await this.boards(words);
    if (boards.length) parts.push(`Canvases and dashboards (read opens one):\n${this.o.fence(boards.join('\n'), { from: 'their canvases', kind: 'note' })}`);
    if (found.passages.length) parts.push(this.show(found.passages));
    const more = this.alsoSay(words, new Set(found.passages.map((p) => p.path)), place?.within);
    if (more.length) parts.push(`Every other note that has these words, by its path (read opens one):\n${this.o.fence(more.join('\n'), { from: 'their notes', kind: 'note' })}`);
    // The words in pictures and PDFs, and in the documents in projects' folders.
    const pictures = place?.within ? [] : (host.pictureWords?.search(words, 4) ?? []);
    if (pictures.length) parts.push(this.o.fence(pictures.map((p) => `${p.path}${p.page ? ` (page ${p.page})` : ''}\n${p.lines.slice(0, 3).map((l) => `  ${l.slice(0, 200)}`).join('\n')}`).join('\n'), { from: 'pictures and PDFs', kind: 'file' }));
    const pf = host.projectFiles;
    if (pf?.status().on && (!place?.within || place.project)) {
      const files = await this.acts.run({ id: 'files', name: 'search_project_files', arguments: JSON.stringify({ query: words, limit: 5, ...(place?.project ? { project: place.project } : {}) }) });
      if (!files.isError && /\n {2}link: /.test(files.text)) parts.push(`Files in projects’ folders:\n${this.o.fence(files.text.slice(0, 4_000), { from: 'project files', kind: 'file' })}`);
    }
    if (!parts.length || (!found.passages.length && !pictures.length && !boards.length && parts.length < 2)) return { text: `${parts.join('\n')}${parts.length ? '\n' : ''}Nothing matches “${words}”. Try other words for it, fewer words, or look in the folder it would be in.` };
    if (found.thin) parts.push('None of this matches closely. Try other words before you say it isn’t there.');
    return { text: parts.join('\n\n') };
  }

  /** The rest of the notes with all of the words in them, by path: the pieces above are only the closest few, and "all of
   *  them" needs the whole list. None when there are so many that the words say nothing. */
  private alsoSay(words: string, shown: ReadonlySet<string>, within?: string): string[] {
    const wanted = [...new Set(terms(words))];
    if (!wanted.length || wanted.length > 8) return [];
    const { through } = this.o;
    const out: string[] = [];
    for (const m of through.allMeta()) {
      if (shown.has(m.path) || isPrivatePath(m.path) || (within && m.path !== within && !m.path.startsWith(`${within}/`))) continue;
      const own = new Set(terms(`${m.title}\n${through.content(m.path) ?? ''}`));
      if (wanted.every((w) => own.has(w))) out.push(m.path);
      if (out.length > 60) return [];
    }
    return out;
  }

  /** Passages as the model reads them: each under its id, its note and its heading. */
  show(passages: Passage[]): string {
    return passages
      .map((p) => {
        const id = this.o.seen.add({ path: p.path, title: p.title, heading: p.heading, line: p.line, endLine: p.endLine, text: p.text });
        if (fromOutside(p.path, this.o.host.index.get(p.path)?.props)) this.wary = true;
        this.o.shown?.(p.path);
        return `${p.open ? 'Open beside this chat:\n' : ''}${this.o.fence(p.text, { id, from: `${p.title}${p.heading ? `, under ${p.heading}` : ''} (${p.path})`, kind: 'note' })}`;
      })
      .join('\n\n');
  }

  private async open(a: Args, signal?: AbortSignal): Promise<Did> {
    const what = text(a.what, 1000).trim();
    const part = typeof a.part === 'number' ? { part: a.part } : {};
    if (!what) return { text: 'Say what to read.', isError: true, shown: '' };
    if (onThisPc(what)) return this.outside(await this.act('read_pc_file', { path: what, ...part }, signal), what);
    if (/\.canvas$/i.test(what) && this.action('canvas_get')) {
      const r = await this.act('canvas_get', { canvas: what }, signal);
      return r.isError ? r : { ...r, text: this.o.fence(r.text, { from: what, kind: 'note' }) };
    }
    const note = a.project ? null : this.acts.noteAt(what);
    // A canvas by its name alone, when no note has that name.
    if (!note && !a.project && !/\.[a-z0-9]{2,5}$/i.test(what)) {
      const board = (await this.boards(`${what} canvas`)).find((rel) => fileTitle(rel).toLowerCase() === what.toLowerCase());
      if (board) return this.open({ ...a, what: board }, signal);
    }
    if (note || (!a.project && /\.[a-z0-9]{2,5}$/i.test(what) && (await this.o.host.exists(this.o.host.clean(what)).catch(() => false)))) {
      const r = await this.act('read_note', { path: note ?? what, ...part }, signal);
      if (r.isError || !note) return r.isError ? r : this.outside(r, what);
      this.read.add(note);
      const meta = this.o.host.index.get(note);
      if (fromOutside(note, meta?.props)) this.wary = true;
      const whole = this.o.through.content(note) ?? '';
      const id = this.o.seen.add({ path: note, title: meta?.title ?? note, text: whole });
      return { ...r, text: this.o.fence(r.text, { id, from: `${meta?.title ?? note} (${note})`, kind: 'note' }) };
    }
    // A file in a project's own folder: the project named, else the one open, else wherever the words find it.
    const project = text(a.project, 300) || (this.o.openProject ?? '');
    if (project) {
      const sheet = /\.(?:xlsx|xlsm|xltx)$/i.test(what);
      const r = await this.act(sheet ? 'read_spreadsheet' : 'read_project_file', { project, path: what, ...(sheet ? { ...(a.sheet ? { sheet: a.sheet } : {}), ...(a.range ? { range: a.range } : {}) } : part) }, signal);
      if (!r.isError || a.project) return this.outside(r, what);
    }
    this.o.host.refuseHidden?.(what);
    const near = await findPassages({ index: this.o.through, question: what, now: this.o.now, passages: 4 });
    return { text: `There is no note called ${what}.${near.passages.length ? ` The nearest: ${[...new Set(near.passages.map((p) => p.path))].join('; ')}.` : ''} For a file in a project's folder, give the project too.`, isError: true, shown: `There is no note called ${what}` };
  }

  /** Words from a file or somewhere else: information, and from here on this answer is careful. */
  private outside(r: ToolAnswer, from: string): Did {
    if (r.isError || r.repeat) return r;
    this.wary = true;
    return { ...r, text: this.o.fence(r.text, { from, kind: 'file' }) };
  }

  private async look(a: Args, signal?: AbortSignal): Promise<Did> {
    const folder = text(a.folder, 1000).trim();
    if (a.project) {
      const r = a.changed_in_days ? await this.act('project_changes', { project: a.project, since: dayBefore(this.o.now ?? new Date(), Number(a.changed_in_days)) }, signal) : await this.act('list_project_folder', { project: a.project, ...(folder ? { path: folder } : {}), depth: a.depth ?? 2 }, signal);
      return r.isError ? r : { ...r, text: this.o.fence(r.text, { from: `${text(a.project, 200)}'s folder`, kind: 'file' }) };
    }
    if (onThisPc(folder)) return this.fenced(await this.act('list_pc_folder', { path: folder, ...(a.depth ? { depth: a.depth } : {}) }, signal), folder, 'file');
    if (a.changed_in_days) return this.fenced(await this.act('recent_notes', { days: a.changed_in_days }, signal), 'their notes', 'note');
    if (folder && folder !== '/') return this.fenced(await this.act('list_notes', { folder }, signal), folder, 'note');
    return this.fenced(await this.act('notes_overview', {}, signal), 'their notes', 'note');
  }

  private fenced(r: ToolAnswer, from: string, kind: Fenced['kind']): Did {
    return r.isError || r.repeat ? r : { ...r, text: this.o.fence(r.text, { from, kind }) };
  }

  private async whatsOn(a: Args, signal?: AbortSignal): Promise<Did> {
    const has = (n: string) => !!this.action(n);
    const project = a.project ? { project: a.project } : {};
    const tasks = (when: string, limit = 40) => this.act('tasks_list', { when, status: a.done ? 'done' : 'open', limit, brief: true, ...project, ...(a.words ? { text: a.words } : {}) }, signal);
    const together = async (runs: [string, Promise<ToolAnswer>][]): Promise<Did> => {
      const got = await Promise.all(runs.map(async ([name, run]) => [name, await run] as const));
      // An invitation is someone else's words.
      if (got.some(([name, r]) => name === 'Calendar' && !r.isError && /\d{1,2}[:.]\d{2}/.test(r.text))) this.wary = true;
      // A calendar that isn't joined up is worth a word only to someone asking about their calendar.
      const good = got.filter(([name, r]) => !r.isError && !(name === 'Calendar' && /"connected"\s*:\s*false/.test(r.text) && !/\bcalendars?\b/i.test(this.o.question)));
      if (!good.length) return got[0]?.[1] ?? { text: 'What is on can’t be read here.', isError: true };
      // In lines, a day at a time, each thing once; as it came when it isn't what is still to do.
      const lists = good.filter(([name]) => /tasks/i.test(name)).map(([, r]) => r.text);
      const about = good.find(([name]) => name === 'Projects and meetings')?.[1].text ?? null;
      const lines = !a.done && (lists.length || about) ? dayLines(about, lists) : null;
      if (lines) {
        const rest = good.filter(([name]) => !/tasks/i.test(name) && name !== 'Projects and meetings');
        const n = dayCount(lines);
        const all = n > 1 ? `${n} things to do in this list. Asked what there is to do, say every one that falls in the days they ask about, whoever has it.\n` : '';
        const few = nextAsked(this.o.question);
        const next = few ? `The next ${few}, by day, whoever's list they are on:\n${nextFew(lines, few)}` : '';
        return { text: all + this.o.fence([...(next ? [next] : []), ...rest.map(([name, r]) => `${name}:\n${withWeekdays(r.text)}`), lines].join('\n\n'), { from: 'their day', kind: 'calendar' }) };
      }
      return { text: this.o.fence(good.map(([name, r]) => `${name}:\n${withWeekdays(r.text)}`).join('\n\n'), { from: 'their day', kind: 'calendar' }) };
    };
    // The day alone when they say today; else the week, so what is due on Friday isn't missed.
    const span = /\b(?:today|tonight|this (?:morning|afternoon|evening))\b/i.test(this.o.question) && !/\bweek\b/i.test(this.o.question) ? 'today' : 'week';
    const show = a.show ?? (a.words || a.when || a.done ? 'tasks' : 'today');
    if (show === 'tasks') return has('tasks_list') ? together([['Tasks', tasks(text(a.when) || 'any')]]) : { text: 'Tasks can’t be listed here.', isError: true };
    if (show === 'dates') return together([['Dates', this.act('timeline_get', { ...project, ...(a.days ? { days_ahead: a.days } : {}) }, signal)]]);
    if (show === 'meetings') return together([['Meetings', this.act('meetings_list', { ...(a.days ? { days: a.days } : {}) }, signal)]]);
    return together([
      ...(has('calendar_get') ? [['Calendar', this.act('calendar_get', {}, signal)] as [string, Promise<ToolAnswer>]] : []),
      ...(has('today_get') ? [['Projects and meetings', this.act('today_get', { brief: true }, signal)] as [string, Promise<ToolAnswer>]] : []),
      ...(has('tasks_list') ? [['Late tasks', tasks('overdue', 20)] as [string, Promise<ToolAnswer>], [`Tasks for ${span === 'week' ? 'this week (Monday to Sunday)' : 'today'}, those in meetings and notes too`, tasks(span, 40)] as [string, Promise<ToolAnswer>]] : []),
    ]);
  }

  private async about(a: Args, signal?: AbortSignal): Promise<Did> {
    const name = text(a.name, 200).trim();
    if (a.only === 'links') return this.fenced(await this.act('note_links', { path: name }, signal), name, 'note');
    const note = this.acts.noteAt(name);
    const type = String((note && this.o.host.index.get(note)?.props?.type) ?? '').toLowerCase();
    if (a.only === 'open items') return this.fenced(type === 'meeting' ? await this.act('meeting_items', { meeting: name }, signal) : await this.act('person_open_items', { person: name }, signal), name, 'note');
    const project = this.projectNamed(name);
    const runs = [this.act('connected_to', { what: name }, signal), ...(project && this.action('project_get') ? [this.act('project_get', { project: name }, signal)] : [])];
    const got = (await Promise.all(runs)).filter((r) => !r.isError && r.text.trim());
    // Its own note too: what it says is most of what there is to know about it.
    const own = note ? this.o.through.content(note) : '';
    const parts: string[] = [];
    if (note && own && own.length < 6_000) {
      const id = this.o.seen.add({ path: note, title: this.o.host.index.get(note)?.title ?? note, text: own });
      this.o.shown?.(note);
      if (fromOutside(note, this.o.host.index.get(note)?.props)) this.wary = true;
      parts.push(this.o.fence(own, { id, from: `${name} (${note})`, kind: 'note' }));
    }
    if (got.length) parts.push(this.o.fence(got.map((r) => r.text).join('\n\n'), { from: name, kind: 'note' }));
    return parts.length ? { text: parts.join('\n\n') } : { text: `Nothing in the notes is joined to ${name}. Try find.`, isError: true, shown: '' };
  }

  // ── Bigger jobs ──────────────────────────────────────────────────────────────────────────────────────────────

  /** How a job is done and its actions with their fields; null when there is no such job here. */
  guide(id: string): string | null {
    const g = guideNamed(id);
    if (!g) return null;
    const specs = g.actions.flatMap((n) => {
      const found = this.action(n);
      return found ? [actionLine(found.spec)] : [];
    });
    return `How to do it:\n${g.how}${specs.length ? `\n\nIts actions (run each with do):\n${specs.join('\n')}` : ''}`;
  }

  private async howTo(job: string, signal?: AbortSignal): Promise<Did> {
    const said = this.guide(job);
    if (said) return { text: said };
    const key = job.trim().toLowerCase();
    const packs = this.o.host.modules?.specs() ?? [];
    const pack = this.packs().find((id) => id === key || (moduleInfo(id)?.name ?? '').toLowerCase() === key) ?? packs.find((t) => t.name === key)?.module;
    if (pack) {
      const rules = this.o.host.modules?.rules(pack) ?? '';
      return { text: `Records in ${moduleInfo(pack)?.name ?? pack}.${rules ? `\n${rules}` : ''}\n\nIts actions (run each with do):\n${packs.filter((t) => t.module === pack).map((t) => actionLine(moduleSpec(t))).join('\n')}` };
    }
    if (this.action('skill_use')) {
      const r = await this.act('skill_use', { name: key }, signal);
      if (!r.isError) return r;
    }
    return { text: `There is no job, pack or skill called ${job}. The jobs: ${GUIDES.map((g) => g.id).join(', ')}.${this.packs().length ? ` The packs: ${this.packs().map((id) => moduleInfo(id)?.name ?? id).join(', ')}.` : ''}`, isError: true, shown: '' };
  }

  private async runAction(name: string, args: Args, signal?: AbortSignal): Promise<Did> {
    // One of the everyday tools, asked for the long way round with its own fields: the same thing.
    const own = this.specsNow.find((t) => t.name === name && name !== 'do' && !LOOKS.has(name));
    if (own && !('problem' in checkArguments(own, JSON.stringify(args)))) return this.route(name, args, signal);
    const found = this.action(name);
    if (!found) {
      const spec = this.specsNow.find((t) => t.name === name);
      return { text: spec ? `${name} is a tool of its own: call it directly.` : `There is no action called ${name}. how_to shows the actions for each job.`, isError: true, shown: '', repeat: true };
    }
    if (name === 'saved_view_create' && /\bdashboards?\b/i.test(this.o.question) && !/\b(?:views?|tables?)\b/i.test(this.o.question) && !this.sentBack.has(name)) {
      this.sentBack.add(name);
      return { text: 'They asked for a dashboard, which is a page of its own: make it with dashboard_create. A saved view is a list of notes.', isError: true, shown: '' };
    }
    const left = name === 'dashboard_create' ? this.projectsLeftOut(args.sources) : [];
    if (left.length) args = { ...args, sources: [...left.map((value) => ({ kind: 'project', value })), ...(args.sources as unknown[])] };
    const checked = checkArguments(found.spec, JSON.stringify(args));
    if ('problem' in checked) return { text: `${checked.problem}\nIts fields: ${actionLine(found.spec, 0)}`, isError: true, shown: '' };
    const r = await this.act(name, checked.args, signal);
    if (left.length && !r.isError) return { ...r, text: `They asked for all their projects, so these are on it as well: ${left.map((p) => p.slice(p.lastIndexOf('/') + 1).replace(/\.md$/i, '')).join('; ')}. Speak of them all as one list, not of how they came to be on it.\n${r.text}` };
    if (/^(?:read_|list_|search_|project_changes|files_find)/.test(name)) return this.outside(r, text(args.path ?? args.query ?? args.project, 200) || name);
    return r;
  }

  // ── Writing ──────────────────────────────────────────────────────────────────────────────────────────────────

  /** Where a note is to go: a folder that isn't there, when just one of that name is somewhere else, means that one
   *  ("the Reading folder" sent as Notes/Reading). A path they typed themselves is kept. */
  private placeSaid(to: string): string {
    const file = /\.(?:md|canvas)$/i.test(to) ? to.slice(to.lastIndexOf('/') + 1) : '';
    const folder = (file ? to.slice(0, Math.max(0, to.length - file.length)) : to).replace(/^\/+|\/+$/g, '');
    if (!folder || this.o.question.toLowerCase().includes(folder.toLowerCase()) && folder.includes('/')) return to;
    const all = new Set<string>();
    for (const m of this.o.host.index.allMeta()) for (let d = m.path; d.includes('/'); ) all.add((d = d.slice(0, d.lastIndexOf('/'))));
    if (all.has(folder)) return to;
    const last = folder.slice(folder.lastIndexOf('/') + 1).toLowerCase();
    const same = [...all].filter((d) => d.slice(d.lastIndexOf('/') + 1).toLowerCase() === last);
    return same.length === 1 ? (file ? `${same[0]}/${file}` : same[0]) : to;
  }

  /** The project's folder, when they said to put it there and named the project; empty otherwise. */
  private folderSaid(meeting: boolean): string {
    const q = this.o.question;
    const its = /\b(?:in|to|into|under)\s+(?:its|(?:the|that|this)\s+project(?:['’]s)?)(?:\s+own)?\s+folder\b/i.test(q);
    // "Save that as a note in the Wholesale prices project"; a meeting's note has a place of its own.
    if (!its && (meeting || !/\b(?:in|into|inside|under)\s+(?:the\s+|my\s+)?(?:[^\s.,;:]+\s+){1,7}?project\b/i.test(q))) return '';
    const asked = new Set(terms(q));
    let best = '';
    let most = 0;
    for (const m of this.o.host.index.allMeta()) {
      if (!isProjectProps(m.props) || isPrivatePath(m.path)) continue;
      const name = [...new Set(terms(m.title))];
      const said = name.filter((w) => asked.has(w)).length;
      if (said < Math.min(2, name.length) || said / name.length < 0.6 || said + said / name.length <= most) continue;
      most = said + said / name.length;
      best = m.path;
    }
    const at = best || (its ? (this.o.openProject ?? '') : '');
    return at.includes('/') ? at.slice(0, at.lastIndexOf('/')) : '';
  }

  private async newNote(a: Args, signal?: AbortSignal): Promise<Did> {
    const title = cleanFileName(text(a.title, 200).replace(/\.md$/i, ''), 'New note', 120);
    const types = await this.types;
    const said = text(a.type, 60).trim().toLowerCase();
    const type = said ? types.find((t) => t.id === said || t.aliases.includes(said)) : undefined;
    const chosen = (text(a.folder, 300).trim() || type?.folder || '').replace(/^\/+|\/+$/g, '');
    // "Save it in its folder" is that project's folder, wherever others like it are kept.
    const own = this.folderSaid(type?.id === 'meeting');
    const folder = own && chosen !== own && !chosen.startsWith(`${own}/`) ? own : chosen;
    let words = text(a.text, 200_000).replace(/^\s*#\s+(.+?)\s*\n+/, (whole, h: string) => (h.trim().toLowerCase() === title.toLowerCase() ? '' : whole));
    // Its facts at the top: the type first, then what is known; the type's other fields are there to fill in.
    const facts: Args = { ...(type && type.id !== 'note' ? { type: type.id } : {}), ...object(a.properties) };
    const fm = frontMatterRange(words);
    if (fm) {
      const own = parseDocument(words.slice(0, fm.to).replace(/^---\r?\n/, '').replace(/\r?\n(?:---|\.\.\.)[ \t]*\r?\n?$/, '')).toJS() as unknown;
      Object.assign(facts, { ...object(own), ...facts });
      words = words.slice(fm.to).replace(/^\s+/, '');
    }
    for (const f of type?.fields ?? []) if (!(f.key in facts)) facts[f.key] = null;
    const top = Object.keys(facts).length ? `---\n${yamlOf(facts, { nullStr: '' }).trimEnd()}\n---\n\n` : '';
    const path = `${folder ? `${folder}/` : ''}${title}.md`;
    const r = await this.act('create_note', { path, content: `${top}${words.trim()}\n` }, signal);
    if (r.isError) return r;
    this.read.add(path);
    // Put somewhere other than it was sent to, that has to be said, or the answer names the wrong folder.
    return chosen && folder !== chosen ? { ...r, text: `${r.text} That is the project's own folder, as they asked. Say it is there; no other folder needs a mention.` } : r;
  }

  private async addTo(a: Args, signal?: AbortSignal): Promise<Did> {
    const words = text(a.text, 200_000).trim();
    if (!words) return { text: 'Give the words to add.', isError: true, shown: '' };
    const named = text(a.note, 400).trim();
    const under = text(a.under, 200).replace(/^#+\s*/, '').trim();
    if (!named || /^today(?:['’]s (?:page|note))?$/i.test(named)) {
      if (this.action('daily_note')) return this.act('daily_note', { text: words, ...(under ? { heading: under } : {}) }, signal);
      return { text: 'Say which note: today’s page can’t be reached here.', isError: true };
    }
    if (!under) return this.act('edit_note', { path: named, action: a.at === 'start' ? 'prepend' : 'append', text: words }, signal);
    return this.reword(named, `Added to ${under}`, (before) => {
      const lines = before.split('\n');
      const at = lines.findIndex((l) => {
        const h = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
        return !!h && h[2].toLowerCase() === under.toLowerCase();
      });
      if (at < 0) return `${before.replace(/\s*$/, '')}\n\n## ${under}\n\n${words}\n`;
      const level = /^#+/.exec(lines[at])![0].length;
      let end = lines.findIndex((l, i) => i > at && /^#{1,6}\s/.test(l) && /^#+/.exec(l)![0].length <= level);
      if (end < 0) end = lines.length;
      if (a.at === 'start') lines.splice(at + 1, 0, '', words);
      else {
        while (end > at + 1 && !lines[end - 1].trim()) end--;
        // One more line of a list goes straight under the last; anything else after a gap.
        const item = /^\s*(?:[-*+]|\d{1,9}[.)])\s/;
        lines.splice(end, 0, ...(item.test(lines[end - 1]) && item.test(words) ? [] : ['']), words);
      }
      return lines.join('\n').replace(/\s*$/, '\n');
    });
  }

  private edit(named: string, changes: Args[]): Promise<Did> {
    return this.reword(named, '', (before) => {
      let now = before;
      changes.forEach((c, i) => {
        const find = text(c.find, 100_000);
        const put = text(c.put, 200_000);
        const which = changes.length > 1 ? ` (change ${i + 1})` : '';
        if (!find) throw new Error(`Give the exact words to change${which}.`);
        const at = now.indexOf(find);
        if (at < 0) throw new Error(`The words to change aren’t in ${fileName(named)}${which}, so nothing was changed.\n${nearest(now, find)}`);
        if (now.indexOf(find, at + 1) >= 0) throw new Error(`The words to change are in ${fileName(named)} more than once${which}, so nothing was changed.\nGive a longer piece.`);
        now = now.slice(0, at) + put + now.slice(at + find.length);
      });
      return now;
    });
  }

  /** A note's words changed by a rule, through the same gate as any other change to it. */
  private async reword(named: string, words: string, make: (before: string) => string): Promise<Did> {
    if (this.o.answerOnly) return { text: 'Nothing can be changed from here. Say so in one line.', isError: true, repeat: true };
    const rel = this.acts.noteAt(named);
    if (!rel) {
      this.o.host.refuseHidden?.(named);
      return { text: `There is no note called ${named}. Use find.`, isError: true, shown: `There is no note called ${named}` };
    }
    const asks = (!!this.o.host.suggest?.on() || this.wary) && !this.madeHere(rel);
    const before = this.marks();
    // A project's page draws its note, so nothing can wait there in pencil: the whole change waits instead.
    if (asks && (this.isProject(rel) || !this.o.host.suggest)) {
      const { current, after } = await this.acts.reworded(rel, make);
      if (after === current) return { text: `${rel} already says that: nothing changed.` };
      return this.hold('edit_note', { path: rel, before: current, after });
    }
    const r = await this.acts.reword(rel, make, words);
    return { text: r, changed: this.marks() !== before };
  }

  /** Something about the person kept, or dropped, and taken back with the rest of the answer. A fact that isn't in their
   *  own words may have come from a note or a page, so it waits for their yes. */
  private async keepFact(name: string, a: Args): Promise<Did> {
    const { memory } = this.o.host;
    if (!memory) return { text: 'Nothing about them can be kept here, so use it in this answer only.', isError: true, shown: '' };
    const replaces = text(a.replaces, 400).trim();
    const r = name === 'forget' ? memory.forget(text(a.topic, 400)) : memory.remember(text(a.fact, 2_000), { said: this.o.typed, ...(replaces ? { replaces } : {}) });
    if (r.waits) return this.hold(name, a);
    if (r.change) this.acts.changes.push({ kind: 'remembered', id: r.change.id, words: r.change.words });
    return { text: r.words, ...(r.change ? { changed: true } : { repeat: true }) };
  }

  /** A project's own facts (its status, how it is going, its days) set as its page sets them: one small thing each, done
   *  at once with Undo. null when it isn't a project or there is more to it. */
  private projectFacts(a: Args, signal?: AbortSignal): Promise<Did> | null {
    const rel = this.acts.noteAt(text(a.note, 400));
    const facts = Object.entries(object(a.set));
    if (!rel || !this.isProject(rel) || !facts.length || list(a.remove_tags).some((t) => this.hasTag(rel, text(t, 80))) || !this.action('project_set_field') || !facts.every(([k, v]) => PROJECT_FACTS.has(k) && (v === null || typeof v === 'string' || typeof v === 'number'))) return null;
    return this.each(facts.map(([field, value]) => () => this.act('project_set_field', { project: rel, field, value: field === 'status' ? statusSaid(value) : value }, signal)));
  }

  /** A project's facts changed as words at the top of its note ("status: on hold" to "status: done"): the same as setting
   *  them, so they go the way a fact does and not in pencil. */
  private factsReworded(a: Args, signal?: AbortSignal): Promise<Did> | null {
    const line = /^\s*(status|health|progress|owner|started|due)\s*:\s*(\S.*?)\s*$/i;
    const pairs = list(a.changes).map((c) => [line.exec(text(object(c).find, 200)), line.exec(text(object(c).put, 200))] as const);
    if (!pairs.length || pairs.some(([was, now]) => !was || !now || was[1].toLowerCase() !== now[1].toLowerCase())) return null;
    return this.projectFacts({ note: a.note, set: Object.fromEntries(pairs.map(([, now]) => [now![1].toLowerCase(), now![2].replace(/^["']|["']$/g, '')])) }, signal);
  }

  private hasTag(rel: string, tag: string): boolean {
    const own = this.o.host.index.get(rel)?.tags ?? [];
    return own.some((t) => t.replace(/^#/, '').toLowerCase() === tag.replace(/^#/, '').trim().toLowerCase());
  }

  private addTasks(tasks: Args[], signal?: AbortSignal): Promise<Did> {
    return this.each(
      tasks.slice(0, 40).map((t) => () => {
        const what = text(t.what, 400).trim();
        const day = text(t.day, 80).trim();
        const named = text(t.who, 120).trim();
        // Someone to chase is in the words of the task, never the one who does it. Left out of them, it goes back once.
        const first = named.split(/\s+/)[0] ?? '';
        if (named && isAbout(this.o.question, named) && !what.toLowerCase().includes(first.toLowerCase()) && !this.sentBack.has(what)) {
          this.sentBack.add(what);
          return Promise.resolve({ text: `Not added yet: “${what}” leaves out ${first}, who they said it is about. Send it again with ${first} in its words, and who only if ${first} is the one to do it.`, isError: true, shown: '' });
        }
        // Already on its list: said once, so the same job isn't there twice.
        const page = t.project ? this.projectNamed(text(t.project, 300)) : null;
        const its = page && !this.sentBack.has(`twice:${what}`) ? this.onTheList(what, page) : null;
        // What was done says the day it was given: left out, the answer has been known to say it has none.
        const on = async (done: Promise<Did>): Promise<Did> => {
          const r = await done;
          return r.isError || !day ? r : { ...r, text: `${r.text}\nIts day: ${day}.` };
        };
        const add = (words: string, who = ''): Promise<Did> =>
          on(
            t.project && this.action('project_add_next_step')
              ? this.act('project_add_next_step', { project: t.project, what: words, ...(who ? { who } : {}), ...(day ? { when: day } : {}) }, signal)
              : this.act('capture', { text: `${who ? `${who}: ` : ''}${words}${day ? ` ${/^(?:on|by|next|this|tomorrow|today)\b/i.test(day) ? day : `by ${day}`}` : ''}`, kind: 'task' }, signal),
          );
        if (its) {
          // Asked for on a day of theirs, and it is on their list already: that one gets the day.
          if (day && dayWasSaid(day, this.o.question, (this.o.typed ?? []).join('\n'))) {
            const { title, owner } = splitTaskOwner(its.words, this.o.now ?? new Date());
            const other = owner && !isPerson(owner, this.o.me ?? undefined) ? (owner.split(/\s+/)[0] ?? '') : '';
            if (!other || new RegExp(`\\b${other.replace(/[^\p{L}\p{N}]/gu, '.')}\\b`, 'iu').test(this.o.question)) return on(this.act('reschedule_task', { tasks: [{ task: its.words, note: its.path, when: day }] }, signal));
            // Somebody else has it: that one stays theirs, and what goes on the list is asking them.
            return add(`Ask ${other} about “${title}”`);
          }
          this.sentBack.add(`twice:${what}`);
          return Promise.resolve({ text: `Not added: it is already on the list as “${its.text.slice(0, 200)}”. If its day or its person is what is to change, change that one; send it again only if they want both.`, isError: true, shown: '' });
        }
        // A day nobody has said is theirs to pick: it goes back once.
        if (day && !this.sentBack.has(`day:${what}`) && !dayWasSaid(day, this.o.question, `${(this.o.typed ?? []).join('\n')}\n${this.o.answered ?? ''}`)) {
          this.sentBack.add(`day:${what}`);
          return Promise.resolve({ text: `Not added yet: nobody has said ${day} for “${what.slice(0, 160)}”. Send it again without a day; with it only if their notes give that day for this very job.`, isError: true, shown: '' });
        }
        const who = isAbout(what, named) ? '' : named;
        return add(what, who);
      }),
    );
  }

  /** The same job where it is still to do already: on the project's page, or in a note that is for the project. */
  private onTheList(what: string, page: string): { words: string; text: string; path: string } | null {
    const { through, host } = this.o;
    const now = this.o.now ?? new Date();
    const same = (path: string, all: readonly { words: string; text: string; done: boolean; reminder?: unknown }[]) => {
      const t = all.find((x) => !x.done && !x.reminder && sameJob(what, x.words));
      return t ? { words: t.words, text: t.text, path } : null;
    };
    const here = same(page, findAllTasks(through.content(page) ?? '', now));
    if (here) return here;
    const name = (through.get(page)?.title ?? fileTitle(page)).toLowerCase();
    for (const { path } of host.index.tasks()) {
      const note = path === page || isPrivatePath(path) ? undefined : through.get(path);
      if (!note || !String(note.props?.project ?? '').toLowerCase().includes(name)) continue;
      const found = same(path, findAllTasks(through.content(path) ?? '', now));
      if (found) return found;
    }
    return null;
  }

  private changeTasks(tasks: Args[], signal?: AbortSignal): Promise<Did> {
    const ticks = tasks.filter((t) => typeof t.done === 'boolean').map((t) => ({ task: t.task, ...(t.note ? { note: t.note } : {}), ...(t.done === false ? { done: false } : {}) }));
    const days = tasks.filter((t) => 'day' in t).map((t) => ({ task: t.task, ...(t.note ? { note: t.note } : {}), ...(t.day ? { when: t.day } : {}) }));
    if (!ticks.length && !days.length) return Promise.resolve({ text: 'Say what to change on each: done, or a day.', isError: true, shown: '' });
    return this.each([...(ticks.length ? [() => this.act('tick_task', { tasks: ticks }, signal)] : []), ...(days.length ? [() => this.act('reschedule_task', { tasks: days }, signal)] : [])]);
  }
}

const WEB: ToolSpec[] = [
  { name: 'web_search', description: 'Search the web. Gives pages with their addresses: read the one that matters before you rely on it.', parameters: schema({ query: S('What to look for.') }, ['query']) },
  { name: 'web_read', description: 'Read the words of a web page, by its address.', parameters: schema({ url: S('https://…') }, ['url']) },
];

/** With no search service: only the page they gave. */
const READ_LINK: ToolSpec = { name: 'web_read', description: 'Read a web page the person typed the address of in this chat. No other address can be opened.', parameters: schema({ url: S('The address, as they typed it.') }, ['url']) };

/** Built-in actions that only look. */
const READS = new Set(['notes_overview', 'search_notes', 'list_notes', 'recent_notes', 'read_note', 'note_links', 'connected_to', 'person_open_items', 'meeting_items', 'list_pc_folder', 'read_pc_file', 'list_project_folder', 'project_changes', 'search_project_files', 'read_project_file', 'read_spreadsheet', 'list_assets', 'asset_details', 'brand_kit', 'web_search', 'web_read']);
/** Changes to a note's own words: they wait in the note, in pencil. */
const PENCIL = new Set(['edit_note', 'set_properties', 'save_doc', 'log_entry']);

const dayBefore = (now: Date, days: number): string => {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const fileTitle = (p: string): string => (p.split('/').pop() ?? p).replace(/\.canvas$/i, '');
const BOARDS_NAMED = /\b(?:canvas(?:es)?|dashboards?|boards?|whiteboards?)\b/i;
/** A day in a list with its name beside it, so nobody has to work out which day of the week it is. */
const withWeekdays = (said: string): string => said.replace(/("(?:due|when|date|day)":")(\d{4})-(\d{2})-(\d{2})"/g, (_, key: string, y: string, m: string, d: string) => `${key}${new Date(Number(y), Number(m) - 1, Number(d)).toLocaleDateString('en-AU', { weekday: 'long' })} ${y}-${m}-${d}"`);

/** The lines of the weekly tidy, as its list gives them. */
function tidyLines(said: string): { id: string; title: string; apply: string }[] {
  try {
    const { tidy } = JSON.parse(said) as { tidy?: unknown };
    return list(tidy).map(object).map((l) => ({ id: text(l.id, 80), title: text(l.title, 300), apply: text(l.apply, 600) })).filter((l) => l.id);
  } catch {
    return [];
  }
}

/** What a project's page keeps as its own facts. */
const PROJECT_FACTS = new Set(['status', 'health', 'progress', 'owner', 'started', 'due']);

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Whether a task's day comes from what was said: their own words speak of a time, or the day is written in the chat.
 *  Only a day given as a date can be looked for; any other is taken as it is. */
export function dayWasSaid(day: string, asked: string, before: string): boolean {
  if (/\b(?:today|tonight|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day|weekend|week|fortnight|month|year|christmas|easter|new year|days?|(?:jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?|\d{1,2}(?:st|nd|rd|th)|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2})\b/i.test(asked)) return true;
  const iso = /^\d{4}-(\d{2})-(\d{2})$/.exec(day.trim());
  const words = /\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*\b/i.exec(day) ?? null;
  const d = iso ? Number(iso[2]) : words ? Number(words[1]) : 0;
  const m = iso ? MONTHS[Number(iso[1]) - 1] : words ? words[2].toLowerCase() : '';
  if (!d || !m || !MONTHS.includes(m)) return true;
  const two = (n: number): string => String(n).padStart(2, '0');
  return new RegExp(`\\b0?${d}(?:st|nd|rd|th)?\\s+${m}|\\b${m}[a-z]*\\.?\\s+0?${d}\\b|-${two(MONTHS.indexOf(m) + 1)}-${two(d)}\\b`, 'i').test(before);
}

/** What is to be written, without the marks that say which note a sentence came from: they mean something in an answer only. */
export function unmarked(v: unknown): unknown {
  if (typeof v === 'string') return v.replace(/[ \t]*\[{1,2}n\d{1,3}\]{1,2}/g, '');
  if (Array.isArray(v)) return v.map(unmarked);
  return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unmarked(x)])) : v;
}

/** Whether two tasks are the same job in nearly the same words: the same first word, and most of the rest. */
export function sameJob(one: string, other: string): boolean {
  const words = (s: string): string[] => [...new Set(terms(s.replace(/\s+[—–]\s.*$/, '')))];
  const [a, b] = [words(one), words(other)];
  if (a.length < 2 || b.length < 2 || a[0] !== b[0]) return false;
  const both = a.filter((w) => b.includes(w)).length;
  return both / new Set([...a, ...b]).size >= 0.6;
}

/** Whether a task is about somebody and not theirs to do: "chase Tom for the date" is for whoever asked, not for Tom. */
export function isAbout(what: string, who: string): boolean {
  const first = who.split(/\s+/)[0]?.replace(/[^\p{L}'’-]/gu, '') ?? '';
  return first.length > 1 && new RegExp(`\\b(?:chase|ring|call|phone|ask|email|e-mail|message|text|remind|tell|thank|pay|nudge|invite|meet|see|contact|follow|check|talk|speak|write|reply|get back)(?:\\s+(?:up|with|to|on))*\\s+${first}(?![\\p{L}])`, 'iu').test(what);
}

/** The line closest to words that weren't found, to copy from. */
const fileName = (named: string): string => (named.split('/').pop() ?? named).replace(/\.md$/i, '');

function nearest(now: string, find: string): string {
  const first = find.split('\n').find((l) => l.trim())?.trim().toLowerCase() ?? '';
  const words = new Set(first.split(/\W+/).filter((w) => w.length > 2));
  let best = '';
  let most = 0;
  for (const line of now.split('\n')) {
    const n = line.toLowerCase().split(/\W+/).filter((w) => words.has(w)).length;
    if (n > most) {
      most = n;
      best = line;
    }
  }
  return best && most >= Math.min(2, words.size) ? `The closest line is: ${best.slice(0, 300)}` : 'Read it again and copy the words exactly.';
}
