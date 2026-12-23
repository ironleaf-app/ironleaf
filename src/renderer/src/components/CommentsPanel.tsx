// The Comments panel (3.1 wave A, #3): a note's threads beside it, in the order their words come in the note. Each
// shows the words it is about, its messages, a reply box, and Resolve; a new comment is written at the top. "@" in a
// comment suggests people, and a named person is a chip that opens their page (which lists the comment too).

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { mentionsIn, panelThreads, type CommentThread } from '../../../shared/comments';
import { memberTone, personInitials } from '../../../shared/biz-team-helpers';
import { isPersonNote } from '../../../shared/tasks';
import { personLabel } from '../../../shared/team-people';
import { addThread, cancelDraft, closeCommentsPanel, deleteThread, reply, setResolved, setShowResolved, showThreadInNote, threadsOf, usePanel } from '../state/comments';
import { docs } from '../state/docs';
import { editorsOf, useEditorsVersion } from '../state/layout';
import { getState } from '../state/store';
import { Icon } from './Icon';
import { peopleInSpace } from './teams/TeamEntry';

const when = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const same = d.toDateString() === today.toDateString();
  return same ? d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
};

/** What a screen reader hears for a thread (final2, 10 Dec 2026): the quote's first sentence, whole, not cut at 40
 *  characters mid-word; only a sentence that runs past 200 characters ends at a word, said as continuing (3.1.1: no dots,
 *  t207). */
function quoteLabel(quote: string): string {
  const flat = quote.replace(/\s+/g, ' ').trim();
  const end = flat.search(/[.!?](\s|$)/);
  const one = end >= 0 ? flat.slice(0, end + 1) : flat;
  if (one.length <= 200) return one;
  const cut = one.slice(0, 200);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 120)).trimEnd()} (continues)`;
}

/** A comment's words with its @mentions drawn as chips that open the person. */
function Words({ text, path }: { text: string; path: string }) {
  const parts: ReactNode[] = [];
  const names = mentionsIn(text);
  const spacePeople = peopleInSpace(path);
  const re = /@\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]|@([\p{Lu}][\p{L}'’-]*(?:\s[\p{Lu}][\p{L}'’-]*){0,2})/gu;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const name = (m[1] ?? m[2] ?? '').trim();
    if (!names.includes(name)) continue;
    parts.push(text.slice(last, m.index));
    parts.push(
      <button
        key={`${m.index}`}
        type="button"
        className="cmt-mention"
        data-tone={memberTone(name, spacePeople)}
        onClick={() => void import('../state/peek').then((p) => p.openPersonByName(name))}
      >
        @{name}
      </button>,
    );
    last = m.index! + m[0].length;
  }
  parts.push(text.slice(last));
  return <p className="cmt-words">{parts}</p>;
}

/** A writing box that suggests people after "@". */
function Composer({ path, placeholder, submit, onCancel, autoFocus, label }: { path: string; placeholder: string; submit: (text: string) => void; onCancel?: () => void; autoFocus?: boolean; label: string }) {
  const [text, setText] = useState('');
  const [pick, setPick] = useState(0);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (autoFocus) box.current?.focus();
  }, [autoFocus]);
  const caret = box.current?.selectionStart ?? text.length;
  const typed = /(?:^|\s)@([^\s@[\]]{0,30})$/.exec(text.slice(0, caret));
  const spacePeople = useMemo(() => peopleInSpace(path), [path]);
  const people = useMemo(() => {
    if (!typed) return [];
    const q = typed[1].toLowerCase();
    const seen = new Set<string>();
    const out: { key: string; title: string; tone: number }[] = [];
    for (const member of spacePeople) {
      const title = personLabel(member);
      if (!title || !title.toLowerCase().includes(q) || seen.has(title.toLowerCase())) continue;
      seen.add(title.toLowerCase());
      out.push({ key: `team:${member.accountId}`, title, tone: memberTone(member, spacePeople) });
    }
    for (const n of getState().notes) {
      if (!isPersonNote(n.path, n.props as Record<string, unknown>)) continue;
      if (!n.title.toLowerCase().includes(q) || seen.has(n.title.toLowerCase())) continue;
      seen.add(n.title.toLowerCase());
      out.push({ key: n.path, title: n.title, tone: memberTone(n.title, spacePeople) });
    }
    return out
      .sort((a, b) => Number(!a.title.toLowerCase().startsWith(q)) - Number(!b.title.toLowerCase().startsWith(q)) || a.title.localeCompare(b.title))
      .slice(0, 6);
  }, [typed?.[1], spacePeople]);
  const choose = (name: string) => {
    const before = text.slice(0, caret).replace(/@([^\s@[\]]{0,30})$/, `@[[${name}]] `);
    const next = before + text.slice(caret);
    setText(next);
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(before.length, before.length);
    });
  };
  const send = () => {
    if (!text.trim()) return;
    submit(text);
    setText('');
  };
  const keys = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (people.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setPick((p) => (p + (e.key === 'ArrowDown' ? 1 : people.length - 1)) % people.length);
    } else if (people.length && (e.key === 'Enter' || e.key === 'Tab')) {
      e.preventDefault();
      choose(people[Math.min(pick, people.length - 1)].title);
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      send();
    } else if (e.key === 'Escape' && onCancel) {
      e.preventDefault();
      onCancel();
    }
  };
  return (
    <div className="cmt-compose">
      <textarea ref={box} rows={2} value={text} aria-label={label} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onKeyDown={keys} />
      {people.length > 0 && (
        <div className="cmt-people" role="group" aria-label="People to mention">
          {people.map((p, i) => (
            <button key={p.key} type="button" aria-current={i === pick ? 'true' : undefined} className={`cmt-person${i === pick ? ' is-picked' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(p.title)}>
              <span className="cmt-avatar" data-tone={p.tone}>{personInitials(p.title)}</span>
              {p.title}
            </button>
          ))}
        </div>
      )}
      <div className="cmt-compose-row">
        <span className="cmt-hint">@ names a person · Ctrl+Enter sends</span>
        {onCancel && (
          <button type="button" className="text-button" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="button" className="button primary small cmt-send" disabled={!text.trim()} onClick={send}>
          {label}
        </button>
      </div>
    </div>
  );
}

