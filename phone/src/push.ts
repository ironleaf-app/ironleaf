// SPDX-License-Identifier: AGPL-3.0-or-later
// Paid-only Web Push opt-in helpers for Ironleaf Phone:
//   - GET    /api/v1/notifications/push-key  -> 200 { publicKey } | 204 unconfigured
//   - POST   /api/v1/push/subscriptions      -> { platform: 'web', endpoint, p256dh, auth, deviceId? }
//   - DELETE /api/v1/push/subscriptions/:id  -> 204

import { SyncHttpError } from '../../src/main/sync/protocol';
import { fromBase64Flex, toBase64Url } from './sync/bytes';

export interface PushSubscriptionPayload {
  platform: 'web';
  endpoint: string;
  p256dh: string;
  auth: string;
  deviceId?: string;
}

export interface StoredPushRecord {
  id: string;
  endpoint: string;
}

export interface PushApi {
  getPublicKey(): Promise<string | null>;
  registerSubscription(payload: PushSubscriptionPayload): Promise<StoredPushRecord>;
  deleteSubscription(id: string): Promise<void>;
}

export interface PushSubscriptionLike {
  endpoint: string;
  toJSON?: () => { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  getKey?: (name: 'p256dh' | 'auth') => ArrayBuffer | null;
  unsubscribe(): Promise<boolean>;
}

export interface PushRegistrationLike {
  pushManager: {
    getSubscription(): Promise<PushSubscriptionLike | null>;
    subscribe(opts: { userVisibleOnly: boolean; applicationServerKey: Uint8Array<ArrayBuffer> }): Promise<PushSubscriptionLike>;
  };
}

/** Converts a base64url VAPID public key string into a Uint8Array suitable for PushManager.subscribe. */
export function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  return fromBase64Flex(base64Url);
}

/** Extracts `{ endpoint, p256dh, auth }` in base64url form from a browser PushSubscription. */
export function extractSubscriptionKeys(sub: PushSubscriptionLike): { endpoint: string; p256dh: string; auth: string } {
  const json = typeof sub.toJSON === 'function' ? sub.toJSON() : undefined;
  let p256dh = json?.keys?.p256dh ?? '';
  let auth = json?.keys?.auth ?? '';
  if (!p256dh && typeof sub.getKey === 'function') {
    const raw = sub.getKey('p256dh');
    if (raw) p256dh = toBase64Url(new Uint8Array(raw));
  }
  if (!auth && typeof sub.getKey === 'function') {
    const raw = sub.getKey('auth');
    if (raw) auth = toBase64Url(new Uint8Array(raw));
  }
  const endpoint = (json?.endpoint || sub.endpoint || '').trim();
  if (!endpoint) throw new Error('This browser couldn’t set alerts up. Try again.');
  return { endpoint, p256dh, auth };
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof PushManager !== 'undefined' &&
    typeof Notification !== 'undefined'
  );
}

export class HttpPushClient implements PushApi {
  constructor(
    private readonly apiBase: string,
    private readonly token: () => Promise<string | null>,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  private async authHeader(): Promise<string> {
    const tok = await this.token();
    if (!tok) throw new SyncHttpError(401, 'signed-out', 'Sign in to enable alerts.');
    return `Bearer ${tok}`;
  }

  async getPublicKey(): Promise<string | null> {
    const authorization = await this.authHeader();
    const res = await this.fetchFn(`${this.apiBase.replace(/\/$/, '')}/notifications/push-key`, {
      method: 'GET',
      headers: { authorization, accept: 'application/json' },
      credentials: 'omit',
      cache: 'no-store',
    });
    if (res.status === 204) return null;
    if (!res.ok) {
      let code = 'error';
      try {
        const j = (await res.json()) as { error?: string };
        if (typeof j?.error === 'string') code = j.error;
      } catch {}
      throw new SyncHttpError(res.status, code);
    }
    const body = (await res.json()) as { publicKey?: unknown };
    return typeof body.publicKey === 'string' && body.publicKey.trim() ? body.publicKey.trim() : null;
  }

  async registerSubscription(payload: PushSubscriptionPayload): Promise<StoredPushRecord> {
    const authorization = await this.authHeader();
    const res = await this.fetchFn(`${this.apiBase.replace(/\/$/, '')}/push/subscriptions`, {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(payload),
      credentials: 'omit',
      cache: 'no-store',
    });
    if (!res.ok) {
      let code = 'error';
      try {
        const j = (await res.json()) as { error?: string };
        if (typeof j?.error === 'string') code = j.error;
      } catch {}
      throw new SyncHttpError(res.status, code);
    }
    const data = (await res.json()) as { id: string; endpoint: string };
    return { id: data.id, endpoint: data.endpoint };
  }

  async deleteSubscription(id: string): Promise<void> {
    const authorization = await this.authHeader();
    const res = await this.fetchFn(`${this.apiBase.replace(/\/$/, '')}/push/subscriptions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { authorization },
      credentials: 'omit',
      cache: 'no-store',
    });
    if (!res.ok && res.status !== 404) {
      throw new SyncHttpError(res.status, 'error');
    }
  }
}

/** Requests notification permission, subscribes via sw.js PushManager, and registers with Ironleaf Cloud. */
export async function enableWebPush(opts: {
  publicKey: string;
  api: PushApi;
  deviceId?: string;
  getRegistration?: () => Promise<PushRegistrationLike>;
  requestPermission?: () => Promise<NotificationPermission>;
}): Promise<StoredPushRecord> {
  const reqPerm =
    opts.requestPermission ??
    (async () => {
      if (typeof Notification === 'undefined') throw new Error('This browser can’t show alerts.');
      if (Notification.permission === 'granted') return 'granted';
      return Notification.requestPermission();
    });

  const permission = await reqPerm();
  if (permission !== 'granted') {
    throw new Error('Alerts are blocked for Ironleaf. Allow them in the phone’s settings, then turn this on again.');
  }

  const getReg =
    opts.getRegistration ??
    (async () => {
      if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
        throw new Error('This browser can’t keep alerts coming. Add Ironleaf to your home screen, then try again.');
      }
      const existing = await navigator.serviceWorker.getRegistration('./');
      if (existing) return existing as unknown as PushRegistrationLike;
      await navigator.serviceWorker.register('./sw.js', { scope: './' });
      return (await navigator.serviceWorker.ready) as unknown as PushRegistrationLike;
    });

  const registration = await getReg();
  let sub = await registration.pushManager.getSubscription();
  if (!sub) {
    sub = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(opts.publicKey),
    });
  }
  const keys = extractSubscriptionKeys(sub);
  return opts.api.registerSubscription({
    platform: 'web',
    endpoint: keys.endpoint,
    p256dh: keys.p256dh,
    auth: keys.auth,
    ...(opts.deviceId ? { deviceId: opts.deviceId } : {}),
  });
}

/** Unsubscribes the local PushManager subscription and deletes the subscription record on Cloud. */
export async function disableWebPush(opts: {
  api: PushApi;
  storedId?: string | null;
  getRegistration?: () => Promise<PushRegistrationLike | null>;
}): Promise<void> {
  const getReg =
    opts.getRegistration ??
    (async () => {
      if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
      return ((await navigator.serviceWorker.getRegistration('./')) ?? null) as unknown as PushRegistrationLike | null;
    });
  try {
    const reg = await getReg();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) await sub.unsubscribe();
  } catch {}
  if (opts.storedId) {
    await opts.api.deleteSubscription(opts.storedId).catch(() => {});
  }
}
