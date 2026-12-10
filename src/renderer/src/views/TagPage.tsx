// A tag's page (3.1 links, 9 Dec 2026; audit #16): everything carrying one tag, across the vault, in one place. The
// projects, meetings, people, records and notes tagged with it (or a tag under it: #work keeps #work/clients), grouped
// by what they are with a count each, and the tasks that carry it themselves. Every tag chip and #tag in the app opens
// this page (A.openTag); Ctrl or Cmd opens it in a new tab. The look is styles/premium-31-links.css (.tg-*).

import { useEffect, useMemo, useRef, useState } from 'react';
import type { NoteMeta } from '../../../shared/types';
import type { VaultTask } from '../../../shared/tasks';
import { isProjectProps } from '../../../shared/project-file';
import { dateOf } from '../../../shared/hub';
import { isPrivatePath } from '../../../shared/private';
import { PageHead } from '../components/PageHead';
import { RoomStats, type RoomTone } from '../components/RoomStats';
import { EmptyState } from '../components/EmptyState';
import { Icon, type IconName } from '../components/Icon';
import { hoverProps, TagLink, TaskWords } from '../components/LinkParts';
import { roomOf, tagName, tagPage, tasksWithTag, TAG_KINDS, whereOf, type TagKind } from '../lib/openRules';
import * as A from '../state/actions';
import { openInRoom } from '../state/modules';
import { openPersonByName } from '../state/peek';
import { requestSearch } from '../state/modals';
import { meetingMenu, showRowMenu, taskMenu } from '../components/rowMenus';
import { useApp, usePrefs } from '../state/store';
import type * as W from '../state/workspace';

const KIND_TONE: Record<TagKind | 'task', RoomTone> = { project: 'ok', meeting: 'meet', person: 'wait', record: 'risk', note: 'note', task: 'due' };
const KIND_ICON: Record<TagKind, IconName> = { project: 'layers', meeting: 'calendar', person: 'person', record: 'views', note: 'notes' };
/** Rows a card shows before its Show all. */
const SHOWN = 12;
/** A card with more rows than this spans two columns on a wide window and lays its rows out in two (polish 2). */
const BIG = 6;

/** Names shown more than once in one card ("Work Hub" for a project and its status note): each gets told apart. */
function twins(list: NoteMeta[]): Set<string> {
  const seen = new Map<string, number>();
  for (const n of list) seen.set((n.label || n.title).toLowerCase(), (seen.get((n.label || n.title).toLowerCase()) ?? 0) + 1);
  return new Set([...seen].filter(([, c]) => c > 1).map(([k]) => k));
}

/** What tells a twin apart: its own file name when the label hides it, else the folder it sits in. */
function twinWords(n: NoteMeta): string {
  if (n.label && n.label !== n.title) return n.title;
  return A.folderOf(n.path).split('/').slice(-2).join(' › ') || 'Top folder';
}

const dayWords = (ms?: number) => (ms ? new Date(ms).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: new Date(ms).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }) : '');

/** What a row opens: a project its page, a meeting by the one meeting rule, a person their page, a record its room. */
function openRow(kind: TagKind, n: NoteMeta, e: React.MouseEvent | React.KeyboardEvent): void {
  const where = whereOf(e);
  if (kind === 'project') return A.openPath(n.path, { where, mode: 'page' });
  if (kind === 'meeting') return A.openMeeting(n.path, where);
  if (kind === 'person') return void openPersonByName(n.title, where);
  if (kind === 'record' && openInRoom(n.path, where)) return;
  A.openPath(n.path, { where });
}

/** The quiet words under a row's name: a meeting's day, a record's room, a note's folder; and when it last changed. */
function subOf(kind: TagKind, n: NoteMeta): string {
  const type = typeof n.props?.type === 'string' ? n.props.type : '';
  const date = typeof n.props?.date === 'string' ? n.props.date : '';
  const folder = A.folderOf(n.path).split('/').pop() ?? '';
  const facts = kind === 'project' ? [n.props?.status, n.props?.health].filter((v): v is string => typeof v === 'string' && !!v.trim()).join(' · ') : '';
  const where = kind === 'project' ? facts : kind === 'meeting' && date ? date.slice(0, 10) : kind === 'record' ? `In ${roomOf(type)?.name ?? type}` : kind === 'person' ? (type === 'person' ? '' : 'Organisation') : folder;
  const changed = dayWords(n.mtime);
  return [where, changed && `changed ${changed}`].filter(Boolean).join(' · ');
}

