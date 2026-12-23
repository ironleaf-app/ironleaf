// SPDX-License-Identifier: AGPL-3.0-or-later
// Runtime bridge between Ironleaf Phone PWA (`phone/src/*`) and the native Capacitor 7
// iOS & Android wrapper (`mobile/`). Zero build-time dependency on `@capacitor/*` packages:
// detects `window.Capacitor` at runtime and provides safe browser PWA fallbacks so the
// web build and Node unit tests work identically with zero native packages installed.

import type { Controller } from './controller';

export type NativePlatform = 'ios' | 'android' | 'web';

export interface CapacitorPluginListenerHandle {
  remove(): Promise<void> | void;
}

export interface CapacitorAppPlugin {
  addListener(
    eventName: 'appStateChange',
    cb: (state: { isActive: boolean }) => void,
  ): Promise<CapacitorPluginListenerHandle> | CapacitorPluginListenerHandle;
  addListener(
    eventName: 'appUrlOpen',
    cb: (data: { url: string }) => void,
  ): Promise<CapacitorPluginListenerHandle> | CapacitorPluginListenerHandle;
  getLaunchUrl?(): Promise<{ url?: string } | undefined>;
}

export interface CapacitorKeepAwakePlugin {
  keepAwake(): Promise<void>;
  allowSleep(): Promise<void>;
}

export interface CapacitorBiometricPlugin {
  isAvailable?(): Promise<{ isAvailable: boolean; biometryType?: number | string }>;
  checkBiometry?(): Promise<{ isAvailable: boolean; biometryType?: number | string }>;
  verifyIdentity?(opts: { reason: string; title?: string; subtitle?: string; useFallback?: boolean }): Promise<void>;
  authenticate?(opts: { reason: string; allowDeviceCredential?: boolean }): Promise<void>;
}

export interface CapacitorSendIntentPlugin {
  checkSendIntentReceived?(): Promise<RawShareIntent | null | undefined>;
  finish?(): Promise<void>;
}

export interface CapacitorPushPlugin {
  requestPermissions(): Promise<{ receive: 'granted' | 'denied' | 'prompt' }>;
  register(): Promise<void>;
  addListener(
    eventName: 'registration',
    cb: (token: { value: string }) => void,
  ): Promise<CapacitorPluginListenerHandle> | CapacitorPluginListenerHandle;
  addListener(
    eventName: 'registrationError',
    cb: (err: { error: string }) => void,
  ): Promise<CapacitorPluginListenerHandle> | CapacitorPluginListenerHandle;
  addListener(
    eventName: 'pushNotificationReceived',
    cb: (notification: NativePushNotification) => void,
  ): Promise<CapacitorPluginListenerHandle> | CapacitorPluginListenerHandle;
  addListener(
    eventName: 'pushNotificationActionPerformed',
    cb: (event: { notification: NativePushNotification; actionId?: string }) => void,
  ): Promise<CapacitorPluginListenerHandle> | CapacitorPluginListenerHandle;
}

export interface CapacitorForegroundAudioPlugin {
  startForegroundService?(opts: { title: string; body: string; channelId?: string }): Promise<void>;
  stopForegroundService?(): Promise<void>;
  setAudioCategory?(opts: { category: 'playAndRecord' | 'ambient'; mixWithOthers?: boolean }): Promise<void>;
}

export interface CapacitorRuntimeLike {
  isNativePlatform?(): boolean;
  getPlatform?(): string;
  Plugins?: {
    App?: CapacitorAppPlugin;
    KeepAwake?: CapacitorKeepAwakePlugin;
    NativeBiometric?: CapacitorBiometricPlugin;
    BiometricAuth?: CapacitorBiometricPlugin;
    SendIntent?: CapacitorSendIntentPlugin;
    PushNotifications?: CapacitorPushPlugin;
    ForegroundService?: CapacitorForegroundAudioPlugin;
    AudioSession?: CapacitorForegroundAudioPlugin;
  };
}

export interface NativeWindowLike {
  Capacitor?: CapacitorRuntimeLike;
  navigator?: {
    wakeLock?: {
      request(type: 'screen'): Promise<{ release(): Promise<void> }>;
    };
  };
  location?: { href?: string; search?: string; hash?: string };
  localStorage?: { getItem(k: string): string | null; setItem(k: string, v: string): void };
  addEventListener?(type: string, cb: EventListener): void;
  removeEventListener?(type: string, cb: EventListener): void;
  dispatchEvent?(ev: Event): boolean;
  document?: Document;
}

