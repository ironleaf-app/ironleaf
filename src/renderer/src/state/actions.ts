// What the person does with notes and files, in one place for every button, menu, key and command: open, create,
// rename and move (links kept working), delete to Recently deleted, daily notes, and the rest.

import { resolveSection, SETTINGS_FOLDED } from '../lib/settingsSearch';
import { isProjectProps } from '../../../shared/project-file';
import { requestSettingsDoor } from './modals';
import { noteMoved, noteRemoved } from './noteEvents';
import { momentOf, playAt } from './playback';
import { confirm, choose, prompt } from '../components/Dialogs';
import { formatDate } from '../../../shared/dates';
import { isoDay, offsetIsoDay } from '../../../shared/days';
import { sidecarPathFor } from '../../../shared/pdf-highlights';
import { isPrivatePath } from '../../../shared/private';
import { paperStart } from '../../../shared/paper-lines';
import { fitTypedName, stripTrailingDots } from '../../../shared/paths';
import { plural } from '../../../shared/words';
import { bookmarksRenamed } from './bookmarks';
import { docs } from './docs';
import { openModule } from './modules';
import { workCall } from './workModules';
import { editorFor, getWorkspace, revealLater, setWorkspace } from './layout';
import { inVaultView } from '../lib/inWindow';
import { splitRowPath } from '../../../shared/system-tables';
import { splitBillRow } from '../../../shared/bills-table';
import { mapCentreOf } from '../../../shared/map-centre';
import { isBasePath } from '../../../shared/base-file';
import { setNoteProp } from '../../../shared/views';
import { getAssets, setAssets } from '../views/assets/store';
import { projectSectionForHeading } from '../views/project/memory';
import { getState, loadFiles, loadNotes, prefs, showError, toast } from './store';
import * as W from './workspace';
import { showSide } from './fit';
import { asksAnything, type TasksAsk } from '../lib/openRules';
import { handOver, holdKeys, letGo } from '../lib/typeAhead';
import { templateFor } from '../../../shared/folder-templates';
import { revealItem } from '../views/timeline/reveal';

const api = () => window.nv;

export const folderOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
export const nameOf = (path: string) => path.split('/').pop() ?? path;
export const titleOf = (path: string) => nameOf(path).replace(/\.(md|canvas|nvdraw|view\.json|base)$/i, '');
/** The name a person sees for a note: its indexed title (the person's own, colon and all, never the file's copy
 *  number), else its file name. Every word a person reads about a note uses this; file names stay for files. */
export const displayName = (path: string): string => getState().byPath.get(path)?.title ?? titleOf(path);

/** The note or file shown in the active tab. */
export function activePath(): string | undefined {
  return W.activeTab(getWorkspace()).path;
}

export interface OpenOptions {
  where?: W.Where;
  line?: number;
  heading?: string;
  /** With `line`: that many lines after it lit for a moment (a cited passage, notebook mode). */
  span?: number;
  mode?: W.TabState['mode'];
  /** Focus a tab that already shows it instead of opening it again. */
  reuse?: boolean;
  /** A canvas opened with this card picked and in view (3.1 links3, #25). */
  card?: string;
  /** Pane-scoped navigation parameters attached to the destination tab. */
  navParams?: W.TabNavParams;
}

export function openPath(path: string, options: OpenOptions = {}): void {
  // A Systems list row opens its record page (records as data, 5 Nov 2026), from every door that opens a path.
  const row = splitRowPath(path);
  if (row) {
    openModule('systems', `${row.kind}:${encodeURIComponent(path)}`, options.where ?? 'current');
    return;
  }
  // A Bills list row opens its bill page (bills as one list, 8 Nov 2026), from every door that opens a path.
  if (splitBillRow(path)) {
    openModule('finance', `bill:${encodeURIComponent(path)}`, options.where ?? 'current');
    return;
  }
  const project = isProjectProps(getState().byPath.get(path)?.props);
  let mode = options.mode ?? (project ? 'page' : undefined);
  const cardId = options.card ?? options.navParams?.nodeId;
  let section: string | undefined = options.card && /\.canvas$/i.test(path)
    ? `card:${options.card}`
    : cardId && /\.canvas$/i.test(path)
      ? `card:${cardId}`
      : undefined;
  if (section) {
    // A canvas at a card: no line or heading to reveal.
  } else if (isBasePath(path) && options.heading) {
    section = `name:${options.heading}`;
  } else if (project && mode === 'page') {
    if (options.heading && options.line === undefined) section = projectSectionForHeading(options.heading);
    if (!section && (options.heading || options.line !== undefined)) mode = 'reading';
  }
  if (!section && (options.line !== undefined || options.heading)) revealLater(path, { line: options.line, heading: options.heading, span: options.span });
  const navParams = options.navParams ?? (cardId && /\.canvas$/i.test(path) ? { nodeId: cardId, nonce: Date.now() } : undefined);
  if (options.reuse) {
    const existing = W.revealExisting(getWorkspace(), path);
    if (existing) {
      const tab = W.activeTab(existing);
      // Reusing a note keeps the view the person was using, except when the destination needs a specific one.
      const opened = mode && (options.mode || options.line !== undefined || options.heading)
        ? W.updateTab(existing, tab.id, { mode })
        : existing;
      const sectioned = section ? W.setTabSection(opened, tab.id, section) : opened;
      const target = navParams !== undefined ? W.setTabNavParams(sectioned, tab.id, navParams) : sectioned;
      setWorkspace(W.noteOpened(target, path));
      return;
    }
  }
  setWorkspace((ws) => W.noteOpened(W.open(ws, { type: W.typeOf(path), path, section, ...(navParams ? { navParams } : {}) }, options.where ?? 'current', mode), path));
}

/** Words filed as a task from an Ask box's Do mode (9.2 uplift F1): the one path every box uses. True when
 *  filed (the box clears); false when it failed (the words stay, the failure said). */
export async function fileTaskText(q: string): Promise<boolean> {
  try {
    const saved = await window.nv.capture.save({ kind: 'task', text: q, project: null, pictures: [], files: [], toAssets: false });
    toast(saved.words, saved.open ? { label: 'Open', run: () => openPath(saved.open!) } : undefined);
    return true;
  } catch (err) {
    showError(err);
    return false;
  }
}

/** A file in a project's folder, in the full viewer as a tab (t239, 12 Nov 2026): pictures, PDFs, video and
 *  recordings as they are; Markdown, text and tables read; Word, Excel and PowerPoint as their words; anything else
 *  by its card with Open in its program. One tab per file (the workspace keeps it so); Back returns. */
