// The app's side of its AI: the chat (src/main/ai/chat.ts does the work; here it is given the notes through the privacy
// gate, and what it did is kept so it can be undone), the actions waiting for a yes, and the one-shot jobs. Every model
// is asked through the model seam (src/main/models.ts).

import { randomUUID } from 'node:crypto';
import { moduleInfo } from '../shared/life-modules';
import { isPrivatePath } from '../shared/private';
import { parseProject, projectContext } from '../shared/project-file';
import { projectWhere } from '../shared/project-folder';
import type { Destination } from '../shared/sensitivity';
import type { Skill } from '../shared/skills';
import type { ChatOptions, ChatResult, ChatStep, ChatTurn, ChatWaiting } from '../shared/types';
import { AgentTools, forPerson, namedPaths, summarise, undoChanges, type AgentHost, type CatalogueCaller, type Change, type ModuleCaller, type Proposal } from './agent';
import { gateNotes, goesTo, type Gate } from './agent-gate';
import { answer } from './ai/chat';
import { changeWords } from '../shared/search-ask-87';
import { asksForFiles, tidyAnswer, withoutButtonTalk } from './ai/words';
import { journalStore, waitingStore, type Waiting } from './ai/keep';
import type { WaitingDraft } from './ai/waiting';
import type { VaultIndex } from './indexer';
import type { ModelsService } from './models';
import { recordingWrites } from './module-writes';
import { hereProject, projectPlace } from './project-places';
import type { ChatMessageIn, StreamResult } from './providers/types';
import type { SettingsStore } from './settings';

