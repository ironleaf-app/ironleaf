// The assistant's tools. A handful of plain ones, the same for every question and all the way through an answer, each
// carried out by the action that already knows how (src/main/agent.ts, the shared catalogue, the packs). Rarer actions
// are reached through two of them: how_to, which says how a job is done and what it uses, and do, which runs one.
//
// Everything passes through one place, `act`. It knows what kind of thing each action is (kinds.ts), so what may be done
// at once, what waits for the person and what is refused is decided there and nowhere else.

import { stringify as yamlOf, parseDocument } from 'yaml';
import { frontMatterRange } from '../../shared/frontmatter';
import { moduleInfo } from '../../shared/life-modules';
import { cleanFileName } from '../../shared/paths';
import { isPrivatePath } from '../../shared/private';
import { isProjectProps } from '../../shared/project-file';
import type { ChatStep } from '../../shared/types';
import { AgentTools, catalogueSpec, moduleSpec, TOOLS, webToolsOffered, type AgentHost, type ToolAnswer } from '../agent';
import { checkArguments } from '../providers/tool-args';
import type { ToolCall, ToolSpec } from '../providers/types';
import type { Seen } from './cite';
import type { Fenced } from './fence';
import { findPassages, type Findable, type Passage } from './find';
import { guideNamed, GUIDES } from './guides';
import { kindOf, mustWait, type Kind } from './kinds';
import { waitingWords, type WaitingDraft } from './waiting';
import { actionLine } from './shape';