export interface RawShareIntent {
  title?: string;
  description?: string;
  text?: string;
  url?: string;
  type?: string;
  additionalItems?: { title?: string; description?: string; url?: string; type?: string }[];
}

export interface IncomingSharePayload {
  title?: string;
  text: string;
  url?: string;
  files: { name: string; mime?: string; uri: string }[];
}

export type DeepLinkAction =
  | { kind: 'capture'; title?: string; text: string; url?: string }
  | { kind: 'note'; path: string }
  | { kind: 'channel'; channelId: string }
  | { kind: 'record'; title?: string }
  | { kind: 'tasks' };

export interface NativePushNotification {
  id?: string;
  title?: string;
  body?: string;
  data?: Record<string, unknown>;
}

export interface WakeLockHandle {
  active: boolean;
  mode: 'capacitor' | 'wake-lock' | 'noop';
  release(): Promise<void>;
}

export interface BiometricResult {
  ok: boolean;
  mode: 'native' | 'browser-bypass' | 'unavailable' | 'denied';
  error?: string;
}

export interface NativeBridgeHandle {
  platform: NativePlatform;
  native: boolean;
  acquireRecordingWakeLock(title?: string): Promise<WakeLockHandle>;
  verifyBiometricUnlock(reason?: string): Promise<BiometricResult>;
  isBiometricLockEnabled(): boolean;
  setBiometricLockEnabled(enabled: boolean): void;
  handleDeepLink(rawUrl: string): Promise<boolean>;
  handleShareIntent(raw: RawShareIntent): Promise<boolean>;
  registerPush(onToken?: (token: string, platform: NativePlatform) => void): Promise<{ active: boolean; platform: NativePlatform }>;
  destroy(): void;
}

const BIOMETRIC_PREF_KEY = 'il.phone.biometricLock';
const ALLOWED_DEEP_SCHEMES = new Set(['ironleaf:', 'neuralvault:']);

function resolveWindow(win?: NativeWindowLike): NativeWindowLike | undefined {
  if (win) return win;
  return typeof window !== 'undefined' ? (window as unknown as NativeWindowLike) : undefined;
}

/** Returns true only when running inside the Capacitor iOS or Android native shell. */
export function isNativeApp(win?: NativeWindowLike): boolean {
  const cap = resolveWindow(win)?.Capacitor;
  if (!cap) return false;
  if (typeof cap.isNativePlatform === 'function') {
    try {
      return Boolean(cap.isNativePlatform());
    } catch {
      return false;
    }
  }
  const p = cap.getPlatform?.();
  return p === 'ios' || p === 'android';
}

/** Returns `'ios'`, `'android'`, or `'web'` cleanly in every environment. */
export function getNativePlatform(win?: NativeWindowLike): NativePlatform {
  const cap = resolveWindow(win)?.Capacitor;
  const p = cap?.getPlatform?.();
  if (p === 'ios' || p === 'android') return p;
  return 'web';
}

// ── 1. Deep-Link Parser (`ironleaf://capture`, `ironleaf://note/...`, `ironleaf://channel/...`) ──────────────────

function cleanSafeNotePath(raw: string): string | null {
  const norm = raw.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').trim();
  if (!norm || norm.length > 500 || norm.includes('\0')) return null;
  const segs = norm.split('/');
  if (segs.some((s) => !s || s === '.' || s === '..')) return null;
  return segs.join('/');
}

function safeExternalUrl(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
  } catch {}
  return undefined;
}

/**
 * Parses Ironleaf mobile deep links used by iOS/Android Home Screen widgets, shortcuts, and push alerts:
 * - `ironleaf://capture?text=...&title=...&url=...`
 * - `ironleaf://note/<vault-relative-path>` or `ironleaf://note?path=...`
 * - `ironleaf://channel/<channelId>` or `ironleaf://channel?id=...`
 * - `ironleaf://record?title=...`
 * - `ironleaf://tasks`
 */
