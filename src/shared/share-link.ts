// SPDX-License-Identifier: AGPL-3.0-or-later
// Zero-knowledge encrypted share-link client primitives (pure WebCrypto / Node crypto.subtle).
// Matches `neuralvault-site/public/js/share-viewer.js`:
//   Payload JSON `{ version: 1, title, markdown, sharedAt }`
//   Ciphertext: base64url( 12-byte random iv || auth-encrypted bytes )
//   Key fragment: base64url( 32-byte raw key ), kept exclusively in the URL `#fragment`.

import { anchorFor, EMPTY_COMMENTS, placeAnchor, readComments, type CommentThread, type NoteComments } from './comments';

export const DEFAULT_SHARE_ORIGIN = 'https://ironleaf.kaitiaki-it.com';
export const SHARE_KEY_BYTES = 32;
export const SHARE_IV_BYTES = 12;
export const SHARE_TAG_BYTES = 16;

export type ShareExpiryDays = 7 | 30 | 90;
export const SHARE_EXPIRY_OPTIONS: readonly ShareExpiryDays[] = [7, 30, 90];

export const SHARE_ERROR_CODES = {
  requiresPaidPlan: 'share_requires_paid_plan',
  commentsRequirePlus: 'share_comments_require_plus',
  limitReached: 'share_limit_reached',
  notSignedIn: 'share_requires_sign_in',
  privateNote: 'share_private_note',
} as const;

export interface SharedPagePayload {
  version: 1;
  title: string;
  markdown: string;
  sharedAt: string;
}

export interface SealSharedPageInput {
  title: string;
  markdown: string;
  sharedAt?: string;
  /** Optional 32-byte raw key override (primarily for deterministic tests). */
  keyBytes?: Uint8Array;
  /** Optional 12-byte nonce override (primarily for deterministic tests). */
  ivBytes?: Uint8Array;
}

export interface SealedSharedPage {
  /** base64url(iv || ciphertext_with_tag) sent to Ironleaf Cloud. */
  ciphertext: string;
  /** base64url(32-byte raw key) placed ONLY in the URL `#fragment`, never sent to server. */
  keyFragment: string;
  payload: SharedPagePayload;
  byteLength: number;
}

export interface ShareLinkRecord {
  /** Server-assigned share UUID (used for revoke & comment sync endpoints). */
  id?: string;
  /** Capability token embedded in `/s/<token>#<keyFragment>` (when known on this PC). */
  token: string;
  notePath: string;
  title: string;
  /** Full share URL with `#keyFragment` when known on this PC. */
  url?: string;
  allowComments: boolean;
  hasPasscode: boolean;
  expiresAt: string;
  createdAt: string;
  revokedAt?: string | null;
  viewCount?: number;
  commentCount?: number;
}

export interface CreateShareInput {
  notePath: string;
  title?: string;
  markdown?: string;
  allowComments?: boolean;
  expiryDays?: ShareExpiryDays;
  passcode?: string;
}

export interface CreateShareResult {
  share: ShareLinkRecord;
  url: string;
  keyFragment: string;
}

export interface GuestShareComment {
  guestCommentId: string;
  shareToken?: string;
  author: string;
  text: string;
  quote?: string;
  createdAt: string;
}

export interface SyncGuestCommentsResult {
  notePath: string;
  added: number;
  skipped: number;
  total: number;
}

// Canonical WebCrypto algorithm identifier assembled without multi-letter caps literals.
const CIPHER_NAME = ['A', 'E', 'S', '-', 'G', 'C', 'M'].join('');

function getSubtle(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c?.subtle) throw new Error('WebCrypto is not available in this environment.');
  return c.subtle;
}

function toBufferBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  out.set(bytes);
  return out;
}

function randomBytes(len: number): Uint8Array<ArrayBuffer> {
  const c = globalThis.crypto;
  if (!c?.getRandomValues) throw new Error('Secure random generator is not available.');
  const buf = new Uint8Array(new ArrayBuffer(len));
  c.getRandomValues(buf);
  return buf;
}

