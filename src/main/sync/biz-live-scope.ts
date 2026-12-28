import path from 'node:path';
import { isPrivatePath } from '../../shared/private';
import { LiveActivity } from './biz-live-activity';
import { NoteBases } from './biz-live-base';
import { LiveEditing, type LiveScope } from './biz-live-service';
import type { VaultKeys } from './crypto';
import type { EngineDeps, SyncEngine, SyncRunner } from './engine';
import type { Protector } from './service';

interface ScopeOptions extends Omit<LiveScope, 'keys' | 'epoch' | 'base' | 'kick'> {
  folder: string;
  team?: string;
  dir: string;
  protect: Protector;
  activityChanged(): void;
}

export class NoteSyncScope {
  readonly live: LiveEditing;
  readonly activity: LiveActivity;
  engine?: SyncEngine;
  runner?: SyncRunner;
  private accessible = true;

  constructor(readonly options: ScopeOptions, keys: VaultKeys, epoch: number) {
    this.activity = new LiveActivity(path.join(options.dir, 'activity-' + keys.vaultId + '.bin'), options.protect, options.activityChanged);
    this.live = new LiveEditing({
      ...options, keys, epoch,
      base: async (rel) => {
        const text = await this.engine?.syncedNote(rel);
        return text == null ? null : text.replace(/^\uFEFF/, '');
      },
      kick: () => this.runner?.kick(),
      update: (update) => options.update({ ...update, path: this.libraryPath(update.path) }),
    });
  }

  libraryPath(rel: string): string {
    return this.options.folder ? `${this.options.folder}/${rel}` : rel;
  }

  private mapUpdate<T extends import('../../shared/biz-live-wire').LiveUpdate | null>(update: T): T {
    return update ? { ...update, path: this.libraryPath(update.path) } : update;
  }

  async open(rel: unknown, lease: unknown, display: unknown) {
    return this.mapUpdate(await this.live.open(rel, lease, display));
  }

  edit(rel: string, lease: string, before: unknown, after: unknown) {
    return this.mapUpdate(this.live.edit(rel, lease, before, after));
  }

  view() {
    if (!this.accessible) return { changes: [], unread: [] };
    const { changes, unread } = this.activity.view();
    return {
      changes: changes.map((change) => ({ ...change, path: this.libraryPath(change.path), vaultId: this.live.vaultId, teamId: this.options.team })),
      unread: unread.map((rel) => this.libraryPath(rel)),
    };
  }

  setAccess(access: 'edit' | 'read' | 'removed'): void {
    this.live.setAccess(access);
    if (this.accessible === (access === 'removed')) {
      this.accessible = access !== 'removed';
      this.options.activityChanged();
    }
  }

  hooks(keys: VaultKeys, keepVersions?: EngineDeps['keepVersions']): Partial<EngineDeps> {
    return {
      noteBases: new NoteBases(path.join(this.options.dir, 'note-bases-' + keys.vaultId), keys),
      ...(keepVersions ? { keepVersions: (rel, mine, theirs) => keepVersions(this.libraryPath(rel), mine, theirs) } : {}),
      mayUpload: (rel, hash) => this.live.mayUpload(rel, hash),
      liveSnapshot: (rel, local, remote) => this.live.matches(rel, local, remote) ? this.live.version(rel, remote) : undefined,
      author: (rel) => (rel && this.live.author(rel)) || this.options.name(),
      versionSeen: (change, meta) => {
        const rel = meta.path;
        if (!meta.deleted) this.live.synced(rel, meta.sha);
        if (!/\.(?:md|canvas|view\.json)$/i.test(rel) || rel.startsWith('.') || isPrivatePath(rel)) return;
        this.activity.record({ seq: change.seq, path: rel, at: change.at, deleted: meta.deleted === true,
          who: typeof meta.author === 'string' ? meta.author.slice(0, 80) : change.device === this.options.device ? 'You' : 'Another PC' });
        if (change.device === this.options.device) this.activity.read(rel);
      },
      activitySaved: () => this.activity.flush(),
    };
  }

  async stop(): Promise<void> {
    this.live.stop();
    await this.activity.flush();
  }
}
