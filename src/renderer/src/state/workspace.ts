// The desk: sheets lying side by side, left to right, in the order they were opened. Opening something lays it to the
// right of the sheet it was opened from and takes away what lay there before, unless it was kept. Every change is a pure
// function from one desk to the next, so a desk can be saved per vault and laid out again as it was.
//
// The words in the code are older than the desk: a "tab" is a sheet, and all of them live in one "group". A saved
// layout from before 7.0 may still hold several groups; restore() gathers them into one.
// (The pageScroll arm/disarm calls are the one exception to pure: a hint for this session only, never saved.)

import type { ViewMode } from '../../../shared/prefs';
import { isPrivatePath } from '../../../shared/private';
import { armRestore, disarmRestore } from './pageScroll';
import { tabTarget, tabTargetEqual } from './tabSync';

// 'type': a note type's page (state/noteTypes.ts), its path "type:<id>" (never a file).
// 'notebook': a folder as a notebook (desk/sheets/Notebook.tsx; 21 Oct 2026), its path "notebook:<folder>".
export type ViewType = 'note' | 'canvas' | 'view' | 'media' | 'graph' | 'today' | 'home' | 'projects' | 'templates' | 'bin' | 'private' | 'assets' | 'review' | 'timeline' | 'tasks' | 'team' | 'type' | 'notebook' | 'records' | 'drawing' | 'loose' | 'area' | 'inbox' | 'people' | 'secrets' | 'locked' | 'module' | 'meetings' | 'dashboards' | 'bookmarks' | 'import' | 'settings' | 'versions' | 'abilities' | 'changes' | 'tidy' | 'shared-spaces' | 'shared-space' | 'project-file' | 'tag' | 'empty' /* wave D */ | 'highlights' | 'reading' | 'scan' | 'binder' | 'stickies' | 'rules' | 'ask' | 'index' | 'find' | 'look' | 'design' | 'arrange' /* version 10 */ | 'rewind' | 'gone-by' | 'trial' | 'put-down' | 'blocks' | 'new' | 'ahead' | 'head' | 'away' | 'seen' | 'will' | 'margins' | 'beside';
// 'area': an area of life's page (views/AreaPage.tsx; Wave 4), its path "area:<id>#<kind>"; 'inbox': the Inbox
// (desk/sheets/Inbox.tsx); 'people': People and Organisations (desk/sheets/People.tsx); 'module': a life module's page
// (Wave 5; views/modules/registry.ts), its path "module:<id>#<part>".
// 'ask': the conversation (desk/sheets/Ask.tsx); 'index': everything Ironleaf does, A to Z (desk/sheets/Index.tsx).
// 'look': how the window is dressed (desk/sheets/Look.tsx); 'design': a note laid out to hand over (desk/sheets/Design.tsx),
// its path "design:<note>" once one is chosen; 'arrange': a note taken apart (desk/sheets/Arrange.tsx), "arrange:<note>".
// 'records': a view over the whole vault's records (views/RecordsView.tsx; 24 Oct 2026), its path "records:<view file>".
// 'drawing': a .nvdraw file (src/shared/drawing.ts); 'loose': a Markdown file from outside the vault, its path the whole
// path on this PC (src/main/loose-files.ts). Both 21 Oct 2026 (gaps G23, G26).
// 'tag': a tag's page (desk/sheets/Tag.tsx; 3.1 links, 9 Dec 2026), its path "tag:<name>".
// 'beside': two notes with only what differs showing (desk/sheets/Beside.tsx), its path both of theirs with a line break between.
// 'project-file': a file in a project's folder on this PC or a remote computer (views/FolderFileView.tsx; t239, 12 Nov
// 2026), its path "<project>\n<rel>" (a file name never holds a newline, as fileHitsSection's keys already rely on).
/** home: the calm left side (Today, Search, your notes by kind, More); files: the folder tree and the sections, as the
 *  Files panel; search as before. Bookmarks are a page (9.2 uplift F105), never a panel. */
export type LeftPanel = 'home' | 'files' | 'search';
export type RightPanel = 'backlinks' | 'outgoing' | 'outline' | 'tags' | 'local-graph' | 'related' | 'chat' | 'autolink';

export interface TabNavParams {
  line?: number;
  endLine?: number;
  heading?: string;
  nodeId?: string;
  threadId?: string;
  date?: string;
  filter?: string;
  projectTab?: string;
  nonce?: number;
}