type Args = Record<string, unknown>;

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
  /** What the person typed in this chat, a message each: a fact in their own words is remembered without asking. */
  typed?: readonly string[];
  /** Puts words from the notes, a file or the web in the block that says so, on their way to this model. */
  fence(words: string, o: Pick<Fenced, 'from' | 'kind' | 'id'>): string;
  previous?: string;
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
  description: 'Make a new note. Look for it first: if there is one on the subject, add to that. Give a type for a person, a meeting, a resource or an idea, and it goes in the right folder with the right properties. Link other notes as [[Title]].',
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
const SET_PROPERTIES: ToolSpec = {
  name: 'set_properties',
  description: "Set the facts at the top of a note. Those you don't give stay as they are; null takes one away. Tags you give are added to the note's own.",
  parameters: schema({ note: S("The note's title or path."), set: { type: 'object' }, remove_tags: { type: 'array', items: { type: 'string' } } }, ['note']),
};
const ADD_TASK: ToolSpec = {
  name: 'add_task',
  description: 'Add things to do. Each goes to its project when it has one, otherwise where they keep new tasks.',
  parameters: schema({ tasks: { type: 'array', minItems: 1, items: schema({ what: S('Short, starting with a verb.'), day: S('As they said it: "Friday", "10 Jan". Leave out when they gave none.'), project: S('Its project, by name.'), who: S("Who does it, when it isn't them.") }, ['what']) } }, ['tasks']),
};
const REMIND: ToolSpec = {
  name: 'remind',
  description: 'Set a reminder that goes off at a moment. If a close one is already set, you are told: ask them whether to replace it or keep both, then call this again with replace.',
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
  private readonly types: Promise<readonly { id: string; folder: string; aliases: string[]; fields: { key: string }[] }[]>;

  constructor(private readonly o: HandsOptions) {
    const { host } = o;
    // Changes to a note's words wait in pencil in the note itself: always when they want to be asked, and in any answer
    // that has read words from outside.
    const suggest = host.suggest;
    const wired: AgentHost = suggest ? { ...host, suggest: { ...suggest, on: () => suggest.on() || this.wary } } : host;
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
    const all = [FIND, READ, LOOK, WHATS_ON, ABOUT, howTo, NEW_NOTE, ADD_TO, EDIT_NOTE, SET_PROPERTIES, ADD_TASK, REMIND, CHANGE_TASK, MOVE, BIN, DO, ...(host.memory ? [REMEMBER, FORGET] : []), ...web];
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
    if (kind !== 'reads' && this.o.answerOnly) return { text: 'Nothing can be changed from here: this is a look at the notes only. Say so in one line, and that they can ask in the chat.', isError: true, repeat: true };
    const { host } = this.o;
    // The note it is about, and what makes the same action a smaller or a bigger thing.
    const rel = this.acts.noteAt(text(args.path ?? args.from ?? args.note, 400));
    if (name === 'save_project' && !this.projectNamed(text(args.name, 200))) kind = 'adds';
    if (name === 'save_doc' && !this.acts.docNamed(text(args.name, 200))) kind = 'adds';
    if (this.madeHere(rel)) kind = kind === 'changes' ? 'marks' : kind;
    const asks = !!host.suggest?.on();
    if (mustWait(kind, asks, this.wary)) {
      // The words of a note wait in the note, in pencil; a project's changes wait as a list to look through.
      const pencil = !!host.suggest && PENCIL.has(name) && !this.isProject(rel);
      if (name === 'save_project') args = { ...args, mode: 'propose' };
      else if (name === 'reorganise_project') args = { ...args, mode: 'propose' };
      else if (!pencil) return this.hold(name, args);
    }
    const before = this.marks();
    const answer = await this.acts.run({ id: name, name, arguments: JSON.stringify(args) }, signal);
    return { ...answer, changed: this.marks() !== before };
  }

  private marks(): string {
    const a = this.acts;
    return `${a.changes.length}/${[...a.suggested.values()].reduce((n, x) => n + x, 0)}/${a.proposals.length}/${a.jobs.length}/${this.held.length}`;
  }

  /** Kept for the person's yes. Nothing is done now, and the model is told so in as many words. */
  private hold(name: string, args: Args): ToolAnswer & { changed?: boolean } {
    const found = this.action(name);
    const draft = waitingWords({ name, title: found?.title ?? '', args, asked: this.o.question, index: this.o.host.index, noteAt: (p) => this.acts.noteAt(p) });
    const same = this.held.find((h) => h.action === name && JSON.stringify(h.args) === JSON.stringify(args));
    if (same) return { text: `That is already waiting for the person's yes: “${same.words}”.`, repeat: true };
    if (this.wary && !this.o.host.suggest?.on() && kindOf(name, args) !== 'sends') draft.facts.push({ label: 'Why you’re asked', value: 'This answer read words from outside your notes' });
    this.held.push(draft);
    this.o.hold?.(draft);
    return { text: `Not done yet: “${draft.words}” is waiting for the person's yes, under your answer. Say it is ready for them, never that it is done.`, changed: true };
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
        return this.edit(text(a.note, 400), list(a.changes).map(object));
      case 'set_properties':
        return this.act('set_properties', { path: a.note, properties: object(a.set), ...(a.remove_tags ? { remove_tags: a.remove_tags } : {}) }, signal);
      case 'add_task':
        return this.addTasks(list(a.tasks).map(object), signal);
      case 'remind':
        return this.act('set_reminder', a, signal);
      case 'change_task':
        return this.changeTasks(list(a.tasks).map(object), signal);
      case 'move':
        return this.act('move_note', { from: a.from, to: a.to }, signal);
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
    if (found.passages.length) parts.push(this.show(found.passages));
    // The words read in pictures and scans, and in the documents in projects' folders.
    const pictures = place?.within ? [] : (host.pictureWords?.search(words, 4) ?? []);
    if (pictures.length) parts.push(this.o.fence(pictures.map((p) => `${p.path}${p.page ? ` (page ${p.page})` : ''}\n${p.lines.slice(0, 3).map((l) => `  ${l.slice(0, 200)}`).join('\n')}`).join('\n'), { from: 'pictures and scans', kind: 'file' }));
    const pf = host.projectFiles;
    if (pf?.status().on && (!place?.within || place.project)) {
      const files = await this.acts.run({ id: 'files', name: 'search_project_files', arguments: JSON.stringify({ query: words, limit: 5, ...(place?.project ? { project: place.project } : {}) }) });
      if (!files.isError && /\n {2}link: /.test(files.text)) parts.push(`Files in projects’ folders:\n${this.o.fence(files.text.slice(0, 4_000), { from: 'project files', kind: 'file' })}`);
    }
    if (!parts.length || (!found.passages.length && !pictures.length && parts.length < 2)) return { text: `${parts.join('\n')}${parts.length ? '\n' : ''}Nothing matches “${words}”. Try other words for it, fewer words, or look in the folder it would be in.` };
    if (found.thin) parts.push('None of this matches closely. Try other words before you say it isn’t there.');
    return { text: parts.join('\n\n') };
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
    const tasks = (when: string, limit = 40) => this.act('tasks_list', { when, status: a.done ? 'done' : 'open', limit, ...project, ...(a.words ? { text: a.words } : {}) }, signal);
    const together = async (runs: [string, Promise<ToolAnswer>][]): Promise<Did> => {
      const got = await Promise.all(runs.map(async ([name, run]) => [name, await run] as const));
      // An invitation is someone else's words.
      if (got.some(([name, r]) => name === 'Calendar' && !r.isError && /\d{1,2}[:.]\d{2}/.test(r.text))) this.wary = true;
      const good = got.filter(([, r]) => !r.isError);
      if (!good.length) return got[0]?.[1] ?? { text: 'What is on can’t be read here.', isError: true };
      return { text: this.o.fence(good.map(([name, r]) => `${name}:\n${r.text}`).join('\n\n'), { from: 'their day', kind: 'calendar' }) };
    };
    const show = a.show ?? (a.words || a.when || a.done ? 'tasks' : 'today');
    if (show === 'tasks') return has('tasks_list') ? together([['Tasks', tasks(text(a.when) || 'any')]]) : { text: 'Tasks can’t be listed here.', isError: true };
    if (show === 'dates') return together([['Dates', this.act('timeline_get', { ...project, ...(a.days ? { days_ahead: a.days } : {}) }, signal)]]);
    if (show === 'meetings') return together([['Meetings', this.act('meetings_list', { ...(a.days ? { days: a.days } : {}) }, signal)]]);
    return together([
      ...(has('calendar_get') ? [['Calendar', this.act('calendar_get', {}, signal)] as [string, Promise<ToolAnswer>]] : []),
      ...(has('today_get') ? [['Projects and meetings', this.act('today_get', {}, signal)] as [string, Promise<ToolAnswer>]] : []),
      ...(has('tasks_list') ? [['Overdue tasks', tasks('overdue', 20)] as [string, Promise<ToolAnswer>], ['Tasks for today', tasks('today', 30)] as [string, Promise<ToolAnswer>]] : []),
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
    const found = this.action(name);
    if (!found) {
      const spec = this.specsNow.find((t) => t.name === name);
      return { text: spec ? `${name} is a tool of its own: call it directly.` : `There is no action called ${name}. how_to shows the actions for each job.`, isError: true, shown: '', repeat: true };
    }
    const checked = checkArguments(found.spec, JSON.stringify(args));
    if ('problem' in checked) return { text: `${checked.problem}\nIts fields: ${actionLine(found.spec, 0)}`, isError: true, shown: '' };
    const r = await this.act(name, checked.args, signal);
    if (/^(?:read_|list_|search_|project_changes|files_find)/.test(name)) return this.outside(r, text(args.path ?? args.query ?? args.project, 200) || name);
    return r;
  }

  // ── Writing ──────────────────────────────────────────────────────────────────────────────────────────────────

  private async newNote(a: Args, signal?: AbortSignal): Promise<Did> {
    const title = cleanFileName(text(a.title, 200).replace(/\.md$/i, ''), 'New note', 120);
    const types = await this.types;
    const said = text(a.type, 60).trim().toLowerCase();
    const type = said ? types.find((t) => t.id === said || t.aliases.includes(said)) : undefined;
    const folder = (text(a.folder, 300).trim() || type?.folder || '').replace(/^\/+|\/+$/g, '');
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
    if (!r.isError) this.read.add(path);
    return r;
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

  private addTasks(tasks: Args[], signal?: AbortSignal): Promise<Did> {
    return this.each(
      tasks.slice(0, 40).map((t) => () => {
        const what = text(t.what, 400).trim();
        const day = text(t.day, 80).trim();
        const who = text(t.who, 120).trim();
        if (t.project && this.action('project_add_next_step')) return this.act('project_add_next_step', { project: t.project, what, ...(who ? { who } : {}), ...(day ? { when: day } : {}) }, signal);
        return this.act('capture', { text: `${who ? `${who}: ` : ''}${what}${day ? ` ${/^(?:on|by|next|this|tomorrow|today)\b/i.test(day) ? day : `by ${day}`}` : ''}`, kind: 'task' }, signal);
      }),
    );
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
