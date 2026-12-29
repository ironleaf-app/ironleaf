// SPDX-License-Identifier: AGPL-3.0-or-later
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { isPrivatePath } from '../../shared/private';
import type { LiveUpdate } from '../../shared/biz-live-wire';
import type { Vault } from '../vault';
import { NoteSyncScope } from '../sync/biz-live-scope';
import { commentSidecarNote } from '../sync/biz-live-base';
import { asideIn, FileStateStore, SyncEngine, SyncRunner } from '../sync/engine';
import { FsWriter } from '../sync/local';
import { SyncHttpError, type SyncApi } from '../sync/protocol';
import type { SyncServiceDeps } from '../sync/service';
import { TeamKeyRing, type Ring } from '../sync/team-keys';
import { physicalPath, spaceMounts, type SpaceMount } from './space-paths';

type Access = 'edit' | 'read' | 'removed';

export async function checkTeamVault(api: SyncApi, scope: NoteSyncScope, access: (role: Access) => void, needsKey: () => void): Promise<boolean> {
  try {
    const info = await api.vault(scope.live.vaultId);
    if (!info.team || info.team.id !== scope.options.team) {
      access('removed');
      return false;
    }
    access(info.team.role === 'viewer' ? 'read' : 'edit');
    if (info.team.epoch && info.team.epoch > scope.live.epoch) {
      needsKey();
      return false;
    }
    return true;
  } catch (err) {
    if (err instanceof SyncHttpError && [401, 403, 404].includes(err.status)) access('removed');
    return false;
  }
}

interface SpaceSyncDeps extends Pick<SyncServiceDeps, 'dataDir' | 'device' | 'mayWrite' | 'applied' | 'leaveBack' | 'log' | 'needsKey' | 'protect' | 'keepVersions'> {
  api: SyncApi;
  token(): Promise<string | null>;
  apiBase(): string;
  author(): string;
  keyDevice(): string | undefined;
  update(update: LiveUpdate): void;
  activityChanged(): void;
  stateFile(root: string): string;
  ring(id: string, team: string): Promise<Ring | null>;
}

export class SpaceSync {
  private readonly scopes = new Map<string, NoteSyncScope>();
  private readonly access = new Map<string, Access>();
  private readonly registered = new Set<string>();
  private readonly detach = new Map<string, () => void>();
  private queue = Promise.resolve();

  constructor(private readonly d: SpaceSyncDeps) {}

  scope(id: string): NoteSyncScope | undefined {
    return this.scopes.get(id);
  }

  all(): Iterable<NoteSyncScope> {
    return this.scopes.values();
  }

  canEdit(id: string): boolean {
    return this.access.get(id) === 'edit';
  }

  setRole(team: string, access: Access, root: string): void {
    for (const mount of spaceMounts(this.d.dataDir, root)) {
      if (mount.team === team) this.setAccess(mount.id, access);
    }
  }

  private setAccess(id: string, access: Access): void {
    if (this.access.get(id) === access) return;
    this.access.set(id, access);
    const scope = this.scope(id);
    scope?.setAccess(access);
    scope?.runner?.kick(0);
  }

  sync(vault: Vault | null): Promise<void> {
    return this.schedule(async () => {
      for (const off of this.detach.values()) off();
      this.detach.clear();
      await Promise.all([...this.scopes.values()].map(async (scope) => {
        await scope.runner?.stop();
        await scope.stop();
      }));
      this.scopes.clear();
      this.access.clear();
      this.registered.clear();
      this.d.activityChanged();
      if (!vault) return;
      await Promise.all(spaceMounts(this.d.dataDir, vault.root).map((mount) => this.start(vault, mount).catch(() => {
        this.d.log?.('A shared space could not start syncing.');
      })));
    });
  }

  restart(vault: Vault, mount: SpaceMount): Promise<void> {
    return this.schedule(async () => {
      this.detach.get(mount.id)?.();
      await this.scope(mount.id)?.runner?.stop();
      await this.start(vault, mount);
    });
  }

  private schedule(work: () => Promise<void>): Promise<void> {
    const next = this.queue.then(work);
    this.queue = next.catch(() => {});
    return next;
  }

  private async start(vault: Vault, mount: SpaceMount): Promise<void> {
    const { api, device } = this.d;
    const ring = await this.d.ring(mount.id, mount.team);
    if (!ring || !await physicalPath(vault.root, mount.folder)) return;
    const root = path.join(vault.root, ...mount.folder.split('/'));
    await fs.mkdir(root, { recursive: true });
    const keys = new TeamKeyRing(ring, mount.id);
    const state = this.d.stateFile(root);
    const dir = path.dirname(state);
    const aside = asideIn(path.join(dir, 'replaced'));
    const needsKey = () => this.d.needsKey?.(mount.team, mount.id);
    const include = (rel: string) => {
      const note = commentSidecarNote(rel);
      return note ? !isPrivatePath(note) : !rel.startsWith('.') && !isPrivatePath(rel);
    };
    let scope = this.scope(mount.id);
    if (!scope) {
      const ready = async () => {
        const current = this.scope(mount.id);
        if (!current) return false;
        const ok = await checkTeamVault(api, current, (access) => this.setAccess(mount.id, access), needsKey);
        if (!ok) return false;
        if (this.canEdit(mount.id) && !this.registered.has(mount.id)) {
          await api.addDevice(mount.id, device.id, current.live.keys.sealDeviceName(device.id, device.name));
          this.registered.add(mount.id);
        }
        return true;
      };
      scope = new NoteSyncScope({
        ...this.d, dir, root, folder: mount.folder, team: mount.team, name: this.d.author, device: device.id,
        initialAccess: 'read', excluded: () => [], paused: () => false, ready,
      }, keys, ring.epoch);
      await scope.activity.load();
      this.scopes.set(mount.id, scope);
      const access = this.access.get(mount.id);
      if (access) scope.setAccess(access);
      this.d.activityChanged();
    }
    const active = scope;
    const inLibrary = (rel: string) => active.libraryPath(rel);
    const engine = new SyncEngine({
      api, keys, root, device, include,
      excluded: () => [],
      pathAllowed: (rel) => physicalPath(vault.root, inLibrary(rel)),
      readOnly: () => !this.canEdit(mount.id),
      needsKey,
      writer: new FsWriter(root, { deviceName: device.name, trash: async (abs, rel) => {
        await aside(rel, await fs.readFile(abs));
        await fs.rm(abs);
      } }),
      store: new FileStateStore(state),
      arriving: async (rel) => !/\.md$/i.test(rel) || !(await this.d.leaveBack?.(inLibrary(rel))),
      applied: (rels, moves) => this.d.applied(rels.map(inLibrary), moves.map(([from, to]) => [inLibrary(from), inLibrary(to)])),
      log: this.d.log,
      ...active.hooks(keys, this.d.keepVersions),
    });
    const runner = new SyncRunner({
      engine, api, vaultId: mount.id, deviceId: device.id,
      gate: async () => !!await this.d.token() && !!await this.d.mayWrite() && !!await physicalPath(vault.root, mount.folder) && !!await active.options.ready?.(),
    });
    const kick = () => runner.kick();
    vault.on('change', kick);
    vault.on('rescan', kick);
    this.detach.set(mount.id, () => { vault.off('change', kick); vault.off('rescan', kick); });
    active.engine = engine;
    active.runner = runner;
    if (active.live.epoch !== ring.epoch) active.live.rekey(keys, ring.epoch);
    runner.start();
  }
}
