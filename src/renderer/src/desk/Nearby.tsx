// What lies near the sheet in front, on the desk left over beside it. For a note: what it links to, what links to it and
// what reads like it. For a list: the note under the pointer or the keys, read before it is opened. For Today: what
// changed lately, to pick up where you were.

import { useEffect, useMemo, useRef, useState } from 'react';
import { isoDay } from '../../../shared/days';
import { isPrivatePath } from '../../../shared/private';
import { isProjectProps } from '../../../shared/project-file';
import { dayStarters, suggestQuestions } from '../../../shared/search-ask-87';
import { isNotebookChatPath } from '../../../shared/notebook-chats';
import { likeWords } from '../../../shared/linked-list';
import { isHistoryNote, isThing, latestFirst, namedAs, oneEach, onlyLinks, toldApart, type NearOne } from '../../../shared/note-side';
import { changedWords, opening } from '../../../shared/notes-list';
import { saysParent } from '../../../shared/page-tree';
import { folderOfPath } from '../../../shared/paths';
import { historyPathFor } from '../../../shared/project-tidy';
import { formatHotkey } from '../lib/hotkeys';
import { renderMarkdown } from '../lib/markdownRender';
import { Icon } from '../components/Icon';
import * as A from '../state/actions';
import { moduleOfTab } from '../state/module-tabs';
import { openAsk } from '../state/fit';
import { notebookAt, showBookBeside } from '../state/notebooks';
import { savePrefs, useApp, usePrefs } from '../state/store';
import type { TabState } from '../state/workspace';
import { begin, useDayFacts } from './asks';
import { useGlance } from './glance';
import { LOOKS } from './looks';
import { setHollow } from './push';
import { withoutProps } from './sheets/note/changes';
import { Side } from './sheets/note/Side';
import { daysSaid, dayWords, plainLine } from './words';
import { rowSaid } from '../../../shared/line-said';
import { saidName, saidTitle, useNoteRows, usePackNotes } from './work/notes';

const LISTS = new Set<TabState['type']>(['tasks', 'type', 'tag', 'bookmarks', 'find', 'highlights', 'inbox', 'meetings', 'tidy']);
/** Lists that open into a page of the same kind, which has nothing beside it. */
const LISTS_ALONE = new Set<TabState['type']>(['people', 'projects']);
const kindOf = (tab: TabState): 'note' | 'list' | 'day' | 'pack' | null => (tab.type === 'note' && tab.path ? 'note' : tab.type === 'module' ? 'pack' : LISTS.has(tab.type) || (LISTS_ALONE.has(tab.type) && !/:./.test(tab.path ?? '') && !tab.path?.includes('/')) ? 'list' : tab.type === 'today' || tab.type === 'home' ? 'day' : null);
/** What the column beside a page would show: a look at the row under the pointer, what lies near it, or nothing. */
export const besideOf = (tab: TabState): 'look' | 'near' | null => { const kind = kindOf(tab); return kind === 'list' ? 'look' : kind && 'near'; };

/** A day's note often opens with its own day, which its name has said already. */
const sayDate = (words: string): boolean => /^(?:\p{L}+,? )?\d{1,2} \p{L}+ \d{4}$/u.test(words.trim());

const where = (e: { ctrlKey: boolean; metaKey: boolean }) => (e.ctrlKey || e.metaKey ? 'beside' : 'current');

interface Card {
  path: string;
  title: string;
  say: string;
  why: string;
}
type Near = Card & NearOne;

function Cards({ cards }: { cards: Card[] }) {
  return cards.map((c) => (
    <button key={c.path} type="button" className="d-card" onClick={(e) => A.openPath(c.path, { where: where(e) })}>
      <b>{c.title}</b>
      {c.say && <span>{opening(daysSaid(c.say), 120)}</span>}
      <small>{c.why}</small>
    </button>
  ));
}

/** What is nearest is read; a column of fourteen is not. The rest are one press away. */
const FIRST = 5;