export function parseDeepLink(rawUrl: string): DeepLinkAction | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (!ALLOWED_DEEP_SCHEMES.has(parsed.protocol.toLowerCase())) return null;

  const host = parsed.hostname.toLowerCase();
  const pathRest = parsed.pathname.replace(/^\/+/, '');
  const decodedRest = (() => {
    try {
      return decodeURIComponent(pathRest);
    } catch {
      return pathRest;
    }
  })();

  if (host === 'capture' || host === 'quick-capture') {
    const title = parsed.searchParams.get('title')?.trim() || undefined;
    const text = (parsed.searchParams.get('text') ?? parsed.searchParams.get('body') ?? decodedRest ?? '').trim();
    const url = safeExternalUrl(parsed.searchParams.get('url'));
    if (!title && !text && !url) return { kind: 'capture', text: '' };
    return { kind: 'capture', ...(title ? { title } : {}), text, ...(url ? { url } : {}) };
  }

  if (host === 'note' || host === 'open') {
    const rawTail = rawUrl.trim().replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '');
    if (/(?:^|[/?&=\\])(?:\.\.|%2e%2e)(?:$|[/?&#\\])/i.test(rawTail) || rawTail.includes('\\')) {
      return null;
    }
    const rawPath = parsed.searchParams.get('path') ?? decodedRest;
    const safePath = cleanSafeNotePath(rawPath);
    if (!safePath) return null;
    return { kind: 'note', path: safePath };
  }

  if (host === 'channel' || host === 'channels') {
    const id = (parsed.searchParams.get('id') ?? parsed.searchParams.get('channelId') ?? decodedRest).trim();
    if (!id || id.length > 128 || /[\s/\\]/.test(id)) return null;
    return { kind: 'channel', channelId: id };
  }

  if (host === 'record' || host === 'meeting') {
    const title = parsed.searchParams.get('title')?.trim() || undefined;
    return { kind: 'record', ...(title ? { title } : {}) };
  }

  if (host === 'tasks') {
    return { kind: 'tasks' };
  }

  return null;
}

// ── 2. Native Share Sheet Payload Normalizer & Formatter ─────────────────────────────────────────────────────────

/** Normalizes raw iOS Share Extension / Android ACTION_SEND payloads into safe Inbox data. */
export function parseIncomingSharePayload(raw: RawShareIntent | null | undefined): IncomingSharePayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 140) : undefined;
  const textCandidate = [raw.text, raw.description]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim())
    .join('\n\n');

  const url = safeExternalUrl(raw.url) ?? (textCandidate && /^https?:\/\/\S+$/i.test(textCandidate) ? safeExternalUrl(textCandidate) : undefined);
  const files: IncomingSharePayload['files'] = [];

  if (raw.url && !url && typeof raw.url === 'string' && raw.url.trim()) {
    const name = raw.url.split(/[\\/]/).pop() || 'shared-file';
    files.push({ name: name.slice(0, 140), ...(raw.type ? { mime: raw.type } : {}), uri: raw.url.trim() });
  }
  for (const extra of raw.additionalItems ?? []) {
    if (!extra?.url) continue;
    const extraUrl = safeExternalUrl(extra.url);
    if (!extraUrl) {
      const name = (extra.title || extra.url.split(/[\\/]/).pop() || 'attachment').slice(0, 140);
      files.push({ name, ...(extra.type ? { mime: extra.type } : {}), uri: extra.url });
    }
  }

  const text = url && textCandidate === url ? '' : textCandidate;
  if (!title && !text && !url && files.length === 0) return null;
  return { ...(title ? { title } : {}), text, ...(url ? { url } : {}), files };
}

/** Formats a normalized Share Sheet payload into clean Markdown ready for `Inbox.md`. */
export function formatSharedInboxMarkdown(payload: IncomingSharePayload): { title?: string; body: string } {
  const parts: string[] = [];
  if (payload.text) parts.push(payload.text);
  if (payload.url) {
    const linkLabel = payload.title || payload.url;
    parts.push(`[${linkLabel}](${payload.url})`);
  }
  if (payload.files.length > 0) {
    parts.push(payload.files.map((f) => `- Shared attachment: ${f.name}`).join('\n'));
  }
  return {
    ...(payload.title ? { title: payload.title } : {}),
    body: parts.join('\n\n') || payload.title || '',
  };
}

// ── 3. Lock-Screen Background Meeting Audio Keep-Alive ───────────────────────────────────────────────────────────

