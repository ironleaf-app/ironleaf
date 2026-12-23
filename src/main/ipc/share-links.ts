// SPDX-License-Identifier: AGPL-3.0-or-later
// Modular main-process IPC registrar for Zero-Knowledge Share Links (`shares:create`, `shares:list`,
// `shares:revoke`, `shares:syncComments`).
// Wire-compatible with Ironleaf Cloud `/api/v1/shares` (`ironleaf-cloud/src/shares/routes.ts`)
// and `neuralvault-site/public/js/share-viewer.js`:
//   - Encrypts page payloads locally (AES-256-GCM) before upload
//   - Keeps the decryption key strictly in the URL `#fragment` (never transmitted to the server)
//   - Enforces paid-only (`402 share_requires_paid_plan`), Plus comments (`403 share_comments_require_plus`),
//     Standard link cap (`403 share_limit_reached`), sign-in guards, and refuses Private notes.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import type { NoteComments } from '../../shared/comments';
import { isPrivatePath } from '../../shared/private';
import { shareBody } from '../../shared/share';
import {
  buildShareUrl,
  DEFAULT_SHARE_ORIGIN,
  mergeGuestCommentsToNote,
  openSharedPage,
  sealSharedPage,
  SHARE_ERROR_CODES,
  SHARE_EXPIRY_OPTIONS,
  type CreateShareResult,
  type GuestShareComment,
  type ShareExpiryDays,
  type ShareLinkRecord,
  type SyncGuestCommentsResult,
} from '../../shared/share-link';
import type { IpcHandle } from './omni';

export class ShareLinkError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = 'ShareLinkError';
  }
}

export interface ShareLinksIpcDeps {
  /** Cloud API base URL, e.g. 'https://ironleaf.kaitiaki-it.com/api/v1'. */
  apiBase: () => string;
  /** Public site origin used for constructed share URLs (defaults to https://ironleaf.kaitiaki-it.com). */
  siteOrigin?: () => string;
  /** Returns a current Kaitiaki ID access token if signed in, or null when signed out. */
  getAccessToken: () => Promise<string | null>;
  /** Optional token refresh hook after a 401; returns true if renewed. */
  renewAccessToken?: () => Promise<boolean>;
  /** Reads a vault note's Markdown text. */
  readNote: (relPath: string) => Promise<string | null>;
  /** Reads a note's comment sidecar. */
  readComments: (relPath: string) => Promise<NoteComments>;
  /** Writes a note's updated comment sidecar. */
  writeComments: (relPath: string, data: NoteComments) => Promise<void>;
  /** Optional vault root for persisting local share-key metadata (.neuralvault/share-links.json). */
  vaultRoot?: () => string | null;
  /** Optional fetch implementation (defaults to globalThis.fetch). */
  fetchFn?: typeof fetch;
  /** Optional clock for tests. */
  now?: () => number;
}

interface LocalShareEntry {
  id: string;
  token: string;
  notePath: string;
  title: string;
  keyFragment: string;
  url: string;
  allowComments: boolean;
  hasPasscode: boolean;
  expiresAt: string;
  createdAt: string;
}

