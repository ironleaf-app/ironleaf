// What lies near the sheet in front, on the desk left over beside it. For a note: what it links to, what links to it and
// what reads like it. For a list: the note under the pointer or the keys, read before it is opened. For Today: what
// changed lately, to pick up where you were.

import { useEffect, useMemo, useState } from 'react';
import { isPrivatePath } from '../../../shared/private';
import { isProjectProps } from '../../../shared/project-file';
import { dayStarters, suggestQuestions } from '../../../shared/search-ask-87';
import { keyWords } from '../../../shared/note-page';
import { isNotebookChatPath } from '../../../shared/notebook-chats';
import { likeWords } from '../../../shared/linked-list';
import { changedWords } from '../../../shared/notes-list';
import { saysParent } from '../../../shared/page-tree';
import { formatHotkey } from '../lib/hotkeys';
import { renderMarkdown } from '../lib/markdownRender';
import * as A from '../state/actions';
import { moduleOfTab } from '../state/module-tabs';
import { openAsk } from '../state/fit';
import { useApp, usePrefs } from '../state/store';
import type { TabState } from '../state/workspace';
import { begin, useDayFacts } from './asks';
import { useGlance } from './glance';
import { GAP, NEARBY } from './lay';
import { withoutProps } from './sheets/note/changes';
import { dayWords, plainLine } from './words';
import { saidName, saidTitle, useNoteRows, usePackNotes } from './work/notes';

const LISTS = new Set<TabState['type']>(['tasks', 'type', 'tag', 'bookmarks', 'find', 'highlights', 'inbox', 'meetings']);
/** A look at a note reads well from this wide; it is never wider than a page is read, so a wide desk has room past it. */
const LOOK = 640;
/** Lists that open into a page of the same kind, which has nothing beside it. */
const LISTS_ALONE = new Set<TabState['type']>(['people', 'projects']);
const kindOf = (tab: TabState): 'note' | 'list' | 'day' | 'pack' | null => (tab.type === 'note' && tab.path ? 'note' : tab.type === 'module' ? 'pack' : LISTS.has(tab.type) || (LISTS_ALONE.has(tab.type) && !/:./.test(tab.path ?? '') && !tab.path?.includes('/')) ? 'list' : tab.type === 'today' || tab.type === 'home' ? 'day' : null);
export const hasNearby = (tab: TabState): boolean => kindOf(tab) !== null;

/** A day's note often opens with its own day, which its name has said already. */
const sayDate = (words: string): boolean => /^(?:\p{L}+,? )?\d{1,2} \p{L}+ \d{4}$/u.test(words.trim());

const where = (e: { ctrlKey: boolean; metaKey: boolean }) => (e.ctrlKey || e.metaKey ? 'tab' : 'current');

interface Card {
  path: string;
  title: string;
  say: string;
  why: string;
}

function Cards({ cards }: { cards: Card[] }) {
  return cards.map((c) => (
    <button key={c.path} type="button" className="d-card" onClick={(e) => A.openPath(c.path, { where: where(e) })}>
      <b>{c.title}</b>
      {c.say && <span>{c.say}</span>}
      <small>{c.why}</small>
    </button>
  ));
}

