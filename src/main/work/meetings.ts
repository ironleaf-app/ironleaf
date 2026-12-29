import { meetingTaskLine } from '../../shared/tasks';
// Meetings on the main side (Wave 6 part b; src/shared/work-meetings.ts). Meetings are the vault's own Meeting notes and
// series are notes of their own type, all read from the index; every change is one change of its note (a tick, a line
// added to a section, a property). A meeting in a project has its actions as that project's tasks from the moment
// they are written (t238: no filing, no copies — moving the meeting moves its open tasks with it); ticking one ticks
// the one thing everywhere through the cascade (src/main/one-task.ts). A transcript pasted or chosen from a file is
// read into the recorder's transcript lines and written up by the same assistant notes the meeting recorder makes. The
// prep pack comes from the connected vault (src/shared/records.ts): what is open with each person coming.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { clockWords } from '../../shared/clock';
import { isIsoDay } from '../../shared/hub';
import { meetingDelivery } from './meeting-follow-up';
import { projectsFor, sameJob, sameWhat } from '../../shared/meetings';
import { anyTaskText } from '../../shared/tasks';
import { inFolder } from '../../shared/paths';
import { cascadeForLine } from '../one-task';
import type { LeftOut } from '../../shared/ai-jobs';
import { applyMeetingNotes, notesWords, readTranscript, type MeetingNotes } from '../../shared/meeting-notes';
import { lengthWords, transcriptText } from '../../shared/recorder';
import { isMeetingNote } from '../../shared/meetings';
import { parseProject } from '../../shared/project-file';
import { personOpenItems, projectNeeds } from '../../shared/records';
import { setNoteProp } from '../../shared/views';
import { ACTIONS_HEADING, addToSection, closedPrepWords, splitTranscript, AGENDA_HEADING, DECISIONS_HEADING, QUESTIONS_HEADING, findMeeting, followUpDraft, isoOf, lineInAgenda, linkName, meetingDay, meetingProjectLink, meetingsModel, meetingWords, newMeetingText, prepPaths, prepProjectFirst, prepSheetWords, prepWords, readMeeting, readTranscriptText, setTick, splitPrep, transcriptSeconds, type MeetingInput, type MeetingRec, type PrepItem, type PrepPack, type StoppedAt } from '../../shared/work-meetings';
import { answerQuestionLine, questionDecisionLine, questionLine, questionTaskLine, splitQuestionTails } from '../../shared/questions';
import { questionPeople } from '../../shared/task-links';
import { itself, lastOfRun, notReached, whereItStopped } from '../../shared/meets/stopped';
import { withSectionText } from '../../shared/goals';
import { ownerCompatible } from '../../shared/today-count';
import { SERIES_CADENCES, WEEKDAYS } from '../../shared/work-modules';
import { docxText } from '../doc-text';
import type { VaultIndex } from '../indexer';
import { askMeetingNotes } from '../meeting-notes-job';
import type { ToolCtx, WorkModules, WorkNotice, WorkPart } from '../work-modules';
import { devSwitch } from '../dev-switch';

