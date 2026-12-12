import { isProjectText, parseProject, type Project } from '../../../../shared/project-file';
import { cardLines } from '../../../../shared/canvas-text';
import { dedupeActionRecords, friendlyDate } from '../../../../shared/dash-query';
import { allPanels } from '../../../../shared/dashboard';
// What an ordinary canvas card shows, fitted to its size: a text card's words (wrapping to its width, scrolling inside
// when they run past it); a note card as a preview (its title and first lines) when small and the whole note when
// large; pictures, PDFs, video and sound fitted to the frame; a web link as a designed card. At far zoom a card shows
// only its title on its colour (cardTitle), so a big board still reads.

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { CanvasNode } from '../../../../shared/project-canvas';
import { fileIcon, Icon } from '../../components/Icon';
import { hydrate } from '../../lib/hydrate';
import { renderMarkdown, wikilinkFromClick } from '../../lib/markdownRender';
import { fileUrl, isAudio, isImage, isPdf, isVideo } from '../../lib/resolve';
import * as A from '../../state/actions';
import { docs } from '../../state/docs';
import { useApp } from '../../state/store';
import { usePdfFirstPage } from '../../lib/pdfThumb';
import { firstLines, headingKey, isDocText, parseDoc } from '../../../../shared/doc-file';
import { isDrawingPath } from '../../../../shared/drawing';
import { DrawingPreview } from '../DrawingView';

import { DashboardCard } from './DashboardCard';
import { isViewPath } from '../../../../shared/views';
import { ViewEmbed } from '../saved/ViewEmbed';
import { openDashboardAction, useProjectActionRows } from './projectActions';
import { revealItem } from '../timeline/reveal';

const isNote = (p: string) => /\.md$/i.test(p);

