// A page from the web as words only, to read. Words marked in it are kept: the page becomes a note, if it wasn't one, and
// they join your highlights. Its links leave for the browser.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReadingArticle } from '../../../../../main/reading';
import { readingAgo, type ReadingItem } from '../../../../../shared/feeds';
import { errorMessage } from '../../../lib/errors';
import { renderMarkdown } from '../../../lib/markdownRender';
import * as A from '../../../state/actions';
import { showError, toast } from '../../../state/store';
import { Btn, None, Tool, Wait } from '../../kit/parts';
import { useFar } from './far';
import { leftOf, RingOf } from './Pages';

const escaped = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

interface Reader {
  item: ReadingItem;
  /** What is left to read after this one. */
  next?: ReadingItem;
  onNext(): void;
  onBack(): void;
  onFar(far: number): void;
  onRead(): void;
  onStar(): void;
  onChanged(): void;
}
export function Article({ item, next, onNext, onBack, onFar, onRead, onStar, onChanged }: Reader) {
  const [page, setPage] = useState<ReadingArticle | null>(null);
  const [wrong, setWrong] = useState('');
  const [held, setHeld] = useState<{ words: string; x: number; y: number } | null>(null);
  const [marked, setMarked] = useState<string[]>([]);
  const body = useRef<HTMLDivElement>(null);
  const browser = () => window.open(item.url, '_blank');

  useEffect(() => {
    let live = true;
    window.nv.reading.article(item.id).then(
      (a) => {
        if (!live) return;
        setPage(a);
        // How long it is may be known only now.
        if (!item.words) onChanged();
      },
      (err) => live && setWrong(errorMessage(err)),
    );
    return () => void (live = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one page for each item (keyed)
  }, []);
  useFar(body, !!page, item.read ? null : (item.far ?? 0), onFar);
  const html = useMemo(() => marked.reduce((h, w) => h.replace(escaped(w), (m) => `<mark>${m}</mark>`), page ? renderMarkdown(page.markdown, {}) : ''), [page, marked]);

  const look = () => {
    const sel = window.getSelection();
    const words = sel?.toString().replace(/\s+/g, ' ').trim() ?? '';
    if (!sel?.rangeCount || words.length < 3 || !body.current?.contains(sel.getRangeAt(0).commonAncestorContainer)) return setHeld(null);
    const r = sel.getRangeAt(0).getBoundingClientRect();
    setHeld({ words, x: r.left + r.width / 2, y: r.top });
  };
  const mark = async () => {
    const { words } = held!;
    setHeld(null);
    window.getSelection()?.removeAllRanges();
    try {
      const r = await window.nv.reading.highlight(item.id, words);
      setMarked((m) => [...m, words]);
      toast('It is with your highlights.', { label: 'Open the note', run: () => A.openPath(r.path) });
      onChanged();
    } catch (err) {
      showError(err);
    }
  };
  const keep = () =>
    void window.nv.reading.keep(item.id).then((path) => {
      toast('It is a note now, in Reading / Saved.', { label: 'Open', run: () => A.openPath(path) });
      onChanged();
    }, showError);
  return (
    <article className="pl-article" aria-label={item.title}>
      <h2>{page?.title || item.title}</h2>
      <p className="d-facts">
        {[item.site, item.author, readingAgo(item.published || item.added, Date.now())].filter(Boolean).map((f) => <span key={f}>{f}</span>)}
      </p>
      <div className="pl-acts rd-acts">
        {item.saved ? <Btn onClick={() => A.openPath(item.saved!)}>Open the note</Btn> : <Btn disabled={!page} onClick={keep}>Keep as a note</Btn>}
        <Tool icon="star" name={item.starred ? 'Take the star off' : 'Star it'} aria-pressed={!!item.starred} onClick={onStar} />
        <Tool icon="external" name="Open in the browser" onClick={browser} />
        <Btn kind="quiet" onClick={onRead}>{item.read ? 'Mark unread' : 'Mark read'}</Btn>
        <span className="rd-left"><RingOf i={item} size={22} />{leftOf(item)}</span>
      </div>
      {wrong ? (
        <None title="This page can’t be read here." act={<Btn onClick={browser}>Open in the browser</Btn>}>{wrong}</None>
      ) : !page ? (
        <Wait lines={8} name="Reading the page" />
      ) : (
        <div
          ref={body}
          className="markdown"
          role="document"
          tabIndex={0}
          onMouseUp={look}
          onKeyUp={look}
          onClick={(e) => {
            const href = (e.target as HTMLElement).closest('a')?.getAttribute('href') ?? '';
            if (!/^https?:/i.test(href)) return;
            e.preventDefault();
            window.open(href, '_blank');
          }}
          // From Ironleaf's own Markdown renderer, which writes no raw HTML.
          dangerouslySetInnerHTML={{ __html: html }}
        />
      )}
      {page && !wrong && (
        <footer className="rd-end">
          {next ? <button type="button" onClick={onNext}><small>Next</small><b>{next.title}</b><span>{[next.site, leftOf(next)].filter(Boolean).join(', ')}</span></button> : <Btn onClick={onBack}>Back to the list</Btn>}
        </footer>
      )}
      {held && (
        <div className="pl-over" data-kind="mark" style={{ left: held.x, top: held.y }} onMouseDown={(e) => e.preventDefault()}>
          <Btn kind="quiet" onClick={() => void mark()}>Highlight</Btn>
        </div>
      )}
    </article>
  );
}
