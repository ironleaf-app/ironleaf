// The Vault redesign's projects, tasks and inbox rules (8.7 wave 2a, 30 Oct 2026). Pure: the mock-ups' Status row (one
// Status for the project's status and health), the portfolio gantt's bars, the board columns, the day plan's split, the
// inbox sort and the files/notes kind filters. The screens (ProjectsHome, ProjectPage, TasksView, InboxPage) draw what
// comes back; tests/w2a-*.test.mjs check it. Nothing here reads the person's words for keywords: the model interprets
// or asks.

import { isFinished, readHealthTone } from './finished';
import { isShelved } from './today-count';

// ── The one Status (project-props mock-up) ──────────────────────────────────────────────────────────────────────────
// The mock-up shows one Status row with five choices — Active, At risk, Off track, On track, Finished — while the file
// keeps a status and a health apart. Finished is the status (the one isFinished rule); the track words are the health.
// On hold and Idea joined the row (Nov 2026, b6 break job): a shelved project read as Active while its tasks counted
// nowhere, and choosing Active never resumed it.

export type PropStatus = 'active' | 'at-risk' | 'off-track' | 'on-track' | 'on-hold' | 'idea' | 'finished';

const toneOf = (health?: string): 'ok' | 'warn' | 'bad' | 'none' => readHealthTone(health) ?? 'none';

/** The one Status a project reads as: finished first (whatever the health still says), else shelved (on hold
 *  or an idea — a paused project's old health is history, like a finished one's), else its health's tone, else
 *  active. Never Active for a project that isn't. */
export function propStatus(p: { status?: string; health?: string }): PropStatus {
  if (isFinished(p.status)) return 'finished';
  if (isShelved(p.status)) return /\bidea\b/i.test(p.status ?? '') ? 'idea' : 'on-hold';
  const tone = toneOf(p.health);
  if (tone === 'bad') return 'off-track';
  if (tone === 'warn') return 'at-risk';
  if (tone === 'ok') return 'on-track';
  return 'active';
}

export const PROP_STATUS_WORDS: Record<PropStatus, string> = { active: 'Active', 'at-risk': 'At risk', 'off-track': 'Off track', 'on-track': 'On track', 'on-hold': 'On hold', idea: 'Idea', finished: 'Finished' };

/** What choosing a Status writes: Finished moves the status (the health stays as history), as do On hold and Idea;
 *  the track words move the health (a finished or shelved project comes back to Active); Active clears a health
 *  without touching a live status, and resumes a shelved one. */
export function propStatusEdits(value: PropStatus, current: { status?: string; health?: string }): { field: 'status' | 'health'; value: string | null }[] {
  if (value === 'finished') return [{ field: 'status', value: 'done' }];
  if (value === 'on-hold') return [{ field: 'status', value: 'on hold' }];
  if (value === 'idea') return [{ field: 'status', value: 'idea' }];
  const out: { field: 'status' | 'health'; value: string | null }[] = [];
  if (isFinished(current.status) || isShelved(current.status)) out.push({ field: 'status', value: 'active' });
  out.push({ field: 'health', value: value === 'active' ? null : value === 'at-risk' ? 'at risk' : value === 'off-track' ? 'off track' : 'on track' });
  return out;
}

// ── The portfolio gantt (projects-timeline mock-up) ───────────────────────────────────────────────────────────────
// Bars sit on timeline days (src/shared/timeline.ts); this only places them on the 0–100 track and names the months.


// ── The boards ────────────────────────────────────────────────────────────────────────────────────────────────────
// The projects board groups by health (Off track, At risk, On track, Done) or by status; a project with no health
// yet sits with On track (nothing says otherwise) but keeps its "No health yet" tag on its card. The tasks board is
// gone (t249, the plan decision 2: one view, done well, no Board switch).

export type ProjectBoardColumn = 'off-track' | 'at-risk' | 'on-track' | 'done';

/** What dropping a project card in a column writes (Done finishes it; leaving Done brings it back to Active). */
export function projectBoardDrop(column: ProjectBoardColumn, current: { status?: string }): { field: 'status' | 'health'; value: string | null }[] {
  if (column === 'done') return [{ field: 'status', value: 'done' }];
  const out: { field: 'status' | 'health'; value: string | null }[] = [];
  if (isFinished(current.status)) out.push({ field: 'status', value: 'active' });
  out.push({ field: 'health', value: column === 'at-risk' ? 'at risk' : column === 'off-track' ? 'off track' : 'on track' });
  return out;
}


// ── The day plan (tasks-today mock-up) ──────────────────────────────────────────────────────────────────────────────
// ── The due tag (tasks-list mock-up) ────────────────────────────────────────────────────────────────────
// One reader (5 Nov 2026, the plan): late ("2 days late", "Yesterday"), today (or its time),
// tomorrow, weekday with date — plain words, attention for late, muted otherwise. No weekday alone.


// Timed rows first, in time order (done sinking under open at the same time); then any-time rows, open before done.

// ── The inbox sort (inbox mock-up) ──────────────────────────────────────────────────────────────────────────────────
// The list arrives in capture order, oldest first (captures append to the Inbox note's end); Newest turns it round.
// Suggested and photos-first keep that order inside each half, so the sort never scatters the day's captures.

export type InboxSort = 'newest' | 'oldest' | 'suggested' | 'photos';
export const INBOX_SORTS: { id: InboxSort; label: string }[] = [
  { id: 'newest', label: 'Newest first' },
  { id: 'oldest', label: 'Oldest first' },
  { id: 'suggested', label: 'Has a suggested place' },
  { id: 'photos', label: 'Photos and files first' },
];

const PICTURE = /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i;

/** Whether an item carries a picture (shown or attached) or is a file beyond a plain line. */
export function inboxHasPhoto(item: { kind: string; path: string; embeds: string[] }): boolean {
  if (item.kind === 'file') return true;
  if (PICTURE.test(item.path)) return true;
  return item.embeds.some((e) => PICTURE.test(e));
}

export function sortInbox<T extends { id: string; kind: string; path: string; embeds: string[] }>(items: T[], mode: InboxSort, suggested: (id: string) => boolean): T[] {
  if (mode === 'oldest') return [...items];
  if (mode === 'newest') return [...items].reverse();
  if (mode === 'suggested') return [...items].sort((a, b) => Number(suggested(b.id)) - Number(suggested(a.id)));
  return [...items].sort((a, b) => Number(inboxHasPhoto(b)) - Number(inboxHasPhoto(a)));
}

// ── The files and notes kinds (project-files, project-notes mock-ups) ─────────────────────────────────────────────
// Photos by their extension; plans, contracts and quotes by purposeOf's own reading of the name (src/shared/project-hub).

// ── The views, as the person left them ─────────────────────────────────────────────────────────────────────────────
// One switch over the same projects (List, Gallery, Board, Timeline), kept on this PC. Tasks and a project's tasks
// are one view each since the rebuild (the plan decision 2), so they keep no view.

export type ProjectsView = 'list' | 'gallery' | 'board' | 'timeline';

const VIEW_KEYS = { projects: 'nv-projects-view' } as const;

function readView<T extends string>(key: string, valid: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return valid.includes(v as T) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeView(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Remembering is a convenience.
  }
}

export const readProjectsView = (): ProjectsView => readView(VIEW_KEYS.projects, ['list', 'gallery', 'board', 'timeline'], 'list');
export const writeProjectsView = (v: ProjectsView): void => writeView(VIEW_KEYS.projects, v);