/** A card's title (for far zoom, search and the minimap). */
export function cardTitle(n: CanvasNode): string {
  if (n.type === 'group') return n.label || 'Group';
  if (n.type === 'file' && n.file && n.subpath && isNote(n.file)) return n.subpath.replace(/^#/, '');
  if (n.type === 'file' && n.file) return isNote(n.file) ? A.titleOf(n.file) : A.nameOf(n.file);
  if (n.type === 'link') {
    try {
      return new URL(n.url ?? '').host.replace(/^www\./, '');
    } catch {
      return n.url ?? 'Link';
    }
  }
  const first = cardLines(n.text ?? '').split('\n').find((l) => l.trim()) ?? '';
  return first.replace(/^#+\s*|^[-*+]\s+(\[[ xX]\]\s*)?|[*_`~[\]]/g, '').trim();
}

/** The words a card holds (for search within the canvas). */
export function cardWords(n: CanvasNode): string {
  return [cardTitle(n), n.text ?? '', n.file ?? '', n.url ?? '', n.label ?? ''].join('\n').toLowerCase();
}

function useNoteText(path: string): string | null {
  const revision = useApp((s) => s.revision);
  const [text, setText] = useState<string | null>(docs.text(path) ?? null);
  useEffect(() => {
    let alive = true;
    const now = docs.text(path);
    if (now !== undefined) setText(now);
    else
      window.nv.notes.read(path).then(
        (t) => alive && setText(t),
        () => alive && setText(''),
      );
    const off = docs.subscribe(path, (t) => alive && setText(t));
    return () => {
      alive = false;
      off();
    };
  }, [path, revision]);
  return text;
}

function Markdown({ text, from, onOpen }: { text: string; from: string; onOpen(target: string, newTab: boolean): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const html = useMemo(() => renderMarkdown(text, { from }), [text, from]);
  useEffect(() => {
    if (ref.current && html) void hydrate(ref.current, 1);
  }, [html]);
  return (
    <div
      ref={ref}
      className="markdown canvas-markdown"
      onClick={(e) => {
        const target = wikilinkFromClick(e);
        if (target !== null) {
          e.preventDefault();
          e.stopPropagation();
          onOpen(target, e.ctrlKey || e.metaKey);
        }
      }}
      // Rendered with raw HTML switched off (markdownRender.ts).
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

const stripFront = (t: string) => t.replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/, '');

/** What was said last, what was decided or who is on it: the newest few, each opening where it is in the project. */
function MorePanel({ project, panel, onOpen }: { project: Project; panel: string; onOpen(item: string): void }) {
  const rows = panel === 'People'
    ? project.people.map((p, index) => ({ what: p.name, small: p.role, item: 'people:' + index }))
    : panel === 'Decisions'
      ? newest(project.decisions.map((d, index) => ({ what: d.what, small: [d.date, d.why].filter(Boolean).join(' · '), date: d.date, item: 'decisions:' + index })))
      : newest(project.updates.map((u, index) => ({ what: u.what, small: [u.date, u.from].filter(Boolean).join(' · '), date: u.date, item: 'updates:' + index })));
  if (!rows.length) return <p>{panel === 'People' ? 'Nobody is listed on this project yet.' : panel === 'Decisions' ? 'No decisions recorded.' : 'No updates yet.'}</p>;
  return (
    <ul className="dash-project-items">
      {rows.slice(0, panel === 'People' ? 6 : 4).map((row) => (
        <li key={row.item}>
          <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => onOpen(row.item)}>
            <Icon name={panel === 'People' ? 'person' : panel === 'Decisions' ? 'check' : 'clock'} size={15} />
            <span>{plainWords(row.what)}{row.small && <small>{plainWords(row.small)}</small>}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
const newest = <T extends { date?: string }>(rows: T[]): T[] => rows.toSorted((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
const plainWords = (s: string): string => s.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, to: string, as?: string) => as || to).replace(/[*_`]/g, '');

function ProjectPanel({ path, panel, inDashboard }: { path: string; panel: string; inDashboard?: boolean }) {
  const text = useNoteText(path);
  const rawActions = useProjectActionRows(panel === 'Next actions' || (panel === 'Status' && !inDashboard) ? [path] : []).get(path);
  const actions = rawActions ? dedupeActionRecords(rawActions) : rawActions;
  if (text === null) return <p>Reading project…</p>;
  if (!text.trim()) return <p>Project source unavailable.</p>;
  const project = parseProject(text, path);
  const risks = project.risks.map((risk, index) => ({ risk, index })).filter(({ risk }) => !risk.closed);
  const dates = project.dates.map((date, index) => ({ ...date, item: 'dates:' + index }));
  if (project.due) dates.push({ what: 'Project due', when: project.due, item: 'due' });
  dates.sort((a, b) => a.when.localeCompare(b.when));
  function target(item: string) {
    revealItem(path, item);
    A.openPath(path, { where: 'tab' });
  }
  return (
    <article className="dash-project-panel">
      <h3>{panel}</h3>
      {panel === 'Status' ? (
        <>
          {inDashboard && project.summary && <p className="dash-project-summary">{firstLines(project.summary, 3).join(' ')}</p>}
          {!inDashboard && <div className="dash-numbers">
            <div><strong>{actions?.length ?? '–'}</strong>Open actions</div>
            <div><strong>{risks.length}</strong>Open risks</div>
            <div><strong>{dates.length}</strong>Key dates</div>
          </div>}
          {project.progress !== undefined && (
            <label className="dash-project-progress">
              <span>Completion <strong>{project.progress}%</strong></span>
              <progress max={100} value={project.progress} />
            </label>
          )}
          <dl className="dash-project-facts">
            {project.health && <div><dt>Health</dt><dd>{project.health}</dd></div>}
            {project.status && <div><dt>Status</dt><dd>{project.status}</dd></div>}
            {project.owner && <div><dt>Owner</dt><dd>{project.owner}</dd></div>}
          </dl>
        </>
      ) : panel === 'Next actions' ? (
        actions?.length ? (
          <ul className="dash-project-items">
            {actions.slice(0, 6).map((action) => (
              <li key={action.id}>
                <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => openDashboardAction(action)}>
                  <Icon name="task" size={15} />
                  <span>{action.title}<small>{[action.owner, friendlyDate(action.when || action.due), action.path !== path && A.titleOf(action.path)].filter(Boolean).join(' · ')}</small></span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p>{actions === undefined ? 'Reading actions…' : actions === null ? 'The actions couldn’t be read.' : 'No open actions.'}</p>
      ) : panel === 'Latest updates' || panel === 'Decisions' || panel === 'People' ? (
        <MorePanel project={project} panel={panel} onOpen={target} />
      ) : (
        <>
          <ul className="dash-project-items">
            {risks.slice(0, 3).map(({ risk, index }) => (
              <li key={'r' + index}>
                <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => target('risks:' + index)}>
                  <Icon name="warning" size={15} />
                  <span>{risk.what}<small>{[risk.level, risk.owner].filter(Boolean).join(' · ')}</small></span>
                </button>
              </li>
            ))}
            {dates.slice(0, 3).map((date) => (
              <li key={date.item}>
                <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => target(date.item)}>
                  <Icon name="calendar" size={15} />
                  <span>{date.what}<small>{friendlyDate(date.when)}</small></span>
                </button>
              </li>
            ))}
          </ul>
          {!dates.length && !risks.length && <p>No dates or open risks recorded.</p>}
        </>
      )}
    </article>
  );
}

function NoteOutline({ path }: { path: string }) {
  const text = useNoteText(path);
  if (text === null) return <p>Reading source…</p>;
  if (isProjectText(text)) return <ProjectPanel path={path} panel="Status" />;
  const lines = stripFront(text)
    .replace(/^(?:```|~~~)[^\n]*\n[\s\S]*?^(?:```|~~~).*$/gm, '')
    .split('\n');
  const headings = lines.flatMap((line) => line.match(/^#{1,6}\s+(.+?)\s*$/)?.[1] ?? []);
  const tasks = lines.flatMap((line) => line.match(/^\s*[-*+] \[ \] (.+)/)?.[1] ?? []);
  const lead = lines.find((line) => /^\p{L}/u.test(line.trim()));
  return (
    <article className="dash-project-panel">
      <h3>{A.titleOf(path)}</h3>
      {lead && <p>{lead}</p>}
      {headings.length > 0 && (
        <>
          <small>Sections · {headings.length}</small>
          {headings.slice(0, 5).map((h, i) => (
            <button
              key={i}
              className="text-button dash-next"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => A.openPath(path, { heading: h, where: 'tab' })}
            >
              {h}
            </button>
          ))}
        </>
      )}
      {tasks.length > 0 && (
        <>
          <small>Open tasks · {tasks.length}</small>
          <ul>
            {tasks.slice(0, 4).map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </>
      )}
      {!headings.length && !tasks.length && !lead && <p>Open the source to read this note.</p>}
    </article>
  );
}

function NoteFace({ path, small, onOpen }: { path: string; small: boolean; onOpen(target: string, newTab: boolean): void }) {
  const text = useNoteText(path);
  if (text === null) return <div className="cv-loading" />;
  const body = stripFront(text);
  if (!body.trim()) return <div className="cv-placeholder">An empty note. Double-click to write in it.</div>;
  if (small) {
    // A preview: the first lines as plain words.
    const lines = body
      .split('\n')
      .filter((l) => l.trim() && !/^#\s/.test(l))
      .slice(0, 8)
      .map((l) => l.replace(/^#+\s*|^[-*+]\s+(\[[ xX]\]\s*)?|^>\s?|[*_`~]|!?\[\[([^\]|]+)(\|([^\]]+))?\]\]/g, (_m, _a, target, _b, alias) => (target ? alias || target : '')).trim());
    return (
      <div className="cv-note-preview">
        {lines.map((l, i) => (
          <p key={i}>{l}</p>
        ))}
      </div>
    );
  }
  return <Markdown text={body} from={path} onOpen={onOpen} />;
}

function LinkFace({ url }: { url: string }) {
  let host = url;
  let rest = '';
  try {
    const u = new URL(url);
    host = u.host.replace(/^www\./, '');
    rest = `${u.pathname === '/' ? '' : u.pathname}${u.search}`;
  } catch {
    // As written.
  }
  return (
    <div className="cv-link">
      <span className="cv-link-tile" aria-hidden>
        {host.charAt(0).toUpperCase()}
      </span>
      <span className="cv-link-words">
        <span className="cv-link-host">{host}</span>
        {rest && <span className="cv-link-path">{decodeURIComponent(rest).slice(0, 140)}</span>}
      </span>
      <button className="cv-open icon" title="Open the link" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); window.open(url, '_blank'); }}>
        <Icon name="external" size={14} />
      </button>
    </div>
  );
}

