import { createHmac } from 'node:crypto';
import { livePacket, type LivePacket, type PacketKind } from '../../shared/biz-live-wire';
import { hkdf, open, seal, type VaultKeys } from './crypto';

export const liveRoom = (keys: VaultKeys, path: string) =>
  createHmac('sha256', hkdf(keys.vaultKey, keys.vaultId, 'ironleaf-sync/live-room/v1')).update(path.normalize('NFC').toLowerCase()).digest('hex');

interface PeerSequence {
  highest: number;
  seen: Set<number>;
}

const WINDOW = 1024;

/** Authenticated room messages permit bounded reordering. Rejoining assigns a fresh sender identity. */
export class LiveCipher {
  private readonly key: Buffer;
  private readonly received = new Map<string, PeerSequence>();
  private sequence = 0;

  constructor(keys: VaultKeys, private readonly room: string, private readonly epoch: number, private readonly sender: string) {
    this.key = hkdf(keys.vaultKey, keys.vaultId, 'ironleaf-sync/live-message/v1');
  }

  private aad(packet: Omit<LivePacket, 'data'>): string {
    return ['ironleaf-sync/live/v1', this.room, this.epoch, packet.sender, packet.kind, packet.seq].join('|');
  }

  encode(kind: PacketKind, message: unknown): LivePacket {
    const h = { kind, sender: this.sender, seq: ++this.sequence };
    const data = seal(this.key, Buffer.from(JSON.stringify(message)), this.aad(h));
    return { ...h, data: data.toString('base64url') };
  }

  decode(raw: unknown, peers: ReadonlyMap<string, boolean>): { packet: LivePacket; message: unknown } | null {
    const packet = livePacket(raw);
    if (!packet || packet.sender === this.sender || !peers.has(packet.sender) || (packet.kind === 'write' && !peers.get(packet.sender))) return null;
    const old = this.received.get(packet.sender);
    if (old && (packet.seq <= old.highest - WINDOW || old.seen.has(packet.seq))) return null;
    try {
      const message: unknown = JSON.parse(open(this.key, Buffer.from(packet.data, 'base64url'), this.aad(packet), 'live message').toString('utf8'));
      const state = old ?? { highest: 0, seen: new Set<number>() };
      state.highest = Math.max(state.highest, packet.seq);
      state.seen.add(packet.seq);
      for (const seq of state.seen) if (seq <= state.highest - WINDOW) state.seen.delete(seq);
      this.received.set(packet.sender, state);
      return { packet, message };
    } catch {
      return null;
    }
  }

  retain(peers: ReadonlyMap<string, boolean>): void {
    for (const id of this.received.keys()) if (!peers.has(id)) this.received.delete(id);
  }
}
