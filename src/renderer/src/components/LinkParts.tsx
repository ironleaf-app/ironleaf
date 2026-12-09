// The small links every view shares (3.1 links, 9 Dec 2026): a person's name reaches their people page, a day opens
// that day in Today, a meeting opens by the one meeting rule, a project opens its page (at a tab when asked). Each is
// a real button in the row's own type (.ln-link, styles/premium-31-links.css), stops its row's own click, and opens
// in a new tab with Ctrl or Cmd (lib/openRules.ts whereOf).

import type { ReactNode } from 'react';
import * as A from '../state/actions';
import { openPersonByName } from '../state/peek';
import { getState, toast } from '../state/store';
import { hoverLink } from './HoverPreview';
import { whereOf, wordParts } from '../lib/openRules';

type Ev = { stopPropagation(): void; ctrlKey?: boolean; metaKey?: boolean };
const stopKeys = (e: { stopPropagation(): void }) => e.stopPropagation();

/** A person's name that opens everything about them. */
export function PersonLink({ name, children, className = '' }: { name: string; children?: ReactNode; className?: string }) {
  const shown = name.trim();
  if (!shown) return <>{children}</>;
  return (
    <button
      type="button"
      className={`ln-link ln-person${className ? ` ${className}` : ''}`}
      onClick={(e: Ev) => (e.stopPropagation(), void openPersonByName(shown, whereOf(e)))}
      onKeyDown={stopKeys}
      title={`Everything about ${shown}`}
    >
      {children ?? shown}
    </button>
  );
}

/** Several people in a line ("Ana, Ben, Cy"), each a link. */
export function PeopleLinks({ names }: { names: readonly string[] }) {
  const list = names.map((n) => n.trim()).filter(Boolean);
  return (
    <span className="ln-list">
      {list.map((n, i) => (
        <PersonLink key={`${n}:${i}`} name={n} />
      ))}
    </span>
  );
}

/** A day (ISO) that opens Today on that day. */
export function DayLink({ iso, children, title }: { iso: string; children: ReactNode; title?: string }) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(iso)) return <>{children}</>;
  return (
    <button type="button" className="ln-link" onClick={(e: Ev) => (e.stopPropagation(), A.openDay(iso.slice(0, 10), whereOf(e)))} onKeyDown={stopKeys} title={title ?? 'Open this day in Today'}>
      {children}
    </button>
  );
}

/** A meeting by its note, opened by the one meeting rule (A.openMeeting). */
export function MeetingLink({ path, children, line }: { path: string; children: ReactNode; line?: number }) {
  return (
    <button
      type="button"
      className="ln-link"
      {...hoverProps(path)}
      onClick={(e: Ev) => (e.stopPropagation(), line ? A.openAtLine(path, line, whereOf(e)) : A.openMeeting(path, whereOf(e)))}
      onKeyDown={stopKeys}
      title="Open the meeting"
    >
      {children}
    </button>
  );
}

/** A project by its file (or by its name, resolved as a link is), at a tab when asked. */
export function ProjectLink({ path, name, section, children, from }: { path?: string; name?: string; section?: string; children?: ReactNode; from?: string }) {
  const words = children ?? name ?? (path ? A.displayName(path) : '');
  if (!path && !name) return <>{words}</>;
  const go = (e: Ev) => {
    e.stopPropagation();
    const where = whereOf(e);
    const at = path ?? A.projectPathByName(name);
    if (!at) return toast(`“${name}” isn’t one of your projects.`);
    void from;
    if (section) return A.openProjectAt(at, section, where);
    A.openPath(at, { where });
  };
  return (
    <button type="button" className="ln-link" onClick={go} onKeyDown={stopKeys} title={`Open ${name ?? (path ? A.displayName(path) : '')}`}>
      {words}
    </button>
  );
}

/** What a room's name field opens (the linkable Inline's `open`): one person; several, a short menu of them. */
export function openPeopleFrom(names: string, e: { ctrlKey?: boolean; metaKey?: boolean; target: HTMLElement }): void {
  const list = names.split(/\s*[,;]\s*|\s+and\s+/).map((n) => n.trim()).filter(Boolean);
  if (list.length <= 1) return void (list[0] && openPersonByName(list[0], whereOf(e)));
  void import('./Menu').then((m) => m.openMenu(e.target, list.map((n) => ({ label: `Everything about ${n}`, icon: 'person' as const, run: () => void openPersonByName(n) }))));
}

/** A project by its name (a room's "Project" field). */
export function openProjectNamed(name: string, e: { ctrlKey?: boolean; metaKey?: boolean }): void {
  const path = A.projectPathByName(name);
  if (path) A.openPath(path, { where: whereOf(e), mode: 'page' });
  else toast(`“${name}” isn’t one of your projects.`);
}

/** A hover preview of a note on any row, chip or pill (3.1 links): the editor's own preview (components/HoverPreview),
 *  so every place that names a note previews it the same way. Spread on the element: `{...hoverProps(path)}`. */
export function hoverProps(path: string | undefined, from?: string): { onMouseEnter?: (e: React.MouseEvent<HTMLElement>) => void } {
  if (!path || !/\.md$/i.test(path)) return {};
  return { onMouseEnter: (e) => hoverLink(path.replace(/\.md$/i, ''), e.currentTarget, from) };
}

/** A tag that opens its page (A.openTag): everything carrying it, across the vault. */
export function TagLink({ tag, children, className = '' }: { tag: string; children?: ReactNode; className?: string }) {
  const name = tag.replace(/^#+/, '').trim();
  if (!name) return <>{children}</>;
  return (
    <button type="button" className={`ln-link ln-tag${className ? ` ${className}` : ''}`} onClick={(e: Ev) => (e.stopPropagation(), A.openTag(name, whereOf(e)))} onKeyDown={stopKeys} title={`Everything tagged #${name}`}>
      {children ?? `#${name}`}
    </button>
  );
}

/** A link inside a task's words: a day opens that day, a person their page, a note itself. A name with no note never
 *  makes one from a row (a person's name says "has no page yet" with Make one, as everywhere else). */
async function openWordLink(target: string, from: string | undefined, where: 'current' | 'tab'): Promise<void> {
  const name = target.split('#')[0].trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(name)) return A.openDay(name, where);
  const path = await window.nv.files.resolve(name, from).catch(() => null);
  if (!path) return openPersonByName(name, where);
  if (getState().byPath.get(path)?.props?.type === 'person') return openPersonByName(getState().byPath.get(path)?.title ?? name, where);
  return A.openLink(target, from, where);
}

/** A task's words with their links live (3.1 links, #17): the shown words, with each [[link]] of the written line
 *  opening its note and each #tag its page. `from` is the task's note, for links that resolve from where they sit. */
export function TaskWords({ shown, written, from }: { shown: string; written: string; from?: string }) {
  const parts = wordParts(shown, written);
  if (parts.every((p) => !p.link && !p.tag)) return <>{shown}</>;
  return (
    <>
      {parts.map((p, i) =>
        p.tag ? (
          <TagLink key={i} tag={p.tag}>{p.text}</TagLink>
        ) : p.link ? (
          <button key={i} type="button" className="ln-link ln-inword" onClick={(e: Ev) => (e.stopPropagation(), void openWordLink(p.link!, from, whereOf(e)))} onKeyDown={stopKeys} title={`Open ${p.link}`}>
            {p.text}
          </button>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}