export function TagPage({ tab }: { tab: W.TabState }) {
  const tag = tagName((tab.path ?? '').replace(/^tag:/, ''));
  const notes = useApp((s) => s.notes);
  const revision = useApp((s) => s.revision);
  const templates = usePrefs().templatesFolder ?? '';
  const [tasks, setTasks] = useState<VaultTask[] | null>(null);
  const [open, setOpen] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    let live = true;
    const t = window.setTimeout(() => void window.nv.tasks.view().then((d) => live && setTasks(d.tasks), () => live && setTasks([])), tasks ? 200 : 0);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [revision]);

  const kept = useMemo(() => notes.filter((n) => !isPrivatePath(n.path) && !(templates && n.path.startsWith(`${templates}/`))), [notes, templates]);
  const page = useMemo(() => tagPage(kept, tag, (n) => isProjectProps(n.props)), [kept, tag]);
  const tagged = useMemo(() => (tasks ? tasksWithTag(tasks, tag) : []), [tasks, tag]);
  const openTasks = tagged.filter((t) => !t.done).length;
  const total = page.total + tagged.length;

  // Within this page only: two tag pages side by side each jump in their own pane.
  const pageRef = useRef<HTMLDivElement | null>(null);
  const goto = (kind: string) => pageRef.current?.querySelector(`[data-kind="${kind}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  const more = (id: string) => setOpen((s) => new Set(s).add(id));

  return (
    <div className="nv-page-scroll">
      <div className="tg-page" ref={pageRef}>
        <PageHead
          className="rm31-head tg-head"
          icon="hash"
          title={`#${tag}`}
          lead={total ? `Everything tagged #${tag}, and the tags under it, across your notes, tasks, projects, meetings, people and records.` : undefined}
          stats={
            total ? (
              <RoomStats
                label={`What carries #${tag}`}
                // 3.2: one tile says "1 note", never "1 Notes".
                items={[
                  ...page.groups.map((g) => {
                    const one = TAG_KINDS.find((k) => k.id === g.kind)?.one ?? g.label;
                    const words = g.notes.length === 1 ? one : g.label;
                    return { n: g.notes.length, label: words, tone: KIND_TONE[g.kind], run: () => goto(g.kind), title: `Go to the ${words.toLowerCase()}` };
                  }),
                  tagged.length ? { n: openTasks, label: openTasks === 1 ? 'Open task' : 'Open tasks', tone: KIND_TONE.task, run: () => goto('task'), title: 'Go to the tasks' } : null,
                ]}
              />
            ) : undefined
          }
          actions={
            <>
              <button type="button" className="btn small" onClick={(e) => A.openTasks(whereOf(e), { tag })} title={`Tasks, filtered to #${tag}`}>
                <Icon name="task" size={13} /> Open in Tasks
              </button>
              <button type="button" className="btn small" onClick={() => requestSearch(`tag:#${tag}`)} title={`Search inside notes for #${tag}`}>
                <Icon name="search" size={13} /> Search
              </button>
            </>
          }
        />

        {(page.below.length > 0 || page.beside.length > 0) && (
          <div className="tg-related">
            {page.below.length > 0 && (
              <div className="tg-chips" role="group" aria-label="Tags under it">
                <span className="tg-chips-label">Under it</span>
                {page.below.map((t) => (
                  <TagLink key={t.tag} tag={t.tag} className="tg-chip">
                    #{t.tag} <span className="tg-chip-n">{t.count}</span>
                  </TagLink>
                ))}
              </div>
            )}
            {page.beside.length > 0 && (
              <div className="tg-chips" role="group" aria-label="Often with it">
                <span className="tg-chips-label">Often with</span>
                {page.beside.map((t) => (
                  <TagLink key={t.tag} tag={t.tag} className="tg-chip">
                    #{t.tag} <span className="tg-chip-n">{t.count}</span>
                  </TagLink>
                ))}
              </div>
            )}
          </div>
        )}

        {!total ? (
          tasks === null ? null : (
            <EmptyState icon="hash" title={`Nothing carries #${tag}`} line="Write the tag in a note or a task, or in a note's tags, and it gathers here." action={{ label: 'Search for it', run: () => requestSearch(`tag:#${tag}`) }} />
          )
        ) : (
          <div className="tg-grid">
            {tagged.length > 0 && (
              <section className="tg-card" data-kind="task" data-size={tagged.length > BIG ? 'big' : undefined} aria-label="Tasks">
                <header className="tg-card-head">
                  <h2>Tasks</h2>
                  <span className="tg-count">{tagged.length}</span>
                  <button type="button" className="ln-link tg-card-go" onClick={(e) => A.openTasks(whereOf(e), { tag })}>
                    Open in Tasks
                  </button>
                </header>
                <ul className="tg-rows">
                  {(open.has('tasks') ? tagged : tagged.slice(0, SHOWN)).map((t) => (
                    <li key={t.key} className={`tg-row${t.done ? ' is-done' : ''}`} onContextMenu={(e) => showRowMenu(e, taskMenu(t))}>
                      <span className="tg-row-icon" aria-hidden="true">
                        <Icon name={t.done ? 'check' : 'task'} size={13} />
                      </span>
                      <span className="tg-row-main">
                        <span className="tg-row-name">
                          <TaskWords shown={t.words} written={t.text} from={t.path} />
                        </span>
                        <span className="tg-row-sub">
                          <button type="button" className="ln-link" {...hoverProps(t.path)} onClick={(e) => A.openAtLine(t.path, t.line, whereOf(e))} title="Open it at its line">
                            {t.title}
                          </button>
                          {t.due ? ` · due ${dayWords(dateOf(t.due).getTime())}` : ''}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
                {!open.has('tasks') && tagged.length > SHOWN && (
                  <button type="button" className="tg-more" onClick={() => more('tasks')}>
                    Show all {tagged.length}
                  </button>
                )}
              </section>
            )}
            {page.groups.map((g) => {
              const twin = twins(g.notes);
              return (
              <section key={g.kind} className="tg-card" data-kind={g.kind} data-size={g.notes.length > BIG ? 'big' : undefined} aria-label={g.label}>
                <header className="tg-card-head">
                  <h2>{g.label}</h2>
                  <span className="tg-count">{g.notes.length}</span>
                </header>
                <ul className="tg-rows">
                  {(open.has(g.kind) ? g.notes : g.notes.slice(0, SHOWN)).map((n) => (
                    <li key={n.path} className="tg-row" onContextMenu={g.kind === 'meeting' ? (e) => showRowMenu(e, meetingMenu(n.path)) : undefined}>
                      <span className="tg-row-icon" aria-hidden="true">
                        <Icon name={KIND_ICON[g.kind]} size={13} />
                      </span>
                      <span className="tg-row-main">
                        <button type="button" className="ln-link tg-row-name" {...hoverProps(n.path)} onClick={(e) => openRow(g.kind, n, e)} title={TAG_KINDS.find((k) => k.id === g.kind)?.one === 'person' ? `Everything about ${n.title}` : `Open ${n.title}`}>
                          {n.label || n.title}
                          {twin.has((n.label || n.title).toLowerCase()) && <span className="tg-row-twin">{twinWords(n)}</span>}
                        </button>
                        <span className="tg-row-sub" title={subOf(g.kind, n)}>{subOf(g.kind, n)}</span>
                      </span>
                      <span className="tg-row-tags">
                        {n.tags
                          .filter((t) => tagName(t).toLowerCase() !== tag.toLowerCase())
                          .slice(0, 3)
                          .map((t) => (
                            <TagLink key={t} tag={t} className="tg-mini" />
                          ))}
                      </span>
                    </li>
                  ))}
                </ul>
                {!open.has(g.kind) && g.notes.length > SHOWN && (
                  <button type="button" className="tg-more" onClick={() => more(g.kind)}>
                    Show all {g.notes.length}
                  </button>
                )}
              </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
