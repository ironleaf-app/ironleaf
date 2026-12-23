// SPDX-License-Identifier: AGPL-3.0-or-later
// The phone app's one state: signed in or not, personal vaults and Team Spaces, locked or open, role enforcement
// (viewers stay strictly read-only), meeting recording queue, and sync engine lifecycle. Vault keys live in memory
// while open, and wrapped by the non-extractable device key in IndexedDB.

import { HttpSyncApi, SyncHttpError, type SyncApi } from '../../src/main/sync/protocol';
import { phoneMeeting } from '../../src/shared/phone-meeting';
import type { VaultTask } from '../../src/shared/tasks';
import { Auth, signinConfig, type SigninConfig } from './auth';
import {
  HttpTeamChannelsClient,
  TeamChannelsSession,
  type ChannelsSnapshot,
  type DecryptedChannelMessage,
  type TeamChannelsApi,
  type WebSocketLike,
} from './channels';
import { resolveVaultAssetPath, safeImageMime, toggleCheckboxAtLine } from './editor';
import {
  dailyNoteFor,
  dueNow,
  isoToday,
  meetingsOn,
  phoneRecordingsOf,
  readNotes,
  tasksOf,
  type MeetingRec,
  type NoteRec,
  type PhoneRecordingItem,
} from './model';
import {
  disableWebPush,
  enableWebPush,
  HttpPushClient,
  isWebPushSupported,
  type PushApi,
  type PushRegistrationLike,
  type StoredPushRecord,
} from './push';
import { fromUtf8, random, toHex, utf8 } from './sync/bytes';
import { looksLikeRecovery, openWithPassphrase, openWithRecovery, parseEnvelope, VaultKeys, WrongKey } from './sync/crypto';
import { PhoneSync, ReadOnlyVaultError, type SyncKeys } from './sync/engine';
import { cacheKey, dropWrapped, getWrapped, putWrapped, rawGet, rawPut, SealedStore, wipe } from './sync/idb';
import type { PhoneStore } from './sync/store';
import {
  deserializeDeviceKeyPair,
  makeDeviceKeyPair,
  openTeamName,
  parseTeamEnvelope,
  ringFrom,
  ringKey,
  serializeDeviceKeyPair,
  TeamKeyRing,
  unwrapVaultKey,
  type PhoneDeviceKeyPair,
  type TeamRing,
} from './sync/team-keys';

export type Phase = 'loading' | 'no-config' | 'signin' | 'upgrade' | 'pick' | 'join' | 'locked' | 'open';
export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'signed-out' | 'problem';
export type TeamRole = 'owner' | 'admin' | 'member' | 'viewer';

export interface PushSnapshot {
  checked: boolean;
  available: boolean;
  publicKey: string | null;
  enabled: boolean;
  busy: boolean;
  supported: boolean;
  error: string;
}

export interface VaultChoice {
  id: string;
  kind: 'personal' | 'team';
  name: string;
  created: number;
  envelope: string;
  team?: {
    id: string;
    name: string;
    role: TeamRole;
    epoch: number;
    rotationNeeded: boolean;
    wrap: string | null;
  };
}

export interface TeamSummary {
  id: string;
  name: string;
  seats: number;
  role: TeamRole;
}

export interface TeamVaultSummary {
  id: string;
  created: number;
  head: number;
  envelope: string;
  epoch: number;
  rotationNeeded: boolean;
  wrap: string | null;
}

export interface TeamVaultClient {
  registerDevice(input: { name: string; platform: 'ios' | 'android' | 'web'; publicKey: string }): Promise<{ id: string; publicKey?: string | null }>;
  teams(): Promise<TeamSummary[]>;
  teamVaults(teamId: string, deviceId: string | null): Promise<TeamVaultSummary[]>;
  vaultKey(vaultId: string, deviceId: string): Promise<{ id: string; epoch: number; envelope: string; rotationNeeded: boolean; wrap: string | null }>;
}

interface AccountDevice {
  id: string;
  publicKey: string;
}

interface Setup {
  vaultId: string;
  deviceId: string;
  envelope: string;
  kind?: 'personal' | 'team';
  name?: string;
  team?: {
    id: string;
    name: string;
    role: TeamRole;
    epoch: number;
  };
}

export interface ControllerKv {
  rawGet<T>(key: string): Promise<T | undefined>;
  rawPut(key: string, value: unknown): Promise<void>;
  getWrapped(name: string): Promise<Uint8Array | null>;
  putWrapped(name: string, value: Uint8Array): Promise<void>;
  dropWrapped(name: string): Promise<void>;
  wipe(): Promise<void>;
}

export interface ControllerDeps {
  cfg?: SigninConfig | null;
  auth?: Pick<Auth, 'signedIn' | 'email' | 'signIn' | 'complete' | 'token' | 'refused' | 'signOut'> | null;
  api?: SyncApi;
  teams?: TeamVaultClient;
  channels?: TeamChannelsApi;
  push?: PushApi;
  wsFactory?: (url: string) => WebSocketLike;
  pushRegistration?: () => Promise<PushRegistrationLike | null>;
  requestNotificationPermission?: () => Promise<NotificationPermission>;
  kv?: ControllerKv;
  storeFactory?: (vaultId: string, vaultKey: Uint8Array) => Promise<PhoneStore>;
  online?: () => boolean;
  now?: () => number;
}

export interface Snapshot {
  phase: Phase;
  status: SyncStatus;
  problem: string;
  notice: string;
  email: string;
  accountDeviceId: string;
  choices: VaultChoice[];
  choice: VaultChoice | null;
  activeVault: VaultChoice | null;
  readOnly: boolean;
  notes: NoteRec[];
  dailyNote: NoteRec | null;
  tasks: VaultTask[];
  today: string;
  due: VaultTask[];
  meetings: MeetingRec[];
  recordings: PhoneRecordingItem[];
  channels: ChannelsSnapshot;
  channelsUnread: number;
  push: PushSnapshot;
  waiting: number;
  lastSync: number;
  online: boolean;
  /** 0..1 while the passphrase is being checked (scrypt is slow on purpose). */
  unlocking: number | null;
}

