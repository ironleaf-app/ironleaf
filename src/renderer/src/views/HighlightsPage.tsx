// SPDX-License-Identifier: AGPL-3.0-or-later
// The Highlights library (3.1 wave D, 9 Dec 2026, item #16; src/shared/highlights-index.ts): every highlight in the
// vault in one place, from notes, PDFs, books and web clips, with search and filters by where it came from, colour
// (one meaning per colour across the app) and tag. Each opens at its spot and can become a flashcard or a task. Book
// highlights come in here too (#13): a Kindle's clippings file or a Kobo reader's exported annotations.

import { errorMessage } from '../lib/errors';
import { useEffect, useMemo, useState } from 'react';
import type { BookPreview } from '../../../main/reading';
import { COLOUR_MEANING, filterLibrary, highlightCardLine, HL_COLOURS, KIND_WORDS, libraryCounts, type HighlightKind, type HlColour, type LibraryHighlight } from '../../../shared/highlights-index';
import { prompt } from '../components/Dialogs';
import { openMenu } from '../components/Menu';
import { getState } from '../state/store';
import { Icon, type IconName } from '../components/Icon';
import { PageHead } from '../components/PageHead';
import { PageEmpty } from '../components/PageStates';
import { RoomStats } from '../components/RoomStats';
import * as A from '../state/actions';
import { toast, useApp } from '../state/store';

const KIND_ICON: Record<HighlightKind, IconName> = { note: 'notes', pdf: 'pdf', book: 'book', clip: 'globe' };
const KINDS: HighlightKind[] = ['note', 'pdf', 'book', 'clip'];
export const CARDS_NOTE = 'Flashcards/Highlight cards.md';

/** Opens a highlight where it is: a PDF at its page (the highlight flashes), a note at its line. */
export function openHighlight(h: LibraryHighlight, e?: { ctrlKey?: boolean; metaKey?: boolean }): void {
  const where = e?.ctrlKey || e?.metaKey ? 'tab' : 'current';
  if (h.pdf && h.page) void A.openLink(`${h.pdf}#page=${h.page}${h.id ? `&hl=${h.id}` : ''}`, undefined, where);
  else if (typeof h.line === 'number') A.openAtLine(h.path, h.line, where);
  else A.openPath(h.path, { where });
}

/** A highlight as a flashcard: the person writes the question, the highlight is the answer, with a link back. */
export async function highlightToCard(h: LibraryHighlight): Promise<void> {
  const q = await prompt('Make a flashcard', { message: `The answer is the highlight: “${h.text}”`, placeholder: 'The question it answers', ok: 'Add the card' });
  if (!q?.trim()) return;
  let text = '';
  try {
    text = await window.nv.notes.read(CARDS_NOTE);
  } catch {
    text = '---\ntags: [flashcards]\n---\n\n# Highlight cards\n\nCards made from highlights. Each comes back for review on Today.\n\n';
  }
  const line = highlightCardLine(q, h, (h.pdf ?? h.path).replace(/\.md$/i, ''));
  try {
    await window.nv.notes.write(CARDS_NOTE, `${text.replace(/\n*$/, '\n')}${line}\n`);
    toast('Card added to Highlight cards.', { label: 'Open', run: () => A.openPath(CARDS_NOTE) });
  } catch (err) {
    toast(errorMessage(err) || 'The card wasn’t added.');
  }
}

/** A highlight onto a canvas (#17): a card holding the quote and a link back, placed below what is there. */
export async function highlightToCanvas(h: LibraryHighlight, canvas: string): Promise<void> {
  try {
    const text = await window.nv.files.readText(canvas).catch(() => '');
    let doc: { nodes?: { x: number; y: number; height: number }[]; edges?: unknown[] } & Record<string, unknown> = {};
    try {
      doc = text.trim() ? JSON.parse(text) : {};
    } catch {
      toast('That canvas couldn’t be read, so nothing was added.');
      return;
    }
    const nodes = Array.isArray(doc.nodes) ? doc.nodes : [];
    const y = nodes.length ? Math.max(...nodes.map((n) => (Number(n.y) || 0) + (Number(n.height) || 0))) + 60 : 0;
    const x = nodes.length ? Math.min(...nodes.map((n) => Number(n.x) || 0)) : 0;
    const link = `[[${(h.pdf ?? h.path).replace(/\.md$/i, '')}${h.pdf && h.page ? `#page=${h.page}${h.id ? `&hl=${h.id}` : ''}` : ''}|${h.title.replace(/[|\]]/g, ' ')}]]`;
    const card = { id: `hl${Date.now().toString(36)}`, type: 'text', text: `> ${h.text}\n\n— ${link}`, x, y, width: 420, height: Math.min(360, 110 + Math.ceil(h.text.length / 48) * 26), color: ({ yellow: '3', green: '4', blue: '5', pink: '1', purple: '6', orange: '2' } as Record<string, string>)[h.colour] };
    await window.nv.files.writeText(canvas, `${JSON.stringify({ ...doc, nodes: [...nodes, card], edges: Array.isArray(doc.edges) ? doc.edges : [] }, null, '\t')}\n`);
    toast('On the canvas.', { label: 'Open it', run: () => A.openPath(canvas) });
  } catch (err) {
    toast(errorMessage(err) || 'It wasn’t added to the canvas.');
  }
}

