// Highlights: everything you marked, in notes, PDFs, books and web pages, under what it was marked in, what its colour
// means or a tag. The mark keeps its colour, and a colour means the same thing everywhere.

import { type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { BookPreview } from '../../../../main/reading';
import { COLOUR_MEANING, filterLibrary, HL_COLOURS, type HighlightKind, type HlColour, type LibraryHighlight } from '../../../../shared/highlights-index';
import { plural } from '../../../../shared/words';
import { showError, useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { setBare, setGlance } from '../glance';
import { type Sum, Tally } from '../kit/figures';
import { Btn, Find, Keys, None, Pick, SheetPage, useMore, Wait } from '../kit/parts';
import { Books } from './highlights/Books';
import { type By, type Hands, Marks } from './highlights/Marks';
import { setLooked } from './highlights/Near';
import { coloursFor, paint, placeOf } from './highlights/use';
import { type Choice, ShelfAside, ShelfBar } from './library/Shelves';
import { called, idAt } from './places/parts';
import { some } from './today/say';
import { keep, kept } from './view/book';
import { rowsOf, standOn } from './view/walk';

/** `said` is what you wrote something about. */
type Which = HighlightKind | 'said' | 'all';
const WHICH: Record<Exclude<Which, 'all'>, string> = { note: 'in notes', pdf: 'in PDFs', book: 'in books', clip: 'in web pages', said: 'with a note of yours' };
const fitsIn = (h: LibraryHighlight, which: Which): boolean => which === 'all' || (which === 'said' ? !!h.note : h.kind === which);
const BY: Record<By, string> = { place: 'By place', colour: 'By colour', tag: 'By tag' };
const BY_KEY = 'nv-highlights-by';
const INKS: Record<HlColour, string> = { yellow: 'var(--hi)', green: 'var(--hi-green)', blue: 'var(--hi-blue)', pink: 'var(--hi-pink)', purple: 'var(--hi-purple)', orange: 'var(--hi-orange)' };

export function HighlightsSheet({ tab }: { tab: TabState; focused: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const files = useApp((s) => s.files.length);
  const [all, setAll] = useState<LibraryHighlight[] | null>(null);
  const [which, setWhich] = useState<Which>('all');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Record<By, string[]>>({ place: [], colour: [], tag: [] });
  const [by, setBy] = useState<By>(() => kept<By>(BY_KEY, 'place'));
  const [books, setBooks] = useState<BookPreview | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const find = useRef<HTMLInputElement>(null);

  // The newest places come first, as they stood when the page was opened: changing a mark doesn't move its place.
  const came = useRef(new Map<string, number>());
  const load = useCallback(() => {
    const settle = (h: LibraryHighlight) => {
      const at = placeOf(h);
      if (!came.current.has(at)) came.current.set(at, h.mtime);
      return { ...h, mtime: came.current.get(at)! };
    };
    void window.nv.reading.highlights().then((r) => setAll(Array.isArray(r) ? r.map(settle) : []), () => setAll([]));
  }, []);
  useEffect(load, [load, files]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const off = window.nv.on.vaultChanged(() => {
      clearTimeout(timer);
      timer = setTimeout(load, 800);
    });
    return () => (clearTimeout(timer), off());
  }, [load]);

  // ── What is shown ──
  const { shown, shelves } = useMemo(() => {
    const at = filterLibrary(all ?? [], { q: query }).filter((h) => fitsIn(h, which));
    const ids: Record<By, (h: LibraryHighlight) => string[]> = { place: (h) => [placeOf(h)], colour: (h) => [h.colour], tag: (h) => h.tags };
    /** What fits everything chosen, or everything but one shelf's own choice: that is what the shelf counts. */
    const but = (skip?: By) => at.filter((h) => (Object.keys(ids) as By[]).every((s) => s === skip || !picked[s].length || ids[s](h).some((id) => picked[s].includes(id))));
    const count = (s: By) => {
      const sums = new Map<string, number>();
      for (const h of but(s)) for (const id of ids[s](h)) sums.set(id, (sums.get(id) ?? 0) + 1);
      return sums;
    };
    const titles = new Map((all ?? []).map((h) => [placeOf(h), called(h.title)]));
    const shelf = (id: By, many: string, one: string, name: (x: string) => string, own?: readonly HlColour[]): Choice => {
      const sums = count(id);
      const every = own ?? [...new Set([...sums.keys(), ...picked[id]])].sort((a, b) => (sums.get(b) ?? 0) - (sums.get(a) ?? 0) || name(a).localeCompare(name(b)));
      return { id, many, one, value: picked[id], onChange: (next) => setPicked((was) => ({ ...was, [id]: next })), of: every.map((x) => ({ id: x, name: name(x), n: sums.get(x) ?? 0, mark: own && INKS[x as HlColour] })) };
    };
    const used = HL_COLOURS.filter((c) => all?.some((h) => h.colour === c));
    const shelves = [shelf('colour', 'Colours', 'Any colour', (x) => COLOUR_MEANING[x as HlColour], used), shelf('place', 'Places', 'Any place', (x) => titles.get(x) ?? x), shelf('tag', 'Tags', 'Any tag', (x) => x)];
    return { shown: but(), shelves: shelves.filter((s) => s.of.length > 1) };
  }, [all, which, query, picked]);
  const [most, foot] = useMore(shown.length, [which, query, by, ...Object.values(picked).flat()].join('\n'));

  // ── What can be done ──
  const change = (h: LibraryHighlight, to: HlColour | null) => {
    if (to === h.colour) return;
    const at = rowsOf(page.current).findIndex((x) => x.dataset.id === h.key);
    const here = page.current?.contains(document.activeElement);
    flushSync(() => setAll((was) => was && (to ? was.map((x) => (x.key === h.key ? { ...x, colour: to } : x)) : was.filter((x) => x.key !== h.key))));
    if (here && document.activeElement === document.body) standOn(page.current, h.key, at);
    void paint(h, to).catch((err) => (showError(err), load()));
  };
  const near = useRef('');
  const look = (h: LibraryHighlight) => {
    near.current = h.key;
    setLooked(tab.id, { h, hands, others: (all ?? []).filter((x) => x.key !== h.key && placeOf(x) === placeOf(h)) });
    setGlance(tab.id, { path: h.path, line: h.line });
  };
  const hands: Hands = { canEdit, paint: change, onNear: look };
  // The look follows what it shows: another colour, or the first one left once it is gone.
  useEffect(() => {
    if (all) setBare(tab.id, !shown.length, !!all.length);
    const h = shown.find((x) => x.key === near.current) ?? shown[0];
    if (h) look(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id, all, !!shown.length]);
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    const h = shown.find((x) => x.key === idAt(e));
    const colour = h && canEdit && HL_COLOURS[Number(e.key) - 1];
    if (e.key === '/') find.current?.focus();
    else if (colour && coloursFor(h).includes(colour)) change(h, colour);
    else return;
    e.preventDefault();
  };

  const fromReader = () => void window.nv.reading.booksPick().then((p) => p && setBooks(p), showError);
  const sums = (Object.keys(WHICH) as (keyof typeof WHICH)[]).map((id) => ({ id, n: (all ?? []).filter((h) => fitsIn(h, id)).length, label: WHICH[id] })).filter((s) => s.n) as Sum<Which>[];
  const places = new Set((all ?? []).map(placeOf)).size;
  const chosen = Object.values(picked).some((x) => x.length);
  const showAll = () => (setWhich('all'), setPicked({ place: [], colour: [], tag: [] }), setQuery(''));
  const several = (all?.length ?? 0) > 6;
  return (
    <SheetPage
      tab={tab}
      room="wide"
      className="lb-page"
      title="Highlights"
      lede={all?.length ? `${some(all.length, 'thing', 'things', true)} you marked, in ${some(places, 'place')}.` : undefined}
      acts={!!all?.length && <Btn disabled={!canEdit} onClick={fromReader}>From a Kindle or Kobo</Btn>}
      menu={() => [{ label: 'Bring in highlights from a Kindle or Kobo', icon: 'book', disabled: !canEdit, run: fromReader }]}
    >
      {!all ? (
        <Wait name="Gathering your highlights" />
      ) : !all.length ? (
        <None title="Nothing marked yet." act={<Btn disabled={!canEdit} onClick={fromReader}>Bring some in from a Kindle or Kobo</Btn>}>Mark words in a note, a PDF or a page you are reading, and they gather here.</None>
      ) : (
        <div ref={page} onKeyDown={onKeyDown}>
          {several && sums.length > 1 && <div className="pl-sums"><Tally<Which> name="Your highlights in numbers" value={which} onChange={(id) => setWhich(id === which ? 'all' : id)} of={sums} /></div>}
          <div className="lb-spread" data-aside={(several && shelves.length > 0) || undefined}>
            <div>
              {several && (
                <div className="d-bar">
                  <Find value={query} onChange={setQuery} placeholder="Find a highlight" box={find} />
                  <ShelfBar of={shelves} />
                  <Pick name="Set out" menu={() => (Object.keys(BY) as By[]).map((id) => ({ label: BY[id], checked: by === id, run: () => (setBy(id), keep(BY_KEY, id)) }))}>{BY[by]}</Pick>
                </div>
              )}
              {(chosen || query.trim()) && shown.length > 0 && <p className="lb-now" role="status">{plural(shown.length, 'highlight')} of {all.length}. <button type="button" className="d-link" onClick={showAll}>Show them all</button></p>}
              {shown.length > 0 ? <Marks of={shown.slice(0, most)} all={shown} by={by} hands={hands} /> : <None title={query.trim() ? `No highlight says “${query.trim()}”.` : 'No highlight like that.'} act={<Btn onClick={showAll}>Show them all</Btn>} />}
              {foot}
            </div>
            {several && shelves.length > 0 && <ShelfAside name="What is marked" of={shelves} />}
          </div>
          {several && shown.length > 0 && <Keys of={[['/', 'find'], ['↑ ↓', 'move'], ['Enter', 'open it there'], ...(canEdit ? [['1 to 6', 'its colour'] as const] : []), ['Right click', 'everything else']]} />}
        </div>
      )}
      {books && <Books of={books} onClose={() => setBooks(null)} onDone={() => (setBooks(null), setTimeout(load, 400))} />}
    </SheetPage>
  );
}
