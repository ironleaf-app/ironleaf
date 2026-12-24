// SPDX-License-Identifier: AGPL-3.0-or-later
// Ironleaf Teams in the app (Ironleaf Cloud's docs/TEAMS.md, docs/SYNC.md § Teams): the team, its members, roles and
// invites, its shared vaults and their keys, and its policy. No Electron here: service.ts hands in the protected store
// and the IPC, and the checks hand in a fake cloud.
//
// Keys: each PC has an X25519 key pair (team-keys.ts); the private half is sealed by the operating system and never
// leaves the PC, the public half is registered with this PC's account device. A team vault's key reaches a PC as a
// wrap to that public key. This PC, once it holds a vault's key, quietly does two jobs on each refresh:
//   - shares the key with member devices that have none yet (an admin: anyone's; a member: their own other PCs);
//   - an admin's PC makes a new key after someone left (the server marks the vault), wrapping it to every remaining
//     device, with the earlier keys sealed under it so newer members can still read what came before.
// The server only ever sees public keys, wraps and sealed envelopes.

import { createHash, randomUUID } from 'node:crypto';
import type { LoadedPolicy } from '../policy';
import type { TeamSyncBinding } from '../sync/service';
import { makeDeviceKeyPair, newTeamVault, openTeamName, parseTeamEnvelope, ringFrom, rotateRing, teamEnvelope, unwrapVaultKey, wrapVaultKey, type DeviceKeyPair, type Ring } from '../sync/team-keys';
import { TeamsError, type TeamDetail, type TeamsApi, type TeamVaultRow, type WrapOut } from './api';
import { spaceFolder } from './space-paths';
import { joinKey, joinLink, joinProof, makeJoinCode, parseJoinLink, sameMac, vaultProof, type JoinAuth, type JoinDevice, type JoinSecret } from './join-proof';
import { EMPTY_TEAMS_VIEW, type InviteResult, type InviteRole, type Role, type TeamsView } from './view';

export interface TeamsAccount {
  /** Signed in (a token can be had). */
  signedIn(): Promise<boolean>;
  hasEntitlement(key: string): boolean;
  /** This PC's id at the cloud (account device registration), once registered. */
  deviceId(): string | undefined;
  /** The account's id at the cloud, once /me has answered. */
  accountId(): string | undefined;
}

export interface DeviceKeyStore {
  /** Whether the OS can protect the private key here. */
  available(): boolean;
  load(): Promise<DeviceKeyPair | null>;
  save(k: DeviceKeyPair): Promise<void>;
}

export interface TeamsDeps {
  api: TeamsApi;
  account: TeamsAccount;
  keys: DeviceKeyStore;
  /** The open notes' sync (src/main/sync/service.ts); null when sync isn't there (checks). */
  sync: TeamSyncBinding | null;
  /** Applies the team's policy (policy.ts › setTeamPolicy) and returns the policy in force. */
  applyPolicy(t: { name: string; policy: unknown } | null): LoadedPolicy;
  /** The words of each policy lock, for the page. */
  policyWords(l: LoadedPolicy): string[];
  audit?: { waiting: number; sent: number; flush(): Promise<void> };
  log?(m: string): void;
  trustedInvitePage?(url: URL): boolean;
}

const emailOk = (e: string) => /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(e) && e.length <= 320;

function verificationCode(...fields: string[]): string {
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex').slice(0, 32).match(/.{4}/g)!.join('-');
}

export class TeamsCore {
  private v: TeamsView = EMPTY_TEAMS_VIEW;
  private selected: string | null = null;
  private detail: TeamDetail | null = null;
  private roster = new Map<string, import('./view').TeamsMemberView[]>();
  private rows: TeamVaultRow[] = [];
  private rings = new Map<string, Ring>();
  private names = new Map<string, string>();
  private context = '';
  private deviceCode(account: string, id: string, publicKey: string) {
    return verificationCode('device', this.selected!, account, id, publicKey);
  }
  private vaultCode(id: string, ring: Ring) {
    return verificationCode('vault', this.selected!, id, String(ring.epoch), ring.keys[String(ring.epoch)]!);
  }
  private trusted(scope: string, code: string): boolean {
    return this.device?.verified?.includes(JSON.stringify([this.context, scope, code])) ?? false;
  }
  private async remember(scope: string, code: string) {
    const entry = JSON.stringify([this.context, scope, code]);
    await this.updateDevice((device) => device.verified?.includes(entry) ? device : { ...device, verified: [...(device.verified ?? []), entry] });
  }
  private device: DeviceKeyPair | null = null;
  private saving = Promise.resolve();
  private pendingJoin: ReturnType<typeof parseJoinLink> = null;
  private joinError: string | undefined;

