import { randomUUID } from 'node:crypto';
// SPDX-License-Identifier: AGPL-3.0-or-later
// Settings › Account and plan' IPC (`iteams:*`) and the parts handed to the core (core.ts): the account (sync/account.ts, the
// one seam to src/main/account), the cloud, this PC's team key sealed by the operating system, the open notes' sync,
// the team policy (policy.ts) and the opt-in audit upload (audit-upload.ts). Refreshed when Settings › Account and plan opens,
// when the account changes, and every 15 minutes while signed in with Teams.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { addAuditSink } from '../enterprise';
import { policyView, setTeamPolicy } from '../policy';
import { onSyncAccountChange, syncAccount } from '../sync/account';
import type { Protector, TeamSyncBinding } from '../sync/service';
import { DEFAULT_API } from '../sync/service';
import type { DeviceKeyPair } from '../sync/team-keys';
import { HttpTeamsApi, type TeamsApi } from './api';
import { AuditUploader } from './audit-upload';
import { TeamsCore, type DeviceKeyStore } from './core';
import type { TeamsView } from './view';

const EVERY_MS = 15 * 60_000;

export interface TeamsServiceDeps {
  handle(channel: string, fn: (...args: any[]) => unknown): void;
  send(channel: string, payload: unknown): void;
  dataDir: string;
  protect: Protector;
  sync: TeamSyncBinding | null;
  /** A development override of the cloud's API base (the account's own otherwise). */
  apiBase?: string;
  inviteWebPage?: string;
  log?(message: string): void;
  api?: TeamsApi;
  decorate?(view: TeamsView, core: TeamsCore): TeamsView;
  setSpaceStyle?(vaultId: string, style: { icon?: string; colour?: string }): Promise<void>;
  setNotice?(teamId: string, notePath: string | null): Promise<void>;
}

/** This PC's team key pair, sealed by the operating system in Ironleaf's data folder. */
export function sealedKeyStore(file: string, protect: Protector): DeviceKeyStore {
  return {
    available: () => protect.available(),
    async load() {
      try {
        const o = JSON.parse(await protect.decrypt(await fsp.readFile(file))) as { publicKey: string; privateKey: string; verified?: string[]; joins?: DeviceKeyPair['joins'] };
        return { ...o, joins: o.joins ?? [], verified: Array.isArray(o.verified) ? o.verified.filter((x) => typeof x === 'string') : [], publicKey: o.publicKey, privateKey: Buffer.from(o.privateKey, 'base64') } satisfies DeviceKeyPair;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw new Error('This PC could not open its saved Teams verification details.');
      }
    },
    async save(k) {
      if (!protect.available()) throw new Error('This PC can’t protect a team key.');
      await fsp.mkdir(path.dirname(file), { recursive: true });
      const tmp = `${file}.${randomUUID()}.tmp`;
      await fsp.writeFile(tmp, await protect.encrypt(JSON.stringify({ ...k, privateKey: k.privateKey.toString('base64') })));
      await fsp.rename(tmp, file);
    },
  };
}

