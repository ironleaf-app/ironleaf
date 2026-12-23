// SPDX-License-Identifier: AGPL-3.0-or-later
// Zero-Knowledge Share Link Dialog:
//   - Encrypts the note locally before upload (key stays in the URL `#fragment`)
//   - Guest comments toggle, Expiry (7 / 30 / 90 days), optional Passcode
//   - Copy link, Manage & Revoke active links, and Sync guest comments into the note
//   - Clear paid-only (`402 share_requires_paid_plan`) & sign-in guidance

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { isPrivatePath } from '../../../shared/private';
import {
  SHARE_ERROR_CODES,
  SHARE_EXPIRY_OPTIONS,
  type CreateShareInput,
  type CreateShareResult,
  type ShareExpiryDays,
  type ShareLinkRecord,
  type SyncGuestCommentsResult,
} from '../../../shared/share-link';
import { errorMessage } from '../lib/errors';
import * as A from '../state/actions';
import { loadComments } from '../state/comments';
import { toast } from '../state/store';
import { Icon } from './Icon';

interface SharesBridge {
  create(input: CreateShareInput): Promise<CreateShareResult>;
  list(notePath?: string): Promise<ShareLinkRecord[]>;
  revoke(idOrToken: string): Promise<{ ok: boolean; id?: string; token: string }>;
  syncComments(input: { id?: string; token: string; notePath: string }): Promise<SyncGuestCommentsResult>;
}

function getSharesBridge(): SharesBridge | null {
  const nv = typeof window !== 'undefined' ? (window as unknown as { nv?: { shares?: SharesBridge } }).nv : undefined;
  return nv?.shares && typeof nv.shares.create === 'function' ? nv.shares : null;
}

function formatExpiry(iso: string): string {
  if (!iso) return 'No expiry';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Active';
  return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
}

function classifyShareError(err: unknown): { kind: 'paid' | 'signin' | 'generic'; text: string } {
  const raw = errorMessage(err);
  const code = err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code ?? '') : '';
  if (
    code === SHARE_ERROR_CODES.requiresPaidPlan ||
    raw.includes(SHARE_ERROR_CODES.requiresPaidPlan) ||
    /paid.*plan/i.test(raw)
  ) {
    return {
      kind: 'paid',
      text: 'Encrypted share links require a paid Ironleaf plan. Upgrade in Account and plan to create shareable links.',
    };
  }
  if (code === SHARE_ERROR_CODES.commentsRequirePlus || raw.includes(SHARE_ERROR_CODES.commentsRequirePlus)) {
    return {
      kind: 'paid',
      text: 'Guest comments require Ironleaf Plus, Pro, or Teams. Turn off guest comments or upgrade your plan.',
    };
  }
  if (code === SHARE_ERROR_CODES.limitReached || raw.includes(SHARE_ERROR_CODES.limitReached)) {
    return {
      kind: 'paid',
      text: 'Your active share link limit has been reached. Revoke an older link or upgrade to Plus for unlimited links.',
    };
  }
  if (code === SHARE_ERROR_CODES.notSignedIn || raw.includes(SHARE_ERROR_CODES.notSignedIn) || /sign in/i.test(raw)) {
    return {
      kind: 'signin',
      text: 'Sign in to your Ironleaf Cloud account to create and manage encrypted share links.',
    };
  }
  return { kind: 'generic', text: raw };
}

export interface ShareLinkDialogProps {
  path: string;
  title: string;
  markdown: string;
  onClose(): void;
}