  private updateDevice(change: (device: DeviceKeyPair) => DeviceKeyPair): Promise<void> {
    const write = this.saving.then(async () => {
      const device = this.needKeys().keys;
      const next = change(device);
      if (next === device) return;
      await this.d.keys.save(next);
      this.device = next;
    });
    this.saving = write.catch(() => {});
    return write;
  }

  private get joins(): JoinSecret[] {
    const account = this.d.account.accountId();
    return this.device?.joins?.filter((join) => join.account === account) ?? [];
  }

  private async saveJoin(join: JoinSecret): Promise<void> {
    await this.updateDevice((device) => ({
      ...device,
      joins: [...(device.joins ?? []).filter((other) => other.invite !== join.invite || other.account !== join.account), join],
    }));
  }

  pollQuickly(): boolean {
    return this.v.status === 'ready' && (this.keyJobsPending ||
      this.joins.some((join) => join.team === this.selected && join.expires > Date.now() && join.offer && !join.offer.target) ||
      (!!this.v.joining && this.v.vaults.some((vault) => !vault.hasKey))
    );
  }

  async join(value: unknown, code?: unknown): Promise<TeamsView> {
    const intent = parseJoinLink(value, code);
    if (!intent) throw new Error('Paste the complete invite link, including the join code.');
    this.pendingJoin = intent;
    this.joinError = undefined;
    if (this.refreshing) await this.refreshing;
    return this.refresh();
  }

  private async submitJoin(): Promise<void> {
    const api = this.d.api;
    const me = this.me();
    const account = this.d.account.accountId();
    if (!me || !account || !api.submitJoinProof || !api.acceptInvite) return;
    const intent = this.pendingJoin;
    try {
      if (intent) {
        const accepted = intent.pair ? await api.acceptPair?.(intent.invite) : await api.acceptInvite(intent.invite);
        if (!accepted) throw new Error('PC pairing is unavailable on this service.');
        const expires = Date.parse(accepted.expiresAt);
        if (!(expires > Date.now())) throw new Error('This invite has expired. Ask for a new one or check by hand.');
        const key = await joinKey(intent.code, intent.invite, accepted.teamId);
        await this.saveJoin({ invite: intent.invite, team: accepted.teamId, expires, key, account, pair: intent.pair });
        if (this.pendingJoin === intent) this.pendingJoin = null;
        this.selected = accepted.teamId;
      }
      for (const join of this.joins) {
        if (join.offer || join.submitted || join.expires <= Date.now()) continue;
        const target = { account, device: me.device, publicKey: me.keys.publicKey };
        const proof = { ...target, invite: join.invite, proof: joinProof(join.key, join.team, target) };
        if (join.pair) await api.submitPairProof?.(proof);
        else await api.submitJoinProof(proof);
        await this.saveJoin({ ...join, submitted: true });
      }
    } catch (err) {
      this.joinError = (err as Error).message;
      return;
    }
    this.joinError = undefined;
  }

  private async checkJoinProofs(): Promise<void> {
    const team = this.selected!;
    const me = this.me();
    const api = this.d.api;
    if (!me) return;
    const offers = this.joins.filter((join) => join.team === team && join.expires > Date.now() && join.offer && !join.offer.target);
    const proofs = [
      ...(offers.some((join) => !join.pair) && this.isAdmin() && api.joinProofs ? await api.joinProofs(team) : []),
      ...(offers.some((join) => join.pair) && api.pairProofs ? await api.pairProofs(team, me.device) : []),
    ];
    for (const proof of proofs) {
      const join = offers.find((offer) => offer.invite === proof.invite);
      if (!join?.offer || join.offer.target || !this.detail?.members.some((member) => member.accountId === proof.account)) continue;
      if (join.pair && proof.account !== this.d.account.accountId()) continue;
      if (!sameMac(proof.proof, joinProof(join.key, team, proof))) continue;
      const target = { account: proof.account, device: proof.device, publicKey: proof.publicKey };
      join.offer = { ...join.offer, code: undefined, url: undefined, target };
      await this.saveJoin({ ...join });
    }
  }

  private offerFor(target: JoinDevice): JoinSecret | undefined {
    return this.joins.find((join) => {
      const pinned = join.offer?.target;
      return join.team === this.selected && join.expires > Date.now() && pinned?.account === target.account && pinned.device === target.device && pinned.publicKey === target.publicKey;
    });
  }