/**
 * Keeps the screen / background audio session alive during long meeting recordings.
 * Uses Capacitor `KeepAwake` + `ForegroundService` / `AudioSession` on native devices,
 * falling back cleanly to browser Screen Wake Lock (`navigator.wakeLock`) or a safe no-op.
 */
export async function acquireRecordingWakeLock(
  opts: { title?: string; win?: NativeWindowLike } = {},
): Promise<WakeLockHandle> {
  const w = resolveWindow(opts.win);
  const plugins = w?.Capacitor?.Plugins;

  if (isNativeApp(w) && plugins) {
    let startedFg = false;
    try {
      await plugins.AudioSession?.setAudioCategory?.({ category: 'playAndRecord', mixWithOthers: false });
    } catch {}
    try {
      await plugins.KeepAwake?.keepAwake();
    } catch {}
    try {
      if (plugins.ForegroundService?.startForegroundService) {
        await plugins.ForegroundService.startForegroundService({
          title: opts.title || 'Ironleaf meeting recording',
          body: 'Recording audio locally. Audio stays end-to-end encrypted.',
          channelId: 'ironleaf-recording',
        });
        startedFg = true;
      }
    } catch {}

    let released = false;
    return {
      active: true,
      mode: 'capacitor',
      async release() {
        if (released) return;
        released = true;
        try {
          await plugins.KeepAwake?.allowSleep();
        } catch {}
        if (startedFg) {
          try {
            await plugins.ForegroundService?.stopForegroundService?.();
          } catch {}
        }
      },
    };
  }

  // Browser PWA fallback: Screen Wake Lock API when supported.
  const wakeLockApi = w?.navigator?.wakeLock;
  if (wakeLockApi && typeof wakeLockApi.request === 'function') {
    try {
      const sentinel = await wakeLockApi.request('screen');
      let released = false;
      return {
        active: true,
        mode: 'wake-lock',
        async release() {
          if (released) return;
          released = true;
          try {
            await sentinel.release();
          } catch {}
        },
      };
    } catch {}
  }

  return {
    active: false,
    mode: 'noop',
    async release() {},
  };
}

// ── 4. Biometric Vault Lock (Face ID / Touch ID / Android Biometric) ─────────────────────────────────────────────

/** Checks whether device biometry is available via Capacitor native biometric plugins. */
export async function isBiometricAvailable(win?: NativeWindowLike): Promise<boolean> {
  const w = resolveWindow(win);
  if (!isNativeApp(w)) return false;
  const plugins = w?.Capacitor?.Plugins;
  const bio = plugins?.NativeBiometric ?? plugins?.BiometricAuth;
  if (!bio) return false;
  try {
    if (typeof bio.isAvailable === 'function') {
      const r = await bio.isAvailable();
      return Boolean(r?.isAvailable);
    }
    if (typeof bio.checkBiometry === 'function') {
      const r = await bio.checkBiometry();
      return Boolean(r?.isAvailable);
    }
  } catch {}
  return false;
}

/** Prompts Face ID / Touch ID / Android Biometric before unlocking the vault key. */
export async function verifyBiometricUnlock(
  reason = 'Unlock your Ironleaf encrypted vault',
  win?: NativeWindowLike,
): Promise<BiometricResult> {
  const w = resolveWindow(win);
  if (!isNativeApp(w)) {
    return { ok: true, mode: 'browser-bypass' };
  }
  const plugins = w?.Capacitor?.Plugins;
  const bio = plugins?.NativeBiometric ?? plugins?.BiometricAuth;
  if (!bio) {
    return { ok: false, mode: 'unavailable', error: 'Biometric authentication plugin is not installed.' };
  }
  try {
    if (typeof bio.verifyIdentity === 'function') {
      await bio.verifyIdentity({
        reason,
        title: 'Unlock Ironleaf',
        subtitle: 'Verify your identity to access local notes',
        useFallback: true,
      });
      return { ok: true, mode: 'native' };
    }
    if (typeof bio.authenticate === 'function') {
      await bio.authenticate({ reason, allowDeviceCredential: true });
      return { ok: true, mode: 'native' };
    }
    return { ok: false, mode: 'unavailable', error: 'Biometric verification method is unavailable.' };
  } catch (err) {
    return {
      ok: false,
      mode: 'denied',
      error: err instanceof Error ? err.message : 'Biometric verification cancelled.',
    };
  }
}

// ── 5. Native Push Notification Registration (APNs / FCM) ────────────────────────────────────────────────────────

