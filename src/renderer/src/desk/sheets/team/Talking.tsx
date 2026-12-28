// The team's conversation: its channels and the people to write to, what has been said, and one message's replies
// beside it. The messages scroll; the page around them stays still.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type { TeamsMemberView } from '../../../../../main/teams/view';
import { isoOf, longDay } from '../../../../../shared/hub';
import { groupChannelThreads, slugifyChannelName, type ChannelMessage, type TeamChannel } from '../../../../../shared/team-channels';
import { formatFileSize, getMessageAttachments, mergeHuddleEvent, type ActiveHuddle, type ChannelAttachmentMeta, type HuddleLiveEvent } from '../../../../../shared/team-huddles';
import { personLabel } from '../../../../../shared/team-people';
import { confirm } from '../../../components/Dialogs';
import { openMenu } from '../../../components/Menu';
import { refreshNotifications } from '../../../state/notifications';
import { showError, toast, useApp } from '../../../state/store';
import { Btn, Field, Find, Part, Row, Rows, Slip, Tool, Wait } from '../../kit/parts';
import { offer } from '../../work/jobs';
import { Composer, takeFiles, type Waiting } from './Composer';
import { Face } from './Face';
import { Huddle } from './Huddle';
import { inShort, Message, type Doing, type Place } from './Message';
import { whereabouts } from './People';
import { wayBack, type Room } from './room';
import { dmDisplayName, filterChannelMessages, isDmChannel } from './talk';

const inOrder = (all: ChannelMessage[]) => all.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
const put = (all: ChannelMessage[], m: ChannelMessage) => inOrder([...all.filter((x) => x.id !== m.id), { ...all.find((x) => x.id === m.id), ...m }]);
const base64 = (file: File) => new Promise<string>((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
  r.onerror = () => no(r.error ?? new Error('That file can’t be read.'));
  r.readAsDataURL(file);
});

/** Keeps a list of messages at its newest, whatever loads or changes size, until someone scrolls back to read. */
function useNewest(of: string | null | undefined, last: string | undefined) {
  const list = useRef<HTMLOListElement>(null);
  const atEnd = useRef(true);
  const go = useCallback(() => {
    if (atEnd.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, []);
  useLayoutEffect(() => void (atEnd.current = true), [of]);
  useLayoutEffect(go, [go, of, last]);
  const ref = useCallback((el: HTMLOListElement) => {
    list.current = el;
    const size = new ResizeObserver(go);
    size.observe(el);
    return () => {
      size.disconnect();
      list.current = null;
    };
  }, [go]);
  return {
    list,
    stay: () => void (atEnd.current = true),
    props: {
      ref,
      onLoadCapture: go,
      onScroll: ({ currentTarget: el }: { currentTarget: HTMLElement }) => void (atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40),
    },
  };
}

function NewChannel({ onMake, onClose }: { onMake(name: string, topic: string): Promise<boolean>; onClose(): void }) {
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  return (
    <Slip onClose={onClose} name="New channel">
      <form className="d-slip-in" onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) void onMake(name.trim(), topic.trim()).then((ok) => ok && onClose());
      }}>
        <h2>New channel</h2>
        <Field name="Its name"><input className="d-box" autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field name="What it is for"><input className="d-box" value={topic} onChange={(e) => setTopic(e.target.value)} /></Field>
        <div className="d-slip-acts"><Btn kind="quiet" onClick={onClose}>Cancel</Btn><Btn kind="main" type="submit" disabled={!name.trim()}>Make it</Btn></div>
      </form>
    </Slip>
  );
}