  /** The accounts in this PC's current view of the team: only their devices are ever given a key. */
  private inTeam(): Set<string> {
    return new Set(this.detail?.members.map((member) => member.accountId) ?? []);
  }

  /** A device given the key through its join proof stays trusted once the one-time join has run out (later rotations). */
  private async rememberJoined(vault: string, given: JoinDevice[]): Promise<void> {
    for (const t of given) {
      const code = this.deviceCode(t.account, t.device, t.publicKey);
      if (!this.trusted(vault, code)) await this.remember(vault, code);
    }
  }

  private confirmsJoin(row: TeamVaultRow, ring: Ring, device: string): boolean {
    const auth = row.joinAuth;
    if (!auth) return false;
    const join = this.joins.find((item) => !item.offer && item.team === this.selected && item.invite === auth.invite);
    return !!join && sameMac(auth.mac, vaultProof(join.key, row.id, row.epoch, this.vaultCode(row.id, ring), device));
  }

  private authenticateWrap(vault: string, ring: Ring, target: JoinDevice): JoinAuth | undefined {
    const join = this.offerFor(target);
    return join && { invite: join.invite, mac: vaultProof(join.key, vault, ring.epoch, this.vaultCode(vault, ring), target.device) };
  }

  private registered: string | null = null;
  private policyApplied: { teamId: string; updatedAt: number | null; words: string[]; audit: boolean; document?: unknown } | null = null;
  private notes: string[] = [];
  private refreshing: Promise<TeamsView> | null = null;
  private keyJobsPending = false;

  constructor(private readonly d: TeamsDeps) {}

  people() {
    return this.roster;
  }

  view(): TeamsView {
    return this.v;
  }

  /** The team whose policy asks for the audit upload (audit-upload.ts), or null: nothing is kept or sent. */
  auditTarget(): { teamId: string; deviceId: string | null } | null {
    return this.policyApplied?.audit ? { teamId: this.policyApplied.teamId, deviceId: this.d.account.deviceId() ?? null } : null;
  }

  private log(m: string): void {
    this.d.log?.(`Teams: ${m}`);
  }

  /** Reads everything again (and does the key jobs). Never throws; a problem is in view.error. */
  refresh(o: { team?: string } = {}): Promise<TeamsView> {
    if (this.refreshing && o.team) return this.refreshing.then(() => this.refresh(o));
    if (o.team) this.selected = o.team;
    this.refreshing ??= this.doRefresh().finally(() => (this.refreshing = null));
    return this.refreshing;
  }

  private async doRefresh(): Promise<TeamsView> {
    this.notes = [];
    try {
      if (!(await this.d.account.signedIn())) return this.reset('signed-out');
      const joining = this.pendingJoin || this.joins.some((join) => !join.offer && !join.submitted);
      if (joining) {
        await this.ensureDeviceKey();
        await this.submitJoin();
      }
      const teams = await this.d.api.teams();
      this.d.sync?.restrictTeams?.(teams.map((team) => team.id));
      if (!teams.length) return this.reset(await this.d.account.hasEntitlement('teams') ? 'no-team' : 'no-teams');
      const pick = teams.find((t) => t.id === this.selected) ?? teams[0]!;
      const context = JSON.stringify([pick.id, this.d.account.accountId(), this.d.account.deviceId()]);
      for (const team of teams) if (team.id !== pick.id) this.d.sync?.setRole?.(team.id, team.role !== 'viewer');
      if (context !== this.context) {
        this.rings.clear();
        this.names.clear();
        this.context = context;
      }
      this.selected = pick.id;
      this.detail = await this.d.api.team(pick.id);
      const mine = this.d.account.accountId();
      const readMembers = (detail: TeamDetail) => detail.members.map((member) => ({ accountId: member.accountId, name: member.name ?? '', email: member.email ?? '', role: member.role, me: member.accountId === mine }));
      const roster = await Promise.all(teams.map(async (team) => {
        const detail = team.id === pick.id ? this.detail : await this.d.api.team(team.id).catch(() => null);
        return [team.id, detail ? readMembers(detail) : []] as const;
      }));
      this.roster = new Map(roster);

      this.d.sync?.setRole?.(pick.id, this.detail.role !== 'viewer');
      await this.applyPolicy(pick.id);
      await this.ensureDeviceKey();
      await this.checkJoinProofs();
      await this.loadVaults();
      await this.keyJobs();
      return this.build(teams.map((t) => ({ id: t.id, name: t.name })));
    } catch (err) {
      const msg = (err as Error).message;
      const isExpired = err instanceof TeamsError
        ? err.status === 401 || err.code === 'expired' || err.code === 'signed_out'
        : /access token is not valid|sign-in has run out|token.*expired/i.test(msg);
      const isOffline = err instanceof TeamsError
        ? err.status === 0 || err.code === 'offline'
        : /could not be reached|fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT/i.test(msg);
      this.log(`refresh: ${msg}`);
      this.v = {
        ...this.v,
        error: isExpired ? 'Your sign-in has run out.' : msg,
        authExpired: isExpired,
        offline: isOffline,
        notes: this.notes,
      };
      return this.v;
    }
  }

