// SPDX-License-Identifier: AGPL-3.0-or-later
// Ironleaf AI in the running app: the service (service.ts) handed Electron's network and the account (through the one
// account seam Sync uses, src/main/sync/account.ts: the access token, this PC's device id, the cloud base URL and the
// plan's entitlements), and the window's calls (window.nv.ironleafAi, src/preload/index.ts). Read aloud's audio and
// live voice's audio pass through here; the access token never reaches the window.

import { onSyncAccountChange, syncAccount } from '../sync/account';
import { devSwitch, isPackagedApp } from '../dev-switch';
import { aiOff, onAiOff } from '../no-ai';
import { siteUrl } from '../../shared/ironleaf-ai';
import { IronleafAiService, type LiveEvent } from './service';
import type { AiFetch, AiSocketCtor } from './client';

export const AI_CHANNELS = {
  view: 'ironleafai:view',
  refresh: 'ironleafai:refresh',
  ackWarning: 'ironleafai:ack-warning',
  told: 'ironleafai:told',
  readAloud: 'ironleafai:read-aloud',
  speak: 'ironleafai:speak',
  topup: 'ironleafai:topup',
  site: 'ironleafai:site',
  liveStart: 'ironleafai:live-start',
  liveTurn: 'ironleafai:live-turn',
  liveEnd: 'ironleafai:live-end',
  liveAudio: 'ironleafai:live-audio',
  changed: 'ironleafai:changed',
  live: 'ironleafai:live',
} as const;

let service: IronleafAiService | null = null;
let opener: (url: string | null) => Promise<void> = async () => undefined;
let apiBase = (): string => '';
let devCloud = false;
/** The running service (null until the app is ready, and while the AI is switched off). */
export const ironleafAi = (): IronleafAiService | null => (aiOff() ? null : service);

/** Starts Ironleaf AI once the app is ready. Never throws; a copy without a plan makes no call. */
export function startIronleafAi(): IronleafAiService | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { app, net, shell, webContents } = require('electron') as typeof import('electron');
    const acct = () => syncAccount();
    const dev = !(app.isPackaged || isPackagedApp()) && !!process.env.NV_CLOUD_ORIGIN;
    // The window's notices ride the app's own prefix (src/preload/index.ts subscribe).
    const send = (channel: string, payload: unknown) => {
      for (const wc of webContents.getAllWebContents()) if (!wc.isDestroyed()) wc.send('nv:' + channel, payload);
    };
    const fetch: AiFetch = (url, init) => net.fetch(url, { method: init.method, headers: init.headers, body: init.body as BodyInit | undefined, signal: init.signal, cache: 'no-store' } as RequestInit) as never;
    const s = new IronleafAiService({
      apiBase: () => acct().apiBase?.() ?? '',
      token: () => acct().getAccessToken(),
      deviceId: () => acct().deviceId?.(),
      fetch,
      WebSocket: (globalThis as { WebSocket?: unknown }).WebSocket as AiSocketCtor | undefined,
      account: {
        signedIn: () => !!acct().deviceId?.(),
        hasAi: () => acct().hasEntitlement('ai') === true,
        off: () => !acct().apiBase,
      },
      dataDir: app.getPath('userData'),
      changed: (v) => send(AI_CHANNELS.changed, v),
      log: (m) => console.error(m),
    });
    service = s;
    opener = async (url: string | null) => {
      if (!url) throw new Error('That page couldn’t be opened.');
      const u = new URL(url);
      if (u.protocol !== 'https:' && !(dev && u.protocol === 'http:')) throw new Error('That page couldn’t be opened safely.');
      // The checks' stand-in cloud: nothing to open in a browser.
      if (dev && devSwitch('NV_TEST_BROWSER') === 'fetch') return void (await fetch(url, { method: 'GET', headers: {} }).catch(() => undefined));
      await shell.openExternal(u.toString());
    };
    apiBase = () => acct().apiBase?.() ?? '';
    devCloud = dev;
    void s.load().then(() => (aiOff() ? undefined : s.refresh()));
    onSyncAccountChange(() => {
      if (!acct().deviceId?.()) s.endAll();
      if (!aiOff()) void s.refresh();
    });
    onAiOff(() => (aiOff() ? s.endAll() : void s.refresh()));
    app.on('before-quit', () => s.endAll());
    return s;
  } catch (err) {
    console.error('Ironleaf AI start-up:', err instanceof Error ? err.message : err);
    return null;
  }
}

type Handle = (channel: string, fn: (...args: any[]) => unknown, opts?: { sender?: boolean }) => void;

/** The window's calls, registered through the app's own `handle` (src/main/app.ts: only Ironleaf's own pages may
 *  call). Each asks the running service; before it runs (or with accounts off) the answers are quiet. */
export function registerIronleafAi(handle: Handle): void {
  const off = { status: 'off', told: [], readAloud: 'pc' };
  const s = ironleafAi;
  handle('ironleafai:view', () => (s() ? (void s()!.refresh(), s()!.view()) : off));
  handle('ironleafai:refresh', () => s()?.refresh({ force: true }) ?? off);
  handle('ironleafai:ack-warning', (level: unknown) => s()?.ackWarning(level === 100 ? 100 : level === 90 ? 90 : 75) ?? off);
  handle('ironleafai:told', (place: unknown) => s()?.told(String(place ?? '')) ?? off);
  handle('ironleafai:read-aloud', (mode: unknown) => s()?.setReadAloud(mode) ?? off);
  handle('ironleafai:speak', (text: unknown, voice: unknown) => s()?.speak(text, voice) ?? { error: 'Ironleaf AI isn’t ready on this PC yet.', next: null });
  handle('ironleafai:topup', async () => {
    if (!s()) throw new Error('Ironleaf AI isn’t ready on this PC yet.');
    await opener(await s()!.topup());
  });
  handle('ironleafai:site', async (page: unknown) => void (await opener(siteUrl(apiBase(), page === 'billing' ? 'billing' : 'pricing', devCloud))));
  handle(
    'ironleafai:live-start',
    (event: { sender: { isDestroyed(): boolean; send(channel: string, payload: unknown): void } }) => {
      if (!s()) return { error: 'Ironleaf AI isn’t ready on this PC yet.', next: null };
      const wc = event.sender;
      let id = '';
      return s()!
        .liveStart((ev: LiveEvent) => {
          if (!wc.isDestroyed()) wc.send('nv:' + AI_CHANNELS.live, { id, ...ev });
        })
        .then((r) => ('id' in r && (id = r.id), r));
    },
    { sender: true },
  );
  handle('ironleafai:live-turn', (id: unknown, state: unknown) => s()?.liveTurn(id, state));
  handle('ironleafai:live-end', (id: unknown) => s()?.liveEnd(id));
  handle('ironleafai:live-audio', (id: unknown, audio: unknown) => s()?.liveAudio(id, audio));
}
