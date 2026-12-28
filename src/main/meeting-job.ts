// The job a meeting leaves behind, from its written notes to one Keep: the assistant is asked what the meeting changed
// (src/shared/meeting-job.ts holds the rules and checks every word of the answer), what it found waits in pencil through
// a restart, and Keep makes all of it at once: the project's own edits as one step in its history, tasks that live in
// other notes, and the meeting joined to its project. Undo takes all of that back. No Electron here, so tests drive it.

import { allLeft, type LeftOut } from '../shared/ai-jobs';
import { datesToAsk, givenAgain, guessProject, jobEdits, jobWords, keepWords, MEETING_JOB_SYSTEM, mergeJobReplies, projectForJob, readJobReply, tasksToAsk, updateFrom, type HeardLine, type JobChange, type MeetingJob } from '../shared/meeting-job';
import { readTranscript } from '../shared/meeting-notes';
import { MEETING_OPENING_SYSTEM, openingFacts, readOpening } from '../shared/meeting-opening';
import { readSpeakerNames, shownLines, speakerPartKey } from '../shared/meeting-speakers';
import { withoutTranscript } from '../shared/meeting-words';
import { sameWhat } from '../shared/meetings';
import { splitLineIdentity } from '../shared/one-task';
import { isPrivatePath } from '../shared/private';
import { parseProject, type ProjectEdit } from '../shared/project-file';
import { plainText } from '../shared/plain-text';
import { stamp, transcriptText } from '../shared/recorder';
import type { VaultTask } from '../shared/tasks';
import { setNoteProp } from '../shared/views';
import { readMeeting, type MeetingRec } from '../shared/work-meetings';
import type { Jobs } from './ai/jobs';
import type { VaultIndex } from './indexer';
import { transcriptAskTimeoutMs, transcriptParts } from './meeting-notes-job';
import type { MeetingContext } from './reviews';

export interface MeetingJobsDeps {
  index: Pick<VaultIndex, 'content' | 'get' | 'resolve'>;
  context(rel: string): MeetingContext | null;
  tasks(): readonly VaultTask[];
  jobs: Pick<Jobs, 'job' | 'room'>;
  /** Changes to a project as one step in its history. */
  edit(project: string, edits: ProjectEdit[], words: string): Promise<unknown>;
  /** The project's last step, to know whether it is still ours to take back. */
  step(project: string): { after: string } | undefined;
  undoProject(project: string): Promise<unknown>;
  tick(path: string, line: number, text: string): Promise<unknown>;
  setDue(path: string, line: number, text: string, iso: string): Promise<unknown>;
  write(rel: string, text: string): Promise<void>;
  /** What Ironleaf remembers for this folder of notes. */
  load(): Promise<unknown>;
  save(value: unknown): Promise<void>;
  now?(): Date;
}

/** What a person may change in it before keeping it. */
export interface JobPatch {
  id?: string;
  on?: boolean;
  to?: string;
  what?: string;
  letter?: { subject: string; text: string } | null;
  /** How the email opens, with something in it put right. */
  opening?: string;
}

interface Kept {
  files: { path: string; before: string; after: string }[];
  project?: { path: string; before: string; after: string };
}

/** Kept ones are remembered this long, for their email; the ones still waiting are never dropped. */
const KEPT_DAYS = 90;
const MOST = 300;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const nameOf = (rel: string) => rel.split('/').pop()!.replace(/\.md$/i, '');
const linkTo = (rel: string) => `[[${nameOf(rel)}]]`;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Notes typed at a meeting, a number at the start of each line where a recording has its time: the assistant finds a
 *  line by it the same way, and with nothing there it leaves the quote out as well. */
