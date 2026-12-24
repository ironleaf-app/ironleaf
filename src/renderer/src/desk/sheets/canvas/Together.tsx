// Working on a canvas with other people: comments pinned to the paper, voting with dots, and a timer.

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { nowIso } from '../../../../../shared/hub';
import { plural } from '../../../../../shared/words';
import { Icon } from '../../../components/Icon';
import { openMenu } from '../../../components/Menu';
import { isEnterKey } from '../../../lib/enterKey';
import { getState } from '../../../state/store';
import { boardMeta, votesForNode, votesUsedBy, type BoardComment } from '../../../views/canvas/whiteboard/model';
import { isInk } from '../../../views/canvas/ink';
import { Btn, Pick, Tool } from '../../kit/parts';
import { useCanvas, type Canvas } from './board';
import { newId, type Board } from './look';

const NONE: BoardComment[] = [];
const commentsOf = (b: Board | null) => boardMeta(b).comments ?? NONE;

/** Where comments are pinned, and each card's votes. They keep their size at any zoom. */
export function Pins({ c }: { c: Canvas }) {
  const board = useCanvas(c, (s) => s.board);
  const open = useCanvas(c, (s) => s.thread);
  const settled = useCanvas(c, (s) => s.resolved);
  const quiet = useCanvas(c, (s) => s.presenting !== null);
  const voting = boardMeta(board).voting;
  if (quiet) return null;
  const left = voting ? voting.votesPerPerson - votesUsedBy(voting, c.me) : 0;
  return (
    <>
      {commentsOf(board).filter((x) => settled || !x.resolved || x.id === open).map((x) => {
        const n = c.node(x.nodeId);
        return (
          <button key={x.id} type="button" className="cv-pin" data-settled={x.resolved || undefined} aria-pressed={x.id === open} title={`${x.author}: ${x.text}`} aria-label={`Comment by ${x.author}`} style={{ translate: `${n ? n.x + n.width : x.x}px ${n ? n.y : x.y}px` }} onClick={() => c.set({ thread: x.id === open ? null : x.id })}>
            <Icon name="chat" size={13} />{x.replies?.length ? x.replies.length + 1 : ''}
          </button>
        );
      })}
      {voting && board?.nodes.map((n) => {
        if (n.type === 'group' || isInk(n)) return null;
        const mine = votesForNode(voting, n.id, c.me);
        const shown = voting.hidden ? mine : votesForNode(voting, n.id);
        if (!shown && (!voting.active || !c.canEdit)) return null;
        const vote = (action: 'vote' | 'unvote') => c.change({ type: 'voting', action, nodeId: n.id, voter: c.me });
        return (
          <span key={n.id} className="cv-votes" style={{ translate: `${n.x + n.width}px ${n.y + n.height}px` }}>
            {shown > 0 && <b title={voting.hidden ? 'Your votes: the rest show when they are all in' : plural(shown, 'vote', 'votes')}>{'●'.repeat(Math.min(5, shown))} {shown}</b>}
            {voting.active && c.canEdit && <>{mine > 0 && <button type="button" title="Take a vote back" aria-label="Take a vote back" onClick={() => vote('unvote')}>−</button>}<button type="button" title={left > 0 ? 'Vote for this' : 'You have used your votes'} aria-label="Vote for this" disabled={left <= 0} onClick={() => vote('vote')}>+</button></>}
          </span>
        );
      })}
    </>
  );
}

const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};
const Said = ({ who, at, text }: { who: string; at: string; text: string }) => (
  <li><p className="cv-facts"><b>{who}</b><span>{when(at)}</span></p><p>{text.split(/(@[\p{L}\d][\p{L}\d._-]{0,39})/gu).map((w, i) => <Fragment key={i}>{w.startsWith('@') ? <b>{w}</b> : w}</Fragment>)}</p></li>
);

