// A file shown as itself, to be read and not changed: a picture, a page of words, a table, the pages of a PDF.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import markdownIt from 'markdown-it';
import type { OcrBox } from '../../../../../shared/ocr';
import type { OfficePreview } from '../../../../../shared/office-preview';
import { errorMessage } from '../../../lib/errors';
import { renderMarkdown } from '../../../lib/markdownRender';
import { markRanges, searchWords } from '../../../state/fileSearch';
import { pageText } from '../../../views/pdf/geometry';
import { holdPdf, pageTextContent, releasePdf, type PdfDestination, type PdfDocument, type PdfViewport } from '../../../views/pdf/pdfDoc';
import { PdfPage, type PageMatch } from '../../../views/pdf/PdfPage';
import { Btn, None, Pick, Wait } from '../../kit/parts';

/** Pressed, it is seen at its full size, and pressed again it fits the page. `marks` are words found in it, as parts of
 *  the picture. */
export function Picture({ src, alt, marks, onFail }: { src: string; alt: string; marks?: readonly OcrBox[]; onFail?(): void }) {
  const [full, setFull] = useState(false);
  return (
    <button type="button" className="pl-picture" data-full={full || undefined} title={full ? 'Fit it to the page' : 'See it at its full size'} onClick={() => setFull(!full)}>
      <span>
        <img src={src} alt={alt} onError={onFail} />
        {marks?.map((b, i) => <i key={i} style={{ left: `${b[0] * 100}%`, top: `${b[1] * 100}%`, width: `${b[2] * 100}%`, height: `${b[3] * 100}%` }} />)}
      </span>
    </button>
  );
}

