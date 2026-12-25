// The foot of a note: what is joined to it, where the reading ends. Records that belong with it first (its actions,
// meetings, people, files), then one list of the notes that link here, name it, or are like it, each once, with the
// lines that say so. A line that only names this note can be made a link from here.

import { useEffect, useMemo, useState } from 'react';
import { matchesQuery, snippetOf, type Snippet } from '../../../shared/note-context';
import { likeWords, mergeLinked, reasonWords, type LinkedReason, type LinkedRow } from '../../../shared/linked-list';
import { keyWords } from '../../../shared/note-page';
import { saysParent } from '../../../shared/page-tree';
import { isPrivatePath } from '../../../shared/private';
import { plural } from '../../../shared/words';
import { Find } from '../desk/kit/parts';
import { dayLine, dayWords, placeWords } from '../desk/words';
import { saidTitle } from '../desk/work/notes';
import { linkMentionLine } from '../lib/mentionLink';
import { useNoteLinks } from '../lib/noteLinks';
import { useApp } from '../state/store';
import { Icon } from './Icon';
import { ConnectedGroupList } from './ConnectedRows';
import type { ConnectedGroup, VaultRecord } from '../../../shared/records';
import { displayName } from '../state/actions';
import { openRecordPage, openRef } from '../state/openRef';

const titleOf = (p: string) => (p.split('/').pop() ?? p).replace(/\.md$/i, '');

/** To what is linked, at the foot of the note in front. The foot only draws near the end of a long note, so the page
 *  goes there first to wake it. */
export function goToNoteFoot() {
  const sheet = document.querySelector('.d-sheet[data-front]') ?? document;
  if (!sheet.querySelector('.n-linked')) {
    const scroller = sheet.querySelector('.note-editor .cm-scroller, .reading');
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }
  let tries = 0;
  const land = () => {
    const foot = sheet.querySelector('.n-linked');
    if (foot) foot.scrollIntoView({ block: 'start', behavior: 'smooth' });
    else if (tries++ < 10) requestAnimationFrame(land);
  };
  requestAnimationFrame(land);
}

/** A snippet, its marks as <mark>: drawn as text, so nothing in another note can become markup here. */
function Marked({ snippet }: { snippet: Snippet }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  snippet.ranges.forEach(([a, b], i) => {
    if (a < at) return;
    if (a > at) parts.push(snippet.text.slice(at, a));
    parts.push(<mark key={i}>{snippet.text.slice(a, b)}</mark>);
    at = b;
  });
  parts.push(snippet.text.slice(at));
  return (
    <span className="foot-snippet-text">
      {snippet.cutStart && '…'}
      {parts}
      {snippet.cutEnd && '…'}
    </span>
  );
}

/** A group shows this many before "Show all": everything stays one press away. */
const FIRST = 6;
/** The lines of one note that say so, before "more lines". */
const LINES = 3;
const REASONS: LinkedReason[] = ['links', 'mentions', 'related'];
/** The strongest reason a note is here: the group it is listed in. */
const mainReason = (r: LinkedRow): LinkedReason => REASONS.find((x) => r.reasons.includes(x)) ?? 'related';
const beside = (e: { ctrlKey: boolean; metaKey: boolean }) => e.ctrlKey || e.metaKey;

/** Where a note is kept, or for one named by its day, that day. */
function placeOf(r: LinkedRow): string {
  const day = /^(\d{4}-\d{2}-\d{2})[ _-]/.exec(r.title)?.[1];
  return day ? dayWords(day) : placeWords(r.folder);
}