function asObj(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

function cleanNoteRel(raw: unknown): string {
  if (typeof raw !== 'string') throw new ShareLinkError('A note path is required.', 400, 'invalid_path');
  const clean = raw.replace(/\\/g, '/').trim();
  if (!clean || clean.length > 600 || clean.includes('\0')) {
    throw new ShareLinkError('Invalid note path.', 400, 'invalid_path');
  }
  if (clean.startsWith('/') || /^[a-z]:/i.test(clean)) {
    throw new ShareLinkError('Note path must be relative to the vault.', 400, 'invalid_path');
  }
  const segs = clean.split('/');
  if (segs.some((s) => !s || s === '.' || s === '..')) {
    throw new ShareLinkError('Note path cannot contain traversal segments.', 400, 'invalid_path');
  }
  const rel = segs.join('/');
  if (isPrivatePath(rel)) {
    throw new ShareLinkError(
      'Private notes stay encrypted on this PC and cannot be shared by link.',
      403,
      SHARE_ERROR_CODES.privateNote,
    );
  }
  return rel;
}

function cleanShareIdOrToken(raw: unknown): string {
  const t = typeof raw === 'string' ? raw.trim() : '';
  if (!t || t.length > 160 || !/^[A-Za-z0-9._-]+$/.test(t)) {
    throw new ShareLinkError('A valid share identifier is required.', 400, 'invalid_token');
  }
  return t;
}

function cleanExpiryDays(raw: unknown): ShareExpiryDays {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if ((SHARE_EXPIRY_OPTIONS as readonly number[]).includes(n)) return n as ShareExpiryDays;
  return 30;
}

function titleFromRel(rel: string): string {
  return (rel.split('/').pop() ?? rel).replace(/\.md$/i, '') || 'Untitled';
}

function siteOriginOf(deps: ShareLinksIpcDeps): string {
  if (deps.siteOrigin) {
    const custom = deps.siteOrigin().trim().replace(/\/+$/g, '');
    if (custom) return custom;
  }
  const base = deps.apiBase().trim().replace(/\/+$/g, '');
  if (/\/api\/v1$/i.test(base)) return base.replace(/\/api\/v1$/i, '');
  return DEFAULT_SHARE_ORIGIN;
}

function localStoreFile(deps: ShareLinksIpcDeps): string | null {
  const root = deps.vaultRoot?.();
  return root ? path.join(path.resolve(root), '.neuralvault', 'share-links.json') : null;
}

async function readLocalIndex(deps: ShareLinksIpcDeps): Promise<LocalShareEntry[]> {
  const file = localStoreFile(deps);
  if (!file) return [];
  try {
    const parsed = JSON.parse(await fsp.readFile(file, 'utf8')) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
      .map((x) => {
        const token = typeof x.token === 'string' ? x.token : '';
        const id = typeof x.id === 'string' && x.id ? x.id : token;
        return {
          id,
          token,
          notePath: typeof x.notePath === 'string' ? x.notePath : '',
          title: typeof x.title === 'string' ? x.title : '',
          keyFragment: typeof x.keyFragment === 'string' ? x.keyFragment : '',
          url: typeof x.url === 'string' ? x.url : '',
          allowComments: x.allowComments === true,
          hasPasscode: x.hasPasscode === true,
          expiresAt: typeof x.expiresAt === 'string' ? x.expiresAt : '',
          createdAt: typeof x.createdAt === 'string' ? x.createdAt : '',
        };
      })
      .filter((x) => Boolean(x.id && x.notePath));
  } catch {
    return [];
  }
}

async function writeLocalIndex(deps: ShareLinksIpcDeps, entries: LocalShareEntry[]): Promise<void> {
  const file = localStoreFile(deps);
  if (!file) return;
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(entries.slice(-200), null, 2), 'utf8');
  await fsp.rename(tmp, file);
}