/** A PDF on a canvas: its first page as a picture (light to draw however many there are; drawn once, kept); open it to
 * read the rest. A PDF that can't be drawn shows its name. */
function PdfFace({ path, onOpen }: { path: string; onOpen(target: string, newTab: boolean): void }) {
  const meta = useApp((s) => s.files.find((f) => f.rel === path));
  const { ref, url } = usePdfFirstPage({ rel: path }, meta ? `${meta.mtime}:${meta.size}` : 0);
  return (
    <div className="canvas-pdf-face" ref={ref as React.RefObject<HTMLDivElement>} onDoubleClick={(e) => (e.stopPropagation(), onOpen(path, e.ctrlKey || e.metaKey))} title="Double-click to open it">
      {url ? (
        <img className="canvas-pdf-page" src={url} alt={A.nameOf(path)} draggable={false} />
      ) : (
        <div className="canvas-file-other">
          <Icon name="pdf" size={26} />
          <span>{A.nameOf(path)}</span>
        </div>
      )}
    </div>
  );
}

/** A note's section on a canvas (a file card with "#Heading"): the section's first lines; the heading is the card's
 * title. Opening it opens the note at that heading. */
function SectionFace({ path, heading }: { path: string; heading: string }) {
  const text = useNoteText(path);
  if (text === null) return <div className="cv-loading" />;
  const doc = parseDoc(text, path);
  const key = headingKey(heading);
  const section = doc.sections.find((s) => headingKey(s.heading) === key);
  if (!section) {
    // A heading deeper down (### …): its lines until the next heading.
    const lines = text.split(/\r?\n/);
    const at = lines.findIndex((l) => /^#{1,6}\s/.test(l) && headingKey(l.replace(/^#+\s*/, '')) === key);
    if (at < 0) return <div className="cv-section-empty">This section isn’t in {doc.name} any more. Update the canvas from the doc to tidy it.</div>;
    const end = lines.findIndex((l, i) => i > at && /^#{1,6}\s/.test(l));
    const words = firstLines(lines.slice(at + 1, end < 0 ? undefined : end).join('\n'), 6);
    return <div className="cv-section-face">{words.length ? words.map((w, i) => <p key={i}>{w}</p>) : <span className="cv-section-empty">Nothing written here yet.</span>}</div>;
  }
  const words = firstLines(section.body, 6);
  const subs = (section.body.match(/^###\s+.+$/gm) ?? []).length;
  return (
    <div className="cv-section-face">
      {words.length ? words.map((w, i) => <p key={i}>{w}</p>) : <span className="cv-section-empty">Nothing written here yet.</span>}
      {subs > 0 && <span className="cv-section-sub">{subs === 1 ? '1 part inside' : `${subs} parts inside`}</span>}
    </div>
  );
}

/** A doc on a canvas (src/shared/doc-file.ts): what it is, its summary and its sections, at a glance. */
function DocFace({ path }: { path: string }) {
  const text = useNoteText(path);
  if (text === null) return <div className="cv-loading" />;
  const doc = parseDoc(text, path);
  return (
    <div className="cv-doc-face">
      <span className="doc-kind cv-doc-kind">
        <Icon name="doc" size={12} />
        Doc
      </span>
      <div className="cv-doc-name">{doc.name}</div>
      {doc.about && <div className="cv-doc-about">{doc.about}</div>}
      {doc.summary && <div className="cv-doc-summary">{firstLines(doc.summary, 4).join(' ')}</div>}
      {doc.sections.length > 0 && (
        <div className="cv-doc-sections">
          {doc.sections.slice(0, 8).map((s) => (
            <span key={s.line}>{s.heading}</span>
          ))}
          {doc.sections.length > 8 && <span>+{doc.sections.length - 8}</span>}
        </div>
      )}
    </div>
  );
}

/** Whether a note on a canvas is a doc (its words say so, or it sits in the Docs folder). */
function useIsDoc(path: string): boolean {
  const props = useApp((s) => s.byPath.get(path)?.props);
  const text = docs.text(path);
  return props?.type === 'doc' || (text !== undefined && isDocText(text)) || (/^Docs\/[^/]+\.md$/i.test(path) && !props?.type);
}

function NoteCard({ path, node, onOpen }: { path: string; node: CanvasNode; onOpen(target: string, newTab: boolean): void }) {
  const doc = useIsDoc(path);
  if (node.subpath) return <SectionFace path={path} heading={node.subpath.replace(/^#/, '')} />;
  if (doc) return <DocFace path={path} />;
  return <NoteFace path={path} small={node.width < 300 || node.height < 220} onOpen={onOpen} />;
}

/** An ordinary card's content (not one drawn from a project). */
export const CardFace = memo(function CardFace({ node, board, onOpen, inDashboard }: { node: CanvasNode; board: string; inDashboard?: boolean; onOpen(target: string, newTab: boolean): void }) {
  const file = node.type === 'file' ? node.file ?? '' : '';
  if (node.type === 'text') {
    const source = node.dashboardSource;
    if (source && typeof source === 'object' && 'kind' in source && 'value' in source && typeof source.kind === 'string' && typeof source.value === 'string' && ['folder','tag','budget','pack'].includes(source.kind)) {
      return <DashboardCard inDashboard={inDashboard} canvas={board} card={node.id} source={{
        kind: source.kind, value: source.value,
        metric: 'metric' in source && typeof source.metric === 'string' ? source.metric : undefined,
        actions: 'actions' in source ? source.actions : undefined,
      }} />;
    }
    if (!(node.text ?? '').trim()) return <div className="cv-placeholder">Type, or drop a file</div>;
    return <Markdown text={cardLines(node.text ?? '')} from={board} onOpen={onOpen} />;
  }
  if (node.type === 'link') return <LinkFace url={node.url ?? ''} />;
  if (node.type === 'file') {
    if (isNote(file) && allPanels.some(p => p === node.dashboardPanel)) return <ProjectPanel path={file} panel={String(node.dashboardPanel)} inDashboard={inDashboard} />;
    if (isNote(file) && /^Dashboards\//i.test(board) && !node.subpath) return <NoteOutline path={file}/>;
    if (isViewPath(file)) return <ViewEmbed path={file} part={node.subpath?.replace(/^#/, '')} />;
    if (isNote(file)) return <NoteCard path={file} node={node} onOpen={onOpen} />;
    if (isDrawingPath(file)) return <DrawingPreview path={file} />;
    if (isImage(file)) return <img className="canvas-image" src={fileUrl(file)} alt={A.nameOf(file)} draggable={false} loading="lazy" />;
    if (isPdf(file)) return <PdfFace path={file} onOpen={onOpen} />;
    if (isVideo(file)) return <video className="canvas-video" src={fileUrl(file)} controls />;
    if (isAudio(file)) return <audio className="canvas-audio" src={fileUrl(file)} controls />;
    return (
      <div className="canvas-file-other">
        <Icon name={fileIcon(file)} size={26} />
        <span>{A.nameOf(file)}</span>
      </div>
    );
  }
  return null;
});
