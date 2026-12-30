// Everything that says the words. The words are written at the head of the sheet, as they would be on a page of notes
// made while looking; what says them is listed under, with the lines themselves and the words marked in them.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { clearNarrower, countByKind, KIND_LABEL, KIND_ORDER, NO_FILTERS, peopleInHits, projectsInHits, searchNarrowers, type DateRange, type SearchFilters } from '../../../../shared/search-ask-87';
import { shortWhen } from '../../../../shared/notes-list';
import { joinNames, plural } from '../../../../shared/words';
import { openMenu, type MenuItem } from '../../components/Menu';
import { carryOn } from '../../state/chat';
import { getAreas, setPick, useAreas, usePick } from '../../state/areas';
import { addBookmark, useBookmarks } from '../../state/bookmarks';
import { markRanges, progressWords, useFileIndexStatus } from '../../state/fileSearch';
import { setWorkspace } from '../../state/layout';
import { meaningProgressWords, useMeaningStatus } from '../../state/meaningSearch';
import { ocrProgressLine, useOcrStatus } from '../../state/ocr';
import { toast, useApp } from '../../state/store';
import * as W from '../../state/workspace';
import { setBare, setGlance } from '../glance';
import type { SheetProps } from '../sheet';
import { Btn, Key, None, Part, Pick, PickOne, Row, Rows, SheetPage, Tool, Wait, Word } from '../kit/parts';
import { openTurned } from '../../parts/meets/turned';
import { useAnswer } from '../work/answer';
import { factWords } from '../words';
import { Did, Doing, From, Words, worthShowing } from './ask/Answer';
import { canAnswer, lastWords, useFound, type Found, type FoundPart, type Order, type Said } from './find/found';
import { WAYS } from './find/ways';
import { Answered } from './find/Answered';
import { useAnswered } from '../../parts/find/answered';

const FIRST = 40;
const TIMES: Record<DateRange, string> = { any: 'Any time', today: 'Today', week: 'This week', month: 'This month' };
const ORDERS: Record<Order, string> = { best: 'Best first', lately: 'Newest first', name: 'By name' };

/** What each sheet was narrowed to, for coming back to it. */
interface Narrowed { filters: SearchFilters; capitals: boolean; library: boolean; order: Order }
const WIDE: Narrowed = { filters: NO_FILTERS, capitals: false, library: false, order: 'best' };
const narrowed = new Map<string, Narrowed>();

/** A line with the words looked for marked in it, as with a highlighter. */
function Marked({ text, ranges }: Pick<Said, 'text' | 'ranges'>) {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const [a, b] of ranges) {
    if (a < at) continue;
    if (a > at) parts.push(factWords(text.slice(at, a)));
    parts.push(<mark key={a}>{text.slice(a, b)}</mark>);
    at = b;
  }
  parts.push(factWords(text.slice(at)));
  return <>{parts}</>;
}

function Hit({ f, words, near }: { f: Found; words: string[]; near?(f: Found, line?: number): void }) {
  const [more, setMore] = useState(false);
  const lines = more ? f.lines : f.lines.slice(0, 2);
  const at = f.lines[0]?.line;
  return (
    <li>
      <div
        className="d-row f-hit"
        onPointerEnter={near && (() => near(f, at))}
        onFocus={near && (() => near(f, at))}
        onContextMenu={
          f.menu &&
          ((e) => {
            e.preventDefault();
            openMenu(e, f.menu!());
          })
        }
      >
        <div className="f-body">
          <button type="button" className="d-row-main" title={f.title} onClick={(e) => f.open(e, at)} onAuxClick={(e) => e.button === 1 && f.open({ ...e, ctrlKey: true } as MouseEvent, at)}>
            <b><Marked text={f.name} ranges={markRanges(f.name, words)} /></b>
          </button>
          {lines.map((s, i) => (
            <button key={i} type="button" className="f-line" tabIndex={i ? 0 : -1} onClick={(e) => f.open(e, s.line)}>
              {s.where && <small>{s.where}</small>}
              <Marked {...s} />
            </button>
          ))}
          <span className="d-facts">
            {f.facts.map((x) => <span key={x}>{x}</span>)}
            {f.lines.length > 2 && !more && <button type="button" className="d-link" onClick={() => setMore(true)}>More lines</button>}
          </span>
        </div>
        {(f.at || f.hint) && <span className="d-aside">{f.hint ? <Key keys={f.hint} /> : shortWhen(f.at!)}</span>}
        {f.menu && <span className="d-row-acts"><Tool icon="more" name="More" onClick={(e) => openMenu(e.currentTarget, f.menu!())} /></span>}
      </div>
    </li>
  );
}

