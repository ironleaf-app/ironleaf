// The page as its reader will have it: its front, drawn as it reads, with the line being talked about marked where it stands.

import { useEffect, useMemo, useRef } from 'react';
import type { Said } from '../../../../shared/before/read';
import { hydrate } from '../../lib/hydrate';
import { renderMarkdown } from '../../lib/markdownRender';

const MARK = 'before-at';
const calm = (s: string): string => s.replace(/\s+/g, ' ');

/** The letters on screen that a sentence stands on; the whole of its block when they can't be told apart. */
function rangeOf(root: HTMLElement, s: Said): { range: Range; block: Element } | null {
  const lined = [...root.querySelectorAll<HTMLElement>('[data-line]')].filter((e) => Number(e.dataset.line) <= s.line);
  const near = Math.max(...lined.map((e) => Number(e.dataset.line)));
  const block = lined.findLast((e) => Number(e.dataset.line) === near);
  if (!block) return null;
  const range = document.createRange();
  range.selectNodeContents(block);
  const walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let words = '';
  const at: { node: Text; from: number }[] = [];
  for (let n = walk.nextNode(); n; n = walk.nextNode()) (at.push({ node: n as Text, from: words.length }), (words += (n as Text).data));
  // The same letters, whatever the space between them is.
  const want = calm(s.words);
  const flat: number[] = [];
  let line = '';
  for (let i = 0; i < words.length; i++) if (!/\s/.test(words[i]) || !/\s$/.test(line)) (flat.push(i), (line += /\s/.test(words[i]) ? ' ' : words[i]));
  const i = line.indexOf(want);
  if (i < 0) return { range, block };
  const place = (n: number): [Text, number] => { const h = at.findLast((x) => x.from <= n)!; return [h.node, n - h.from]; };
  range.setStart(...place(flat[i]));
  const [node, last] = place(flat[i + want.length - 1]);
  range.setEnd(node, last + 1);
  return { range, block };
}

export function Look({ text, path, title, near }: { text: string; path: string; title: string; near: Said | null }) {
  const body = useRef<HTMLDivElement>(null);
  const html = useMemo(() => renderMarkdown(text, { from: path, interactive: false }), [text, path]);
  // A page that begins with its own name isn't told it twice.
  const named = /^(?:---\r?\n[\s\S]*?\r?\n---\s*)?\s*#\s+\S/.test(text);
  useEffect(() => {
    if (body.current) void hydrate(body.current);
  }, [html]);
  useEffect(() => {
    if (!near || !body.current) return void CSS.highlights.delete(MARK);
    const got = rangeOf(body.current, near);
    if (!got) return void CSS.highlights.delete(MARK);
    CSS.highlights.set(MARK, new Highlight(got.range));
    const box = body.current.closest('.x-bf-page')!.getBoundingClientRect();
    const r = got.range.getBoundingClientRect();
    if (r.top < box.top + 24 || r.bottom > box.bottom - 24) got.block.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }, [near, html]);
  useEffect(() => () => void CSS.highlights.delete(MARK), []);
  return (
    <div className="x-bf-page d-scroll" tabIndex={0} aria-label="The page, as they will read it">
      <div className="reading-page">
        {!named && title && <h1 className="d-title n-title">{title}</h1>}
        <div ref={body} className="markdown reading-body" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </div>
  );
}