function Thread({ path, thread, gone, focused, focusTick }: { path: string; thread: CommentThread; gone: boolean; focused: boolean; focusTick: number }) {
  const ref = useRef<HTMLElement>(null);
  const [replying, setReplying] = useState(false);
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [focused, focusTick]);
  return (
    <article ref={ref} className={`cmt-thread${thread.resolved ? ' is-resolved' : ''}${focused ? ' is-focused' : ''}`} aria-label={`Comment on “${quoteLabel(thread.anchor.quote)}”`}>
      <button type="button" className="cmt-quote" title={gone ? 'These words are no longer in the note' : 'Show in the note'} onClick={() => showThreadInNote(path, thread.id)} disabled={gone}>
        <span>{thread.anchor.quote}</span>
        {gone && <em className="cmt-gone">Words removed</em>}
      </button>
      {thread.messages.map((m) => (
        <div key={m.id} className="cmt-msg">
          <div className="cmt-msg-head">
            <span className="cmt-avatar" data-tone={memberTone(m.author, peopleInSpace(path))}>{personInitials(m.author)}</span>
            <span className="cmt-author">{m.author}</span>
            <span className="cmt-when">{when(m.at)}</span>
          </div>
          <Words text={m.text} path={path} />
        </div>
      ))}
      <div className="cmt-actions">
        {!thread.resolved && !replying && (
          <button type="button" className="text-button" onClick={() => setReplying(true)}>
            <Icon name="chat" size={13} /> Reply
          </button>
        )}
        <button type="button" className="text-button" onClick={() => setResolved(path, thread.id, !thread.resolved)}>
          <Icon name={thread.resolved ? 'undo' : 'check'} size={13} /> {thread.resolved ? 'Reopen' : 'Resolve'}
        </button>
        <button type="button" className="text-button cmt-delete" aria-label="Delete this comment" title="Delete this comment" onClick={() => deleteThread(path, thread.id)}>
          <Icon name="trash" size={13} />
        </button>
      </div>
      {replying && (
        <Composer
          path={path}
          label="Reply"
          placeholder="Reply…"
          autoFocus
          onCancel={() => setReplying(false)}
          submit={(t) => {
            reply(path, thread.id, t);
            setReplying(false);
          }}
        />
      )}
    </article>
  );
}