const EMPTY_CHANNELS: ChannelsSnapshot = {
  channels: [],
  activeChannelId: null,
  messagesByChannel: {},
  hasMoreByChannel: {},
  wsState: 'disconnected',
  onlineCount: 0,
  offlineCache: false,
  loading: false,
  error: '',
};

const DEVICE_NAME = 'Phone';
export const PHONE_RECORDINGS_FOLDER = 'Phone recordings';

const defaultKv: ControllerKv = {
  rawGet: (key) => rawGet('kv', key),
  rawPut: (key, value) => rawPut('kv', key, value),
  getWrapped,
  putWrapped,
  dropWrapped,
  wipe,
};

function detectPlatform(): 'ios' | 'android' | 'web' {
  if (typeof navigator === 'undefined') return 'web';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'web';
}

const enc = encodeURIComponent;

export class HttpTeamVaultClient implements TeamVaultClient {
  constructor(
    private readonly base: string,
    private readonly token: () => Promise<string | null>,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  private async call<T>(method: string, route: string, body?: unknown): Promise<T> {
    const token = await this.token();
    if (!token) throw new SyncHttpError(401, 'signed-out', 'Sign in to your Ironleaf account to sync.');
    const headers: Record<string, string> = { authorization: `Bearer ${token}`, accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await this.fetchFn(`${this.base.replace(/\/$/, '')}${route}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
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
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  registerDevice(input: { name: string; platform: 'ios' | 'android' | 'web'; publicKey: string }) {
    return this.call<{ id: string; publicKey?: string | null }>('POST', '/devices', input);
  }

  async teams(): Promise<TeamSummary[]> {
    const res = await this.call<{ teams?: TeamSummary[] }>('GET', '/teams');
    return res.teams ?? [];
  }

  async teamVaults(teamId: string, deviceId: string | null): Promise<TeamVaultSummary[]> {
    const q = deviceId ? `?device=${enc(deviceId)}` : '';
    const res = await this.call<{ vaults?: TeamVaultSummary[] }>('GET', `/sync/teams/${enc(teamId)}/vaults${q}`);
    return res.vaults ?? [];
  }

  vaultKey(vaultId: string, deviceId: string) {
    return this.call<{ id: string; epoch: number; envelope: string; rotationNeeded: boolean; wrap: string | null }>(
      'GET',
      `/sync/${enc(vaultId)}/key?device=${enc(deviceId)}`,
    );
  }
}

export class Controller {
  readonly cfg: SigninConfig | null;
  readonly auth: Pick<Auth, 'signedIn' | 'email' | 'signIn' | 'complete' | 'token' | 'refused' | 'signOut'> | null;
  private api: SyncApi | null = null;
  private teams: TeamVaultClient | null = null;
  private channelsApi: TeamChannelsApi | null = null;
  private pushApi: PushApi | null = null;
  private readonly wsFactory?: (url: string) => WebSocketLike;
  private readonly pushRegistration?: () => Promise<PushRegistrationLike | null>;
  private readonly requestNotificationPermission?: () => Promise<NotificationPermission>;
  private readonly kv: ControllerKv;
  private readonly storeFactory: (vaultId: string, vaultKey: Uint8Array) => Promise<PhoneStore>;
  private readonly isOnlineFn: () => boolean;
  private readonly nowFn: () => number;
  sync: PhoneSync | null = null;
  channelSession: TeamChannelsSession | null = null;
  private setup: Setup | null = null;
  private activeEpoch: number | undefined = undefined;
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private kickTimer: ReturnType<typeof setTimeout> | undefined;
  private refreshTimer: ReturnType<typeof setTimeout> | undefined;

  s: Snapshot = {
    phase: 'loading',
    status: 'idle',
    problem: '',
    notice: '',
    email: '',
    accountDeviceId: '',
    choices: [],
    choice: null,
    activeVault: null,
    readOnly: false,
    notes: [],
    dailyNote: null,
    tasks: [],
    today: isoToday(),
    due: [],
    meetings: [],
    recordings: [],
    channels: EMPTY_CHANNELS,
    channelsUnread: 0,
    push: {
      checked: false,
      available: false,
      publicKey: null,
      enabled: false,
      busy: false,
      supported: isWebPushSupported(),
      error: '',
    },
    waiting: 0,
    lastSync: 0,
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    unlocking: null,
  };

  constructor(doc?: Document, loc?: Location, deps: ControllerDeps = {}) {
    this.cfg = deps.cfg !== undefined ? deps.cfg : typeof document !== 'undefined' && typeof location !== 'undefined' ? signinConfig(doc ?? document, loc ?? location) : null;
    this.auth = deps.auth !== undefined ? deps.auth : this.cfg ? new Auth(this.cfg) : null;
    this.api = deps.api ?? null;
    this.teams = deps.teams ?? null;
    this.channelsApi = deps.channels ?? null;
    this.pushApi = deps.push ?? null;
    this.wsFactory = deps.wsFactory;
    this.pushRegistration = deps.pushRegistration;
    this.requestNotificationPermission = deps.requestNotificationPermission;
    this.kv = deps.kv ?? defaultKv;
    this.storeFactory = deps.storeFactory ?? (async (vaultId, vk) => new SealedStore(await cacheKey(vk), vaultId));
    this.isOnlineFn = deps.online ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine));
    this.nowFn = deps.now ?? (() => Date.now());
    this.s.online = this.isOnlineFn();
    if (deps.pushRegistration) {
      this.s.push = { ...this.s.push, supported: true };
    }
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<Snapshot>) {
    this.s = { ...this.s, ...patch };
    for (const fn of this.listeners) fn();
  }

  say(notice: string) {
    this.set({ notice });
  }

  private makeFetch(): typeof fetch {
    const auth = this.auth!;
    return async (input, init) => {
      const r = await fetch(input, { ...init, credentials: 'omit', cache: 'no-store' });
      if (r.status === 401) await auth.refused();
      return r;
    };
  }

  private ensureClients() {
    if (!this.api && this.cfg && this.auth) {
      this.api = new HttpSyncApi(this.cfg.api, () => this.auth!.token(), this.makeFetch());
    }
    if (!this.teams && this.cfg && this.auth) {
      this.teams = new HttpTeamVaultClient(this.cfg.api, () => this.auth!.token(), this.makeFetch());
    }
    if (!this.channelsApi && this.cfg && this.auth) {
      this.channelsApi = new HttpTeamChannelsClient(this.cfg.api, () => this.auth!.token(), this.makeFetch());
    }
    if (!this.pushApi && this.cfg && this.auth) {
      this.pushApi = new HttpPushClient(this.cfg.api, () => this.auth!.token(), this.makeFetch());
    }
  }

  /** Ensures this phone has an account-level device registration with an X25519 key pair for Team Spaces. */
  async ensureAccountDevice(registerIfMissing = true): Promise<{ deviceId: string; keys: PhoneDeviceKeyPair } | null> {
    const existing = await this.kv.rawGet<AccountDevice>('account-device');
    const rawKeys = await this.kv.getWrapped('account-device-key');
    const parsedKeys = rawKeys ? deserializeDeviceKeyPair(rawKeys) : null;
    if (existing?.id && parsedKeys && parsedKeys.publicKey === existing.publicKey) {
      if (this.s.accountDeviceId !== existing.id) this.set({ accountDeviceId: existing.id });
      return { deviceId: existing.id, keys: parsedKeys };
    }
    if (!registerIfMissing || !this.teams) return null;
    try {
      const keys = await makeDeviceKeyPair();
      const created = await this.teams.registerDevice({
        name: DEVICE_NAME,
        platform: detectPlatform(),
        publicKey: keys.publicKey,
      });
      await this.kv.rawPut('account-device', { id: created.id, publicKey: keys.publicKey } satisfies AccountDevice);
      await this.kv.putWrapped('account-device-key', serializeDeviceKeyPair(keys));
      this.set({ accountDeviceId: created.id });
      return { deviceId: created.id, keys };
    } catch {
      return null;
    }
  }

  async start(): Promise<void> {
    if (!this.cfg && !this.api) return this.set({ phase: 'no-config' });
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this.set({ online: true });
        this.kick(0);
        this.channelSession?.onOnline();
      });
      window.addEventListener('offline', () => {
        this.set({ online: false, status: 'offline' });
        this.channelSession?.onOffline();
      });
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && this.kick(0));
    }
    if (typeof location !== 'undefined' && this.auth && Auth.returning()) {
      try {
        await this.auth.complete();
      } catch (err) {
        this.set({ problem: (err as Error).message });
      }
      history.replaceState(null, '', new URL('./', location.href).pathname + location.hash);
    }
    this.ensureClients();
    this.setup = (await this.kv.rawGet<Setup>('setup')) ?? null;
    const savedDev = await this.kv.rawGet<AccountDevice>('account-device');
    this.set({ email: this.auth ? await this.auth.email() : '', accountDeviceId: savedDev?.id ?? '' });
    if (this.setup) {
      if (this.setup.kind === 'team') {
        const ringBytes = await this.kv.getWrapped(`team-ring:${this.setup.vaultId}`);
        if (ringBytes) {
          try {
            const ring = JSON.parse(fromUtf8(ringBytes)) as TeamRing;
            const keys = await TeamKeyRing.make(ring, this.setup.vaultId);
            await this.openWithKeys(keys, ringKey(ring, ring.epoch), this.choiceFromSetup(this.setup));
            void this.refreshChoices();
            return;
          } catch {}
        }
      } else {
        const vk = (await this.kv.getWrapped(`vault-key:${this.setup.vaultId}`)) ?? (await this.kv.getWrapped('vault-key'));
        if (vk) {
          await this.openPersonal(vk, this.choiceFromSetup(this.setup));
          void this.refreshChoices();
          return;
        }
        return this.set({ phase: 'locked', choice: this.choiceFromSetup(this.setup) });
      }
    }
    if (this.auth && !(await this.auth.signedIn())) return this.set({ phase: 'signin' });
    await this.loadChoices();
  }

  private choiceFromSetup(setup: Setup): VaultChoice {
    if (setup.kind === 'team' && setup.team) {
      return {
        id: setup.vaultId,
        kind: 'team',
        name: setup.name || setup.team.name || 'Team space',
        created: 0,
        envelope: setup.envelope,
        team: {
          id: setup.team.id,
          name: setup.team.name,
          role: setup.team.role,
          epoch: setup.team.epoch,
          rotationNeeded: false,
          wrap: null,
        },
      };
    }
    return {
      id: setup.vaultId,
      kind: 'personal',
      name: setup.name || 'Personal vault',
      created: 0,
      envelope: setup.envelope,
    };
  }

  async signIn(): Promise<void> {
    await this.auth?.signIn();
  }

  /** Lists all accessible personal vaults AND Team Spaces (with active device wrap status & roles). */
  async discoverChoices(): Promise<VaultChoice[]> {
    this.ensureClients();
    if (!this.api) return [];
    const choices: VaultChoice[] = [];
    const seen = new Set<string>();
    let deviceInfo: { deviceId: string; keys: PhoneDeviceKeyPair } | null = null;
    const getDevice = async () => {
      if (deviceInfo) return deviceInfo;
      deviceInfo = await this.ensureAccountDevice(true);
      return deviceInfo;
    };

    const resolveTeamChoice = async (params: {
      id: string;
      created: number;
      envelope: string;
      teamId: string;
      teamName: string;
      role: TeamRole;
      epoch: number;
      rotationNeeded: boolean;
      wrap: string | null;
    }): Promise<VaultChoice | null> => {
      let env;
      try {
        env = parseTeamEnvelope(params.envelope);
      } catch {
        return null;
      }
      let wrap = params.wrap;
      const dev = await getDevice();
      if (!wrap && dev && this.teams) {
        try {
          const keyInfo = await this.teams.vaultKey(params.id, dev.deviceId);
          wrap = keyInfo.wrap;
        } catch {}
      }
      let name = params.teamName ? `${params.teamName} space` : 'Team space';
      if (wrap && dev) {
        try {
          const current = await unwrapVaultKey(wrap, { device: dev.deviceId, keys: dev.keys }, params.id, params.epoch);
          const ring = await ringFrom(env, params.id, current, params.teamId);
          const opened = await openTeamName(env, params.id, ring);
          if (opened.trim()) name = opened.trim();
        } catch {
          // Wrap may be invalid or for another device; leave unreadable wrap null so UI explains cleanly.
          wrap = null;
        }
      }
      return {
        id: params.id,
        kind: 'team',
        name,
        created: params.created,
        envelope: params.envelope,
        team: {
          id: params.teamId,
          name: params.teamName || 'Team',
          role: params.role,
          epoch: params.epoch,
          rotationNeeded: params.rotationNeeded,
          wrap,
        },
      };
    };

    // 1. Personal vaults (and any team vaults returned directly by custom/in-memory APIs).
    const list = await this.api.listVaults();
    for (const v of list) {
      const info = await this.api.vault(v.id);
      if (info.team) {
        const teamChoice = await resolveTeamChoice({
          id: v.id,
          created: v.created,
          envelope: info.envelope,
          teamId: info.team.id,
          teamName: 'Team',
          role: info.team.role,
          epoch: info.team.epoch ?? 1,
          rotationNeeded: !!info.team.rotationNeeded,
          wrap: null,
        });
        if (teamChoice) {
          seen.add(v.id);
          choices.push(teamChoice);
        }
        continue;
      }
      try {
        parseEnvelope(info.envelope);
        seen.add(v.id);
        choices.push({ id: v.id, kind: 'personal', name: 'Personal vault', created: v.created, envelope: info.envelope });
      } catch {}
    }

    // 2. Team Spaces from GET /teams + GET /sync/teams/:team/vaults?device=<deviceId>.
    if (this.teams) {
      let teamList: TeamSummary[] = [];
      try {
        teamList = await this.teams.teams();
      } catch (err) {
        if (err instanceof SyncHttpError && err.status === 401) throw err;
      }
      if (teamList.length > 0) {
        const dev = await getDevice();
        for (const team of teamList) {
          let vaults: TeamVaultSummary[] = [];
          try {
            vaults = await this.teams.teamVaults(team.id, dev?.deviceId ?? null);
          } catch (err) {
            if (err instanceof SyncHttpError && err.status === 401) throw err;
            continue;
          }
          for (const tv of vaults) {
            if (seen.has(tv.id)) continue;
            const teamChoice = await resolveTeamChoice({
              id: tv.id,
              created: tv.created,
              envelope: tv.envelope,
              teamId: team.id,
              teamName: team.name,
              role: team.role,
              epoch: tv.epoch,
              rotationNeeded: tv.rotationNeeded,
              wrap: tv.wrap,
            });
            if (teamChoice) {
              seen.add(tv.id);
              choices.push(teamChoice);
            }
          }
        }
      }
    }

    return choices;
  }

  /** Refreshes the vault & Team Spaces list silently while already open. */
  async refreshChoices(): Promise<VaultChoice[]> {
    try {
      const choices = await this.discoverChoices();
      const active = this.s.activeVault ? choices.find((c) => c.id === this.s.activeVault!.id) ?? this.s.activeVault : null;
      this.set({
        choices,
        ...(active ? { activeVault: active, readOnly: active.team?.role === 'viewer' } : {}),
      });
      return choices;
    } catch {
      return this.s.choices;
    }
  }

  async loadChoices(): Promise<void> {
    try {
      const choices = await this.discoverChoices();
      const singlePersonal = choices.length === 1 && choices[0]!.kind === 'personal';
      this.set({
        phase: singlePersonal ? 'join' : 'pick',
        choices,
        choice: singlePersonal ? choices[0]! : null,
        problem: '',
      });
    } catch (err) {
      if (err instanceof SyncHttpError && err.status === 401) return this.set({ phase: 'signin', problem: 'Your sign-in has run out. Sign in again.' });
      if (err instanceof SyncHttpError && (err.status === 402 || err.status === 403)) {
        return this.set({
          phase: 'upgrade',
          choices: [],
          problem: 'Ironleaf Phone requires a paid sync plan (Standard, Plus, Pro, or Teams). On the free plan, use free local home Wi-Fi capture from your PC.',
        });
      }
      this.set({ phase: 'pick', choices: [], problem: 'Ironleaf couldn’t be reached. Check the phone’s connection, then try again.' });
    }
  }

  retryChoices() {
    void this.loadChoices();
  }

  choose(c: VaultChoice) {
    if (c.kind === 'team') {
      void this.openTeamSpace(c);
      return;
    }
    this.set({ phase: 'join', choice: c, problem: '' });
  }

  /** Switches to any personal vault or Team Space from the Vault / Sync tab. */
  async selectVault(c: VaultChoice): Promise<void> {
    if (c.kind === 'team') {
      await this.openTeamSpace(c);
      return;
    }
    const existingKey =
      (await this.kv.getWrapped(`vault-key:${c.id}`)) ??
      (this.setup?.vaultId === c.id ? await this.kv.getWrapped('vault-key') : null);
    if (existingKey) {
      const syncDeviceId = (await this.kv.rawGet<string>(`sync-device:${c.id}`)) ?? `phone-${toHex(random(10))}`;
      await this.kv.rawPut(`sync-device:${c.id}`, syncDeviceId);
      this.setup = { vaultId: c.id, deviceId: syncDeviceId, envelope: c.envelope, kind: 'personal', name: c.name };
      await this.kv.rawPut('setup', this.setup);
      await this.openPersonal(existingKey, c);
      return;
    }
    clearInterval(this.timer);
    this.stopChannels();
    this.sync = null;
    this.set({ phase: 'join', choice: c, problem: '' });
  }

  /** Opens a Team Space using this device's X25519 wrap (no passphrase needed; viewers stay read-only). */
  async openTeamSpace(c: VaultChoice): Promise<boolean> {
    if (c.kind !== 'team' || !c.team) return false;
    this.ensureClients();
    if (!this.api) return false;
    this.set({ problem: '' });
    try {
      const dev = await this.ensureAccountDevice(true);
      let envelope = c.envelope;
      let epoch = c.team.epoch;
      let role = c.team.role;
      let wrap = c.team.wrap;

      // Refresh live role & wrap from server when online.
      if (this.isOnlineFn()) {
        try {
          const info = await this.api.vault(c.id);
          envelope = info.envelope;
          if (info.team) {
            role = info.team.role;
            epoch = info.team.epoch ?? epoch;
          }
          if (dev && this.teams) {
            const keyInfo = await this.teams.vaultKey(c.id, dev.deviceId);
            wrap = keyInfo.wrap;
            epoch = keyInfo.epoch;
            envelope = keyInfo.envelope;
          }
        } catch (err) {
          if (err instanceof SyncHttpError && (err.status === 401 || err.status === 403 || err.status === 404)) throw err;
        }
      }

      let ring: TeamRing | null = null;
      if (wrap && dev) {
        const current = await unwrapVaultKey(wrap, { device: dev.deviceId, keys: dev.keys }, c.id, epoch);
        ring = await ringFrom(parseTeamEnvelope(envelope), c.id, current, c.team.id);
      } else {
        // Offline fallback: open previously unwrapped ring for this team space.
        const saved = await this.kv.getWrapped(`team-ring:${c.id}`);
        if (saved) ring = JSON.parse(fromUtf8(saved)) as TeamRing;
      }

      if (!ring) {
        this.set({
          problem: `This phone doesn’t have the key for ${c.name} yet. Open Ironleaf on one of your PCs or ask a team admin to share the key with this device.`,
        });
        return false;
      }

      const env = parseTeamEnvelope(envelope);
      const openedName = await openTeamName(env, c.id, ring);
      const keys = await TeamKeyRing.make(ring, c.id);
      const readOnly = role === 'viewer';
      const syncDeviceId = (await this.kv.rawGet<string>(`sync-device:${c.id}`)) ?? `phone-${toHex(random(10))}`;
      await this.kv.rawPut(`sync-device:${c.id}`, syncDeviceId);

      // Viewers are read-only and must not register as a writer device on the server.
      if (!readOnly && this.isOnlineFn()) {
        await this.api.addDevice(c.id, syncDeviceId, await keys.sealDeviceName(syncDeviceId, DEVICE_NAME));
      }

      const activeChoice: VaultChoice = {
        ...c,
        name: openedName || c.name,
        envelope,
        team: { ...c.team, role, epoch: ring.epoch, wrap },
      };
      this.setup = {
        vaultId: c.id,
        deviceId: syncDeviceId,
        envelope,
        kind: 'team',
        name: activeChoice.name,
        team: { id: c.team.id, name: c.team.name, role, epoch: ring.epoch },
      };
      await this.kv.rawPut('setup', this.setup);
      await this.kv.putWrapped(`team-ring:${c.id}`, utf8(JSON.stringify(ring)));
      await this.openWithKeys(keys, ringKey(ring, ring.epoch), activeChoice);
      return true;
    } catch (err) {
      const msg =
        err instanceof SyncHttpError && err.code === 'device_limit'
          ? 'This team space has reached its device limit. Remove an old device on a PC first.'
          : (err as Error).message;
      this.set({ problem: msg });
      return false;
    }
  }

  /** Opens a personal vault with the passphrase (or recovery key), as a new PC joins. */
  async join(secret: string): Promise<void> {
    const c = this.s.choice;
    this.ensureClients();
    if (!c || !this.api) return;
    if (c.kind === 'team') {
      await this.openTeamSpace(c);
      return;
    }
    this.set({ problem: '', unlocking: 0 });
    try {
      const env = parseEnvelope(c.envelope);
      const vk = looksLikeRecovery(secret) ? await openWithRecovery(env, secret) : await openWithPassphrase(env, secret, (f) => this.set({ unlocking: f }));
      const deviceId = (await this.kv.rawGet<string>(`sync-device:${c.id}`)) ?? `phone-${toHex(random(10))}`;
      await this.kv.rawPut(`sync-device:${c.id}`, deviceId);
      const keys = await VaultKeys.make(vk, c.id);
      await this.api.addDevice(c.id, deviceId, await keys.sealDeviceName(deviceId, DEVICE_NAME));
      this.setup = { vaultId: c.id, deviceId, envelope: c.envelope, kind: 'personal', name: c.name };
      await this.kv.rawPut('setup', this.setup);
      await this.kv.putWrapped(`vault-key:${c.id}`, vk);
      await this.kv.putWrapped('vault-key', vk);
      await this.openPersonal(vk, c);
    } catch (err) {
      const msg =
        err instanceof WrongKey
          ? err.message
          : err instanceof SyncHttpError && (err.code === 'device-limit' || err.code === 'device_limit')
            ? 'This vault has as many devices as the plan allows. Remove one in Settings › Backups and sync on a PC.'
            : (err as Error).message;
      this.set({ problem: msg, unlocking: null });
    }
  }

  /** Unlocks a locked personal vault with the passphrase, offline too (the envelope is kept here). */
  async unlock(secret: string): Promise<void> {
    const setup = this.setup;
    if (!setup || setup.kind === 'team') return;
    this.set({ problem: '', unlocking: 0 });
    const tryOpen = async (envelope: string) => {
      const env = parseEnvelope(envelope);
      return looksLikeRecovery(secret) ? openWithRecovery(env, secret) : openWithPassphrase(env, secret, (f) => this.set({ unlocking: f }));
    };
    try {
      let vk: Uint8Array;
      try {
        vk = await tryOpen(setup.envelope);
      } catch (err) {
        if (!(err instanceof WrongKey) || !this.api || (this.auth && !(await this.auth.signedIn()))) throw err;
        const info = await this.api.vault(setup.vaultId);
        vk = await tryOpen(info.envelope);
        setup.envelope = info.envelope;
        await this.kv.rawPut('setup', setup);
      }
      await this.kv.putWrapped(`vault-key:${setup.vaultId}`, vk);
      await this.kv.putWrapped('vault-key', vk);
      await this.openPersonal(vk, this.choiceFromSetup(setup));
    } catch (err) {
      this.set({ problem: (err as Error).message, unlocking: null });
    }
  }

  private async openPersonal(vk: Uint8Array, choice: VaultChoice): Promise<void> {
    const setup = this.setup!;
    const keys = await VaultKeys.make(vk, setup.vaultId);
    await this.openWithKeys(keys, vk, choice);
  }

  private async openWithKeys(keys: SyncKeys, cacheSeed: Uint8Array, choice: VaultChoice): Promise<void> {
    const setup = this.setup!;
    const readOnly = choice.kind === 'team' && choice.team?.role === 'viewer';
    this.activeEpoch = 'epoch' in keys ? keys.epoch : undefined;
    const store = await this.storeFactory(setup.vaultId, cacheSeed);
    this.sync = new PhoneSync({
      api: this.api!,
      keys,
      store,
      device: setup.deviceId,
      readOnly: () => this.s.readOnly,
      epoch: this.activeEpoch,
      now: this.nowFn,
      changed: () => this.refreshSoon(),
    });
    await this.sync.load();
    this.startChannels(choice, keys);
    const choices = this.s.choices.some((c) => c.id === choice.id) ? this.s.choices.map((c) => (c.id === choice.id ? choice : c)) : [...this.s.choices, choice];
    this.set({
      phase: 'open',
      activeVault: choice,
      choice,
      choices,
      readOnly,
      unlocking: null,
      problem: '',
      notice: readOnly ? 'View-only team space. You can read notes and search offline.' : '',
    });
    await this.refresh();
    void this.checkPushAvailability();
    clearInterval(this.timer);
    if (typeof document !== 'undefined') {
      this.timer = setInterval(() => document.visibilityState === 'visible' && this.kick(0), 60_000);
    }
    this.kick(0);
  }

  private stopChannels() {
    if (this.channelSession) {
      this.channelSession.close();
      this.channelSession = null;
    }
    if (this.s.channels !== EMPTY_CHANNELS || this.s.channelsUnread !== 0) {
      this.set({ channels: EMPTY_CHANNELS, channelsUnread: 0 });
    }
  }

  private startChannels(choice: VaultChoice, keys: SyncKeys) {
    this.stopChannels();
    this.ensureClients();
    if (choice.kind !== 'team' || !choice.team || !(keys instanceof TeamKeyRing) || !this.channelsApi) return;
    const apiBase = this.cfg?.api ?? 'https://ironleaf.invalid/api/v1';
    const session = new TeamChannelsSession({
      teamId: choice.team.id,
      vaultId: choice.id,
      apiBase,
      api: this.channelsApi,
      keys,
      kv: this.kv,
      readOnly: () => this.s.readOnly,
      online: this.isOnlineFn,
      wsFactory: this.wsFactory,
      onChange: () => {
        if (this.channelSession !== session) return;
        const unread = session.state.channels.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
        this.set({ channels: session.state, channelsUnread: unread });
      },
    });
    this.channelSession = session;
    void session.start();
  }

  /** Lock this phone: the vault key forgotten here until the passphrase is typed again. */
  async lock(): Promise<void> {
    clearInterval(this.timer);
    this.stopChannels();
    if (this.setup) {
      await this.kv.dropWrapped(`vault-key:${this.setup.vaultId}`);
      await this.kv.dropWrapped(`team-ring:${this.setup.vaultId}`);
    }
    await this.kv.dropWrapped('vault-key');
    this.sync = null;
    this.set({
      phase: this.setup?.kind === 'team' ? 'pick' : 'locked',
      notes: [],
      dailyNote: null,
      tasks: [],
      due: [],
      meetings: [],
      recordings: [],
      channels: EMPTY_CHANNELS,
      channelsUnread: 0,
      waiting: 0,
    });
  }

  /** Everything this phone kept, removed (the notes stay on the PCs and the server). */
  async forget(): Promise<void> {
    clearInterval(this.timer);
    this.stopChannels();
    const setup = this.setup;
    if (setup && this.api && !this.s.readOnly) {
      await this.api.removeDevice(setup.vaultId, setup.deviceId).catch(() => {});
    }
    await this.auth?.signOut().catch(() => {});
    await this.kv.wipe();
    if (typeof location !== 'undefined') location.reload();
  }

  private refreshSoon() {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => void this.refresh(), 150);
  }

  async refresh(): Promise<void> {
    if (!this.sync) return;
    const notes = await readNotes(this.sync);
    const today = isoToday(new Date(this.nowFn()));
    const tasks = tasksOf(notes, new Date(this.nowFn()));
    this.set({
      notes,
      dailyNote: dailyNoteFor(notes, today),
      tasks,
      today,
      due: dueNow(tasks, today),
      meetings: meetingsOn(notes, today),
      recordings: phoneRecordingsOf(notes),
      waiting: this.sync.pending(),
    });
  }

  /** A round soon (`ms` 0: now). Several kicks close together make one round. */
  kick(ms = 1500) {
    clearTimeout(this.kickTimer);
    this.kickTimer = setTimeout(() => void this.round(), ms);
  }

  /** Runs one sync round immediately (also used by the Sync now button and tests). */
  async syncNow(): Promise<void> {
    clearTimeout(this.kickTimer);
    await this.round();
  }

  private running = false;
  private async round(): Promise<void> {
    if (!this.sync || this.running) return;
    if (!this.isOnlineFn()) return this.set({ status: 'offline', waiting: this.sync.pending() });
    if (this.auth && !(await this.auth.token())) return this.set({ status: 'signed-out', waiting: this.sync.pending() });
    this.running = true;
    this.set({ status: 'syncing' });
    try {
      // For Team Spaces, check current role & epoch before syncing so viewer demotions and key rotations apply at once.
      if (this.setup?.kind === 'team' && this.api) {
        const info = await this.api.vault(this.setup.vaultId);
        if (info.team) {
          const nextReadOnly = info.team.role === 'viewer';
          if (nextReadOnly !== this.s.readOnly && this.s.activeVault?.team) {
            this.set({
              readOnly: nextReadOnly,
              activeVault: { ...this.s.activeVault, team: { ...this.s.activeVault.team, role: info.team.role } },
            });
          }
          if (info.team.epoch && this.activeEpoch && info.team.epoch > this.activeEpoch && this.s.activeVault) {
            this.running = false;
            await this.openTeamSpace(this.s.activeVault);
            return;
          }
        }
      }
      const r = await this.sync.sync();
      this.set({ status: 'idle', lastSync: this.nowFn(), waiting: r.waiting, ...(r.dropped.length ? { notice: r.dropped[0] } : {}) });
    } catch (err) {
      if (
        err instanceof SyncHttpError &&
        (err.status === 402 || (err.status === 403 && err.code !== 'viewer_read_only' && err.code !== 'seats_exceeded'))
      ) {
        this.stopChannels();
        this.set({
          phase: 'upgrade',
          status: 'problem',
          problem: 'Ironleaf Phone requires an active paid sync plan (Standard, Plus, Pro, or Teams).',
          waiting: this.sync?.pending() ?? 0,
        });
        return;
      }
      const signedOut = err instanceof SyncHttpError && err.status === 401;
      const offline = !(err instanceof SyncHttpError) || err.status >= 500;
      this.set({
        status: signedOut ? 'signed-out' : offline ? 'offline' : 'problem',
        problem: signedOut || offline ? '' : (err as Error).message,
        waiting: this.sync?.pending() ?? 0,
      });
    } finally {
      this.running = false;
      await this.refresh();
    }
  }

  private assertWritable() {
    if (!this.sync) throw new Error('Open a vault first.');
    if (this.s.readOnly || this.sync.isReadOnly()) throw new ReadOnlyVaultError();
  }

  // ---- Changes from the screens -----------------------------------------------------------------------------------

  async tick(t: Pick<VaultTask, 'path' | 'line' | 'text'>, done: boolean): Promise<void> {
    this.assertWritable();
    await this.sync!.tick(t.path, t.line, t.text, done);
    await this.refresh();
    this.kick();
  }

  /** Saves full edited Markdown content of a note back through the E2EE sync engine. */
  async saveNote(path: string, text: string): Promise<void> {
    this.assertWritable();
    await this.sync!.write(path, text);
    await this.refresh();
    this.kick();
  }

  /** Toggles a checkbox directly from Read Mode (1 tap) and queues/syncs via E2EE. */
  async toggleNoteCheckbox(path: string, line: number, text: string, done: boolean): Promise<void> {
    this.assertWritable();
    if (text.trim()) {
      await this.sync!.tick(path, line, text, done);
    } else {
      const raw = await this.sync!.text(path, false);
      if (raw === null) return;
      const toggled = toggleCheckboxAtLine(raw, line);
      if (!toggled) return;
      await this.sync!.write(path, toggled.text);
    }
    await this.refresh();
    this.kick();
  }

  /** Resolves a local synced image asset inside the active vault (cached first; optional on-demand encrypted download). */
  async resolveVaultImage(
    notePath: string,
    ref: string,
    fetchIfMissing: boolean,
  ): Promise<{ bytes: Uint8Array<ArrayBuffer>; mime: string; path: string } | null> {
    if (!this.sync) return null;
    const resolved = resolveVaultAssetPath(notePath, ref, this.sync.files());
    if (!resolved) return null;
    const mime = safeImageMime(resolved);
    if (!mime) return null;
    const raw = await this.sync.read(resolved, fetchIfMissing).catch(() => null);
    if (!raw || !raw.length) return null;
    const owned = raw.buffer instanceof ArrayBuffer && raw.byteOffset === 0 && raw.byteLength === raw.buffer.byteLength
      ? (raw as Uint8Array<ArrayBuffer>)
      : new Uint8Array(raw);
    return { bytes: owned, mime, path: resolved };
  }

  // ---- Encrypted Team Channels ------------------------------------------------------------------------------------

  async openChannel(channelId: string | null): Promise<void> {
    await this.channelSession?.openChannel(channelId);
  }

  async refreshChannels(): Promise<void> {
    await this.channelSession?.refreshChannels();
  }

  async loadMoreChannelMessages(channelId: string): Promise<void> {
    const msgs = this.channelSession?.state.messagesByChannel[channelId];
    if (!msgs || !msgs.length) return;
    await this.channelSession?.loadMessages(channelId, { before: msgs[0]!.id });
  }

  async sendChannelMessage(channelId: string, body: string, parentId?: number | null): Promise<DecryptedChannelMessage> {
    this.assertWritable();
    if (!this.channelSession) throw new Error('Open a Team Space to message in channels.');
    return this.channelSession.sendMessage(channelId, body, parentId);
  }

  async toggleChannelReaction(channelId: string, msgId: number, emoji: string): Promise<void> {
    this.assertWritable();
    if (!this.channelSession) return;
    await this.channelSession.toggleReaction(channelId, msgId, emoji);
  }

  // ---- Web Push Alerts (Paid Only) --------------------------------------------------------------------------------

  async checkPushAvailability(): Promise<void> {
    this.ensureClients();
    if (!this.pushApi || !this.isOnlineFn()) return;
    try {
      const publicKey = await this.pushApi.getPublicKey();
      const stored = await this.kv.rawGet<StoredPushRecord>('push-subscription');
      let browserSubscribed = !!stored?.id;
      if (this.pushRegistration) {
        const reg = await this.pushRegistration().catch(() => null);
        const sub = await reg?.pushManager.getSubscription().catch(() => null);
        browserSubscribed = !!sub && !!stored?.id;
      } else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration('./').catch(() => undefined);
        const sub = await reg?.pushManager?.getSubscription().catch(() => null);
        if (sub && stored?.id) browserSubscribed = true;
        else if (!sub) browserSubscribed = false;
      }
      this.set({
        push: {
          ...this.s.push,
          checked: true,
          available: !!publicKey,
          publicKey,
          enabled: !!publicKey && browserSubscribed,
          error: '',
        },
      });
    } catch {
      this.set({
        push: { ...this.s.push, checked: true, available: false, publicKey: null, enabled: false },
      });
    }
  }

  async setPushEnabled(enable: boolean): Promise<boolean> {
    this.ensureClients();
    if (!this.pushApi) return false;
    const publicKey = this.s.push.publicKey;
    if (enable && !publicKey) return false;
    this.set({ push: { ...this.s.push, busy: true, error: '' } });
    try {
      if (enable) {
        const record = await enableWebPush({
          publicKey: publicKey!,
          api: this.pushApi,
          ...(this.s.accountDeviceId ? { deviceId: this.s.accountDeviceId } : {}),
          ...(this.pushRegistration
            ? {
                getRegistration: async () => {
                  const r = await this.pushRegistration!();
                  if (!r) throw new Error('Service worker registration unavailable.');
                  return r;
                },
              }
            : {}),
          ...(this.requestNotificationPermission ? { requestPermission: this.requestNotificationPermission } : {}),
        });
        await this.kv.rawPut('push-subscription', record);
        this.set({ push: { ...this.s.push, busy: false, enabled: true, error: '' } });
        this.say('Push alerts enabled for @mentions.');
        return true;
      }
      const stored = await this.kv.rawGet<StoredPushRecord>('push-subscription');
      await disableWebPush({
        api: this.pushApi,
        storedId: stored?.id ?? null,
        ...(this.pushRegistration ? { getRegistration: this.pushRegistration } : {}),
      });
      await this.kv.rawPut('push-subscription', null);
      this.set({ push: { ...this.s.push, busy: false, enabled: false, error: '' } });
      this.say('Push alerts turned off on this phone.');
      return false;
    } catch (err) {
      this.set({
        push: { ...this.s.push, busy: false, error: (err as Error).message },
      });
      return this.s.push.enabled;
    }
  }

  async append(path: string, lines: string[], heading?: string): Promise<void> {
    this.assertWritable();
    await this.sync!.append(path, lines, heading);
    await this.refresh();
    this.kick();
  }

  async create(path: string, bytes: Uint8Array): Promise<string> {
    this.assertWritable();
    const p = await this.sync!.create(path, bytes);
    await this.refresh();
    this.kick();
    return p;
  }

  /** Quick-adds a task (with optional YYYY-MM-DD due date) into Inbox.md. */
  async addTask(text: string, due?: string): Promise<void> {
    this.assertWritable();
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) return;
    const duePart = due && /^\d{4}-\d{2}-\d{2}$/.test(due) ? ` 📅 ${due}` : '';
    await this.append('Inbox.md', [`- [ ] ${clean}${duePart}`]);
  }

  /** Quick-captures a note: creates a new note when titled, else appends under Inbox.md. */
  async captureNote(input: { title?: string; body: string }): Promise<string> {
    this.assertWritable();
    const body = input.body.replace(/\r\n/g, '\n').trim();
    const title = (input.title ?? '').replace(/[\\/:*?"<>|#^[\]]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!body && !title) throw new Error('Write something first.');
    if (title) {
      const content = `# ${title}\n\n${body}\n`;
      return this.create(`${title}.md`, utf8(content));
    }
    const now = new Date(this.nowFn());
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const lines = body.split('\n');
    const formatted = [`- ${hhmm} ${lines[0]}`, ...lines.slice(1).map((l) => (l.trim() ? `  ${l}` : '  '))];
    await this.append('Inbox.md', formatted);
    return 'Inbox.md';
  }

  /** Queues an offline-capable meeting recording into `Phone recordings/` so the PC automatically writes up minutes + tasks. */
  async recordMeeting(input: { title?: string; began?: Date; ms: number; mime: string; bytes: Uint8Array }): Promise<{ note: string; audio: string }> {
    this.assertWritable();
    if (!input.bytes.length) throw new Error('The recording is empty.');
    const began = input.began ?? new Date(this.nowFn());
    const m = phoneMeeting({
      title: input.title,
      began,
      ms: Math.max(1000, input.ms),
      mime: input.mime || 'audio/webm',
      folder: PHONE_RECORDINGS_FOLDER,
    });
    const audioPath = await this.create(m.audio, input.bytes);
    const noteText = audioPath === m.audio ? m.text : m.text.split(m.audio).join(audioPath);
    const notePath = await this.create(m.note, utf8(noteText));
    this.say('Meeting recording queued. Ironleaf on your PC will write up summary, decisions, and tasks once synced.');
    this.kick(0);
    return { note: notePath, audio: audioPath };
  }

  async read(path: string): Promise<Uint8Array | null> {
    return this.sync?.read(path) ?? null;
  }

  destroy() {
    clearInterval(this.timer);
    clearTimeout(this.kickTimer);
    clearTimeout(this.refreshTimer);
    this.channelSession?.close();
    this.channelSession = null;
  }
}

export const textOf = (b: Uint8Array | null) => (b ? fromUtf8(b) : null);
export const bytesOf = (s: string) => utf8(s);
export { ReadOnlyVaultError };
