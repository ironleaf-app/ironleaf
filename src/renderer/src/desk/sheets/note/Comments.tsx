// What is said about a note, beside it: each thread by the words it is about, in the order they come, with a place to
// answer; a new one is written at the top. "@" offers people, and a person named opens their page.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { memberTone } from '../../../../../shared/biz-team-helpers';
import { mentionsIn, panelThreads, type CommentThread } from '../../../../../shared/comments';
import { isMargin } from '../../../../../shared/margins';
import { isPersonNote } from '../../../../../shared/tasks';
import { personLabel } from '../../../../../shared/team-people';
import { openMenu } from '../../../components/Menu';
import { peopleInSpace } from '../../../components/teams/TeamEntry';
import { addThread, cancelDraft, closeCommentsPanel, deleteThread, reply, setResolved, setShowResolved, showThreadInNote, threadsOf, usePanel } from '../../../state/comments';
import { docs } from '../../../state/docs';
import { editorsOf, useEditorsVersion } from '../../../state/layout';
import { openPersonByName } from '../../../state/openRef';
import { getState } from '../../../state/store';
import { Btn, Tool, Word } from '../../kit/parts';
import { plainLine } from '../../words';
import { Face } from '../team/Face';

const when = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
};

/** What a screen reader hears for a thread: the first sentence of the words it is about, or its first 200 letters. */
function heard(quote: string): string {
  const flat = quote.replace(/\s+/g, ' ').trim();
  const end = flat.search(/[.!?](\s|$)/);
  const one = end >= 0 ? flat.slice(0, end + 1) : flat;
  return one.length <= 200 ? one : `${one.slice(0, Math.max(one.lastIndexOf(' ', 200), 120)).trimEnd()} (continues)`;
}

/** A comment's words, each person named in them a way to their page. */
function Words({ text }: { text: string }) {
  const names = mentionsIn(text);
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(/@\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]|@([\p{Lu}][\p{L}'’-]*(?:\s[\p{Lu}][\p{L}'’-]*){0,2})/gu)) {
    const name = (m[1] ?? m[2] ?? '').trim();
    if (!names.includes(name)) continue;
    out.push(text.slice(last, m.index), <Word key={m.index} onClick={() => void openPersonByName(name)}>{name}</Word>);
    last = m.index + m[0].length;
  }
  return <p>{out}{text.slice(last)}</p>;
}

function Box({ path, hint, label, submit, onCancel }: { path: string; hint: string; label: string; submit(text: string): void; onCancel(): void }) {
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => box.current?.focus(), []);
  const caret = box.current?.selectionStart ?? text.length;
  const typed = /(?:^|\s)@([^\s@[\]]{0,30})$/.exec(text.slice(0, caret))?.[1];
  const people = useMemo(() => {
    if (typed === undefined) return [];
    const q = typed.toLocaleLowerCase('en-AU');
    const among = peopleInSpace(path);
    const all = new Map<string, { name: string; tone: number }>();
    for (const m of among) all.set(personLabel(m).toLocaleLowerCase('en-AU'), { name: personLabel(m), tone: memberTone(m, among) });
    for (const n of getState().notes) if (isPersonNote(n.path, n.props as Record<string, unknown>) && !all.has(n.title.toLocaleLowerCase('en-AU'))) all.set(n.title.toLocaleLowerCase('en-AU'), { name: n.title, tone: 0 });
    const starts = (name: string) => Number(!name.toLocaleLowerCase('en-AU').startsWith(q));
    return [...all].filter(([low]) => low && low.includes(q)).map(([, p]) => p).sort((a, b) => starts(a.name) - starts(b.name) || a.name.localeCompare(b.name)).slice(0, 6);
  }, [typed, path]);
  const choose = (name: string) => {
    const before = text.slice(0, caret).replace(/@([^\s@[\]]{0,30})$/, `@[[${name}]] `);
    setText(before + text.slice(caret));
    setAt(0);
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(before.length, before.length);
    });
  };
  const send = () => text.trim() && (submit(text), setText(''));
  const keys = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? people.length - 1 : 0;
    const does = people.length && step ? () => setAt((n) => (n + step) % people.length) : people.length && (e.key === 'Enter' || e.key === 'Tab') ? () => choose(people[Math.min(at, people.length - 1)].name) : e.key === 'Enter' && (e.ctrlKey || e.metaKey) ? send : e.key === 'Escape' ? onCancel : null;
    if (!does) return;
    e.preventDefault();
    does();
  };
  return (
    <div className="n-reply">
      <textarea ref={box} className="d-box" rows={2} value={text} aria-label={label} placeholder={hint} onChange={(e) => setText(e.target.value)} onKeyDown={keys} />
      {people.length > 0 && <div className="n-reply-who" role="group" aria-label="People to name">{people.map((p, i) => <button key={p.name} type="button" aria-current={i === at || undefined} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(p.name)}><Face who={{ name: p.name }} /> {p.name}</button>)}</div>}
      <div className="d-slip-acts">
        <Btn kind="quiet" onClick={onCancel}>Leave it</Btn>
        <Btn kind="main" disabled={!text.trim()} title="Ctrl+Enter" onClick={send}>{label}</Btn>
      </div>
    </div>
  );
}