export function registerTeams(d: TeamsServiceDeps): { stop(): void; refresh(team?: string): Promise<TeamsView>; core: TeamsCore } {
  const acct = () => syncAccount();
  const api = d.api ?? new HttpTeamsApi(() => d.apiBase ?? acct().apiBase?.() ?? DEFAULT_API, () => acct().getAccessToken().catch(() => null));
  let core: TeamsCore;
  const uploader = new AuditUploader({ target: () => core.auditTarget(), upload: (t, dev, events) => api.uploadAudit(t, dev, events), ...(d.log ? { log: d.log } : {}) });
  core = new TeamsCore({
    api,
    account: {
      signedIn: async () => !!(await acct().getAccessToken().catch(() => null)),
      hasEntitlement: (k) => !!acct().hasEntitlement(k as 'sync'),
      deviceId: () => acct().deviceId?.(),
      accountId: () => acct().accountId?.(),
    },
    keys: sealedKeyStore(path.join(d.dataDir, 'teams-device-key.bin'), d.protect),
    sync: d.sync,
    trustedInvitePage: (url) => {
      if (!d.inviteWebPage || url.protocol !== 'https:' || url.username || url.password) return false;
      const configured = URL.parse(d.inviteWebPage);
      const cloud = URL.parse(d.apiBase ?? acct().apiBase?.() ?? DEFAULT_API);
      return !!configured && !!cloud && configured.origin !== cloud.origin && url.origin === configured.origin && url.pathname === configured.pathname;
    },
    applyPolicy: (t) => setTeamPolicy(t),
    policyWords: (l) => policyView(l).locks.map((x) => x.words),
    audit: uploader,
    ...(d.log ? { log: d.log } : {}),
  });
  const detachSink = addAuditSink(uploader);
  const push = (value: TeamsView) => {
    const view = d.decorate?.(value, core) ?? value;
    d.send('iteams:changed', view);
    d.sync?.changed();
    return view;
  };
  const refresh = (team?: string) => core.refresh(team ? { team } : {}).then(push);

  d.handle('iteams:view', (team?: unknown) => refresh(typeof team === 'string' ? team : undefined));
  d.handle('iteams:pair', () => core.offerPair());
  d.handle('iteams:join', (value: unknown, code: unknown) => core.join(value, code).then(push));
  d.handle('iteams:invite-all', async (emails: unknown, role: unknown) => {
    const result = await core.inviteAll(emails, role);
    return { ...result, view: push(result.view) };
  });
  const admin = () => {
    const team = core.view().team;
    if (!team?.canAdmin) throw new Error('Only owners and admins can manage this team.');
    return team.id;
  };
  d.handle('iteams:company-signin', (action?: unknown, data?: unknown) => {
    if (action !== undefined && action !== 'domain' && action !== 'check' && action !== 'provider' && action !== 'test' && action !== 'require') throw new Error('Choose a company sign-in step.');
    return api.companySignIn?.(admin(), action, data);
  });
  d.handle('iteams:seats', async (seats: unknown) => {
    if (typeof seats !== 'number' || !Number.isInteger(seats) || seats < 3 || seats > 1000) throw new Error('Choose between 3 and 1,000 seats.');
    await api.changeSeats?.(admin(), seats);
    return refresh();
  });
  d.handle('iteams:devices', () => api.teamDevices?.(admin()) ?? []);
  d.handle('iteams:audit', () => api.teamAudit?.(admin()) ?? '');
  d.handle('iteams:policy', async (value: unknown) => {
    await api.putPolicy?.(admin(), value);
    return refresh();
  });
  d.handle('iteams:invite', (email: unknown, role: unknown) => core.invite(email, role).then(push));
  d.handle('iteams:revoke-invite', (id: unknown) => core.revokeInvite(id).then(push));
  d.handle('iteams:set-role', (accountId: unknown, role: unknown) => core.setRole(accountId, role).then(push));
  d.handle('iteams:remove', (accountId: unknown) => core.remove(accountId).then(push));
  d.handle('iteams:create-vault', (name: unknown) => core.createVault(name).then(push));
  d.handle('iteams:verify', (id: unknown, code: unknown) => core.verify(id, code).then(push));
  d.handle('iteams:join-vault', (id: unknown) => core.joinVault(id).then(push));
  d.handle('iteams:rotate', (id: unknown) => core.rotateNow(id).then(push));
  d.handle('iteams:upload-now', async () => (await uploader.flush(), push(core.view())));
  d.handle('iteams:space-style', async (vaultId: unknown, style: unknown) => {
    admin();
    if (typeof vaultId !== 'string' || !vaultId) throw new Error('Choose a shared space.');
    const raw = (style && typeof style === 'object' ? style : {}) as { icon?: unknown; colour?: unknown };
    await d.setSpaceStyle?.(vaultId, {
      ...(typeof raw.icon === 'string' ? { icon: raw.icon } : {}),
      ...(typeof raw.colour === 'string' ? { colour: raw.colour } : {}),
    });
    return push(core.view());
  });
  d.handle('iteams:notice', async (notePath: unknown) => {
    const team = core.view().team;
    if (!team?.isOwner) throw new Error('Only the team’s owner can pin a notice.');
    const clean = typeof notePath === 'string' && notePath.trim() ? notePath.trim() : null;
    await d.setNotice?.(team.id, clean);
    return push(core.view());
  });

  // The account changed (signed in or out, the plan read again): look again soon.
  let soon: NodeJS.Timeout | undefined;
  const offAccount = onSyncAccountChange(() => {
    clearTimeout(soon);
    soon = setTimeout(() => void refresh().catch(() => {}), 1500);
    soon.unref?.();
  });
  let last = 0;
  const timer = setInterval(() => {
    const now = Date.now();
    if (!core.pollQuickly() && now - last < EVERY_MS) return;
    last = now;
    void refresh().catch(() => {});
  }, 10_000);
  timer.unref?.();
  return {
    core,
    refresh,
    stop() {
      clearInterval(timer);
      clearTimeout(soon);
      offAccount();
      detachSink();
      uploader.stop();
      void uploader.flush().catch(() => {});
    },
  };
}