const S = (v: unknown, max = 400) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const MAX_TRANSCRIPT = 4 * 1024 * 1024;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Mon 26 Oct" (the year added when it isn't this one). */
const dayShort = (iso: string, today: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${iso.slice(0, 4) !== today.slice(0, 4) ? ` ${iso.slice(0, 4)}` : ''}`;
};

export function makeMeetings(w: WorkModules): WorkPart {
  const deliver = meetingDelivery(w);
  const isMeeting = (p: string, props: Record<string, unknown>) => isMeetingNote(p, props) && String(props.type ?? '').toLowerCase() !== 'meeting-series' && !/^(project|review|template|weekly-update)$/i.test(String(props.type ?? ''));

  /** The people the vault keeps notes on (People notes' titles); for a model, those whose note it may be told of. */
  function people(index: VaultIndex = w.d.index, may: (path: string) => boolean = () => true): string[] {
    const out = new Set<string>();
    for (const m of index.allMeta()) {
      const type = String(m.props?.type ?? '').toLowerCase();
      if ((type === 'person' || (!type && /(^|\/)People\//.test(m.path))) && may(m.path)) out.add(m.title);
    }
    return [...out].sort((a, b) => a.localeCompare(b));
  }

  /** Each project's next steps by its name (and its file's name), lowercased. Steps keep their owners: joins
   *  below never cross people (t179). */
  function projectSteps(index: VaultIndex = w.d.index) {
    const steps = new Map<string, { what: string; who?: string; done: boolean }[]>();
    const projects: { path: string; name: string }[] = [];
    for (const c of w.d.projects()) {
      const text = index.content(c.path);
      if (text === undefined) continue;
      projects.push(c);
      const list = parseProject(text, c.path).next.map((n) => ({ what: n.what, ...(n.who ? { who: n.who } : {}), done: n.done }));
      steps.set(c.path, list);
    }
    return { steps, projects };
  }

  async function read(index: VaultIndex = w.d.index) {
    // A meeting template is not a meeting (3.1, 9 Dec 2026: "90 Templates/Notes/Meeting notes" sat in Upcoming as
    // today's "{{project}}" meeting): any folder named Templates, numbered or not, and any note still holding
    // its template's blanks in its title stay out.
    const notes = (await w.notesOf(index, ['meeting', 'meeting-series'], isMeeting)).filter((n) => !/(^|\/)(\d+\s+)?templates\//i.test(n.path) && !/\{\{[^}]*\}\}/.test(n.title));
    const { steps, projects } = projectSteps(index);
    const model = meetingsModel(notes, w.today(), { known: people(index) });
    const propsByPath = new Map(notes.map((note) => [note.path, note.props]));
    function withProjectPath<T extends { path: string; project: string }>(meeting: T): T & { projectPath?: string } {
      const props = propsByPath.get(meeting.path);
      const found = projectsFor({ path: meeting.path, props }, projects, (target) => index.resolve(target, meeting.path))
        .find((choice) => choice.why === 'property' || !meeting.project);
      return found ? { ...meeting, project: found.name, projectPath: found.path } : meeting;
    }
    const meetings = model.meetings.map(withProjectPath);
    const byPath = new Map(meetings.map((meeting) => [meeting.path, meeting]));
    const series = model.series.map(withProjectPath);
    return { notes, model: { ...model, meetings, series, upcoming: model.upcoming.map((meeting) => byPath.get(meeting.path)!), recent: model.recent.map((meeting) => byPath.get(meeting.path)!) }, steps, projects };
  }

  /** The window's model: every meeting (each action knowing whether it is in its project and done there), the series,
   *  the people and projects to choose from. */
  async function model() {
    const { model: m, steps } = await read();
    const linked = w.d.index.allMeta().map((meta) => ({ path: meta.path, title: meta.title }));
    const meetings = m.meetings.map((x) => ({
      ...x,
      actions: x.actions.map((a) => withProject(x, a, steps)),
      questions: x.questions.map((q) => {
        const people = questionPeople(q, linked);
        return { ...q, ...(people.askedBy ? { askedByPath: people.askedBy } : {}), ...(people.owner ? { ownerPath: people.owner } : {}) };
      }),
    }));
    // The model's own order (soonest first for upcoming, newest first for recent): the view's list keeps it, so
    // "Next:" is the next meeting, not the last one (30 Oct 2026, seen in the real app).
    const byPath = new Map(meetings.map((x) => [x.path, x]));
    const inOrder = (list: readonly { path: string }[]) => list.map((u) => byPath.get(u.path)).filter((x): x is (typeof meetings)[number] => !!x);
    return { ...m, meetings, upcoming: inOrder(m.upcoming), recent: inOrder(m.recent), people: people(), projects: w.d.projects(), folder: await w.moduleFolder('meetings'), seriesFolder: await w.folderOf('meeting-series'), prepOn: w.part('meetings', 'prep'), seriesOn: w.part('meetings', 'series') };
  }
  const withProject = (m: MeetingRec, a: MeetingRec['actions'][number], steps: ReturnType<typeof projectSteps>['steps']) => {
    const path = a.filedTo ? w.d.index.resolve(a.filedTo, m.path) ?? m.projectPath : m.projectPath;
    const list = path ? steps.get(path) ?? [] : [];
    const there = list.find((s) => sameWhat(s.what) === sameWhat(a.what) && ownerCompatible(s.who, a.who));
    // In its project from the moment it is written (t238: the meeting is in the project, so its tasks are too);
    // projectDone still reads a legacy copy ticked there.
    return { ...a, inProject: !!(a.filedTo ?? m.project) || !!there, projectDone: !!there?.done };
  };

  function meetingAt(rel: string): MeetingRec {
    const meta = w.d.index.get(rel);
    return readMeeting({ path: rel, title: meta?.title ?? rel.split('/').pop()!.replace(/\.md$/i, ''), props: meta?.props ?? {}, content: w.noteText(rel), mtime: meta?.mtime }, people());
  }

  // ── Making and changing ──────────────────────────────────────────────────────────────────────────────────────────

  async function addMeeting(input: MeetingInput): Promise<string> {
    // No switch here (Polish round 3, ITEMS 1): a meeting is the vault's own note and the nav's Meetings page
    // adds one for everyone; the module's switch is kept at the window's way in for its extras (work-modules.ts).
    const title = S(input?.title, 120);
    if (!title) throw new Error('A meeting needs a name.');
    const given = S(input.date, 60);
    const date = !given ? w.todayIso() : meetingDay(given, w.today());
    if (!date) throw new Error('Give the day as YYYY-MM-DD, or in words like Friday.');
    // The file's own name is known before the text is written (6 Nov 2026, a second same-day meeting's " 2"
    // belongs to the file only): `title:` keeps what the person typed whenever the file is not it.
    const folder = await w.moduleFolder('meetings');
    const rel = await w.freeNote(folder, `${date} ${title}`);
    const text = newMeetingText({ title, date, fileBase: rel.split('/').pop()!.replace(/\.md$/i, ''), time: S(input.time, 20), where: S(input.where, 120), attendees: (input.attendees ?? []).map((x) => S(x, 80)).filter(Boolean).slice(0, 40), project: S(input.project, 400), series: S(input.series, 200), agenda: (input.agenda ?? []).map((x) => S(x, 400)).filter(Boolean).slice(0, 40), carried: (input.carried ?? []).map((x) => S(x, 400)).filter(Boolean).slice(0, 40) });
    await w.d.requireCreate();
    await w.d.writeNote(rel, text);
    return rel;
  }

  async function addSeries(input: { name: string; cadence?: string; day?: string; time?: string; attendees?: string[]; project?: string; where?: string; standing?: string[] }): Promise<string> {
    w.need('meetings');
    const name = S(input?.name, 120);
    if (!name) throw new Error('A series needs a name.');
    const { model: have } = await read();
    if (have.series.some((x) => x.name.toLowerCase() === name.toLowerCase())) throw new Error(`There is already a series called ${name}.`);
    const cadence = SERIES_CADENCES.find((c) => c.toLowerCase() === S(input.cadence, 20).toLowerCase()) ?? 'Weekly';
    const day = WEEKDAYS.find((d) => d.toLowerCase().startsWith(S(input.day, 12).toLowerCase().slice(0, 3)) && S(input.day, 12).length >= 3) ?? '';
    const people = (input.attendees ?? []).map((x) => S(x, 80)).filter(Boolean);
    const standing = (input.standing ?? []).map((x) => S(x, 300)).filter(Boolean);
    const q = (s: string) => (/^[\w .-]+$/.test(s) && !/^\d/.test(s) ? s : JSON.stringify(s));
    const project = S(input.project, 400);
    const front = ['type: meeting-series', `cadence: ${cadence}`, ...(day ? [`day: ${day}`] : []), ...(S(input.time, 20) ? [`time: ${q(S(input.time, 20))}`] : []), ...(people.length ? ['attendees:', ...people.map((p) => `  - "[[${linkName(p)}]]"`)] : []), ...(project ? [`project: ${q(meetingProjectLink(project))}`] : []), ...(S(input.where, 120) ? [`where: ${q(S(input.where, 120))}`] : [])];
    return w.newNote(await w.folderOf('meeting-series'), name, `---\n${front.join('\n')}\n---\n## Purpose\n\n\n## Standing agenda\n\n${standing.length ? standing.map((s) => `- ${s}`).join('\n') : '- '}\n\n## Notes\n\n`);
  }

  /** The next meeting of a series: on its next day, with its people, project and time, its standing agenda, and what
   *  the last one left open (its open actions to follow up, its items not reached). */
  async function nextInSeries(seriesRel: string): Promise<string> {
    const { model: m } = await read();
    const s = m.series.find((x) => x.path === seriesRel);
    if (!s) throw new Error('That series isn’t there any more.');
    const date = s.next ?? w.todayIso();
    const there = m.meetings.find((x) => x.series.toLowerCase() === s.name.toLowerCase() && x.date === date);
    if (there) return there.path;
    const last = m.meetings.filter((x) => x.series.toLowerCase() === s.name.toLowerCase() && x.date < date).sort((a, b) => b.date.localeCompare(a.date))[0];
    const carried = last ? [...last.actions.filter((a) => !a.done).map((a) => `Follow up: ${a.what}${a.who ? ` — ${a.who}` : ''}`), ...last.agenda.filter((a) => !a.done && !s.standing.some((x) => sameWhat(x) === sameWhat(a.text))).map((a) => `Carried over: ${a.text}`)] : [];
    return addMeeting({ title: s.name, date, time: s.time, where: s.where, attendees: s.attendees, project: s.projectPath ?? s.project, series: s.name, agenda: s.standing, carried });
  }

  /** A series made from a meeting (its people, project, time and place), the meeting (and others of the same name) in it. */
  async function makeSeries(rel: string, input: { name?: string; cadence?: string; day?: string; alsoSame?: boolean }): Promise<string> {
    const m = meetingAt(rel);
    const stem = m.title.replace(/^\d{4}-\d{2}-\d{2}\s*/, '').trim() || m.title;
    const name = S(input?.name, 120) || stem;
    const weekday = new Date(`${m.date}T12:00:00`).getDay();
    const meta = w.d.index.get(rel);
    const project = projectsFor({ path: rel, props: meta?.props }, w.d.projects(), (target) => w.d.index.resolve(target, rel))[0];
    const seriesRel = await addSeries({ name, cadence: input?.cadence || 'Weekly', day: input?.day || WEEKDAYS[(weekday + 6) % 7], time: m.time, attendees: m.people, project: project?.path ?? m.project, where: m.where });
    const seriesName = seriesRel.split('/').pop()!.replace(/\.md$/i, '');
    const targets = [rel];
    if (input?.alsoSame !== false) {
      const { model: all } = await read();
      for (const x of all.meetings) if (x.path !== rel && !x.series && x.title.replace(/^\d{4}-\d{2}-\d{2}\s*/, '').trim().toLowerCase() === stem.toLowerCase()) targets.push(x.path);
    }
    for (const t of targets) await w.change(t, (text) => setNoteProp(text, 'series', `[[${seriesName}]]`));
    return `Made the series ${seriesName}${targets.length > 1 ? ` with ${targets.length} meetings in it` : ''}.`;
  }

  async function addItem(rel: string, kind: 'agenda' | 'decision' | 'action' | 'question', words: string): Promise<string> {
    // 4000 letters land whole (t250, 12 Nov 2026: 600 cut a 2,000-letter question with no warning, losing its words).
    if (words.trim().length > 4000) throw new Error('Keep each meeting item to 4,000 characters. Your draft is still here.');
    const t = S(words, 4000).replace(/\n/g, ' ');
    if (!t) throw new Error('Write something first.');
    // A question's tails typed with it ("Who signs off? — for Alex") land as tails, not words.
    const tails = kind === 'question' ? splitQuestionTails(t) : null;
    if (tails && !tails.what) throw new Error('Write the question first.');
    const line = kind === 'decision' ? `- ${t}` : kind === 'question' ? questionLine(tails!.what, tails!) : `- [ ] ${t}`;
    await w.change(rel, (text) => (kind === 'agenda' ? addToSection(text, AGENDA_HEADING, 'Agenda', line, [/^notes?$/i, DECISIONS_HEADING, ACTIONS_HEADING]) : kind === 'decision' ? addToSection(text, DECISIONS_HEADING, 'Decisions', line, [QUESTIONS_HEADING, ACTIONS_HEADING, /^transcript$/i]) : kind === 'question' ? addToSection(text, QUESTIONS_HEADING, 'Questions', line, [ACTIONS_HEADING, /^transcript$/i, /^next meeting$/i]) : addToSection(text, ACTIONS_HEADING, 'Actions', line, [/^transcript$/i, /^next meeting$/i])));
    return '';
  }

  /** A question answered: its answer tail set, the rest of the line as written. */
  async function answerQuestion(rel: string, line: number, raw: string, answer: string): Promise<string> {
    const a = S(answer, 4000).replace(/\n/g, ' ');
    if (!a) throw new Error('Write the answer first.');
    const next = answerQuestionLine(w.noteText(rel), line, raw, a);
    if (next === null) throw new Error('That question moved in the note just now.');
    await w.change(rel, () => next);
    return 'Answered.';
  }

  /** An answered question become a task or a decision in one click (the question keeps its answer). */
  async function questionTo(rel: string, line: number, raw: string, kind: 'task' | 'decision'): Promise<string> {
    const m = meetingAt(rel);
    const q = m.questions.find((x) => x.line === line && x.raw === raw) ?? m.questions.find((x) => x.raw === raw);
    if (!q) throw new Error('That question moved in the note just now.');
    if (!q.answered) throw new Error('Answer it first. The new task starts from the answer.');
    // Its owner written as a typed [[link]] when the vault knows them (never a free-text link); a stranger's
    // name stays as written.
    const known = new Set(people().map((p) => p.toLowerCase()));
    const link = (name?: string) => (name?.trim() && known.has(name.trim().toLowerCase()) ? `[[${name.trim()}]]` : name);
    const out = kind === 'task' ? questionTaskLine({ ...q, owner: link(q.owner) ?? link(q.askedBy), askedBy: undefined }) : questionDecisionLine(q);
    await w.change(rel, (text) => (kind === 'task' ? addToSection(text, ACTIONS_HEADING, 'Actions', out, [/^transcript$/i, /^next meeting$/i]) : addToSection(text, DECISIONS_HEADING, 'Decisions', out, [QUESTIONS_HEADING, ACTIONS_HEADING, /^transcript$/i])));
    return kind === 'task' ? 'Made it a task.' : 'Made it a decision.';
  }

  /** An action ticked: one task, one row — the cascade (src/main/one-task.ts) ticks its matching steps and
   *  lines in its project too, so ticking here ticks the one thing everywhere it shows. An agenda item ticked
   *  marks it covered, never done as a job (12 Nov 2026, t240): the cascade stays out of it. */
  async function tick(rel: string, line: number, raw: string, done: boolean): Promise<string> {
    const index = w.d.index;
    const rels = index.relations();
    await w.change(rel, (text) => setTick(text, line, raw, done));
    const words = anyTaskText(raw);
    if (words === null) return '';
    if (lineInAgenda(w.noteText(rel), line)) return '';
    try {
      const cascade = cascadeForLine(index, (p) => inFolder(p, w.d.prefs().templatesFolder || '') || index.isExcluded(p), { path: rel, line }, words, done, w.today(), rels);
      if (cascade.project) await w.d.writeNote(cascade.project.path, cascade.project.after);
      for (const f of cascade.notes) await w.d.writeNote(f.path, f.after);
      const names: string[] = [];
      if (cascade.project) names.push(w.d.projects().find((x) => x.path === cascade.project!.path)?.name ?? 'its project');
      for (const f of cascade.notes) names.push(f.path.split('/').pop()!.replace(/\.md$/i, ''));
      return names.length ? `${done ? 'Ticked' : 'Unticked'} in ${names.join(', ')} too.` : '';
    } catch (e) {
      // The cascade didn't land: the meeting is flipped back, so the two never disagree.
      let back = false;
      try {
        const m = meetingAt(rel);
        const fresh = m.actions.find((x) => x.line === line) ?? m.actions.find((x) => sameWhat(x.what) === sameWhat(words));
        if (fresh) back = await w.change(rel, (text) => setTick(text, fresh.line, fresh.raw, !done));
      } catch {
        back = false;
      }
      throw new Error(`The rest of the task couldn’t be ticked: ${e instanceof Error ? e.message : String(e)}.${back ? ' The meeting is flipped back.' : ' The meeting still shows it flipped: tick it there to match.'}`);
    }
  }

  function moveDay(text: string, rel: string, next: string | null): string {
    const m = meetingAt(rel);
    const keep = m.series && m.dated && next && next !== m.date && !m.originalDate;
    return setNoteProp(keep ? setNoteProp(text, 'occurrence-date', m.date) : text, 'date', next);
  }

  async function setProp(rel: string, key: string, value: unknown): Promise<string> {
    const k = S(key, 20);
    if (!['date', 'time', 'where', 'project', 'series', 'people'].includes(k)) throw new Error('That can’t be changed here.');
    let v: unknown = typeof value === 'string' ? value.trim().slice(0, 200) : value;
    if (k === 'date' && v && !isIsoDay(v)) throw new Error('Give the day as it shows in the calendar.');
    if (k === 'project' && v) v = meetingProjectLink(S(value, 400));
    if (k === 'series' && v) v = `[[${linkName(String(v))}]]`;
    if (k === 'people') {
      const list = (Array.isArray(value) ? value : []).map((x) => S(x, 80)).filter(Boolean).slice(0, 60);
      const meta = w.d.index.get(rel);
      const key2 = Object.keys(meta?.props ?? {}).find((x) => /^(people|attendees)$/i.test(x)) ?? 'people';
      await w.change(rel, (text) => setNoteProp(text, key2, list.length ? list.map((p) => `[[${linkName(p)}]]`) : null));
      return '';
    }
    await w.change(rel, (text) => k === 'date' ? moveDay(text, rel, (v as string) || null) : setNoteProp(text, k, (v as string) || null));
    return '';
  }

  /** Two-way sync's writes (8.9): the link (event, calendar, when they agreed) and, when the calendar moved it, its
   *  day, time and place, all in one change of the note. */
  async function setCalendar(rel: string, patch: unknown): Promise<string> {
    const p = (patch && typeof patch === 'object' ? patch : {}) as Record<string, unknown>;
    const eventId = typeof p.eventId === 'string' ? p.eventId.trim().slice(0, 200) : undefined;
    const calendarId = typeof p.calendarId === 'string' ? p.calendarId.trim().slice(0, 200) : undefined;
    const syncedAt = typeof p.syncedAt === 'number' && Number.isFinite(p.syncedAt) ? new Date(p.syncedAt).toISOString() : typeof p.syncedAt === 'string' && p.syncedAt.trim() ? p.syncedAt.trim().slice(0, 40) : undefined;
    const date = typeof p.date === 'string' ? p.date.trim().slice(0, 10) : undefined;
    const time = typeof p.time === 'string' ? p.time.trim().slice(0, 20) : undefined;
    const where = typeof p.where === 'string' ? p.where.trim().slice(0, 200) : undefined;
    if (date !== undefined && date !== '' && !isIsoDay(date)) throw new Error('Give the day as it shows in the calendar.');
    if (eventId === undefined && calendarId === undefined && syncedAt === undefined && date === undefined && time === undefined && where === undefined) throw new Error('Nothing to write.');
    await w.change(rel, (text) => {
      let out = text;
      if (eventId !== undefined) out = setNoteProp(out, 'calendar-event', eventId || null);
      if (calendarId !== undefined) out = setNoteProp(out, 'calendar-id', calendarId || null);
      if (syncedAt !== undefined) out = setNoteProp(out, 'calendar-synced', syncedAt || null);
      if (date !== undefined) out = moveDay(out, rel, date || null);
      if (time !== undefined) out = setNoteProp(out, 'time', time || null);
      if (where !== undefined) out = setNoteProp(out, 'where', where || null);
      return out;
    });
    return '';
  }

  // ── Transcripts ──────────────────────────────────────────────────────────────────────────────────────────────────

  async function pickTranscript(): Promise<{ name: string; text: string } | null> {
    const test = devSwitch('NV_TEST_TRANSCRIPT_FILE');
    const file = test || (await w.d.pickFiles({ title: 'Bring in a meeting’s transcript', button: 'Bring it in', filters: [{ name: 'Transcripts (VTT, SRT, text, Word)', extensions: ['vtt', 'srt', 'txt', 'text', 'md', 'docx'] }] }))[0];
    if (!file) return null;
    const st = await fsp.stat(file);
    if (st.size > 20 * 1024 * 1024) throw new Error('That file is larger than 20 MB, too big for a transcript.');
    const buf = await fsp.readFile(file);
    const text = /\.docx$/i.test(file) ? await docxText(buf) : buf.toString('utf8');
    return { name: path.basename(file), text: text.slice(0, MAX_TRANSCRIPT) };
  }

  /** A transcript (pasted, or from a file) read, written up by the assistant (summary, decisions, actions) and put into
   *  the meeting's note with the transcript folded at the end, the same way a recording is. */
  async function transcript(rel: string, raw: string, from = ''): Promise<{ words: string; lines: number; notes: boolean }> {
    if (typeof raw !== 'string' || !raw.trim()) throw new Error('Paste the transcript, or choose its file.');
    if (raw.length > MAX_TRANSCRIPT) throw new Error('That transcript is longer than Ironleaf can take in one go (4 MB of text). Bring it in in parts.');
    const lines = readTranscriptText(raw);
    if (!lines.length) throw new Error('Nothing in that reads as a transcript. Paste the words people said (Teams and Zoom transcripts, or “Name: words” lines).');
    const m = meetingAt(rel);
    const known = people();
    let notes: MeetingNotes | null = null;
    let left: LeftOut | undefined;
    let why = '';
    if (!w.d.jobs) why = 'no assistant is set up';
    else {
      try {
        const r = await askMeetingNotes(w.d.jobs, { rel, title: m.title, date: m.date, transcript: transcriptText(lines), people: (may) => people(undefined, may), attendees: m.people, read: { transcript: lines, date: m.date, ...(m.people.length ? { attendees: m.people } : {}) } });
        ({ notes, left } = r);
        if (!notes) why = r.error ?? 'the assistant’s notes couldn’t be read';
      } catch (e) {
        why = e instanceof Error ? e.message : String(e);
      }
    }
    const length = lengthWords(transcriptSeconds(lines) * 1000);
    const had = m.transcripts + m.recordings > 0;
    let added = 0;
    let again = false;
    await w.change(rel, (text) => {
      // The same transcript brought in again (to make the notes once a model is set up): the notes are made, and the
      // transcript already in the note stays as it is, never added twice.
      const same = readTranscript(text).some((p) => p.lines.length === lines.length && p.lines.every((l, i) => l.text === lines[i].text));
      if (same) {
        again = true;
        const cut = splitTranscript(text);
        const r = applyMeetingNotes(cut.rest, notes, { transcript: lines, length, people: known, date: m.date });
        added = r.added;
        return `${splitTranscript(r.text).rest.replace(/\s*$/, '\n\n')}${cut.section}`;
      }
      const r = applyMeetingNotes(text, notes, { transcript: lines, length, people: known, date: m.date, ...(had ? { part: `Part ${m.transcripts + 1} · brought in${from ? ` from ${from}` : ''}` } : {}) });
      added = r.added;
      return r.text;
    });
    return { words: notes ? `${notesWords(notes, added)} ${again ? 'The transcript was in the note already and stays as it was.' : `The transcript (${lines.length} lines) is folded at the end of the note.`}${left ? ` ${left.words}` : ''}` : `${again ? 'That transcript is in the note already' : `The transcript (${lines.length} lines) is in the note`}, but the notes couldn’t be made: ${why.replace(/\.$/, '')}. Bring it in again once that’s sorted: the notes are made then, and the transcript isn’t added twice.`, lines: lines.length, notes: !!notes };
  }

  // ── The prep pack ────────────────────────────────────────────────────────────────────────────────────────────────

  /** Where the meeting before it stopped, as this one's page says it. */
  function stoppedIn(m: MeetingRec, prev: MeetingRec, index: VaultIndex): StoppedAt | null {
    const at = whereItStopped(prev, index.content(prev.path) ?? '');
    return at && { ...at, path: prev.path, title: prev.title, date: prev.date, first: !!m.agenda[0] && sameWhat(itself(m.agenda[0].text)) === sameWhat(at.words) };
  }
  /** The same with nothing else gathered, for somebody who isn't made ready for each meeting. */
  async function stopped(rel: string): Promise<StoppedAt | null> {
    const { model: all } = await read();
    const m = all.meetings.find((x) => x.path === rel);
    const prev = m && lastOfRun(m, all.meetings);
    return m && prev ? stoppedIn(m, prev, w.d.index) : null;
  }

  async function prep(rel: string, index: VaultIndex = w.d.index): Promise<PrepPack> {
    const { model: all, projects } = await read(index);
    const m = all.meetings.find((x) => x.path === rel);
    if (!m) throw new Error('That meeting isn’t there any more.');
    const records = w.d.records(index);
    const today = w.todayIso();
    // Each thing once in the whole pack, however it is worded: exact tellings by sameWhat, near tellings by the
    // minutes' own sameness test (6 Nov 2026, o3-meeting-page item 3), so the count never counts a thing twice.
    // Note titles (linked, recent) keep the exact test only: two notes can share most of a title and both count.
    const seen: { key: string; who?: string }[] = [];
    const kept: { what: string; who?: string }[] = [];
    const freshExact = (x: PrepItem) => {
      const k = sameWhat(x.what);
      if (!k || seen.some((s) => s.key === k && ownerCompatible(s.who, x.who))) return false;
      seen.push({ key: k, ...(x.who ? { who: x.who } : {}) });
      kept.push({ what: x.what, ...(x.who ? { who: x.who } : {}) });
      return true;
    };
    // Another owner's same words are their item, never counted twice away (t179).
    const fresh = (x: PrepItem) => !kept.some((k) => sameJob(k.what, x.what) && ownerCompatible(k.who, x.who)) && freshExact(x);
    const fromOf = (p: string) => all.meetings.find((x) => x.path === p)?.title ?? w.d.projects().find((x) => x.path === p)?.name ?? index.get(p)?.title ?? p.split('/').pop()!.replace(/\.md$/i, '');
    // The series' last meeting first: what it left open is the first thing to pick up.
    let last: PrepPack['last'] = null;
    const prev = lastOfRun(m, all.meetings);
    if (prev) {
      const stopped = stoppedIn(m, prev, index);
      last = { path: prev.path, title: prev.title, date: prev.date, open: prev.actions.filter((a) => !a.done).map((a) => ({ what: a.what, ...(a.who ? { who: a.who } : {}), ...(a.due ? { due: a.due, overdue: a.due < today } : {}), path: prev.path, from: prev.title })).filter(fresh), notReached: notReached(prev, index.content(prev.path) ?? '').map((a) => a.text), ...(stopped && { stopped }) };
    }
    const proj = projects.find((candidate) => candidate.path === m.projectPath);
    const ppl = m.people.map((name) => {
      const items = personOpenItems(records, name);
      // This meeting's project first, a few only (18 Nov 2026, t301): each person's open items across every
      // project used to lead the pack, whatever the meeting was about.
      const ranked = proj ? prepProjectFirst(items?.theirs ?? [], (r) => r.project === proj.path) : (items?.theirs ?? []);
      const theirs = ranked.slice(0, 6).map((r) => ({ what: r.title, ...(r.owner ? { who: r.owner } : {}), ...(r.due ? { due: r.due, overdue: r.due < today } : {}), path: r.path, from: fromOf(r.path) })).filter(fresh);
      const met = all.meetings.filter((x) => x.path !== m.path && x.date < m.date && x.people.some((p) => p.toLowerCase() === name.toLowerCase())).sort((a, b) => b.date.localeCompare(a.date))[0];
      return { name, theirs, lastMet: met ? { path: met.path, title: met.title, date: met.date } : null };
    });
    let project: PrepPack['project'] = null;
    if (proj) {
      const hub = projectNeeds(records, proj.path);
      project = { name: proj.name, path: proj.path, items: (hub?.attention ?? []).slice(0, 8).map((a) => ({ what: a.title, path: proj.path, from: proj.name, ...(a.tone === 'bad' ? { overdue: true } : {}) })).filter(fresh) };
    }
    const earlier: PrepItem[] = [];
    const mine = new Set(m.people.map((p) => p.toLowerCase()));
    for (const x of all.meetings) {
      if (x.path === m.path || x.date >= m.date || (m.series && x.series.toLowerCase() === m.series.toLowerCase()) || mine.size < 2) continue;
      const shared = x.people.filter((p) => mine.has(p.toLowerCase())).length;
      if (shared < 2 || shared / mine.size < 0.5) continue;
      for (const a of x.actions) if (!a.done) earlier.push({ what: a.what, ...(a.who ? { who: a.who } : {}), ...(a.due ? { due: a.due, overdue: a.due < today } : {}), path: x.path, from: x.title });
    }
    const meetingProject = new Map(all.meetings.map((x) => [x.path, x.projectPath]));
    const early = prepProjectFirst(earlier, (x) => !!m.projectPath && meetingProject.get(x.path) === m.projectPath).filter(fresh).slice(0, 8);
    // Notes that link to the meeting or that it links to (round 3): the meeting's real context, newest first.
    const meetingPaths = new Set(all.meetings.map((x) => x.path));
    const isPerson = (p: string) => { const meta = index.get(p); return String(meta?.props?.type ?? '').toLowerCase() === 'person' || /(^|\/)people\//i.test(p); };
    const linkedPaths: string[] = [];
    const seenPath = new Set<string>([m.path.toLowerCase(), ...(last ? [last.path.toLowerCase()] : [])]);
    for (const b of index.backlinks(rel)) {
      const p = b.source;
      if (!p || seenPath.has(p.toLowerCase()) || !index.get(p) || isPerson(p)) continue;
      seenPath.add(p.toLowerCase());
      linkedPaths.push(p);
    }
    for (const o of index.outgoing(rel)) {
      const p = o.resolved;
      if (!p || !p.toLowerCase().endsWith('.md') || seenPath.has(p.toLowerCase()) || !index.get(p) || isPerson(p)) continue;
      seenPath.add(p.toLowerCase());
      linkedPaths.push(p);
    }
    const byMtime = (a: string, b: string) => (index.get(b)?.mtime ?? 0) - (index.get(a)?.mtime ?? 0);
    const linked = linkedPaths
      .sort(byMtime)
      .slice(0, 8)
      .map((p) => ({ what: fromOf(p), path: p, from: fromOf(p) }))
      .filter(freshExact);
    // The project's recent notes (round 3): what the project said lately, newest first, the meeting itself left out.
    let recent: PrepItem[] = [];
    if (proj) {
      recent = index
        .allMeta()
        .filter((n) => {
          if (n.path === m.path || n.path === proj.path || meetingPaths.has(n.path) || isPerson(n.path)) return false;
          const linkedProject = projectsFor({ path: n.path, props: n.props }, projects, (target) => index.resolve(target, n.path))[0];
          return linkedProject?.path === proj.path;
        })
        .sort((a, b) => (b.mtime ?? 0) - (a.mtime ?? 0))
        .slice(0, 5)
        .map((n) => ({ what: n.title, path: n.path, from: n.title }))
        .filter(freshExact);
    }
    const count = (last?.open.length ?? 0) + (last?.notReached.length ?? 0) + ppl.reduce((s, p) => s + p.theirs.length, 0) + (project?.items.length ?? 0) + early.length + linked.length + recent.length;
    return { meeting: { path: m.path, title: m.title, date: m.date, time: m.time }, people: ppl, last, project, earlier: early, linked, recent, count };
  }

  /** The prep sheet saved into a meeting's note (8.3 wave 1, 30 Oct 2026): the prep pack's items, reworded by the
   *  person's model when one is set up, from those items only. Items from notes closed to it join the sheet as they
   *  were written. Made on request, or the evening before. */
  async function makePrepSheet(rel: string, index: VaultIndex = w.d.index): Promise<string> {
    const pack = await prep(rel, index);
    let words = prepSheetWords(pack);
    const gate = w.d.jobs?.gateFor('prep');
    if (w.d.jobs && gate) {
      try {
        const { open, closed } = splitPrep(pack, gate.sees);
        const { reply, error } = await w.d.jobs.job({
          kind: 'prep',
          sources: [{ path: rel, title: 'What is open for the meeting', words: prepSheetWords(open), needed: true, with: prepPaths(open) }],
          system: 'You write a short meeting prep sheet in plain Australian English. Use only the items given; never add a person, a decision or a date. Reply with JSON {"words": "..."} only.',
          user: 'Write the prep sheet from these items.',
          // One with a gap in it is worse than the pack's own words.
          whole: true,
          shape: (r) => {
            const said = (r as { words?: unknown } | null)?.words;
            return typeof said === 'string' && said.trim().length > 20 && said.length < 8000 ? said.trim() : null;
          },
          timeoutMs: 240_000,
        });
        if (reply) words = closed.length ? `${reply}\n\n${closedPrepWords(closed)}` : reply;
        else w.d.log?.(`meetings prep sheet (${rel}): the model couldn't reword it: ${error}`);
      } catch (e) {
        // The pack's own words are the sheet when no model answers; the failure is still logged.
        w.d.log?.(`meetings prep sheet (${rel}): the model couldn't reword it: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    await w.change(rel, (text) => withSectionText(text, /^prep sheet$/i, 'Prep sheet', words));
    return words;
  }

  const hasPrepSheet = (rel: string) => {
    try {
      return /^##\s+Prep sheet\b/im.test(w.noteText(rel));
    } catch {
      return true;
    }
  };

  // ── What the project's page shows ────────────────────────────────────────────────────────────────────────────────

  async function forProject(projectPath: string) {
    const { model: m, steps } = await read();
    const p = w.d.projects().find((x) => x.path === projectPath);
    if (!p) return { tile: null, attention: [] };
    const mine = m.meetings.filter((x) => x.projectPath === projectPath);
    const upcoming = mine.filter((x) => x.dated && x.date >= m.today).sort((a, b) => a.date.localeCompare(b.date));
    const past = mine.filter((x) => !(x.dated && x.date >= m.today));
    const rows = [...upcoming.slice(0, 3), ...past.slice(0, 5)].map((x) => {
      const open = x.actions.map((a) => withProject(x, a, steps)).filter((a) => !a.done && !a.projectDone).length;
      return { words: x.title.replace(/^\d{4}-\d{2}-\d{2}\s+/, '') || x.title, sub: `${x.date >= m.today && x.dated ? 'Coming up · ' : ''}${dayShort(x.date, m.today)}${x.time ? ` ${x.time}` : ''}${x.decisions.length ? ` · ${x.decisions.length} ${x.decisions.length === 1 ? 'decision' : 'decisions'}` : ''}${open ? ` · ${open} open ${open === 1 ? 'action' : 'actions'}` : ''}`, detail: { kind: 'meeting', key: x.path } };
    });
    // The whole count rides along (3.1 links): the tile shows eight, its count says how many there are.
    return { tile: rows.length ? { title: 'Meetings', rows, total: mine.length } : null, attention: [] };
  }

  // ── Notices: prep for today's and tomorrow's meetings ────────────────────────────────────────────────────────────

  async function check(): Promise<WorkNotice[]> {
    if (!w.part('meetings', 'prep')) return [];
    const { model: m } = await read();
    const today = m.today;
    const d = new Date(`${today}T12:00:00`);
    const tomorrow = isoOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1));
    // The evening before (8.3 wave 1): tomorrow's meetings get their prep sheet made and saved, once.
    if (w.today().getHours() >= 17) {
      for (const x of m.upcoming.filter((u) => u.date === tomorrow).slice(0, 8)) {
        if (hasPrepSheet(x.path)) continue;
        try {
          await makePrepSheet(x.path);
        } catch (e) {
          // One meeting's sheet never stops the notices, but its failure is logged.
          w.d.log?.(`meetings prep sheet (${x.path}): couldn't be made: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    }
    const out: WorkNotice[] = [];
    for (const x of m.upcoming.filter((u) => u.date === today || u.date === tomorrow).slice(0, 8)) {
      const p = await prep(x.path).catch(() => null);
      if (!p || !p.count) continue;
      const when = `${x.date === today ? 'today' : 'tomorrow'}${x.time ? ` at ${clockWords(x.time).replace(':00 ', ' ')}` : ''}`;
      out.push({ key: `meet:${x.path}:${x.date}`, kind: 'meetings', title: `Prep for ${x.title.replace(/^\d{4}-\d{2}-\d{2}\s+/, '')}, ${when}`, body: `${p.count} open ${p.count === 1 ? 'item' : 'items'} with the people coming`, path: x.path, day: x.date });
    }
    return out;
  }

  // ── The agents' tools ────────────────────────────────────────────────────────────────────────────────────────────

  async function tool(name: string, args: Record<string, unknown>, ctx: ToolCtx): Promise<string> {
    const { model: m, steps } = await read(ctx.gated);
    const refused = ctx.gated === w.d.index ? 0 : (await read()).model.meetings.length - m.meetings.length;
    const refusedWords = refused ? `\n${refused} ${refused === 1 ? 'meeting is' : 'meetings are'} at a level ${ctx.agent} isn’t allowed (Ironleaf › Settings › Privacy and secrets). Don’t guess at ${refused === 1 ? 'it' : 'them'}.` : '';
    const done = (x: MeetingRec) => (a: MeetingRec['actions'][number]) => a.done || withProject(x, a, steps).projectDone;
    if (name === 'meeting_list') {
      const when = S(args.when, 10) || 'upcoming';
      const days = typeof args.days === 'number' && args.days > 0 ? Math.min(366, Math.round(args.days)) : 14;
      const from = isoOf(new Date(w.today().getFullYear(), w.today().getMonth(), w.today().getDate() - days));
      const to = isoOf(new Date(w.today().getFullYear(), w.today().getMonth(), w.today().getDate() + days));
      const project = S(args.project, 400).toLowerCase();
      const person = S(args.person, 80).toLowerCase();
      let list = when === 'recent' ? m.recent.filter((x) => x.date >= from) : when === 'all' ? m.meetings : m.upcoming.filter((x) => x.date <= to);
      if (project) list = list.filter((x) => x.project.toLowerCase().includes(project) || x.projectPath?.toLowerCase() === project);
      if (person) list = list.filter((x) => x.people.some((p) => p.toLowerCase().includes(person)));
      if (!list.length) return `No ${when === 'recent' ? 'recent ' : when === 'all' ? '' : 'upcoming '}meetings${project ? ` for ${args.project}` : ''}${person ? ` with ${args.person}` : ''}${when !== 'all' ? ` in the ${days} days ${when === 'recent' ? 'before' : 'ahead'}` : ''}.${refusedWords}`;
      return [`${list.length} ${list.length === 1 ? 'meeting' : 'meetings'}:`, ...list.slice(0, 40).map((x) => `- ${x.date}${x.time ? ` ${x.time}` : ''} ${x.title}${x.people.length ? ` — ${x.people.slice(0, 6).join(', ')}${x.people.length > 6 ? '…' : ''}` : ''}${x.project ? ` · ${x.project}` : ''}${x.decisions.length ? ` · ${x.decisions.length} decisions` : ''}${x.questions.filter((q) => !q.answered).length ? ` · ${x.questions.filter((q) => !q.answered).length} open questions` : ''}${x.actions.filter((a) => !done(x)(a)).length ? ` · ${x.actions.filter((a) => !done(x)(a)).length} open actions` : ''} [${x.path}]`), refusedWords].filter(Boolean).join('\n');
    }
    if (name === 'meeting_get' || name === 'meeting_prep' || name === 'meeting_prep_sheet' || name === 'meeting_follow_up') {
      const x = findMeeting(m.meetings, S(args.meeting, 300), m.today);
      if (!x) return `No meeting matches “${S(args.meeting, 300)}”.${refusedWords}`;
      if (name === 'meeting_get') {
        for (const d of x.decisions) ctx.source?.({ path: x.path, title: x.title, section: d.text, meetingDecision: { text: d.text, line: d.line } });
        return meetingWords(x, done(x)) + refusedWords;
      }
      if (name === 'meeting_prep') return prepWords(await prep(x.path, ctx.gated)) + refusedWords;
      if (name === 'meeting_prep_sheet') {
        ctx.check?.(x.path);
        return `${await makePrepSheet(x.path, ctx.gated)}\n\nSaved in its note. [${x.path}]`;
      }
      const draft = followUpDraft(x, done(x), { greeting: S(args.greeting, 60), signoff: S(args.signoff, 60) });
      return `Draft only, not sent. Send it only when the person says so.\n\nSubject: ${draft.subject}\n\n${draft.text}${refusedWords}`;
    }
    if (name === 'meeting_capture_item') {
      const target = S(args.meeting, 400);
      if (!target) throw new Error('Choose a meeting first.');
      const meeting = findMeeting(m.meetings, target, m.today);
      if (!meeting) throw new Error('Choose a meeting from the meetings list.');
      const kind = args.kind;
      if (kind !== 'agenda' && kind !== 'question' && kind !== 'decision' && kind !== 'action') throw new Error('Choose what to capture.');
      if (typeof args.words !== 'string' || !args.words.trim() || args.words.length > 4000) throw new Error('Write a meeting item of up to 4,000 characters.');
      const due = S(args.due, 32);
      if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new Error('Give a due date as YYYY-MM-DD.');
      ctx.check?.(meeting.path);
      const words = kind === 'action' ? meetingTaskLine({ what: args.words, who: S(args.owner, 160), due }).replace(/^- \[ \] /, '') : args.words;
      await addItem(meeting.path, kind, words);
      return 'Saved the ' + kind + ' in ' + meeting.title + ' [' + meeting.path + '].';
    }
    if (name === 'meeting_series_add') {
      const nameFor = S(args.name, 120);
      if (!nameFor) return 'A series needs a name.';
      try {
        const rel = await addSeries({ name: nameFor, cadence: S(args.cadence, 20), day: S(args.day, 12), time: S(args.time, 20), attendees: Array.isArray(args.attendees) ? args.attendees.filter((a): a is string => typeof a === 'string').map((a) => a.slice(0, 80)) : [], project: S(args.project, 400), standing: Array.isArray(args.standing) ? args.standing.filter((a): a is string => typeof a === 'string').map((a) => a.slice(0, 300)) : [] });
        return `Added the series ${nameFor}. [${rel}]`;
      } catch (e) {
        return e instanceof Error ? e.message : String(e);
      }
    }
    if (name === 'meeting_action_tick') {
      const x = findMeeting(m.meetings, S(args.meeting, 300), m.today);
      if (!x) return `No meeting matches “${S(args.meeting, 300)}”.${refusedWords}`;
      const want = S(args.action, 400).toLowerCase();
      const a = x.actions.find((y) => y.what.toLowerCase() === want) ?? x.actions.filter((y) => y.what.toLowerCase().includes(want));
      const found = Array.isArray(a) ? (a.length === 1 ? a[0] : undefined) : a;
      if (!found) return Array.isArray(a) && a.length > 1 ? `More than one action in ${x.title} matches that: ${a.map((y) => y.what).join('; ')}. Say which one.` : `There is no action like that in ${x.title}.${x.actions.length ? ` Its actions: ${x.actions.map((y) => y.what).join('; ')}.` : ''}`;
      const doneFlag = args.done !== false;
      if (found.done === doneFlag) return `“${found.what}” in ${x.title} is ${doneFlag ? 'ticked already' : 'not ticked'}. [${x.path}]`;
      ctx.check?.(x.path);
      const said = await tick(x.path, found.line, found.raw, doneFlag);
      return `${doneFlag ? 'Ticked' : 'Unticked'} “${found.what}” in ${x.title}.${said ? ` ${said}` : ''} [${x.path}]`;
    }
    if (name === 'meeting_add') {
      const title = S(args.title, 120);
      const date = meetingDay(S(args.date, 60), w.today());
      if (!title) return 'A meeting needs a title.';
      if (!date) return 'Give the day as YYYY-MM-DD, or in words like Friday.';
      const dup = m.meetings.find((x) => x.date === date && x.title.replace(/^\d{4}-\d{2}-\d{2}\s*/, '').trim().toLowerCase() === title.toLowerCase());
      if (dup) return `There’s already a meeting called ${title} on ${date} [${dup.path}].`;
      const folder = await w.moduleFolder('meetings');
      const rel = await w.freeNote(folder, `${date} ${title}`);
      ctx.check?.(rel);
      await w.d.requireCreate();
      await w.d.writeNote(rel, newMeetingText({ title, date, fileBase: rel.split('/').pop()!.replace(/\.md$/i, ''), time: S(args.time, 20), attendees: Array.isArray(args.attendees) ? args.attendees.filter((a): a is string => typeof a === 'string').map((a) => a.slice(0, 80)) : [], project: S(args.project, 400), series: S(args.series, 200), agenda: Array.isArray(args.agenda) ? args.agenda.filter((a): a is string => typeof a === 'string').map((a) => a.slice(0, 400)) : [] }));
      return `Added the meeting ${title} on ${date} [${rel}].`;
    }
    return `There is no tool called ${name}.`;
  }

  // ── Record views' edits ──────────────────────────────────────────────────────────────────────────────────────────

  async function setField(input: { kind?: string; id?: string; path?: string | null; field?: string; value?: unknown }): Promise<string | null> {
    const rel = S(input?.path, 1000);
    const field = S(input?.field, 40);
    if (!rel) throw new Error('That can’t be changed here.');
    if (input.kind === 'action' && field === 'done') {
      const line = Number(String(input.id ?? '').split('::action:')[1]);
      const a = meetingAt(rel).actions.find((x) => x.line === line);
      if (!a) throw new Error('That action changed in the note just now.');
      return (await tick(rel, a.line, a.raw, input.value === true || input.value === 'true')) || null;
    }
    if (input.kind === 'meeting' && ['date', 'time', 'series'].includes(field)) return (await setProp(rel, field, input.value)) || null;
    if (input.kind === 'series' && ['cadence', 'weekday', 'time'].includes(field)) {
      const key = field === 'weekday' ? 'day' : field;
      await w.change(rel, (text) => setNoteProp(text, key, String(input.value ?? '').trim().slice(0, 40) || null));
      return null;
    }
    throw new Error('That can’t be changed here.');
  }

  const str = (v: unknown, max = 1000) => S(v, max);
  return {
    id: 'meetings',
    ops: {
      model: () => model(),
      'add-meeting': (input: unknown) => addMeeting((input ?? {}) as MeetingInput),
      'add-series': (input: unknown) => addSeries((input ?? {}) as { name: string }),
      'next-in-series': (rel: unknown) => nextInSeries(str(rel)),
      'make-series': (rel: unknown, input: unknown) => makeSeries(str(rel), (input ?? {}) as { name?: string }),
      'add-item': (rel: unknown, kind: unknown, words: unknown) => addItem(str(rel), kind === 'decision' ? 'decision' : kind === 'action' ? 'action' : kind === 'question' ? 'question' : 'agenda', typeof words === 'string' ? words : ''),
      tick: (rel: unknown, line: unknown, raw: unknown, done: unknown) => tick(str(rel), Number(line), typeof raw === 'string' ? raw : '', done === true),
      'answer-question': (rel: unknown, line: unknown, raw: unknown, answer: unknown) => answerQuestion(str(rel), Number(line), typeof raw === 'string' ? raw : '', typeof answer === 'string' ? answer : ''),
      'question-task': (rel: unknown, line: unknown, raw: unknown) => questionTo(str(rel), Number(line), typeof raw === 'string' ? raw : '', 'task'),
      'question-decision': (rel: unknown, line: unknown, raw: unknown) => questionTo(str(rel), Number(line), typeof raw === 'string' ? raw : '', 'decision'),
      'set-prop': (rel: unknown, key: unknown, value: unknown) => setProp(str(rel), str(key, 20), value),
      'set-calendar': (rel: unknown, patch: unknown) => setCalendar(str(rel), patch),
      'pick-transcript': () => pickTranscript(),
      transcript: (rel: unknown, text: unknown, from: unknown) => transcript(str(rel), typeof text === 'string' ? text : '', str(from, 120)),
      prep: (rel: unknown) => prep(str(rel)),
      stopped: (rel: unknown) => stopped(str(rel)),
      'set-field': (input: unknown) => setField((input ?? {}) as { path?: string }),
      'prep-sheet': (rel: unknown) => {
        w.need('meetings');
        return makePrepSheet(str(rel));
      },
      'can-send-follow-up': () => !!w.d.sendMail,
      'deliver-follow-up': (rel, to, subject, body, mode) => deliver(str(rel), to, subject, body, mode),
      'follow-up': (rel: unknown) => followUpDraft(meetingAt(str(rel))),
      project: (rel: unknown) => forProject(str(rel)),
    },
    check,
    tool,
    rules: () => 'Meetings: meeting_list and meeting_get for what is coming up and what was said; for project decisions use meeting_list with when=all and project, then meeting_get with the exact meeting path and cite its decision and source line; meeting_prep before a meeting, and meeting_prep_sheet makes its prep sheet and saves it in its note (also made the evening before); meeting_follow_up drafts a follow-up email after a meeting and never sends it (the person says first); add one with meeting_add only with the day the person gave, a series with meeting_series_add, and tick an action with meeting_action_tick (a meeting in a project has its actions as that project’s tasks already).',
  };
}