function Neighbours({ path }: { path: string }) {
  const revision = useApp((s) => s.revision);
  const byPath = useApp((s) => s.byPath);
  const rows = useNoteRows();
  const [cards, setCards] = useState<Card[]>([]);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      const [back, out, like] = await Promise.all([
        window.nv.index.backlinks(path).catch(() => []),
        window.nv.index.outgoing(path).catch(() => []),
        window.nv.index.relatedNotes(path).catch(() => []),
      ]);
      if (!live) return;
      const seen = new Set([path]);
      /** How a note begins, for one with no line of its own about this. */
      const opening = (p: string | null | undefined): string => { const say = rows.find((r) => r.path === p)?.snippet ?? ''; return sayDate(say) ? '' : say; };
      const next: Card[] = [];
      const add = (p: string | null | undefined, say: string, why: string) => {
        if (!p || seen.has(p) || !byPath.has(p) || isNotebookChatPath(p)) return;
        seen.add(p);
        const title = byPath.get(p)!.title;
        // Two meetings of one name are told apart by their days.
        const day = /^(\d{4}-\d{2}-\d{2})[ _-]/.exec(title)?.[1];
        next.push({ path: p, title: saidTitle(title), say: say || (day ? dayWords(day) : ''), why });
      };
      for (const b of back) {
        if (saysParent(b)) {
          add(b.source, opening(b.source), 'Under this page');
          continue;
        }
        // Named among a note's facts ("owner: …"): what it is there, not the line as it is written.
        const fact = /^([\p{L}][\p{L} _-]{1,24}):/u.exec(b.context)?.[1];
        const key = fact && Object.keys(byPath.get(b.source)?.props ?? {}).find((k) => k.toLowerCase() === fact.toLowerCase());
        add(b.source, key ? '' : plainLine(b.context), key ? (/s$|^people$/i.test(key) ? `In its ${keyWords(key).toLowerCase()}` : `Its ${keyWords(key).toLowerCase()}`) : 'Mentions this');
      }
      for (const o of out) add(o.resolved, opening(o.resolved), 'Linked from here');
      for (const r of like) add(r.path, opening(r.path), likeWords(r));
      setCards(next.slice(0, 14));
    }, 220);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [path, revision, byPath]);
  return <Cards cards={cards} />;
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
  if (!at || !note || !page) return null;
  return (
    <button type="button" className="d-look" onClick={(e) => (at.line === undefined ? A.openPath(at.path, { where: where(e) }) : A.openAtLine(at.path, at.line, where(e)))}>
      <b>{saidTitle(note.title, note.label)}</b>
      <small>{at.path.split('/').slice(0, -1).join(' / ')}</small>
      <div className="markdown" inert dangerouslySetInnerHTML={{ __html: page.html }} />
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

const most = (width: number): number => 9 * Math.max(1, Math.min(3, Math.floor(width / NEARBY)));

/** What changed in a pack lately: the notes its page is made from. */
function LatelyIn({ id, width }: { id: string; width: number }) {
  const cards = usePackNotes(id).slice(0, most(width)).map<Card>((n) => ({ path: n.path, title: saidTitle(n.title, n.label), say: '', why: changedWords(n.mtime) }));
  return (
    <>
      <h2 className="d-near-name">Changed lately</h2>
      <div className="d-cards"><Cards cards={cards} /></div>
    </>
  );
}

function Lately({ width }: { width: number }) {
  const rows = useNoteRows();
  const cards = useMemo<Card[]>(() => rows.filter((r) => !r.quiet).slice(0, most(width)).map((r) => ({ path: r.path, title: saidName(r), say: sayDate(r.snippet) ? '' : r.snippet, why: changedWords(r.mtime) })), [rows, width]);
  return (
    <>
      <div className="d-cards"><Asks /></div>
      <h2 className="d-near-name">Lately</h2>
      <div className="d-cards"><Cards cards={cards} /></div>
    </>
  );
}

export function Nearby({ tab, x, width }: { tab: TabState; x: number; width: number }) {
  const kind = kindOf(tab);
  const at = useGlance(tab.id);
  // Room past the look: what lies near the note being looked at, as it would once it was opened.
  const past = kind === 'list' && !!at && width >= LOOK + GAP + NEARBY;
  return (
    <aside className="d-near d-scroll" aria-label="Nearby" data-past={past || undefined} style={{ '--x': `${x}px`, '--w': `${width}px` } as React.CSSProperties}>
      {kind === 'note' ? <div className="d-cards"><Asks note={tab.path!} /><Neighbours path={tab.path!} /></div> : kind === 'list' ? <Look tab={tab} /> : kind === 'pack' ? (at ? <div className="d-cards"><Neighbours key={at.path} path={at.path} /></div> : <LatelyIn id={moduleOfTab(tab) ?? ''} width={width} />) : <Lately width={width} />}
      {past && <div className="d-cards"><Neighbours key={at.path} path={at.path} /></div>}
    </aside>
  );
}