export interface TabState {
  id: string;
  type: ViewType;
  path?: string;
  mode?: ViewMode;
  /** Pinned: it stays on the desk when a new trail starts, and always lies at the left. */
  pinned?: boolean;
  /** The sheet this one was opened from (closing it goes back there). */
  from?: string;
  /** Laid down beside on purpose (Ctrl+click): a plain click in the sheet before it does not take it away. */
  kept?: boolean;
  /** The sheet this one was asked for beside (Ctrl+click, “Open beside”): the two lie open together. */
  by?: string;
  /** The page's own tab (a project's Overview, Key dates…): in history, so Back returns to the tab it was on. */
  section?: string;
  /** Pane-scoped transient navigation parameters (target line, canvas card, comment thread, date, filter). */
  navParams?: TabNavParams;
  /** Earlier and later places in this tab (for Back and Forward). */
  back: Place[];
  forward: Place[];
}

export interface Place {
  type: ViewType;
  path?: string;
  /** How it showed (a project's page, a note's Reading): Back returns to the same view, never its default. */
  mode?: ViewMode;
  /** The page's own tab showing then (t255, 13 Nov 2026: the tab is in the page's history). */
  section?: string;
  /** Pane-scoped navigation parameters forwarded when opening this place. */
  navParams?: TabNavParams;
}

export interface Group {
  kind: 'group';
  id: string;
  tabs: TabState[];
  active: string;
}

export interface Split {
  kind: 'split';
  id: string;
  /** row: side by side; column: one above another. */
  dir: 'row' | 'column';
  children: PaneNode[];
  /** Each child's share of the space (they add up to 1). */
  sizes: number[];
}

export type PaneNode = Group | Split;

export interface Workspace {
  root: PaneNode;
  activeGroup: string;
  /** rail: the left side is folded to its icon rail (8.7 wave 1); width is kept for unfolding. */
  left: { open: boolean; width: number; panel: LeftPanel; rail?: boolean };
  right: { open: boolean; width: number; panel: RightPanel };
  /** Tabs closed lately, newest first (Reopen closed tab). */
  closed: TabState[];
  /** Files opened lately, newest first (the quick switcher lists them first). */
  recent: string[];
  /** The calm shell's one-time change has been made to this layout (see CALM and restore). */
  calm?: number;
  /** Counts each time something is opened, closed or started afresh: the desk before it goes into Back (state/layout.ts). */
  nav?: number;
}

/** Stamped on a saved layout by the desk (7.0). A layout without it came from the tabs before: only the page in front and
 *  the pinned ones are laid out, and the rest wait in Reopen closed. */
export const CALM = 2;

/**
 * Where something opens: `current` lays it over the sheet in front, which folds to its edge, in place of what was opened
 * from there before; `tab` does too and keeps that; `fresh` starts a new trail (the pinned sheets stay). `beside` (`right`
 * and `down`, from before the desk) is the one way two lie open together, so only somebody asking for it says it. `turn`
 * turns the sheet in front to it, as the pages of a notebook turn; `instead` does so with no way back, for a place that
 * only led there.
 */
export type Where = 'current' | 'fresh' | 'tab' | 'right' | 'down' | 'beside' | 'turn' | 'instead';

