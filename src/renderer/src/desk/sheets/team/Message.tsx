// One message: who, when, the words with their links live, its files, and what can be done with it.

import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { TeamsMemberView } from '../../../../../main/teams/view';
import { shortClock } from '../../../../../shared/biz-team-helpers';
import { parseChannelTokens, type ChannelMessage, type ChannelMessageToken } from '../../../../../shared/team-channels';
import { formatFileSize, getMessageAttachments, type ChannelAttachmentMeta } from '../../../../../shared/team-huddles';
import { plural } from '../../../../../shared/words';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { isEnterKey } from '../../../lib/enterKey';
import * as A from '../../../state/actions';
import { openEntity } from '../../../state/entityNav';
import { showError, toast } from '../../../state/store';
import { Btn, Slip, Tool } from '../../kit/parts';
import { Face } from './Face';
import { copy } from './room';
import { CHANNEL_QUICK_REACTIONS } from './talk';

const tokenWords = (t: ChannelMessageToken) => (t.kind === 'text' ? t.text : t.kind === 'note' ? t.label : t.kind === 'tag' ? `#${t.tag}` : `@${t.name}`);
/** A message in one line, without its marks. */
export const inShort = (m: ChannelMessage) => parseChannelTokens(m.body.trim().split(/\r?\n/)[0]!).map(tokenWords).join('') || 'A file';

function Words({ body }: { body: string }) {
  return body.split(/\r?\n/).map((line, i) => (
    <p key={i}>
      {parseChannelTokens(line).map((t, n): ReactNode =>
        t.kind === 'text' ? t.text : <button key={n} type="button" className="d-link" onClick={(event) => openEntity(t.ref, { event })}>{tokenWords(t)}</button>)}
    </p>
  ));
}

export interface Place {
  teamId: string;
  channelId: string;
  /** Pictures already unlocked, by their id. */
  pictures: Map<string, string>;
}