/** The canvases to choose from (most recently changed first). */
function canvasMenu(h: LibraryHighlight, at: HTMLElement): void {
  const list = getState()
    .files.filter((f) => /\.canvas$/i.test(f.rel))
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, 15);
  if (!list.length) {
    toast('There’s no canvas yet. Make one from New, then put highlights on it.');
    return;
  }
  openMenu(at, list.map((f) => ({ label: f.rel.split('/').pop()!.replace(/\.canvas$/i, ''), icon: 'canvas' as const, run: () => void highlightToCanvas(h, f.rel) })));
}

/** A highlight as a task in the Inbox, with a link back to where it came from. */
export async function highlightToTask(h: LibraryHighlight): Promise<void> {
  const words = await prompt('Make a task', { value: h.text, ok: 'Add the task', message: 'It goes to your Inbox, with a link back to the highlight.' });
  if (!words?.trim()) return;
  const target = (h.pdf ?? h.path).replace(/\.md$/i, '');
  try {
    const r = await window.nv.capture.save({ kind: 'task', text: `${words.trim()} [[${target}|${h.title.replace(/[|\]]/g, ' ')}]]`, project: null, pictures: [], files: [], toAssets: false });
    toast(r.words || 'Task in your Inbox.');
  } catch (err) {
    toast(errorMessage(err) || 'The task wasn’t added.');
  }
}