/** What a note belongs to: the project whose folder it is in, or that folder. */
const placeIn = (byPath: ReadonlyMap<string, { path: string; title: string; props?: Record<string, unknown> }>) => (p: string): string => {
  const home = folderOfPath(p);
  const project = [...byPath.values()].find((n) => folderOfPath(n.path) === home && isProjectProps(n.props));
  return project ? saidTitle(project.title) : (home.split('/').pop() ?? '');
};

/** `held`: the people and meetings it links to are on the slip above, and not said again. `whole`: the page has every
 *  meeting and everyone that names it too. */
function Neighbours({ path, held, whole }: { path: string; held?: boolean; whole?: boolean }) {
  const revision = useApp((s) => s.revision);
  const byPath = useApp((s) => s.byPath);
  const rows = useNoteRows();
  const [cards, setCards] = useState<Card[]>([]);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      const [back, out, like] = await Promise.all([
        window.nv.index.backlinks(path).catch(() => []),
        window.nv.index.outgoing(path).catch(() => []),
        window.nv.index.relatedNotes(path).catch(() => []),
      ]);
      if (!live) return;
      // A project's own History is on its page already.
      const seen = new Set(isProjectProps(byPath.get(path)?.props) ? [path, historyPathFor(path)] : [path]);
      /** How a note begins, for one with no line of its own about this. */
      const opening = (p: string | null | undefined): string => { const say = rows.find((r) => r.path === p)?.snippet ?? ''; return sayDate(say) ? '' : say; };
      const under: Near[] = [];
      const named: Near[] = [];
      const next: Near[] = [];
      /** What only lists this among others, and what a project used to say: after all the rest. */
      const last: Near[] = [];
      const add = (to: Near[], p: string | null | undefined, say: string, why: string) => {
        const note = p && !seen.has(p) && !isNotebookChatPath(p) ? byPath.get(p) : undefined;
        if (!note) return;
        seen.add(note.path);
        // Two meetings of one name are told apart by their days, and so are the weekly updates.
        const [, week] = note.props?.type === 'weekly-update' ? (/^(\d{4}-\d{2}-\d{2})/.exec(String(note.props.week ?? '')) ?? []) : [];
        const [, day, name] = /^(\d{4}-\d{2}-\d{2})($|[ _-])/.exec(note.title) ?? [];
        const on = week ?? (name ? day : undefined);
        to.push({ path: note.path, title: week ? 'Weekly update' : saidTitle(note.title), say: say || (on ? dayWords(on) : ''), why, day: week ?? day, at: note.mtime ?? 0 });
      };
      const own = saidTitle(byPath.get(path)?.title ?? A.titleOf(path));
      /** The line this is named on; nothing when it only names it ("Project: Bakery partnership"). */
      const line = (b: { source: string; context: string }): string => {
        const row = rowSaid(b.context, byPath.get(path)?.title ?? A.titleOf(path));
        if (row !== null) return plainLine(row);
        const said = plainLine(b.context);
        return said.replace(own, ' ').split(/[^\p{L}\p{N}]+/u).filter(Boolean).length > 1 ? said : '';
      };
      for (const b of back) {
        if (saysParent(b)) {
          add(under, b.source, opening(b.source), 'Under this page');
          continue;
        }
        if (whole && isThing(b.source, byPath.get(b.source)?.props)) {
          seen.add(b.source);
          continue;
        }
        // Named among a note's facts ("owner: …"): what it is there, not the line as it is written.
        const fact = /^([\p{L}][\p{L} _-]{1,24}):/u.exec(b.context)?.[1];
        const props = byPath.get(b.source)?.props ?? {};
        const key = fact && Object.keys(props).find((k) => k.toLowerCase() === fact.toLowerCase());
        if (!key && onlyLinks(b.context)) add(last, b.source, '', 'Links here');
        else add(isHistoryNote(b.source) ? last : named, b.source, key ? '' : line(b), key ? namedAs(key, props[key]) : 'Mentions this');
      }
      for (const o of out) {
        if (held && o.resolved && isThing(o.resolved, byPath.get(o.resolved)?.props)) seen.add(o.resolved);
        else add(next, o.resolved, opening(o.resolved), 'Linked from here');
      }
      // One day's page reads much like another's, which says nothing of either: days are near each other only by a link.
      const aDay = (p: string) => /^\d{4}-\d{2}-\d{2}$/.test(A.titleOf(p));
      for (const r of like) if (!(aDay(path) && aDay(r.path))) add(next, r.path, opening(r.path), likeWords(r));
      const one = (of: Near[]) => oneEach(of, isoDay(new Date()), dayWords);
      setCards(toldApart([...under, ...latestFirst(one(named)), ...one(next), ...one(last)].slice(0, 14), placeIn(byPath)));
    }, 220);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [path, revision, byPath, held, whole]);
  useEffect(() => setAll(false), [path]);
  const left = cards.length - FIRST;
  return (
    <>
      <Cards cards={all || left < 2 ? cards : cards.slice(0, FIRST)} />
      {!all && left > 1 && <button type="button" className="d-near-more" onClick={() => setAll(true)}>{left} more like these</button>}
    </>
  );
}

