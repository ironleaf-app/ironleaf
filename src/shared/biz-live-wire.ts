export const LIVE_PROTOCOL = 'ironleaf-live-v1';
export const LIVE_FRAME_BYTES = 2 * 1024 * 1024;
export const LIVE_DOCUMENT_BYTES = 512 * 1024;
export const LIVE_ROOM = /^[a-f0-9]{64}$/;
export const LIVE_PEER = /^[a-f0-9]{32}$/;

export type PacketKind = 'request' | 'presence' | 'write';
export interface LivePacket {
  kind: PacketKind;
  sender: string;
  seq: number;
  data: string;
}
export interface LiveMember {
  id: string;
  write: boolean;
}
export interface LiveRoster {
  type: 'roster';
  you: string;
  members: LiveMember[];
}
export interface LiveCursor {
  id: string;
  name: string;
  anchor: number | null;
  head: number | null;
}
export interface LiveUpdate {
  path: string;
  room: string;
  revision: number;
  text?: string;
  cursors?: LiveCursor[];
  readOnly?: boolean;
  accessRemoved?: boolean;
  connected?: boolean;
  comments?: import('./comments').NoteComments;
}
export interface LiveChange {
  vaultId?: string;
  teamId?: string;
  seq: number;
  path: string;
  who: string;
  at: number;
  deleted?: boolean;
}
export interface LiveActivityView {
  changes: LiveChange[];
  unread: string[];
}

export function livePacket(raw: unknown): LivePacket | null {
  const p = raw as Partial<LivePacket> | null;
  if (!p || (p.kind !== 'request' && p.kind !== 'presence' && p.kind !== 'write')) return null;
  if (typeof p.sender !== 'string' || !LIVE_PEER.test(p.sender) || !Number.isSafeInteger(p.seq) || p.seq! < 1) return null;
  if (typeof p.data !== 'string' || p.data.length < 40 || p.data.length >= LIVE_FRAME_BYTES || !/^[A-Za-z0-9_-]+$/.test(p.data)) return null;
  return p as LivePacket;
}
