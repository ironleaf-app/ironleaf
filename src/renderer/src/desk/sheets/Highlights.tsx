// Highlights: everything you marked, in notes, PDFs, books and web pages, under what it was marked in. The mark keeps its
// colour, and a colour means the same thing everywhere.

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { BookPreview } from '../../../../main/reading';
import { COLOUR_MEANING, filterLibrary, HL_COLOURS, KIND_WORDS, libraryCounts, type HighlightKind, type HlColour, type LibraryHighlight } from '../../../../shared/highlights-index';
import { plural } from '../../../../shared/words';
import * as A from '../../state/actions';
import { showError, toast, useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { setBare, setGlance } from '../glance';
import { Btn, Find, None, Part, Pick, PickOne, Row, Rows, SheetPage, Wait, useMore } from '../kit/parts';
import { copyQuote, openMark, toCanvas, toCard, toTask } from './highlights/use';
import { Ask } from './places/Ask';
import { called } from './places/parts';
import { some } from './today/say';

const KINDS = Object.keys(KIND_WORDS) as HighlightKind[];

function Books({ of, onClose, onDone }: { of: BookPreview; onClose(): void; onDone(): void }) {
  const fresh = of.books.reduce((n, b) => n + b.fresh, 0);
  const bring = async () => {
    const r = await window.nv.reading.booksImport(of.token);
    toast(r.words, r.paths[0] ? { label: 'Open', run: () => A.openPath(r.paths[0]) } : undefined);
    onDone();
  };
  return (
    <Ask
      title={fresh ? `${plural(fresh, 'new highlight')} in ${plural(of.books.length, 'book')}` : 'You have all of these already'}
      say={fresh ? 'Each book becomes a note in Reading / Books. A book you have already keeps what you wrote in it.' : `Every highlight in “${of.file}” is in your notes.`}
      ok={fresh ? 'Bring them in' : undefined}
      onGo={bring}
      onClose={onClose}
    >
      <ul className="pl-names">
        {of.books.map((b) => (
          <li key={`${b.title}|${b.author}`}>{b.title}<small>{[b.author, b.fresh ? `${b.fresh} new` : 'nothing new'].filter(Boolean).join(', ')}</small></li>
        ))}
      </ul>
    </Ask>
  );
}

export function HighlightsSheet({ tab }: { tab: TabState; focused: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const files = useApp((s) => s.files.length);
  const [all, setAll] = useState<LibraryHighlight[] | null>(null);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<HighlightKind | 'all'>('all');
  const [colour, setColour] = useState<HlColour | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [books, setBooks] = useState<BookPreview | null>(null);

  const load = useCallback(() => void window.nv.reading.highlights().then((r) => setAll(Array.isArray(r) ? r : []), () => setAll([])), []);
  useEffect(load, [load, files]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const off = window.nv.on.vaultChanged(() => {
      clearTimeout(timer);
      timer = setTimeout(load, 800);
    });
    return () => (clearTimeout(timer), off());
  }, [load]);

  const counts = useMemo(() => libraryCounts(all ?? []), [all]);
  const shown = useMemo(() => filterLibrary(all ?? [], { q: query, kinds: kind === 'all' ? [] : [kind], colours: colour ? [colour] : [], tag: tag ?? undefined }), [all, query, kind, colour, tag]);
  const [most, foot] = useMore(shown.length, `${query}${kind}${colour}${tag}`);
  const places = useMemo(() => {
    const by = new Map<string, LibraryHighlight[]>();
    for (const h of shown.slice(0, most)) by.set(h.pdf ?? h.path, [...(by.get(h.pdf ?? h.path) ?? []), h]);
    return [...by];
  }, [shown, most]);
  useEffect(() => {
    if (all) setBare(tab.id, !shown.length);
    if (shown[0]) setGlance(tab.id, { path: shown[0].path, line: shown[0].line });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id, !all, !!shown.length]);

  const fromReader = () => void window.nv.reading.booksPick().then((p) => p && setBooks(p), showError);
  const narrowed = kind !== 'all' || colour || tag || query.trim();
  const showAll = () => (setKind('all'), setColour(null), setTag(null), setQuery(''));
  return (
    <SheetPage
      tab={tab}
      title="Highlights"
      lede={all?.length ? `${some(all.length, 'thing', 'things', true)} you marked, in ${some(counts.sources, 'place')}.` : undefined}
      menu={() => [{ label: 'Bring in highlights from a Kindle or Kobo', icon: 'book', disabled: !canEdit, run: fromReader }]}
    >
      {!all ? (
        <Wait name="Gathering your highlights" />
      ) : !all.length ? (
        <None title="Nothing marked yet." act={<Btn disabled={!canEdit} onClick={fromReader}>Bring some in from a Kindle or Kobo</Btn>}>Mark words in a note, a PDF or a page you are reading, and they gather here.</None>
      ) : (
        <>
          {all.length > 6 && (
            <div className="d-bar">
              <Find value={query} onChange={setQuery} placeholder="Find a highlight" />
              <PickOne<HighlightKind | 'all'> name="Marked in" value={kind} onChange={setKind} of={[{ id: 'all', label: 'All' }, ...KINDS.filter((k) => counts.kinds[k]).map((k) => ({ id: k, label: KIND_WORDS[k], count: counts.kinds[k] }))]} />
              <span className="d-gap" />
              <Pick name="Colour" menu={() => [{ label: 'Any colour', checked: !colour, run: () => setColour(null) }, { separator: true }, ...HL_COLOURS.filter((c) => counts.colours[c]).map((c) => ({ label: `${COLOUR_MEANING[c]}, ${c}`, hint: String(counts.colours[c]), checked: colour === c, run: () => setColour(c) }))]}>{colour ? COLOUR_MEANING[colour] : 'Any colour'}</Pick>
              {counts.tags.length > 0 && <Pick name="Tag" menu={() => [{ label: 'Any tag', checked: !tag, run: () => setTag(null) }, { separator: true }, ...counts.tags.map((t) => ({ label: t.tag, hint: String(t.n), checked: tag === t.tag, run: () => setTag(t.tag) }))]}>{tag ?? 'Any tag'}</Pick>}
            </div>
          )}
          {places.map(([path, marks]) => (
            <Part key={path} name={<button type="button" className="pl-source" title="Open it" onClick={(e) => A.openPath(path, { where: A.whereOf(e) })}>{called(marks[0].title)}</button>} count={marks[0].by || (marks[0].kind !== 'note' && KIND_WORDS[marks[0].kind].replace(/s$/, '')) || undefined}>
              <Rows name={called(marks[0].title)} className="pl-marks">
                {marks.map((h) => (
                  <Row
                    key={h.key}
                    name={<mark className="pl-hi" data-colour={h.colour}>{h.text}</mark>}
                    say={h.note}
                    aside={h.page ? `Page ${h.page}` : h.kind === 'book' && h.id ? h.id : undefined}
                    title={COLOUR_MEANING[h.colour]}
                    onOpen={(e) => openMark(h, A.whereOf(e))}
                    onNear={() => setGlance(tab.id, { path: h.path, line: h.line })}
                    menu={() => [
                      { label: 'Make a flashcard of it', icon: 'bulb', disabled: !canEdit, run: () => void toCard(h) },
                      { label: 'Make a task of it', icon: 'task', disabled: !canEdit, run: () => void toTask(h) },
                      { label: 'Put it on a canvas', icon: 'canvas', disabled: !canEdit, run: () => void toCanvas(h) },
                      { label: 'Copy as a quote', icon: 'quote', run: () => copyQuote(h) },
                    ]}
                  />
                ))}
              </Rows>
            </Part>
          ))}
          {foot}
          {!shown.length && <None title="No highlight like that." act={narrowed && <Btn onClick={showAll}>Show them all</Btn>} />}
        </>
      )}
      {books && <Books of={books} onClose={() => setBooks(null)} onDone={() => (setBooks(null), setTimeout(load, 400))} />}
    </SheetPage>
  );
}