export function NoteFoot({ path, onOpen }: { path: string; onOpen(path: string, line: number | undefined, newTab: boolean): void }) {
  const revision = useApp((s) => s.revision);
  const byPath = useApp((s) => s.byPath);
  const meta = byPath.get(path);
  const [query, setQuery] = useState('');
  const [more, setMore] = useState<Set<string>>(new Set());
  const [all, setAll] = useState<Set<string>>(new Set());
  const { links, failed, retry } = useNoteLinks(isPrivatePath(path) ? '' : path, revision);
  // A page under this one is listed as that, just above: the line that puts it there is not a mention as well.
  const linked = useMemo(() => (links?.backlinks ?? []).filter((l) => !saysParent(l)), [links]);
  const mentioned = useMemo(() => (links?.unlinked ?? []).filter((l) => !saysParent(l)), [links]);
  const related = useMemo(() => (links?.related ?? []).filter((x) => x.path !== path), [links, path]);
  /** What the connected vault joins to this note (null: it doesn't hold it). */
  const [connected, setConnected] = useState<ConnectedGroup[] | null>(null);
  const [peekTick, setPeekTick] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const names = useMemo(() => {
    const title = meta?.title ?? titleOf(path);
    return [...new Set([title, saidTitle(title), ...(meta?.aliases ?? [])])];
  }, [meta, path]);

  useEffect(() => {
    let alive = true;
    void window.nv.records
      .peek({ path })
      .catch(() => null)
      .then((c) => {
        if (alive) setConnected(c ? c.groups : null);
      });
    return () => {
      alive = false;
    };
  }, [path, revision, peekTick]);

  useEffect(() => {
    setQuery('');
    setMore(new Set());
    setAll(new Set());
  }, [path]);

  const rows = useMemo(() => mergeLinked(linked, mentioned, related).filter((r) => r.path !== path), [linked, mentioned, related, path]);

  const linkIt = async (source: string, line: number) => {
    setBusy(`${source}:${line}`);
    try {
      await linkMentionLine(source, line, path);
    } finally {
      setBusy(null);
    }
  };
  const flip = (set: typeof setMore, key: string) =>
    set((was) => {
      const next = new Set(was);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  /** Named among a note's facts ("owner: …"): what this is there, not the line as it is written. */
  const factOf = (r: LinkedRow, prop: string): string => {
    const key = Object.keys(byPath.get(r.path)?.props ?? {}).find((k) => k.toLowerCase() === prop.toLowerCase()) ?? prop;
    return /s$|^people$/i.test(key) ? `In its ${keyWords(key).toLowerCase()}` : `Its ${keyWords(key).toLowerCase()}`;
  };

  const linkedItem = (r: LinkedRow, reason: LinkedReason) => {
    const facts = [...new Set(r.linkedLines.flatMap((l) => (l.prop ? [factOf(r, l.prop)] : [])))];
    const lines = [...r.linkedLines.filter((l) => !l.prop).map((l) => ({ ...l, linkable: false })), ...r.mentionLines.map((l) => ({ ...l, linkable: true }))];
    const shown = more.has(r.path) ? lines : lines.slice(0, LINES);
    const title = saidTitle(r.title);
    const say = facts.length ? facts.join(', ') : !lines.length && reason === 'related' && r.related ? likeWords(r.related) : '';
    return (
      <li key={r.path} className="foot-item">
        <button type="button" className="foot-item-head" title="Open (Ctrl+click: beside this)" onClick={(e) => onOpen(r.path, undefined, beside(e))}>
          <span className="foot-item-name">{title}</span>
          <span className="foot-item-folder">{placeOf(r)}</span>
        </button>
        {say && <p className="foot-item-why">{say}</p>}
        {shown.map((l) => (
          <div key={`${l.linkable}:${l.line}`} className="foot-row">
            <button type="button" className="foot-snippet" title="Open at this line" onClick={(e) => onOpen(r.path, l.line, beside(e))}>
              <Marked snippet={snippetOf(dayLine(l.context), names)} />
            </button>
            {l.linkable && (
              <button type="button" className="foot-link-it" disabled={busy === `${r.path}:${l.line}`} title={`Make “${names[0]}” a link in ${title}`} onClick={() => void linkIt(r.path, l.line)}>
                <Icon name="link" size={12} />
                <span>Link it</span>
              </button>
            )}
          </div>
        ))}
        {lines.length > LINES && (
          <button type="button" className="foot-more" onClick={() => flip(setMore, r.path)}>
            {more.has(r.path) ? 'Show fewer' : `${plural(lines.length - LINES, 'more line')}`}
          </button>
        )}
      </li>
    );
  };

  /** What is said about a joined note that links here: the lines that do. */
  const linesOf = (r: VaultRecord) => {
    const from = r.line === 0 ? rows.find((x) => x.path === r.path) : undefined;
    const lines = from?.linkedLines.filter((l) => !l.prop).slice(0, 2) ?? [];
    return lines.map((l) => (
      <button key={l.line} type="button" className="foot-snippet" title="Open at this line" onClick={(e) => onOpen(r.path, l.line, beside(e))}>
        <Marked snippet={snippetOf(dayLine(l.context), names)} />
      </button>
    ));
  };

  // A private note keeps to itself: nothing is worked out about it here (src/main/private-notes.ts).
  if (isPrivatePath(path)) return null;
  const joined = connected ?? [];
  // Listed above as its project or one of its people: not again below, unless there a line is still to be linked.
  const above = new Set(joined.flatMap((g) => g.items.flatMap((it) => (it.record.line === 0 ? [it.record.path] : []))));
  const below = rows.filter((r) => !above.has(r.path) || r.mentionLines.length > 0);
  const total = joined.reduce((n, g) => n + g.items.length, 0) + below.length;
  // Nothing joined yet: the page simply ends.
  if (!total && !failed) return null;
  const shownJoined = joined
    .map((g) => ({ ...g, items: g.items.filter((it) => matchesQuery(query, it.record.title, it.whys.join(' '), rows.find((r) => r.path === it.record.path)?.linkedLines.map((l) => l.context).join(' ') ?? '')) }))
    .filter((g) => g.items.length);
  const shownRows = below.filter((r) => matchesQuery(query, r.title, r.folder, ...r.linkedLines.map((l) => l.context), ...r.mentionLines.map((l) => l.context), r.related ? likeWords(r.related) : ''));
  const groups = REASONS.map((reason) => ({ reason, rows: shownRows.filter((r) => mainReason(r) === reason) })).filter((g) => g.rows.length);
  return (
    <section className="n-linked" aria-label="Links and related notes">
      <header className="d-part-top">
        <h2 className="d-sub">Joined to this</h2>
        <span className="d-gap" />
        {total > 12 && <Find value={query} onChange={setQuery} placeholder="Narrow these" />}
      </header>
      {failed && !rows.length ? (
        <p className="foot-empty">
          What’s joined to this note couldn’t be read.{' '}
          <button
            type="button"
            className="d-link"
            onClick={() => {
              retry();
              setPeekTick((n) => n + 1);
            }}
          >
            Try again
          </button>
        </p>
      ) : (
        !shownJoined.length && !groups.length && <p className="foot-empty">Nothing here matches “{query}”.</p>
      )}
      {shownJoined.map((g) => (
        <ConnectedGroupList key={g.key} g={g} onOpen={(r, page) => (page ? openRecordPage(r, 'tab') : openRef({ id: r.id }, { title: r.title, type: r.type }))} below={linesOf} shownAtFirst={FIRST} page={displayName(path)} />
      ))}
      {groups.map((g) => (
        <section key={g.reason} className="foot-group" aria-label={reasonWords(g.reason)}>
          <h3 className="foot-group-head">
            <span>{reasonWords(g.reason)}</span>
            <span>{g.rows.length}</span>
          </h3>
          <ul className="foot-list">{(all.has(g.reason) ? g.rows : g.rows.slice(0, FIRST)).map((r) => linkedItem(r, g.reason))}</ul>
          {g.rows.length > FIRST && (
            <button type="button" className="foot-more" onClick={() => flip(setAll, g.reason)}>
              {all.has(g.reason) ? 'Show fewer' : `Show all ${g.rows.length}`}
            </button>
          )}
        </section>
      ))}
    </section>
  );
}