export function ShareLinkDialog({ path, title, markdown, onClose }: ShareLinkDialogProps) {
  const [allowComments, setAllowComments] = useState(true);
  const [expiryDays, setExpiryDays] = useState<ShareExpiryDays>(30);
  const [passcode, setPasscode] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [links, setLinks] = useState<ShareLinkRecord[]>([]);
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [syncingToken, setSyncingToken] = useState<string | null>(null);
  const [revokingToken, setRevokingToken] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: 'paid' | 'signin' | 'generic'; text: string } | null>(null);

  const isPrivate = isPrivatePath(path);

  const refreshLinks = useCallback(async () => {
    const bridge = getSharesBridge();
    if (!bridge || isPrivate) {
      setLoadingList(false);
      return;
    }
    setLoadingList(true);
    try {
      const list = await bridge.list(path);
      setLinks(list.filter((item) => !item.revokedAt));
      setBanner(null);
    } catch (err) {
      setBanner(classifyShareError(err));
    } finally {
      setLoadingList(false);
    }
  }, [path, isPrivate]);

  useEffect(() => {
    void refreshLinks();
  }, [refreshLinks]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const copyLink = async (url: string, tag: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(tag);
      toast('Encrypted share link copied.');
      setTimeout(() => setCopiedToken((cur) => (cur === tag ? null : cur)), 2000);
    } catch {
      toast('Could not copy to the clipboard.');
    }
  };

  const handleCreate = async () => {
    const bridge = getSharesBridge();
    if (!bridge) {
      setBanner({ kind: 'generic', text: 'Encrypted share links are not available in this window.' });
      return;
    }
    if (isPrivate) {
      setBanner({ kind: 'generic', text: 'Private notes stay encrypted on this PC and cannot be shared by link.' });
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      const res = await bridge.create({
        notePath: path,
        title,
        markdown,
        allowComments,
        expiryDays,
        ...(passcode.trim() ? { passcode: passcode.trim() } : {}),
      });
      setCreatedUrl(res.url);
      setPasscode('');
      setLinks((prev) => [res.share, ...prev.filter((item) => item.token !== res.share.token)]);
      toast('Encrypted share link created.');
    } catch (err) {
      setBanner(classifyShareError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (item: ShareLinkRecord) => {
    const bridge = getSharesBridge();
    if (!bridge) return;
    const key = item.id || item.token;
    setRevokingToken(key);
    setBanner(null);
    try {
      await bridge.revoke(key);
      setLinks((prev) => prev.filter((x) => (x.id || x.token) !== key));
      if (createdUrl && createdUrl.includes(`/s/${encodeURIComponent(item.token)}#`)) {
        setCreatedUrl(null);
      }
      toast('Share link revoked.');
    } catch (err) {
      setBanner(classifyShareError(err));
    } finally {
      setRevokingToken(null);
    }
  };

  const handleSyncComments = async (item: ShareLinkRecord) => {
    const bridge = getSharesBridge();
    if (!bridge) return;
    const key = item.id || item.token;
    setSyncingToken(key);
    setBanner(null);
    try {
      const res = await bridge.syncComments({ id: item.id, token: item.token, notePath: path });
      await loadComments(path);
      if (res.added > 0) {
        toast(`Imported ${res.added} guest ${res.added === 1 ? 'comment' : 'comments'} into this note.`);
      } else {
        toast('No new guest comments to import.');
      }
    } catch (err) {
      setBanner(classifyShareError(err));
    } finally {
      setSyncingToken(null);
    }
  };

  const openAccountSettings = () => {
    onClose();
    A.openSettings('account');
  };

  return createPortal(
    <div className="p5-share-backdrop">
      <button type="button" className="p5-share-backdrop-dismiss" aria-label="Close share dialog" onClick={onClose} />
      <div className="p5-share-dialog" role="dialog" aria-modal="true" aria-labelledby="p5-share-title">
        <header className="p5-share-head">
          <div className="p5-share-head-copy">
            <h2 id="p5-share-title">
              <Icon name="lock" size={16} />
              <span>Share encrypted link</span>
            </h2>
            <p className="p5-share-sub">
              Encrypted on this PC before upload. The decryption key stays in the link fragment and is never sent to the server.
            </p>
          </div>
          <button type="button" className="iconbtn" aria-label="Close" onClick={onClose}>
            <Icon name="close" size={15} />
          </button>
        </header>

        {isPrivate ? (
          <div className="p5-share-banner is-warn" role="alert">
            <Icon name="lock" size={15} />
            <span>Private notes stay encrypted on this PC and cannot be shared by link.</span>
          </div>
        ) : (
          <>
            {banner && (
              <div className={`p5-share-banner${banner.kind === 'generic' ? ' is-error' : ' is-warn'}`} role="alert">
                <Icon name={banner.kind === 'paid' || banner.kind === 'signin' ? 'info' : 'warning'} size={15} />
                <span className="p5-share-banner-text">{banner.text}</span>
                {(banner.kind === 'paid' || banner.kind === 'signin') && (
                  <button type="button" className="btn small pri" onClick={openAccountSettings}>
                    {banner.kind === 'paid' ? 'View plans' : 'Sign in'}
                  </button>
                )}
              </div>
            )}

            <section className="p5-share-form" aria-label="Create share link">
              <div className="p5-share-row">
                <label className="p5-share-check">
                  <input
                    type="checkbox"
                    checked={allowComments}
                    onChange={(e) => setAllowComments(e.target.checked)}
                    disabled={busy}
                  />
                  <span>Allow guest comments</span>
                </label>

                <label className="p5-share-field">
                  <span className="lbl">Expires after</span>
                  <select
                    className="select"
                    value={expiryDays}
                    onChange={(e) => setExpiryDays(Number(e.target.value) as ShareExpiryDays)}
                    disabled={busy}
                  >
                    {SHARE_EXPIRY_OPTIONS.map((days) => (
                      <option key={days} value={days}>
                        {days} days
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="p5-share-row">
                <label className="p5-share-field is-grow">
                  <span className="lbl">Optional passcode</span>
                  <input
                    type="password"
                    className="input"
                    value={passcode}
                    placeholder="Leave blank for link-only access"
                    autoComplete="new-password"
                    onChange={(e) => setPasscode(e.target.value)}
                    disabled={busy}
                  />
                </label>

                <button type="button" className="btn pri p5-share-create-btn" disabled={busy} onClick={() => void handleCreate()}>
                  <Icon name="link" size={14} />
                  <span>{busy ? 'Encrypting…' : 'Create share link'}</span>
                </button>
              </div>
            </section>

            {createdUrl && (
              <div className="p5-share-url-box" role="status">
                <span className="lbl">Ready to share</span>
                <div className="p5-share-url-row">
                  <input
                    type="text"
                    className="input p5-share-url-input"
                    value={createdUrl}
                    readOnly
                    aria-label="Generated encrypted share link"
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <button
                    type="button"
                    className="btn pri small"
                    onClick={() => void copyLink(createdUrl, '__created__')}
                  >
                    <Icon name={copiedToken === '__created__' ? 'check' : 'copy'} size={14} />
                    <span>{copiedToken === '__created__' ? 'Copied' : 'Copy link'}</span>
                  </button>
                </div>
              </div>
            )}

            <section className="p5-share-active" aria-label="Active share links">
              <div className="p5-share-active-head">
                <h3>Active links for this note</h3>
                <span className="tag slate">{links.length}</span>
              </div>

              {loadingList ? (
                <p className="p5-share-empty">Checking active links…</p>
              ) : links.length === 0 ? (
                <p className="p5-share-empty">No active share links for this note yet.</p>
              ) : (
                <ul className="p5-share-list">
                  {links.map((item) => {
                    const key = item.id || item.token;
                    return (
                      <li key={key} className="p5-share-item">
                        <div className="p5-share-item-meta">
                          <span className="p5-share-item-title">{item.title || title}</span>
                          <span className="p5-share-item-details">
                            Expires {formatExpiry(item.expiresAt)}
                            {item.allowComments ? ' · Comments on' : ' · Read only'}
                            {item.hasPasscode ? ' · Passcode' : ''}
                            {typeof item.viewCount === 'number' && item.viewCount > 0
                              ? ` · ${item.viewCount} ${item.viewCount === 1 ? 'view' : 'views'}`
                              : ''}
                          </span>
                        </div>
                        <div className="p5-share-item-actions">
                          {item.url && (
                            <button
                              type="button"
                              className="btn small"
                              onClick={() => void copyLink(item.url!, key)}
                            >
                              <Icon name={copiedToken === key ? 'check' : 'copy'} size={13} />
                              <span>{copiedToken === key ? 'Copied' : 'Copy'}</span>
                            </button>
                          )}
                          {item.allowComments && (
                            <button
                              type="button"
                              className="btn small"
                              disabled={syncingToken === key}
                              onClick={() => void handleSyncComments(item)}
                            >
                              <Icon name="refresh" size={13} />
                              <span>{syncingToken === key ? 'Syncing…' : 'Sync comments'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn small danger-text"
                            disabled={revokingToken === key}
                            onClick={() => void handleRevoke(item)}
                          >
                            <Icon name="trash" size={13} />
                            <span>{revokingToken === key ? 'Revoking…' : 'Revoke'}</span>
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