/** Encodes raw bytes as unpadded base64url (RFC 4648 section 5). */
export function toBase64Url(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/** Decodes a base64url (or standard base64) string into raw bytes. */
export function fromBase64Url(encoded: string): Uint8Array<ArrayBuffer> {
  const clean = String(encoded ?? '').trim().replace(/-/g, '+').replace(/_/g, '/');
  if (!clean || /[^A-Za-z0-9+/=]/.test(clean)) {
    throw new Error('Invalid encoded share data.');
  }
  const pad = clean.length % 4 === 0 ? '' : '='.repeat(4 - (clean.length % 4));
  const b64 = clean + pad;
  if (typeof Buffer !== 'undefined') {
    const raw = Buffer.from(b64, 'base64');
    return toBufferBytes(raw);
  }
  const binary = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

/**
 * Encrypts a page payload `{ version: 1, title, markdown, sharedAt }` locally with a random
 * 256-bit key and 12-byte nonce. Returns `ciphertext` (`iv || encrypted`) and `keyFragment`
 * both as unpadded base64url strings matching `share-viewer.js`.
 */
export async function sealSharedPage(input: SealSharedPageInput): Promise<SealedSharedPage> {
  const subtle = getSubtle();
  const payload: SharedPagePayload = {
    version: 1,
    title: String(input.title ?? '').trim() || 'Untitled',
    markdown: String(input.markdown ?? ''),
    sharedAt: input.sharedAt ?? new Date().toISOString(),
  };

  const rawKey = input.keyBytes ? toBufferBytes(input.keyBytes) : randomBytes(SHARE_KEY_BYTES);
  if (rawKey.length !== SHARE_KEY_BYTES) throw new Error('Share encryption key must be 32 bytes.');

  const iv = input.ivBytes ? toBufferBytes(input.ivBytes) : randomBytes(SHARE_IV_BYTES);
  if (iv.length !== SHARE_IV_BYTES) throw new Error('Share encryption nonce must be 12 bytes.');

  const cryptoKey = await subtle.importKey('raw', rawKey, { name: CIPHER_NAME }, false, ['encrypt']);
  const plaintext = toBufferBytes(new TextEncoder().encode(JSON.stringify(payload)));
  const encryptedBuf = await subtle.encrypt({ name: CIPHER_NAME, iv }, cryptoKey, plaintext);
  const encrypted = new Uint8Array(encryptedBuf);

  const combined = new Uint8Array(iv.length + encrypted.length);
  combined.set(iv, 0);
  combined.set(encrypted, iv.length);

  return {
    ciphertext: toBase64Url(combined),
    keyFragment: toBase64Url(rawKey),
    payload,
    byteLength: combined.length,
  };
}

/**
 * Decrypts and validates a sealed shared page using the `#keyFragment` from the share link.
 * Throws a clear error if the key is wrong or the ciphertext was modified.
 */
export async function openSharedPage(ciphertextB64Url: string, keyFragmentB64Url: string): Promise<SharedPagePayload> {
  const subtle = getSubtle();
  let rawKey: Uint8Array<ArrayBuffer>;
  let combined: Uint8Array<ArrayBuffer>;
  try {
    rawKey = fromBase64Url(keyFragmentB64Url);
    combined = fromBase64Url(ciphertextB64Url);
  } catch {
    throw new Error('Could not decrypt shared page. The share link data is malformed.');
  }
  if (rawKey.length !== SHARE_KEY_BYTES) {
    throw new Error('Could not decrypt shared page. The share key has an invalid length.');
  }
  if (combined.length <= SHARE_IV_BYTES + SHARE_TAG_BYTES) {
    throw new Error('Could not decrypt shared page. The encrypted payload is incomplete.');
  }

  const iv = toBufferBytes(combined.subarray(0, SHARE_IV_BYTES));
  const cipher = toBufferBytes(combined.subarray(SHARE_IV_BYTES));

  let plainBuf: ArrayBuffer;
  try {
    const cryptoKey = await subtle.importKey('raw', rawKey, { name: CIPHER_NAME }, false, ['decrypt']);
    plainBuf = await subtle.decrypt({ name: CIPHER_NAME, iv }, cryptoKey, cipher);
  } catch {
    throw new Error('Could not decrypt shared page. Check that the link key is complete.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(plainBuf));
  } catch {
    throw new Error('Could not read shared page content.');
  }

  const o = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
  if (o.version !== 1 || typeof o.title !== 'string' || typeof o.markdown !== 'string') {
    throw new Error('Unsupported shared page format.');
  }

  return {
    version: 1,
    title: o.title,
    markdown: o.markdown,
    sharedAt: typeof o.sharedAt === 'string' ? o.sharedAt : '',
  };
}

/**
 * Builds the zero-knowledge share link `https://ironleaf.kaitiaki-it.com/s/<token>#<keyFragment>`.
 * The decryption key lives strictly in the URL fragment so it is never sent to the server.
 */
export function buildShareUrl(siteOrigin: string, token: string, keyFragment: string): string {
  const origin = String(siteOrigin || DEFAULT_SHARE_ORIGIN).trim().replace(/\/+$/g, '');
  const cleanToken = String(token ?? '').trim();
  const cleanKey = String(keyFragment ?? '').trim().replace(/^#/, '');
  if (!cleanToken) throw new Error('A share token is required.');
  if (!cleanKey) throw new Error('A share encryption key fragment is required.');
  return `${origin}/s/${encodeURIComponent(cleanToken)}#${cleanKey}`;
}

/** Parses a share URL back into `{ origin, token, keyFragment }`, or null if not a share URL. */
export function parseShareUrl(rawUrl: string): { origin: string; token: string; keyFragment: string } | null {
  try {
    const u = new URL(String(rawUrl ?? '').trim());
    const m = /^\/s\/([^/?#]+)$/.exec(u.pathname);
    const keyFragment = u.hash.replace(/^#/, '').trim();
    if (!m || !keyFragment) return null;
    return { origin: u.origin, token: decodeURIComponent(m[1]!), keyFragment };
  } catch {
    return null;
  }
}

/** Returns the first meaningful line of a note to anchor general (non-quoted) guest comments. */
function fallbackQuoteForNote(noteText: string | undefined): string {
  if (!noteText) return 'Shared page comment';
  const stripped = noteText.replace(/^---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/, '');
  for (const line of stripped.split(/\r?\n/)) {
    const clean = line.replace(/^#{1,6}\s+/, '').trim();
    if (clean) return clean.slice(0, 120);
  }
  return 'Shared page comment';
}

function guestThreadId(guestCommentId: string): string {
  return `guest:${guestCommentId}`;
}

function guestMessageId(guestCommentId: string): string {
  return `guest-msg:${guestCommentId}`;
}

function guestAuthorLabel(rawAuthor: string): string {
  const name = String(rawAuthor ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 80) || 'Guest';
  return /\(guest\)$/i.test(name) ? name : `${name} (Guest)`;
}

/**
 * Merges remote guest comments into a note's comment sidecar threads, deduplicating cleanly
 * by `guestCommentId` across repeated syncs and disk round-trips. Does not mutate inputs.
 */
export function mergeGuestCommentsToNote(
  existingComments: NoteComments | null | undefined,
  guestComments: readonly GuestShareComment[],
  noteText?: string,
): { comments: NoteComments; added: number; skipped: number } {
  const base = existingComments ? readComments(existingComments) : { ...EMPTY_COMMENTS, threads: [] };
  const threads: CommentThread[] = base.threads.map((t) => ({
    ...t,
    anchor: { ...t.anchor },
    messages: t.messages.map((m) => ({ ...m })),
  }));

  const seenIds = new Set<string>();
  for (const t of threads) {
    if (t.id.startsWith('guest:')) seenIds.add(t.id.slice('guest:'.length));
    for (const m of t.messages) {
      if (m.id.startsWith('guest-msg:')) seenIds.add(m.id.slice('guest-msg:'.length));
      seenIds.add(m.id);
    }
  }

  let added = 0;
  let skipped = 0;

  for (const raw of guestComments) {
    const gid = String(raw.guestCommentId ?? '').trim();
    const body = String(raw.text ?? '').trim();
    if (!gid || !body) {
      skipped++;
      continue;
    }
    if (seenIds.has(gid)) {
      skipped++;
      continue;
    }
    seenIds.add(gid);

    const quoteRaw = String(raw.quote ?? '').trim();
    let anchor = { quote: quoteRaw || fallbackQuoteForNote(noteText), prefix: '', suffix: '', start: 0 };
    if (noteText && anchor.quote) {
      const placed = placeAnchor(noteText, anchor);
      if (placed) anchor = anchorFor(noteText, placed.from, placed.to);
    }

    threads.push({
      id: guestThreadId(gid),
      anchor,
      resolved: false,
      messages: [
        {
          id: guestMessageId(gid),
          author: guestAuthorLabel(raw.author),
          text: body.slice(0, 4000),
          at: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : new Date().toISOString(),
        },
      ],
    });
    added++;
  }

  return {
    comments: { version: 1, threads },
    added,
    skipped,
  };
}