function List({ part, words, near }: { part: FoundPart; words: string[]; near(f: Found, line?: number): void }) {
  const [shown, setShown] = useState(part.id === 'notes' ? FIRST : 8);
  const { list } = part;
  return (
    <Part name={part.name} count={list.length}>
      {part.say && <p className="d-said f-say">{part.say}</p>}
      <Rows name={part.name}>{list.slice(0, shown).map((f) => <Hit key={f.key} f={f} words={words} near={near} />)}</Rows>
      {list.length > shown && <Btn kind="quiet" className="d-rows-more" onClick={() => setShown((n) => n + 60)}>{plural(list.length - shown, 'more', 'more')}</Btn>}
    </Part>
  );
}

/** What the app is still reading, said once and only while it matters to what was found. */
function Reading() {
  const says = [progressWords(useFileIndexStatus()), ocrProgressLine(useOcrStatus()), meaningProgressWords(useMeaningStatus())].filter(Boolean);
  return says.length ? <p className="d-said f-reading" role="status">{says.map((s) => <span key={s}>{factWords(s)}</span>)}</p> : null;
}

function Ways({ onAdd }: { onAdd(type: string): void }) {
  return (
    <Part name="Ways to say what you mean">
      <dl className="f-ways">
        {WAYS.map((w) => (
          <div key={w.type}>
            <dt><button type="button" onClick={() => onAdd(w.type)}>{w.type}</button></dt>
            <dd>{w.say}</dd>
          </div>
        ))}
      </dl>
    </Part>
  );
}