  private reset(status: TeamsView['status']): TeamsView {
    this.d.sync?.restrictTeams?.([]);
    this.rings.clear();
    this.names.clear();
    this.context = '';
    this.detail = null;
    this.roster.clear();
    this.rows = [];
    if (this.policyApplied) this.d.applyPolicy(null);
    this.policyApplied = null;
    this.v = { ...EMPTY_TEAMS_VIEW, status, joinPending: !!this.pendingJoin, joinError: this.joinError, keyProtected: this.d.keys.available() };
    return this.v;
  }

  private async applyPolicy(teamId: string): Promise<void> {
    try {
      const p = await this.d.api.policy(teamId);
      if (!p.teamId || p.policy === null || p.policy === undefined) {
        if (this.policyApplied) this.d.applyPolicy(null);
        this.policyApplied = null;
        return;
      }
      const l = this.d.applyPolicy({ name: p.teamName ?? 'your team', policy: p.policy });
      this.policyApplied = { teamId: p.teamId, updatedAt: p.updatedAt ? Date.parse(p.updatedAt) || null : null, words: this.d.policyWords(l), audit: l.policy.audit?.uploadAgentAccess === true, document: p.policy };
    } catch (err) {
      // Offline: the policy applied this run stays as it is.
      if (!(err instanceof TeamsError && err.status === 0)) throw err;
      this.notes.push('Offline: the team’s policy stays as it was.');
    }
  }

  /** This PC's key pair (made once, kept by the OS) and its public half on this PC's account device. */
  private async ensureDeviceKey(): Promise<DeviceKeyPair | null> {
    if (!this.d.keys.available()) return null;
    this.device ??= await this.d.keys.load();
    if (!this.device) {
      this.device = makeDeviceKeyPair();
      await this.d.keys.save(this.device);
      this.log('made this PC’s team key');
    }
    const id = this.d.account.deviceId();
    if (id && this.registered !== `${id}:${this.device.publicKey}`) {
      await this.d.api.setDeviceKey(id, this.device.publicKey);
      this.registered = `${id}:${this.device.publicKey}`;
    }
    return this.device;
  }

  private me(): { device: string; keys: DeviceKeyPair } | null {
    const id = this.d.account.deviceId();
    return id && this.device ? { device: id, keys: this.device } : null;
  }

  /** The team's vaults, and the key ring of each this PC can open. */
  private async loadVaults(): Promise<void> {
    const me = this.me();
    this.rows = await this.d.api.teamVaults(this.selected!, me?.device ?? null);
    for (const row of this.rows) {
      try {
        const env = parseTeamEnvelope(row.envelope);
        let ring = this.rings.get(row.id) ?? (await this.d.sync?.ring(row.id, this.selected ?? undefined)) ?? null;
        if ((!ring || ring.epoch < row.epoch) && row.wrap && me) {
          const vk = unwrapVaultKey(row.wrap, me, row.id, row.epoch);
          const fresh = ringFrom(env, row.id, vk);
          if (fresh.epoch !== row.epoch) throw new Error('The vault version does not match.');
          if (ring) {
            if (Object.entries(ring.keys).some(([epoch, key]) => fresh.keys[epoch] !== key)) throw new Error('The shared vault does not match this PC’s verified history.');
          } else if (!this.trusted(row.id, this.vaultCode(row.id, fresh)) && !this.confirmsJoin(row, fresh, me.device)) continue;
          // Keep any older key this PC had that the envelope doesn't list.
          ring = { ...fresh, keys: { ...(ring?.keys ?? {}), ...fresh.keys } };
          await this.d.sync?.rekey(row.id, ring);
        }
        if (ring && ring.epoch === row.epoch) {
          this.rings.set(row.id, ring);
          this.names.set(row.id, openTeamName(env, row.id, ring));
        } else if (ring) this.rings.set(row.id, ring);
      } catch (err) {
        this.notes.push(`A team vault’s key couldn’t be opened on this PC (${(err as Error).message}).`);
      }
    }
  }