export function openFolderFile(project: string, rel: string, where: W.Where = 'current'): void {
  setWorkspace((ws) => W.open(ws, { type: 'project-file', path: `${project}\n${rel.replace(/\\/g, '/')}` }, where));
}

/** A note at a line (a reminder's notification, Today's reminders, the bell): the tab already showing it comes forward
 *  and goes to the line; else the note opens there. */
export function openAtLine(path: string, line: number, where: W.Where = 'current'): void {
  // In a new tab or split (3.1 links): the note opens there, at its line.
  if (where !== 'current') return openPath(path, { line, span: 0, where });
  if (isProjectProps(getState().byPath.get(path)?.props)) {
    openPath(path, { line, reuse: true });
    return;
  }
  const existing = W.revealExisting(getWorkspace(), path);
  if (!existing) return openPath(path, { line });
  setWorkspace(W.noteOpened(existing, path));
  requestAnimationFrame(() => {
    const tab = W.activeTab(getWorkspace());
    if (tab.path === path) editorFor(tab.id)?.scrollToLine(line);
  });
}

/** Private notes: set up, unlock, or the list of them (src/main/private-notes.ts). */
/** A place (Projects, the graph, Private notes) opens in its own tab: the empty tab if one is showing, else a new one, so
 * the page someone was on stays open beside it. A note still opens where they are. */
function placeWhere(where: W.Where): W.Where {
  // A page from the side bar takes the tab you are in (26 Oct 2026 uplift; every click had opened another tab, nine after
  // a short walk): Back returns to what was there, Ctrl+click (or middle-click) asks for a new tab, and a pinned tab such
  // as Today is never replaced (W.open opens beside it).
  return where;
}

/** The one Locked place (10.0 v2locked): private notes, secrets, the scanner or the audit trail, in one tab. */
export function openLocked(section: 'notes' | 'secrets' | 'scan' | 'activity' = 'notes', where: W.Where = 'current'): void {
  void import('./privacy').then((p) => p.requestLockedSection(section));
  // One Locked tab: an older private or secrets tab left open is the same place now.
  const existing = W.groups(getWorkspace().root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === 'locked' || t.type === 'private' || t.type === 'secrets');
  if (existing && where === 'current') {
    setWorkspace((ws) => W.activate(ws, existing.g.id, existing.t.id));
    return;
  }
  setWorkspace((ws) => W.open(ws, { type: 'locked' }, placeWhere(where)));
}

/** Secrets (Wave 4): the locked store, the scanner ('scan') or the audit trail ('activity'), in one tab. */
export function openSecrets(part: 'secrets' | 'scan' | 'activity' = 'secrets', where: W.Where = 'current'): void {
  openLocked(part, where);
}

export function openPrivate(where: W.Where = 'current'): void {
  openLocked('notes', where);
}

/** The Projects home: every project at a glance. */
/** Home folded into Today (5 Nov 2026, one morning place): old links to Home open Today. */
export function openHome(where: W.Where = 'current'): void {
  openToday(where);
}

/** Today (views/TodayView.tsx): the day's work across every project, in its own tab (the one already open, if any). */
export function openToday(where: W.Where = 'current'): void {
  const existing = W.groups(getWorkspace().root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === 'today');
  if (existing && where === 'current') {
    setWorkspace((ws) => W.activate(ws, existing.g.id, existing.t.id));
    return;
  }
  setWorkspace((ws) => W.open(ws, { type: 'today' }, placeWhere(where)));
}

/** What Projects is asked to show: those a count counted, or all of them laid out one way. */
export interface ProjectsAsk {
  filter?: 'risk' | 'due' | 'track' | 'done' | 'all';
  look?: 'board' | 'timeline';
}

export function openProjects(where: W.Where = 'current', ask?: ProjectsAsk): void {
  // A count opens the list it counts (3.1 links, #29): "Projects at risk" opens on Needs attention. The page hears it at
  // once when it is already open, wherever it is asked for, and else takes it as it starts.
  if (ask) {
    projectsAsk = ask;
    window.dispatchEvent(new CustomEvent('nv-projects-ask'));
  }
  const existing = W.groups(getWorkspace().root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === 'projects');
  if (existing && where === 'current') {
    setWorkspace((ws) => W.activate(ws, existing.g.id, existing.t.id));
    return;
  }
  setWorkspace((ws) => W.open(ws, { type: 'projects' }, placeWhere(where)));
}

let projectsAsk: ProjectsAsk | null = null;
/** What was left for Projects, taken once. */
export function takeProjectsAsk(): ProjectsAsk | null {
  const a = projectsAsk;
  projectsAsk = null;
  return a;
}

/** The weekly review (views/WeeklyReview.tsx): the week across every project, to approve and apply in one pass. */
export function openWeeklyReview(where: W.Where = 'current'): void {
  openSingle('review', where);
}

/** The timeline: every project's dates in one view (views/TimelineView.tsx). */
export function openTimeline(where: W.Where = 'current'): void {
  openSingle('timeline', where);
}

/** Tasks: every tick-box in the notes, filtered and ticked in place (views/TasksView.tsx; 21 Oct 2026, gap G24).
 *  The ask (3.1 links) carries what a count counted: a "when" group, whose, a project, person or tag, so the list
 *  opens on the very items it counted. A person by name is turned into their People note's path. */
export function openTasks(where: W.Where = 'current', ask?: TasksAsk): void {
  // The view reads the ask once when it starts, or hears it when it is already open.
  if (asksAnything(ask)) {
    let person = ask.person;
    if (person && !/\.md$/i.test(person)) {
      const want = person.replace(/^@/, '').trim().toLowerCase();
      person = getState().notes.find((n) => n.props?.type === 'person' && n.title.toLowerCase() === want)?.path ?? undefined;
    }
    tasksAsk = { ...ask, ...(person ? { person } : { person: undefined }) };
    window.dispatchEvent(new CustomEvent('nv-tasks-ask'));
  }
  openSingle('tasks', where);
}
let tasksAsk: TasksAsk | null = null;
/** The ask a count left for Tasks, taken once. */
export function takeTasksAsk(): TasksAsk | null {
  const a = tasksAsk;
  tasksAsk = null;
  return a;
}

/** One rule for new tab everywhere (3.1 links): Ctrl or Cmd held opens a new tab, a plain click opens here. */
export { whereOf } from '../lib/openRules';
/** Where the click being handled now asks to open (for callbacks handed no event): Ctrl or Cmd held means a tab. */
export function whereNow(): W.Where {
  try {
    const e = window.event as (Event & { ctrlKey?: boolean; metaKey?: boolean }) | undefined;
    return e && (e.ctrlKey || e.metaKey) ? 'tab' : 'current';
  } catch {
    return 'current';
  }
}

