// SPDX-License-Identifier: AGPL-3.0-or-later
// Main-process Unified Notification Center: aggregates overdue & due-today tasks, upcoming Client Practice
// ATO/super deadlines (within 7 days), open @mentions in note comments, pending phone meeting write-ups,
// Team unread channels, Ironleaf Cloud notifications (/api/v1/notifications), and existing notices.
// Persists read and dismissed notification IDs cleanly in vault/app state.

import { randomUUID } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { CLIENT_TYPE, readClient, type Client } from '../shared/client-practice';
import { mentionsPerson, readComments, type CommentMention } from '../shared/comments';
import { isoOf } from '../shared/hub';
import {
  buildUnifiedNotifications,
  type CloudNotificationInput,
  type PendingPhoneWriteUp,
  type UnifiedNotificationsView,
  type UnreadChannelSummary,
} from '../shared/notifications';
import type { TaskNotice } from '../shared/notices';
import { readPhoneMeeting } from '../shared/phone-meeting';
import { isPrivatePath } from '../shared/private';
import type { VaultTask } from '../shared/tasks';
import type { NoteMeta } from '../shared/types';

export interface NotificationCenterDeps {
  vaultRoot: () => string | null;
  dataDir: string;
  /** Open/all vault tasks (e.g. from TasksService / VaultIndex). */
  getTasks: () => VaultTask[];
  /** Indexed note metadata & content accessor (VaultIndex). */
  getNotes: () => { meta: NoteMeta; content: string }[];
  /** Current user's display name for filtering @mentions (empty matches any open @mention). */
  meName?: () => string;
  /** Mounted team space folders (relative to vaultRoot) for scanning comment sidecars. */
  spaceFolders?: () => string[];
  /** Team channels unread summaries. */
  getUnreadChannels?: () => Promise<UnreadChannelSummary[]>;
  /** Existing reminders + host notices. */
  getExistingNotices?: () => TaskNotice[];
  /** Callbacks to keep legacy notices read/cleared in sync. */
  markLegacyRead?: (id?: string) => void;
  markLegacyUnread?: (id: string) => void;
  clearLegacy?: () => void;
  /** Optional Ironleaf Cloud API fetcher for `/api/v1/notifications`. */
  cloudApiBase?: () => string;
  cloudToken?: () => Promise<string | null>;
  fetchFn?: typeof fetch;
  now?: () => number;
}

interface PersistedState {
  readIds: string[];
  dismissedIds: string[];
}

const MAX_STORED_IDS = 1500;
const CLOUD_CACHE_MS = 60_000;

async function* walkCommentSidecars(dir: string): AsyncGenerator<string> {
  let entries: import('node:fs').Dirent[] = [];
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* walkCommentSidecars(full);
    else if (e.name.endsWith('.json')) yield full;
  }
}

export class NotificationCenter {
  private cloudCache: { at: number; items: CloudNotificationInput[] } | null = null;
  private stateCache: { file: string; readIds: Set<string>; dismissedIds: Set<string> } | null = null;

  constructor(private readonly d: NotificationCenterDeps) {}

  private now(): number {
    return this.d.now?.() ?? Date.now();
  }

  private stateFile(): string {
    const root = this.d.vaultRoot();
    return root
      ? path.join(root, '.neuralvault', 'notifications-state.json')
      : path.join(this.d.dataDir, 'notifications-state.json');
  }

  private async loadState(): Promise<{ file: string; readIds: Set<string>; dismissedIds: Set<string> }> {
    const file = this.stateFile();
    if (this.stateCache && this.stateCache.file === file) return this.stateCache;
    let readIds: string[] = [];
    let dismissedIds: string[] = [];
    try {
      const parsed = JSON.parse(await fsp.readFile(file, 'utf8')) as Partial<PersistedState>;
      if (Array.isArray(parsed.readIds)) readIds = parsed.readIds.filter((x): x is string => typeof x === 'string');
      if (Array.isArray(parsed.dismissedIds)) dismissedIds = parsed.dismissedIds.filter((x): x is string => typeof x === 'string');
    } catch {
      // Fresh state.
    }
    this.stateCache = {
      file,
      readIds: new Set(readIds.slice(-MAX_STORED_IDS)),
      dismissedIds: new Set(dismissedIds.slice(-MAX_STORED_IDS)),
    };
    return this.stateCache;
  }