/** Rows as a ruled table, the first its heads; a column of figures stands to the right. */
export function Cells({ rows, name }: { rows: readonly (readonly string[])[]; name: string }) {
  const [head = [], ...body] = rows;
  const figures = head.map((_, i) => body.length > 0 && body.every((r) => !r[i]?.trim() || /^[($€£-]*\d[\d,.\s%)]*$/.test(r[i].trim())));
  return (
    <div className="d-table-box">
      <table className="d-table" aria-label={name}>
        <thead><tr>{head.map((c, i) => <th key={i} data-n={figures[i] || undefined}>{c}</th>)}</tr></thead>
        <tbody>{body.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} data-n={figures[j] || undefined}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

/** Markdown from outside the notes: its links are words, since they lead nowhere here. */
export function Written({ text, cut }: { text: string; cut?: boolean }) {
  const html = useMemo(() => renderMarkdown(text.slice(0, 400_000), { from: '' }), [text]);
  return (
    <>
      <article className="markdown pl-words" onClick={(e) => (e.target as Element).closest('a') && e.preventDefault()} dangerouslySetInnerHTML={{ __html: html }} />
      {cut && <p className="d-said">That is the start of it. The rest is in the file.</p>}
    </>
  );
}

/** A Word, Excel or PowerPoint file, read on this PC. */
export function Office({ file, project, stamp }: { file: string; project?: string; stamp?: number }) {
  const [doc, setDoc] = useState<OfficePreview | null>(null);
  const [wrong, setWrong] = useState('');
  const [at, setAt] = useState(0);
  useEffect(() => {
    let live = true;
    setDoc(null);
    setWrong('');
    setAt(0);
    window.nv.files.officePreview(file, project).then((d) => live && setDoc(d), (e) => live && setWrong(errorMessage(e)));
    return () => void (live = false);
  }, [file, project, stamp]);
  const html = useMemo(() => {
    if (doc?.kind !== 'word') return '';
    const md = markdownIt({ html: false });
    // The document's own words can never fetch anything: only pictures carried inside it are drawn, and links are words.
    md.renderer.rules.image = (tokens, i) => {
      const src = doc.images[tokens[i].attrGet('src') ?? ''];
      const alt = md.utils.escapeHtml(tokens[i].content);
      return typeof src === 'string' && src.startsWith('data:image/') ? `<img src="${src}" alt="${alt}">` : alt;
    };
    md.renderer.rules.link_open = () => '<span>';
    md.renderer.rules.link_close = () => '</span>';
    return md.render(doc.markdown);
  }, [doc]);
  if (wrong) return <None title="It couldn’t be read here.">{wrong}</None>;
  if (!doc) return <Wait name="Reading it" />;
  if (doc.kind === 'word') return <article className="markdown pl-words" dangerouslySetInnerHTML={{ __html: html }} />;
  const part = doc.sections[at];
  if (!part) return <None title="There is nothing in it to read." />;
  return (
    <>
      {doc.sections.length > 1 && (
        <div className="d-bar">
          <Pick name={doc.kind === 'slides' ? 'Slide' : 'Sheet'} menu={() => doc.sections.map((s, i) => ({ label: s.name, checked: i === at, run: () => setAt(i) }))}>{part.name}</Pick>
          <span className="d-count">{at + 1} of {doc.sections.length}</span>
          <Btn kind="quiet" disabled={!at} onClick={() => setAt(at - 1)}>Before</Btn>
          <Btn kind="quiet" disabled={at === doc.sections.length - 1} onClick={() => setAt(at + 1)}>Next</Btn>
        </div>
      )}
      {'rows' in part ? <Cells rows={part.rows} name={part.name} /> : <article className="markdown pl-words"><h2>{part.name}</h2>{part.text.split('\n').filter(Boolean).map((l, i) => <p key={i}>{l}</p>)}</article>}
    </>
  );
}

const MOST = 4000;
/** A file's words as search reads them, with the ones looked for marked, opened at the first of them. */
export function FoundWords({ text, query, cut }: { text: string; query: string; cut: boolean }) {
  const box = useRef<HTMLElement>(null);
  const words = useMemo(() => searchWords(query), [query]);
  const lines = useMemo(() => text.split('\n'), [text]);
  const first = words.length ? lines.findIndex((l) => !l.startsWith('\f') && markRanges(l, words).length) : -1;
  const from = first > MOST - 200 ? first - 200 : 0;
  useEffect(() => void box.current?.querySelector('mark')?.scrollIntoView({ block: 'center' }), [text]);
  const marked = (line: string) => {
    let at = 0;
    const out = markRanges(line, words).flatMap(([a, b], i) => {
      const before = line.slice(at, a);
      at = b;
      return [before, <mark key={i}>{line.slice(a, b)}</mark>];
    });
    return [...out, line.slice(at)];
  };
  return (
    <article ref={box} className="markdown pl-words">
      {lines.slice(from, from + MOST).map((l, i) => (l.startsWith('\f') ? <h3 key={i}>{l.charAt(1).toLocaleUpperCase('en-AU') + l.slice(2)}</h3> : l.trim() ? <p key={i}>{words.length ? marked(l) : l}</p> : null))}
      {(cut || from + MOST < lines.length) && <p className="d-said">That is the start of it. The rest is in the file.</p>}
    </article>
  );
}

const NONE: never[] = [];
const nothing = () => undefined;

/** Drawn as it comes near, and let go when it is far away. */
function Leaf({ id, doc, index, width, size, words, onGo }: { id: string; doc: PdfDocument; index: number; width: number; size: PdfViewport; words: string[]; onGo(to: string | PdfDestination): void }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [found, setFound] = useState<PageMatch[]>(NONE);
  useEffect(() => {
    const seen = new IntersectionObserver((e) => setNear(e[e.length - 1].isIntersecting), { rootMargin: '300px 0px' });
    seen.observe(box.current!);
    return () => seen.disconnect();
  }, []);
  useEffect(() => {
    if (near && words.length) void pageTextContent(id, doc, index + 1).then((c) => setFound(markRanges(pageText(c.items).text, words).map(([start, end]) => ({ start, end, current: false }))), nothing);
  }, [near, words]);
  return (
    <div ref={box}>
      <PdfPage path={id} doc={doc} index={index} scale={width / size.width} width={width} height={Math.round((width * size.height) / size.width)} live={near} visible={near} highlights={NONE} flash={null} matches={found} register={nothing} onDestination={onGo} clip={false} onClip={nothing} ocr={null} />
    </div>
  );
}

/** A PDF in a project's folder, one page under the other, drawn as the reader draws them (views/pdf): its words can be
 *  selected and its links pressed. It opens at page `at`, with the words it was found by marked. */
export function PdfPages({ id, load, name, find, at, onFail }: { id: string; load(): Promise<Uint8Array>; name: string; find: string; at: number; onFail(): void }) {
  const box = useRef<HTMLDivElement>(null);
  const [got, setGot] = useState<{ doc: PdfDocument; sizes: PdfViewport[] }>();
  const [width, setWidth] = useState(0);
  const words = useMemo(() => searchWords(find), [find]);
  useEffect(() => {
    let live = true;
    void holdPdf(id, load).then(async (doc) => {
      const first = (await doc.getPage(1)).getViewport({ scale: 1 });
      const sizes = await Promise.all(Array.from({ length: doc.numPages }, (_, i) => doc.getPage(i + 1).then((p) => p.getViewport({ scale: 1 }), () => first)));
      if (live) setGot({ doc, sizes });
    }).catch(() => live && onFail());
    const wide = new ResizeObserver(([e]) => setWidth(Math.min(980, Math.floor(e.contentRect.width))));
    wide.observe(box.current!);
    return () => {
      live = false;
      releasePdf(id);
      wide.disconnect();
    };
  }, [id]);
  const ready = !!got && width > 0;
  const to = (index: number) => box.current?.children[index]?.scrollIntoView();
  useLayoutEffect(() => void (ready && at > 1 && to(at - 1)), [ready]);
  const go = useCallback((dest: string | PdfDestination) => {
    void (async () => {
      const place = typeof dest === 'string' ? await got!.doc.getDestination(dest) : dest;
      if (place) to(typeof place[0] === 'number' ? place[0] : await got!.doc.getPageIndex(place[0]));
    })().catch(nothing);
  }, [got]);
  return (
    <div ref={box} className="rd-pages" role="group" aria-label={name}>
      {ready ? got.sizes.map((s, i) => <Leaf key={i} id={id} doc={got.doc} index={i} width={width} size={s} words={words} onGo={go} />) : <Wait name="Reading it" />}
    </div>
  );
}