/** Today on a given day (3.1 links): its meetings, its note, what is due and that day in your notes. Today hears the
 *  ask when it is open, or reads it when it starts. */
export function openDay(iso: string, where: W.Where = 'current'): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return openToday(where);
  dayAsk = iso;
  if (where === 'current') window.dispatchEvent(new CustomEvent('nv-today-day'));
  openToday(where);
}
let dayAsk: string | null = null;
/** The day asked of Today, taken once. */
export function takeDayAsk(): string | null {
  const d = dayAsk;
  dayAsk = null;
  return d;
}

/** A day's daily note (made from the template when missing, as today's), here or in a new tab. */
export async function openDailyFor(iso: string, where: W.Where = 'current'): Promise<void> {
  try {
    const path = await api().daily.open(iso);
    await loadNotes();
    openPath(path, { reuse: where === 'current', where });
  } catch (err) {
    showError(err);
  }
}

/** A project's page at one of its tabs (3.1 links): risks, decisions, notes, questions, waiting, people… The page
 *  already open goes to the tab; a page opening lands on it. */
export function openProjectAt(path: string, section: string, where: W.Where = 'current'): void {
  const open = where === 'current' && W.groups(getWorkspace().root).some((g) => g.tabs.some((t) => t.path === path));
  if (!open) revealItem(path, section);
  openPath(path, { where, reuse: where === 'current', mode: 'page' });
  if (open) window.setTimeout(() => window.dispatchEvent(new CustomEvent('pj-goto', { detail: { path, section } })), 60);
}

/** A project's file by its name (a meeting's "project: Harbour fit-out"), or undefined when none is kept. */
export function projectPathByName(name: string | undefined | null): string | undefined {
  const want = String(name ?? '').replace(/^\[\[|\]\]$/g, '').split('|')[0].trim().toLowerCase();
  if (!want) return undefined;
  return getState().notes.find((n) => isProjectProps(n.props) && (n.title.toLowerCase() === want || titleOf(n.path).toLowerCase() === want))?.path;
}

/** A tag's page (3.1 links, #16): everything carrying it, across notes, tasks, projects, meetings, people and records
 *  (desk/sheets/Tag.tsx). A tag page already showing it comes forward; Ctrl or Cmd opens it in a new tab. */
