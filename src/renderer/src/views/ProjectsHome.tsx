// The Projects home (docs/PROJECTS-DESIGN.md; 8.7 wave 2a, 30 Oct 2026): every project at a glance — health,
// progress, what's next and when it is due — as one view switch over the same projects: rows, cards, a board grouped
// by health or status (a card dropped in a column moves it there, with Undo), and every project's dates on one gantt
// where clashes call out. The filters, the find (and the words inside the projects' files), the weekly review, the
// update across every project, catching them all up and setting more up from a folder are all still here; the old
// Timeline button is the Timeline view now, and the portfolio board canvas moved under ⋯.

import { useEffect, useMemo, useState } from 'react';
import type { FolderProjectOffer, ProjectCard } from '../../../shared/types';
import { FileHitRow, FileIndexLine } from '../components/FileHits';
import { Icon } from '../components/Icon';
import { ListDetail, RecordDetail, useRowPreview } from '../components/ListDetail';
import { EmptyState, LoadingRows } from '../components/EmptyState';
import { PageHead } from '../components/PageHead';
import { openMenu, type MenuItem } from '../components/Menu';
import { prompt } from '../components/Dialogs';
import { headerOverflowHidden, overflowMenuItems } from '../lib/headerOverflow';
import { cardLineWords, dueWords, effectiveHealth, hashTint, healthPill, healthTone, initials, isDueSoon, readDate } from '../lib/projectLook';
import type * as W from '../state/workspace';
import { EditorContext, Inline, InlineDate } from './project/Inline';
import { ViewHeader } from './ViewHeader';
import * as A from '../state/actions';
import { askInChat, setUpProjectsFromFolder } from '../state/chat';
import { showFileHit, useFileHits, useFileIndexStatus } from '../state/fileSearch';
import { openModal, requestSearch } from '../state/modals';
import { openStarterPicker } from '../state/abilities';
import { isReviewDue, useReviewStanding } from '../state/reviews';
import { showError, toast, useApp, usePrefs } from '../state/store';
import { isFinished } from '../../../shared/finished';
import { isOpenProject, projectStanding } from '../../../shared/project-standing';
import { showCount } from '../../../shared/words';
import { plainText } from '../../../shared/plain-text';
import type { ProjectEdit } from '../../../shared/project-file';
import { runEditBatch } from '../state/projectWorkspace';
import { PROJECT_BOARD_COLUMNS, projectBoardColumn, projectBoardDrop, readProjectsView, writeProjectsView, type ProjectsView } from '../../../shared/projects-87';
import { wantsDone } from '../../../shared/project-close';
import { useProjectCloser } from './project/useProjectCloser';
import { TimelinePlanner } from './project/TimelinePlanner';
import { RecordScope } from '../components/RecordScope';
import { PersonLink } from '../components/LinkParts';

