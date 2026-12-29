// One thing waiting: a small picture or the drawing of its kind, its words, whom it came from and when, and where it
// would go as one button. The one in hand is open, with all of it to see and everything that can be done with it.

import type { InboxItem, InboxSuggestion } from '../../../../../shared/inbox';
import { saysOf, wordsOfLine, type Caught, type CaughtKind } from '../../../../../shared/inbox-kinds';
import { Icon, type IconName } from '../../../components/Icon';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { fileUrl, resolveAny } from '../../../lib/resolve';
import { openPicture } from '../../../parts/photo/open';
import * as A from '../../../state/actions';
import type { Where } from '../../../state/workspace';
import { Btn, Cell, Key, Tool, type Col } from '../../kit/parts';
import { clock } from '../../work/jobs';
import { Hear } from '../meeting/Player';
import { dayWords, shortDay } from '../meeting/say';
import { Write } from '../projects/edit';
import { placeOnButton, placeWords } from './where';
import { passage } from '../../../../../shared/words';

export const CAUGHT_COLS: readonly Col[] = [
  { id: 'kind', w: '44px' },
  { id: 'what', w: 'minmax(0, 1fr)', label: 'Waiting' },
  { id: 'when', w: '92px', from: 'l', label: 'Caught', sort: true, end: true },
  { id: 'to', w: 'minmax(180px, .5fr)', from: 'm', label: 'Where it would go', sort: true },
];

const KIND: Record<CaughtKind, { icon: IconName; say: string }> = {
  task: { icon: 'task', say: 'A task' },
  words: { icon: 'pencil', say: '' },
  note: { icon: 'file', say: 'A note' },
  picture: { icon: 'image', say: '' },
  voice: { icon: 'mic', say: 'A recording' },
  email: { icon: 'mail', say: 'An email' },
  page: { icon: 'globe', say: 'A web page' },
  pdf: { icon: 'pdf', say: 'A PDF' },
  file: { icon: 'paperclip', say: 'A file' },
};

/** What the page does with a thing, for its row, its keys and its menu alike. */
export interface Hands {
  canEdit: boolean;
  take(i: InboxItem): void;
  /** Chosen, or not any more; `along` with everything between it and the one in hand. */
  pick(i: InboxItem, along?: boolean): void;
  /** To the first place suggested, or this one. */
  put(i: InboxItem, s?: InboxSuggestion): void;
  elsewhere(i: InboxItem): void;
  task(i: InboxItem): void;
  open(i: InboxItem, where?: Where): void;
  done(i: InboxItem): void;
  bin(i: InboxItem): void;
  write(i: InboxItem): void;
  reword(i: InboxItem, words: string | null): void;
  later(i: InboxItem): MenuItem[];
  menu(i: InboxItem): MenuItem[];
}

/** Everything about the one in hand, under its words. */
function Whole({ item: i, as: c, homes, hands: h }: { item: InboxItem; as: Caught; homes: readonly InboxSuggestion[]; hands: Hands }) {
  const at = (names: readonly string[]) => names.map((e) => resolveAny(e, i.path) ?? e);
  const [first, ...others] = homes;
  const files = at(c.files);
  const says = i.kind === 'note' ? saysOf(i, c) : c.more;
  return (
    <div className="pp-whole">
      {c.pictures.length > 0 && <div className="pp-pictures">{at(c.pictures).slice(0, 4).map((p) => <button key={p} type="button" title="Open the picture" onClick={(e) => A.openPath(p, { where: A.whereOf(e) })}><img src={fileUrl(p)} alt={p.split('/').pop()} draggable={false} /></button>)}</div>}
      {at(c.sounds).map((s) => <Hear key={s} rel={s} />)}
      {says && <p className="pp-first">{passage(says, 420)}</p>}
      {files.length > 0 && <p className="d-facts">{files.map((f) => <button key={f} type="button" className="d-link" onClick={(e) => A.openPath(f, { where: A.whereOf(e) })}>{f.split('/').pop()}</button>)}</p>}
      {first && <p className="d-pencil pp-guess"><b>{placeWords(first).place}.</b> {placeWords(first).why}</p>}
      {others.length > 0 && <p className="pp-or">Or: {others.slice(0, 3).map((s, n) => <button key={n} type="button" className="d-link" title={s.why} disabled={!h.canEdit} onClick={() => h.put(i, s)}>{s.target.kind === 'reminder' ? 'remind me' : s.target.label ?? placeOnButton(s).name}</button>)}</p>}
      <div className="pp-acts">
        {h.canEdit && first && <Btn kind="quiet" onClick={() => h.elsewhere(i)}>Elsewhere <Key keys="E" /></Btn>}
        {h.canEdit && i.kind === 'line' && <Btn kind="quiet" onClick={() => h.task(i)}>{i.task ? 'To a project' : 'Make it a task'} <Key keys="T" /></Btn>}
        {c.pictures.length > 0 && <Btn kind="quiet" title="A receipt, a label or a list, read and put where it goes" onClick={() => openPicture(at(c.pictures)[0])}>What it says</Btn>}
        {i.kind !== 'line' && <Btn kind="quiet" onClick={(e) => h.open(i, A.whereOf(e))}>Open <Key keys="Enter" /></Btn>}
        {h.canEdit && (
          <>
            <Btn kind="quiet" data-later aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, h.later(i))}>Later <Key keys="L" /></Btn>
            {i.kind !== 'file' && <Btn kind="quiet" onClick={() => h.done(i)}>Done <Key keys="D" /></Btn>}
            <Btn kind="quiet" onClick={() => h.bin(i)}>Delete <Key keys="Del" /></Btn>
            {i.kind === 'line' && <Btn kind="quiet" onClick={() => h.write(i)}>Change the words <Key keys="F2" /></Btn>}
          </>
        )}
      </div>
    </div>
  );
}