/** The note a list has under the pointer, as it would read. Pressing it opens it. */
function Look({ tab }: { tab: TabState }) {
  const at = useGlance(tab.id);
  const note = useApp((s) => (at ? s.byPath.get(at.path) : undefined));
  const [page, setPage] = useState<{ path: string; html: string } | null>(null);
  useEffect(() => {
    if (!at) return setPage(null);
    let live = true;
    void window.nv.notes.read(at.path).then((text) => {
      if (!live) return;
      const body = withoutProps(text);
      // A task is read where it stands: the lines round it, not the top of a long note.
      const from = at.line === undefined ? 0 : Math.max(0, at.line - (text.split('\n').length - body.split('\n').length) - 6);
      const lines = body.split('\n').slice(from, from + 60).join('\n');
      setPage({ path: at.path, html: renderMarkdown(lines, { from: at.path, interactive: false }) });
    }, () => live && setPage(null));
    return () => void (live = false);
  }, [at, note?.mtime]);
  const seen = at && note ? { tab, note, line: at.line } : null;
  const own = seen && LOOKS.find((l) => l.fits(seen));
  if (own)
    return (
      <section className="d-look" aria-label={saidTitle(seen.note.title)}>
        {!own.named && <button type="button" className="d-look-name" onClick={(e) => (seen.line === undefined ? A.openPath(seen.note.path, { where: where(e) }) : A.openAtLine(seen.note.path, seen.line, where(e)))}>{saidTitle(seen.note.title, seen.note.label)}</button>}
        {own.show(seen)}
      </section>
    );
  if (!at || !note) return <div className="d-look" data-none><p>The row you point at shows here.</p></div>;
  if (!page) return <div className="d-look" data-none />;
  return (
    <button type="button" className="d-look" onClick={(e) => (at.line === undefined ? A.openPath(at.path, { where: where(e) }) : A.openAtLine(at.path, at.line, where(e)))}>
      <b>{saidTitle(note.title, note.label)}</b>
      <small>{at.path.split('/').slice(0, -1).join(' / ')}</small>
      {page.html.trim() ? <div className="markdown" inert dangerouslySetInnerHTML={{ __html: page.html }} /> : <p>Nothing is written in it yet.</p>}
    </button>
  );
}

/** What could be asked about what is in front, one press each: a slip on top of what lies near it. */
function Asks({ note }: { note?: string }) {
  const on = usePrefs().chatSuggestions;
  const ready = useApp((s) => s.settings?.ai.ready === true);
  const meta = useApp((s) => (note ? s.byPath.get(note) : undefined));
  const hasProjects = useApp((s) => s.notes.some((n) => isProjectProps(n.props)));
  const shown = on && ready && (note ? !!meta && !isPrivatePath(note) : true);
  const day = useDayFacts(shown && !note);
  if (!shown || (!note && !day)) return null;
  const kind = meta?.props?.type;
  const of = note ? suggestQuestions({ title: meta!.title, type: typeof kind === 'string' ? kind : undefined, hasProjects }) : dayStarters(day, hasProjects);
  return (
    <section className="d-asks" aria-label={note ? 'Ask AI about this' : 'Ask AI'}>
      <button type="button" className="d-asks-top" title={`Ask in your own words (${formatHotkey('Mod+J')})`} onClick={() => openAsk()}>{note ? 'Ask AI about this' : 'Ask AI'}</button>
      {of.slice(0, 3).map((q) => <button key={q} type="button" onClick={() => begin(q, note)}>{q.replace(/^Summarise “.*”$/, 'Summarise it')}</button>)}
    </section>
  );
}