type Filter = 'all' | 'risk' | 'track' | 'due' | 'done';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Active' },
  { id: 'risk', label: 'Needs attention' },
  { id: 'due', label: 'Due soon' },
  { id: 'track', label: 'On track' },
  { id: 'done', label: 'Finished' },
];
const VIEWS: { id: ProjectsView; label: string }[] = [
  { id: 'list', label: 'List' },
  { id: 'gallery', label: 'Gallery' },
  { id: 'board', label: 'Board' },
  { id: 'timeline', label: 'Timeline' },
];
const cap = (s?: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
/** An avatar's tint, steady per name, from the kit's five. */


/** A project found by the words typed: its name, what's next, its owner, status or health. */
function found(c: ProjectCard, q: string): boolean {
  if (!q) return true;
  const hay = [c.name, c.next, c.owner, c.status, c.health, c.line?.words].filter(Boolean).join(' ').toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

function matches(c: ProjectCard, f: Filter): boolean {
  const done = isFinished(c.status);
  if (f === 'done') return done;
  // Finished projects (done, archived, cancelled…) are kept out of every list but Finished (26 Oct 2026).
  if (done) return false;
  // On hold and ideas are folded below with finished, and out of every filter: the lists hold open projects only.
  if (!isOpenProject(c.status)) return false;
  if (f === 'risk') return ['warn', 'bad'].includes(healthTone(effectiveHealth(c)));
  if (f === 'track') return healthTone(effectiveHealth(c)) === 'ok';
  // Due soon is what is still to come within a week (29 Oct sweep: a project 29 days overdue sat under "Due soon" and in
  // "due within a week"); overdue is late, and late projects are counted as late, not as soon.
  if (f === 'due') return isDueSoon(c.due, c.status);
  return true;
}

/** A project's health or status moved from the board: each write in order, one Undo walking the whole move back
 *  (a card leaving Done writes twice — status and health — so one undo call would leave it half-moved). A move to
 *  Done asks first when tasks are still open (p12-close-and-noise round 2: the shared closer, never silent). */
function moveProject(c: ProjectCard, edits: { field: 'status' | 'health'; value: string | null }[], requestDone: (path: string) => void): void {
  const all: ProjectEdit[] = edits.map((e) => ({ kind: 'set', field: e.field, value: e.value }));
  if (wantsDone(all)) {
    requestDone(c.path);
    return;
  }
  void runEditBatch({
    edits: all,
    words: `Moved ${c.name}.`,
    apply: async (e) => (await window.nv.projects.edit(c.path, e)).words,
    rollbackOne: async () => {
      await window.nv.projects.undo(c.path);
    },
    undoAll: () => {
      void (async () => {
        for (let i = 0; i < all.length; i++) await window.nv.projects.undo(c.path);
      })().catch(showError);
    },
  });
}

/** A project's status changed from its tile's menu, with Undo. Marking done asks first (the shared closer). */
function setStatus(c: ProjectCard, status: string, requestDone: (path: string) => void): void {
  if (wantsDone({ kind: 'set', field: 'status', value: status })) {
    requestDone(c.path);
    return;
  }
  void window.nv.projects
    .edit(c.path, { kind: 'set', field: 'status', value: status })
    .then((r) => toast(r.words, { label: 'Undo', run: () => void window.nv.projects.undo(r.view.path).catch(showError) }), showError);
}
/** One value changed where a row or card shows it (Nov 2026, "everything is editable where shown"): the one
 *  project write, with Undo. */
function saveCard(c: ProjectCard, field: 'name' | 'due' | 'health' | 'owner', value: string): Promise<boolean> {
  return window.nv.projects
    .edit(c.path, { kind: 'set', field, value })
    .then(
      (r) => {
        toast(r.words, { label: 'Undo', run: () => void window.nv.projects.undo(r.view.path).catch(showError) });
        return true;
      },
      (e) => {
        showError(e);
        return false;
      },
    );
}

/** How a project is going, changed from its row (the board moves it by dragging instead). */
function chooseHealth(c: ProjectCard, anchor: HTMLElement): void {
  const now = (c.health ?? '').toLowerCase();
  openMenu(anchor, [
    { heading: `${c.name}: how is it going` },
    ...['On track', 'At risk', 'Off track'].map((h) => ({ label: h, checked: now === h.toLowerCase(), run: () => void saveCard(c, 'health', h) })),
    ...(c.health ? [{ separator: true } as const, { label: 'Clear', run: () => void saveCard(c, 'health', '') }] : []),
  ]);
}

/** A project's own menu (26 Oct 2026 uplift: archive, bring back and delete where the project is seen). */
function projectMenu(c: ProjectCard, requestDone: (path: string) => void): MenuItem[] {
  const over = isFinished(c.status);
  return [
    { label: 'Open', icon: 'external' as const, run: () => A.openPath(c.path) },
    { label: 'Open in a new tab', icon: 'newTab' as const, run: () => A.openPath(c.path, { where: 'tab' }) },
    { separator: true as const },
    over
      ? { label: 'Bring back', icon: 'undo' as const, run: () => setStatus(c, 'active', requestDone) }
      : { label: 'Mark done', icon: 'check' as const, run: () => setStatus(c, 'done', requestDone) },
    ...(over ? [] : [{ label: 'Archive', icon: 'folder' as const, run: () => setStatus(c, 'archived', requestDone) }]),
    { separator: true as const },
    { label: 'Delete the project…', icon: 'trash' as const, danger: true, run: () => void A.trashPath(c.path.includes('/') ? c.path.slice(0, c.path.lastIndexOf('/')) : c.path) },
  ];
}

/** The nearest day that is the person's own here: their next task's day, else the project's due date. */
const ownDay = (c: ProjectCard) => readDate(c.nextMineWhen) ?? readDate(c.due) ?? Infinity;

const ordered = (cards: ProjectCard[]) =>
  [...cards].sort((a, b) => {
    // At risk first, then by the nearest day that is the person's own (29 Oct 2026, redesign).
    const rank = (c: ProjectCard) => ({ bad: 0, warn: 1, none: 2, ok: 3 })[healthTone(effectiveHealth(c))];
    return rank(a) - rank(b) || ownDay(a) - ownDay(b) || a.name.localeCompare(b.name);
  });

const openCard = (c: ProjectCard, e: React.MouseEvent) => {
  // A nested control's click belongs to it (a row's own buttons); the card itself always opens (t18,
  // 8 Nov 2026: the guard matched the gallery card's own <button>, so no gallery card ever opened).
  const hit = (e.target as Element | null)?.closest?.('button, a, input, select');
  if (hit && hit !== e.currentTarget) return;
  A.openPath(c.path, { where: e.ctrlKey || e.metaKey ? 'tab' : 'current' });
};
const cardMenu = (c: ProjectCard, e: React.MouseEvent, requestDone: (path: string) => void) => {
  e.preventDefault();
  openMenu(e, projectMenu(c, requestDone));
};

/** One project as a row: tile, name, health, steps and due (the mock-up's clean row: no next-step line). The name
 *  and due change here (double-click, E or the pencil), how it is going from its pill; the count is counted, so it
 *  says so (Nov 2026, "everything is editable where shown"). A click still opens. */
function RowView({ c, requestDone }: { c: ProjectCard; requestDone: (path: string) => void }) {
  const canEdit = useApp((s) => s.canEdit);
  const finished = isFinished(c.status);
  // A finished project carries no health pill and no counts (sweep 3, 012): the row says Finished, never stale health.
  const health = finished ? null : healthPill(c);
  const due = dueWords(c.due, c.status);
  const line = cardLineWords(c.line, c.health);
  // Plain words (5 Nov 2026, the plan): at risk and off track attention, off track stronger, on track muted.
  // The standing's tone, so on hold and ideas read muted like finished, never their old health's alarm.
  const tone = projectStanding({ status: c.status, health: effectiveHealth(c) }).tone;
  const cls = tone === 'bad' ? 'is-attention is-strong' : tone === 'warn' ? 'is-attention' : 'is-muted';
  const editor = useMemo(() => ({ path: c.path, canEdit, known: { people: [], tags: [] as string[] }, edit: async () => false }), [c.path, canEdit]);
  return (
    <div className={`trow w2a-rowbtn pj-row31 tone-${finished ? 'done' : tone}`} role="button" tabIndex={0} aria-label={c.name} onClick={(e) => openCard(c, e)} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) A.openPath(c.path); }} onContextMenu={(e) => cardMenu(c, e, requestDone)}>
      {/* 3.1: a progress ring stands in for the plain tile when the project says how far along it is. */}
      {typeof c.progress === 'number' && !finished ? (
        <span className="pj-ring" aria-label={`${Math.round(c.progress)}% done`} title={`${Math.round(c.progress)}% done`} style={{ ['--p' as string]: `${Math.max(0, Math.min(100, c.progress))}` }}>
          <span>{Math.round(c.progress)}</span>
        </span>
      ) : (
        <span className="gtile xs slate" aria-hidden="true"><Icon name={finished ? 'check' : 'briefcase'} size={14} /></span>
      )}
      {/* A value's clicks belong to it (as a task row's title keeps its own): a double-click edits instead of opening. */}
      <span className="pj-row31-words">
      <span className="t w2a-clip" title={c.name} onClick={canEdit ? (e) => e.stopPropagation() : undefined}>
        {canEdit ? (
          <EditorContext.Provider value={editor}>
            <Inline value={c.name} required label="Project’s name" onSave={(v) => saveCard(c, 'name', v)}>
              {c.name}
            </Inline>
          </EditorContext.Provider>
        ) : (
          c.name
        )}
      </span>
      {!finished && (c.nextMine ?? c.next) && <span className="pj-row31-next w2a-clip" title={plainText((c.nextMine ?? c.next)!)}>Next: {plainText((c.nextMine ?? c.next)!)}</span>}
      </span>
      {health &&
        (canEdit ? (
          <button type="button" className="pj-row31-health" style={{ border: 0, background: 'none', padding: 0, font: 'inherit', cursor: 'pointer' }} aria-haspopup="menu" title="Change how it is going" onClick={(e) => (e.stopPropagation(), chooseHealth(c, e.currentTarget))}>
            <span className={`pill is-plain ${cls}`}>{health.words}</span>
          </button>
        ) : (
          <span className={`pill is-plain pj-row31-health ${cls}`}>{health.words}</span>
        ))}
      <span className="meta w2a-clip" style={{ marginLeft: 'auto' }}>
        {finished ? 'Finished' : <span title="Counted from the project's open tasks.">{`${c.openNext} task${c.openNext === 1 ? '' : 's'}`}</span>}
        {due ? (
          <>
            {' · '}
            {canEdit ? (
              <span onClick={(e) => e.stopPropagation()}>
                <EditorContext.Provider value={editor}>
                  <InlineDate value={c.due ?? ''} iso label="Due date" onSave={(v) => saveCard(c, 'due', v)}>
                    {due.words}
                  </InlineDate>
                </EditorContext.Provider>
              </span>
            ) : (
              due.words
            )}
          </>
        ) : (
          !finished && line?.words ? <span title="From the project's layout.">{` · ${line.words}`}</span> : null
        )}
      </span>
    </div>
  );
}

