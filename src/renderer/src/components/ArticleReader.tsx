// SPDX-License-Identifier: AGPL-3.0-or-later
// The clean reader (components/ArticleReader.tsx) (3.1 wave D, 9 Dec 2026, item #14): one page from the Reading list as words only, read through the
// safe web reader on the main side (src/main/reading.ts). Mark words and "Highlight" keeps the page as a note (if it
// wasn't) and marks them there, so they join the Highlights library at once. Links leave for the browser.

import { errorMessage } from '../lib/errors';
import { useEffect, useRef, useState } from 'react';
import type { ReadingArticle } from '../../../main/reading';
import type { ReadingItem } from '../../../shared/feeds';
import { readingAgo } from '../../../shared/feeds';
import { renderMarkdown } from '../lib/markdownRender';
import * as A from '../state/actions';
import { toast } from '../state/store';
import { Icon } from './Icon';

const plain = (err: unknown, fallback: string) => errorMessage(err) || fallback;

export function ArticleReader({ item, onChanged }: { item: ReadingItem; onChanged(): void }) {
  const [article, setArticle] = useState<ReadingArticle | null>(null);
  const [problem, setProblem] = useState('');
  const [mark, setMark] = useState<{ text: string; x: number; y: number } | null>(null);
  const [marked, setMarked] = useState<string[]>([]);
  const body = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLElement>(null);

  useEffect(() => {
    let live = true;
    setArticle(null);
    setProblem('');
    setMark(null);
    setMarked([]);
    window.nv.reading.article(item.id).then(
      (a) => {
        if (!live) return;
        setArticle(a);
        if (!item.read) onChanged();
      },
      (err) => live && setProblem(plain(err, 'The page couldn’t be read just now.')),
    );
    return () => {
      live = false;
    };
  }, [item.id]);

  const onUp = () => {
    const sel = window.getSelection();
    const text = sel?.toString().replace(/\s+/g, ' ').trim() ?? '';
    if (!sel || !text || text.length < 3 || !body.current || !sel.rangeCount || !body.current.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      setMark(null);
      return;
    }
    const r = sel.getRangeAt(0).getBoundingClientRect();
    const f = frame.current!.getBoundingClientRect();
    setMark({ text, x: r.left - f.left + r.width / 2, y: r.top - f.top + frame.current!.scrollTop });
  };

  const highlight = async () => {
    if (!mark) return;
    const words = mark.text;
    setMark(null);
    window.getSelection()?.removeAllRanges();
    try {
      const r = await window.nv.reading.highlight(item.id, words);
      setMarked((m) => [...m, words]);
      toast('Highlighted. It’s in your Highlights.', { label: 'Open the note', run: () => A.openPath(r.path) });
      onChanged();
    } catch (err) {
      toast(plain(err, 'That wasn’t highlighted.'));
    }
  };

  const keep = async () => {
    try {
      const rel = await window.nv.reading.keep(item.id);
      toast('Kept as a note in Reading/Saved.', { label: 'Open', run: () => A.openPath(rel) });
      onChanged();
    } catch (err) {
      toast(plain(err, 'The page wasn’t kept.'));
    }
  };

  // Words already marked in this sitting show marked in the reader too.
  let html = article ? renderMarkdown(article.markdown, {}) : '';
  for (const w of marked) {
    const esc = w.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    if (html.includes(esc)) html = html.replace(esc, `<mark>${esc}</mark>`);
  }

  return (
    <article className="wd-reader" ref={frame} aria-label={item.title}>
      <header className="wd-reader-head">
        <div className="wd-reader-site">
          <span>{item.site}</span>
          {item.author ? <span>{item.author}</span> : null}
          {item.published ? <span>{readingAgo(item.published, Date.now())}</span> : null}
        </div>
        <h2 className="wd-reader-title">{article?.title || item.title}</h2>
        <div className="wd-reader-acts">
          {item.saved ? (
            <button type="button" className="btn quiet" onClick={() => A.openPath(item.saved!)}>
              <Icon name="notes" size={14} /> Open the note
            </button>
          ) : (
            <button type="button" className="btn primary" onClick={() => void keep()} disabled={!article}>
              <Icon name="download" size={14} /> Keep as a note
            </button>
          )}
          <button type="button" className="btn quiet" onClick={() => void window.nv.reading.mark(item.id, { starred: !item.starred }).then(onChanged)} aria-pressed={!!item.starred}>
            <Icon name="star" size={14} /> {item.starred ? 'Starred' : 'Star'}
          </button>
          <button type="button" className="btn quiet" onClick={() => void window.nv.reading.mark(item.id, { read: !item.read }).then(onChanged)}>
            <Icon name="check" size={14} /> {item.read ? 'Mark unread' : 'Mark read'}
          </button>
          <button type="button" className="btn quiet" onClick={() => window.open(item.url, '_blank')}>
            <Icon name="external" size={14} /> Open in the browser
          </button>
        </div>
      </header>
      {problem ? (
        <div className="wd-reader-problem">
          <Icon name="warning" size={16} />
          <span>{problem}</span>
        </div>
      ) : !article ? (
        <div className="wd-reader-loading" role="status">Reading the page…</div>
      ) : (
        <>
          <p className="wd-reader-tip">Mark any words and choose Highlight to keep them.</p>
          <div
            ref={body}
            className="wd-reader-body markdown-rendered"
            role="document"
            onMouseUp={onUp}
            onKeyUp={onUp}
            onClick={(e) => {
              const a = (e.target as HTMLElement).closest('a');
              if (a && /^https?:/i.test(a.getAttribute('href') ?? '')) {
                e.preventDefault();
                window.open(a.getAttribute('href')!, '_blank');
              }
            }}
            // The reader's words come from Ironleaf's own Markdown renderer, which writes no raw HTML.
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </>
      )}
      {mark ? (
        <button type="button" className="wd-mark-btn" style={{ left: mark.x, top: mark.y }} onMouseDown={(e) => e.preventDefault()} onClick={() => void highlight()}>
          <Icon name="highlight" size={13} /> Highlight
        </button>
      ) : null}
    </article>
  );
}