/** One comment and what was said back, or a new one being written, beside its pin. */
export function Thread({ c }: { c: Canvas }) {
  const thread = useCanvas(c, (s) => s.thread);
  const comments = useCanvas(c, (s) => commentsOf(s.board));
  const [words, setWords] = useState('');
  const slip = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const old = typeof thread === 'string' ? comments.find((x) => x.id === thread) : undefined;
  const spot = old ?? (thread && typeof thread === 'object' ? thread : null);
  useEffect(() => {
    if (!spot) return;
    const place = () => {
      const n = c.node(spot.nodeId);
      const { x, y, k } = c.view.at;
      const { size } = c.view;
      const el = slip.current!;
      const at = { x: (n ? n.x + n.width : spot.x) * k + x + 18, y: (n ? n.y : spot.y) * k + y - 10 };
      el.style.transform = `translate(${Math.max(8, Math.min(size.width - el.offsetWidth - 8, at.x))}px, ${Math.max(8, Math.min(size.height - el.offsetHeight - 76, at.y))}px)`;
    };
    place();
    return c.view.on(place);
  });
  useEffect(() => {
    setWords('');
    box.current?.focus({ preventScroll: true });
  }, [thread]);
  const people = useMemo(() => [...new Set([...comments.flatMap((x) => [x.author, ...(x.replies ?? []).map((r) => r.author)]), ...getState().notes.filter((n) => n.props?.type === 'person').map((n) => n.title)])].filter((p) => p && p !== 'You'), [comments]);
  if (!spot) return null;
  const asking = /(?:^|\s)@([\p{L}\d._-]*)$/u.exec(words)?.[1].toLowerCase();
  const few = asking === undefined ? [] : people.filter((p) => p.toLowerCase().includes(asking)).slice(0, 5);
  const shut = () => {
    c.set({ thread: null });
    c.focus();
  };
  const send = () => {
    const text = words.trim();
    if (!text) return;
    if (old) c.change({ type: 'comment', action: 'reply', id: old.id, reply: { id: newId(), author: c.me, createdAt: nowIso(), text } });
    else {
      const id = newId();
      c.change({ type: 'comment', action: 'add', comment: { id, nodeId: spot.nodeId, x: spot.x, y: spot.y, author: c.me, createdAt: nowIso(), text, replies: [] } });
      c.set({ thread: id });
    }
    setWords('');
  };
  return (
    <div ref={slip} className="cv-slip cv-thread" role="dialog" aria-label={old ? `Comment by ${old.author}` : 'A new comment'} onKeyDown={(e) => {
      e.stopPropagation();
      if (e.key === 'Escape') shut();
    }}>
      {old && <ul><Said who={old.author} at={old.createdAt} text={old.text} />{(old.replies ?? []).map((r) => <Said key={r.id} who={r.author} at={r.createdAt} text={r.text} />)}</ul>}
      {c.canEdit && <textarea ref={box} className="d-box" rows={2} value={words} placeholder={old ? 'Write back' : 'What about it? Name someone with @'} aria-label={old ? 'Write back' : 'Your comment'} onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => isEnterKey(e) && !e.shiftKey && (e.preventDefault(), send())} />}
      {few.length > 0 && <p className="cv-names">{few.map((p) => <button key={p} type="button" className="d-link" onClick={() => { setWords(words.replace(/@[\p{L}\d._-]*$/u, `@${p.replace(/\s+/g, '')} `)); box.current?.focus(); }}>{p}</button>)}</p>}
      <div>
        {old && c.canEdit && <><Btn kind="quiet" onClick={() => c.change({ type: 'comment', action: old.resolved ? 'reopen' : 'resolve', id: old.id })}>{old.resolved ? 'Open it again' : 'Settled'}</Btn><Tool icon="trash" name="Delete the comment" onClick={() => { c.change({ type: 'comment', action: 'delete', id: old.id }); shut(); }} /></>}
        <span className="d-gap" />
        <Btn kind="quiet" onClick={shut}>Close</Btn>
        {c.canEdit && <Btn kind="main" disabled={!words.trim()} onClick={send}>{old ? 'Reply' : 'Comment'}</Btn>}
      </div>
    </div>
  );
}

export function Voting({ c }: { c: Canvas }) {
  const voting = useCanvas(c, (s) => boardMeta(s.board).voting);
  if (!voting?.active) return null;
  const left = Math.max(0, voting.votesPerPerson - votesUsedBy(voting, c.me));
  const go = (action: 'reveal' | 'hide' | 'reset' | 'end') => c.change({ type: 'voting', action });
  return (
    <div className="cv-slip cv-together" role="region" aria-label="Voting">
      <b>{left ? `${plural(left, 'vote', 'votes')} left` : 'All your votes are in'}</b>
      <Pick name="How many each" menu={() => [1, 2, 3, 5, 8, 10].map((n) => ({ label: `${n} each`, checked: voting.votesPerPerson === n, run: () => c.change({ type: 'voting', action: 'set-limit', limit: n }) }))}>{voting.votesPerPerson} each</Pick>
      <Btn kind="quiet" disabled={!c.canEdit} onClick={() => go(voting.hidden ? 'reveal' : 'hide')}>{voting.hidden ? 'Show them all' : 'Hide them'}</Btn>
      <Btn kind="quiet" disabled={!c.canEdit} onClick={() => go('reset')}>Clear</Btn>
      <Btn disabled={!c.canEdit} onClick={() => go('end')}>Finish</Btn>
    </div>
  );
}

/** Three soft notes, up. */
function chime() {
  try {
    const ctx = new AudioContext();
    [523.25, 659.25, 783.99].forEach((hz, i) => {
      const [osc, gain] = [ctx.createOscillator(), ctx.createGain()];
      const at = ctx.currentTime + i * 0.16;
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.08, at + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.45);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.48);
    });
  } catch {
    // No sound here.
  }
}
export function Timer({ c }: { c: Canvas }) {
  const [of, setOf] = useState(300);
  const [left, setLeft] = useState(300);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return;
    const ends = Date.now() + left * 1000;
    const id = setInterval(() => {
      const now = Math.max(0, Math.round((ends - Date.now()) / 1000));
      setLeft(now);
      if (now) return;
      setOn(false);
      chime();
    }, 250);
    return () => clearInterval(id);
    // `left` is read when it starts; the clock keeps the rest.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
  const start = (secs: number) => {
    setOn(false);
    setOf(secs);
    setLeft(secs);
  };
  return (
    <div className="cv-slip cv-together" role="region" aria-label="Timer">
      <b className="cv-clock" data-up={!left || undefined}>{left ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'Time’s up'}</b>
      <Btn onClick={() => (left || setLeft(of), setOn(!on))}>{on ? 'Pause' : 'Start'}</Btn>
      <Btn kind="quiet" onClick={(e) => openMenu(e.currentTarget, [...[1, 3, 5, 10, 15].map((m) => ({ label: plural(m, 'minute', 'minutes'), checked: of === m * 60, run: () => start(m * 60) })), { separator: true }, { label: 'A minute more', run: () => { setOn(false); setLeft(left + 60); setTimeout(() => setOn(on)); } }, { label: 'Start again', run: () => start(of) }])}>How long</Btn>
      <Tool icon="close" name="Put the timer away" onClick={() => c.set({ timer: false })} />
    </div>
  );
}