/** One project as a gallery card: tile, name, sub line, health and steps tags. */
function GalleryCard({ c, requestDone }: { c: ProjectCard; requestDone: (path: string) => void }) {
  const finished = isFinished(c.status);
  // Finished: no health tag and no step count (sweep 3, 012); the card says Finished and asks for nothing.
  const health = finished ? null : healthPill(c);
  const due = dueWords(c.due, c.status);
  const nextForYou = c.nextMine ?? c.next;
  const sub = finished ? (due ? `Finished · ${due.words}` : 'Finished') : due ? due.words : nextForYou ? plainText(nextForYou) : 'Nothing next written down';
  const tone = projectStanding({ status: c.status, health: effectiveHealth(c) }).tone;
  const cls = tone === 'bad' ? 'is-attention is-strong' : tone === 'warn' ? 'is-attention' : 'is-muted';
  const pct = typeof c.progress === 'number' && !finished ? Math.max(0, Math.min(100, Math.round(c.progress))) : undefined;
  // 3.1 (9 Dec 2026): the list's language on a card: the health rail along the top, the progress ring, what is next
  // in words, and the due day and open tasks at its foot.
  return (
    <button className={`gcard w2a-cardbtn pj-g31 tone-${finished ? 'done' : tone}`} onClick={(e) => openCard(c, e)} onContextMenu={(e) => cardMenu(c, e, requestDone)} aria-label={c.name}>
      <span className="pj-g31-top">
        {pct !== undefined ? (
          <span className="pj-ring" aria-label={`${pct}% done`} title={`${pct}% done`} style={{ ['--p' as string]: `${pct}` }}>
            <span>{pct}</span>
          </span>
        ) : (
          <span className="gtile slate" aria-hidden="true">{finished ? <Icon name="check" size={14} /> : <Icon name="briefcase" size={14} />}</span>
        )}
        {health && (
          <span className={`tag is-plain ${cls}`}>{health.words}</span>
        )}
      </span>
      <div className="t" title={c.name}>{c.name}</div>
      <div className="s pj-g31-next">{finished ? sub : nextForYou ? <><b>Next</b> {plainText(nextForYou)}</> : 'Nothing next written down'}</div>
      {!finished && (
        <span className="pj-g31-foot">
          <span className={due?.tone === 'bad' ? 'is-late' : undefined}>{due ? due.words : 'No due day'}</span>
          <span title="Counted from the project's open tasks.">{c.openNext ? `${c.openNext} task${c.openNext === 1 ? '' : 's'}` : 'no open tasks'}</span>
        </span>
      )}
    </button>
  );
}

const STATUS_COLUMNS = ['idea', 'planning', 'active', 'on hold', 'done'] as const;

/** Which status column a project sits in (finished words fold into Done; anything unrecognised stays Active).
 *  Whole words only (9.2 uplift F109): "Placeholder" and "Threshold work" are not "on hold". */
function statusColumn(c: ProjectCard): string {
  if (isFinished(c.status)) return 'done';
  const s = String(c.status ?? '');
  if (/\bidea\b/i.test(s)) return 'idea';
  if (/\bplan(?:ning)?\b/i.test(s)) return 'planning';
  if (/\bon hold\b|\bhold\b|\bpause[ds]?\b/i.test(s)) return 'on hold';
  return 'active';
}

/** One project as a board card (dragged between columns to move it): title, due and steps tags, owner's avatar.
 *  The title, due and owner change here (double-click, E or the pencil); the count is counted, so it says so
 *  (Nov 2026, "everything is editable where shown"). How it is going still moves by dragging. */
/** One project as a board card (dragged between columns to move it): title, progress ring, next task, due, tasks,
 *  owner avatar and quiet hover actions. Click inspects beside the board; double-click or Open opens the project. */
