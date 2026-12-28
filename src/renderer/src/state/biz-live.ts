import { useEffect, useSyncExternalStore } from 'react';
import { isPrivatePath } from '../../../shared/private';
import type { LiveActivityView, LiveCursor, LiveUpdate } from '../../../shared/biz-live-wire';
import type { NoteComments } from '../../../shared/comments';

export const liveOrigin = Symbol('live note');

interface Room {
  lease: string;
  id?: string;
  revision: number;
  getText(): string;
  apply(text: string): void;
  pending: Promise<unknown>;
  sending: number;
  incoming?: string;
  composing: Set<object>;
  draft?: { before: string; after: string };
  opening: boolean;
  cursors: readonly LiveCursor[];
  readOnly: boolean;
  accessRemoved: boolean;
  connected: boolean;
}

export interface LiveRoomStatus {
  hasRoom: boolean;
  connected: boolean;
  sending: boolean;
  readOnly: boolean;
  accessRemoved: boolean;
}

const rooms = new Map<string, Room>();
const subscribers = new Set<() => void>();
const commentListeners = new Set<(path: string, data: NoteComments) => void>();
const jumpListeners = new Map<string, Set<(peerId: string) => void>>();
const none: LiveCursor[] = [];
const DEFAULT_STATUS: LiveRoomStatus = { hasRoom: false, connected: false, sending: false, readOnly: false, accessRemoved: false };
const statusCache = new Map<string, LiveRoomStatus>();
const empty: LiveActivityView = { changes: [], unread: [] };
let activity = empty;
let started = false;
let timer: ReturnType<typeof setInterval> | undefined;
const api = () => window.nv?.liveNotes;
const notify = () => { for (const fn of subscribers) fn(); };
const subscribe = (fn: () => void) => {
  subscribers.add(fn);
  return () => { subscribers.delete(fn); };
};

function initialise() {
  const bridge = api();
  if (!bridge || started) return;
  started = true;
  bridge.changed((update) => {
    const room = rooms.get(update.path);
    if (room && (room.id === update.room || update.accessRemoved)) receive(room, update);
  });
  bridge.activityChanged((next) => {
    activity = next ?? empty;
    notify();
  });
  const initial = activity;
  void bridge.activity().then((next) => {
    if (activity === initial) {
      activity = next ?? empty;
      notify();
    }
  }).catch(() => {});
}

function receive(room: Room, update: LiveUpdate) {
  if (!update.accessRemoved && update.revision < room.revision) return;
  if (update.revision >= room.revision) room.revision = update.revision;
  if (update.accessRemoved) {
    room.accessRemoved = true;
    room.readOnly = true;
    room.connected = false;
    room.id = undefined;
    room.cursors = none;
    room.incoming = undefined;
    notify();
    return;
  }
  room.accessRemoved = false;
  if (update.cursors) room.cursors = update.cursors;
  if (update.connected !== undefined) room.connected = update.connected;
  room.readOnly = update.readOnly ?? room.readOnly;
  if (update.text !== undefined) room.incoming = update.text;
  if (update.comments) for (const listener of commentListeners) listener(update.path, update.comments);
  reconcile(room);
  notify();
}

function reconcile(room: Room) {
  if (room.sending || room.composing.size || room.incoming === undefined) return;
  const text = room.incoming;
  room.incoming = undefined;
  room.apply(text);
}

async function renew(path: string, room: Room) {
  const bridge = api();
  if (!bridge || room.opening) return;
  room.opening = true;
  try {
    if (room.id && await bridge.touch(path, room.lease)) return;
    const openedWith = room.getText();
    const update = await bridge.open(path, room.lease, openedWith);
    if (rooms.get(path) !== room) {
      if (update) void bridge.close(path, room.lease).catch(() => {});
      return;
    }
    if (!update) return;
    if (update.accessRemoved) {
      receive(room, update);
      return;
    }
    room.id = update.room;
    room.revision = -1;
    if (openedWith !== room.getText()) send(path, room, openedWith, room.getText());
    receive(room, update);
  } catch {
    // The document can always keep working through its normal local saves.
  } finally {
    room.opening = false;
  }
}

function send(path: string, room: Room, before: string, after: string) {
  const bridge = api();
  if (!bridge || !room.id || room.readOnly || before === after) return;
  room.sending++;
  notify();
  room.pending = room.pending.then(async () => {
    const reply = await bridge.edit(path, room.lease, before, after);
    if (reply && rooms.get(path) === room && reply.room === room.id) receive(room, reply);
    if (!reply) {
      room.id = undefined;
      room.connected = false;
      room.incoming = undefined;
      room.cursors = none;
      notify();
    }
  }).catch(() => {
    room.id = undefined;
    room.connected = false;
    room.incoming = undefined;
    room.cursors = none;
    notify();
  }).finally(() => {
    room.sending--;
    if (rooms.get(path) === room) reconcile(room);
    notify();
  });
}

