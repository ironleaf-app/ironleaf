// What is on each card: words, notes, pictures and files, shapes and tables, and the cards of a project's own canvas.
// Buttons and links on a card work where they are; everything else about it is the paper's (hands.ts).

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cardLines } from '../../../../../shared/canvas-text';
import { firstLines, headingKey, isDocText, parseDoc } from '../../../../../shared/doc-file';
import { isDrawingPath } from '../../../../../shared/drawing';
import { dueDayWords } from '../../../../../shared/hub';
import { columnOf, parseItem, type CanvasNode, type ItemSection } from '../../../../../shared/project-canvas';
import type { Project, ProjectDate, ProjectDocument, ProjectNext, ProjectPerson, ProjectRisk } from '../../../../../shared/project-file';
import type { VaultTask } from '../../../../../shared/tasks';
import { isViewPath } from '../../../../../shared/views';
import { plural } from '../../../../../shared/words';
import { isEnterKey } from '../../../lib/enterKey';
import { renderInline } from '../../../lib/markdownRender';
import { usePdfFirstPage } from '../../../lib/pdfThumb';
import { dueWords, readDate, shortDate } from '../../../lib/projectLook';
import { fileUrl, isAudio, isImage, isPdf, isVideo } from '../../../lib/resolve';
import { findCardTask } from '../../../lib/taskCards';
import * as A from '../../../state/actions';
import { docs } from '../../../state/docs';
import { showError, toast, useApp } from '../../../state/store';
import { cardTitle, useNoteText } from '../../../views/canvas/cardText';
import { isFreeText, isShape, isSticky, isTable, nodeMeta } from '../../../views/canvas/whiteboard/model';
import { shapeGeometry } from '../../../views/canvas/whiteboard/shapes';
import { Icon } from '../../../components/Icon';
import { Meter, Tick } from '../../kit/parts';
import { DrawingPreview } from '../drawing/Preview';
import { useCanvas, type Canvas } from './board';
import { Marked } from '../../work/Marked';
import { Drawn, isDrawn } from './drawn';
import { fitSize, inkOf, isNotePath, type CNode } from './look';
import { groupedBy, pickField, pickLevel, projectOf, sentence, toggleStep } from './projects';

export type Kind = 'text' | 'sticky' | 'words' | 'shape' | 'table' | 'note' | 'picture' | 'pdf' | 'video' | 'audio' | 'drawing' | 'link' | 'file' | 'board' | 'fact' | 'project' | 'task';
export function kindOf(n: CNode | CanvasNode): Kind {
  const part = n.neuralvault?.part;
  if (part === 'project' || part === 'portfolio-project') return 'project';
  if (part === 'task') return 'task';
  if (part && part !== 'doc' && part !== 'section') return 'fact';
  if (isDrawn(n)) return 'board';
  if (n.type === 'link') return 'link';
  if (n.type === 'file') {
    const f = n.file ?? '';
    return isNotePath(f) ? 'note' : isDrawingPath(f) ? 'drawing' : isImage(f) ? 'picture' : isPdf(f) ? 'pdf' : isVideo(f) ? 'video' : isAudio(f) ? 'audio' : 'file';
  }
  return isShape(n) ? 'shape' : isFreeText(n) ? 'words' : isTable(n) ? 'table' : isSticky(n) ? 'sticky' : 'text';
}
/** Cards that say what they are at any size, so they are never swapped for a name far out. */
export const ALWAYS: ReadonlySet<Kind> = new Set<Kind>(['shape', 'words', 'table', 'picture', 'drawing', 'pdf']);

// ── Words ──

/** Where words that run past their card stop, so no line is cut through: after the last whole line (or before a
 *  table, a picture or a quote that doesn't fit) with room left to say there is more. Null when they all fit. */
