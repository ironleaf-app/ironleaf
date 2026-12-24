// A project's workspace (24 Oct 2026, Workstream 1 part D). 23 Oct. The notebook view becomes the project's workspace: a
// left outline of sections (Overview, Plan, Actions and follow-ups, Meetings, Files, People, Risks and decisions,
// Updates, Notes, and the notebook's own Ask and Studio), each section a proper view over the project's records
// (src/shared/record-views.ts), in the order the person pins them, hidden or shown, with sections of their own (a saved
// view) and records dragged between sections where it means something. Structure comes from what a project holds, never
// from an AI: `autoWorkspace` makes the sections and their views from the records (meetings → a Meetings list;
// workstreams → a Plan board; files → a gallery by purpose; a register's table → a grid with counts; a log → a chart), so
// a project made by hand is well structured from its first minute. A new project starts by kind (programme, site or
// event, register, tracker, habit, venture, plain) with the same sections. The person's choices are a small JSON file in
// the vault (.neuralvault/workspaces/, src/main/workspaces.ts), so they sync with the notes and every PC shows the same
// workspace. Pure: no files, no window.

import { isoDay } from './days';
import { dayInStyle, itemParts, setRunSheetItem, setTableCell, toggleRunSheetItem, moveRunSheetItem, runSheet, sectionText } from './layouts';
import type { Project, ProjectEdit } from './project-file';
import { cleanRecordView, type RecordViewDef } from './record-views';
import { type FieldValue, type WsRecord } from './workspace-records';

export const WORKSPACE_FOLDER = '.neuralvault/workspaces';
export const VAULT_VIEWS_FOLDER = '.neuralvault/views';

// ── Sections ─────────────────────────────────────────────────────────────────────────────────────────────────────────

// ── Kinds of project ─────────────────────────────────────────────────────────────────────────────────────────────────

export const PROJECT_KINDS = ['programme', 'site', 'register', 'tracker', 'habit', 'venture', 'plain'] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];
export interface KindInfo {
  id: ProjectKind;
  name: string;
  line: string;
  icon: string;
  /** The built-in project template it starts from (src/main/templates.ts). */
  template: string;
  /** Its sections in order (the rest hidden until wanted). */
  sections: string[];
}
export const KINDS: Record<ProjectKind, KindInfo> = {
  programme: { id: 'programme', name: 'Programme', line: 'Several workstreams with owners, milestones, risks and decisions.', icon: 'layers', template: 'project-layout-programme', sections: ['overview', 'plan', 'actions', 'meetings', 'risks', 'people', 'files', 'updates', 'notes', 'ask'] },
  site: { id: 'site', name: 'Site or event', line: 'A day to work towards: phases of jobs, suppliers and a countdown.', icon: 'flag', template: 'project-layout-site', sections: ['overview', 'plan', 'actions', 'people', 'files', 'risks', 'meetings', 'updates', 'notes', 'ask'] },
  register: { id: 'register', name: 'Register', line: 'A list of things kept up to date: equipment, contracts, licences.', icon: 'table', template: 'project-layout-register', sections: ['overview', 'table:Register', 'actions', 'files', 'updates', 'notes', 'ask'] },
  tracker: { id: 'tracker', name: 'Tracker', line: 'Numbers logged over time against a target: training, weight, sales.', icon: 'chart', template: 'project-layout-tracker', sections: ['overview', 'log', 'actions', 'notes', 'files', 'ask'] },
  habit: { id: 'habit', name: 'Habit', line: 'A daily yes or no, with a streak and how you felt.', icon: 'heart', template: 'project-layout-habit', sections: ['overview', 'log', 'actions', 'notes', 'ask'] },
  venture: { id: 'venture', name: 'Venture', line: 'Something you’re building: a pipeline, campaigns and the people in it.', icon: 'bulb', template: 'project-layout-venture', sections: ['overview', 'table:Pipeline', 'actions', 'people', 'files', 'updates', 'notes', 'ask'] },
  plain: { id: 'plain', name: 'Plain', line: 'Just the essentials: actions, files, notes and people. Add more as it grows.', icon: 'outline', template: 'project-blank', sections: ['overview', 'actions', 'files', 'people', 'notes', 'meetings', 'updates', 'ask'] },
};