/** The first JSON object in a reply (models sometimes wrap it in a code fence or a sentence). */
function firstJsonObject(text: string): unknown {
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) {
      try {
        return JSON.parse(text.slice(start, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

const hasWords = (t: ChatTurn) => !!t.content.trim() || !!t.attachments?.length;
const CUT_OFF = 'The answer was cut off because it reached the length limit.';
const SWITCHED = 'The notes folder changed. Open the original folder to continue.';

export class AiService {
  constructor(
    private settings: SettingsStore,
    private index: VaultIndex,
    private providers: ModelsService,
  ) {}

  /** The chosen model's name, in words (set by the app). */
  modelName: (choice: ChatOptions['model']) => string | null = () => null;

  /** What the person is called in their own notes (set by the app); null: not known. */
  me: () => string | null = () => null;

  /** The notes as the assistant's tools reach them (set by the app once notes are open). */
  agentHost: AgentHost | null = null;

  /** What the chat may read (src/main/agent-gate.ts; Settings › Privacy and secrets), for words that go `to` there. */
  gate: ((to?: Destination) => Gate | null) | null = null;

  /** The packs' actions, through the gate: null while every pack is off. */
  modules: ((g: Gate | null) => ModuleCaller | null) | null = null;

  /** The shared catalogue's actions, through the gate. */
  catalogue: ((g: Gate | null) => CatalogueCaller) | null = null;

  /** The skills in use (src/main/skills.ts). */
  skills: (() => Skill[]) | null = null;

  vaultRoot?: () => string | undefined;
  private vaultGeneration = 0;

  // ── What is kept for the library that is open ────────────────────────────────────────────────────────────────

  /** Each answer's changes, to undo as one, and the actions waiting for a yes: in memory until the app says where. */
  private journals = journalStore('');
  private waits = waitingStore('');
  private busy = new Set<string>();
  /** Changes to projects waiting for the person, by id (when no change set holds them). */
  private proposals = new Map<string, Proposal>();
  /** Files the assistant made in projects' folders while Ironleaf is open: the only ones it changes in place. */
  private madeFiles = new Set<string>();
  /** One answer's proposals offered as one change set (set by the app; null: the chat keeps its own cards). */
  proposeSet: ((askWords: string, proposals: Proposal[]) => Promise<string | null>) | null = null;
  /** One set entry accepted by the proposal's id (set by the app; null: only the chat's own cards answer). */
  acceptSetEntry: ((entryId: string) => Promise<{ words: string; accepted: { path: string; name: string; before: string; after: string }[]; stale: string[] }>) | null = null;
  /** Something started or stopped waiting (set by the app, which tells the window). */
  waitingChanged: () => void = () => {};

  /** Where to keep them on this computer. */
  keepIn(dataDir: string): void {
    this.journals = journalStore(dataDir);
    this.waits = waitingStore(dataDir);
  }

  /** The library that is open now: its journals and waiting actions are read back. */
  async openedVault(root: string): Promise<void> {
    await Promise.all([this.journals.use(root), this.waits.use(root)]);
    this.waitingChanged();
  }

  /** What each answer changed and what waits for a yes are on the disk: the app may close. */
  async saved(): Promise<void> {
    await Promise.all([this.journals.settled(), this.waits.settled()]);
  }

  leavingVault(root: string): void {
    if (this.busy.has(root)) throw new Error('Wait for the assistant action to finish before switching notes folders.');
    this.vaultGeneration++;
    this.proposals.clear();
    this.madeFiles.clear();
    void this.journals.use(null);
    void this.waits.use(null);
  }

  // ── The notes, as the assistant may have them ────────────────────────────────────────────────────────────────

  private hostFor(g: Gate | null): AgentHost | null {
    if (!this.agentHost) return null;
    const host = g ? gateNotes(this.agentHost, g) : this.agentHost;
    // The packs' actions reach the chat only through its gate, and only while a pack is on.
    const modules = this.modules?.(g) ?? null;
    return { ...host, ...(modules ? { modules } : {}), ...(this.catalogue ? { catalogue: this.catalogue(g) } : {}) };
  }

  /** The open note, when the chat isn't allowed its level: left out, and the model told why in a line. */
  private withheld(options: ChatOptions, g: Gate | null): { options: ChatOptions; words: string } {
    if (options.note && isPrivatePath(options.note)) return { options: { ...options, scope: 'all', note: undefined, noteText: undefined }, words: 'The note they have open is locked, so you can\'t read it. If they ask about it, say so in one line.' };
    if (!g || !options.note || g.sees(options.note)) return { options, words: '' };
    const why = g.whyNot?.(g.level(options.note)) ?? 'The folder it is in is only for a model on the person’s own computer (Settings › Privacy and secrets), and this one runs somewhere else. If they ask about it, say so in one line: choosing a model that runs on this computer (Settings › AI) lets you read it.';
    return { options: { ...options, scope: 'all', note: undefined, noteText: undefined }, words: `They have a note open that you can't read. ${why}` };
  }

  // ── The chat ─────────────────────────────────────────────────────────────────────────────────────────────────

  async chat(history: ChatTurn[], onText: (delta: string) => void, signal: AbortSignal, options: ChatOptions = {}, onStep: (step: ChatStep, clearText: boolean) => void = () => {}): Promise<ChatResult> {
    const turns = history.filter(hasWords);
    const question = turns.at(-1);
    if (!question || question.role !== 'user') return { text: '', sources: [], error: 'Ask a question first.' };
    const model = options.model === undefined ? this.settings.raw.model : options.model;
    const g = this.gate?.(goesTo(this.providers, model)) ?? null;
    const held = this.withheld(options, g);
    options = held.options;
    const host = this.hostFor(g);
    if (!host) return { text: '', sources: [], error: 'Open your notes first.' };
    const generation = this.vaultGeneration;
    const waiting: Waiting[] = [];
    const done = await answer({
      turns,
      options,
      model: model ?? null,
      modelName: this.modelName(model),
      models: this.providers,
      index: this.index,
      gate: g,
      host,
      skills: (this.skills?.() ?? []).filter((s) => s.source !== 'built-in' && (!g || (!!s.path && g.sees(s.path)))).map((s) => ({ name: s.name, about: s.description })),
      folders: [...new Set([...namedPaths(turns.filter((t) => t.role === 'user').map((t) => t.content)), ...(options.folders ?? [])])],
      madeFiles: this.madeFiles,
      held: held.words,
      me: this.me(),
      projectWords: (rel) => this.projectWords(rel, (p) => !g || g.sees(p)),
      hold: (draft) => {
        if (generation === this.vaultGeneration) waiting.push(this.holdFor(draft));
      },
      signal,
      onText,
      onStep,
    });
    if (generation !== this.vaultGeneration) return { text: SWITCHED, sources: [] };

    const { ran, hands, steps } = done;
    const acts = hands.acts;
    const turnId = randomUUID();
    if (acts.changes.length) await this.journals.put({ id: turnId, at: Date.now(), changes: acts.changes });
    const changes = summarise(turnId, acts.changes);
    // One answer's changes to projects wait as one set, looked through together, even after a restart. When none can be
    // kept, the chat's own cards answer.
    for (const p of acts.proposals) this.proposals.set(p.id, p);
    let changeSetId: string | undefined;
    if (acts.proposals.length && this.proposeSet) {
      changeSetId = (await this.proposeSet(question.content, acts.proposals).catch(() => null)) ?? undefined;
      if (changeSetId) for (const p of acts.proposals) this.proposals.delete(p.id);
    }
    const proposals = acts.proposals.map((p) => ({ id: p.id, path: p.path, name: p.name, changes: p.changes }));
    // A folder it only looked through on its way to something else isn't part of the answer.
    const folders = acts.cards().filter((c) => c.kind === 'made' || asksForFiles(turns.filter((t) => t.role === 'user').slice(-2).map((t) => t.content).join('\n')));
    const suggested = [...acts.suggested].map(([path, count]) => ({ path, count }));
    return {
      text: tidyAnswer(waiting.length ? withoutButtonTalk(ran.text) : ran.text, (name) => !!this.index?.resolve(name)),
      sources: done.sources,
      steps,
      did: done.did,
      ...(changes ? { changes } : {}),
      ...(proposals.length ? { proposals } : {}),
      ...(changeSetId ? { changeSetId } : {}),
      ...(folders.length ? { folders } : {}),
      ...(acts.jobs.length ? { jobs: acts.jobs } : {}),
      ...(suggested.length ? { suggested } : {}),
      ...(waiting.length ? { waiting: waiting.map((w) => this.waitingView(w)) } : {}),
      ...(done.left ? { left: done.left } : {}),
      ...(done.none ? { none: done.none } : {}),
      ...(ran.usage ? { used: ran.usage } : {}),
      ...(ran.end === 'stopped' ? { error: 'Stopped.' } : ran.end === 'cut' ? { error: CUT_OFF } : ran.failure ? { error: ran.failure.words, ...(ran.failure.link ? { mend: ran.failure.link } : {}) } : {}),
    };
  }

  // ── Actions waiting for a yes ────────────────────────────────────────────────────────────────────────────────

  private holdFor(draft: WaitingDraft): Waiting {
    const entry: Waiting = { ...draft, id: randomUUID(), at: Date.now(), state: 'waiting' };
    void this.waits.put(entry).then(() => this.waitingChanged());
    return entry;
  }

  private waitingView(w: Waiting): ChatWaiting {
    const changes = w.turnId ? summarise(w.turnId, this.journals.get(w.turnId)?.changes ?? []) : null;
    return { id: w.id, words: w.words, facts: w.facts, paths: w.paths, state: w.state, ...(w.result ? { result: w.result } : {}), ...(changes ? { changes } : {}) };
  }

  /** What waits, newest first; with ids, those ones as they stand now. */
  waiting(ids?: string[]): ChatWaiting[] {
    return this.waits.all().filter((w) => (ids ? ids.includes(w.id) : w.state === 'waiting')).map((w) => this.waitingView(w));
  }

  /** The person said yes: it is done now, exactly as it was offered, and can be undone like any other change. */
  async doWaiting(id: string): Promise<ChatWaiting | null> {
    const entry = this.waits.get(id);
    if (!entry) return null;
    if (entry.state !== 'waiting' || this.busy.has(id)) return this.waitingView(entry);
    // No model is asked: it is done here, and what came of it is said to the person.
    const g = this.gate?.('here') ?? null;
    const host = this.hostFor(g);
    if (!host) throw new Error('Open your notes first.');
    const generation = this.vaultGeneration;
    this.busy.add(id);
    try {
      const settled = await this.carryOut(entry, host);
      if (generation !== this.vaultGeneration) throw new Error(SWITCHED);
      const turnId = randomUUID();
      if (settled.changes.length) await this.journals.put({ id: turnId, at: Date.now(), changes: settled.changes });
      const did = settled.ok && settled.words === 'Done.' ? summarise(turnId, settled.changes) : null;
      const next: Waiting = { ...entry, state: settled.ok ? 'done' : 'waiting', result: did ? `${changeWords(did)}.` : settled.words, ...(settled.changes.length ? { turnId } : {}) };
      await this.waits.put(next);
      this.waitingChanged();
      return this.waitingView(next);
    } finally {
      this.busy.delete(id);
    }
  }

  private async carryOut(entry: Waiting, host: AgentHost): Promise<{ ok: boolean; words: string; changes: Change[] }> {
    const { path, before, after } = entry.args;
    if (entry.action === 'edit_note' && typeof path === 'string' && typeof before === 'string' && typeof after === 'string') {
      // New words for a note, made against the words it had: written only if it still has them.
      if ((await host.read(path).catch(() => null)) !== before) return { ok: false, words: 'The note has changed since this was offered, so it was left as it is. Ask again and it will be worked out from what is there now.', changes: [] };
      await host.write(path, after);
      return { ok: true, words: 'Done.', changes: [{ kind: 'edited', path, before, after }] };
    }
    if (entry.action === 'remember' && host.memory) {
      const replaces = typeof entry.args.replaces === 'string' ? entry.args.replaces.trim() : '';
      const r = host.memory.remember(String(entry.args.fact ?? ''), { agreed: true, ...(replaces ? { replaces } : {}) });
      return { ok: r.kept, words: r.kept ? 'Done.' : forPerson(r.words) || 'That couldn’t be kept.', changes: r.change ? [{ kind: 'remembered', id: r.change.id, words: r.change.words }] : [] };
    }
    const acts = new AgentTools({ ...host, suggest: undefined }, [], () => {}, null, this.madeFiles);
    const r = await acts.run({ id: entry.action, name: entry.action, arguments: JSON.stringify(entry.args) });
    return { ok: !r.isError, words: r.isError ? r.shown || forPerson(r.text) || 'That couldn’t be done.' : 'Done.', changes: acts.changes };
  }

  async leaveWaiting(id: string): Promise<ChatWaiting | null> {
    const entry = this.waits.get(id);
    if (!entry) return null;
    if (entry.state !== 'waiting' || this.busy.has(id)) return this.waitingView(entry);
    const next: Waiting = { ...entry, state: 'left' };
    await this.waits.put(next);
    this.waitingChanged();
    return this.waitingView(next);
  }

  // ── Undo ─────────────────────────────────────────────────────────────────────────────────────────────────────

  /** Undoes one answer's changes (newest first); a note changed again since is left. Not ok when nothing is held for
   *  it any more: the words say so. */
  async undo(turnId: string): Promise<{ ok: boolean; words: string }> {
    if (!this.agentHost) return { ok: false, words: 'Open your notes first.' };
    const entry = await this.journals.take(turnId);
    if (!entry) return { ok: false, words: 'Those changes can’t be undone any more: they were put back already, or they are more than a month old.' };
    const words = await undoChanges(this.agentHost, entry.changes);
    const waited = this.waits.all().find((w) => w.turnId === turnId);
    if (waited) {
      await this.waits.put({ ...waited, state: 'left', result: words, turnId: undefined });
      this.waitingChanged();
    }
    return { ok: true, words };
  }

  /** Of these answers, the ones whose changes are still held to undo. */
  undoable(turnIds: string[]): string[] {
    return turnIds.filter((id) => this.journals.has(id));
  }

  /** A proposed change to a project, accepted: written if the project hasn't changed since (else said). */
  async applyProposal(id: string): Promise<{ ok: boolean; words: string; turnId?: string }> {
    const p = this.proposals.get(id);
    const keep = async (changes: Change[]) => {
      const turnId = randomUUID();
      await this.journals.put({ id: turnId, at: Date.now(), changes });
      return turnId;
    };
    // An answer's proposals wait as one set: accepted through the store, so the review panel agrees.
    if (!p && this.acceptSetEntry) {
      const r = await this.acceptSetEntry(id);
      if (!r.accepted.length) return { ok: false, words: r.words };
      return { ok: true, words: r.words, turnId: await keep(r.accepted.map((a): Change => ({ kind: 'edited', path: a.path, before: a.before, after: a.after }))) };
    }
    const host = this.agentHost;
    if (!p || !host) return { ok: false, words: 'That proposal isn’t here any more.' };
    this.proposals.delete(id);
    const now = await host.read(p.path).catch(() => null);
    if (now !== p.before) return { ok: false, words: `${p.name} changed since this was proposed, so it was left as it is. Ask again to catch it up.` };
    await host.write(p.path, p.after);
    return { ok: true, words: `Updated ${p.name}.`, turnId: await keep([{ kind: 'edited', path: p.path, before: p.before, after: p.after }]) };
  }

  // ── A pack's action the person runs themselves (a dashboard's button) ────────────────────────────────────────

  /** No model and no outside agent uses this door. */
  async runPackAction(root: string, currentRoot: () => string | undefined, name: string, args: Record<string, unknown>): Promise<ChatResult> {
    const gate = this.gate?.('here');
    const modules = gate && this.modules?.(gate);
    const def = modules?.specs().find((t) => t.name === name);
    if (!gate || !this.agentHost || !modules || !def) throw new Error('Enable the pack and its action in Settings › Packs, then try again.');
    const pack = moduleInfo(def.module);
    if (pack && !gate.allowsLevel(pack.level)) throw new Error('Review access for the side chat in Settings › Privacy and secrets.');
    if (currentRoot() !== root) throw new Error('Open the original notes folder to continue.');
    if (this.busy.has(root)) throw new Error('Wait for the current pack action to finish.');
    const missing = def.required?.find((k) => args[k] === undefined || args[k] === '');
    if (missing) throw new Error(`Fill in ${missing.replace(/_/g, ' ')}.`);
    if (Object.keys(args).some((k) => !Object.hasOwn(def.input, k))) throw new Error('Review the fields for this action.');
    const host = gateNotes(this.agentHost, gate);
    const sources: ChatResult['sources'] = [];
    this.busy.add(root);
    try {
      const { out, changed } = await recordingWrites(() => modules.call(name, args, (source) => sources.push(source)));
      if (currentRoot() !== root) throw new Error('Return to the original notes folder to review the result.');
      const changes: Change[] = [];
      for (const item of changed) {
        if (!gate.sees(item.path)) continue;
        const after = await host.read(item.path);
        if (item.before === null) changes.push({ kind: 'made', path: item.path, text: after });
        else if (item.before !== after) changes.push({ kind: 'edited', path: item.path, before: item.before, after });
      }
      const id = randomUUID();
      if (changes.length) await this.journals.put({ id, at: Date.now(), changes });
      const summary = summarise(id, changes);
      return { text: out.text, ...(out.isError ? { error: out.text } : {}), sources: sources.filter((s) => gate.sees(s.path)), ...(summary ? { changes: summary } : {}) };
    } finally {
      this.busy.delete(root);
    }
  }

  /** The open project for the assistant: where its folder is and how to read it, when it was updated, and what it says
   *  (seams O5: its summary, next steps, risks and pages, as the former host app's context has them). */
  private projectWords(rel: string, sees: (path: string) => boolean): { place: string; says: string } {
    const written = parseProject(this.index.content(rel) ?? '', rel);
    const p = hereProject(written);
    const where = projectWhere(p);
    const updated = p.updated ? ` It was last updated ${p.updated}.` : '';
    const pcPlace = projectPlace(written);
    // Its folder is on another PC (the vault syncs between the person's PCs): said so, never "no folder".
    const head = !where && pcPlace?.state === 'elsewhere'
      ? `The open note is the project file of “${p.name}”. Its folder, ${pcPlace.recorded}, is on another of the person’s PCs, not this one: its page has Choose its folder on this PC, Find it, Use a new folder here and Work without a folder.${updated}`
      : !where
        ? `The open note is the project file of “${p.name}”, which has no folder yet.${updated}`
        : (() => {
          const name = where.kind === 'remote' ? (this.agentHost?.folders?.access.remote.nameOf(where) ?? where.computerName) : '';
          const place = where.kind === 'local' ? `its folder on this PC, ${where.folder}` : `its folder ${where.path} on ${name}, a remote computer (read only)`;
          return `The open note is the project file of “${p.name}”: its files are in ${place}. Read them with list_project_folder, project_changes and read_project_file (project “${p.name}”): no adding or authorising is needed, so never ask the person for its path.${updated}`;
        })();
    // Its pages: the pinned Documents, then the notes joined to it (never the name of one that is closed to the assistant).
    const docs = written.documents.map((d) => (d.what ? `${d.what} (${d.path})` : d.path));
    const linked = [...new Set(this.index.backlinks(rel).map((b) => b.source))].filter((s) => s !== rel && sees(s)).map((s) => this.index.get(s)?.title ?? s);
    const context = projectContext(p, [...docs, ...linked]);
    return { place: head, says: context };
  }

  /**
   * One question with an answer in a shape, for the jobs (src/main/ai/jobs.ts): read as JSON, else said in words. What
   * comes back is checked there before it is used. It is asked to think quickly: filling in a shape needs no more.
   */
  async askJson(system: string, user: string, timeoutMs = 120_000, maxTokens = 4000, opts: { signal?: AbortSignal } = {}): Promise<{ reply: unknown; error?: string; failure?: StreamResult['failure'] }> {
    const signal = opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs);
    const result = await this.providers.stream(this.settings.raw.model, system, [{ role: 'user', text: user }], { signal, maxTokens, think: 'quick' });
    if (result.error) return { reply: null, error: result.error, ...(result.failure ? { failure: result.failure } : {}) };
    if (result.stopReason === 'length') return { reply: null, error: 'The answer was cut off. Try again.' };
    const parsed = firstJsonObject(result.text);
    return parsed ? { reply: parsed } : { reply: null, error: 'The model’s answer couldn’t be read. Try again.' };
  }

  /** One turn of a job that writes (src/main/ai/jobs.ts): the conversation so far, pictures included, with no tools. */
  async askTurns(system: string, messages: ChatMessageIn[], o: { signal: AbortSignal; maxTokens: number }): Promise<StreamResult> {
    return this.providers.stream(this.settings.raw.model, system, messages, { signal: o.signal, maxTokens: o.maxTokens });
  }

  /** Whether the chat's model sees pictures, for the Design studio's look at its printed pages: only when its
   *  connection lists the model and doesn't say it can't (a design turn sent pictures it can't take would fail). */
  designSeesPictures(): boolean {
    const picked = this.providers.effectiveChoice(this.settings.raw.model);
    const entry = picked ? this.providers.view().connections.find((c) => c.id === picked.provider)?.models.find((m) => m.id === picked.model) : undefined;
    return entry ? entry.images !== false : false;
  }

  /** The chat's model in words (for a system prompt that names it), or null. */
  currentModelName(): string | null {
    return this.modelName(this.settings.raw.model);
  }
}
