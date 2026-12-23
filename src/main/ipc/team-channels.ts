// SPDX-License-Identifier: AGPL-3.0-or-later
// Modular IPC registration for Team Channels (`team-channels:*`).

import type { TeamChannelsService } from '../teams/channels';
import type { IpcHandle } from './omni';

function asObj(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

function cleanStr(v: unknown, max = 500): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

export function registerTeamChannelsIpc(handle: IpcHandle, service: TeamChannelsService): void {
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

  handle('team-channels:messages', (channelId: unknown, opts?: unknown) => {
    const id = cleanStr(channelId, 160);
    if (!id) return [];
    const o = asObj(opts);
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
    return service.sendMessage({
      teamId: cleanStr(o.teamId, 120) || undefined,
      channelId,
      body: typeof o.body === 'string' ? o.body.slice(0, 16_000) : '',
      parentId: cleanStr(o.parentId, 160) || null,
      kind,
      meetingPath: cleanStr(o.meetingPath, 600) || undefined,
    });
  });

  handle('team-channels:read', (channelId: unknown, teamId?: unknown) => {
    const id = cleanStr(channelId, 160);
    if (!id) return { channelId: '', lastReadAt: Date.now() };
    return service.markRead(id, typeof teamId === 'string' ? teamId : undefined);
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
}