function BookImport({ preview, onDone, onCancel }: { preview: BookPreview; onDone(): void; onCancel(): void }) {
  const [busy, setBusy] = useState(false);
  const fresh = preview.books.reduce((n, b) => n + b.fresh, 0);
  const run = async () => {
    setBusy(true);
    try {
      const r = await window.nv.reading.booksImport(preview.token);
      toast(r.words, r.paths[0] ? { label: 'Open', run: () => A.openPath(r.paths[0]) } : undefined);
      onDone();
    } catch (err) {
      toast(errorMessage(err) || 'The highlights didn’t come in.');
      setBusy(false);
    }
  };
  return (
    <section className="card wd-import" aria-label="Book highlights to bring in">
      <header className="wd-import-head">
        <span className="gtile sm" aria-hidden="true"><Icon name="book" size={16} /></span>
        <div className="wd-import-words">
          <div className="wd-import-t">{preview.books.length} {preview.books.length === 1 ? 'book' : 'books'} in {preview.file}</div>
          <div className="wd-import-s">{fresh ? `${fresh} new ${fresh === 1 ? 'highlight' : 'highlights'}. Each book is one note in Reading/Books; books you have already keep what you wrote.` : 'Every highlight in this file is already in your notes.'}</div>
        </div>
        <div className="wd-import-acts">
          <button type="button" className="btn quiet" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className="btn primary" onClick={() => void run()} disabled={busy || !fresh}>{busy ? 'Bringing in…' : `Bring in ${fresh}`}</button>
        </div>
      </header>
      <ul className="wd-import-books">
        {preview.books.slice(0, 60).map((b) => (
          <li key={`${b.title}|${b.author}`}>
            <span className="wd-import-book">{b.title}</span>
            <span className="wd-import-by">{b.author}</span>
            <span className={`wd-import-n${b.fresh ? ' is-new' : ''}`}>{b.exists ? (b.fresh ? `${b.fresh} new` : 'Up to date') : `${b.highlights} highlights`}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function pickBookHighlights(): Promise<BookPreview | null> {
  return window.nv.reading.booksPick().catch((err: unknown) => {
    toast(errorMessage(err) || 'That file couldn’t be read.');
    return null;
  });
}

export function HighlightsPage() {
  const [all, setAll] = useState<LibraryHighlight[] | null>(null);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<HighlightKind | null>(null);
  const [colour, setColour] = useState<HlColour | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [preview, setPreview] = useState<BookPreview | null>(null);
  const [limit, setLimit] = useState(120);
  const canEdit = useApp((s) => s.canEdit);
  const version = useApp((s) => s.files.length);

  // Only a list is a library (final2, 10 Dec 2026): an answer that is not one reads as none, never as a page that
  // could not show.
  const load = () => void window.nv.reading.highlights().then((r) => setAll(Array.isArray(r) ? r : []), () => setAll([]));
  useEffect(load, [version]);
  useEffect(() => {
    // A note changed elsewhere: read the library again a moment later.
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = window.nv.on.vaultChanged(() => {
      clearTimeout(t);
      t = setTimeout(load, 800);
    });
    return () => {
      clearTimeout(t);
      off();
    };
  }, []);

  const counts = useMemo(() => libraryCounts(all ?? []), [all]);
  const shown = useMemo(() => filterLibrary(all ?? [], { q, kinds: kind ? [kind] : [], colours: colour ? [colour] : [], tag: tag ?? undefined }), [all, q, kind, colour, tag]);
  const pick = async () => {
    const p = await pickBookHighlights();
    if (p) setPreview(p);
  };

  const stats = all?.length ? (
    <RoomStats
      label="Highlights at a glance"
      items={[
        { n: all.length, label: 'Highlights', tone: 'note', run: () => { setKind(null); setColour(null); setTag(null); } },
        { n: counts.kinds.book, label: 'From books', tone: 'meet', run: () => setKind('book') },
        { n: counts.kinds.pdf, label: 'From PDFs', tone: 'wait', run: () => setKind('pdf') },
        { n: counts.sources, label: 'Sources', tone: 'ok' },
      ]}
    />
  ) : undefined;

  return (
    <div className="nv-page-scroll">
      <div className="wd-page wd-hl-page">
        <PageHead
          className="rm31-head wd-head"
          icon="highlight"
          title="Highlights"
          stats={stats}
          lead={all?.length ? 'Everything you marked, in one place. Colours keep one meaning everywhere.' : 'Everything you mark in notes, PDFs, books and web clips gathers here.'}
          actions={
            // 3.2: one way in — the empty card below carries it while there is nothing here.
            all?.length ? (
              <button type="button" className="btn" onClick={() => void pick()} disabled={!canEdit}>
                <Icon name="book" size={14} /> Bring in book highlights…
              </button>
            ) : undefined
          }
        />
        {preview ? <BookImport preview={preview} onCancel={() => setPreview(null)} onDone={() => { setPreview(null); setTimeout(load, 400); }} /> : null}
        {all === null ? null : !all.length ? (
          <div className="card">
            <PageEmpty icon="highlight" title="No highlights yet" line={<>Highlight words in a note, highlight a PDF, or bring in highlights from a Kindle or Kobo reader.</>} action={canEdit ? { label: 'Bring in book highlights…', run: () => void pick() } : undefined} />
          </div>
        ) : (
          <div className="wd-hl-body">
            <aside className="wd-hl-filters card" aria-label="Filter highlights">
              <label className="wd-search">
                <Icon name="search" size={14} />
                <input type="search" value={q} placeholder="Search highlights" aria-label="Search highlights" onChange={(e) => { setQ(e.target.value); setLimit(120); }} />
              </label>
              <div className="glabel">From</div>
              <div className="wd-chips" role="group" aria-label="Where from">
                <button type="button" className="wd-chip" aria-pressed={!kind} onClick={() => setKind(null)}>
                  <Icon name="layers" size={13} /> All <span className="wd-chip-n">{all.length}</span>
                </button>
                {KINDS.map((k) => (
                  <button key={k} type="button" className="wd-chip" aria-pressed={kind === k} disabled={!counts.kinds[k]} onClick={() => setKind(kind === k ? null : k)}>
                    <Icon name={KIND_ICON[k]} size={13} /> {KIND_WORDS[k]} <span className="wd-chip-n">{counts.kinds[k]}</span>
                  </button>
                ))}
              </div>
              <div className="glabel">Colour</div>
              <div className="wd-colours" role="group" aria-label="Colour">
                {HL_COLOURS.map((c) => (
                  <button key={c} type="button" className={`wd-colour hl-${c}`} aria-pressed={colour === c} disabled={!counts.colours[c]} onClick={() => setColour(colour === c ? null : c)}>
                    <span className="wd-colour-dot" aria-hidden="true" />
                    <span className="wd-colour-t">{COLOUR_MEANING[c]}</span>
                    <span className="wd-chip-n">{counts.colours[c]}</span>
                  </button>
                ))}
              </div>
              {counts.tags.length ? (
                <>
                  <div className="glabel">Tags</div>
                  <div className="wd-chips wd-tags" role="group" aria-label="Tag">
                    {counts.tags.map((t) => (
                      <button key={t.tag} type="button" className="wd-chip wd-tag" aria-pressed={tag === t.tag} onClick={() => setTag(tag === t.tag ? null : t.tag)}>
                        #{t.tag} <span className="wd-chip-n">{t.n}</span>
                      </button>
                    ))}
                  </div>
                </>
              ) : null}
            </aside>
            <section className="wd-hl-main" aria-label="Highlights">
              <div className="wd-hl-count glabel">
                {shown.length === all.length ? `${all.length} ${all.length === 1 ? 'highlight' : 'highlights'}` : `${shown.length} of ${all.length}`}
                {kind || colour || tag || q ? (
                  <button type="button" className="ln-link" onClick={() => { setKind(null); setColour(null); setTag(null); setQ(''); }}>
                    Show all
                  </button>
                ) : null}
              </div>
              {!shown.length ? (
                <div className="card"><PageEmpty icon="search" title="Nothing matches" line="Try fewer words or another filter." /></div>
              ) : (
                <ul className="wd-hl-grid">
                  {shown.slice(0, limit).map((h) => (
                    <li key={h.key} className={`wd-hl hl-${h.colour}`}>
                      <button type="button" className="wd-hl-open" onClick={(e) => openHighlight(h, e)} title={`Open ${h.title} at this highlight`}>
                        <blockquote className="wd-hl-quote">{h.text}</blockquote>
                        {h.note ? <p className="wd-hl-note">{h.note}</p> : null}
                      </button>
                      <footer className="wd-hl-foot">
                        <span className="wd-hl-src">
                          <Icon name={KIND_ICON[h.kind]} size={12} />
                          <span className="wd-hl-words">
                            <span className="wd-hl-title">{h.title}</span>
                            {h.by || h.page || (h.kind === 'book' && h.id) ? (
                              <span className="wd-hl-by">{[h.by, h.page ? `page ${h.page}` : h.kind === 'book' ? h.id : ''].filter(Boolean).join(' · ')}</span>
                            ) : null}
                          </span>
                        </span>
                        <span className="wd-hl-acts">
                          <button type="button" className="wd-icon-btn" title="Make a flashcard" aria-label="Make a flashcard" disabled={!canEdit} onClick={() => void highlightToCard(h)}><Icon name="bulb" size={13} /></button>
                          <button type="button" className="wd-icon-btn" title="Make a task" aria-label="Make a task" disabled={!canEdit} onClick={() => void highlightToTask(h)}><Icon name="task" size={13} /></button>
                          <button type="button" className="wd-icon-btn" title="Put on a canvas" aria-label="Put on a canvas" disabled={!canEdit} onClick={(e) => canvasMenu(h, e.currentTarget)}><Icon name="canvas" size={13} /></button>
                          <button type="button" className="wd-icon-btn" title="Copy as a quote with a link back" aria-label="Copy as a quote" onClick={() => { void navigator.clipboard.writeText(`> ${h.text}\n> — [[${(h.pdf ?? h.path).replace(/\.md$/i, '')}${h.pdf && h.page ? `#page=${h.page}${h.id ? `&hl=${h.id}` : ''}` : ''}|${h.title}]]`); toast('Copied as a quote.'); }}><Icon name="quote" size={13} /></button>
                        </span>
                      </footer>
                      {h.tags.length ? <div className="wd-hl-tags">{h.tags.slice(0, 4).map((t) => <span key={t}>#{t}</span>)}</div> : null}
                    </li>
                  ))}
                </ul>
              )}
              {shown.length > limit ? (
                <button type="button" className="btn quiet wd-more" onClick={() => setLimit(limit + 240)}>Show more ({shown.length - limit} left)</button>
              ) : null}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