export function FindSheet({ tab, focused }: SheetProps) {
  const from = (tab.path ?? '').replace(/^find:/, '');
  const [words, setWords] = useState(from);
  const [now, setNow] = useState<Narrowed>(() => narrowed.get(tab.id) ?? WIDE);
  const [again, setAgain] = useState(0);
  const [ways, setWays] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const noteCount = useApp((s) => s.notes.length);
  const areas = useAreas();
  const area = usePick('search');
  const kept = useBookmarks().filter((b) => b.type === 'search');
  const { answer, ask, stop, clear } = useAnswer();
  const there = useApp((s) => s.byPath);
  const beside = answer && !answer.m.pending ? worthShowing(answer.m, (p) => there.has(p)) : [];
  const [on, setOn] = useState<number | null>(null);
  const q = words.trim();
  const [told, askAgain] = useAnswered(q);
  const change = (to: Partial<Narrowed>) => setNow((was) => ({ ...was, ...to }));
  const narrow = (to: Partial<SearchFilters>) => setNow((was) => ({ ...was, filters: { ...was.filters, ...to } }));
  useEffect(() => void narrowed.set(tab.id, now), [tab.id, now]);

  const found = useFound({ query: words, ...now }, again);
  const { parts, hits, filters } = { ...found, filters: now.filters };

  // The sheet goes by the words on it, so its spine, Back and the kept desk all say what was looked for.
  const mine = useRef(from);
  useEffect(() => {
    if (from !== mine.current) {
      mine.current = from;
      setWords(from);
      setNow(WIDE);
      clear();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from]);
  useEffect(() => {
    if (q === mine.current) return;
    const timer = setTimeout(() => {
      mine.current = q;
      setWorkspace((ws) => W.updateTab(ws, tab.id, { path: `find:${q}` }));
    }, 500);
    return () => clearTimeout(timer);
  }, [q, tab.id]);

  // Opened with nothing on it, the last words looked for are there to use again or type over.
  useEffect(() => {
    if (!focused) return;
    const el = box.current;
    if (from) return;
    el?.focus();
    void lastWords().then((last) => {
      if (!last || box.current?.value) return;
      setWords(last);
      requestAnimationFrame(() => box.current?.select());
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id]);

  const near = (f: Found, line?: number) => setGlance(tab.id, f.note ? { path: f.note, ...(line === undefined ? {} : { line }) } : null);
  const top = parts.flatMap((p) => p.list).find((f) => f.note);
  useEffect(() => {
    if (!found.busy) setBare(tab.id, !top, !!q);
    if (top) near(top, top.lines[0]?.line);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [top?.key, found.busy]);

  const first = parts[0]?.list[0];
  const walk = () => body.current?.querySelector<HTMLElement>('.d-row-main')?.focus();
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' && first) {
      e.preventDefault();
      walk();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if ((e.ctrlKey || e.metaKey) && q) return askIt();
      if (!first || found.busy) return;
      first.open(e as unknown as MouseEvent, first.lines[0]?.line);
    } else if (e.key === 'Escape' && words) {
      e.stopPropagation();
      setWords('');
    }
  };

  const counts = useMemo(() => countByKind(hits, found.typeOf), [hits]); // eslint-disable-line react-hooks/exhaustive-deps
  const kinds = [{ id: 'all' as const, label: 'Everything' }, ...KIND_ORDER.filter((k) => counts[k] || filters.kind === k).map((k) => ({ id: k, label: KIND_LABEL[k], count: counts[k] })), ...(found.files || filters.kind === 'files' ? [{ id: 'files' as const, label: 'Files', count: found.files }] : [])];
  const people = useMemo(() => peopleInHits(hits, found.metaOf), [hits]); // eslint-disable-line react-hooks/exhaustive-deps
  const projects = useMemo(() => projectsInHits(hits, found.metaOf), [hits]); // eslint-disable-line react-hooks/exhaustive-deps
  const narrowers = searchNarrowers(filters, now.capitals);
  const inArea = areas && area !== 'all';
  const total = parts.reduce((n, p) => n + (p.id === 'does' ? 0 : p.list.length), 0);
  const many = (id: FoundPart['id']) => parts.find((p) => p.id === id)?.list.length ?? 0;
  const said = [
    [many('notes'), 'note', 'notes'],
    [many('files') + many('named'), 'file', 'files'],
    [many('pictures'), 'picture or PDF', 'pictures and PDFs'],
    [many('people'), 'person or organisation', 'people and organisations'],
    [many('boards') + many('comments'), 'place on a canvas or in a comment', 'places on canvases and in comments'],
  ].flatMap(([n, one, more]) => (n ? [plural(n as number, one as string, more as string)] : []));
  const backs = many('backs');
  if (backs) said.push(backs === 1 ? 'the back of a page' : `the backs of ${plural(backs, 'page')}`);
  const meant = found.meant;
  const lede = !q ? `Any words, in any order. ${plural(noteCount, 'note')} here, and the files, pictures and comments beside them.` : found.busy && !total ? 'Looking.' : !total ? '' : `Found ${backs && said.length === 1 ? 'on' : 'in'} ${joinNames(said) || plural(many('near'), 'note')}${found.busy ? ' so far' : ''}.${narrowers.length || inArea ? ' Narrowed down, so there may be more.' : ''}`;

  const askIt = () => {
    ask(q);
    body.current?.scrollIntoView({ block: 'nearest' });
  };
  const wide = () => {
    setNow(WIDE);
    if (area !== 'all') setPick('search', 'all');
  };
  const add = (type: string) => {
    setWords((w) => `${w.trim()}${w.trim() ? ' ' : ''}${type}`);
    setWays(false);
    requestAnimationFrame(() => {
      const el = box.current;
      if (!el) return;
      el.focus();
      const from = el.value.length - type.length;
      const inner = /word|words|this OR that|idea|draft|\\d\{4\}/.exec(type);
      if (inner) el.setSelectionRange(from + inner.index, from + inner.index + inner[0].length);
    });
  };

  const changed = <Btn kind="quiet" title="What was thought about it, oldest first, and where it turned" onClick={() => openTurned(q, '')}>How it changed</Btn>;
  const isKept = kept.some((b) => b.type === 'search' && b.query === q);
  const menu = (): MenuItem[] => [
    { label: ways ? 'Put away the ways to search' : 'Ways to say what you mean', run: () => setWays((w) => !w) },
    { label: isKept ? 'This search is bookmarked' : 'Bookmark this search', disabled: !q || isKept, run: () => (addBookmark({ type: 'search', query: q }), toast('Bookmarked. It is in the contents.')) },
  ];
  const where = filters.titlesOnly ? 'In names only' : now.library ? 'Everywhere, templates too' : 'Everywhere';
  const areaMenu = (): MenuItem[] => {
    const chosen = area === 'all' ? [] : area;
    const flip = (id: string) => setPick('search', chosen.includes(id) ? (chosen.length > 1 ? chosen.filter((x) => x !== id) : 'all') : [...chosen, id]);
    return [
      { label: 'Every area', checked: area === 'all', run: () => setPick('search', 'all') },
      { separator: true },
      ...(getAreas()?.areas ?? []).filter((a) => !a.hidden).map((a) => ({ label: a.name, checked: chosen.includes(a.id), run: () => flip(a.id) })),
      { label: 'Not in an area', checked: chosen.includes(''), run: () => flip('') },
    ];
  };

  return (
    <SheetPage tab={tab} menu={menu} className="f-page">
      <header className="f-top">
        <textarea
          ref={box}
          className="d-title f-words"
          rows={1}
          value={words}
          placeholder="What are you looking for?"
          aria-label="What to look for"
          aria-describedby={`f-say-${tab.id}`}
          spellCheck={false}
          onChange={(e) => {
            setWords(e.target.value.replace(/\n/g, ' '));
            if (answer) clear();
          }}
          onKeyDown={onKey}
        />
        <p className="d-lede" id={`f-say-${tab.id}`} aria-live="polite">
          {meant && total > 0 && <>No note says “{q}”. Did you mean <Word onClick={() => setWords(meant)}>{meant}</Word>? </>}
          {lede}
        </p>
      </header>
      {q && (
        <div className="f-bar">
          {kinds.length > 1 && <PickOne name="What kind" value={filters.kind} onChange={(kind) => narrow({ kind })} of={kinds} />}
          <div className="f-narrow">
            <Pick name="Where the words are" data-chosen={filters.titlesOnly || now.library || now.capitals || undefined} menu={() => [
              { label: 'Everywhere', checked: !filters.titlesOnly, run: () => narrow({ titlesOnly: false }) },
              { label: 'In names only', checked: filters.titlesOnly, run: () => narrow({ titlesOnly: true }) },
              { separator: true },
              { label: 'Capitals must match', checked: now.capitals, run: () => change({ capitals: !now.capitals }) },
              { label: 'Templates and references too', checked: now.library, hint: found.leftOut ? String(found.leftOut) : undefined, run: () => change({ library: !now.library }) },
            ]}>{now.capitals ? `${where}, capitals matching` : where}</Pick>
            {areas && <Pick name="Which area" data-chosen={inArea || undefined} menu={areaMenu}>{area === 'all' ? 'Every area' : area.map((id) => areas.areas.find((a) => a.id === id)?.name ?? 'Not in an area').join(', ')}</Pick>}
            {(people.length > 0 || filters.person) && <Pick name="Who it names" data-chosen={!!filters.person || undefined} menu={() => [{ label: 'Anyone', checked: !filters.person, run: () => narrow({ person: '' }) }, { separator: true }, ...people.slice(0, 14).map((p) => ({ label: p.name, hint: String(p.count), checked: filters.person === p.name, run: () => narrow({ person: p.name }) }))]}>{filters.person || 'Anyone'}</Pick>}
            {(projects.length > 0 || filters.project) && <Pick name="Which project" data-chosen={!!filters.project || undefined} menu={() => [{ label: 'Any project or none', checked: !filters.project, run: () => narrow({ project: '' }) }, { separator: true }, ...projects.slice(0, 14).map((p) => ({ label: p.name, hint: String(p.count), checked: filters.project === p.name, run: () => narrow({ project: p.name }) }))]}>{filters.project || 'Any project'}</Pick>}
            <Pick name="When it last changed" data-chosen={filters.date !== 'any' || undefined} menu={() => (Object.keys(TIMES) as DateRange[]).map((d) => ({ label: TIMES[d], checked: filters.date === d, run: () => narrow({ date: d }) }))}>{TIMES[filters.date]}</Pick>
            <Pick name="In what order" menu={() => (Object.keys(ORDERS) as Order[]).map((o) => ({ label: ORDERS[o], checked: now.order === o, run: () => change({ order: o }) }))}>{ORDERS[now.order]}</Pick>
          </div>
        </div>
      )}
      <div ref={body} className="f-found">
        {ways && <Ways onAdd={add} />}
        {told && !answer && (total > 0 || !found.busy) && <Answered told={told} onSettled={askAgain} />}
        {q && canAnswer() && (answer ? (
          <section className="f-answer" aria-label="Answer">
            <div className="a-answer" data-from={beside.length > 0 || undefined}>
              <div className="a-body">
                {answer.m.pending ? <Doing steps={answer.m.steps ?? []} quiet={!!answer.m.content} /> : <Did steps={answer.m.steps ?? []} />}
                {answer.m.content && <Words m={answer.m} on={on} onMark={setOn} />}
                {answer.m.error && <p className="d-late">{answer.m.error}</p>}
                <div className="f-answer-acts">
                  {answer.m.pending ? <Btn kind="quiet" onClick={stop}>Stop</Btn> : (
                    <>
                      {answer.m.content && <Btn onClick={() => carryOn(answer.question, answer.m)}>Go on from here</Btn>}
                      <Btn kind="quiet" onClick={clear}>Put it away</Btn>
                    </>
                  )}
                </div>
              </div>
              {beside.length > 0 && <From list={beside} on={on} onMark={setOn} />}
            </div>
          </section>
        ) : (
          total > 0 && <p className="f-ask"><Btn onClick={askIt}>Answer it from my notes</Btn><Key keys="Mod+Enter" />{changed}</p>
        ))}
        {q && !canAnswer() && total > 0 && <p className="f-ask">{changed}</p>}
        {found.wrong ? (
          <None title="The search didn’t work." act={<Btn kind="main" onClick={() => setAgain((n) => n + 1)}>Try again</Btn>}>{found.wrong}</None>
        ) : !q ? (
          <>
            {kept.length > 0 && <Part name="Bookmarks"><Rows name="Kept searches">{kept.map((b) => b.type === 'search' && <Row key={b.id} name={b.title ?? b.query} say={b.title && b.title !== b.query ? b.query : undefined} onOpen={() => setWords(b.query)} />)}</Rows></Part>}
            {!ways && <Ways onAdd={add} />}
          </>
        ) : parts.length ? (
          parts.map((p) => <List key={`${p.id} ${q}`} part={p} words={found.words} near={near} />)
        ) : found.busy ? (
          <Wait name="Looking" />
        ) : told ? null : narrowers.length || inArea ? (
          <None title={`Nothing ${narrowers.map((n) => n.words.toLocaleLowerCase('en-AU')).join(', ') || 'in that area'} says “${q}”.`} act={<><Btn kind="main" onClick={wide}>Look everywhere</Btn>{narrowers.length > 1 && <Btn kind="quiet" onClick={() => (narrowers[0].id === 'capitals' ? change({ capitals: false }) : change({ filters: clearNarrower(filters, narrowers[0].id) }))}>Leave out “{narrowers[0].words}”</Btn>}</>}>{hits.length ? `${plural(hits.length, 'note does', 'notes do')} elsewhere.` : undefined}</None>
        ) : (
          <None title={`Nothing says “${q}”.`} act={canAnswer() ? <Btn kind="main" onClick={askIt}>Ask about it instead</Btn> : <Btn onClick={() => setWords('')}>Look for something else</Btn>}>{found.leftOut ? `${plural(found.leftOut, 'template or reference does', 'templates and references do')}.` : 'Fewer words, or another way of saying it, may find it.'}</None>
        )}
        {q && found.leftOut > 0 && parts.length > 0 && <p className="d-said f-left">{plural(found.leftOut, 'template or reference says', 'templates and references say')} it too. <Word onClick={() => change({ library: true })}>Show them</Word></p>}
        {q && <Reading />}
      </div>
    </SheetPage>
  );
}