async function cloudRequest(
  deps: ShareLinksIpcDeps,
  method: string,
  route: string,
  body?: unknown,
  retried = false,
): Promise<unknown> {
  const token = await deps.getAccessToken();
  if (!token) {
    throw new ShareLinkError(
      'Sign in to Ironleaf Cloud to create or manage encrypted share links.',
      401,
      SHARE_ERROR_CODES.notSignedIn,
    );
  }
  const fetchFn = deps.fetchFn ?? globalThis.fetch;
  const base = deps.apiBase().replace(/\/+$/g, '');
  let res: Response;
  try {
    res = await fetchFn(`${base}${route}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/json',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new ShareLinkError('Ironleaf Cloud could not be reached.', 0, 'offline');
  }

  if (res.status === 401 && !retried && deps.renewAccessToken && (await deps.renewAccessToken())) {
    return cloudRequest(deps, method, route, body, true);
  }

  if (res.status === 204) return null;

  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }

  if (!res.ok) {
    const errObj = asObj(parsed);
    const code = typeof errObj.error === 'string' ? errObj.error.slice(0, 80) : '';
    const serverMsg = typeof errObj.message === 'string' ? errObj.message.trim().slice(0, 240) : '';

    if (res.status === 402 || code === SHARE_ERROR_CODES.requiresPaidPlan) {
      throw new ShareLinkError(
        serverMsg || 'Encrypted share links require a paid Ironleaf plan. Upgrade in Settings to unlock sharing.',
        402,
        SHARE_ERROR_CODES.requiresPaidPlan,
      );
    }
    if (code === SHARE_ERROR_CODES.commentsRequirePlus) {
      throw new ShareLinkError(
        serverMsg || 'Guest comments require Ironleaf Plus, Pro, or Teams.',
        403,
        SHARE_ERROR_CODES.commentsRequirePlus,
      );
    }
    if (code === SHARE_ERROR_CODES.limitReached) {
      throw new ShareLinkError(
        serverMsg || 'Your plan’s active share link limit has been reached. Revoke an older link or upgrade to Plus.',
        403,
        SHARE_ERROR_CODES.limitReached,
      );
    }
    if (res.status === 401) {
      throw new ShareLinkError(
        'Your Ironleaf Cloud sign-in has expired. Sign in again in Settings.',
        401,
        SHARE_ERROR_CODES.notSignedIn,
      );
    }
    throw new ShareLinkError(
      serverMsg || `Ironleaf Cloud answered ${res.status}${code ? ` (${code})` : ''}.`,
      res.status,
      code || `http_${res.status}`,
    );
  }

  return parsed;
}

export function registerShareLinksIpc(handle: IpcHandle, deps: ShareLinksIpcDeps): void {
  const nowMs = () => deps.now?.() ?? Date.now();

  handle('shares:create', async (raw: unknown): Promise<CreateShareResult> => {
    const o = asObj(raw);
    const notePath = cleanNoteRel(o.notePath);
    const allowComments = o.allowComments === true;
    const expiresInDays = cleanExpiryDays(o.expiryDays ?? o.expiresInDays);
    const passcode = typeof o.passcode === 'string' ? o.passcode.trim().slice(0, 128) : '';

    const rawMarkdown =
      typeof o.markdown === 'string' ? o.markdown : ((await deps.readNote(notePath)) ?? '');
    // Strip private note embeds/links, secrets, hidden comments, and frontmatter before sealing.
    const cleanMarkdown = shareBody(rawMarkdown);
    const title = (typeof o.title === 'string' && o.title.trim()) || titleFromRel(notePath);
    const sharedAt = new Date(nowMs()).toISOString();
    const expiresAtFallback = new Date(nowMs() + expiresInDays * 86_400_000).toISOString();

    const sealed = await sealSharedPage({
      title,
      markdown: cleanMarkdown,
      sharedAt,
    });

    // Zero-knowledge upload matching ironleaf-cloud `CreateShareBody` (z.strictObject):
    // ONLY ciphertext and link options travel to Cloud; plaintext title/markdown and keyFragment stay local.
    const createdRaw = await cloudRequest(deps, 'POST', '/shares', {
      ciphertext: sealed.ciphertext,
      allowComments,
      expiresInDays,
      ...(passcode ? { passcode } : {}),
    });

    const createdObj = asObj(createdRaw);
    const shareObj = asObj(createdObj.share ?? createdObj);
    const token = cleanShareIdOrToken(shareObj.token ?? createdObj.token ?? shareObj.id);
    const id = typeof shareObj.id === 'string' && shareObj.id.trim() ? shareObj.id.trim() : token;
    const expiresAt = typeof shareObj.expiresAt === 'string' && shareObj.expiresAt ? shareObj.expiresAt : expiresAtFallback;
    const createdAt = typeof shareObj.createdAt === 'string' && shareObj.createdAt ? shareObj.createdAt : sharedAt;
    const url = buildShareUrl(siteOriginOf(deps), token, sealed.keyFragment);

    const record: ShareLinkRecord = {
      id,
      token,
      notePath,
      title,
      url,
      allowComments,
      hasPasscode: Boolean(passcode || shareObj.hasPasscode),
      expiresAt,
      createdAt,
      revokedAt: null,
      viewCount: 0,
      commentCount: 0,
    };

    const existing = await readLocalIndex(deps);
    const nextLocal: LocalShareEntry[] = [
      ...existing.filter((e) => e.id !== id && e.token !== token),
      {
        id,
        token,
        notePath,
        title,
        keyFragment: sealed.keyFragment,
        url,
        allowComments,
        hasPasscode: record.hasPasscode,
        expiresAt,
        createdAt,
      },
    ];
    await writeLocalIndex(deps, nextLocal);

    return { share: record, url, keyFragment: sealed.keyFragment };
  });

  handle('shares:list', async (notePathRaw?: unknown): Promise<ShareLinkRecord[]> => {
    const filterPath =
      typeof notePathRaw === 'string' && notePathRaw.trim() ? cleanNoteRel(notePathRaw) : null;

    const local = await readLocalIndex(deps);
    const localById = new Map(local.map((e) => [e.id, e]));
    const localByToken = new Map(local.map((e) => [e.token, e]));

    const res = await cloudRequest(deps, 'GET', '/shares');
    const resObj = asObj(res);
    const rows = Array.isArray(res) ? res : Array.isArray(resObj.shares) ? resObj.shares : [];

    const records: ShareLinkRecord[] = [];
    for (const item of rows) {
      const r = asObj(item);
      const id = typeof r.id === 'string' ? r.id.trim() : '';
      const rawTok = typeof r.token === 'string' ? r.token.trim() : '';
      if (!id && !rawTok) continue;
      const loc = (id ? localById.get(id) : undefined) ?? (rawTok ? localByToken.get(rawTok) : undefined);
      const token = loc?.token || rawTok || id;
      const notePath = loc?.notePath ?? (typeof r.notePath === 'string' ? r.notePath : '');
      if (filterPath && notePath.toLowerCase() !== filterPath.toLowerCase()) continue;
      if (notePath && isPrivatePath(notePath)) continue;

      records.push({
        id: id || token,
        token,
        notePath,
        title: loc?.title || (typeof r.title === 'string' && r.title ? r.title : titleFromRel(notePath || id || token)),
        ...(loc?.url ? { url: loc.url } : {}),
        allowComments: typeof r.allowComments === 'boolean' ? r.allowComments : (loc?.allowComments ?? false),
        hasPasscode: typeof r.hasPasscode === 'boolean' ? r.hasPasscode : (loc?.hasPasscode ?? false),
        expiresAt: typeof r.expiresAt === 'string' ? r.expiresAt : (loc?.expiresAt ?? ''),
        createdAt: typeof r.createdAt === 'string' ? r.createdAt : (loc?.createdAt ?? ''),
        revokedAt: typeof r.revokedAt === 'string' ? r.revokedAt : null,
        viewCount: typeof r.viewCount === 'number' ? r.viewCount : 0,
        commentCount: typeof r.commentCount === 'number' ? r.commentCount : 0,
      });
    }

    records.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return records;
  });

  handle('shares:revoke', async (idOrTokenRaw: unknown): Promise<{ ok: boolean; id: string; token: string }> => {
    const idOrToken = cleanShareIdOrToken(idOrTokenRaw);
    const existing = await readLocalIndex(deps);
    const loc = existing.find((e) => e.id === idOrToken || e.token === idOrToken);
    const remoteId = loc?.id ?? idOrToken;

    await cloudRequest(deps, 'DELETE', `/shares/${encodeURIComponent(remoteId)}`);
    if (loc) {
      await writeLocalIndex(
        deps,
        existing.filter((e) => e.id !== loc.id && e.token !== loc.token),
      );
    }
    return { ok: true, id: remoteId, token: loc?.token ?? idOrToken };
  });

  handle('shares:syncComments', async (raw: unknown): Promise<SyncGuestCommentsResult> => {
    const o = asObj(raw);
    const idOrToken = cleanShareIdOrToken(o.id ?? o.token);
    const notePath = cleanNoteRel(o.notePath);

    const local = await readLocalIndex(deps);
    const loc = local.find((e) => e.id === idOrToken || e.token === idOrToken);
    const remoteId = loc?.id ?? idOrToken;

    const res = await cloudRequest(deps, 'GET', `/shares/${encodeURIComponent(remoteId)}/comments`);
    const resObj = asObj(res);
    const rows = Array.isArray(res) ? res : Array.isArray(resObj.comments) ? resObj.comments : [];

    const guestComments: GuestShareComment[] = [];
    for (const item of rows) {
      const r = asObj(item);
      const guestCommentId = String(r.guestCommentId ?? r.id ?? '').trim();
      if (!guestCommentId) continue;

      let author =
        typeof r.authorName === 'string' && r.authorName.trim()
          ? r.authorName
          : typeof r.author === 'string' && r.author.trim()
            ? r.author
            : typeof r.guestName === 'string' && r.guestName.trim()
              ? r.guestName
              : 'Guest';
      let text = typeof r.body === 'string' ? r.body : typeof r.text === 'string' ? r.text : '';
      const quote = typeof r.quote === 'string' && r.quote.trim() ? r.quote : undefined;

      // Support end-to-end encrypted guest comments if Cloud returns ciphertext sealed with the share key.
      if (!text && typeof r.ciphertext === 'string' && loc?.keyFragment) {
        try {
          const opened = await openSharedPage(r.ciphertext, loc.keyFragment);
          text = opened.markdown;
          if (!author || author === 'Guest') author = opened.title || 'Guest';
        } catch {
          continue;
        }
      }

      if (!text.trim()) continue;
      guestComments.push({
        guestCommentId,
        shareToken: loc?.token ?? idOrToken,
        author,
        text,
        ...(quote ? { quote } : {}),
        createdAt: typeof r.createdAt === 'string' && r.createdAt ? r.createdAt : new Date(nowMs()).toISOString(),
      });
    }

    const existing = await deps.readComments(notePath);
    const noteText = (await deps.readNote(notePath)) ?? undefined;
    const merged = mergeGuestCommentsToNote(existing, guestComments, noteText);

    if (merged.added > 0) {
      await deps.writeComments(notePath, merged.comments);
    }

    return {
      notePath,
      added: merged.added,
      skipped: merged.skipped,
      total: merged.comments.threads.length,
    };
  });
}