// ── The person's choices (the workspace file) ────────────────────────────────────────────────────────────────────────

export interface WorkspaceFile {
  version: 1;
  /** The project file it belongs to, as it was when last saved (renames are followed by the main side). */
  project: string;
  kind?: ProjectKind;
  /** Sections in the person's order (any not listed follow in the automatic order). */
  order: string[];
  pinned: string[];
  hidden: string[];
  /** A section's views as the person changed them (layout, grouping, filters…), by section id. */
  views: Record<string, RecordViewDef[]>;
  /** Sections renamed. */
  titles: Record<string, string>;
  /** Sections of their own: a saved view. */
  custom: { id: string; title: string; icon?: string; views: RecordViewDef[] }[];
  /** The section open last. */
  last?: string;
}

export function emptyWorkspace(project: string, kind?: ProjectKind): WorkspaceFile {
  return { version: 1, project, ...(kind ? { kind } : {}), order: [], pinned: [], hidden: [], views: {}, titles: {}, custom: [] };
}

const str = (v: unknown, max = 200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
const strs = (v: unknown, max = 60) => (Array.isArray(v) ? [...new Set(v.map((x) => str(x)).filter((x): x is string => !!x))].slice(0, max) : []);
const SECTION_ID = /^(?:overview|plan|actions|meetings|files|people|risks|updates|notes|ask|log|table:.{1,80}|custom:[a-z0-9-]{1,40})$/;

/** The workspace file as the person (or another PC) left it: anything not understood is left out. */
export function readWorkspace(text: string, project: string): WorkspaceFile {
  let raw: unknown;
  try {
    raw = String(text ?? '').trim() ? JSON.parse(text) : {};
  } catch {
    return emptyWorkspace(project);
  }
  const r = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const ids = (v: unknown) => strs(v).filter((s) => SECTION_ID.test(s));
  const views: Record<string, RecordViewDef[]> = {};
  if (r.views && typeof r.views === 'object' && !Array.isArray(r.views))
    for (const [k, v] of Object.entries(r.views as Record<string, unknown>).slice(0, 40)) if (SECTION_ID.test(k) && Array.isArray(v)) views[k] = v.slice(0, 6).map(cleanRecordView);
  const titles: Record<string, string> = {};
  if (r.titles && typeof r.titles === 'object' && !Array.isArray(r.titles))
    for (const [k, v] of Object.entries(r.titles as Record<string, unknown>).slice(0, 40)) if (SECTION_ID.test(k) && str(v, 60)) titles[k] = str(v, 60)!;
  const custom = Array.isArray(r.custom)
    ? (r.custom as unknown[])
        .map((c) => (c && typeof c === 'object' ? (c as Record<string, unknown>) : null))
        .filter((c): c is Record<string, unknown> => !!c && SECTION_ID.test(String(c.id)) && String(c.id).startsWith('custom:') && !!str(c.title, 60))
        .slice(0, 30)
        .map((c) => ({ id: String(c.id), title: str(c.title, 60)!, ...(str(c.icon, 30) ? { icon: str(c.icon, 30) } : {}), views: (Array.isArray(c.views) ? c.views : []).slice(0, 6).map(cleanRecordView) }))
    : [];
  const kind = (PROJECT_KINDS as readonly string[]).includes(r.kind as string) ? (r.kind as ProjectKind) : undefined;
  return { version: 1, project: str(r.project, 600) ?? project, ...(kind ? { kind } : {}), order: ids(r.order), pinned: ids(r.pinned), hidden: ids(r.hidden), views, titles, custom, ...(str(r.last, 100) && SECTION_ID.test(String(r.last)) ? { last: str(r.last, 100) } : {}) };
}

/** The workspace file's words: readable, in a steady order. */
export function writeWorkspace(w: WorkspaceFile): string {
  const out: Record<string, unknown> = { version: 1, project: w.project };
  if (w.kind) out.kind = w.kind;
  out.order = w.order;
  out.pinned = w.pinned;
  out.hidden = w.hidden;
  if (Object.keys(w.titles).length) out.titles = w.titles;
  if (Object.keys(w.views).length) out.views = w.views;
  if (w.custom.length) out.custom = w.custom;
  if (w.last) out.last = w.last;
  return `${JSON.stringify(out, null, 2)}\n`;
}

/** The file a project's workspace is kept in, inside the vault: its path without ".md", folders joined by " » ". */
export function workspaceFileOf(projectPath: string): string {
  const base = projectPath
    .replace(/\\/g, '/')
    .replace(/\.md$/i, '')
    .split('/')
    .filter(Boolean)
    .map((s) => s.replace(/[<>:"|?*\x00-\x1f]/g, '_'))
    .join(' » ');
  return `${WORKSPACE_FOLDER}/${base || 'project'}.json`;
}

// ── Automatic structure ──────────────────────────────────────────────────────────────────────────────────────────────





// ── Changing a record where it lives ─────────────────────────────────────────────────────────────────────────────────

/** The fields a person can change on a record (the rest are worked out or read only). */
export function editableFields(r: WsRecord): string[] {
  const ref = r.ref;
  if (!ref) return [];
  if (ref.at === 'list')
    switch (ref.list) {
      case 'next':
        return ['title', 'owner', 'due', 'status', 'done'];
      case 'dates':
        return ['title', 'date', 'status'];
      case 'risks':
        return ['title', 'impact', 'owner', 'status'];
      case 'decisions':
        return ['title', 'date', 'why'];
      case 'updates':
        return ['title', 'date', 'from'];
      case 'people':
        return ['title', 'role'];
      case 'documents':
        return ['what'];
    }
  if (ref.at === 'runsheet') return ['title', 'owner', 'due', 'status', 'done'];
  if (ref.at === 'table') return Object.keys(ref.cols);
  // A meeting's tick box is ticked where it is written; its words stay the meeting's.
  if (ref.at === 'elsewhere') return ref.task !== undefined ? ['done'] : [];
  return [];
}

/** Who an item is for with its owner changed, the rest of what was written kept ("Jesse with Jay Lu" → "Ana with Jay Lu"). */
function whoWith(written: string, owner: string, next: string): string {
  if (owner && written.includes(owner)) return written.replace(owner, next).replace(/^\s*(?:with|and|&|,|·)\s+/, '').trim();
  return next;
}

/** A value as the project file writes it: a day in the style its neighbours use. */
function dayText(iso: string, like: string[]): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? dayInStyle(iso, like.filter(Boolean)) : iso;
}

/**
 * One change to one field of a record, as the project edit that makes it (one line, one cell, one property; every other
 * character kept). Null when the field can't be changed there.
 */
export function recordEdit(p: Project, r: WsRecord, field: string, value: FieldValue): ProjectEdit | null {
  const ref = r.ref;
  const v = value === null || value === undefined ? '' : String(value).trim();
  if (!ref || !editableFields(r).includes(field)) return null;
  if (ref.at === 'list') {
    const i = ref.index;
    switch (ref.list) {
      case 'next': {
        if (field === 'done' || field === 'status') return { kind: 'change', list: 'next', index: i, item: { done: field === 'done' ? value === true || /^(yes|true|done)$/i.test(v) : /^done$/i.test(v) } };
        const line = p.next[i];
        if (field === 'title') return { kind: 'change', list: 'next', index: i, item: { what: v } };
        if (field === 'owner') return { kind: 'change', list: 'next', index: i, item: { who: whoWith(line?.who ?? '', String(r.fields.owner ?? ''), v) } };
        // A day written among the names ("Ana · Fri 23 Oct, 11:00 AM") is changed where it is.
        const day = v ? dayText(v, p.next.map((n) => n.when ?? '')) : '';
        // (only the day's own words: a time or a note after a comma stays as written)
        const dayWords = String(r.fields.when ?? '').split(/\s*[,(]/)[0];
        if (!line?.when && dayWords && line?.who?.includes(dayWords)) return { kind: 'change', list: 'next', index: i, item: { who: line.who.replace(dayWords, day).replace(/\s+·\s*(?=,|$)/, '') } };
        return { kind: 'change', list: 'next', index: i, item: { when: day } };
      }
      case 'dates':
        return { kind: 'change', list: 'dates', index: i, item: { [field === 'title' ? 'what' : field === 'date' ? 'when' : 'status']: field === 'date' && v ? dayText(v, p.dates.map((d) => d.when)) : v } };
      case 'risks':
        if (field === 'status') return { kind: 'change', list: 'risks', index: i, item: p.risksHead ? { status: v } : { closed: /^(closed|done|resolved)/i.test(v) } };
        return { kind: 'change', list: 'risks', index: i, item: { [field === 'title' ? 'what' : field === 'impact' ? 'level' : 'owner']: field === 'impact' ? v.toLowerCase() : v } };
      case 'decisions':
        return { kind: 'change', list: 'decisions', index: i, item: { [field === 'title' ? 'what' : field]: field === 'date' && v ? dayText(v, p.decisions.map((d) => d.date ?? '')) : v } };
      case 'updates':
        return { kind: 'change', list: 'updates', index: i, item: { [field === 'title' ? 'what' : field]: field === 'date' && v ? dayText(v, p.updates.map((d) => d.date ?? '')) : v } };
      case 'people':
        return { kind: 'change', list: 'people', index: i, item: { [field === 'title' ? 'name' : 'role']: v } };
      case 'documents':
        return { kind: 'describe', path: p.documents[i]?.path ?? '', what: v };
    }
  }
  if (ref.at === 'runsheet') {
    const body = sectionText(p, ref.heading);
    if (!body) return null;
    let next = body;
    if (field === 'done' || field === 'status') next = toggleRunSheetItem(body, ref.line, field === 'done' ? value === true || /^(yes|true|done)$/i.test(v) : /^done$/i.test(v));
    else {
      const was = itemParts(/^\s*[-*+]\s+\[[ xX]\]\s+(.*)$/.exec(body.split(/\r?\n/)[ref.line] ?? '')?.[1] ?? '');
      next = setRunSheetItem(body, ref.line, field === 'title' ? { what: v } : field === 'owner' ? { who: whoWith(was.who, String(r.fields.owner ?? ''), v) } : { when: v ? dayText(v, []) : '' });
    }
    if (next === body) return null;
    return { kind: 'section', heading: ref.heading, body: next, words: field === 'done' || field === 'status' ? (/^done$|^true$|^yes$/i.test(v) || value === true ? `Ticked off “${r.title}”.` : `Put “${r.title}” back on the list.`) : `Changed “${r.title}”.` };
  }
  if (ref.at === 'table') {
    const col = ref.cols[field];
    const body = sectionText(p, ref.heading);
    if (col === undefined || !body) return null;
    const next = setTableCell(body, ref.row, col, v);
    if (next === body) return null;
    return { kind: 'section', heading: ref.heading, body: next, words: `Set ${r.title}’s ${field === 'title' ? 'name' : field.replace(/_/g, ' ')}${v ? ` to ${v}` : ''}.` };
  }
  return null;
}

// ── Dragging records between sections, or onto each other ────────────────────────────────────────────────────────────

export interface DropPlan {
  /** What it does, in words (shown while dragging over, and in the message after). */
  words: string;
  edits: ProjectEdit[];
}

/**
 * What dropping a record somewhere means, or null where it means nothing. Onto a record: an action onto a workstream
 * makes it that workstream's next step (or moves a run sheet's action into that phase); an action onto a milestone
 * makes it due that day; a person onto an action or workstream makes them its owner. Onto a section: an action becomes a
 * risk, a risk becomes an action to deal with it, an action or decision is logged as an update.
 */
export function dropPlan(p: Project, r: WsRecord, target: { record?: WsRecord; section?: string }, today: Date = new Date()): DropPlan | null {
  const t = target.record;
  if (t && t.id !== r.id) {
    if (r.kind === 'action' && t.kind === 'workstream') {
      if (r.ref?.at === 'runsheet' && t.ref?.at === 'phase' && r.ref.heading === t.ref.heading) {
        const body = sectionText(p, r.ref.heading);
        const phases = runSheet(body);
        const phase = phases[t.ref.phase];
        if (!phase || r.fields.workstream === phase.name) return null;
        const last = phase.items[phase.items.length - 1];
        const moved = last ? moveRunSheetItem(body, r.ref.line, last.line, true).body : insertUnderHeading(body, r.ref.line, phase.line);
        return moved === body ? null : { words: `Move to ${phase.name}`, edits: [{ kind: 'section', heading: r.ref.heading, body: moved, words: `Moved “${r.title}” to ${phase.name}.` }] };
      }
      if (t.ref?.at === 'table' && t.ref.cols.next !== undefined) {
        const e = recordEdit(p, t, 'next', r.title);
        return e ? { words: `Make it ${t.title}’s next step`, edits: [e] } : null;
      }
      return null;
    }
    if (r.kind === 'action' && t.kind === 'milestone' && typeof t.fields.date === 'string') {
      const e = recordEdit(p, r, 'due', t.fields.date);
      return e ? { words: `Due by ${t.title}`, edits: [e] } : null;
    }
    if (r.kind === 'person' && (t.kind === 'action' || t.kind === 'workstream' || t.kind === 'risk')) {
      const e = recordEdit(p, t, 'owner', r.title);
      return e ? { words: `Give it to ${r.title}`, edits: [e] } : null;
    }
    return null;
  }
  const s = target.section;
  if (!s) return null;
  const date = dayInStyle(isoDay(today), p.updates.map((u) => u.date ?? '').filter(Boolean));
  if (r.kind === 'action' && s === 'risks') return { words: 'Raise it as a risk', edits: [{ kind: 'add', list: 'risks', item: { what: r.title, ...(r.fields.owner ? { owner: String(r.fields.owner) } : {}), ...(p.risksHead ? { status: 'Open' } : {}) } }] };
  if (r.kind === 'risk' && s === 'actions') return { words: 'Make an action to deal with it', edits: [{ kind: 'add', list: 'next', item: { what: `Deal with: ${r.title}`, ...(r.fields.owner ? { who: String(r.fields.owner) } : {}) } }] };
  if ((r.kind === 'action' || r.kind === 'decision' || r.kind === 'milestone') && s === 'updates') {
    const what = r.kind === 'action' ? (r.fields.done ? `Done: ${r.title}` : `Under way: ${r.title}`) : r.kind === 'milestone' ? `${r.title} (${String(r.fields.status ?? 'milestone').toLowerCase()})` : `Decided: ${r.title}`;
    return { words: 'Log it as an update', edits: [{ kind: 'add', list: 'updates', item: { what, date }, at: 0 }] };
  }
  if (r.kind === 'risk' && s === 'updates') return { words: 'Log it as an update', edits: [{ kind: 'add', list: 'updates', item: { what: `Risk: ${r.title}`, date }, at: 0 }] };
  if (r.kind === 'milestone' && s === 'actions') return { words: 'Make an action for it', edits: [{ kind: 'add', list: 'next', item: { what: r.title, ...(r.fields.date ? { when: dayText(String(r.fields.date), p.next.map((n) => n.when ?? '')) } : {}) } }] };
  return null;
}

/** A run sheet's words with a tick box moved straight under a phase heading (an empty phase). */
function insertUnderHeading(body: string, line: number, heading?: number): string {
  if (heading === undefined) return body;
  const lines = body.split(/\r?\n/);
  const [box] = lines.splice(line, 1);
  const at = heading > line ? heading : heading + 1;
  let i = at;
  while (i < lines.length && !lines[i].trim()) i++;
  lines.splice(i > at && lines[at - 1]?.startsWith('###') ? at + 1 : at, 0, box);
  return lines.join('\n');
}

// ── Adding a record from a section ───────────────────────────────────────────────────────────────────────────────────