export async function registerNativePush(
  opts: {
    onToken?: (token: string, platform: NativePlatform) => void;
    onNotification?: (notification: NativePushNotification) => void;
    onActionPerformed?: (notification: NativePushNotification) => void;
    win?: NativeWindowLike;
  } = {},
): Promise<{ active: boolean; platform: NativePlatform; cleanup: () => void }> {
  const w = resolveWindow(opts.win);
  const platform = getNativePlatform(w);
  const push = w?.Capacitor?.Plugins?.PushNotifications;
  if (!isNativeApp(w) || !push) {
    return { active: false, platform: 'web', cleanup: () => {} };
  }

  const handles: CapacitorPluginListenerHandle[] = [];
  const track = async (maybe: Promise<CapacitorPluginListenerHandle> | CapacitorPluginListenerHandle) => {
    const h = await maybe;
    handles.push(h);
  };

  try {
    const perm = await push.requestPermissions();
    if (perm.receive !== 'granted') {
      return { active: false, platform, cleanup: () => {} };
    }
    await track(push.addListener('registration', (t) => opts.onToken?.(t.value, platform)));
    await track(push.addListener('pushNotificationReceived', (n) => opts.onNotification?.(n)));
    await track(push.addListener('pushNotificationActionPerformed', (ev) => opts.onActionPerformed?.(ev.notification)));
    await push.register();
    return {
      active: true,
      platform,
      cleanup: () => {
        for (const h of handles) {
          try {
            void h.remove();
          } catch {}
        }
      },
    };
  } catch {
    return { active: false, platform, cleanup: () => {} };
  }
}

// ── 6. Unified Initializer for `phone/src/main.ts` ───────────────────────────────────────────────────────────────

/**
 * Wires native Capacitor 7 lifecycle hooks (biometric lock on resume, deep links, Share Sheet
 * incoming content, and APNs/FCM push) into Ironleaf Phone while staying 100% browser-PWA safe.
 */