function Thread({ path, thread, gone, on, tick }: { path: string; thread: CommentThread; gone: boolean; on: boolean; tick: number }) {
  const ref = useRef<HTMLElement>(null);
  const [replying, setReplying] = useState(false);
  const { id, resolved, anchor, messages } = thread;
  useEffect(() => {
    if (on) ref.current?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [on, tick]);
  return (
    <article ref={ref} className="n-thread" data-on={on || undefined} data-done={resolved || undefined} aria-label={`Comment on “${heard(plainLine(anchor.quote))}”`}>
      <button type="button" className="n-about" title={gone ? 'These words are no longer in the note' : 'Go to these words'} disabled={gone} onClick={() => showThreadInNote(path, id)}><mark>{plainLine(anchor.quote)}</mark>{gone && <small>No longer in the note</small>}</button>
      {messages.map((m) => <div key={m.id} className="n-said"><Face who={{ name: m.author }} among={peopleInSpace(path)} /><b>{m.author}</b><small>{when(m.at)}</small><Words text={m.text} /></div>)}
      {replying ? (
        <Box path={path} label="Reply" hint="Your answer" onCancel={() => setReplying(false)} submit={(t) => (reply(path, id, t), setReplying(false))} />
      ) : (
        <div className="n-thread-acts">
          {!resolved && <Btn kind="quiet" onClick={() => setReplying(true)}>Reply</Btn>}
          <Btn kind="quiet" onClick={() => setResolved(path, id, !resolved)}>{resolved ? 'Open it again' : 'Resolve'}</Btn>
          <Tool icon="more" name="More" onClick={(e) => openMenu(e.currentTarget, [{ label: 'Delete this comment', icon: 'trash', danger: true, run: () => deleteThread(path, id) }])} />
        </div>
      )}
    </article>
  );
}

/** Beside the note in this sheet, while its comments are open. */
export function Comments({ path }: { path: string }) {
  const state = usePanel();
  // Drawn again as the words change, so each thread stays by its own, and when the note's editor appears.
  const [, bump] = useState(0);
  useEffect(() => {
    const off = docs.onText((p) => p === path && bump((n) => n + 1));
    return () => void off();
  }, [path]);
  useEditorsVersion();
  // Opened from the line or a menu, it takes the keyboard on its heading; Escape gives it back to the note.
  const head = useRef<HTMLHeadingElement>(null);
  const here = state.path === path;
  useEffect(() => {
    if (!here || state.draft) return;
    const a = document.activeElement;
    if (!a || a === document.body || a.closest('.menu, [role=dialog], .d-line')) requestAnimationFrame(() => head.current?.focus({ preventScroll: true }));
  }, [here]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!here) return null;
  const leave = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Escape' || e.defaultPrevented || (e.target as HTMLElement).closest('textarea, input')) return;
    e.preventDefault();
    closeCommentsPanel();
    editorsOf(path)[0]?.view()?.focus();
  };
  const text = editorsOf(path)[0]?.view()?.state.doc.toString() ?? docs.text(path);
  const all = panelThreads(text, threadsOf(path).filter((t) => !isMargin(t)));
  const open = all.filter((p) => !p.thread.resolved);
  const settled = all.length - open.length;
  const shown = state.showResolved ? all : open;
  const draft = state.draft?.path === path ? state.draft : null;
  return (
    <aside className="n-comments" aria-label="Comments" onKeyDown={leave}>
      <header>
        <h2 ref={head} className="d-sub" tabIndex={-1}>Comments</h2>
        {open.length > 0 && <span className="d-count">{open.length}</span>}
        <span className="d-gap" />
        {settled > 0 && <Btn kind="quiet" aria-pressed={state.showResolved} onClick={() => setShowResolved(!state.showResolved)}>{state.showResolved ? 'Only the open ones' : `${settled} resolved`}</Btn>}
        <Tool icon="close" name="Put the comments away" onClick={closeCommentsPanel} />
      </header>
      {draft && (
        <article className="n-thread" data-on>
          <p className="n-about"><mark>{plainLine(draft.quote)}</mark></p>
          <Box path={path} label="Comment" hint="Say what you think. @ names a person" onCancel={cancelDraft} submit={(t) => addThread(draft, t, text)} />
        </article>
      )}
      {shown.map(({ thread, gone }) => <Thread key={thread.id} path={path} thread={thread} gone={gone} on={state.focus === thread.id} tick={state.focus === thread.id ? state.version : 0} />)}
      {!shown.length && !draft && <p className="d-said">{settled ? 'Every comment is resolved.' : 'Choose some words in the note, then Comment (Ctrl+Alt+M), to say something about them.'}</p>}
    </aside>
  );
}