function cutAt(el: HTMLElement): number | null {
  if (el.scrollHeight - el.clientHeight < 7) return null;
  const most = el.clientHeight - 20;
  const box = el.getBoundingClientRect();
  const k = box.height / el.offsetHeight || 1;
  const last = box.top + most * k;
  let block: Element = el;
  for (;;) {
    const over = [...block.children].find((x) => x.getBoundingClientRect().bottom > last);
    if (!over || el.closest<HTMLElement>('.cv-card')?.style.rotate) return most;
    if (over.matches('div, ul, ol, li:has(> :is(p, ul, ol))') && !/callout|embed/.test(over.className)) {
      block = over;
      continue;
    }
    const { top } = over.getBoundingClientRect();
    const words = document.createRange();
    words.selectNodeContents(over);
    const whole = over.matches('p, li, h1, h2, h3, h4, h5, h6') || top - box.top < (most * k) / 3 ? [...words.getClientRects()].map((r) => r.bottom).filter((y) => y <= last) : [];
    return Math.max(0, Math.min(last, Math.max(top - 2 * k, ...whole)) - box.top) / k;
  }
}
/** Every card's words are looked at together, once the page is laid out: when they arrive, and when they or their card
 *  change size. */
let sizes: ResizeObserver | null = null;
const watch = () => (sizes ??= new ResizeObserver((seen) => {
  const cuts = [...new Set(seen.map((x) => x.target.closest<HTMLElement>('.cv-in')!))].map((x) => [x, cutAt(x)] as const);
  for (const [x, cut] of cuts) {
    x.toggleAttribute('data-more', cut !== null);
    if (cut !== null) x.style.setProperty('--cut', `${cut}px`);
  }
}));
/** Words on a card: they scroll once it is chosen. */
function Words({ children, of }: { children: ReactNode; of: unknown }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const both = [ref.current!, ...ref.current!.children];
    both.forEach((x) => watch().observe(x));
    return () => both.forEach((x) => watch().unobserve(x));
  }, [of]);
  return <div ref={ref} className="cv-in"><div>{children}</div></div>;
}
const Md = ({ text, from }: { text: string; from: string }) => <Words of={text}><Marked text={text} from={from} /></Words>;
const Inline = ({ text, from }: { text: string; from: string }) => <span dangerouslySetInnerHTML={{ __html: useMemo(() => renderInline(text, { from }), [text, from]) }} />;

const plainSize = { s: 13, m: 15, l: 19, xl: 25 } as const;

/** The box words are typed in on a shape, a sticky or straight on the paper. */
export function TypeIn({ node, onChange, onDone }: { node: CNode; onChange(text: string, height: number): void; onDone(text: string): void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    box.current?.focus({ preventScroll: true });
    box.current?.setSelectionRange(1e6, 1e6);
  }, []);
  return (
    <textarea
      ref={box}
      className="cv-typein"
      value={node.text ?? ''}
      placeholder="Write here"
      aria-label="Its words"
      onChange={(e) => onChange(e.target.value, e.target.scrollHeight - 12)}
      onBlur={(e) => onDone(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key !== 'Escape' && !(isEnterKey(e) && (e.ctrlKey || e.metaKey))) return;
        e.preventDefault();
        onDone(e.currentTarget.value);
      }}
    />
  );
}

/** A shape drawn in ink with its words inside it, as big as fits. */
export function Shape({ node, children }: { node: CNode; children?: ReactNode }) {
  const m = nodeMeta(node)!;
  const g = useMemo(() => shapeGeometry(m.shape ?? 'rectangle', node.width, node.height, 2), [m.shape, node.width, node.height]);
  const w = node.width * (1 - g.inset.left - g.inset.right);
  const h = node.height * (1 - g.inset.top - g.inset.bottom);
  const most = plainSize[m.textSize ?? 'm'];
  const fill = m.fillMode === 'none' || m.fill === 'none' ? 'none' : m.fill && m.fill !== 'surface' ? (m.fillMode === 'solid' ? 'full' : 'soft') : undefined;
  return (
    <div className="cv-shape" data-fill={fill} style={{ ['--fill' as string]: /^[1-6]$/.test(m.fill ?? '') ? `var(--cv-p${m.fill})` : undefined, ['--line' as string]: m.stroke === 'none' ? 'none' : inkOf(m.stroke) }}>
      <svg viewBox={`0 0 ${node.width} ${node.height}`} aria-hidden="true" data-dashed={m.strokeStyle === 'dashed' || undefined}><path d={g.body} />{g.detail && <path d={g.detail} fill="none" />}</svg>
      <div className="cv-shape-in" data-bold={m.bold || undefined} style={{ inset: `${node.height * g.inset.top}px ${node.width * g.inset.right}px ${node.height * g.inset.bottom}px ${node.width * g.inset.left}px`, textAlign: m.textAlign === 'centre' || !m.textAlign ? 'center' : m.textAlign, ['--fits' as string]: `${fitSize(node.text ?? '', w - 8, h - 4, most, 8)}px`, ['--most' as string]: `${fitSize(node.text ?? '', w - 8, h - 4, 46, 8)}px` }}>
        {children ?? <p>{node.text}</p>}
      </div>
    </div>
  );
}
export function PlainWords({ node, children }: { node: CNode; children?: ReactNode }) {
  const m = nodeMeta(node);
  return (
    <div className="cv-plain-words" data-bold={m?.bold || undefined} style={{ color: inkOf(node.color), fontSize: plainSize[m?.textSize ?? 'l'], textAlign: m?.textAlign === 'centre' ? 'center' : m?.textAlign }}>
      {children ?? (node.text?.trim() ? <p>{node.text}</p> : <p className="cv-quiet">Words</p>)}
    </div>
  );
}
export function Sticky({ node, children }: { node: CNode; children?: ReactNode }) {
  const { text = '', width, height } = node;
  const size = nodeMeta(node)?.textSize;
  return (
    <div className="cv-in cv-sticky" style={{ fontSize: fitSize(text, width - 28, height - 26, size ? plainSize[size] : 19, 11) }}>
      {children ?? (text.trim() ? text.split('\n').map((l, i) => <p key={i}>{l || ' '}</p>) : <p className="cv-quiet">Write on it</p>)}
    </div>
  );
}