export function initNativeBridge(opts: {
  controller: Pick<Controller, 's' | 'subscribe' | 'captureNote' | 'openChannel' | 'lock' | 'say'>;
  win?: NativeWindowLike;
  idleGraceMs?: number;
  now?: () => number;
}): NativeBridgeHandle {
  const w = resolveWindow(opts.win);
  const platform = getNativePlatform(w);
  const native = isNativeApp(w);
  const idleGraceMs = opts.idleGraceMs ?? 30_000;
  const nowFn = opts.now ?? (() => Date.now());
  const cleanups: (() => void)[] = [];
  let backgroundedAt: number | null = null;
  let pendingCapture: { title?: string; body: string } | null = null;
  let pendingChannelId: string | null = null;

  const isBiometricLockEnabled = (): boolean => {
    try {
      return w?.localStorage?.getItem(BIOMETRIC_PREF_KEY) === '1';
    } catch {
      return false;
    }
  };

  const setBiometricLockEnabled = (enabled: boolean): void => {
    try {
      w?.localStorage?.setItem(BIOMETRIC_PREF_KEY, enabled ? '1' : '0');
    } catch {}
  };

  const flushPending = async (): Promise<void> => {
    if (opts.controller.s.phase !== 'open') return;
    if (pendingCapture && !opts.controller.s.readOnly) {
      const cap = pendingCapture;
      pendingCapture = null;
      try {
        const dest = await opts.controller.captureNote(cap);
        opts.controller.say(`Saved shared content to ${dest}.`);
      } catch (err) {
        opts.controller.say(err instanceof Error ? err.message : 'Could not save captured content.');
      }
    }
    if (pendingChannelId && opts.controller.s.activeVault?.kind === 'team') {
      const cid = pendingChannelId;
      pendingChannelId = null;
      try {
        await opts.controller.openChannel(cid);
      } catch {}
    }
  };

  const unsub = opts.controller.subscribe(() => {
    void flushPending();
  });
  cleanups.push(unsub);

  const dispatchAction = async (action: DeepLinkAction): Promise<boolean> => {
    if (action.kind === 'capture') {
      const bodyParts = [action.text, action.url ? `[${action.title || action.url}](${action.url})` : ''].filter(Boolean);
      const body = bodyParts.join('\n\n');
      if (body || action.title) {
        pendingCapture = { ...(action.title ? { title: action.title } : {}), body };
        await flushPending();
      }
      return true;
    }
    if (action.kind === 'channel') {
      pendingChannelId = action.channelId;
      await flushPending();
      return true;
    }
    if (action.kind === 'note' || action.kind === 'record' || action.kind === 'tasks') {
      if (typeof CustomEvent !== 'undefined' && w?.dispatchEvent) {
        w.dispatchEvent(new CustomEvent('ironleaf:native-action', { detail: action }));
      }
      return true;
    }
    return false;
  };

  const handleDeepLink = async (rawUrl: string): Promise<boolean> => {
    const action = parseDeepLink(rawUrl);
    if (!action) return false;
    return dispatchAction(action);
  };

  const handleShareIntent = async (raw: RawShareIntent): Promise<boolean> => {
    const parsed = parseIncomingSharePayload(raw);
    if (!parsed) return false;
    const formatted = formatSharedInboxMarkdown(parsed);
    pendingCapture = formatted;
    await flushPending();
    return true;
  };

  // Check browser URL `?deepLink=...` for PWA shortcuts as well.
  const search = w?.location?.search ?? '';
  if (search) {
    try {
      const sp = new URLSearchParams(search);
      const dl = sp.get('deepLink');
      if (dl) void handleDeepLink(dl);
    } catch {}
  }

  // Native Capacitor listeners (appStateChange biometric gate, appUrlOpen deep links, SendIntent Share Sheet).
  const capApp = w?.Capacitor?.Plugins?.App;
  if (native && capApp) {
    void Promise.resolve(
      capApp.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) {
          backgroundedAt = nowFn();
          return;
        }
        const awayMs = backgroundedAt !== null ? nowFn() - backgroundedAt : 0;
        backgroundedAt = null;
        if (isBiometricLockEnabled() && awayMs >= idleGraceMs && opts.controller.s.phase === 'open') {
          void verifyBiometricUnlock('Unlock your Ironleaf encrypted vault', w).then((res) => {
            if (!res.ok) {
              void opts.controller.lock();
            }
          });
        }
      }),
    ).then((h) => cleanups.push(() => void h.remove()));

    void Promise.resolve(
      capApp.addListener('appUrlOpen', ({ url }) => {
        if (url) void handleDeepLink(url);
      }),
    ).then((h) => cleanups.push(() => void h.remove()));

    void capApp.getLaunchUrl?.().then((launch) => {
      if (launch?.url) void handleDeepLink(launch.url);
    });
  }

  const sendIntent = w?.Capacitor?.Plugins?.SendIntent;
  if (native && sendIntent?.checkSendIntentReceived) {
    const checkShare = () => {
      void sendIntent.checkSendIntentReceived?.().then((raw) => {
        if (raw) {
          void handleShareIntent(raw).finally(() => void sendIntent.finish?.());
        }
      }).catch(() => {});
    };
    checkShare();
    if (w?.addEventListener) {
      const onIntent = () => checkShare();
      w.addEventListener('sendIntentReceived', onIntent);
      cleanups.push(() => w.removeEventListener?.('sendIntentReceived', onIntent));
    }
  }

  const handle: NativeBridgeHandle = {
    platform,
    native,
    acquireRecordingWakeLock: (title) => acquireRecordingWakeLock({ title, win: w }),
    verifyBiometricUnlock: (reason) => verifyBiometricUnlock(reason, w),
    isBiometricLockEnabled,
    setBiometricLockEnabled,
    handleDeepLink,
    handleShareIntent,
    registerPush: async (onToken) => {
      const res = await registerNativePush({
        win: w,
        onToken,
        onActionPerformed: (notification) => {
          const deep = typeof notification.data?.deepLink === 'string' ? notification.data.deepLink : '';
          if (deep) void handleDeepLink(deep);
          else if (typeof notification.data?.channelId === 'string') {
            void dispatchAction({ kind: 'channel', channelId: notification.data.channelId });
          }
        },
      });
      cleanups.push(res.cleanup);
      return { active: res.active, platform: res.platform };
    },
    destroy: () => {
      for (const fn of cleanups.splice(0)) {
        try {
          fn();
        } catch {}
      }
    },
  };

  if (w) {
    (w as unknown as { __ironleafNative?: NativeBridgeHandle }).__ironleafNative = handle;
  }

  return handle;
}