function BoardCard({
  c,
  requestDone,
  picked,
  dragging,
  onPick,
  onDragState,
  onKeyMove,
}: {
  c: ProjectCard;
  requestDone: (path: string) => void;
  picked: boolean;
  dragging: boolean;
  onPick(): void;
  onDragState(active: boolean): void;
  onKeyMove(delta: -1 | 1): void;
}) {
  const canEdit = useApp((s) => s.canEdit);
  const finished = isFinished(c.status);
  const due = finished ? null : dueWords(c.due, c.status);
  const first = c.owner?.trim().split(/\s+/)[0] ?? '';
  const editor = useMemo(() => ({ path: c.path, canEdit, known: { people: [], tags: [] as string[] }, edit: async () => false }), [c.path, canEdit]);
  const tone = projectStanding({ status: c.status, health: effectiveHealth(c) }).tone;
  const pct = typeof c.progress === 'number' && !finished ? Math.max(0, Math.min(100, Math.round(c.progress))) : undefined;
  const nextForYou = finished ? undefined : (c.nextMine ?? c.next);
  return (
    <div
      className={`bcard w2a-drag pj-b31 tone-${finished ? 'done' : tone}${picked ? ' is-picked' : ''}${dragging ? ' is-dragging' : ''}`}
      role="button"
      tabIndex={0}
      aria-label={c.name}
      aria-current={picked ? 'true' : undefined}
      draggable={canEdit}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', c.path);
        onDragState(true);
      }}
      onDragEnd={() => onDragState(false)}
      onClick={(e) => {
        const hit = (e.target as Element | null)?.closest?.('button, a, input, select');
        if (hit && hit !== e.currentTarget) return;
        if (e.ctrlKey || e.metaKey) A.openPath(c.path, { where: 'tab' });
        else onPick();
      }}
      onDoubleClick={(e) => {
        const hit = (e.target as Element | null)?.closest?.('button, a, input, select');
        if (hit && hit !== e.currentTarget) return;
        A.openPath(c.path);
      }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && canEdit) {
          e.preventDefault();
          onKeyMove(e.key === 'ArrowLeft' ? -1 : 1);
          return;
        }
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          A.openPath(c.path);
        }
      }}
      onContextMenu={(e) => cardMenu(c, e, requestDone)}
    >
      <div className="t" onClick={canEdit ? (e) => e.stopPropagation() : undefined}>
        <span className="pj-b31-name">
          {canEdit ? (
            <EditorContext.Provider value={editor}>
              <Inline value={c.name} required label="Project’s name" onSave={(v) => saveCard(c, 'name', v)}>
                {c.name}
              </Inline>
            </EditorContext.Provider>
          ) : (
            c.name
          )}
        </span>
        <span className="pj-b31-top-end">
          {pct !== undefined && (
            <span className="pj-ring" aria-label={`${pct}% done`} title={`${pct}% done`} style={{ ['--p' as string]: `${pct}` }}>
              <span>{pct}</span>
            </span>
          )}
          <span className="pj-b31-hover">
            <button
              type="button"
              className="icon-button small"
              aria-label={`Open ${c.name}`}
              title="Open project"
              onClick={(e) => {
                e.stopPropagation();
                A.openPath(c.path, { where: A.whereOf(e) });
              }}
            >
              <Icon name="external" size={13} />
            </button>
            <button
              type="button"
              className="icon-button small"
              aria-label={`More actions for ${c.name}`}
              title="More"
              onClick={(e) => {
                e.stopPropagation();
                openMenu(e.currentTarget, projectMenu(c, requestDone));
              }}
            >
              <Icon name="more" size={13} />
            </button>
          </span>
        </span>
      </div>
      {nextForYou && <div className="pj-b31-next" title={plainText(nextForYou)}>{plainText(nextForYou)}</div>}
      <div className="pj-b31-foot">
        <div className="tags">
          {!finished && (due || c.openNext > 0) && (
            <EditorContext.Provider value={editor}>
              {due &&
                (canEdit ? (
                  <span onClick={(e) => e.stopPropagation()}>
                    <InlineDate value={c.due ?? ''} iso label="Due date" onSave={(v) => saveCard(c, 'due', v)}>
                      <span className={`tag is-plain ${due.tone === 'bad' ? 'is-attention' : 'is-muted'}`}>{due.words}</span>
                    </InlineDate>
                  </span>
                ) : (
                  <span className={`tag is-plain ${due.tone === 'bad' ? 'is-attention' : 'is-muted'}`}>{due.words}</span>
                ))}
              {c.openNext > 0 && (
                <button
                  type="button"
                  className="tag is-plain is-muted ln-count"
                  title="Open these tasks (Ctrl+click: in a new tab)"
                  onClick={(e) => (e.stopPropagation(), A.openTasks(A.whereOf(e), { project: c.path }))}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  {c.openNext} task{c.openNext === 1 ? '' : 's'}
                </button>
              )}
            </EditorContext.Provider>
          )}
        </div>
        {c.owner && (
          <div className="who" onClick={canEdit ? (e) => e.stopPropagation() : undefined}>
            <i className={`miniava ${hashTint(c.owner)}`} aria-hidden="true" title={c.owner}>{initials(c.owner)}</i>
            {canEdit ? (
              <EditorContext.Provider value={editor}>
                <RecordScope at={{ type: 'person', name: c.owner }}>
                  <Inline value={c.owner} label="Owner" compact onSave={(v) => saveCard(c, 'owner', v)}>
                    {first}
                  </Inline>
                </RecordScope>
              </EditorContext.Provider>
            ) : (
              <PersonLink name={c.owner}>{first}</PersonLink>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

type ProjectBoardBy = 'health' | 'status' | 'owner';

/** The board: the same projects in columns by health, status or owner, with fold, WIP limits, keyboard moves and side detail. */
function BoardView({ cards, by, requestDone }: { cards: ProjectCard[]; by: ProjectBoardBy; requestDone: (path: string) => void }) {
  const canEdit = useApp((s) => s.canEdit);
  const [over, setOver] = useState<string | null>(null);
  const [draggingPath, setDraggingPath] = useState<string | null>(null);
  const [pickedPath, setPickedPath] = useState<string | null>(null);
  const [folded, setFolded] = useState<string[]>([]);
  const [limits, setLimits] = useState<Record<string, number>>({});
  const find = (e: React.DragEvent) => cards.find((c) => c.path === e.dataTransfer.getData('text/plain'));

  const cols = useMemo(() => {
    if (by === 'health') {
      return PROJECT_BOARD_COLUMNS.map((col) => ({
        id: col.id,
        label: col.label,
        items: cards.filter((c) => projectBoardColumn({ status: c.status, health: effectiveHealth(c) }) === col.id),
      }));
    }
    if (by === 'owner') {
      const map = new Map<string, ProjectCard[]>();
      for (const c of cards) {
        const key = c.owner?.trim() || 'Unassigned';
        map.set(key, [...(map.get(key) ?? []), c]);
      }
      return [...map.entries()]
        .sort(([a, la], [b, lb]) => (a === 'Unassigned' ? 1 : b === 'Unassigned' ? -1 : lb.length - la.length || a.localeCompare(b)))
        .map(([label, items]) => ({ id: label.toLowerCase(), label, items }));
    }
    return STATUS_COLUMNS.map((id) => ({
      id,
      label: id === 'done' ? 'Done' : cap(id),
      items: cards.filter((c) => statusColumn(c) === id),
    }));
  }, [by, cards]);

  const moveCardToCol = (c: ProjectCard, colId: string) => {
    if (by === 'health') {
      const col = PROJECT_BOARD_COLUMNS.find((x) => x.id === colId);
      if (col && projectBoardColumn({ status: c.status, health: effectiveHealth(c) }) !== col.id) {
        moveProject(c, projectBoardDrop(col.id, c), requestDone);
      }
    } else if (by === 'status') {
      if (statusColumn(c) !== colId) {
        moveProject(c, [{ field: 'status', value: colId === 'done' ? 'done' : colId }], requestDone);
      }
    } else if (by === 'owner') {
      const col = cols.find((x) => x.id === colId);
      if (!col) return;
      const nextOwner = col.label === 'Unassigned' ? '' : col.label;
      if ((c.owner ?? '') !== nextOwner) void saveCard(c, 'owner', nextOwner);
    }
  };

  const toggleFold = (id: string) => setFolded((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));

  const askLimit = async (col: { id: string; label: string }) => {
    const cur = limits[col.id];
    const raw = await prompt(`Projects allowed in “${col.label}”`, { value: cur ? String(cur) : '', placeholder: 'For example: 4', ok: 'Set limit' });
    if (raw === null || raw === undefined) return;
    if (!raw.trim()) {
      setLimits((m) => {
        const next = { ...m };
        delete next[col.id];
        return next;
      });
      return;
    }
    const n = Number(raw.trim());
    if (!Number.isInteger(n) || n < 1) {
      showError(new Error('Enter a whole number of 1 or more.'));
      return;
    }
    setLimits((m) => ({ ...m, [col.id]: n }));
  };

  const picked = pickedPath ? cards.find((c) => c.path === pickedPath) ?? null : null;

  return (
    <div className={`pj-board-stage${picked ? ' has-detail' : ''}`}>
      <div className="boardwrap">
        <div className="board" role="list" aria-label={`Projects by ${by}`}>
          {cols.map((col) => {
            const isFolded = folded.includes(col.id);
            const limit = limits[col.id];
            const overLimit = typeof limit === 'number' && col.items.length > limit;
            if (isFolded) {
              return (
                <div
                  key={col.id}
                  role="listitem"
                  className={`bcol is-folded${over === col.id ? ' is-over' : ''}`}
                  data-col={col.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOver(col.id);
                  }}
                  onDragLeave={() => setOver((o) => (o === col.id ? null : o))}
                  onDrop={(e) => {
                    e.preventDefault();
                    setOver(null);
                    const c = find(e);
                    if (c) moveCardToCol(c, col.id);
                  }}
                >
                  <button type="button" className="tb-fold-strip" aria-expanded={false} title={`Unfold ${col.label}`} onClick={() => toggleFold(col.id)}>
                    <Icon name="chevron" size={12} />
                    <span className="tb-fold-name">{col.label}</span>
                    <span className="c">{col.items.length}</span>
                  </button>
                </div>
              );
            }
            return (
              <div
                key={col.id}
                role="listitem"
                aria-label={`${col.label}, ${col.items.length}`}
                className={`bcol${over === col.id ? ' is-over' : ''}${overLimit ? ' is-over-limit' : ''}`}
                data-col={col.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver(col.id);
                }}
                onDragLeave={() => setOver((o) => (o === col.id ? null : o))}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(null);
                  const c = find(e);
                  if (c) moveCardToCol(c, col.id);
                }}
              >
                <div className="bhead">
                  <button type="button" className="icon-button small pj-bcol-fold" aria-label={`Fold ${col.label}`} aria-expanded onClick={() => toggleFold(col.id)}>
                    <Icon name="chevronDown" size={12} />
                  </button>
                  <span className={`tag is-plain ${col.id === 'off-track' ? 'is-attention is-strong' : col.id === 'at-risk' ? 'is-attention' : 'is-muted'}`}>{col.label}</span>
                  <span className={`c${overLimit ? ' is-warn' : ''}`}>{limit ? `${col.items.length}/${limit}` : col.items.length}</span>
                  <button
                    type="button"
                    className="icon-button small pj-bcol-menu"
                    aria-label={`${col.label} column options`}
                    onClick={(e) =>
                      openMenu(e.currentTarget, [
                        { label: 'Fold column', icon: 'collapse', run: () => toggleFold(col.id) },
                        { label: limit ? `Limit: ${limit} (change)…` : 'Set card limit…', icon: 'task', run: () => void askLimit(col) },
                        ...(canEdit ? [{ label: 'New project…', icon: 'plus' as const, run: () => void openModal({ kind: 'new-project' }) }] : []),
                      ])
                    }
                  >
                    <Icon name="more" size={13} />
                  </button>
                </div>
                {overLimit && (
                  <div className="tb-wip-warn" role="status">
                    Over limit: {col.items.length} projects (limit {limit})
                  </div>
                )}
                <div className="pj-bcol-cards">
                  {col.items.length === 0 ? (
                    <div className="pj-bcol-empty">{over === col.id ? 'Drop project here' : 'No projects'}</div>
                  ) : (
                    col.items.map((c) => (
                      <BoardCard
                        key={c.path}
                        c={c}
                        requestDone={requestDone}
                        picked={pickedPath === c.path}
                        dragging={draggingPath === c.path}
                        onPick={() => setPickedPath((cur) => (cur === c.path ? null : c.path))}
                        onDragState={(active) => setDraggingPath(active ? c.path : null)}
                        onKeyMove={(delta) => {
                          const vis = cols.filter((x) => !folded.includes(x.id));
                          const idx = vis.findIndex((x) => x.id === col.id);
                          const target = vis[idx + delta];
                          if (target) moveCardToCol(c, target.id);
                        }}
                      />
                    ))
                  )}
                </div>
                {canEdit && (
                  <button type="button" className="tb-col-add-btn pj-bcol-add" onClick={() => void openModal({ kind: 'new-project' })}>
                    <Icon name="plus" size={13} /> Add project
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {picked && (
        <aside className="tb-detail pj-board-detail" aria-label="Selected project">
          <header className="tb-detail-head">
            <strong className="pj-board-detail-title">{picked.name}</strong>
            <button type="button" className="btn small pri" onClick={() => A.openPath(picked.path)}>Open</button>
            <button type="button" className="icon-button small" aria-label="Close project panel" onClick={() => setPickedPath(null)}>
              <Icon name="close" size={14} />
            </button>
          </header>
          <div className="tb-detail-record">
            <RecordDetail refTo={{ path: picked.path, type: 'project' }} />
          </div>
        </aside>
      )}
    </div>
  );
}

/** The portfolio timeline (3.1, 9 Dec 2026): a real planner now — bars from start to due, zoom, drag to replan with
 *  Undo, groups and the clashes lane — in views/project/TimelinePlanner.tsx. It reads again when the notes change. */
function TimelinePane({ cards, onClash, clashOpen, onClashOpen, requestDone }: { cards: ProjectCard[]; onClash(n: number): void; clashOpen: boolean; onClashOpen(open: boolean): void; requestDone: (path: string) => void }) {
  return <TimelinePlanner cards={cards} onClash={onClash} clashOpen={clashOpen} onClashOpen={onClashOpen} onMenu={(c, e) => cardMenu(c, e, requestDone)} />;
}

export function ProjectsHome({ tab }: { tab: W.TabState }) {
  const revision = useApp((s) => s.revision);
  const canEdit = useApp((s) => s.canEdit);
  const [cards, setCards] = useState<ProjectCard[] | null>(null);
  const [filter, setFilter] = useState<Filter>(() => (A.takeProjectsAsk() as Filter | null) ?? 'all');
  // A count that opens Projects on its filter (3.1 links, #29) when Projects is already open.
  useEffect(() => {
    const hear = () => {
      const f = A.takeProjectsAsk() as Filter | null;
      if (f) setFilter(f);
    };
    window.addEventListener('nv-projects-ask', hear);
    return () => window.removeEventListener('nv-projects-ask', hear);
  }, []);
  const [view, setView] = useState<ProjectsView>(() => readProjectsView());
  const [by, setBy] = useState<ProjectBoardBy>('health');
  const [query, setQuery] = useState('');
  const [, setClashes] = useState(0);
  const [clashOpen, setClashOpen] = useState(false);
  // The row the pointer or the keys are on: its overview stands beside the list on a wide window.
  const [picked, setPicked] = useState<string | null>(null);
  const previewRows = useRowPreview('data-pick', setPicked);
  // Marking done asks first (p12-close-and-noise round 2): Mark done and both boards go through the shared closer.
  const { closer, requestDone } = useProjectCloser();
  useEffect(() => {
    window.nv.projects.list().then(setCards, showError);
  }, [revision]);
  // Offered folders, never silent (5 Nov 2026, u3 moving-in): folders that read like projects, and claimed-but-
  // unworked files, each with its explicit choice. A kept file stays kept on this PC.
  const [offers, setOffers] = useState<FolderProjectOffer[] | null>(null);
  const [keeps, setKeeps] = useState<string[]>([]);
  useEffect(() => {
    window.nv.projects.folderOffers().then(setOffers, showError);
  }, [revision]);
  useEffect(() => {
    window.nv.state.load<string[]>('project-keeps').then(
      (v) => setKeeps(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []),
      () => {},
    );
  }, []);
  const checks = (cards ?? []).filter((c) => c.thin && !keeps.includes(c.path));
  const offerCount = (offers ?? []).length + checks.length;
  const [offersOpen, setOffersOpen] = useState(false);
  const makeOffer = async (o: FolderProjectOffer) => {
    try {
      await window.nv.projects.fromFolder(o.folder);
      toast(`${o.name} is a project now.`);
    } catch (e) {
      showError(e);
    }
  };
  const keepThin = (path: string) => {
    const next = keeps.includes(path) ? keeps : [...keeps, path];
    setKeeps(next);
    window.nv.state.save('project-keeps', next).catch(() => {});
  };
  const unclaimThin = async (c: ProjectCard) => {
    try {
      await window.nv.projects.unclaim(c.path);
      toast(`${c.name} is a note again.`);
    } catch (e) {
      showError(e);
    }
  };
  const counts = useMemo(() => {
    const list = cards ?? [];
    const live = list.filter((c) => isOpenProject(c.status));
    return { all: live.length, ok: live.filter((c) => healthTone(effectiveHealth(c)) === 'ok').length, warn: live.filter((c) => healthTone(effectiveHealth(c)) === 'warn').length, bad: live.filter((c) => healthTone(effectiveHealth(c)) === 'bad').length, done: list.filter((c) => isFinished(c.status)).length, due: live.filter((c) => isDueSoon(c.due, c.status)).length };
  }, [cards]);
  const q = query.trim();
  // The filters shape the rows and the cards; the board and the timeline group the projects themselves, so they
  // take every project and only the find narrows them.
  const filtered = (cards ?? []).filter((c) => matches(c, filter) && found(c, q));
  const searched = (cards ?? []).filter((c) => found(c, q));
  const shown = ordered(filtered);
  const boardCards = ordered(searched);
  // Finished projects folded at the end, under the live ones (not mixed in, not gone).
  const doneFolded = filter === 'all' && !q ? (cards ?? []).filter((c) => isFinished(c.status)) : [];
  // On hold and ideas fold beside them: out of the open lists and counts, still one click away.
  const heldFolded = filter === 'all' && !q ? (cards ?? []).filter((c) => !isFinished(c.status) && !isOpenProject(c.status)) : [];
  const switchView = (v: ProjectsView) => {
    setView(v);
    writeProjectsView(v);
    // The find box lives on the list: leaving it clears the words, so the other views always show everything.
    if (v !== 'list') setQuery('');
  };

  const standing = useReviewStanding(revision);
  const reviewDue = isReviewDue(standing, new Date(), false);
  const indexStatus = useFileIndexStatus();
  const insideOn = !!indexStatus?.on && indexStatus.projects.some((p) => p.on);
  const { hits: fileHits, busy: filesBusy } = useFileHits(query, { min: 3, limit: 40 });
  usePrefs();

  const setUp = () => void setUpProjectsFromFolder();
  const catchUpAll = () => askInChat('Catch up all my projects: what’s new or changed in each project’s folder since it was last updated? Propose the changes for each.');
  // A project by hand: the New project window, where its shape (a project template) is chosen.
  const newProject = async () => openModal({ kind: 'new-project' });
  // The header contract (Round 2, 4 Nov 2026, the reviewer: nothing may ever overlap the centred search):
  // the buttons below yield one by one from the least used when measured within 12px of the bar (Weekly
  // review first, then New project), and the menu carries exactly the hidden ones — the Due hint rides
  // along, so the signal is not lost. (3 Nov 2026 sweep D hid Weekly review below 1150px of bar; fixed steps
  // could not hold every page, so the real rectangles decide now.)
  const moreItems = (): MenuItem[] => {
    const over = overflowMenuItems(headerOverflowHidden(tab.id), {
      'weekly-review': () => ({ label: 'Weekly review', icon: 'review' as const, hint: reviewDue ? 'Due' : undefined, run: () => A.openWeeklyReview() }),
      'new-project': () => ({ label: 'New project', icon: 'plus' as const, disabled: !canEdit, run: () => void newProject() }),
    });
    return [
    ...over,
    ...(over.length ? [{ separator: true } as const] : []),
    { label: 'Catch up all projects', icon: 'refresh', hint: 'From their folders, in the chat', run: catchUpAll },
    { label: 'Set up more from a folder…', icon: 'folderPlus', disabled: !canEdit, run: () => void setUp() },
    // Start from a template (8.8): a client project, a meeting series and the rest, each in its own folder.
    { label: 'Start from a template…', icon: 'template', disabled: !canEdit, run: () => openStarterPicker() },
    { label: 'Open the portfolio board', icon: 'canvas', hint: 'Every project on a canvas', run: () => void import('./canvas/projectBoards').then((m) => m.openPortfolioBoard()) },
    ];
  };
  const inSearch = () => {
    requestSearch(q);
  };
  const openCount = counts.all;

  return (
    <>
      <ViewHeader tab={tab} menu={moreItems}>
        <button className="btn" data-overflow="weekly-review" data-overflow-order={1} title={reviewDue ? 'This week’s review is waiting: what moved, what slipped, what to chase, and the changes to make' : 'Go over the week across every project: what moved, what slipped, what to chase, and the changes to make'} onClick={() => A.openWeeklyReview()}>
          Weekly review
          {reviewDue && <span className="pill coral" style={{ height: 20 }}>Due</span>}
        </button>
        <button className="btn pri" data-overflow="new-project" data-overflow-order={2} disabled={!canEdit} onClick={() => void newProject()}><Icon name="plus" size={14} /> New project</button>
      </ViewHeader>
      <div className="vscroll">
      {/* The list stands in the frame's column; the board, gallery and timeline run full width (p25 one column). */}
      <div className={`vpage wide${view === 'list' ? ' has-split' : ' full'}`}>
        {/* 3.2: the same icon-tile head as every top-level page. */}
        <PageHead
          icon="layers"
          title="Projects"
          count={view === 'board' ? (boardCards.length > 0 ? boardCards.length : null) : cards && openCount > 0 ? `${openCount} open` : null}
          actions={(
            <span className="seg" role="tablist" aria-label="How the projects are shown">
              {VIEWS.map((v) => (
                <button key={v.id} type="button" role="tab" aria-selected={view === v.id} className={view === v.id ? 'on' : ''} title={`Projects as ${v.label.toLowerCase()}`} onClick={() => switchView(v.id)}>
                  {v.label}
                </button>
              ))}
            </span>
          )}
        />

        {view === 'board' && cards && cards.length > 0 && (
          <div className="pj-board-bar" role="toolbar" aria-label="Project board controls">
            <span className="seg" role="group" aria-label="Group the board by">
              <button type="button" className={by === 'health' ? 'on' : ''} aria-pressed={by === 'health'} onClick={() => setBy('health')}>By health</button>
              <button type="button" className={by === 'status' ? 'on' : ''} aria-pressed={by === 'status'} onClick={() => setBy('status')}>By status</button>
              <button type="button" className={by === 'owner' ? 'on' : ''} aria-pressed={by === 'owner'} onClick={() => setBy('owner')}>By owner</button>
            </span>
            <span className="searchbox pj-board-find">
              <Icon name="search" size={14} />
              <input
                type="search"
                value={query}
                placeholder="Find a project"
                aria-label="Find a project"
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && query) {
                    e.stopPropagation();
                    setQuery('');
                  }
                }}
              />
            </span>
          </div>
        )}

        {/* 3.1: the review asks fold to one line, so the projects lead the page; a click opens them. */}
        {offerCount > 0 && !offersOpen && (
          <button type="button" className="pj-offers-strip" onClick={() => setOffersOpen(true)}>
            <span className="pj-offers-dot" aria-hidden="true" />
            <span className="pj-offers-words">
              {[(offers ?? []).length ? `${(offers ?? []).length} folder${(offers ?? []).length === 1 ? ' looks' : 's look'} like ${(offers ?? []).length === 1 ? 'a project' : 'projects'}` : '', checks.length ? `${checks.length} project file${checks.length === 1 ? '' : 's'} to check` : ''].filter(Boolean).join(' · ')}
              <span className="meta"> · keep them as projects, or not</span>
            </span>
            <span className="pj-offers-go">Review <Icon name="chevron" size={14} /></span>
          </button>
        )}
        {offerCount > 0 && offersOpen && (
          <div className="pj-offers" style={{ marginTop: 14 }}>
            <button type="button" className="btn small pj-offers-hide" onClick={() => setOffersOpen(false)}>Hide</button>
            {(offers ?? []).length > 0 && (
              <section className="card pj-offer-card" aria-label="Folders that look like projects">
                <div className="pj-offer-title">These folders look like projects</div>
                <p className="meta">Notes and tasks, but no project file. Making one writes a single blank file. Nothing else changes.</p>
                {(offers ?? []).map((o) => (
                  <div className="trow" key={o.folder}>
                    <span className="t">
                      <strong>{o.name}</strong> <span className="meta">{o.notes} notes · {o.tasks} open task{o.tasks === 1 ? '' : 's'}</span>
                    </span>
                    <button className="btn small push" disabled={!canEdit} onClick={() => void makeOffer(o)}>
                      Make it a project
                    </button>
                  </div>
                ))}
              </section>
            )}
            {checks.length > 0 && (
              <section className="card pj-offer-card" aria-label="Project files to check">
                <div className="pj-offer-title">Project files to check</div>
                <p className="meta">Claimed as projects, but with no tasks or dates yet. Yours to keep or take back.</p>
                {checks.map((c) => (
                  <div className="trow" key={c.path}>
                    <span className="t">
                      <strong>{c.name}</strong> <span className="meta">{c.path.includes('/') ? c.path.slice(0, c.path.lastIndexOf('/')) : 'Top level'}</span>
                    </span>
                    <button className="btn small push" disabled={!canEdit} onClick={() => keepThin(c.path)}>
                      Keep as project
                    </button>
                    <button className="btn small" disabled={!canEdit} onClick={() => void unclaimThin(c)}>
                      Not a project
                    </button>
                  </div>
                ))}
              </section>
            )}
          </div>
        )}

        {cards === null ? (
          <LoadingRows rows={6} className="is-page" label="Reading your projects" />
        ) : cards.length === 0 && offerCount === 0 ? (
          <EmptyState
            icon="layers"
            title="Your projects, in one place"
            line="Point Ironleaf at the folder your projects live in, and it sets up a page for each: where it’s up to, what’s next, dates, people, risks and files."
            action={{ label: 'Set up from a folder…', icon: 'folderPlus', run: () => void setUp(), disabled: !canEdit }}
            also={{ label: 'One project by hand', icon: 'plus', run: () => void newProject(), disabled: !canEdit }}
          />
        ) : (
          <>
            {view === 'list' && cards.length > 0 && (
              /* The filter tabs scroll sideways in a narrow pane, never wrap (polish round 3, item 5). */
              <div className="chips pj-filter-tabs" role="tablist" aria-label="Which projects" style={{ marginTop: 14 }}>
                {FILTERS.map((f) => {
                  const n = f.id === 'all' ? counts.all : f.id === 'risk' ? counts.warn + counts.bad : f.id === 'track' ? counts.ok : f.id === 'due' ? counts.due : counts.done;
                  return (
                    <button key={f.id} role="tab" aria-selected={filter === f.id} className={`chip pj-filter${filter === f.id ? ' on' : ''}`} onClick={() => setFilter(f.id)}>
                      {f.label}
                      {/* One zero rule on every filter, shared with People and the note foot (3 Nov 2026, fifth-round H1): a zero stays off, like a badge, so Finished never looks like a different kind of filter. */}
                      {showCount(n) ? <span className="n">{n}</span> : null}
                    </button>
                  );
                })}
                <span className="searchbox" style={{ maxWidth: 220, marginLeft: 'auto' }}>
                  <Icon name="search" size={14} />
                  <input
                    type="search"
                    value={query}
                    placeholder="Find a project"
                    aria-label="Find a project"
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && query) {
                        e.stopPropagation();
                        setQuery('');
                      }
                    }}
                  />
                </span>
              </div>
            )}

            {cards.length > 0 && (
            <div style={{ marginTop: 14 }}>
              {view === 'list' &&
                (shown.length === 0 ? (
                  <EmptyState
                    size="panel"
                    icon={q ? 'search' : 'layers'}
                    title={q ? 'No project matches' : 'No projects here'}
                    line={q ? `No project’s name, task or owner matches “${q}”${filter === 'all' ? '' : ' in this filter'}.` : 'None of your projects is in this filter.'}
                    action={q ? { label: 'Clear the search', run: () => setQuery('') } : filter !== 'all' ? { label: 'Show every project', run: () => setFilter('all') } : undefined}
                  />
                ) : (
                  <ListDetail
                rows={shown.length}

                    label="The project chosen"
                    list={
                      <div
                        className="card"
                        style={{ padding: '6px 20px' }}
                        {...previewRows}
                      >
                        {shown.map((c) => (
                          <div key={c.path} className="nv-pick" data-pick={c.path}>
                            <RowView c={c} requestDone={requestDone} />
                          </div>
                        ))}
                      </div>
                    }
                    detail={<RecordDetail refTo={{ path: shown.some((c) => c.path === picked) ? picked! : shown[0].path, type: 'project' }} />}
                  />
                ))}
              {view === 'gallery' &&
                (shown.length === 0 ? (
                  <EmptyState
                    size="panel"
                    icon={q ? 'search' : 'layers'}
                    title={q ? 'No project matches' : 'No projects here'}
                    line={q ? `No project’s name, task or owner matches “${q}”${filter === 'all' ? '' : ' in this filter'}.` : 'None of your projects is in this filter.'}
                    action={q ? { label: 'Clear the search', run: () => setQuery('') } : filter !== 'all' ? { label: 'Show every project', run: () => setFilter('all') } : undefined}
                  />
                ) : (
                  <div className="gal">
                    {shown.map((c) => (
                      <GalleryCard key={c.path} c={c} requestDone={requestDone} />
                    ))}
                  </div>
                ))}
              {view === 'board' && <BoardView cards={boardCards} by={by} requestDone={requestDone} />}
              {view === 'timeline' && <TimelinePane cards={cards} onClash={setClashes} clashOpen={clashOpen} onClashOpen={setClashOpen} requestDone={requestDone} />}
            </div>
            )}

            {(view === 'list' || view === 'gallery') && doneFolded.length > 0 && (
              <details className="pj-done-fold">
                <summary>Finished · {doneFolded.length}</summary>
                {view === 'list' ? (
                  <div className="card" style={{ padding: '6px 20px', marginTop: 8 }}>
                    {doneFolded.map((c) => (
                      <RowView key={c.path} c={c} requestDone={requestDone} />
                    ))}
                  </div>
                ) : (
                  <div className="gal" style={{ marginTop: 8 }}>
                    {doneFolded.map((c) => (
                      <GalleryCard key={c.path} c={c} requestDone={requestDone} />
                    ))}
                  </div>
                )}
              </details>
            )}
            {(view === 'list' || view === 'gallery') && heldFolded.length > 0 && (
              <details className="pj-done-fold">
                <summary>On hold · {heldFolded.length}</summary>
                {view === 'list' ? (
                  <div className="card" style={{ padding: '6px 20px', marginTop: 8 }}>
                    {heldFolded.map((c) => (
                      <RowView key={c.path} c={c} requestDone={requestDone} />
                    ))}
                  </div>
                ) : (
                  <div className="gal" style={{ marginTop: 8 }}>
                    {heldFolded.map((c) => (
                      <GalleryCard key={c.path} c={c} requestDone={requestDone} />
                    ))}
                  </div>
                )}
              </details>
            )}
            {insideOn && q.length >= 3 && view === 'list' && (
              <section className="pj-inside" aria-label="Found inside project files">
                <header className="pj-inside-head">
                  <h2>
                    In project files
                    {fileHits.length > 0 && <span className="pj-count">{fileHits.length >= 40 ? '40+' : fileHits.length}</span>}
                  </h2>
                  {fileHits.length > 0 && (
                    <button className="text-button" onClick={inSearch}>
                      Show in Search
                    </button>
                  )}
                </header>
                <FileIndexLine />
                {fileHits.length === 0 ? (
                  <p className="pj-faint pj-inside-none">{filesBusy ? 'Looking inside the files…' : `No file in your projects’ folders says “${q}”.`}</p>
                ) : (
                  <div className="pj-inside-list">
                    {fileHits.slice(0, 8).map((h) => (
                      <FileHitRow key={`${h.project}:${h.rel}`} hit={h} query={q} compact onOpen={(hit) => showFileHit(hit, fileHits, q)} />
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
      </div>
      {closer}
    </>
  );
}