/** A table written in where it stands: Tab and Enter go from cell to cell and add a row at the end. */
export function Table({ c, node }: { c: Canvas; node: CNode }) {
  const { rows, headers } = nodeMeta(node)!.table!;
  const box = useRef<HTMLDivElement>(null);
  const cols = Math.max(1, ...rows.map((r) => r.length));
  // The card is as tall as its rows.
  useLayoutEffect(() => {
    const h = Math.ceil(box.current?.offsetHeight ?? 0);
    if (h > 20 && Math.abs(h - node.height) > 2 && c.board) c.show({ ...c.board, nodes: c.board.nodes.map((n) => (n.id === node.id ? { ...n, height: h } : n)) });
  }, [c, node]);
  const go = (r: number, col: number) => requestAnimationFrame(() => box.current?.querySelector<HTMLTextAreaElement>(`[data-cell="${r}:${col}"]`)?.select());
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>, r: number, col: number) => {
    e.stopPropagation();
    if (e.key === 'Escape') return c.focus();
    const tab = e.key === 'Tab';
    if (!tab && (!isEnterKey(e) || e.shiftKey)) return;
    e.preventDefault();
    const at = tab ? r * cols + col + (e.shiftKey ? -1 : 1) : (r + 1) * cols + col;
    if (at < 0) return;
    if (at >= rows.length * cols) c.change({ type: 'table-edit', id: node.id, action: 'add-row' });
    go(Math.floor(at / cols), at % cols);
  };
  return (
    <div ref={box} className="cv-table">
      <i title="Hold here to move the table" />
      <table>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r}>
              {Array.from({ length: cols }, (_, col) => {
                const Cell = headers && !r ? 'th' : 'td';
                return <Cell key={col}><textarea rows={1} data-cell={`${r}:${col}`} value={row[col] ?? ''} readOnly={!c.canEdit} aria-label={`Row ${r + 1}, column ${col + 1}`} onFocus={() => c.choose([node.id])} onChange={(e) => c.change({ type: 'table-edit', id: node.id, action: 'set-cell', row: r, col, value: e.target.value })} onKeyDown={(e) => onKeyDown(e, r, col)} /></Cell>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Notes and files ──

const front = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/;
/** The part of a note under one heading, whatever its level. */
function under(text: string, heading: string): string | null {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => /^#{1,6}\s/.test(l) && headingKey(l.replace(/^#+\s*/, '')) === headingKey(heading));
  if (at < 0) return null;
  const level = /^#+/.exec(lines[at])![0].length;
  const end = lines.findIndex((l, i) => i > at && (/^(#{1,6})\s/.exec(l)?.[1].length ?? 9) <= level);
  return lines.slice(at + 1, end < 0 ? undefined : end).join('\n');
}

function Note({ node }: { node: CanvasNode }) {
  const path = node.file!;
  const text = useNoteText(path);
  const type = useApp((s) => s.byPath.get(path)?.props?.type);
  const here = useApp((s) => s.byPath.has(path));
  const heading = node.subpath?.replace(/^#/, '');
  const name = <b className="cv-card-name">{cardTitle(node)}</b>;
  const isDoc = type === 'doc' || (text !== null && isDocText(text)) || (/^Docs\/[^/]+\.md$/i.test(path) && !type);
  if (text === null) return name;
  if (isDoc && !heading) {
    const doc = parseDoc(docs.text(path) ?? text, path);
    return (
      <>
        {name}
        <Words of={text}>
          {doc.about && <p className="cv-quiet">{doc.about}</p>}
          {doc.summary && <p>{firstLines(doc.summary, 4).join(' ')}</p>}
          <ol className="cv-parts">{doc.sections.map((s) => <li key={s.line}>{s.heading}</li>)}</ol>
        </Words>
      </>
    );
  }
  const part = heading ? under(text, heading) : text.replace(front, '').replace(/^\s*#\s+.*\n?/, '');
  if (part === null) return <>{name}<p className="cv-quiet">This part isn’t in {A.titleOf(path)} any more.</p></>;
  if (!part.trim()) return <>{name}<p className="cv-quiet">{here || text ? 'Nothing written here yet.' : 'There’s no note here by this name.'}</p></>;
  if (heading || node.width < 300 || node.height < 220) return <>{name}<Words of={part}>{firstLines(part, 8).map((l, i) => <p key={i}>{l}</p>)}</Words></>;
  return <>{name}<Md text={part} from={path} /></>;
}

function Pdf({ path }: { path: string }) {
  const version = useApp((s) => s.files.find((f) => f.rel === path));
  const { ref, url } = usePdfFirstPage({ rel: path }, version ? `${version.mtime}:${version.size}` : 0);
  return <div ref={ref as React.RefObject<HTMLDivElement>} className="cv-pdf">{url ? <img src={url} alt="" draggable={false} /> : <Icon name="pdf" size={26} />}<b>{A.titleOf(path)}</b></div>;
}
function Link({ url = '' }: { url?: string }) {
  const u = URL.canParse(url) ? new URL(url) : null;
  const rest = u ? decodeURIComponent(`${u.pathname === '/' ? '' : u.pathname}${u.search}`) : '';
  return <a className="cv-web" href={url} target="_blank" rel="noreferrer" draggable={false}><b>{u ? u.host.replace(/^www\./, '') : url}</b>{rest && <small>{rest.replace(/^\/|[-_]/g, ' ').trim()}</small>}</a>;
}

/** A file in a project's own folder, as an address the window can show. */
function pcFileUrl(folder: string, rel: string): string {
  const parts = `${folder.replace(/\\/g, '/').replace(/\/$/, '')}/${rel.replace(/\\/g, '/')}`.split('/');
  const at = parts.map((p, i) => (i === 0 && /^[a-z]:$/i.test(p) ? p : encodeURIComponent(p))).join('/');
  return at.startsWith('/') ? `file://${at}` : `file:///${at}`;
}
function FolderFile({ c, rel, what }: { c: Canvas; rel: string; what?: string }) {
  const folder = useCanvas(c, (s) => s.project?.project.folder);
  const name = rel.split(/[\\/]/).pop()!;
  if (folder && isImage(rel)) return <figure className="cv-photo"><img src={pcFileUrl(folder, rel)} alt={what || name} draggable={false} /><figcaption>{what || name}</figcaption></figure>;
  return <><b className="cv-card-name">{name}</b><p className="cv-quiet">{what || 'In the project’s folder'}</p></>;
}

// ── Cards drawn from a project ──

function ProjectCard({ c, node, path }: { c: Canvas; node: CNode; path: string }) {
  const small = node.neuralvault?.part === 'portfolio-project';
  const p: Project | undefined = useCanvas(c, (s) => (small ? s.entries?.find((e) => e.path === path)?.project : s.project?.project));
  const by = useCanvas(c, (s) => groupedBy(s.board));
  const loading = useCanvas(c, (s) => (small ? !s.entries : !s.project));
  if (!p) return <><b className="cv-card-name">{A.titleOf(path)}</b>{!loading && <p className="cv-quiet">This project isn’t there any more.</p>}</>;
  const open = p.next.filter((n) => !n.done);
  const due = dueWords(p.due, p.status);
  const field = (name: 'health' | 'status', words: string) => <button type="button" className="cv-set" data-tone={/off track|risk/i.test(p.health ?? '') && name === 'health' ? 'bad' : undefined} disabled={!c.canEdit} title={sentence(name)} onClick={(e) => pickField(c, path, name, e.currentTarget)}>{words}</button>;
  return (
    <>
      <b className="cv-card-name">{p.name}</b>
      <p className="cv-facts">
        {!(small && by === 'health') && field('health', p.health ? sentence(p.health) : 'No health yet')}
        {!(small && by === 'status') && field('status', p.status ? sentence(p.status) : 'No status')}
        {due && <span data-late={due.tone === 'bad' || undefined}>{due.words}</span>}
      </p>
      {small ? <p>{open[0]?.what ?? <span className="cv-quiet">Nothing next written down</span>}</p> : p.summary && <p className="cv-summary">{firstLines(p.summary, 3).join(' ')}</p>}
      {!small && p.progress !== undefined && <button type="button" className="cv-far-through" disabled={!c.canEdit} title="How far through" onClick={(e) => pickField(c, path, 'progress', e.currentTarget)}><Meter done={p.progress} of={100} say={`${p.progress}%`} /></button>}
      <p className="cv-facts cv-last">{p.owner && <span>{p.owner}</span>}<span>{open.length ? `${open.length} next` : 'Nothing open'}</span>{!!p.risks.length && <span>{plural(p.risks.length, 'risk', 'risks')}</span>}</p>
    </>
  );
}

function Fact({ c, node, section }: { c: Canvas; node: CNode; section: ItemSection }) {
  const item = parseItem(section, node.text ?? '');
  const from = projectOf(c) ?? '';
  if (!item) return null;
  if (section === 'next') {
    const n = item as ProjectNext;
    const late = !n.done && dueWords(n.when)?.tone === 'bad';
    return <div className="cv-todo" data-done={n.done || undefined}><Tick on={!!n.done} name={n.what} disabled={!c.canEdit} onChange={() => toggleStep(c, node)} /><div><p><Inline text={n.what} from={from} /></p>{(n.who || n.when) && <p className="cv-facts">{n.who && <span>{n.who}</span>}{n.when && <span data-late={late || undefined}>by {n.when}</span>}</p>}</div></div>;
  }
  if (section === 'dates') {
    const d = item as ProjectDate;
    const at = readDate(d.when);
    return <><p className="cv-facts"><b>{at === null ? d.when : shortDate(at)}</b>{d.status && <span>{sentence(d.status)}</span>}</p><p><Inline text={d.what} from={from} /></p></>;
  }
  if (section === 'people') {
    const x = item as ProjectPerson;
    return <><b className="cv-card-name">{x.name}</b>{x.role && <p className="cv-quiet">{x.role}</p>}</>;
  }
  if (section === 'documents') return <FolderFile c={c} rel={(item as ProjectDocument).path} what={(item as ProjectDocument).what} />;
  const r = item as ProjectRisk;
  return <><p className="cv-facts"><button type="button" className="cv-set" data-tone={/critical|high/i.test(r.level ?? '') ? 'bad' : undefined} disabled={!c.canEdit} title="How much it matters" onClick={(e) => pickLevel(c, node, e.currentTarget)}>{r.level ? sentence(r.level) : 'Level'}</button></p><p><Inline text={r.what} from={from} /></p></>;
}

/** One list of tasks for every task card, read again when the notes change. */
let list: { revision: number; at: Promise<{ today: string; tasks: VaultTask[] }> } | null = null;
function Task({ c, node }: { c: Canvas; node: CNode }) {
  const b = node.neuralvault as { path: string; line: number; text: string };
  const revision = useApp((s) => s.revision);
  const [now, setNow] = useState<{ task: VaultTask | null; today: string } | null>(null);
  useEffect(() => {
    let alive = true;
    if (list?.revision !== revision) list = { revision, at: window.nv.tasks.view().catch(() => ({ today: '', tasks: [] })) };
    void list.at.then((l) => alive && setNow({ task: findCardTask(l.tasks, b), today: l.today }));
    return () => void (alive = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision, b.path, b.line, b.text]);
  const t = now?.task;
  const words = t?.words ?? (node.text ?? '').replace(/^\s*-\s*\[[^\]]\]\s*|\s*\[\[[^\]]*\]\]\s*$/g, '');
  const tick = async (next: boolean) => {
    if (!t) return;
    try {
      const r = await window.nv.tasks.tick(t.path, t.line, t.text, next);
      list = null;
      setNow({ ...now!, task: { ...t, done: next } });
      toast(r.words || (next ? 'Done.' : 'Not done.'));
    } catch (e) {
      showError(e);
    }
  };
  return (
    <div className="cv-todo" data-done={t?.done || undefined}>
      <Tick on={!!t?.done} name={words} disabled={!c.canEdit || !t} onChange={(v) => void tick(v)} />
      <div>
        <p>{words}</p>
        <p className="cv-facts">
          <button type="button" className="d-link" onClick={(e) => A.openPath(b.path, { line: t?.line ?? b.line, span: 0, where: A.whereOf(e) })}>{A.titleOf(b.path)}</button>
          {now && !t && <span>not in that note now</span>}
          {t?.due && !t.done && <span data-late={t.due < now!.today || undefined}>{dueDayWords(t.due, now!.today)}</span>}
          {t?.projectName && <span>{t.projectName}</span>}
        </p>
      </div>
    </div>
  );
}

/** How many a project's group or a column holds. */
export function useHeld(c: Canvas, node: CNode): number | null {
  return useCanvas(c, (s) => {
    const b = node.neuralvault;
    if (b?.part === 'group' && b.section !== 'notes') return s.project?.project[b.section].length ?? null;
    return b?.part === 'column' ? (s.entries?.filter((e) => columnOf(groupedBy(s.board), e.project) === b.key).length ?? null) : null;
  });
}

/** A card that needs nothing of the canvas it is on, so a page can show it too. `from`: the canvas file. */
export function Still({ node, from }: { node: CNode | CanvasNode; from: string }) {
  switch (kindOf(node)) {
    case 'board': return <Drawn node={node} board={from} />;
    case 'note': return <Note node={node} />;
    case 'drawing': return <DrawingPreview path={node.file!} />;
    case 'picture': return <img className="cv-img" src={fileUrl(node.file!)} alt={A.titleOf(node.file!)} draggable={false} loading="lazy" decoding="async" />;
    case 'pdf': return <Pdf path={node.file!} />;
    case 'video': return <video className="cv-img" src={fileUrl(node.file!)} controls preload="metadata" />;
    case 'audio': return <><b className="cv-card-name">{A.titleOf(node.file!)}</b><audio src={fileUrl(node.file!)} controls preload="metadata" /></>;
    case 'link': return <Link url={node.url} />;
    case 'file': return <b className="cv-card-name">{A.nameOf(node.file ?? '')}</b>;
    default: return <Md text={cardLines(node.text ?? '')} from={from} />;
  }
}

export const Face = memo(function Face({ c, node }: { c: Canvas; node: CNode }) {
  const b = node.neuralvault;
  switch (kindOf(node)) {
    case 'project': return <ProjectCard c={c} node={node} path={(b as { project: string }).project} />;
    case 'task': return <Task c={c} node={node} />;
    case 'fact':
      if (b?.part === 'item') return <Fact c={c} node={node} section={b.section} />;
      if (b?.part === 'file') return <FolderFile c={c} rel={b.rel} />;
      return node.text?.trim() ? <Md text={node.text} from={projectOf(c) ?? ''} /> : <p className="cv-quiet">Your own notes for this project. Double-click to write.</p>;
    case 'board': return (
      <div className="cv-board">
        {!isViewPath(node.file ?? '') && <b className="cv-card-name">{cardTitle(node)}</b>}
        {!!node.dashboardPanel && <p className="cv-facts">{A.titleOf(node.file!)}</p>}
        <Still node={node} from={c.path} />
      </div>
    );
    case 'shape': return <Shape node={node} />;
    case 'words': return <PlainWords node={node} />;
    case 'sticky': return <Sticky node={node} />;
    case 'table': return <Table c={c} node={node} />;
    case 'text': return node.text?.trim() ? <Still node={node} from={c.path} /> : <p className="cv-quiet">Write, or drop something on it</p>;
    default: return <Still node={node} from={c.path} />;
  }
});
