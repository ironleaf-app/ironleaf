// SPDX-License-Identifier: AGPL-3.0-or-later
import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;


export interface JoinSecret {
  invite: string;
  team: string;
  account: string;
  expires: number;
  key: string;
  /** Set only on the PC that offered the invitation. */
  offer?: { code?: string; email?: string; role?: import('./view').InviteRole; url?: string; target?: JoinDevice };
  /** A failed or interrupted upload can be retried from the same PC. */
  submitted?: boolean;
  pair?: boolean;
}

export interface JoinDevice {
  account: string;
  device: string;
  publicKey: string;
}

export interface JoinProof extends JoinDevice {
  invite: string;
  proof: string;
}

export interface JoinAuth {
  invite: string;
  mac: string;
}

export function makeJoinCode(): string {
  const chars = Array.from(randomBytes(12), (byte) => alphabet[byte & 31]).join('');
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8)}`;
}

export function parseJoinLink(value: unknown, given?: unknown): { invite: string; code: string; pair: boolean } | null {
  if (typeof value !== 'string' || value.length > 1000) return null;
  try {
    const source = new URL(value.trim());
    if (!(source.protocol === 'ironleaf:' && source.hostname === 'join') && !(source.protocol === 'https:' && /(?:^|\/)(?:invite|team-join\.html)\/?$/.test(source.pathname))) return null;
    const pair = source.protocol === 'ironleaf:' && source.searchParams.has('pair');
    const fragment = source.hash.slice(1);
    const signed = source.protocol === 'https:' && /^([A-Za-z0-9_-]{20,80})\.[A-Za-z0-9_-]{43}$/.exec(fragment);
    const invite = source.searchParams.get(pair ? 'pair' : 'invite') ?? (signed ? Buffer.from(signed[1]!, 'base64url').toString('utf8') : '');
    const code = ((signed ? '' : fragment) || (typeof given === 'string' ? given : '')).trim().replace(/[\s-]/g, '').toLocaleUpperCase('en-AU').replace(/O/g, '0').replace(/[IL]/g, '1');
    if (!uuid.test(invite) || code.length !== 12 || Array.from(code).some((char) => !alphabet.includes(char))) return null;
    return { invite, code, pair };
  } catch {
    return null;
  }
}

export function joinLink(invite: string, code: string, pair = false): string {
  return `ironleaf://join?${pair ? 'pair' : 'invite'}=${invite}#${code}`;
}

export async function joinKey(code: string, invite: string, team: string): Promise<string> {
  const key = await new Promise<Buffer>((resolve, reject) => {
    scrypt(code.replace(/-/g, ''), JSON.stringify([invite, team]), 32, (err, bytes) => err ? reject(err) : resolve(bytes));
  });
  return key.toString('base64');
}

function mac(key: string, fields: unknown[]): string {
  return createHmac('sha256', Buffer.from(key, 'base64')).update(JSON.stringify(fields)).digest('base64url');
}

export function joinProof(key: string, team: string, target: JoinDevice): string {
  return mac(key, [team, target.account, target.device, target.publicKey, 'join']);
}

export function vaultProof(key: string, vault: string, epoch: number, code: string, device: string): string {
  return mac(key, [vault, epoch, code, device, 'vault']);
}

export function sameMac(given: unknown, expected: string): boolean {
  if (typeof given !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(given)) return false;
  return timingSafeEqual(Buffer.from(given, 'ascii'), Buffer.from(expected, 'ascii'));
}