const MOST = 9;

/** What changed in a pack lately: the notes its page is made from. */
function LatelyIn({ id }: { id: string }) {
  const cards = usePackNotes(id).slice(0, MOST).map<Card>((n) => ({ path: n.path, title: saidTitle(n.title, n.label), say: '', why: changedWords(n.mtime) }));
  return (
    <>
      <h2 className="d-near-name">Changed lately</h2>
      <div className="d-cards"><Cards cards={cards} /></div>
    </>
  );
}

function Lately() {
  const rows = useNoteRows();
  const byPath = useApp((s) => s.byPath);
  const cards = useMemo<Card[]>(() => {
    // One of a name: a page written afresh every morning is there once, as its newest.
    const names = new Set<string>();
    const out: Card[] = [];
    for (const r of rows) {
      const title = saidName(r);
      const name = title.replace(/[\d:., ]+$/, '').toLocaleLowerCase('en-AU') || title;
      if (r.quiet || names.has(name)) continue;
      names.add(name);
      if (out.push({ path: r.path, title, say: sayDate(r.snippet) ? '' : r.snippet, why: changedWords(r.mtime) }) === MOST) break;
    }
    return toldApart(out, placeIn(byPath));
  }, [rows, byPath]);
  return (
    <>
      <div className="d-cards"><Asks /></div>
      <h2 className="d-near-name">Lately</h2>
      <div className="d-cards"><Cards cards={cards} /></div>
    </>
  );
}

/** `at`: where it lies; nowhere while it has nothing in it, when it waits out of sight for something to show. */
export function Nearby({ tab, at: lies }: { tab: TabState; at: { x: number; width: number } | null }) {
  const kind = kindOf(tab);
  const ref = useRef<HTMLElement>(null);
  const { type, path } = tab;
  useEffect(() => {
    const el = ref.current;
    if (!el || kind === 'list') return;
    let timer = 0;
    const read = () => setHollow({ type, path }, ![...el.children].some((c) => !c.matches('.d-near-hide') && c.textContent?.trim()));
    const soon = (ms: number) => (clearTimeout(timer), (timer = window.setTimeout(read, ms)));
    soon(900);
    const watch = new MutationObserver(() => soon(300));
    watch.observe(el, { childList: true, subtree: true, characterData: true });
    return () => (clearTimeout(timer), watch.disconnect());
  }, [kind, type, path]);
  const at = useGlance(tab.id);
  const project = useApp((s) => tab.mode === 'page' && isProjectProps(s.byPath.get(tab.path ?? '')?.props));
  return (
    <aside ref={ref} className="d-near d-scroll" aria-label="Nearby" data-kind={kind ?? undefined} inert={!lies} hidden={!lies} style={{ '--x': `${lies?.x ?? 0}px`, '--w': `${lies?.width ?? 300}px` } as React.CSSProperties}>
      {kind === 'note' ? <div className="n-beside"><Asks note={tab.path!} /><Side key={tab.path} path={tab.path!} whole={project} /><Neighbours path={tab.path!} held whole={project} /></div> : kind === 'list' ? <Look tab={tab} /> : kind === 'pack' ? (at ? <><Look tab={tab} /><div className="d-cards"><Neighbours key={at.path} path={at.path} /></div></> : <LatelyIn id={moduleOfTab(tab) ?? ''} />) : <Lately />}
      <button type="button" className="d-tool d-near-hide" title="Hide this column" aria-label="Hide what is beside the page" onClick={() => (notebookAt(tab.path) ? showBookBeside(false) : void savePrefs({ beside: false }))}><Icon name="sidebarRight" size={15} /></button>
    </aside>
  );
}