export function openTag(tag: string, where: W.Where = 'current'): void {
  const name = String(tag ?? '').trim().replace(/^#+/, '').trim();
  if (!name) return;
  const path = `tag:${name}`;
  const existing = W.groups(getWorkspace().root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === 'tag' && t.path?.toLowerCase() === path.toLowerCase());
  if (existing && where === 'current') {
    setWorkspace((ws) => W.activate(ws, existing.g.id, existing.t.id));
    return;
  }
  setWorkspace((ws) => W.open(ws, { type: 'tag', path }, placeWhere(where)));
}

/** A meeting, from anywhere: its note. Ctrl or Cmd opens the same place in a new tab. */
export function openMeeting(path: string, where: W.Where = 'current'): void {
  openPath(path, { where, reuse: where === 'current' });
}

/** Changes waiting (10.0, v2changes): proposed change sets reviewed once as a set, with one set opened when given. */
export function openChanges(setId?: string, where: W.Where = 'current'): void {
  if (!setId) return openSingle('changes', where);
  const existing = W.groups(getWorkspace().root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === 'changes');
  if (existing && where === 'current') {
    setWorkspace((ws) => W.activate(W.updateTab(ws, existing.t.id, { path: setId }), existing.g.id, existing.t.id));
    return;
  }
  setWorkspace((ws) => W.open(ws, { type: 'changes', path: setId }, placeWhere(where)));
}

/** The weekly tidy (2 Nov 2026, 10.0 plan item 21; views/WeeklyTidyView.tsx): this week's proposal to review. */
export function openTidy(where: W.Where = 'current'): void {
  openSingle('tidy', where);
}

/** Shared spaces (10.0 item 26; desk/sheets/team/Spaces.tsx): every space a bot looks after, one tab. */
export function openSharedSpaces(where: W.Where = 'current'): void {
  openSingle('shared-spaces', where);
}

/** One shared space's home (10.0 item 26; desk/sheets/team/Spaces.tsx): the folder reads like a project page. */
export function openSharedSpace(folder: string, where: W.Where = 'current'): void {
  const existing = W.groups(getWorkspace().root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === 'shared-space' && t.path === folder);
  if (existing && where === 'current') {
    setWorkspace((ws) => W.activate(ws, existing.g.id, existing.t.id));
    return;
  }
  setWorkspace((ws) => W.open(ws, { type: 'shared-space', path: folder }, placeWhere(where)));
}

/** The Index, everything Ironleaf does from A to Z (src/shared/abilities.ts): the same sheet the contents opens, brought forward if it is on the desk. */
export function openAbilities(where: W.Where = 'current'): void {
  const existing = W.groups(getWorkspace().root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === 'index');
  if (existing && where === 'current') {
    setWorkspace((ws) => W.activate(ws, existing.g.id, existing.t.id));
    return;
  }
  setWorkspace((ws) => W.open(ws, { type: 'index' }, placeWhere(where)));
}

export function openTeam(focus?: 'join' | 'start' | 'space' | 'channels' | `channels:${string}`, where: W.Where = 'current'): void {
  const existing = W.groups(getWorkspace().root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === 'team');
  if (existing && where === 'current') {
    setWorkspace((ws) => W.activate(focus ? W.updateTab(ws, existing.t.id, { path: focus }) : ws, existing.g.id, existing.t.id));
    return;
  }
  setWorkspace((ws) => W.open(ws, { type: 'team', ...(focus ? { path: focus } : {}) }, placeWhere(where)));
}

/** A tab there is only one of: brought forward when it is open already, else opened where asked. */
export function openSingle(type: 'review' | 'timeline' | 'tasks' | 'home' | 'changes' | 'tidy' | 'shared-spaces' | 'rewind' | 'gone-by' | 'put-down' | 'blocks' | 'new' | 'ahead' | 'head' | 'away' | 'seen' | 'will' | 'margins', where: W.Where): void {
  const existing = W.groups(getWorkspace().root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === type);
  if (existing && where === 'current') {
    setWorkspace((ws) => W.activate(ws, existing.g.id, existing.t.id));
    return;
  }
  setWorkspace((ws) => W.open(ws, { type }, placeWhere(where)));
}

/** Settings as a page in the frame (8.7 w4a round 2): the group is the tab's path, so every old section id and every
 *  caller that asked for a group lands on it; asking again switches the open page. With a row (4 Nov 2026, the 14
 *  doors), the page lands on that row the same way as a search hit; without one it lands on the top as before. */
/** What showing a file where it lies is called on this system. */
export const REVEAL = /Windows/.test(navigator.userAgent) ? 'Show in File Explorer' : 'Show in its folder';

export function openSettings(section?: string, where: W.Where = 'current', row?: string): void {
  openSettingsTab(section, where, row);
}
/** Vault's own Settings page, always as a tab even in the former host app's window (one product step 4): the one
 *  Settings' door back for a whole sub-screen (the keyboard editor, plugins, publish), which the view shows as a
 *  tab. */
export function openSettingsTab(section?: string, where: W.Where = 'current', row?: string): void {
  const target = resolveSection(section);
  row ??= SETTINGS_FOLDED[section ?? ''];
  if (row) requestSettingsDoor(row);
  const existing = W.groups(getWorkspace().root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === 'settings');
  if (existing && where === 'current') {
    setWorkspace((ws) => W.activate(W.updateTab(ws, existing.t.id, { path: target }), existing.g.id, existing.t.id));
    return;
  }
  setWorkspace((ws) => W.open(ws, { type: 'settings', path: target }, placeWhere(where)));
}
/** Earlier versions as a page in the frame (8.7 w4a round 2, views/VersionsPage.tsx): for a note, or bare with a note
 *  picked at the top. Asking for a note switches the open page to it. */
export function openVersions(path?: string, where: W.Where = 'current'): void {
  const existing = W.groups(getWorkspace().root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === 'versions');
  if (existing && where === 'current') {
    setWorkspace((ws) => W.activate(path ? W.updateTab(ws, existing.t.id, { path }) : ws, existing.g.id, existing.t.id));
    return;
  }
  setWorkspace((ws) => W.open(ws, { type: 'versions', path }, placeWhere(where)));
}
/** Recently deleted, the one bin both apps share (8.0 U13, views/BinView.tsx), in its own tab. */
export function openBin(): void {
  const existing = W.groups(getWorkspace().root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === 'bin');
  if (existing) {
    setWorkspace((ws) => W.activate(ws, existing.g.id, existing.t.id));
    return;
  }
  setWorkspace((ws) => W.open(ws, { type: 'bin' }, placeWhere('current')));
}
/** Import (8.7 w4a, views/ImportView.tsx): outside stuff in — spreadsheets, Markdown files, folders of notes — in its own tab. */
export function openImport(where: W.Where = 'current'): void {
  const existing = W.groups(getWorkspace().root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === 'import');
  if (existing && where === 'current') {
    setWorkspace((ws) => W.activate(ws, existing.g.id, existing.t.id));
    return;
  }
  setWorkspace((ws) => W.open(ws, { type: 'import' }, placeWhere(where)));
}
/** Bookmarks as a page in the main area, like every other place (sweep 3, 076: it replaced the left nav). */
export function openDashboards(where: W.Where = 'current'): void {
  const existing = W.groups(getWorkspace().root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === 'dashboards');
  if (existing && where === 'current') {
    setWorkspace((ws) => W.activate(ws, existing.g.id, existing.t.id));
    return;
  }
  setWorkspace((ws) => W.open(ws, { type: 'dashboards' }, placeWhere(where)));
}
export function openBookmarks(where: W.Where = 'current'): void {
  const existing = W.groups(getWorkspace().root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === 'bookmarks');
  if (existing && where === 'current') {
    setWorkspace((ws) => W.activate(ws, existing.g.id, existing.t.id));
    return;
  }
  setWorkspace((ws) => W.open(ws, { type: 'bookmarks' }, placeWhere(where)));
}
/* wave D */
/** The Highlights library, the Reading list and the Scanner (3.1 wave D): each one tab, focused when already open. */
function openWaveDPage(type: 'highlights' | 'reading' | 'scan' | 'stickies' | 'rules', where: W.Where): void {
  const existing = W.groups(getWorkspace().root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === type);
  if (existing && where === 'current') {
    setWorkspace((ws) => W.activate(ws, existing.g.id, existing.t.id));
    return;
  }
  setWorkspace((ws) => W.open(ws, { type }, placeWhere(where)));
}
export const openHighlights = (where: W.Where = 'current'): void => openWaveDPage('highlights', where);
export const openReading = (where: W.Where = 'current'): void => openWaveDPage('reading', where);
export const openScanner = (where: W.Where = 'current'): void => openWaveDPage('scan', where);
/** The notebooks, where they were left. */
export const openBinder = (where: W.Where = 'current'): void => void import('../desk/notebook/acts').then((m) => m.openNotebooks(where));
export const openStickies = (where: W.Where = 'current'): void => openWaveDPage('stickies', where);
export const openRules = (where: W.Where = 'current'): void => openWaveDPage('rules', where);
/* end wave D */

/** Files and pictures: the list, even if the brand kit was the last thing open on the page. */
export function openAssets(where: W.Where = 'current'): void {
  if (getAssets().section.kind === 'brand') setAssets({ section: { kind: 'all' } });
  const existing = W.groups(getWorkspace().root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === 'assets');
  if (existing && where === 'current') {
    setWorkspace((ws) => W.activate(ws, existing.g.id, existing.t.id));
    return;
  }
  setWorkspace((ws) => W.open(ws, { type: 'assets' }, placeWhere(where)));
}

/** Ctrl+G's centre for the active tab: a clean note id, or undefined for the whole vault. A person resolves
 *  through their card to their note (anyone without a note opens whole); a project workspace resolves to its
 *  project file (projectWorkspace imports this file, so it comes dynamically, only for its own tabs). */
async function resolveGraphFocus(active: W.TabState): Promise<string | undefined> {
  // projectWorkspace imports this file, so it comes dynamically, only for its own tabs.
  const projectInFolder = active.type === 'notebook' ? (await import('./projectWorkspace')).projectInFolder : () => null;
  const ask = mapCentreOf(active, { projectInFolder });
  if (typeof ask === 'string') return ask;
  if (ask) {
    const card = await api().life.people.card(ask.person).catch(() => null);
    return card && card.page ? card.path : undefined;
  }
  return undefined;
}

export async function openGraph(where: W.Where = 'current'): Promise<void> {
  // Opened from a page (Ctrl+G or the page's Graph, round 3): start centred on that page's note, not the whole
  // vault. Every tab shape resolves to a clean note id (9 Nov 2026: the tab path went verbatim, so a person
  // page centred on `person:person:…` - on nothing).
  const active = W.activeTab(getWorkspace());
  const focus = await resolveGraphFocus(active);
  const existing = W.groups(getWorkspace().root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === 'graph');
  if (existing && where === 'current') {
    setWorkspace((ws) => W.activate(focus ? W.updateTab(ws, existing.t.id, { path: focus }) : ws, existing.g.id, existing.t.id));
    return;
  }
  setWorkspace((ws) => W.open(ws, { type: 'graph', ...(focus ? { path: focus } : {}) }, placeWhere(where)));
}

/** A deep link's place (one product step 2, 8 Nov 2026): every bar place through one door, so the former host app's
 *  side bar and the window's own links open the same pages. A folder with Notes opens Notes already filtered. Step
 *  3 carries a new note through the same seam (the former host app's New menu). */
export function openPlace(place: string, folder = '', where: W.Where = 'current', fresh = false): void {
  const p = String(place || '').trim().toLowerCase();
  if (fresh) { void import('./noteTypes').then((m) => m.newNoteOfType('note', { ...(folder ? { folder } : {}), where, ask: false })); return; }
  if (p === 'today') return openToday(where);
  if (p === 'projects') return openProjects(where);
  if (p === 'tasks') return openTasks(where);
  if (p === 'team') return openTeam(undefined, where);
  if (p === 'graph') { void openGraph(where); return; }
  if (p === 'notes') { void import('./noteTypes').then((m) => m.openNotesFolder(folder, where)); return; }
  if (p === 'inbox') { void import('./life').then((m) => m.openInbox(where)); return; }
  if (p === 'people') { void import('./life').then((m) => m.openPeople(where)); return; }
  if (p === 'meetings') { void import('./life').then((m) => m.openMeetings(where)); return; }
}

/** Where a new note goes (Settings › Notes and files): the top, the active note's folder, or a chosen folder. */
export function newNoteFolder(explicit?: string): string {
  if (explicit !== undefined) return explicit;
  const p = prefs();
  if (p.newNotePlace === 'folder') return p.newNoteFolder;
  if (p.newNotePlace === 'current') return folderOf(activePath() ?? '');
  return '';
}

/** Notes opened to have their title typed straight away. */
const titleFocus = new Set<string>();
export function takeTitleFocus(path: string): boolean {
  return titleFocus.delete(path);
}
/** Whether a note was opened to have its title typed, without using it up: a render React throws away (a page part
 *  still loading suspends it) reads it again; takeTitleFocus uses it up once the page is shown. */
export function hasTitleFocus(path: string): boolean {
  return titleFocus.has(path);
}

/** Opens a note just made: one with no name yet starts at its name. */
export function openMade(path: string, name: string, where: W.Where): void {
  if (/^untitled/i.test(name)) titleFocus.add(path);
  openPath(path, { where });
}

export async function newNote(folder?: string, where: W.Where = 'current', content = '', base = 'Untitled'): Promise<string | null> {
  // A folder with a template of its own starts its notes from it.
  const into = newNoteFolder(folder);
  const from = !content && into ? templateFor(prefs().folderTemplates, into) : undefined;
  if (from) {
    holdKeys();
    try {
      const made = await (await import('./startFrom')).noteFrom(from, { folder: into, title: base, where });
      if (made || made === null) return made;
    } catch (err) {
      letGo();
      showError(err);
      return null;
    }
  }
  holdKeys();
  try {
    // A typed name past what a file keeps is fitted to leading words, said aloud (t207 pass 2: it cut silently).
    const fit = fitTypedName(base);
    const path = await api().files.create(newNoteFolder(folder), fit.name, '.md', content || paperStart(prefs().newPaper));
    if (fit.cut) toast('That name was shortened to fit.');
    // One with no name yet starts at its name; one already named, at its words.
    if (/^untitled/i.test(base)) titleFocus.add(path);
    openPath(path, { where: getWorkspace() && W.activeTab(getWorkspace()).type === 'empty' ? 'current' : where });
    handOver();
    void loadNotes();
    // A blank Untitled note starts by writing, from every door (5 Nov 2026, one rule): a home is
    // proposed once it has words, and closing it empty leaves nothing behind.
    if (!content && /^untitled/i.test(base)) void import('./noteTypes').then((m) => m.noteWriteFirst(path));
    return path;
  } catch (err) {
    letGo();
    showError(err);
    return null;
  }
}

/** A page under another, laid beside it: the new note names the one it sits under. In a folder whose notes are of a kind
 *  (meetings, people) it says it is only a note, or it would open as an empty meeting. */
export async function newPageUnder(path: string): Promise<string | null> {
  const [{ getNoteTypes }, { NOTE_TYPE, typeOfNote }] = await Promise.all([import('./noteTypes'), import('../../../shared/note-types')]);
  const folder = folderOf(path);
  const words = setNoteProp('', 'parent', getState().byPath.get(path)?.title ?? titleOf(path));
  const kind = typeOfNote({ path: folder ? `${folder}/Page.md` : 'Page.md' }, getNoteTypes(), prefs().templatesFolder);
  return newNote(folder, 'beside', kind && kind !== NOTE_TYPE ? setNoteProp(words, 'type', NOTE_TYPE) : words);
}

export async function newCanvas(folder?: string, where: W.Where = 'tab'): Promise<string | null> {
  try {
    const path = await api().files.create(newNoteFolder(folder), 'Untitled canvas', '.canvas', '{"nodes":[],"edges":[]}');
    openPath(path, { where: W.activeTab(getWorkspace()).type === 'empty' ? 'current' : where });
    return path;
  } catch (err) {
    showError(err);
    return null;
  }
}

/** A new drawing (src/shared/drawing.ts; 21 Oct 2026, gap G23): freehand, shapes, arrows and labels, in a .nvdraw file. */
export async function newDrawing(folder?: string, where: W.Where = 'tab'): Promise<string | null> {
  try {
    const path = await api().files.create(newNoteFolder(folder), 'Untitled drawing', '.nvdraw');
    openPath(path, { where: W.activeTab(getWorkspace()).type === 'empty' ? 'current' : where });
    void loadFiles();
    return path;
  } catch (err) {
    showError(err);
    return null;
  }
}

/** A Markdown file from outside the vault in a tab of its own (src/main/loose-files.ts; 21 Oct 2026, gap G26): the tab
 *  showing it comes forward when there is one. A file that is in the vault opens as its note. */
export function openLoose(opened: { kind: 'loose'; file: { path: string } } | { kind: 'vault'; rel: string }, where: W.Where = 'tab'): void {
  if (opened.kind === 'vault') return openPath(opened.rel, { where, reuse: true });
  const existing = W.revealExisting(getWorkspace(), opened.file.path, 'loose');
  if (existing) return setWorkspace(existing);
  setWorkspace((ws) => W.open(ws, { type: 'loose', path: opened.file.path }, W.activeTab(ws).type === 'empty' ? 'current' : where));
}

/** Open a file…: Markdown files from anywhere on this PC. */
export async function pickLooseFiles(): Promise<void> {
  try {
    for (const opened of await api().loose.pick()) openLoose(opened);
  } catch (err) {
    showError(err);
  }
}

export async function newFolder(parent: string): Promise<string | null> {
  try {
    const path = await api().files.createFolder(parent, 'New folder');
    await loadFiles();
    return path;
  } catch (err) {
    showError(err);
    return null;
  }
}

/** Opens a [[link]]: the note or file it names; a near match by name when the case differs; or a new note when
 *  nothing matches (9.2 uplift F65: "harbour" opens "Harbour", never a silent second note). */
export async function openLink(target: string, from: string | undefined, where: W.Where = 'current'): Promise<void> {
  // A locked link to a secret (Wave 4): its card, never a note.
  if (/^secret:/i.test(target.trim())) {
    void import('../components/SecretLink').then((m) => m.showSecret(target.trim().slice(7)));
    return;
  }
  const hash = target.indexOf('#');
  const name = (hash >= 0 ? target.slice(0, hash) : target).trim();
  const heading = hash >= 0 ? target.slice(hash + 1).replace(/^\^/, '').trim() : undefined;
  try {
    if (!name) {
      if (from) openPath(from, { where, heading });
      return;
    }
    let path = await api().files.resolve(name, from);
    // A moment of a meeting's recording (the recorder's "12:03" beside a decision): played from there.
    const moment = path && /\.(m4a|weba|webm|mp3|wav|ogg|oga|aac|flac)$/i.test(path) ? momentOf(heading) : null;
    if (path && moment !== null) {
      if (!playAt(path, moment)) openPath(path, { where });
      return;
    }
    if (!path) {
      if (/\.[a-z0-9]{2,5}$/i.test(name) && !/\.md$/i.test(name)) {
        toast(`“${name}” isn’t among your notes.`);
        return;
      }
      // A near match by name (the case differs, or the link shortened it): open it — or pick, when several.
      const near = getState().notes.filter((n) => n.title.toLowerCase() === name.toLowerCase());
      if (near.length === 1) {
        toast(`Opened “${near[0].title}”.`);
        openPath(near[0].path, { where, heading });
        return;
      }
      if (near.length > 1) {
        const { pickFile } = await import('../components/Pickers');
        const chose = await pickFile(`“${name}” names ${plural(near.length, 'note')}. Which one?`, near.map((n) => n.path), (p) => getState().byPath.get(p)?.title ?? titleOf(p));
        if (chose) openPath(chose, { where, heading });
        return;
      }
      // A Systems record folded into a list still opens from its link (before a new note is made for the name).
      const row = await workCall<string | null>('systems', 'resolve-row', name).catch(() => null);
      if (row) {
        openPath(row, { where });
        return;
      }
      const folder = name.includes('/') ? '' : newNoteFolder();
      path = await api().files.create(folder ? `${folder}/${folderOf(name)}`.replace(/\/$/, '') : folderOf(name), nameOf(name).replace(/\.md$/i, ''), '.md', '');
      void loadNotes();
    }
    // A link to a view's form (8.8, [[Views/Bakes.view.json#form]]): the view opens, with its form over it.
    if (heading?.toLowerCase() === 'form' && path) {
      const { isViewPath } = await import('../../../shared/views');
      if (isViewPath(path)) {
        openPath(path, { where });
        void import('../views/saved/FormDialog').then((m) => m.openFormDialog({ viewPath: path! }));
        return;
      }
    }
    openPath(path, { where, heading });
  } catch (err) {
    showError(err);
  }
}

/**
 * Renames or moves a note, file or folder. Links to it are brought up to date (asking first when Settings say so), and
 * open tabs, bookmarks and unsaved changes follow it.
 */
export async function movePath(from: string, to: string): Promise<string | null> {
  if (!to || to === from) return from;
  // A private note is renamed inside the encrypted store (its name is private too; nothing links to it).
  if (isPrivatePath(from)) {
    try {
      await docs.flush(from);
      const next = await docs.moving(from, async () => {
        const name = await api().private.rename(from, to);
        await docs.renamed(from, name);
        noteMoved(from, name);
        setWorkspace((ws) => W.renamed(ws, from, name));
        return name;
      });
      const { reloadPrivateList } = await import('./private');
      await reloadPrivateList();
      return next;
    } catch (err) {
      showError(err);
      return null;
    }
  }
  try {
    await docs.settle();
    let update = prefs().linkUpdate !== 'never';
    if (prefs().linkUpdate === 'ask') {
      const { links, notes } = await api().files.linksInto(from);
      if (links) {
        const answer = await choose(
          'Update links?',
          [
            { id: 'no', label: 'Don’t update' },
            { id: 'yes', label: `Update ${links === 1 ? 'the link' : `${links} links`}`, primary: true },
          ],
          `${links === 1 ? 'One link' : `${links} links`} in ${notes === 1 ? 'one note' : `${notes} notes`} point here.`,
        );
        if (answer === null) return null;
        update = answer === 'yes';
      }
    }
    // Its comments are kept beside the notes under its path, so they go with it.
    const comments = await import('./comments');
    const result = await docs.moving(from, async () => {
      const moved = await api().files.move(from, to, update);
      await comments.commentsMoved(from, moved.path).catch(() => undefined);
      await docs.renamed(from, moved.path);
      noteMoved(from, moved.path);
      setWorkspace((ws) => W.renamed(ws, from, moved.path));
      return moved;
    });
    bookmarksRenamed(from, result.path);
    // A PDF's highlights note goes with it, so its highlights stay its own (views/pdf; 19 Oct 2026, 5.0.0).
    const notePath = /\.pdf$/i.test(from) && /\.pdf$/i.test(result.path) ? sidecarPathFor(from) : null;
    if (notePath && getState().byPath.has(notePath)) {
      const moved = await api().files.move(notePath, sidecarPathFor(result.path), update).catch(() => null);
      if (moved) {
        await docs.renamed(notePath, moved.path);
        setWorkspace((ws) => W.renamed(ws, notePath, moved.path));
        bookmarksRenamed(notePath, moved.path);
      }
    }
    await Promise.all([loadNotes(), loadFiles()]);
    if (result.linksUpdated) toast(`Updated ${result.linksUpdated === 1 ? 'one link' : `${result.linksUpdated} links`} in ${result.notesUpdated === 1 ? 'one note' : `${result.notesUpdated} notes`}.`);
    return result.path;
  } catch (err) {
    showError(err);
    return null;
  }
}

/** Renames in place: the same folder, a new name (the extension kept unless typed). A name ending in a dot or a
 *  space loses it (Windows strips those, which broke a meeting's recording, r2 Nov 2026); nothing left means no rename. */
export async function renamePath(path: string, newName: string): Promise<string | null> {
  const clean = stripTrailingDots(newName.trim().replace(/[\\/]/g, '-'));
  if (!clean) return null;
  const isFolder = getState().folders.includes(path);
  const ext = isFolder ? '' : (/\.view\.json$/i.exec(nameOf(path))?.[0] ?? /\.[^./]+$/.exec(nameOf(path))?.[0] ?? '');
  const withExt = isFolder || /\.[a-z0-9]{1,8}$/i.test(clean) && clean.toLowerCase().endsWith(ext.toLowerCase()) ? clean : clean + ext;
  const dest = folderOf(path) ? `${folderOf(path)}/${withExt}` : withExt;
  return movePath(path, dest);
}

export async function askRename(path: string): Promise<void> {
  const isFolder = getState().folders.includes(path);
  const name = isFolder ? nameOf(path) : titleOf(path);
  const answer = await prompt(isFolder ? 'Rename folder' : 'Rename', { value: name, ok: 'Rename' });
  if (answer) await renamePath(path, answer);
}

export async function askMove(path: string): Promise<void> {
  const { folders } = getState();
  const { pickFolder } = await import('../components/Pickers');
  const folder = await pickFolder(folders, path);
  if (folder === null) return;
  await movePath(path, folder ? `${folder}/${nameOf(path)}` : nameOf(path));
}

export async function trashPath(path: string, opts: { quiet?: boolean; /** Made a moment ago and taken back with Undo: nothing to ask. */ sure?: boolean } = {}): Promise<boolean> {
  if (isPrivatePath(path)) {
    if (prefs().confirmDelete && !(await confirm(`Delete “${titleOf(path)}”?`, { message: 'It goes to Recently deleted still encrypted: only your private notes can open it.', ok: 'Delete', danger: true }))) return false;
    try {
      await api().private.remove(path);
      docs.forget(path);
      noteRemoved(path);
      setWorkspace((ws) => W.removed(ws, (p) => p !== path));
      const { reloadPrivateList } = await import('./private');
      await reloadPrivateList();
      return true;
    } catch (err) {
      showError(err);
      return false;
    }
  }
  const isFolder = getState().folders.includes(path);
  // Easy delete (5.2.0): a note, canvas or view goes at once with Undo on the message; a folder or another file still
  // asks first when Ask before deleting is on. Everything goes to Recently deleted (the vault's own Bin, 30 days), and
  // Undo restores it from there, its Files with it. The kept copy is what the person sees (W5-4): unsaved words in the
  // open note first, the disk second.
  const kept = !isFolder && /\.(md|canvas|json|txt|csv)$/i.test(path) ? (docs.text(path) ?? (await api().files.readText(path).catch(() => null))) : null;
  try {
    if (!opts.sure && prefs().confirmDelete && (isFolder || kept === null || kept.length >= 5_000_000)) {
      const inside = isFolder ? getState().files.filter((f) => f.rel.startsWith(`${path}/`)).length : 0;
      const { links } = await api().files.linksInto(path).catch(() => ({ links: 0, notes: 0 }));
      const words = [
        isFolder ? (inside ? `The folder and the ${inside === 1 ? 'file' : `${inside} files`} in it go to Recently deleted, where they stay for 30 days.` : 'The folder goes to Recently deleted, where it stays for 30 days.') : 'It goes to Recently deleted, where it stays for 30 days.',
        links ? `${links === 1 ? 'One link points' : `${links} links point`} here and will stop working.` : '',
      ].filter(Boolean).join(' ');
      const ok = await confirm(`Delete “${isFolder ? nameOf(path) : titleOf(path)}”?`, { message: words, ok: 'Delete', danger: true });
      if (!ok) return false;
    }
    // Saved first, let go only once it is gone (20 Nov 2026 audit): forgetting before the delete meant a delete that
    // failed left the open tab saving nothing, and a folder's open notes were never saved or let go at all.
    await docs.flushUnder(path);
    const binId = await api().files.trash(path);
    docs.forgetUnder(path);
    noteRemoved(path);
    const gone = (p: string) => p === path || p.startsWith(`${path}/`);
    setWorkspace((ws) => W.removed(ws, (p) => !gone(p)));
    await Promise.all([loadNotes(), loadFiles()]);
    const title = isFolder ? nameOf(path) : titleOf(path);
    // Quiet (Nov 2026 break): an empty write-first note closed says nothing — there is nothing to undo.
    // 3.2: the message names where it went, beside its Undo, and stays long enough to use it.
    if (!opts.quiet) toast(isFolder ? `Moved the folder “${title}” to Recently deleted.` : `Moved “${title}” to Recently deleted.`, { label: 'Undo', run: () => void bringBack(path, kept, title, binId) }, 9000);
    return true;
  } catch (err) {
    showError(err);
    return false;
  }
}

/** Several notes at once (a module table's selected rows, 26 Oct 2026 uplift): each to Recently deleted, one message
 *  with one Undo that restores every one of them from there. Private notes and folders go one at a time through trashPath.
 *  One bulk-delete contract (9.2 uplift F66): failures are excluded from the count with their own words, tabs of
 *  failed paths stay open, and Undo says exactly what came back. */
export async function trashPaths(paths: string[]): Promise<number> {
  const plain = paths.filter((p) => !isPrivatePath(p) && !getState().folders.includes(p));
  const kept: [string, string | null, string][] = [];
  const trashed: string[] = [];
  const failed: string[] = [];
  for (const p of plain) {
    const text = /\.(md|canvas|json|txt|csv)$/i.test(p) ? (docs.text(p) ?? (await api().files.readText(p).catch(() => null))) : null;
    try {
      await docs.flush(p);
      const binId = await api().files.trash(p);
      docs.forget(p);
      noteRemoved(p);
      trashed.push(p);
      kept.push([p, text, binId]);
    } catch {
      failed.push(p);
    }
  }
  const gone = new Set(trashed);
  setWorkspace((ws) => W.removed(ws, (p) => !gone.has(p)));
  await Promise.all([loadNotes(), loadFiles()]);
  for (const p of paths.filter((x) => !plain.includes(x))) await trashPath(p);
  if (trashed.length || failed.length) {
    const said = trashed.length ? (trashed.length === 1 ? `Moved “${titleOf(trashed[0])}” to Recently deleted.` : `Moved ${trashed.length} things to Recently deleted.`) : '';
    const sorry = failed.length ? ` ${failed.length === 1 ? `“${titleOf(failed[0])}”` : `${failed.length} things`} couldn't be deleted.` : '';
    const undo = !kept.length
      ? undefined
      : {
          label: 'Undo',
          run: () => void bringBackMany(kept, trashed.length),
        };
    toast(`${said}${sorry}`, undo, 9000);
  }
  return trashed.length;
}

/** Undo on a delete's message: restored from Recently deleted (its Files with it); unsaved words the person saw kept over it. */
async function bringBack(path: string, kept: string | null, title: string, binId: string): Promise<void> {
  try {
    const at = await restoreFromBin(path, kept, binId);
    await Promise.all([loadNotes(), loadFiles()]);
    toast(`“${title}” is back${at.named ? `, and named in ${plural(at.named, 'note')} again` : ''}.`, { label: 'Open', run: () => openPath(at.path) });
  } catch (err) {
    // Already back (restored from Recently deleted meanwhile): said, not an error. Otherwise the words still come back.
    const there = await api().files.readText(path).catch(() => null);
    if (there !== null) {
      await Promise.all([loadNotes(), loadFiles()]);
      toast(`“${title}” is already back.`, { label: 'Open', run: () => openPath(path) });
      return;
    }
    if (kept !== null) {
      try {
        await api().files.writeText(path, kept);
        await Promise.all([loadNotes(), loadFiles()]);
        toast(`“${title}” is back.`, { label: 'Open', run: () => openPath(path) });
        return;
      } catch {
        // The first error says it.
      }
    }
    showError(err);
  }
}

/** One thing back from Recently deleted by its Bin id (beside it when something took its place). Returns where it came back. */
export async function restoreBinItem(binId: string, path: string): Promise<string> {
  return (await fromBin(binId, path)).path;
}
/** The same, and how many notes name it again. */
async function fromBin(binId: string, path: string): Promise<{ path: string; named: number }> {
  const r = (await api().bin.call({ action: 'restore', id: binId, type: 'vault' })) as { restored?: string; namedAgain?: number } | null;
  return { path: typeof r?.restored === 'string' && r.restored ? r.restored : path, named: r?.namedAgain ?? 0 };
}

/** One deleted thing restored from Recently deleted by its Bin id (beside it when something took its place); unsaved
 *  words kept over the restored note. Returns where it came back. */
async function restoreFromBin(path: string, kept: string | null, binId: string): Promise<{ path: string; named: number }> {
  const at = await fromBin(binId, path);
  if (kept !== null) {
    const back = await api().files.readText(at.path).catch(() => null);
    if (back !== null && back !== kept) await api().files.writeText(at.path, kept);
  }
  return at;
}

/** Undo on a bulk delete's message: each restored from Recently deleted, saying exactly what came back. */
async function bringBackMany(kept: [string, string | null, string][], trashed: number): Promise<void> {
  let back = 0;
  for (const [p, text, binId] of kept) {
    try {
      await restoreFromBin(p, text, binId);
      back++;
    } catch {
      // Already back (restored from Recently deleted meanwhile): counted, as one delete's Undo says.
      const there = await api().files.readText(p).catch(() => null);
      if (there !== null) back++;
    }
  }
  await Promise.all([loadNotes(), loadFiles()]);
  toast(back === trashed ? `${back === 1 ? 'It is' : `All ${back} are`} back.` : `Brought back ${back} of ${trashed}; the rest are in Recently deleted.`);
}

export async function duplicatePath(path: string): Promise<void> {
  try {
    await docs.settle();
    const copy = await api().files.duplicate(path);
    await Promise.all([loadNotes(), loadFiles()]);
    if (!getState().folders.includes(copy)) openPath(copy);
  } catch (err) {
    showError(err);
  }
}

export async function openDaily(): Promise<void> {
  try {
    const path = await api().daily.open();
    await loadNotes();
    openPath(path, { reuse: true });
  } catch (err) {
    showError(err);
  }
}

/** A week, month or year note (3.1, 9 Dec 2026): the one the day is in (today when none is given), made the first time. */
export async function openPeriod(period: 'week' | 'month' | 'year', iso?: string): Promise<void> {
  try {
    const path = await api().daily.period(period, iso);
    await loadNotes();
    openPath(path, { reuse: true });
  } catch (err) {
    showError(err);
  }
}

/** Another day's note, days from today (Yesterday and Tomorrow on a daily note): made from the template when
 *  missing, as today's. */
export async function openDailyOffset(days: number): Promise<void> {
  try {
    const iso = offsetIsoDay(isoDay(new Date()), days);
    const path = await api().daily.open(iso);
    await loadNotes();
    openPath(path, { reuse: true });
  } catch (err) {
    showError(err);
  }
}

export function openRandom(): void {
  const notes = getState().notes;
  if (!notes.length) return;
  const current = activePath();
  const pool = notes.length > 1 ? notes.filter((n) => n.path !== current) : notes;
  openPath(pool[Math.floor(Math.random() * pool.length)].path);
}

/** A note named by the date and time (for quick capture), in the new-note folder. */
export async function uniqueNote(): Promise<void> {
  await newNote(undefined, 'current', '', formatDate('YYYYMMDDHHmmss'));
}

export async function revealInSystem(path: string): Promise<void> {
  try {
    await api().files.reveal(path);
  } catch (err) {
    showError(err);
  }
}

export async function openInDefaultApp(path: string): Promise<void> {
  try {
    await api().files.openDefault(path);
  } catch (err) {
    showError(err);
  }
}

export async function copyPath(path: string, absolute = false): Promise<void> {
  try {
    await navigator.clipboard.writeText(absolute ? await api().files.absolute(path) : path);
    toast('Copied.');
  } catch (err) {
    showError(err);
  }
}

/** Puts a file in the file list into view (its folders opened). */
let revealFileHandler: ((path: string) => void) | null = null;
export function onRevealInExplorer(fn: ((path: string) => void) | null): void {
  revealFileHandler = fn;
}
export function revealInExplorer(path: string): void {
  // In the former host app's window the file list is gone (one product step 2): the folder opens in
  // Notes instead.
  if (inVaultView()) { void import('./noteTypes').then((m) => m.openNotesFolder(path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')); return; }
  showSide('left', 'files');
  setTimeout(() => revealFileHandler?.(path), 30);
}