const typedAsSaid = (notes: string): string => {
  let n = 0;
  return notes.split(/\r?\n/).map((l) => (l.trim() && !/^#/.test(l) ? `[${stamp(++n)}] ${l.replace(/^\s*[-*+]\s+(?:\[.\]\s+)?/, '')}` : l)).join('\n');
};

export class MeetingJobs {
  private asking = new Map<string, AbortController>();
  /** Where a note went while its meeting was being worked out. */
  private went = new Map<string, string>();
  /** Rubbed out, to put back while Ironleaf is open. */
  private rubbed = new Map<string, MeetingJob>();
  /** What each Keep wrote, to take back while Ironleaf is open. */
  private done = new Map<string, Kept>();
  private writing: Promise<unknown> = Promise.resolve();

  constructor(private d: MeetingJobsDeps) {}

  private now(): Date {
    return this.d.now?.() ?? new Date();
  }

  // ── Remembering ────────────────────────────────────────────────────────────────────────────────────────────────

  private async all(): Promise<Record<string, MeetingJob>> {
    const v = await this.d.load();
    return v && typeof v === 'object' && !Array.isArray(v) ? { ...(v as Record<string, MeetingJob>) } : {};
  }
  /** One change to what is remembered at a time: two at once would each write over the other's. */
  private change<T>(to: (all: Record<string, MeetingJob>) => T): Promise<T> {
    const next = this.writing.then(async () => {
      const all = await this.all();
      const got = to(all);
      const old = this.now().getTime() - KEPT_DAYS * 86_400_000;
      const entries = Object.entries(all).filter(([, j]) => !j.kept || j.kept.at > old);
      await this.d.save(Object.fromEntries(entries.length > MOST ? entries.sort((a, b) => Number(!!a[1].kept) - Number(!!b[1].kept) || b[1].at - a[1].at).slice(0, MOST) : entries));
      return got;
    });
    this.writing = next.catch(() => undefined);
    return next;
  }

  async get(rel: string): Promise<MeetingJob | null> {
    await this.writing;
    const job = (await this.all())[rel];
    return job && this.d.index.content(rel) !== undefined ? job : null;
  }
  /** The meetings with something waiting to be kept, the newest first. */
  async waiting(): Promise<{ path: string; at: number; changes: number; project: string }[]> {
    await this.writing;
    return Object.entries(await this.all())
      .filter(([rel, j]) => !j.kept && this.d.index.content(rel) !== undefined)
      .sort((a, b) => b[1].at - a[1].at)
      .map(([path, j]) => ({ path, at: j.at, changes: j.changes.filter((c) => c.on).length, project: j.project?.name ?? '' }));
  }
  async moved(from: string, to: string): Promise<void> {
    for (const [was, now] of this.went) if (now === from) this.went.set(was, to);
    if (this.asking.has(from) && ![...this.went.values()].includes(to)) this.went.set(from, to);
    for (const kept of [this.done, this.rubbed] as Map<string, unknown>[]) if (kept.has(from)) (kept.set(to, kept.get(from)), kept.delete(from));
    const all = await this.all();
    if (!Object.entries(all).some(([rel, j]) => rel === from || j.project?.path === from || j.changes.some((c) => c.task?.path === from))) return;
    await this.change((now) => {
      for (const [rel, j] of Object.entries(now)) {
        if (j.project?.path === from) j.project = { ...j.project, path: to, name: j.project.name === nameOf(from) ? nameOf(to) : j.project.name };
        for (const c of j.changes) if (c.task?.path === from) c.task = { ...c.task, path: to };
        if (rel === from) (delete now[rel], (now[to] = j));
      }
    });
  }
  drop(rel: string): Promise<void> {
    this.stop(rel);
    return this.change((all) => {
      if (all[rel]) this.rubbed.set(rel, all[rel]);
      delete all[rel];
    });
  }
  /** Something about it changed by the person: a line left out, its words, the email. */
  async set(rel: string, patch: JobPatch): Promise<MeetingJob | null> {
    return this.change((all) => {
      const job = all[rel];
      if (!job || job.kept) return job ?? null;
      const c = patch.id ? job.changes.find((x) => x.id === patch.id) : undefined;
      if (c) {
        if (typeof patch.on === 'boolean') c.on = patch.on;
        if (typeof patch.to === 'string' && patch.to.trim()) c.to = patch.to.replace(/\s+/g, ' ').trim().slice(0, 600);
        if (typeof patch.what === 'string' && patch.what.trim() && c.kind === 'risk') c.what = patch.what.replace(/\s+/g, ' ').trim().slice(0, 400);
      }
      if (typeof patch.opening === 'string') job.opening = str(patch.opening, 4000);
      if (patch.letter === null) delete job.letter;
      else if (patch.letter) job.letter = { subject: str(patch.letter.subject, 200), text: str(patch.letter.text, 60_000) };
      return job;
    });
  }

  // ── Working it out ─────────────────────────────────────────────────────────────────────────────────────────────

  private meeting(rel: string, people: string[] = []): { text: string; rec: MeetingRec } {
    const text = this.d.index.content(rel);
    if (text === undefined) throw new Error('That meeting isn’t there any more.');
    const meta = this.d.index.get(rel);
    return { text, rec: readMeeting({ path: rel, title: meta?.title ?? nameOf(rel), props: meta?.props ?? {}, content: text, ...(meta ? { mtime: meta.mtime } : {}) }, people) };
  }

  stop(rel: string): void {
    this.asking.get(rel)?.abort();
    this.asking.delete(rel);
  }

  /** What the meeting changed, asked for and put in pencil. `project`: which one it is for, when the person says
   *  (null: none). With no answer from the assistant, what the notes themselves say still stands. */
  async make(rel: string, o: { project?: string | null; me?: string } = {}): Promise<MeetingJob> {
    if (isPrivatePath(rel)) throw new Error('Private notes aren’t sent to the AI.');
    const ctx = this.d.context(rel);
    const { text, rec } = this.meeting(rel, ctx?.people);
    this.stop(rel);
    const mine = new AbortController();
    this.asking.set(rel, mine);
    try {
      const parts = readTranscript(text);
      const heard = parts.map((p, i) => shownLines(p.lines, readSpeakerNames(text, speakerPartKey(i, p.heading)), o.me));
      const notes = withoutTranscript(text).replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, '').trim();
      // Notes somebody typed have no recording behind them: their own lines are what was said.
      const typed = !heard.some((l) => l.length);
      // With what was said to read, the notes' own retelling of it (topic by topic) is left out: a quote taken from
      // there is in nobody's words.
      const given = typed ? typedAsSaid(notes) : notes.replace(/(?:^|\n)## (?:Discussion|Key figures)[ \t]*\n[\s\S]*?(?=\n## |$)/g, '').trim();
      const lines: HeardLine[] = typed ? notes.split(/\r?\n/).filter((l) => l.trim() && !/^#/.test(l)).map((l) => ({ text: plainText(l.replace(/^\s*[-*+]\s+(\[.\]\s+)?/, '')), at: null, part: 0 })) : heard.flatMap((ls, part) => ls.map((l) => ({ text: l.text, at: l.at, part })));

      const all = ctx?.all ?? [];
      const sure = ctx?.projects.find((p) => p.why !== 'link') ?? null;
      const guess = o.project === undefined && !sure ? (ctx?.projects[0] ?? guessProject(rec.title, `${notes}\n${lines.map((l) => l.text).join('\n')}`, all)) : null;
      const at = o.project === null ? null : o.project ? (all.find((p) => p.path === o.project) ?? null) : (sure ?? guess);
      const file = at ? this.d.index.content(at.path) : undefined;
      const p = at && file !== undefined ? parseProject(file, at.path) : null;
      const now = this.now();
      const tasks = p ? tasksToAsk(this.d.tasks(), at!.path, rel, now) : [];
      const dates = p ? datesToAsk(p, iso(now)) : [];

      let left: LeftOut | undefined;
      let error: string | undefined;
      const replies: { changes: JobChange[] }[] = [];
      // Typed notes go once, as the notes; a recording goes with them, in parts that fit.
      const chunks = typed ? [''] : await transcriptParts(this.d.jobs.room, 'meeting-job', heard.map((ls, i) => `${heard.length > 1 ? `— Part ${i + 1} —\n` : ''}${transcriptText(ls)}`).join('\n\n'), MEETING_JOB_SYSTEM + given);
      for (const [n, words] of chunks.entries()) {
        let shown = '';
        const r = await this.d.jobs.job({
          kind: 'meeting-job',
          sources: [
            { path: rel, title: typed ? 'What was said' : 'The meeting’s notes', words: given, needed: true },
            ...(words ? [{ path: rel, title: chunks.length > 1 ? `What was said, part ${n + 1} of ${chunks.length}` : 'What was said', words, needed: true }] : []),
            ...(p ? [{ path: at!.path, title: 'The project', words: (may: (path: string) => boolean) => (shown = projectForJob(p, tasks, dates, may)) }] : []),
          ],
          system: MEETING_JOB_SYSTEM,
          user: (g) => `Meeting: ${g.name(rec.title)}\nDate: ${rec.date}\n${rec.people.length ? `People there: ${rec.people.slice(0, 40).map((x) => g.name(x)).join(', ')}\n` : ''}${o.me ? `The person keeping these notes is ${g.name(o.me)}.\n` : ''}${typed ? 'There was no recording: what was said is as somebody typed it, each line numbered in place of its time.\n' : ''}${p ? '' : 'The meeting is for no project.\n'}\n${g.all}`,
          shape: (reply) => readJobReply(reply, { date: rec.date, lines, tasks, dates, project: p, given: rec.actions, shown: `${rec.date}\n${notes}\n${words}\n${shown}` }),
          timeoutMs: transcriptAskTimeoutMs(words),
          maxTokens: 4500,
          signal: mine.signal,
        });
        if (mine.signal.aborted) throw new Error('Stopped.');
        left = allLeft(left, r.left);
        if (r.reply) replies.push(r.reply);
        else error ??= r.error;
      }
      const { changes } = mergeJobReplies(replies, (had) => (p ? givenAgain(rec.actions, tasks, had, rec.date) : []));
      // Settled first, then the email is opened from that alone. With no answer it opens in the app's own words.
      const facts = openingFacts({ rec, changes, project: at && p ? { name: at.name } : null, me: o.me ?? null, today: iso(now) });
      const opened = error
        ? null
        : await this.d.jobs.job({
            kind: 'meeting-job',
            sources: [{ path: rel, title: 'What came of the meeting', words: (may: (path: string) => boolean) => (!at || may(at.path) ? facts.words : openingFacts({ rec, changes: [], me: o.me ?? null, today: iso(now) }).words), needed: true }],
            system: MEETING_OPENING_SYSTEM,
            user: 'Write the first lines of the email.',
            shape: (reply) => ({ words: readOpening(reply, facts) }),
            timeoutMs: 60_000,
            maxTokens: 600,
            signal: mine.signal,
          });
      if (mine.signal.aborted) throw new Error('Stopped.');
      const opening = opened?.reply?.words ?? '';
      const update = updateFrom(rec.summary);
      if (p && update && !changes.some((c) => c.kind === 'update')) changes.push({ id: `c${changes.length + 1}`, kind: 'update', on: true, what: '', to: update });
      const job: MeetingJob = {
        at: now.getTime(),
        project: at && p ? { path: at.path, name: at.name, ...(guess ? { guessed: true as const } : {}) } : null,
        changes,
        opening,
        emails: this.emails(rel, rec.people),
        ...(error ? { error } : {}),
        ...(left ? { left: left.words } : {}),
      };
      // The note may have been given its name meanwhile.
      const path = this.went.get(rel) ?? rel;
      const had = await this.change((every) => {
        // The email the person already wrote is theirs, whatever is worked out again.
        const letter = every[path]?.kept ? undefined : every[path]?.letter;
        return (every[path] = { ...job, ...(letter ? { letter } : {}) });
      });
      this.done.delete(path);
      return had;
    } finally {
      if (this.asking.get(rel) === mine) (this.asking.delete(rel), this.went.delete(rel));
    }
  }

  private emails(rel: string, people: readonly string[]): Record<string, string> {
    return Object.fromEntries(
      people.flatMap((name) => {
        const at = this.d.index.resolve(name, rel);
        const v = at && !isPrivatePath(at) ? this.d.index.get(at)?.props?.email : undefined;
        const email = String((Array.isArray(v) ? v[0] : v) ?? '').trim();
        return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) ? [[name, email]] : [];
      }),
    );
  }

  // ── Keeping it ─────────────────────────────────────────────────────────────────────────────────────────────────

  /** All of it at once. If any of it can't be written, none of it is. */
  async keep(rel: string, letter: { subject: string; text: string }): Promise<{ words: string; job: MeetingJob }> {
    const job = await this.get(rel);
    if (!job || job.kept) throw new Error('There’s nothing waiting to be kept for that meeting.');
    const { rec } = this.meeting(rel);
    const project = job.project && this.d.index.content(job.project.path) !== undefined ? job.project : null;
    const on = project ? job.changes.filter((c) => c.on) : [];
    const before = new Map<string, string>();
    const hold = (path: string) => {
      const was = this.d.index.content(path);
      if (was !== undefined && !before.has(path)) before.set(path, was);
    };
    hold(rel);
    if (project) hold(project.path);
    let gone: JobChange[] = [];
    const putBack = async () => {
      for (const [path, was] of before) if (this.d.index.content(path) !== was) await this.d.write(path, was);
    };
    try {
      if (project) {
        // The meeting joins the project first, so its tasks and decisions show there.
        const linked = this.d.context(rel)?.projects.some((p) => p.path === project.path && p.why === 'property');
        if (!linked) await this.d.write(rel, setNoteProp(before.get(rel)!, 'project', linkTo(project.path)));
        const asked = jobEdits(on, parseProject(before.get(project.path)!, project.path), { path: project.path, from: linkTo(rel), date: rec.date, now: this.now() });
        gone = [...asked.gone];
        for (const c of asked.elsewhere) {
          const want = sameWhat(c.what);
          const t = this.d.tasks().find((x) => x.path === c.task!.path && !x.done && sameWhat(plainText(splitLineIdentity(x.words, this.now()).title)) === want);
          if (!t) {
            gone.push(c);
            continue;
          }
          for (const path of [t.path, ...(t.sources ?? []).map((s) => s.path)]) hold(path);
          if (c.kind === 'done') await this.d.tick(t.path, t.line, t.text);
          else await this.d.setDue(t.path, t.line, t.text, c.to);
        }
        // Read again: a tick elsewhere may have ticked its twin on the project's page.
        const { edits } = jobEdits(on, parseProject(this.d.index.content(project.path)!, project.path), { path: project.path, from: linkTo(rel), date: rec.date, now: this.now() });
        if (edits.length) await this.d.edit(project.path, edits, jobWords(rec.title, on.filter((c) => !gone.includes(c))));
      }
    } catch (err) {
      await putBack().catch(() => undefined);
      throw err;
    }
    const files = [...before].filter(([path]) => path !== project?.path).flatMap(([path, was]) => {
      const after = this.d.index.content(path);
      return after !== undefined && after !== was ? [{ path, before: was, after }] : [];
    });
    const after = project ? this.d.index.content(project.path) : undefined;
    this.done.set(rel, { files, ...(project && after !== undefined && after !== before.get(project.path) ? { project: { path: project.path, before: before.get(project.path)!, after } } : {}) });
    const made = on.length - gone.length;
    const said = keepWords({ tasks: rec.actions.length, decisions: rec.decisions.length, changes: made, project: project?.name, typed: !readTranscript(this.d.index.content(rel) ?? '').length });
    const words = `Kept ${said}.${gone.length ? ` ${gone.length === 1 ? 'One change was' : `${gone.length} changes were`} left out: what ${gone.length === 1 ? 'it was' : 'they were'} about isn’t there any more.` : ''}`;
    const kept = await this.change((all) => {
      all[rel] = { ...(all[rel] ?? job), kept: { at: this.now().getTime(), words, letter: { subject: str(letter.subject, 200), text: str(letter.text, 60_000) } } };
      return all[rel];
    });
    return { words, job: kept };
  }

  /** Whether the last Keep can still be taken back. */
  canUndo(rel: string): boolean {
    return this.done.has(rel);
  }

  /** A Keep taken back: everything it wrote that nobody has changed since. */
  async undo(rel: string): Promise<{ words: string; job: MeetingJob | null }> {
    const did = this.done.get(rel);
    const rubbed = did ? undefined : this.rubbed.get(rel);
    if (rubbed) {
      this.rubbed.delete(rel);
      return { words: 'Undone.', job: await this.change((all) => (all[rel] ??= rubbed)) };
    }
    if (!did) return { words: 'There’s nothing to undo for that now.', job: await this.get(rel) };
    this.done.delete(rel);
    let changed = 0;
    if (did.project) {
      const { path, before, after } = did.project;
      if (this.d.index.content(path) !== after) changed++;
      else if (this.d.step(path)?.after === after) {
        await this.d.undoProject(path);
        if (this.d.index.content(path) !== before) await this.d.write(path, before);
      } else await this.d.write(path, before);
    }
    for (const f of did.files) {
      if (this.d.index.content(f.path) === f.after) await this.d.write(f.path, f.before);
      else if (this.d.index.content(f.path) !== f.before) changed++;
    }
    const job = await this.change((all) => {
      if (all[rel]) delete all[rel].kept;
      return all[rel] ?? null;
    });
    return { words: changed ? `Undone, except ${changed === 1 ? 'one page' : `${changed} pages`} changed since, left as ${changed === 1 ? 'it is' : 'they are'}.` : 'Undone. It is all in pencil again.', job };
  }
}