  private holdsCurrent(row: TeamVaultRow): Ring | null {
    const r = this.rings.get(row.id);
    return r && r.epoch === row.epoch ? r : null;
  }

  private role(): Role {
    return (this.detail?.role ?? 'member') as Role;
  }
  private isAdmin(): boolean {
    return this.role() === 'owner' || this.role() === 'admin';
  }

  private accepts(vault: string, account: string, id: string, publicKey: string): boolean {
    const me = this.me();
    if (me && account === this.d.account.accountId() && me.device === id && me.keys.publicKey === publicKey) return true;
    return !!this.offerFor({ account, device: id, publicKey }) || this.trusted(vault, this.deviceCode(account, id, publicKey));
  }

  async verify(vault: unknown, given: unknown): Promise<TeamsView> {
    const context = this.context;
    const row = this.rows.find((r) => r.id === vault);
    const code = typeof given === 'string' ? given.trim().toLowerCase() : '';
    if (!row || !/^(?:[a-f0-9]{4}-){7}[a-f0-9]{4}$/.test(code)) throw new Error('Enter the complete verification code from the other PC.');
    const ring = this.holdsCurrent(row);
    if (ring) {
      const { members } = await this.d.api.vaultMembers(row.id);
      const match = members.some((m) => (this.isAdmin() || m.account === this.d.account.accountId()) && m.devices.some((d) => d.publicKey && this.deviceCode(m.account, d.device, d.publicKey) === code));
      if (!match) throw new Error('That PC code does not match a current team device.');
    } else {
      const me = this.needKeys();
      if (!row.wrap) throw new Error('Ask someone with this vault to verify your PC first.');
      if (this.rings.has(row.id) || await this.d.sync?.ring(row.id, this.selected ?? undefined)) throw new Error('The shared vault does not match this PC’s verified history.');
      const candidate = ringFrom(parseTeamEnvelope(row.envelope), row.id, unwrapVaultKey(row.wrap, me, row.id, row.epoch));
      if (candidate.epoch !== row.epoch || this.vaultCode(row.id, candidate) !== code) throw new Error('That code does not match the shared vault.');
    }
    if (this.context !== context || this.selected !== this.detail?.id || !await this.d.account.signedIn()) throw new Error('Open the current team and verify again.');
    await this.remember(row.id, code);
    return this.refresh();
  }

  /** Rotation after someone left (admins), then the key shared with devices that have none. */
  private async keyJobs(): Promise<void> {
    this.keyJobsPending = false;
    const me = this.me();
    if (!me) return;
    for (const row of this.rows) {
      const ring = this.holdsCurrent(row);
      if (!ring) continue;
      try {
        if (row.rotationNeeded && this.isAdmin()) {
          await this.rotate(row, ring);
          this.notes.push(`Made a new key for ${this.names.get(row.id) ?? 'a team vault'} after someone left.`);
          continue;
        }
        const n = await this.share(row.id, ring);
        if (n) this.notes.push(`Gave ${n} PC${n === 1 ? '' : 's'} the key to ${this.names.get(row.id) ?? 'a team vault'}.`);
      } catch (err) {
        this.keyJobsPending = true;
        this.notes.push(`${this.names.get(row.id) ?? 'A team vault'}: ${(err as Error).message}`);
      }
    }
  }

  /** Wraps the current key for member devices that have a public key and no wrap (members: their own only). */
  private async share(vaultId: string, ring: Ring): Promise<number> {
    const m = await this.d.api.vaultMembers(vaultId);
    if (m.epoch !== ring.epoch) return 0;
    const vk = Buffer.from(ring.keys[String(ring.epoch)]!, 'base64');
    const mine = this.d.account.accountId();
    const team = this.inTeam();
    const wraps: WrapOut[] = [];
    const joined: JoinDevice[] = [];
    for (const member of m.members) {
      if (!this.isAdmin() && member.account !== mine) continue;
      // The server's list alone never decides: someone removed from the team gets nothing, whatever was verified before.
      if (!team.has(member.account)) continue;
      for (const dev of member.devices) {
        if (dev.hasKey || !dev.publicKey || !this.accepts(vaultId, member.account, dev.device, dev.publicKey)) continue;
        const target = { account: member.account, device: dev.device, publicKey: dev.publicKey };
        const joinAuth = this.authenticateWrap(vaultId, ring, target);
        if (joinAuth) joined.push(target);
        wraps.push({ device: dev.device, publicKey: dev.publicKey, wrap: wrapVaultKey(vk, { device: dev.device, publicKey: dev.publicKey }, vaultId, ring.epoch), joinAuth });
      }
    }
    if (wraps.length) await this.d.api.addWraps(vaultId, ring.epoch, wraps);
    await this.rememberJoined(vaultId, joined);
    return wraps.length;
  }