export function Talk({ room, chosen, onChoose, drafts }: { room: Room; chosen: string | null; onChoose(id: string): void; /** Half-written messages, kept while another channel or page is open. */ drafts: Map<string, string> }) {
  const { team, here, setWaiting } = room;
  const members: readonly TeamsMemberView[] = room.view.members;
  const teamId = team.id;
  const api = window.nv.teamChannels;
  const notes = useApp((s) => s.notes);
  const canEdit = useApp((s) => s.canEdit);
  const mine = members.find((m) => m.me);
  const me = mine?.accountId ?? 'local-user';
  const [channels, setChannels] = useState<TeamChannel[] | null>(null);
  const [messages, setMessages] = useState<ChannelMessage[] | null>(null);
  const [thread, setThread] = useState<string | null>(null);
  const [find, setFind] = useState('');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [taken, setTaken] = useState<Record<string, Waiting[]>>({});
  const [over, setOver] = useState(false);
  const [making, setMaking] = useState(false);
  const [huddles, setHuddles] = useState<ActiveHuddle[]>([]);
  const [inHuddle, setInHuddle] = useState<string | null>(null);
  const [joinHuddle, setJoinHuddle] = useState<{ channelId: string; nonce: number } | null>(null);
  const pictures = useRef(new Map<string, string>()).current;
  const channel = channels?.find((c) => c.id === chosen || c.slug === chosen) ?? channels?.[0] ?? null;
  const id = channel?.id;
  /** What is half written belongs to its own channel, never to the next one opened. */
  const own = `${teamId}/${id ?? ''}`;
  const reply = `${own}/${thread}`;
  const files = taken[own] ?? [];
  const setFiles = (next: Waiting[]) => setTaken((all) => ({ ...all, [own]: next }));
  const showing = useRef(own);
  useLayoutEffect(() => void (showing.current = own), [own]);
  /** Who a conversation between two people is with. */
  const personIn = (c: TeamChannel) => (isDmChannel(c) ? members.find((m) => personLabel(m).toLowerCase() === dmDisplayName(c).toLowerCase()) : undefined);
  const nameOf = (c: TeamChannel) => {
    const person = personIn(c);
    return person ? personLabel(person) : isDmChannel(c) ? dmDisplayName(c) : c.name || c.slug;
  };

  useEffect(() => setWaiting((channels ?? []).reduce((n, c) => n + (c.unread || 0), 0)), [channels, setWaiting]);

  const load = useCallback(() => api.list(teamId).then(setChannels, showError), [api, teamId]);
  useEffect(() => void load(), [load]);

  const change = useCallback((messageId: string, to: Partial<ChannelMessage>) => setMessages((all) => all && all.map((m) => (m.id === messageId ? { ...m, ...to } : m))), []);
  const read = useCallback((channelId: string, upTo?: number) => {
    void api.markRead(channelId, teamId, upTo || undefined).then(refreshNotifications, () => undefined);
    setChannels((all) => all && all.map((c) => (c.id === channelId ? { ...c, unread: 0 } : c)));
  }, [api, teamId]);

  useEffect(() => {
    if (!id) return;
    let live = true;
    setMessages(null);
    setThread(null);
    setFind('');
    setPinnedOnly(false);
    api.messages(id, { teamId }).then((list) => {
      if (!live) return;
      setMessages(list);
      read(id, Math.max(0, ...list.map((m) => (/^\d+$/.test(m.id) ? Number(m.id) : 0))));
    }, (err) => {
      if (live) setMessages([]);
      showError(err);
    });
    return () => void (live = false);
  }, [api, teamId, id, read]);

  // A thread's older replies are fetched when it is opened.
  useEffect(() => {
    if (!thread || !id) return;
    let live = true;
    void api.messages(id, { teamId, parentId: thread }).then((rows) => live && setMessages((all) => rows.reduce(put, all ?? [])), () => undefined);
    return () => void (live = false);
  }, [api, teamId, id, thread]);

  useEffect(() => api.onEvent((e) => {
    if (e.teamId !== teamId && e.teamId !== 'local') return;
    if (e.channelId !== id) {
      if (e.kind !== 'message' || e.action !== 'created' || e.entry.authorId === me) return;
      setChannels((all) => all && all.map((c) => (c.id === e.channelId ? { ...c, unread: (c.unread || 0) + 1, lastMessageAt: e.entry.createdAt } : c)));
      return refreshNotifications();
    }
    if (e.kind === 'reaction') change(e.messageId, { reactions: e.reactions });
    else if (e.kind === 'pin') change(e.messageId, { pinned: e.pinned });
    else if (e.action === 'deleted') setMessages((all) => all && all.filter((m) => m.id !== e.messageId));
    else {
      setMessages((all) => put(all ?? [], e.entry));
      if (e.action === 'created') read(e.channelId, /^\d+$/.test(e.entry.id) ? Number(e.entry.id) : 0);
    }
  }), [api, teamId, id, me, read, change]);

  const heard = useCallback((e: HuddleLiveEvent) => setHuddles((all) => mergeHuddleEvent(all, e)), []);
  useEffect(() => {
    void window.nv.teams.listHuddles(teamId).then(setHuddles, () => undefined);
    return window.nv.teams.onHuddleEvent((e) => (e.teamId === teamId || e.teamId === 'local') && heard(e));
  }, [teamId, heard]);
  const talking = (channelId: string) => huddles.find((h) => h.channelId === channelId && h.participants.length > 0);

  const { roots, repliesByRoot } = useMemo(() => groupChannelThreads(messages ?? []), [messages]);
  const shown = filterChannelMessages(roots, { pinnedOnly, query: find });
  const root = roots.find((m) => m.id === thread);
  const last = shown.at(-1)?.id;
  const stream = useNewest(id, last);
  const answers = useNewest(thread, root && repliesByRoot[root.id]?.at(-1)?.id);

  const place: Place = { teamId, channelId: id ?? '', pictures };
  const at = (m: ChannelMessage) => ({ teamId, channelId: id!, messageId: m.id });
  const say = async (body: string, parentId?: string) => {
    if (!id) throw new Error('There is no channel to write in yet.');
    const going = parentId ? [] : files;
    if (going.length) setFiles([]);
    try {
      const attachments: ChannelAttachmentMeta[] = [];
      for (const f of going) {
        const bytesBase64 = await base64(f.file);
        const up = await window.nv.teams.uploadAttachment({ teamId, channelId: id, fileName: f.name, mime: f.mime, bytesBase64 });
        if (up.isImage) pictures.set(up.id, `data:${up.mime === 'image/jpg' ? 'image/jpeg' : up.mime};base64,${bytesBase64}`);
        attachments.push(up);
      }
      const sent = await api.send({ teamId, channelId: id, body, parentId: parentId ?? null, ...(attachments.length ? { attachments } : {}) });
      if (showing.current === own) {
        (parentId ? answers : stream).stay();
        setMessages((all) => put(all ?? [], sent));
      }
    } catch (err) {
      if (going.length) setTaken((all) => ({ ...all, [own]: [...going, ...(all[own] ?? [])] }));
      throw err;
    }
  };
  const doing: Doing = {
    react: (m, emoji) => void api.react({ ...at(m), emoji }).then((r) => change(m.id, { reactions: r.reactions }), showError),
    pin: (m) => void api.pin(at(m)).then((r) => change(m.id, { pinned: r.pinned }), showError),
    edit: (m, body) => api.edit({ ...at(m), body }).then((now) => {
      change(m.id, now);
      return true;
    }, (err) => {
      showError(err);
      return false;
    }),
    remove: (m) => void confirm('Delete this message?', { message: 'It goes for everyone, and can’t be brought back.', ok: 'Delete it', danger: true }).then(async (yes) => {
      if (!yes) return;
      await api.delete(at(m));
      setMessages((all) => all && all.filter((x) => x.id !== m.id));
      if (thread === m.id) setThread(null);
    }).catch(showError),
    keep: (m, as, targetPath) => void api[as === 'task' ? 'toTask' : 'toDecision']({ ...at(m), targetPath }).then(async ({ path, previousContent: was }) => {
      refreshNotifications();
      const said = `${as === 'task' ? 'The task is in' : 'The decision is in'} ${path.split('/').pop()!.replace(/\.md$/, '')}.`;
      if (was === null) return toast(said);
      const back = await wayBack(path, was);
      offer(said, () => back().then(refreshNotifications));
    }).catch(showError),
    targets: (as) => {
      const kind = (n: (typeof notes)[number]) => String(n.props?.type ?? '').toLowerCase();
      const near = notes.filter((n) => ['project', 'meeting'].includes(kind(n))).slice(0, 24);
      const all = (as === 'task' ? [...near, ...notes.slice(0, 25)] : near).map((n) => ({ path: n.path, name: n.label || n.title }));
      return [as === 'task' ? { path: 'Inbox/Tasks.md', name: 'Tasks, in your Inbox' } : { path: 'Inbox/Decisions.md', name: 'Decisions, in your Inbox' }, ...all].filter((x, i, list) => list.findIndex((y) => y.path === x.path) === i);
    },
    reply: (m) => setThread(m.id),
  };

  const make = async (input: { name: string; topic?: string; kind?: 'dm' }) => {
    try {
      const made = await api.create({ teamId, ...input });
      await load();
      onChoose(made.id);
      return true;
    } catch (err) {
      showError(err);
      return false;
    }
  };
  const writeTo = (m: TeamsMemberView) => {
    const name = personLabel(m);
    const slug = `dm-${slugifyChannelName(name)}`;
    const has = channels?.find((c) => c.slug.toLowerCase() === slug || personIn(c) === m);
    if (has) onChoose(has.id);
    else void make({ name: slug, topic: `Direct message with ${name}`, kind: 'dm' });
  };

  if (!channels) return <Wait />;
  const list = (dm: boolean) => channels.filter((c) => isDmChannel(c) === dm);
  const line = (c: TeamChannel) => {
    const person = personIn(c);
    return <Row key={c.id} name={nameOf(c)} lead={person && <Face who={person} among={members} here={here.has(person.accountId)} />} on={c.id === id} onOpen={() => onChoose(c.id)} aside={talking(c.id) ? 'Talking now' : c.unread > 0 ? <b className="tm-new">{c.unread}</b> : undefined} />;
  };
  const others = members.filter((m) => !m.me);
  const drop = (e: DragEvent) => {
    if (!canEdit || !e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setOver(e.type !== 'drop');
    if (e.type === 'drop') setFiles([...files, ...takeFiles(e.dataTransfer.files)]);
  };
  const to = channel ? (isDmChannel(channel) ? `Write to ${nameOf(channel)}` : `Write in ${nameOf(channel)}`) : 'Write a message';
  const today = isoOf(new Date());
  const pinned = roots.filter((m) => m.pinned);
  const shared = (messages ?? []).flatMap((m) => getMessageAttachments(m).map((file) => ({ file, m }))).reverse();
  const about = others.filter((m) => here.has(m.accountId));
  const jump = (m: ChannelMessage) => {
    setFind('');
    setPinnedOnly(false);
    requestAnimationFrame(() => {
      const el = stream.list.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(m.parentId ?? m.id)}"]`);
      el?.scrollIntoView({ block: 'center' });
      el?.focus({ preventScroll: true });
    });
  };
  let day = '';
  let before: ChannelMessage | undefined;

  return (
    <div className="tm-talk" data-thread={!!root || undefined}>
      <nav className="tm-channels" aria-label="Channels">
        <header className="d-part-top"><h2 className="d-sub">Channels</h2><span className="d-gap" />{canEdit && <Tool icon="plus" name="New channel" onClick={() => setMaking(true)} />}</header>
        <Rows name="Channels">{list(false).map(line)}</Rows>
        <header className="d-part-top"><h2 className="d-sub">People</h2><span className="d-gap" />{canEdit && others.length > 0 && <Tool icon="plus" name="Write to someone" onClick={(e) => openMenu(e.currentTarget, others.map((m) => ({ label: personLabel(m), run: () => writeTo(m) })))} />}</header>
        <Rows name="People">{list(true).map(line)}</Rows>
      </nav>

      <section className="tm-said" aria-label={channel ? nameOf(channel) : 'Conversation'} data-over={over || undefined} onDragOver={drop} onDrop={drop} onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}>
        <header className="d-part-top">
          <h2 className="d-sub">{channel ? nameOf(channel) : 'Conversation'}</h2>
          {channel?.topic && !isDmChannel(channel) && <p className="d-said tm-topic">{channel.topic}</p>}
          <span className="d-gap" />
          {(pinnedOnly || pinned.length > 0) && <Btn kind="quiet" aria-pressed={pinnedOnly} onClick={() => setPinnedOnly(!pinnedOnly)}>{pinnedOnly ? 'Show everything' : 'Pinned'}</Btn>}
          {id && canEdit && inHuddle !== id && !talking(id) && <Btn kind="quiet" onClick={() => setJoinHuddle({ channelId: id, nonce: Date.now() })}>Start a huddle</Btn>}
          <Find value={find} onChange={setFind} />
        </header>
        <Huddle teamId={teamId} activeChannel={channel} channels={channels} huddles={huddles} members={members} meAccountId={me} meName={mine ? personLabel(mine) : 'You'} joinTrigger={joinHuddle} onJoinedChannelChange={setInHuddle} onLocalHuddleEvent={heard} />
        {!messages ? <Wait /> : (
          <ol {...stream.props} className="tm-stream" role="log" aria-label="Messages">
            {shown.map((m) => {
              const on = isoOf(new Date(m.createdAt));
              const newDay = on !== day;
              const follows = !newDay && !!before && before.authorId === m.authorId && m.createdAt - before.createdAt < 300_000 && !m.pinned && !m.editedAt && m.kind !== 'recap';
              day = on;
              before = m;
              return [
                newDay && <li key={on} className="tm-day"><span>{longDay(on, today)}</span></li>,
                <Message key={m.id} m={m} me={me} members={members} place={place} doing={doing} canEdit={canEdit} follows={follows} on={m.id === thread} last={m.id === last} replies={Math.max(repliesByRoot[m.id]?.length ?? 0, m.replyCount ?? 0)} />,
              ];
            })}
            {!shown.length && <li className="d-said">{pinnedOnly ? 'Nothing is pinned here.' : find.trim() ? `Nobody has written “${find.trim()}” here.` : 'Nothing said yet. Write the first message below: @ names a person, [[ links a note.'}</li>}
          </ol>
        )}
        {over && <p className="tm-over">Let go to add it to your message</p>}
        <Composer key={own} to={to} members={members} files={files} onFiles={setFiles} onSend={(body) => say(body)} begun={drafts.get(own)} onWords={(words) => drafts.set(own, words)} />
      </section>

      {!root && (pinned.length + shared.length + about.length > 0) && (
        <aside className="tm-beside" aria-label="Worth finding again">
          {pinned.length > 0 && <Part name="Pinned"><Rows name="Pinned">{pinned.map((m) => <Row key={m.id} name={inShort(m)} facts={<><span>{m.authorName}</span><span>{longDay(isoOf(new Date(m.createdAt)), today)}</span></>} onOpen={() => jump(m)} />)}</Rows></Part>}
          {shared.length > 0 && <Part name="Files"><Rows name="Files">{shared.map(({ file, m }) => <Row key={file.id} name={file.name} facts={<><span>{m.authorName}</span><span>{formatFileSize(file.sizeBytes)}</span></>} onOpen={() => jump(m)} />)}</Rows></Part>}
          {about.length > 0 && <Part name="Here now"><Rows name="Here now">{about.map((m) => <Row key={m.accountId} lead={<Face who={m} among={members} />} name={personLabel(m)} aside={whereabouts(room, m).replace('Here now', '') || undefined} onOpen={canEdit ? () => writeTo(m) : undefined} />)}</Rows></Part>}
        </aside>
      )}

      {root && (
        <aside className="tm-thread" aria-label="Replies">
          <header className="d-part-top"><h2 className="d-sub">Replies</h2><span className="d-gap" /><Tool icon="close" name="Close the replies" onClick={() => setThread(null)} /></header>
          <ol {...answers.props} className="tm-stream">
            {[root, ...(repliesByRoot[root.id] ?? [])].map((m, i, all) => <Message key={m.id} last={i === all.length - 1} m={m} me={me} members={members} place={place} doing={{ ...doing, reply: undefined }} canEdit={canEdit} />)}
          </ol>
          <Composer key={reply} to={`Reply to ${root.authorName}`} members={members} onSend={(body) => say(body, root.id)} begun={drafts.get(reply)} onWords={(words) => drafts.set(reply, words)} autoFocus />
        </aside>
      )}
      {making && <NewChannel onMake={(name, topic) => make({ name, topic: topic || undefined })} onClose={() => setMaking(false)} />}
    </div>
  );
}