export function CaughtRow({ item: i, as: c, homes, today, open, on, writing, hands: h }: { item: InboxItem; as: Caught; homes: readonly InboxSuggestion[]; today: string; open: boolean; on: boolean; writing: boolean; hands: Hands }) {
  const place = homes[0] && placeOnButton(homes[0]);
  const picture = c.pictures[0];
  const short = !c.day ? '' : c.day === today && c.time ? clock(c.time) : shortDay(c.day, today);
  const when = !c.day ? (c.time ? clock(c.time) : '') : `${dayWords(c.day, today)}${c.time ? ` at ${clock(c.time)}` : ''}`;
  // Only the one in hand has its buttons in the way of the Tab key.
  const skip = open ? undefined : -1;
  return (
    <li>
      <div className="d-row pp-caught" data-id={i.id} data-open={open || undefined} data-on={on || undefined} onContextMenu={(e) => { e.preventDefault(); openMenu(e, h.menu(i)); }}>
        <span className="pp-kind">
          {picture ? <img src={fileUrl(resolveAny(picture, i.path) ?? picture)} alt="" loading="lazy" draggable={false} /> : <Icon name={KIND[c.kind].icon} size={20} />}
          <button type="button" role="checkbox" className="d-tick" tabIndex={-1} aria-checked={on} aria-label={`Choose ${c.name}`} title="Choose it (Space)" onClick={(e) => h.pick(i, e.shiftKey)} />
        </span>
        {writing ? (
          <div className="d-row-main"><b><Write value={wordsOfLine(i)} name="What it says" onDone={(next) => h.reword(i, next)} /></b></div>
        ) : (
          // Opening it moves the rows under the pointer, so a press counts as it goes down.
          <button type="button" className="d-row-main" aria-expanded={open} data-page-landing={open ? '' : undefined} aria-pressed={on || undefined} onFocus={() => h.take(i)} onMouseDown={(e) => { if (e.button || !(e.ctrlKey || e.metaKey || e.shiftKey)) return; e.preventDefault(); h.pick(i, e.shiftKey); }} onClick={(e) => { if (!(e.ctrlKey || e.metaKey || e.shiftKey)) h.take(i); }} onDoubleClick={() => h.open(i)}>
            <b>{c.name}</b>
            {!open && c.more && <span className="d-say">{c.more}</span>}
            <span className="d-facts">
              {(c.from || KIND[c.kind].say) && <span>{c.from || KIND[c.kind].say}</span>}
              {c.due && <span data-tone={c.due < today ? 'late' : undefined}>By {shortDay(c.due, today)}</span>}
              {open ? when && <span>{when}</span> : short && <span data-below="l">{short}</span>}
            </span>
          </button>
        )}
        <Cell from="l" end>{!open && short}</Cell>
        <span className="pp-to">
          {h.canEdit && (place
            ? <Btn kind={open ? 'main' : undefined} className="pp-place" tabIndex={skip} onClick={() => h.put(i)}><span>{place.lead && <small>{place.lead} </small>}{place.name}</span>{open && <Key keys="F" />}</Btn>
            : <Btn kind={open ? 'main' : 'quiet'} className="pp-place" tabIndex={skip} onClick={() => h.elsewhere(i)}><span>Find it a place</span>{open && <Key keys="F" />}</Btn>)}
        </span>
        <span className="d-row-acts"><Tool icon="more" name="More" tabIndex={skip} onClick={(e) => openMenu(e.currentTarget, h.menu(i))} /></span>
        {open && !writing && <Whole item={i} as={c} homes={homes} hands={h} />}
      </div>
    </li>
  );
}
