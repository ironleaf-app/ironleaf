// SPDX-License-Identifier: AGPL-3.0-or-later
// What Settings › Account and plan shows (types only, so the window can import them without Node).

export type TeamsStatus = 'signed-out' | 'no-teams' | 'no-team' | 'ready';
export type Role = 'owner' | 'admin' | 'member' | 'viewer';

export type InviteRole = Exclude<Role, 'owner'>;
export type InviteResult = { address: string; success: boolean; /** Why it wasn't sent (in the app's own words when shown: lib/errors.ts). */
  problem?: string };

export interface CompanySignIn {
  available: boolean;
  settings: {
    domain: string;
    txtName: string;
    txtValue: string;
    verified: boolean;
    provider: 'entra' | 'workspace' | 'oidc' | null;
    tested: boolean;
    required: boolean;
  } | null;
}

export interface TeamsMemberView {
  accountId: string;
  name: string;
  email: string;
  role: Role;
  me: boolean;
  waiting?: boolean;
}

export interface SpaceStyle {
  icon?: string;
  colour?: string;
}

export interface PinnedTeamNotice {
  path: string;
  title: string;
  excerpt: string;
  mtime: number;
}

export interface TeamsVaultView {
  code?: string;
  id: string;
  /** Its name, once this PC holds the key (sealed on the server). */
  name: string | null;
  epoch: number;
  /** A member left: an admin's Ironleaf makes a new key (it does so itself when it can). */
  rotationNeeded: boolean;
  /** This PC holds the current key. */
  hasKey: boolean;
  /** The open notes sync with this vault. */
  here: boolean;
  folder?: string;
  /** Owner-chosen icon and colour token saved with the space. */
  icon?: string;
  colour?: string;
}

export interface TeamsView {
  deviceCode?: string;
  status: TeamsStatus;
  /** Plain sentences: a problem, what happened in the background (a key shared, a key rotated). */
  notes: string[];
  error?: string;
  /** True when the server rejected the access token (expired or revoked). */
  authExpired?: boolean;
  /** True when the team service could not be reached over the network. */
  offline?: boolean;
  joinPending?: boolean;
  joinError?: string;
  joining?: boolean;
  assignedTask?: boolean;
  peopleBySpace?: { folder: string; people: TeamsMemberView[] }[];
  /** One shared note pinned by the owner as a notice at the top of Team Home. */
  pinnedNotice?: PinnedTeamNotice | null;
  /** Display names or account IDs currently active in live note rooms on this team. */
  onlinePeers?: string[];
  teams: { id: string; name: string }[];
  team?: {
    id: string;
    name: string;
    role: Role;
    seats: number;
    seatsUsed: number;
    /** Sign-in goes through the team's own identity provider (a Zitadel organisation is connected). */
    sso: boolean;
    canAdmin: boolean;
    isOwner: boolean;
  };
  members: TeamsMemberView[];
  invites: { id: string; email: string; role: 'admin' | 'member' | 'viewer'; expires: number; accepted?: boolean; code?: string; link?: string; website?: string }[];
  vaults: TeamsVaultView[];
  /** The open notes: whether they could become (or join) a team vault here. */
  here: { notesOpen: boolean; syncOn: boolean; teamVault: string | null };
  /** The team's policy, as it is applied here. */
  policy: { applied: boolean; document?: unknown; words: string[]; updatedAt: number | null };
  audit: { on: boolean; waiting: number; sent: number };
  /** The OS keeps this PC's team key (safeStorage). */
  keyProtected: boolean;
}

export const EMPTY_TEAMS_VIEW: TeamsView = {
  status: 'signed-out',
  notes: [],
  teams: [],
  members: [],
  invites: [],
  vaults: [],
  here: { notesOpen: false, syncOn: false, teamVault: null },
  policy: { applied: false, words: [], updatedAt: null },
  audit: { on: false, waiting: 0, sent: 0 },
  keyProtected: true,
};