export const liveDocs = {
  hold(path: string, getText: Room['getText'], apply: Room['apply']): void {
    if (!api() || !/\.(?:md|canvas|view\.json)$/i.test(path) || isPrivatePath(path) || rooms.has(path)) return;
    initialise();
    const room: Room = { lease: crypto.randomUUID(), revision: -1, pending: Promise.resolve(), sending: 0, opening: false, getText, apply, cursors: none, readOnly: false, accessRemoved: false, connected: false, composing: new Set() };
    rooms.set(path, room);
    void renew(path, room);
    timer ??= setInterval(() => {
      for (const [rel, entry] of rooms) void renew(rel, entry);
    }, 12_000);
  },

  close(path: string): void {
    const room = rooms.get(path);
    if (!room) return;
    rooms.delete(path);
    if (!rooms.size) {
      clearInterval(timer);
      timer = undefined;
    }
    void room.pending.finally(() => api()?.close(path, room.lease)).catch(() => {});
    notify();
  },

  async settle(path: string): Promise<void> {
    const room = rooms.get(path);
    if (!room) return;
    let pending: Promise<unknown>;
    do {
      pending = room.pending;
      await pending;
    } while (room.pending !== pending);
  },

  recognises(path: string, current: string, disk: string): Promise<boolean> {
    const room = rooms.get(path);
    return room?.id ? api()?.recognises(path, room.lease, current, disk).catch(() => false) ?? Promise.resolve(false) : Promise.resolve(false);
  },

  edit(path: string, before: string, after: string): void {
    const room = rooms.get(path);
    if (!room) return;
    if (room.composing.size) {
      room.draft = { before: room.draft?.before ?? before, after };
      return;
    }
    send(path, room, before, after);
  },

  composing(path: string, source: object, on: boolean): void {
    const room = rooms.get(path);
    if (!room) return;
    if (on) room.composing.add(source);
    else if (room.composing.delete(source) && !room.composing.size) {
      if (room.draft) {
        send(path, room, room.draft.before, room.draft.after);
        room.draft = undefined;
      }
      reconcile(room);
    }
  },

  select(path: string, position: { anchor: number; head: number } | null): void {
    const room = rooms.get(path);
    if (!room?.id || room.composing.size) return;
    const text = room.getText();
    if (position && text.includes('\r\n')) {
      const offsets = (at: number) => {
        let index = -1;
        let shift = 0;
        do {
          index = text.indexOf('\r\n', index + 1);
          if (index !== -1 && index < at + shift) shift++;
          else break;
        } while (index !== -1);
        return at + shift;
      };
      position = { anchor: offsets(position.anchor), head: offsets(position.head) };
    }
    void api()?.select(path, room.lease, position).catch(() => {});
  },

  readonly(path: string): boolean {
    return rooms.get(path)?.readOnly ?? false;
  },

  accessRemoved(path: string): boolean {
    return rooms.get(path)?.accessRemoved ?? false;
  },

  watch(path: string, handler: (cursors: readonly LiveCursor[]) => void): () => void {
    let last = none as readonly LiveCursor[];
    const update = () => {
      const room = rooms.get(path);
      const peers = room?.cursors ?? none;
      if (peers === last) return;
      last = peers;
      const text = room?.getText() ?? '';
      if (!text.includes('\r\n')) handler(peers);
      else {
        const offset = (at: number | null) => at === null ? null : text.slice(0, at).replace(/\r\n/g, '\n').length;
        handler(peers.map((peer) => ({ ...peer, anchor: offset(peer.anchor), head: offset(peer.head) })));
      }
    };
    const off = subscribe(update);
    update();
    return off;
  },

  jumpToPeer(path: string, peerId: string): void {
    const set = jumpListeners.get(path);
    if (!set) return;
    for (const fn of set) fn(peerId);
  },

  onJump(path: string, handler: (peerId: string) => void): () => void {
    let set = jumpListeners.get(path);
    if (!set) {
      set = new Set();
      jumpListeners.set(path, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
      if (set && set.size === 0) jumpListeners.delete(path);
    };
  },
};

export function onLiveComments(handler: (path: string, data: NoteComments) => void): void {
  commentListeners.add(handler);
}

export function useRoomCursors(path: string): readonly LiveCursor[] {
  return useSyncExternalStore(subscribe, () => rooms.get(path)?.cursors ?? none);
}

export function useLiveStatus(path: string): LiveRoomStatus {
  return useSyncExternalStore(subscribe, () => {
    const room = rooms.get(path);
    if (!room) return DEFAULT_STATUS;
    const prev = statusCache.get(path);
    const next: LiveRoomStatus = {
      hasRoom: !!room.id,
      connected: room.connected,
      sending: room.sending > 0,
      readOnly: room.readOnly,
      accessRemoved: room.accessRemoved,
    };
    if (
      prev
      && prev.hasRoom === next.hasRoom
      && prev.connected === next.connected
      && prev.sending === next.sending
      && prev.readOnly === next.readOnly
      && prev.accessRemoved === next.accessRemoved
    ) {
      return prev;
    }
    statusCache.set(path, next);
    return next;
  });
}

export function useLiveReadOnly(path: string): boolean {
  return useSyncExternalStore(subscribe, () => liveDocs.readonly(path));
}

export function useLiveAccessRemoved(path: string): boolean {
  return useSyncExternalStore(subscribe, () => liveDocs.accessRemoved(path));
}

export function useLiveActivity(): LiveActivityView {
  useEffect(initialise, []);
  return useSyncExternalStore(subscribe, () => activity);
}

export function readLiveNote(path: string): void {
  if (!isPrivatePath(path)) void api()?.read(path).catch(() => {});
}
