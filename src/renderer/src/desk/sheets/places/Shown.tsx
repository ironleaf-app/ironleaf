// What a file says, to be read and not changed: a page of words, a small table, the pages of a PDF in a project's folder.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { renderMarkdown } from '../../../lib/markdownRender';
import { markRanges, searchWords } from '../../../state/fileSearch';
import { holdPdf, pageTextContent, releasePdf, type PdfDestination, type PdfDocument, type PdfViewport } from '../../../views/pdf/pdfDoc';
import { PdfPage, type PageMatch } from '../../../views/pdf/PdfPage';
import { CSS_PER_POINT, pageText } from '../../../views/pdf/geometry';
import { Wait } from '../../kit/parts';
import { Leaves } from '../doc/Frame';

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
      <article className="markdown rd-article" onClick={(e) => (e.target as Element).closest('a') && e.preventDefault()} dangerouslySetInnerHTML={{ __html: html }} />
      {cut && <p className="d-said">That is the start of it. The rest is in the file.</p>}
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
    <article ref={box} className="markdown rd-article">
      {lines.slice(from, from + MOST).map((l, i) => (l.startsWith('\f') ? <h3 key={i}>{l.charAt(1).toLocaleUpperCase('en-AU') + l.slice(2)}</h3> : l.trim() ? <p key={i}>{words.length ? marked(l) : l}</p> : null))}
      {(cut || from + MOST < lines.length) && <p className="d-said">That is the start of it. The rest is in the file.</p>}
    </article>
  );
}

const NONE: never[] = [];
const nothing = () => undefined;

/** One page of a PDF, drawn while it is near. */
function Drawn({ id, doc, index, scale, size, words, onGo }: { id: string; doc: PdfDocument; index: number; scale: number; size: PdfViewport; words: string[]; onGo(to: string | PdfDestination): void }) {
  const [found, setFound] = useState<PageMatch[]>(NONE);
  useEffect(() => {
    if (words.length) void pageTextContent(id, doc, index + 1).then((c) => setFound(markRanges(pageText(c.items).text, words).map(([start, end]) => ({ start, end, current: false }))), nothing);
  }, [words]);
  return <PdfPage path={id} doc={doc} index={index} scale={scale * CSS_PER_POINT} width={Math.floor(size.width * CSS_PER_POINT * scale)} height={Math.floor(size.height * CSS_PER_POINT * scale)} live visible highlights={NONE} flash={null} matches={found} register={nothing} onDestination={onGo} clip={false} onClip={nothing} ocr={null} />;
}

/** A PDF in a project's folder, its pages drawn as the reader draws them (views/pdf): its words can be selected and its
 *  links pressed. It opens at page `at`, with the words it was found by marked. */
export function PdfPages({ id, load, find, at, onFail }: { id: string; load(): Promise<Uint8Array>; find: string; at: number; onFail(): void }) {
  const [got, setGot] = useState<{ doc: PdfDocument; sizes: PdfViewport[] }>();
  const [to, setTo] = useState(at - 1);
  const words = useMemo(() => searchWords(find), [find]);
  useEffect(() => {
    let live = true;
    void holdPdf(id, load).then(async (doc) => {
      const first = (await doc.getPage(1)).getViewport({ scale: 1 });
      const sizes = await Promise.all(Array.from({ length: doc.numPages }, (_, i) => doc.getPage(i + 1).then((p) => p.getViewport({ scale: 1 }), () => first)));
      if (live) setGot({ doc, sizes });
    }).catch(() => live && onFail());
    return () => {
      live = false;
      releasePdf(id);
    };
  }, [id]);
  const of = useMemo(() => got?.sizes.map((s) => ({ w: s.width * CSS_PER_POINT, h: s.height * CSS_PER_POINT })) ?? [], [got]);
  const go = useCallback((dest: string | PdfDestination) => {
    void (async () => {
      const place = typeof dest === 'string' ? await got!.doc.getDestination(dest) : dest;
      if (place) setTo(typeof place[0] === 'number' ? place[0] : await got!.doc.getPageIndex(place[0]));
    })().catch(nothing);
  }, [got]);
  if (!got) return <Wait name="Reading it" />;
  return <Leaves id={id} of={of} start={to} draw={(i, k) => <Drawn id={id} doc={got.doc} index={i} scale={k} size={got.sizes[i]} words={words} onGo={go} />} />;
}