  /** A new key at the next epoch, wrapped to every remaining member device with a public key. */
  private async rotate(row: TeamVaultRow, ring: Ring): Promise<Ring> {
    const next = rotateRing(ring);
    const name = this.names.get(row.id) ?? 'Team vault';
    const vk = Buffer.from(next.keys[String(next.epoch)]!, 'base64');
    const m = await this.d.api.vaultMembers(row.id);
    const team = this.inTeam();
    const wraps: WrapOut[] = [];
    const joined: JoinDevice[] = [];
    for (const member of m.members) {
      if (!team.has(member.account)) continue; // the one who left, even if the server still lists them
      for (const dev of member.devices) {
        if (!dev.publicKey || !this.accepts(row.id, member.account, dev.device, dev.publicKey)) continue;
        const target = { account: member.account, device: dev.device, publicKey: dev.publicKey };
        const joinAuth = this.authenticateWrap(row.id, next, target);
        if (joinAuth) joined.push(target);
        wraps.push({ device: dev.device, publicKey: dev.publicKey, wrap: wrapVaultKey(vk, { device: dev.device, publicKey: dev.publicKey }, row.id, next.epoch), joinAuth });
      }
    }
    await this.d.api.rotate(row.id, next.epoch, JSON.stringify(teamEnvelope(next, row.id, name)), wraps);
    await this.rememberJoined(row.id, joined);
    this.rings.set(row.id, next);
    row.epoch = next.epoch;
    row.rotationNeeded = false;
    await this.d.sync?.rekey(row.id, next);
    this.log(`rotated a team vault's key (epoch ${next.epoch}, ${wraps.length} devices)`);
    return next;
  }

  private build(teams: { id: string; name: string }[]): TeamsView {
    const t = this.detail!;
    const mine = this.d.account.accountId();
    const here = this.d.sync?.current() ?? null;
    this.v = {
      status: 'ready',
      joinPending: !!this.pendingJoin,
      joinError: this.joinError,
      joining: this.joins.some((join) => !join.offer && join.team === t.id && join.expires > Date.now()),
      deviceCode: this.device && this.d.account.deviceId() && this.d.account.accountId() ? this.deviceCode(this.d.account.accountId()!, this.d.account.deviceId()!, this.device.publicKey) : undefined,
      notes: this.notes,
      teams,
      team: { id: t.id, name: t.name, role: t.role, seats: t.seats, seatsUsed: t.seatsUsed, sso: !!t.zitadelOrgId, canAdmin: this.isAdmin(), isOwner: t.role === 'owner' },
      members: t.members.map((m) => ({ accountId: m.accountId, name: m.name ?? '', email: m.email ?? '', role: m.role, me: m.accountId === mine, waiting: this.joins.some((join) => join.team === t.id && join.offer && !join.offer.target && join.expires > Date.now() && join.offer.email === m.email) })),
      invites: [
        ...(t.invites ?? []).map((invite) => ({ ...invite, expires: Date.parse(invite.expiresAt) || 0 })),
        ...this.joins.filter((join) => join.team === t.id && join.offer?.email && join.offer.role && !join.offer.target && join.expires > Date.now()
          && !(t.invites ?? []).some((invite) => invite.id === join.invite)
          && t.members.some((member) => member.email === join.offer?.email))
          .map((join) => ({ id: join.invite, email: join.offer!.email!, role: join.offer!.role!, expires: join.expires })),
      ].map((invite) => {
        const offer = this.joins.find((join) => join.invite === invite.id && join.team === t.id && join.expires > Date.now())?.offer;
        return { id: invite.id, email: invite.email, role: invite.role, expires: invite.expires,
          accepted: !(t.invites ?? []).some((open) => open.id === invite.id),
          ...(offer?.code && { code: offer.code, link: joinLink(invite.id, offer.code), website: offer.url }) };
      }),
      vaults: this.rows.map((r) => ({ id: r.id, code: this.holdsCurrent(r) ? this.vaultCode(r.id, this.holdsCurrent(r)!) : undefined, name: this.holdsCurrent(r) ? (this.names.get(r.id) ?? null) : null, epoch: r.epoch, rotationNeeded: r.rotationNeeded, hasKey: !!this.holdsCurrent(r), folder: this.d.sync?.folder?.(r.id), here: !!this.d.sync?.folder?.(r.id) || (!!here && here.on && here.vaultId === r.id) })),
      here: { notesOpen: !!here, syncOn: !!here?.on, teamVault: here?.on && here.teamId ? here.vaultId : null },
      policy: { document: this.isAdmin() ? this.policyApplied?.document : undefined, applied: !!this.policyApplied, words: this.policyApplied?.words ?? [], updatedAt: this.policyApplied?.updatedAt ?? null },
      audit: { on: !!this.policyApplied?.audit, waiting: this.d.audit?.waiting ?? 0, sent: this.d.audit?.sent ?? 0 },
      keyProtected: this.d.keys.available(),
    };
    return this.v;
  }

