// SPDX-License-Identifier: AGPL-3.0-or-later
// Modular IPC registration for Team Channels (`team-channels:*`), live team presence,
// Encrypted Channel Huddles (`teams:huddle-*`), and E2EE Channel File Attachments (`teams:channel-attach-*`).

import type { TeamPresenceMember, TeamPresenceStatus } from '../../shared/team-channels';
import {
  sanitizeAttachmentMetaList,
  type ActiveHuddle,
  type ChannelAttachmentDownloadResult,
  type ChannelAttachmentMeta,
  type ChannelAttachmentSaveResult,
  type HuddleLiveEvent,
  type HuddleSignalType,
} from '../../shared/team-huddles';
import type { TeamChannelsService } from '../teams/channels';
import type { TeamHuddlesService } from '../teams/huddles';
import type { IpcHandle } from './omni';

function asObj(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

function cleanStr(v: unknown, max = 500): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function cleanSignalType(v: unknown): HuddleSignalType | null {
  return v === 'offer' || v === 'answer' || v === 'ice' ? v : null;
}

export interface TeamChannelsIpcOpts {
  getPresence?: (teamId: string) => TeamPresenceMember[];
  setPresence?: (update: { status?: TeamPresenceStatus; activeRoom?: string | null }) => void;
  huddles?: TeamHuddlesService;
}

/** Registers IPC handlers for Encrypted Channel Huddles and E2EE Channel File Attachments. */
export function registerTeamHuddlesIpc(handle: IpcHandle, huddles: TeamHuddlesService): void {
  handle('teams:huddle-list', (teamId?: unknown) => {
    return huddles.listHuddles(typeof teamId === 'string' ? cleanStr(teamId, 120) : undefined);
  });

  handle('teams:huddle-join', (raw: unknown) => {
    const o = asObj(raw);
    const channelId = cleanStr(o.channelId, 160);
    if (!channelId) throw new Error('Choose a channel first.');
    return huddles.joinHuddle(cleanStr(o.teamId, 120) || undefined, channelId, {
      muted: typeof o.muted === 'boolean' ? o.muted : undefined,
      screenSharing: typeof o.screenSharing === 'boolean' ? o.screenSharing : undefined,
    });
  });

  handle('teams:huddle-leave', (raw: unknown) => {
    const o = asObj(raw);
    const channelId = cleanStr(o.channelId, 160);
    if (!channelId) return { ok: true };
    return huddles.leaveHuddle(cleanStr(o.teamId, 120) || undefined, channelId);
  });

  handle('teams:huddle-state', (raw: unknown) => {
    const o = asObj(raw);
    const channelId = cleanStr(o.channelId, 160);
    if (!channelId) return { ok: false };
    return huddles.updateHuddleState(cleanStr(o.teamId, 120) || undefined, channelId, {
      muted: typeof o.muted === 'boolean' ? o.muted : undefined,
      screenSharing: typeof o.screenSharing === 'boolean' ? o.screenSharing : undefined,
      speaking: typeof o.speaking === 'boolean' ? o.speaking : undefined,
    });
  });

  handle('teams:huddle-signal', (raw: unknown) => {
    const o = asObj(raw);
    const channelId = cleanStr(o.channelId, 160);
    const toUserId = cleanStr(o.toUserId, 160);
    const signalType = cleanSignalType(o.signalType);
    if (!channelId || !toUserId || !signalType) {
      throw new Error('Missing huddle signal target or type.');
    }
    return huddles.sendHuddleSignal(
      cleanStr(o.teamId, 120) || undefined,
      channelId,
      toUserId,
      signalType,
      o.payload,
    );
  });

  handle('teams:huddle-save-recap', (raw: unknown) => {
    const o = asObj(raw);
    const channelName = cleanStr(o.channelName, 120) || 'general';
    const noteMarkdown = typeof o.noteMarkdown === 'string' ? o.noteMarkdown.slice(0, 200_000) : '';
    if (!noteMarkdown.trim()) throw new Error('The huddle note is empty.');
    return huddles.saveHuddleRecap(cleanStr(o.teamId, 120) || undefined, channelName, noteMarkdown);
  });

  handle('teams:channel-attach-upload', (raw: unknown) => {
    const o = asObj(raw);
    const channelId = cleanStr(o.channelId, 160);
    const fileName = cleanStr(o.fileName, 240);
    const mime = cleanStr(o.mime, 140) || 'application/octet-stream';
    const bytesBase64 = typeof o.bytesBase64 === 'string' ? o.bytesBase64 : '';
    if (!channelId || !fileName || !bytesBase64) {
      throw new Error('Choose a file to attach first.');
    }
    return huddles.uploadAttachment(cleanStr(o.teamId, 120) || undefined, channelId, {
      fileName,
      mime,
      bytesBase64,
    });
  });

  handle('teams:channel-attach-download', (raw: unknown) => {
    const o = asObj(raw);
    const channelId = cleanStr(o.channelId, 160);
    const attachmentId = cleanStr(o.attachmentId, 160);
    const name = cleanStr(o.name, 240) || 'attachment';
    const mime = cleanStr(o.mime, 140) || 'application/octet-stream';
    const keyEpoch =
      typeof o.keyEpoch === 'number' && Number.isInteger(o.keyEpoch) && o.keyEpoch >= 1 ? o.keyEpoch : undefined;
    if (!channelId || !attachmentId) {
      throw new Error('Choose a file to download first.');
    }
    return huddles.downloadAttachment(cleanStr(o.teamId, 120) || undefined, channelId, attachmentId, {
      name,
      mime,
      keyEpoch,
    });
  });

  handle('teams:channel-attach-save', (raw: unknown) => {
    const o = asObj(raw);
    const channelId = cleanStr(o.channelId, 160);
    const attachmentId = cleanStr(o.attachmentId, 160);
    const name = cleanStr(o.name, 240) || 'attachment';
    const mime = cleanStr(o.mime, 140) || 'application/octet-stream';
    const keyEpoch =
      typeof o.keyEpoch === 'number' && Number.isInteger(o.keyEpoch) && o.keyEpoch >= 1 ? o.keyEpoch : undefined;
    if (!channelId || !attachmentId) {
      throw new Error('Choose a file to save first.');
    }
    return huddles.saveAttachmentToDisk(cleanStr(o.teamId, 120) || undefined, channelId, attachmentId, {
      name,
      mime,
      keyEpoch,
      openAfterSave: Boolean(o.openAfterSave),
    });
  });
}

/** Shared preload window API surface for Wave 2 wiring inside `src/main/teams/window-api.ts` or `src/preload/index.ts`. */
export interface TeamHuddlesWindowApi {
  listHuddles: (teamId?: string) => Promise<ActiveHuddle[]>;
  joinHuddle: (input: { teamId?: string; channelId: string; muted?: boolean; screenSharing?: boolean }) => Promise<ActiveHuddle>;
  leaveHuddle: (input: { teamId?: string; channelId: string }) => Promise<{ ok: boolean }>;
  updateHuddleState: (input: {
    teamId?: string;
    channelId: string;
    muted?: boolean;
    screenSharing?: boolean;
    speaking?: boolean;
  }) => Promise<{ ok: boolean }>;
  sendHuddleSignal: (input: {
    teamId?: string;
    channelId: string;
    toUserId: string;
    signalType: HuddleSignalType;
    payload: unknown;
  }) => Promise<{ sent: boolean }>;
  saveHuddleRecap: (input: { teamId?: string; channelName: string; noteMarkdown: string }) => Promise<{ path: string }>;
  onHuddleEvent: (cb: (event: HuddleLiveEvent) => void) => () => void;
  uploadAttachment: (input: {
    teamId?: string;
    channelId: string;
    fileName: string;
    mime: string;
    bytesBase64: string;
  }) => Promise<ChannelAttachmentMeta>;
  downloadAttachment: (input: {
    teamId?: string;
    channelId: string;
    attachmentId: string;
    name: string;
    mime: string;
    keyEpoch?: number;
  }) => Promise<ChannelAttachmentDownloadResult>;
  saveAttachment: (input: {
    teamId?: string;
    channelId: string;
    attachmentId: string;
    name: string;
    mime: string;
    keyEpoch?: number;
    openAfterSave?: boolean;
  }) => Promise<ChannelAttachmentSaveResult>;
}

export function registerTeamChannelsIpc(
  handle: IpcHandle,
  service: TeamChannelsService,
  opts: TeamChannelsIpcOpts = {},
): void {
  handle('team-channels:list', (teamId?: unknown) => {
    return service.listChannels(typeof teamId === 'string' ? teamId : undefined);
  });

  handle('team-channels:create', (raw: unknown) => {
    const o = asObj(raw);
    return service.createChannel({
      teamId: cleanStr(o.teamId, 120) || undefined,
      name: cleanStr(o.name, 80),
      topic: cleanStr(o.topic, 240) || undefined,
    });
  });

  handle('team-channels:messages', (channelId: unknown, optsRaw?: unknown) => {
    const id = cleanStr(channelId, 160);
    if (!id) return [];
    const o = asObj(optsRaw);
    return service.listMessages(id, {
      teamId: cleanStr(o.teamId, 120) || undefined,
      parentId: cleanStr(o.parentId, 160) || undefined,
    });
  });

  handle('team-channels:send', (raw: unknown) => {
    const o = asObj(raw);
    const channelId = cleanStr(o.channelId, 160);
    if (!channelId) throw new Error('Choose a channel first.');
    const kindRaw = cleanStr(o.kind, 32);
    const kind = kindRaw === 'recap' || kindRaw === 'decision' || kindRaw === 'task' ? kindRaw : 'message';
    const attachments = sanitizeAttachmentMetaList(o.attachments);
    return service.sendMessage({
      teamId: cleanStr(o.teamId, 120) || undefined,
      channelId,
      body: typeof o.body === 'string' ? o.body.slice(0, 16_000) : '',
      parentId: cleanStr(o.parentId, 160) || null,
      kind,
      meetingPath: cleanStr(o.meetingPath, 600) || undefined,
      ...(attachments ? { attachments } : {}),
    });
  });

  handle('team-channels:edit', (raw: unknown) => {
    const o = asObj(raw);
    const channelId = cleanStr(o.channelId, 160);
    const messageId = cleanStr(o.messageId, 160);
    if (!channelId || !messageId) throw new Error('Choose a message to edit.');
    return service.editMessage({
      teamId: cleanStr(o.teamId, 120) || undefined,
      channelId,
      messageId,
      body: typeof o.body === 'string' ? o.body.slice(0, 16_000) : '',
    });
  });

  handle('team-channels:delete', (raw: unknown) => {
    const o = asObj(raw);
    const channelId = cleanStr(o.channelId, 160);
    const messageId = cleanStr(o.messageId, 160);
    if (!channelId || !messageId) throw new Error('Choose a message to delete.');
    return service.deleteMessage({
      teamId: cleanStr(o.teamId, 120) || undefined,
      channelId,
      messageId,
    });
  });

  handle('team-channels:react', (raw: unknown) => {
    const o = asObj(raw);
    const channelId = cleanStr(o.channelId, 160);
    const messageId = cleanStr(o.messageId, 160);
    const emoji = cleanStr(o.emoji, 16);
    if (!channelId || !messageId || !emoji) throw new Error('Choose a reaction first.');
    return service.toggleReaction({
      teamId: cleanStr(o.teamId, 120) || undefined,
      channelId,
      messageId,
      emoji,
    });
  });

  handle('team-channels:pin', (raw: unknown) => {
    const o = asObj(raw);
    const channelId = cleanStr(o.channelId, 160);
    const messageId = cleanStr(o.messageId, 160);
    if (!channelId || !messageId) throw new Error('Choose a message to pin.');
    return service.togglePin({
      teamId: cleanStr(o.teamId, 120) || undefined,
      channelId,
      messageId,
    });
  });

  handle('team-channels:read', (channelId: unknown, teamId?: unknown, lastReadId?: unknown) => {
    const id = cleanStr(channelId, 160);
    if (!id) return { channelId: '', lastReadAt: Date.now(), lastReadId: 0 };
    const parsedLast =
      typeof lastReadId === 'number' && Number.isSafeInteger(lastReadId) && lastReadId >= 0 ? lastReadId : undefined;
    return service.markRead(id, typeof teamId === 'string' ? teamId : undefined, parsedLast);
  });

  handle('team-channels:to-task', (raw: unknown) => {
    const o = asObj(raw);
    const channelId = cleanStr(o.channelId, 160);
    const messageId = cleanStr(o.messageId, 160);
    if (!channelId || !messageId) throw new Error('Choose a message to turn into a task.');
    return service.convertToTask({
      teamId: cleanStr(o.teamId, 120) || undefined,
      channelId,
      messageId,
      targetPath: cleanStr(o.targetPath, 600) || undefined,
      assignee: cleanStr(o.assignee, 80) || undefined,
      due: cleanStr(o.due, 20) || undefined,
    });
  });

  handle('team-channels:to-decision', (raw: unknown) => {
    const o = asObj(raw);
    const channelId = cleanStr(o.channelId, 160);
    const messageId = cleanStr(o.messageId, 160);
    if (!channelId || !messageId) throw new Error('Choose a message to log as a decision.');
    return service.convertToDecision({
      teamId: cleanStr(o.teamId, 120) || undefined,
      channelId,
      messageId,
      targetPath: cleanStr(o.targetPath, 600) || 'Inbox/Decisions.md',
    });
  });

  handle('team-channels:post-recap', (raw: unknown) => {
    const o = asObj(raw);
    const channelId = cleanStr(o.channelId, 160);
    const meetingPath = cleanStr(o.meetingPath, 600);
    if (!channelId || !meetingPath) throw new Error('Choose a channel and a meeting note.');
    return service.postMeetingRecap({
      teamId: cleanStr(o.teamId, 120) || undefined,
      channelId,
      meetingPath,
    });
  });

  handle('team-channels:presence', (teamId?: unknown) => {
    const id = cleanStr(teamId, 120);
    if (!id || !opts.getPresence) return [];
    return opts.getPresence(id);
  });

  handle('team-channels:set-presence', (raw: unknown) => {
    const o = asObj(raw);
    const statusRaw = cleanStr(o.status, 20);
    const status: TeamPresenceStatus | undefined =
      statusRaw === 'online' || statusRaw === 'active' || statusRaw === 'away' ? statusRaw : undefined;
    const activeRoom =
      o.activeRoom === null ? null : typeof o.activeRoom === 'string' ? cleanStr(o.activeRoom, 128) : undefined;
    opts.setPresence?.({ ...(status ? { status } : {}), ...(activeRoom !== undefined ? { activeRoom } : {}) });
    return { ok: true };
  });

  if (opts.huddles) {
    registerTeamHuddlesIpc(handle, opts.huddles);
  }
}