/** The panel for the note in this tab, when it is open on it. */
export function CommentsPanel({ path }: { path: string }) {
  const state = usePanel();
  // Drawn again as the note's words change, so each thread's place (and whether its words remain) stays true.
  const [, bump] = useState(0);
  useEffect(() => {
    const off = docs.onText((p) => p === path && bump((n) => n + 1));
    return () => void off();
  }, [path]);
  // And again when the note's editor appears (polish 2): the panel can be drawn before the editor has opened.
  useEditorsVersion();
  // 3.1 polish 3 (10 Dec 2026): opened from the palette or a menu, the panel takes the keyboard on its heading (it
  // left focus nowhere); Escape in it puts it away and gives the keyboard back to the note's words.
  const head = useRef<HTMLHeadingElement>(null);
  const shownHere = state.path === path;
  useEffect(() => {
    if (!shownHere || state.draft) return;
    const a = document.activeElement;
    if (!a || a === document.body || a.closest('.picker-overlay, .menu')) requestAnimationFrame(() => head.current?.focus({ preventScroll: true }));
  }, [shownHere]); // eslint-disable-line react-hooks/exhaustive-deps
  const onPanelKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Escape' || e.defaultPrevented || (e.target as HTMLElement).closest('textarea, input')) return;
    e.preventDefault();
    closeCommentsPanel();
    editorsOf(path)[0]?.view()?.focus();
  };
  if (!shownHere) return null;
  const text = editorsOf(path)[0]?.view()?.state.doc.toString() ?? docs.text(path);
  const all = panelThreads(text, threadsOf(path));
  const open = all.filter((p) => !p.thread.resolved);
  const shown = state.showResolved ? all : open;
  const resolvedCount = all.length - open.length;
  return (
    <aside className="cmt-panel" aria-label="Comments" onKeyDown={onPanelKey}>
      <header className="cmt-head">
        <span className="cmt-dot" aria-hidden="true" />
        <h2 ref={head} tabIndex={-1}>Comments</h2>
        <span className="cmt-count">{open.length}</span>
        <span className="cmt-spacer" />
        {resolvedCount > 0 && (
          <button type="button" className="text-button" aria-pressed={state.showResolved} onClick={() => setShowResolved(!state.showResolved)}>
            {state.showResolved ? 'Hide resolved' : `Resolved (${resolvedCount})`}
          </button>
        )}
        <button type="button" className="icon-button" aria-label="Close comments" title="Close" onClick={closeCommentsPanel}>
          <Icon name="close" size={14} />
        </button>
      </header>
      {state.draft?.path === path && (
        <article className="cmt-thread is-draft">
          <div className="cmt-quote is-static">
            <span>{state.draft.quote}</span>
          </div>
          <Composer path={path} label="Comment" placeholder="Add a comment…" autoFocus onCancel={cancelDraft} submit={(t) => addThread(state.draft!, t, text)} />
        </article>
      )}
      <div className="cmt-list">
        {shown.map(({ thread, gone }) => (
          <Thread key={thread.id} path={path} thread={thread} gone={gone} focused={state.focus === thread.id} focusTick={state.focus === thread.id ? state.version : 0} />
        ))}
        {!shown.length && !state.draft && (
          <div className="cmt-empty">
            <Icon name="chat" size={20} />
            <p>No comments yet.</p>
            <p className="cmt-hint">Select words in the note and choose Comment (Ctrl+Alt+M).</p>
          </div>
        )}
      </div>
    </aside>
  );
}