  // ── Admin console basics ──────────────────────────────────────────────────────────────────────────────────────────

  private async act(fn: (teamId: string) => Promise<unknown>): Promise<TeamsView> {
    if (!this.selected || !this.detail) throw new Error('Open Settings › Account and plan once you’re in a team.');
    await fn(this.selected);
    return this.refresh();
  }

  async inviteAll(value: unknown, role: unknown): Promise<{ view: TeamsView; results: InviteResult[] }> {
    if (typeof value !== 'string' || value.length > 16_000) throw new Error('Paste up to 100 email addresses at a time.');
    const addresses = value.match(/(?:"[^"]*"|<[^>]*>|[^,\r\n])+/g)?.map((part) => part.trim()).filter(Boolean) ?? [];
    if (!addresses.length || addresses.length > 100) throw new Error('Paste between 1 and 100 email addresses.');
    const results: InviteResult[] = [];
    const seen = new Set<string>();
    const view = await this.act(async (team) => {
      for (const address of addresses) {
        const email = (address.match(/<([^<>]+)>$/)?.[1] ?? address).trim().toLowerCase();
        try {
          if (!emailOk(email)) throw new Error('Enter a complete email address.');
          if (seen.has(email)) throw new Error('This address was already listed.');
          seen.add(email);
          await this.sendInvite(team, email, role === 'admin' || role === 'viewer' ? role : 'member');
          results.push({ address, success: true });
        } catch (err) {
          results.push({ address, success: false, problem: (err as Error).message });
        }
      }
    });
    return { view, results };
  }

  invite(email: unknown, role: unknown): Promise<TeamsView> {
    const address = String(email ?? '').trim().toLowerCase();
    if (!emailOk(address)) throw new Error('Type the person’s email address.');
    return this.act((team) => this.sendInvite(team, address, role === 'admin' || role === 'viewer' ? role : 'member'));
  }

  async offerPair(): Promise<{ link: string; code: string }> {
    const me = this.needKeys();
    const account = this.d.account.accountId();
    const team = this.selected;
    if (!team || !account || !this.d.api.offerPair) throw new Error('Open a team on this PC first.');
    const created = await this.d.api.offerPair(team, me.device);
    const code = makeJoinCode();
    await this.saveJoin({ invite: created.id, team, account, key: await joinKey(code, created.id, team), expires: Date.parse(created.expiresAt), pair: true, offer: { code } });
    return { link: joinLink(created.id, code, true), code };
  }

  private async sendInvite(team: string, email: string, role: InviteRole): Promise<void> {
    if (!this.d.api.joinProofs) {
      await this.d.api.invite(team, email, role);
      return;
    }
    const account = this.d.account.accountId();
    this.needKeys();
    if (!account) throw new Error('Sign in before inviting someone.');
    const code = makeJoinCode();
    const created = await this.d.api.invite(team, email, role);
    try {
      const expires = Date.parse(created.expiresAt);
      const key = await joinKey(code, created.id, team);
      let url: string | undefined;
      if (created.joinUrl) {
        const link = new URL(created.joinUrl);
        if (this.d.trustedInvitePage?.(link) && link.searchParams.get('invite') === created.id) {
          link.hash = code;
          url = link.href;
        }
      }
      await this.saveJoin({ invite: created.id, team, account, expires, key, offer: { code, url, email, role } });
    } catch {
      await this.d.api.revokeInvite(team, created.id).catch(() => {});
      throw new Error('This PC could not save the join code. Try inviting the person again.');
    }
  }

  revokeInvite(id: unknown): Promise<TeamsView> {
    return this.act(async (team) => {
      const invite = String(id ?? '');
      await this.d.api.revokeInvite(team, invite);
      await this.updateDevice((device) => ({ ...device, joins: (device.joins ?? []).filter((join) => join.invite !== invite || join.team !== team) }));
    });
  }

  setRole(accountId: unknown, role: unknown): Promise<TeamsView> {
    if (role !== 'admin' && role !== 'member' && role !== 'viewer' && role !== 'owner') throw new Error('Choose a role.');
    return this.act((t) => this.d.api.setRole(t, String(accountId ?? ''), role));
  }

  remove(accountId: unknown): Promise<TeamsView> {
    return this.act((t) => this.d.api.removeMember(t, String(accountId ?? '')));
  }

  // ── Shared vaults ─────────────────────────────────────────────────────────────────────────────────────────────────

  private needKeys(): { device: string; keys: DeviceKeyPair } {
    if (!this.d.keys.available()) throw new Error('This PC can’t protect a team key (no system keyring), so team vaults can’t be used here.');
    const me = this.me();
    if (!me) throw new Error('This PC isn’t registered with your account yet. Open Settings › Account and plan, then try again.');
    return me;
  }

  /** Makes a team vault from the open notes (admins), wraps its key for every member device, and starts syncing. */
  async createVault(name: unknown): Promise<TeamsView> {
    const n = String(name ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 100);
    if (!n) throw new Error('Give the shared vault a name.');
    if (!this.isAdmin()) throw new Error('Only the team’s owners and admins make shared vaults.');
    const here = this.d.sync?.current();
    if (this.d.sync && !here) throw new Error('Open the notes folder to share first.');
    if (this.d.sync?.mount) spaceFolder(n);
    else if (here?.on) throw new Error('These notes already sync. Turn sync off in Settings › Backup and sync first, or open another notes folder.');
    const me = this.needKeys();
    const id = randomUUID();
    const { ring, envelope } = newTeamVault(id, n);
    const vk = Buffer.from(ring.keys['1']!, 'base64');
    await this.d.api.createTeamVault({ id, teamId: this.selected!, envelope: JSON.stringify(envelope), wraps: [{ device: me.device, publicKey: me.keys.publicKey, wrap: wrapVaultKey(vk, { device: me.device, publicKey: me.keys.publicKey }, id, 1) }] });
    this.rings.set(id, ring);
    this.names.set(id, n);
    await this.share(id, ring).catch((err) => this.notes.push(`Shared with the team at the next refresh (${(err as Error).message}).`));
    await this.mount(id, n, ring);
    this.log('made a team vault');
    return this.refresh();
  }

  /** Syncs the open notes with a team vault this PC holds the key to. */
  async joinVault(id: unknown): Promise<TeamsView> {
    const row = this.rows.find((r) => r.id === id);
    if (!row) throw new Error('That shared vault isn’t in your team.');
    const ring = this.holdsCurrent(row);
    if (!ring) throw new Error('Verify this PC and the shared vault in Settings › Account and plan first.');
    if (this.d.sync && !this.d.sync.current()) throw new Error('Open an empty notes folder (or the one to fill) first.');
    await this.mount(row.id, this.names.get(row.id) ?? 'Shared space', ring);
    return this.refresh();
  }

  private async mount(id: string, name: string, ring: Ring): Promise<void> {
    if (this.d.sync?.mount) await this.d.sync.mount(id, this.selected!, this.detail!.name, name, ring);
    else await this.d.sync?.begin(id, this.selected!, ring);
  }

  /** An admin's new key for a vault, now (also done by itself after someone leaves). */
  async rotateNow(id: unknown): Promise<TeamsView> {
    if (!this.isAdmin()) throw new Error('Only the team’s owners and admins change a vault’s key.');
    const row = this.rows.find((r) => r.id === id);
    const ring = row && this.holdsCurrent(row);
    if (!row || !ring) throw new Error('This PC doesn’t hold that vault’s key.');
    await this.rotate(row, ring);
    return this.refresh();
  }

  /** The ring this core holds for a vault (checks, and the engine that runs outside the app's sync). */
  ringOf(id: string): Ring | null {
    return this.rings.get(id) ?? null;
  }
}
