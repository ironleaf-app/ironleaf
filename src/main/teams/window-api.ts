// SPDX-License-Identifier: AGPL-3.0-or-later
// Settings › Account and plan' window API (the preload hands it to the window as `window.nv.teams`). No Node here: only the IPC
// calls service.ts answers.
import type { CompanySignIn, InviteResult, InviteRole, SpaceStyle, TeamsView } from './view';
import type {
  ActiveHuddle,
  ChannelAttachmentDownloadResult,
  ChannelAttachmentMeta,
  ChannelAttachmentSaveResult,
  HuddleLiveEvent,
  HuddleSignalType,
} from '../../shared/team-huddles';

type Invoke = <T>(channel: string, ...args: unknown[]) => Promise<T>;
type Subscribe = <T>(channel: string, callback: (payload: T) => void) => () => void;

export function teamsApi(invoke: Invoke, subscribe: Subscribe) {
  return {
    view: (team?: string) => invoke<TeamsView>('iteams:view', team),
    inviteAll: (value: string, role: InviteRole) => invoke<{ view: TeamsView; results: InviteResult[] }>('iteams:invite-all', value, role),
    companySignIn: (action?: string, data?: unknown) => invoke<CompanySignIn>('iteams:company-signin', action, data),
    seats: (seats: number) => invoke<TeamsView>('iteams:seats', seats),
    devices: () => invoke<{ accountId: string; id: string; name: string; lastSeen: string | null }[]>('iteams:devices'),
    audit: () => invoke<string>('iteams:audit'),
    policy: (value: unknown) => invoke<TeamsView>('iteams:policy', value),
    offerPair: () => invoke<{ link: string; code: string }>('iteams:pair'),
    canEdit: (rel: string) => invoke<boolean>('iteams:can-edit', rel),
    join: (value: string, code?: string) => invoke<TeamsView>('iteams:join', value, code),
    invite: (email: string, role: 'admin' | 'member' | 'viewer') => invoke<TeamsView>('iteams:invite', email, role),
    revokeInvite: (id: string) => invoke<TeamsView>('iteams:revoke-invite', id),
    setRole: (accountId: string, role: 'owner' | 'admin' | 'member' | 'viewer') => invoke<TeamsView>('iteams:set-role', accountId, role),
    remove: (accountId: string) => invoke<TeamsView>('iteams:remove', accountId),
    createVault: (name: string) => invoke<TeamsView>('iteams:create-vault', name),
    setSpaceStyle: (vaultId: string, style: SpaceStyle) => invoke<TeamsView>('iteams:space-style', vaultId, style),
    setNotice: (notePath: string | null) => invoke<TeamsView>('iteams:notice', notePath),
    verify: (id: string, code: string) => invoke<TeamsView>('iteams:verify', id, code),
    joinVault: (id: string) => invoke<TeamsView>('iteams:join-vault', id),
    rotate: (id: string) => invoke<TeamsView>('iteams:rotate', id),
    uploadNow: () => invoke<TeamsView>('iteams:upload-now'),
    onChange: (fn: (view: TeamsView) => void) => subscribe<TeamsView>('iteams:changed', fn),
    listHuddles: (teamId?: string) => invoke<ActiveHuddle[]>('teams:huddle-list', teamId),
    joinHuddle: (input: { teamId?: string; channelId: string; muted?: boolean; screenSharing?: boolean }) =>
      invoke<ActiveHuddle>('teams:huddle-join', input),
    leaveHuddle: (input: { teamId?: string; channelId: string }) =>
      invoke<{ ok: boolean }>('teams:huddle-leave', input),
    updateHuddleState: (input: { teamId?: string; channelId: string; muted?: boolean; screenSharing?: boolean; speaking?: boolean }) =>
      invoke<{ ok: boolean }>('teams:huddle-state', input),
    sendHuddleSignal: (input: { teamId?: string; channelId: string; toUserId: string; signalType: HuddleSignalType; payload: unknown }) =>
      invoke<{ sent: boolean }>('teams:huddle-signal', input),
    saveHuddleRecap: (input: { teamId?: string; channelName: string; noteMarkdown: string }) =>
      invoke<{ path: string }>('teams:huddle-save-recap', input),
    onHuddleEvent: (fn: (event: HuddleLiveEvent) => void) =>
      subscribe<HuddleLiveEvent>('teams:huddle-event', fn),
    uploadAttachment: (input: { teamId?: string; channelId: string; fileName: string; mime: string; bytesBase64: string }) =>
      invoke<ChannelAttachmentMeta>('teams:channel-attach-upload', input),
    downloadAttachment: (input: { teamId?: string; channelId: string; attachmentId: string; name: string; mime: string; keyEpoch?: number }) =>
      invoke<ChannelAttachmentDownloadResult>('teams:channel-attach-download', input),
    saveAttachment: (input: { teamId?: string; channelId: string; attachmentId: string; name: string; mime: string; keyEpoch?: number; openAfterSave?: boolean }) =>
      invoke<ChannelAttachmentSaveResult>('teams:channel-attach-save', input),
  };
}