let counter = 0;
export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`;

export function emptyTab(): TabState {
  return { id: newId('t'), type: 'empty', back: [], forward: [] };
}

export function newGroup(tab: TabState = emptyTab()): Group {
  return { kind: 'group', id: newId('g'), tabs: [tab], active: tab.id };
}

export function defaultWorkspace(): Workspace {
  const group = newGroup({ ...emptyTab(), type: 'today' });
  return {
    root: group,
    activeGroup: group.id,
    left: { open: true, width: 240, panel: 'home' },
    right: { open: false, width: 380, panel: 'chat' },
    closed: [],
    recent: [],
    calm: CALM,
  };
}

export function typeOf(path: string): ViewType {
  if (/\.md$/i.test(path)) return 'note';
  if (/\.canvas$/i.test(path)) return 'canvas';
  if (/\.nvdraw$/i.test(path)) return 'drawing';
  if (/\.(?:view\.json|base)$/i.test(path)) return 'view';
  return 'media';
}

export function groups(node: PaneNode): Group[] {
  return node.kind === 'group' ? [node] : node.children.flatMap(groups);
}

export function findGroup(ws: Workspace, id: string): Group | undefined {
  return groups(ws.root).find((g) => g.id === id);
}

export function activeGroup(ws: Workspace): Group {
  return findGroup(ws, ws.activeGroup) ?? groups(ws.root)[0];
}

export function activeTab(ws: Workspace): TabState {
  const g = activeGroup(ws);
  return g.tabs.find((t) => t.id === g.active) ?? g.tabs[0];
}

export function findTab(ws: Workspace, tabId: string): { group: Group; tab: TabState } | undefined {
  for (const group of groups(ws.root)) {
    const tab = group.tabs.find((t) => t.id === tabId);
    if (tab) return { group, tab };
  }
  return undefined;
}

/** A copy of the tree with one group replaced (or removed, when `next` is null), splits tidied after. */
function replaceGroup(node: PaneNode, id: string, next: PaneNode | null): PaneNode | null {
  if (node.kind === 'group') return node.id === id ? next : node;
  const children: PaneNode[] = [];
  const sizes: number[] = [];
  node.children.forEach((child, i) => {
    const replaced = replaceGroup(child, id, next);
    if (replaced) {
      children.push(replaced);
      sizes.push(node.sizes[i] ?? 1 / node.children.length);
    }
  });
  if (!children.length) return null;
  if (children.length === 1) return children[0];
  const total = sizes.reduce((a, b) => a + b, 0) || 1;
  return { ...node, children, sizes: sizes.map((s) => s / total) };
}

function setGroup(ws: Workspace, group: Group): Workspace {
  return { ...ws, root: replaceGroup(ws.root, group.id, group) ?? group };
}

function placeOf(tab: TabState): Place {
  return { type: tab.type, path: tab.path, ...(tab.mode ? { mode: tab.mode } : {}), ...(tab.section ? { section: tab.section } : {}) };
}

/** Shows a file (or the graph, or nothing) in a tab, keeping where it was for Back. */
function showIn(tab: TabState, place: Place, mode?: ViewMode): TabState {
  // The same page asked at another of its own tabs (a link naming a tab): that tab, kept for Back.
  if (tab.type === place.type && tab.path === place.path) {
    if (place.section !== undefined && place.section !== tab.section) {
      return {
        ...tab,
        mode: mode ?? tab.mode,
        section: place.section,
        ...(place.navParams !== undefined ? { navParams: place.navParams } : {}),
        back: [...tab.back, placeOf(tab)].slice(-50),
        forward: [],
      };
    }
    if (place.navParams !== undefined) return { ...tab, ...(mode ? { mode } : {}), navParams: place.navParams };
    return mode ? { ...tab, mode } : tab;
  }
  const back = tab.type === 'empty' ? tab.back : [...tab.back, placeOf(tab)].slice(-50);
  return {
    ...tab,
    type: place.type,
    path: place.path,
    mode: mode ?? (place.type === tab.type ? tab.mode : undefined),
    section: place.section,
    navParams: place.navParams,
    back,
    forward: [],
  };
}

/** One of the page's own tabs opened (t255, 13 Nov 2026): in history when the person chose it, so Back
 *  returns to the tab they were on; a reveal landing with its open pushes nothing, so Back returns past it. */
export function setTabSection(ws: Workspace, tabId: string, section: string | undefined, push = true): Workspace {
  const found = findTab(ws, tabId);
  if (!found || found.tab.section === section) return ws;
  if (!push) return updateTab(ws, tabId, { section });
  return moved(updateTab(ws, tabId, { section, back: [...found.tab.back, placeOf(found.tab)].slice(-50), forward: [] }));
}

/** Sets pane-scoped navigation parameters on a tab without affecting other panes or tab history. */
export function setTabNavParams(ws: Workspace, tabId: string, navParams: TabNavParams | undefined): Workspace {
  const found = findTab(ws, tabId);
  if (!found) return ws;
  return updateTab(ws, tabId, { navParams });
}

/** One row of sheets: a layout from before the desk could hold several groups, and all of them come together here. */
export function onePane(ws: Workspace): Workspace {
  const all = groups(ws.root);
  if (all.length <= 1) return ws;
  const kept = all.find((g) => g.id === ws.activeGroup) ?? all[0];
  const root: PaneNode = { ...kept, tabs: [...kept.tabs, ...all.filter((g) => g.id !== kept.id).flatMap((g) => g.tabs)] };
  return { ...ws, root, activeGroup: kept.id };
}

/** Pages that move about inside themselves (Settings from section to section, a pack from part to part): opening
 *  another part of the same one turns the page in place, with Back, rather than laying down a second copy. */
const ROOMS: ReadonlySet<ViewType> = new Set<ViewType>(['settings', 'area', 'records', 'meetings', 'type', 'versions', 'graph', 'notebook', 'binder', 'locked', 'projects', 'people', 'inbox', 'tasks', 'today', 'team', 'dashboards', 'import', 'templates']);

function turnsInPlace(here: TabState, place: Place): boolean {
  if (here.type === 'empty') return true;
  if (here.type !== place.type) return false;
  if (here.type === 'module') return (here.path ?? '').split('#')[0] === (place.path ?? '').split('#')[0];
  // A person's page is their own sheet, laid beside the list it was picked from.
  if (here.type === 'people') return !!here.path?.startsWith('person:') === !!place.path?.startsWith('person:') && !place.path?.startsWith('person:');
  return ROOMS.has(here.type);
}

/** Whether a sheet already shows this place (whatever part of it, or line, was asked for). */
export function shows(tab: Pick<TabState, 'type' | 'path'>, place: Pick<Place, 'type' | 'path'>): boolean {
  if (tab.type === 'empty') return false;
  if (tab.type === place.type && tab.path === place.path) return true;
  const want = tabTarget(place);
  // Two folders in the notes list are two places, though both are the list.
  return !!want && tab.type === place.type && tabTargetEqual(want, tabTarget(tab));
}

function sheetOf(place: Place, mode: ViewMode | undefined, extra: Partial<TabState>): TabState {
  return { ...emptyTab(), type: place.type, path: place.path, mode, ...(place.section ? { section: place.section } : {}), ...(place.navParams ? { navParams: place.navParams } : {}), ...extra };
}

/** A sheet already on the desk brought to the front, turned to the part, line or view asked for. */
function bringForward(ws: Workspace, group: Group, tab: TabState, place: Place, mode?: ViewMode): Workspace {
  let next = ws;
  if (mode !== undefined && tab.mode !== mode) next = updateTab(next, tab.id, { mode });
  if (place.section !== undefined && tab.section !== place.section) next = setTabSection(next, tab.id, place.section);
  if (place.navParams !== undefined) next = setTabNavParams(next, tab.id, place.navParams);
  return activate(next, group.id, tab.id);
}

/** The sheet that lies open with this one, because somebody asked for the two of them. */
export function pairOf<T extends Pick<TabState, 'id' | 'by'>>(tabs: readonly T[], id: string): T | undefined {
  const at = tabs.findIndex((t) => t.id === id);
  if (at < 0) return undefined;
  const [left, right] = [tabs[at - 1], tabs[at + 1]];
  return left && tabs[at].by === left.id ? left : right?.by === id ? right : undefined;
}

/** This sheet on its own again: the one that lay open with it folds to its edge. */
export function alone(ws: Workspace, tabId: string): Workspace {
  const group = findTab(ws, tabId)?.group;
  const other = group && pairOf(group.tabs, tabId);
  if (!group || !other) return ws;
  return setGroup(ws, { ...group, tabs: group.tabs.map((t) => ((t.id === tabId && t.by === other.id) || (t.id === other.id && t.by === tabId) ? { ...t, by: undefined } : t)) });
}

const moved = (ws: Workspace): Workspace => ({ ...ws, nav: (ws.nav ?? 0) + 1 });

export function open(ws: Workspace, place: Place, where: Where = 'current', mode?: ViewMode): Workspace {
  ws = onePane(ws);
  const group = activeGroup(ws);
  const here = group.tabs.find((t) => t.id === group.active) ?? group.tabs[0];

  // A new trail: what was pinned stays, everything else makes way (and is one step Back).
  if (where === 'fresh') {
    const kept = group.tabs.filter((t) => t.pinned);
    const same = group.tabs.find((t) => shows(t, place));
    if (same?.pinned) return bringForward(kept.length === group.tabs.length ? ws : moved(setGroup(ws, { ...group, tabs: kept, active: same.id })), findGroup(ws, group.id)!, same, place, mode);
    const alone = same && kept.length + 1 === group.tabs.length;
    if (alone) return bringForward(ws, group, same, place, mode);
    const sheet = same ? { ...same, from: undefined, kept: undefined, by: undefined, ...(mode ? { mode } : {}), ...(place.section !== undefined ? { section: place.section } : {}), ...(place.navParams ? { navParams: place.navParams } : {}) } : sheetOf(place, mode, {});
    if (!same) disarmRestore(sheet.id);
    return moved({ ...setGroup(ws, { ...group, tabs: [...kept, sheet], active: sheet.id }), activeGroup: group.id });
  }

  // Already on the desk: it comes forward, wherever it lies. Nothing is ever laid down twice.
  const asked = where === 'beside' || where === 'right' || where === 'down';
  const same = group.tabs.find((t) => t.id !== here?.id && shows(t, place));
  if (same && asked && here && here.type !== 'empty' && !same.pinned && !shows(here, place)) {
    // Asked for beside this one: it is moved next to it.
    const rest = group.tabs.filter((t) => t.id !== same.id);
    const to = rest.findIndex((t) => t.id === here.id) + 1;
    const next = { ...group, tabs: [...rest.slice(0, to), { ...same, kept: true, by: here.id }, ...rest.slice(to)] };
    return bringForward(setGroup(ws, next), next, same, place, mode);
  }
  if (same) return bringForward(ws, group, same, place, mode);

  // The page in front turning to another part of itself, or to the next page of its notebook.
  const turns = where === 'turn' || where === 'instead';
  if (here && (shows(here, place) || (!here.pinned && (turns || (where === 'current' && turnsInPlace(here, place)))))) {
    const next = showIn(here, place, mode);
    if (next === here) return ws;
    if (next.path !== here.path || next.type !== here.type) disarmRestore(here.id);
    const turned = setGroup(ws, { ...group, tabs: group.tabs.map((t) => (t.id === here.id ? next : t)) });
    return where !== 'instead' && (next.path !== here.path || next.type !== here.type || next.section !== here.section) ? moved(turned) : turned;
  }

  // The next sheet, laid to the right of this one.
  const at = here ? group.tabs.findIndex((t) => t.id === here.id) : -1;
  // Two lie open together once somebody has asked for two: what is opened from either then takes the other's place.
  const two = here && here.type !== 'empty' && (asked || !!pairOf(group.tabs, here.id));
  const sheet = sheetOf(place, mode, { ...(here ? { from: here.id } : {}), ...(where === 'current' ? {} : { kept: true }), ...(two ? { by: here.id } : {}) });
  const right = group.tabs.slice(at + 1);
  const tabs = [...group.tabs.slice(0, at + 1), sheet, ...(where === 'current' ? right.filter((t) => t.pinned || t.kept) : right)];
  return moved({ ...setGroup(ws, { ...group, tabs, active: sheet.id }), activeGroup: group.id });
}

/** Focuses a tab that already shows this file, anywhere; false when none does. */
export function revealExisting(ws: Workspace, path: string, type: ViewType = typeOf(path)): Workspace | null {
  ws = onePane(ws);
  for (const group of groups(ws.root)) {
    // Only a tab that shows that file itself (8.0.1, 29 Oct 2026): the Graph centred on a project carries the project's
    // path too, and Open came back to the Graph instead of opening the project.
    // A file from outside the vault is its own type (22 Nov 2026: a .md outside read as a note here, never matched its
    // loose tab, and every open of it made another tab).
    const tab = group.tabs.find((t) => t.path === path && t.type === type);
    if (tab) {
      // Back to an open tab (state/pageScroll.ts): it restores where the person was.
      armRestore(tab.id);
      return { ...setGroup(ws, { ...group, active: tab.id }), activeGroup: group.id };
    }
  }
  return null;
}

/** A file opened: first in the recent list. Only a real path is kept (t191: "Make the doc" in a window whose
 *  docs:create answered undefined opened a tab for it, and the undefined sat in the list until Today read
 *  `.includes` on it — the readers' input is guarded where it is made, as `restore` already does on load). */
export function noteOpened(ws: Workspace, path: string): Workspace {
  if (typeof path !== 'string' || !path) return ws;
  if (ws.recent[0] === path) return ws;
  return { ...ws, recent: [path, ...ws.recent.filter((p) => p !== path)].slice(0, 40) };
}

/** The sheet in front again, beside itself: the same note in two places, to read one part while writing another. */
export function twice(ws: Workspace): Workspace {
  const group = activeGroup(ws);
  const here = group.tabs.find((t) => t.id === group.active);
  if (!here || here.type === 'empty') return ws;
  const copy: TabState = { ...emptyTab(), type: here.type, path: here.path, mode: here.mode, section: here.section, from: here.id, kept: true, by: here.id };
  const at = group.tabs.findIndex((t) => t.id === here.id);
  return moved(setGroup(ws, { ...group, tabs: [...group.tabs.slice(0, at + 1), copy, ...group.tabs.slice(at + 1)], active: copy.id }));
}

export function activate(ws: Workspace, groupId: string, tabId?: string): Workspace {
  const group = findGroup(ws, groupId);
  if (!group) return ws;
  if (!tabId || group.active === tabId) return ws.activeGroup === groupId ? ws : { ...ws, activeGroup: groupId };
  // Another tab brought forward (state/pageScroll.ts): it restores where the person was.
  armRestore(tabId);
  return { ...setGroup(ws, { ...group, active: tabId }), activeGroup: groupId };
}

export function updateTab(ws: Workspace, tabId: string, patch: Partial<TabState>): Workspace {
  const found = findTab(ws, tabId);
  if (!found) return ws;
  return setGroup(ws, { ...found.group, tabs: found.group.tabs.map((t) => (t.id === tabId ? { ...t, ...patch } : t)) });
}

/** Takes a sheet off the desk. The one it was opened from comes forward, else its neighbour on the left. */
export function closeTab(ws: Workspace, tabId: string): Workspace {
  const found = findTab(ws, tabId);
  if (!found) return ws;
  const { group, tab } = found;
  const closed = tab.type === 'empty' ? ws.closed : [tab, ...ws.closed.filter((t) => t.path !== tab.path || t.type !== tab.type)].slice(0, 20);
  const tabs = group.tabs.filter((t) => t.id !== tabId);
  if (!tabs.length) {
    // A clear desk.
    if (tab.type === 'empty') return ws;
    const fresh = emptyTab();
    return moved({ ...setGroup(ws, { ...group, tabs: [fresh], active: fresh.id }), closed });
  }
  let active = group.active;
  if (active === tabId) {
    const at = group.tabs.findIndex((t) => t.id === tabId);
    active = (tabs.find((t) => t.id === tab.from) ?? tabs[at - 1] ?? tabs[at] ?? tabs[0]).id;
    armRestore(active);
  }
  return moved({ ...setGroup(ws, { ...group, tabs, active }), closed });
}

/** Pinned sheets lie at the left of the desk, in the order they were pinned; the rest of the trail follows. */
export function setPinned(ws: Workspace, tabId: string, on: boolean): Workspace {
  const found = findTab(ws, tabId);
  if (!found || !!found.tab.pinned === on) return ws;
  const tab: TabState = { ...found.tab, pinned: on ? true : undefined };
  const rest = found.group.tabs.filter((t) => t.id !== tabId);
  const pins = rest.filter((t) => t.pinned);
  const others = rest.filter((t) => !t.pinned);
  return setGroup(ws, { ...found.group, tabs: [...pins, tab, ...others] });
}

/** Closes every other tab in the group (pinned tabs stay). */
export function closeOthers(ws: Workspace, tabId: string): Workspace {
  const found = findTab(ws, tabId);
  if (!found) return ws;
  const gone = found.group.tabs.filter((t) => t.id !== tabId && !t.pinned);
  if (!gone.length) return ws;
  const closed = [...gone.filter((t) => t.type !== 'empty'), ...ws.closed].slice(0, 20);
  return moved({ ...setGroup(ws, { ...found.group, tabs: found.group.tabs.filter((t) => t.id === tabId || t.pinned), active: tabId }), closed });
}

export function reopenClosed(ws: Workspace): Workspace {
  const [tab, ...rest] = ws.closed;
  if (!tab) return ws;
  const group = activeGroup(ws);
  const reopened: TabState = { ...tab, id: newId('t'), kept: true, from: undefined };
  const at = group.tabs.findIndex((t) => t.id === group.active);
  const tabs = [...group.tabs.slice(0, at + 1).filter((t) => t.type !== 'empty'), reopened, ...group.tabs.slice(at + 1)];
  return moved({ ...setGroup(ws, { ...group, tabs, active: reopened.id }), closed: rest });
}


/** A file or folder moved or was renamed: tabs (and their history) follow it. */
export function renamed(ws: Workspace, from: string, to: string): Workspace {
  const moveFile = (p: string) => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p);
  // A notebook follows its folder ("notebook:<folder>"); a project's file follows its project ("<project>\n<rel>").
  const move = (p?: string) => {
    if (p === undefined) return p;
    if (p.startsWith('notebook:')) return `notebook:${moveFile(p.slice(9))}`;
    const nl = p.indexOf('\n');
    if (nl >= 0) return `${moveFile(p.slice(0, nl))}${p.slice(nl)}`;
    return moveFile(p);
  };
  const fixPlace = (pl: Place): Place => ({ ...pl, path: move(pl.path) });
  const walk = (node: PaneNode): PaneNode =>
    node.kind === 'group'
      ? { ...node, tabs: node.tabs.map((t) => ({ ...t, path: move(t.path), back: t.back.map(fixPlace), forward: t.forward.map(fixPlace) })) }
      : { ...node, children: node.children.map(walk) };
  return { ...ws, root: walk(ws.root), closed: ws.closed.map((t) => ({ ...t, path: move(t.path) })), recent: ws.recent.map((p) => move(p) ?? p) };
}

/** Files that are gone: tabs showing them show nothing (their history keeps the rest). */
/** The tabs whose `path` is a file in the vault (a note, a board, a view, a picture or PDF, a drawing, a private note,
 *  a note's earlier versions), and the Templates page opened from a project note. */
const FILE_TABS: ReadonlySet<ViewType> = new Set<ViewType>(['note', 'canvas', 'view', 'media', 'drawing', 'private', 'versions', 'templates']);

export function removed(ws: Workspace, exists: (path: string) => boolean): Workspace {
  let changed = false;
  const walk = (node: PaneNode): PaneNode => {
    if (node.kind === 'split') return { ...node, children: node.children.map(walk) };
    return {
      ...node,
      tabs: node.tabs.map((t) => {
        // A centred graph whose note is gone (or never was a note: old `person:person:…` centres, 9 Nov 2026)
        // opens as the whole vault rather than on nothing.
        if (t.type === 'graph' && t.path && !exists(t.path)) {
          changed = true;
          return { ...t, path: undefined };
        }
        // Only a tab that shows a file in the vault goes when the file does. Every other page keeps its own meaning in
        // `path` (Settings its section, a shared space its folder, a module its part): 20 Nov 2026, on the
        // first Windows build, — Settings' path ("general") is never a file, so any file arriving (an import, a sync)
        // turned the open Settings page into an empty tab, closing the Import dialog inside it halfway.
        if (!t.path || !FILE_TABS.has(t.type) || exists(t.path)) return t;
        changed = true;
        // The Templates page opened from a project that is gone: still the Templates page.
        if (t.type === 'templates') return { ...t, path: undefined };
        return { ...t, type: 'empty' as const, path: undefined };
      }),
    };
  };
  const root = walk(ws.root);
  return changed ? swept({ ...ws, root }) : ws;
}

/** Sheets with nothing on them are taken off the desk (one stays when it is all there is). */
function swept(ws: Workspace): Workspace {
  const g = activeGroup(ws);
  const tabs = g.tabs.filter((t) => t.type !== 'empty');
  if (!tabs.length || tabs.length === g.tabs.length) return ws;
  const at = g.tabs.findIndex((t) => t.id === g.active);
  const left = g.tabs.slice(0, at + 1).reverse().find((t) => t.type !== 'empty') ?? tabs[0];
  return setGroup(ws, { ...g, tabs, active: tabs.some((t) => t.id === g.active) ? g.active : left.id });
}

/**
 * The layout without any private note (src/shared/private.ts): a tab showing one shows nothing, and none stays in a tab's
 * history, the closed tabs or the recent files. When private notes lock, and for every layout saved to disk (even a
 * private note's name never reaches a file).
 */
export function withoutPrivate(ws: Workspace): Workspace {
  const keep = (p?: string) => !p || !isPrivatePath(p);
  const clean = (t: TabState): TabState => ({ ...t, ...(keep(t.path) ? {} : { type: 'empty' as const, path: undefined, mode: undefined, navParams: undefined }), back: t.back.filter((pl) => keep(pl.path)), forward: t.forward.filter((pl) => keep(pl.path)) });
  const walk = (node: PaneNode): PaneNode => (node.kind === 'split' ? { ...node, children: node.children.map(walk) } : { ...node, tabs: node.tabs.map(clean) });
  return swept({ ...ws, root: walk(ws.root), closed: ws.closed.filter((t) => keep(t.path)).map(clean), recent: ws.recent.filter((p) => keep(p)) });
}

/**
 * One tab per target, for a saved layout (t73, 9 Nov 2026, the same strip: repeats from older sessions fold
 * into one - the one that was showing, else the first - so the vault never reopens with three Tasks). Only
 * tabs with a target fold (a place, a folder, a note at any line); a pack's page, Settings or a new tab is
 * never a repeat. Splits keep their shape: a group left with nothing keeps a new empty tab.
 */
function foldDuplicateTabs(ws: Workspace): Workspace {
  const all = groups(ws.root);
  const keyOf = (t: TabState): string | null => {
    // A file from outside the vault shows once (22 Nov 2026: a loop opened one file in hundreds of tabs, and they all
    // came back on every start): its tabs fold to one, by its path in any case.
    if (t.type === 'loose' && typeof t.path === 'string' && t.path) return `loose\n${t.path.replace(/\\/g, '/').toLowerCase()}`;
    const tg = tabTarget(t);
    return tg ? `${tg.place ?? ''}\n${tg.folder ?? ''}\n${tg.note ?? ''}` : null;
  };
  const showing = all.find((g) => g.id === ws.activeGroup)?.active ?? all[0]?.active;
  const winner = new Map<string, string>();
  for (const g of all)
    for (const t of g.tabs) {
      const k = keyOf(t);
      if (!k) continue;
      if (t.id === showing || !winner.has(k)) winner.set(k, t.id);
    }
  const keep = new Set<string>();
  for (const g of all)
    for (const t of g.tabs) {
      const k = keyOf(t);
      if (!k || winner.get(k) === t.id) keep.add(t.id);
    }
  if (keep.size === all.reduce((n, g) => n + g.tabs.length, 0)) return ws;
  const walk = (node: PaneNode): PaneNode => {
    if (node.kind === 'split') return { ...node, children: node.children.map(walk) };
    const tabs = node.tabs.filter((t) => keep.has(t.id));
    if (tabs.length) return { ...node, tabs, active: tabs.some((t) => t.id === node.active) ? node.active : tabs[0].id };
    const fresh = emptyTab();
    return { ...node, tabs: [fresh], active: fresh.id };
  };
  return { ...ws, root: walk(ws.root) };
}

/** A saved layout, checked: anything unreadable gives the default layout. */
export function restore(raw: unknown): Workspace | null {
  if (!raw || typeof raw !== 'object') return null;
  const ws = raw as Workspace;
  const okTab = (t: unknown): t is TabState => !!t && typeof (t as TabState).id === 'string' && typeof (t as TabState).type === 'string';
  const okNode = (n: unknown): n is PaneNode => {
    if (!n || typeof n !== 'object') return false;
    const node = n as PaneNode;
    if (node.kind === 'group') return Array.isArray(node.tabs) && node.tabs.length > 0 && node.tabs.every(okTab);
    if (node.kind === 'split') return Array.isArray(node.children) && node.children.length > 1 && node.children.every(okNode) && Array.isArray(node.sizes) && node.sizes.length === node.children.length;
    return false;
  };
  if (!okNode(ws.root)) return null;
  const base = defaultWorkspace();
  const fixTabs = (node: PaneNode): PaneNode =>
    node.kind === 'group'
      ? { ...node, tabs: node.tabs.map((t) => ({ ...t, back: Array.isArray(t.back) ? t.back : [], forward: Array.isArray(t.forward) ? t.forward : [] })), active: node.tabs.some((t) => t.id === node.active) ? node.active : node.tabs[0].id }
      : { ...node, children: node.children.map(fixTabs) };
  const fixed = fixTabs(ws.root);
  // One row of sheets, whatever the layout was before, each thing once.
  let row = onePane({ ...ws, root: fixed });
  row = foldDuplicateTabs({ ...row, activeGroup: groups(row.root)[0].id });
  const group = groups(row.root)[0];
  const closed = Array.isArray(ws.closed) ? ws.closed.filter(okTab) : [];
  let tabs = group.tabs.length > 1 ? group.tabs.filter((t) => t.type !== 'empty') : group.tabs;
  if (!tabs.length) tabs = [{ ...emptyTab(), type: 'today' }];
  if (ws.calm !== CALM) {
    // From the tabs of 6.x: the page in front and the pinned ones are laid out; the rest are one Reopen away.
    const stay = tabs.filter((t) => t.pinned || t.id === group.active);
    const away = tabs.filter((t) => !stay.includes(t));
    if (stay.length) tabs = stay;
    closed.unshift(...(stay.length ? away : []));
  }
  const root: PaneNode = { ...group, tabs, active: tabs.some((t) => t.id === group.active) ? group.active : tabs[tabs.length - 1].id };
  const all = [root];
  const left = { ...base.left, ...(ws.left ?? {}), panel: 'home' as const };
  const right = { ...base.right, ...(ws.right ?? {}), open: false };
  return {
    root,
    activeGroup: all.some((g) => g.id === ws.activeGroup) ? ws.activeGroup : all[0].id,
    left,
    right,
    closed: closed.slice(0, 20),
    recent: Array.isArray(ws.recent) ? ws.recent.filter((p): p is string => typeof p === 'string').slice(0, 40) : [],
    calm: CALM,
  };
}