function File({ of: a, place }: { of: ChannelAttachmentMeta; place: Place }) {
  const { teamId, channelId, pictures } = place;
  const [src, setSrc] = useState(() => pictures.get(a.id));
  const [big, setBig] = useState(false);
  const ask = { teamId, channelId, attachmentId: a.id, name: a.name, mime: a.mime, keyEpoch: a.keyEpoch };
  useEffect(() => {
    if (!a.isImage || src) return;
    let live = true;
    void window.nv.teams.downloadAttachment(ask).then((r) => {
      if (!r?.dataUrl) return;
      pictures.set(a.id, r.dataUrl);
      if (live) setSrc(r.dataUrl);
    }, () => undefined);
    return () => void (live = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.id]);
  const save = (openAfterSave: boolean) => void window.nv.teams.saveAttachment({ ...ask, openAfterSave }).then((r) => {
    if (r.savedPath && !r.opened) toast(`Saved to ${r.relativePath || r.savedPath}.`);
  }, showError);
  return (
    <li className="tm-file">
      {src && <button type="button" aria-label={`Look at ${a.name}`} onClick={() => setBig(true)}><img src={src} alt={a.name} /></button>}
      <span>{a.name}<small>{formatFileSize(a.sizeBytes)}</small></span>
      {!a.isImage && <Btn kind="quiet" onClick={() => save(true)}>Open</Btn>}
      <Btn kind="quiet" onClick={() => save(false)}>Save</Btn>
      {big && (
        <Slip wide className="tm-picture" name={a.name} onClose={() => setBig(false)}>
          <img src={src} alt={a.name} />
          <div className="d-slip-acts"><Btn kind="quiet" onClick={() => setBig(false)}>Close</Btn><Btn onClick={() => save(false)}>Save a copy</Btn></div>
        </Slip>
      )}
    </li>
  );
}

export interface Doing {
  react(m: ChannelMessage, emoji: string): void;
  pin(m: ChannelMessage): void;
  edit(m: ChannelMessage, body: string): Promise<boolean>;
  remove(m: ChannelMessage): void;
  /** Writes it into a note, as a task or as a decision. */
  keep(m: ChannelMessage, as: 'task' | 'decision', path: string): void;
  targets(as: 'task' | 'decision'): { path: string; name: string }[];
  reply?(m: ChannelMessage): void;
}

export function Message({ m, me, members, place, doing, canEdit, replies = 0, follows, on, last }: { m: ChannelMessage; me: string; members: readonly TeamsMemberView[]; place: Place; doing: Doing; canEdit: boolean; replies?: number; follows?: boolean; on?: boolean; /** The newest: where Tab lands, and the arrows walk from there. */ last?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const own = m.authorId === me || m.authorId === 'local-user';
  const files = getMessageAttachments(m);
  const reactions = Object.entries(m.reactions ?? {}).filter(([, who]) => who.length);
  const who = members.find((x) => x.accountId === m.authorId) ?? { name: m.authorName };
  const into = (el: HTMLElement, as: 'task' | 'decision') => openMenu(el, [{ heading: as === 'task' ? 'Add the task to' : 'Write the decision in' }, ...doing.targets(as).map((t) => ({ label: t.name, run: () => doing.keep(m, as, t.path) }))]);
  const feelings = (): MenuItem[] => CHANNEL_QUICK_REACTIONS.map((e) => ({ label: e, checked: !!m.reactions?.[e]?.includes(me), run: () => doing.react(m, e) }));
  const menu = (el: HTMLElement): MenuItem[] => [
    ...(doing.reply ? [{ label: 'Reply', icon: 'chat' as const, run: () => doing.reply!(m) }] : []),
    ...(m.meetingPath ? [{ label: 'Open the meeting', icon: 'doc' as const, run: () => void A.openPath(m.meetingPath!) }] : []),
    { label: 'Copy the words', icon: 'copy', run: () => copy(m.body, 'Copied.') },
    ...(canEdit ? [
      { separator: true as const },
      { label: 'React to it', icon: 'smile' as const, run: () => openMenu(el, feelings()) },
      { label: 'Make a task of it', icon: 'task' as const, run: () => into(el, 'task') },
      { label: 'Keep it as a decision', icon: 'flag' as const, run: () => into(el, 'decision') },
      { label: m.pinned ? 'Unpin it' : 'Pin it', icon: 'pin' as const, run: () => doing.pin(m) },
    ] : []),
    ...(canEdit && own ? [
      { separator: true as const },
      { label: 'Change it', icon: 'pencil' as const, run: () => setDraft(m.body) },
      { label: 'Delete it', icon: 'trash' as const, danger: true, run: () => doing.remove(m) },
    ] : []),
  ];
  const save = async () => {
    const body = draft?.trim();
    if (body && (await doing.edit(m, body))) setDraft(null);
  };
  const keys = (e: KeyboardEvent<HTMLLIElement>) => {
    if (e.target !== e.currentTarget) return;
    const way = e.key === 'ArrowDown' ? 'nextElementSibling' : e.key === 'ArrowUp' ? 'previousElementSibling' : null;
    if (way) {
      let to = e.currentTarget[way];
      while (to && !to.matches('.tm-msg')) to = to[way];
      if (!(to instanceof HTMLElement)) return;
      e.preventDefault();
      to.focus();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      openMenu(e.currentTarget, menu(e.currentTarget));
    }
  };
  return (
    <li className="tm-msg" data-id={m.id} tabIndex={last ? 0 : -1} data-follows={follows || undefined} data-on={on || undefined} onKeyDown={keys} onContextMenu={(e) => {
      e.preventDefault();
      openMenu(e, menu(e.currentTarget));
    }}>
      {!follows && <Face who={who} among={members} />}
      <div className="tm-msg-in">
        {!follows && (
          <header className="d-facts">
            <b>{m.authorName}</b>
            <span>{shortClock(m.createdAt)}</span>
            {m.kind === 'recap' && <span>From a meeting</span>}
            {m.pinned && <span>Pinned</span>}
            {m.editedAt && <span>Edited</span>}
          </header>
        )}
        {draft === null ? <Words body={m.body} /> : (
          <form className="tm-msg-edit" onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}>
            <textarea className="d-box" aria-label="Change the message" autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => {
              if (e.key === 'Escape') setDraft(null);
              else if (isEnterKey(e) && !e.shiftKey) {
                e.preventDefault();
                void save();
              }
            }} />
            <div className="tm-acts"><Btn type="submit" disabled={!draft.trim()}>Save</Btn><Btn kind="quiet" onClick={() => setDraft(null)}>Cancel</Btn></div>
          </form>
        )}
        {files.length > 0 && <ul className="tm-files">{files.map((a) => <File key={a.id} of={a} place={place} />)}</ul>}
        {(reactions.length > 0 || replies > 0) && (
          <div className="tm-felt">
            {reactions.map(([e, by]) => <button key={e} type="button" aria-pressed={by.includes(me)} aria-label={`${e}, ${plural(by.length, 'person', 'people')}`} disabled={!canEdit} onClick={() => doing.react(m, e)}>{e} {by.length}</button>)}
            {replies > 0 && doing.reply && <button type="button" className="d-link" onClick={() => doing.reply!(m)}>{plural(replies, 'reply', 'replies')}</button>}
          </div>
        )}
      </div>
      <span className="d-row-acts">
        {canEdit && <Btn kind="quiet" tabIndex={-1} onClick={(e) => openMenu(e.currentTarget, feelings())}>React</Btn>}
        {doing.reply && <Btn kind="quiet" tabIndex={-1} onClick={() => doing.reply!(m)}>Reply</Btn>}
        <Tool icon="more" name="More" tabIndex={-1} onClick={(e) => openMenu(e.currentTarget, menu(e.currentTarget))} />
      </span>
    </li>
  );
}