  private async saveState(state: { file: string; readIds: Set<string>; dismissedIds: Set<string> }): Promise<void> {
    const payload: PersistedState = {
      readIds: [...state.readIds].slice(-MAX_STORED_IDS),
      dismissedIds: [...state.dismissedIds].slice(-MAX_STORED_IDS),
    };
    await fsp.mkdir(path.dirname(state.file), { recursive: true });
    const tmp = `${state.file}.${process.pid}.${randomUUID().slice(0, 6)}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(payload, null, 2), 'utf8');
    await fsp.rename(tmp, state.file);
  }

  private collectClients(notes: readonly { meta: NoteMeta; content: string }[]): Client[] {
    const clients: Client[] = [];
    for (const { meta, content } of notes) {
      if (isPrivatePath(meta.path) || /(^|\/)Templates\//.test(meta.path)) continue;
      const typeVal = String(meta.props?.type ?? '').trim().toLowerCase();
      if (typeVal !== CLIENT_TYPE) continue;
      clients.push(readClient({ path: meta.path, title: meta.label || meta.title, props: meta.props, content }));
    }
    return clients;
  }

  private collectPhoneWriteUps(notes: readonly { meta: NoteMeta; content: string }[]): PendingPhoneWriteUp[] {
    const out: PendingPhoneWriteUp[] = [];
    for (const { meta, content } of notes) {
      if (isPrivatePath(meta.path) || !content.includes('recorded-on')) continue;
      const phone = readPhoneMeeting(meta.path, content);
      if (phone && (phone.state === 'waiting' || phone.state === 'writing')) {
        out.push({
          note: phone.note,
          title: meta.label || meta.title,
          state: phone.state,
          recordedAt: meta.mtime,
        });
      }
    }
    return out;
  }

  private async collectCommentMentions(): Promise<CommentMention[]> {
    const root = this.d.vaultRoot();
    if (!root) return [];
    const me = this.d.meName?.().trim() ?? '';
    const roots = [
      { folder: '', dir: path.join(root, '.neuralvault', 'comments') },
      ...(this.d.spaceFolders?.() ?? []).map((folder) => ({
        folder,
        dir: path.join(root, ...folder.split('/'), '.neuralvault', 'comments'),
      })),
    ];
    const out: CommentMention[] = [];
    for (const { folder, dir } of roots) {
      for await (const file of walkCommentSidecars(dir)) {
        const rel = path.relative(dir, file).split(path.sep).join('/').replace(/\.json$/, '');
        const note = folder ? `${folder}/${rel}` : rel;
        if (isPrivatePath(rel) || isPrivatePath(note)) continue;
        try {
          const parsed = readComments(JSON.parse(await fsp.readFile(file, 'utf8')));
          for (const thread of parsed.threads) {
            if (thread.resolved) continue;
            for (const msg of thread.messages) {
              const matched = me
                ? mentionsPerson(msg.text, me)
                : /(?:^|[\s([{"'])@[A-Za-z][A-Za-z0-9._'-]{1,40}/.test(msg.text);
              if (matched) {
                out.push({
                  note,
                  thread: thread.id,
                  quote: thread.anchor.quote,
                  text: msg.text,
                  author: msg.author,
                  at: msg.at,
                  resolved: thread.resolved,
                });
              }
            }
          }
        } catch {
          // Skip unreadable sidecar.
        }
      }
    }
    return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 60);
  }

  private async collectCloudNotifications(): Promise<CloudNotificationInput[]> {
    if (!this.d.cloudApiBase || !this.d.cloudToken) return [];
    const now = this.now();
    if (this.cloudCache && now - this.cloudCache.at < CLOUD_CACHE_MS) {
      return this.cloudCache.items;
    }
    const token = await this.d.cloudToken().catch(() => null);
    if (!token) {
      this.cloudCache = { at: now, items: [] };
      return [];
    }
    const fetchFn = this.d.fetchFn ?? fetch;
    try {
      const res = await fetchFn(`${this.d.cloudApiBase().replace(/\/$/, '')}/notifications`, {
        method: 'GET',
        headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) {
        this.cloudCache = { at: now, items: [] };
        return [];
      }
      const raw = (await res.json()) as { notifications?: unknown[]; items?: unknown[] };
      const list = Array.isArray(raw?.notifications) ? raw.notifications : Array.isArray(raw?.items) ? raw.items : [];
      const items: CloudNotificationInput[] = [];
      for (const entry of list) {
        if (!entry || typeof entry !== 'object') continue;
        const r = entry as Record<string, unknown>;
        const id = typeof r.id === 'string' ? r.id : '';
        const title = typeof r.title === 'string' ? r.title : '';
        if (!id || !title) continue;
        const at = typeof r.at === 'number' ? r.at : typeof r.createdAt === 'number' ? r.createdAt : Date.parse(String(r.createdAt ?? r.at ?? '')) || now;
        items.push({
          id,
          title,
          body: typeof r.body === 'string' ? r.body : undefined,
          at,
          read: r.read === true,
          kind: typeof r.kind === 'string' ? r.kind : undefined,
          path: typeof r.path === 'string' ? r.path : undefined,
          channelId: typeof r.channelId === 'string' ? r.channelId : undefined,
        });
      }
      this.cloudCache = { at: now, items };
      return items;
    } catch {
      return this.cloudCache?.items ?? [];
    }
  }

  /** Invalidates cached cloud notifications & persisted state (e.g. when switching vaults). */
  reset(): void {
    this.cloudCache = null;
    this.stateCache = null;
  }

  async list(): Promise<UnifiedNotificationsView> {
    const now = this.now();
    const todayIso = isoOf(new Date(now));
    const state = await this.loadState();
    const notes = this.d.getNotes();
    const tasks = this.d.getTasks();
    const clients = this.collectClients(notes);
    const phoneWaiting = this.collectPhoneWriteUps(notes);
    const [commentMentions, teamChannels, cloudNotifications] = await Promise.all([
      this.collectCommentMentions(),
      this.d.getUnreadChannels?.().catch(() => []) ?? Promise.resolve([]),
      this.collectCloudNotifications(),
    ]);
    const existingNotices = this.d.getExistingNotices?.() ?? [];

    return buildUnifiedNotifications({
      todayIso,
      now,
      tasks,
      clients,
      commentMentions,
      phoneWaiting,
      teamChannels,
      cloudNotifications,
      existingNotices,
      readIds: state.readIds,
      dismissedIds: state.dismissedIds,
    });
  }

  /** Some of them read (by their ids), or all there are. */
  async markRead(ids?: readonly string[]): Promise<UnifiedNotificationsView> {
    const state = await this.loadState();
    if (ids) {
      for (const id of ids) {
        state.readIds.add(id);
        this.d.markLegacyRead?.(id);
      }
    } else {
      const current = await this.list();
      for (const item of current.items) state.readIds.add(item.id);
      this.d.markLegacyRead?.();
    }
    await this.saveState(state);
    return this.list();
  }

  /** Some of them off the list for good, or all there are. */
  async clear(ids?: readonly string[]): Promise<UnifiedNotificationsView> {
    const state = await this.loadState();
    for (const id of ids ?? (await this.list()).items.map((item) => item.id)) {
      state.dismissedIds.add(id);
      state.readIds.add(id);
      if (ids) this.d.markLegacyRead?.(id);
    }
    if (!ids) this.d.clearLegacy?.();
    await this.saveState(state);
    return this.list();
  }

  /** Those cleared by their ids are on the list again; the ones in `fresh` are new again too. */
  async back(ids: readonly string[], fresh: readonly string[]): Promise<UnifiedNotificationsView> {
    const state = await this.loadState();
    for (const id of ids) state.dismissedIds.delete(id);
    for (const id of fresh) {
      state.readIds.delete(id);
      this.d.markLegacyUnread?.(id);
    }
    await this.saveState(state);
    return this.list();
  }
}
