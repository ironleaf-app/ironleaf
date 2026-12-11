// SPDX-License-Identifier: AGPL-3.0-or-later
// Consistent person avatar across Team Home, People, Lately, Live notes and Comments:
// one deterministic colour token per person, 1-letter (or first and last) initials, optional live presence dot.

import type { TeamsMemberView } from '../../../../main/teams/view';
import { memberTone, personInitials, type PersonTone } from '../../../../shared/biz-team-helpers';

export function PersonAvatar({
  name,
  email,
  accountId,
  members,
  tone,
  size = 'md',
  online = false,
  onDark = false,
  decorative = true,
}: {
  name?: string | null;
  email?: string | null;
  accountId?: string;
  members?: readonly TeamsMemberView[];
  tone?: PersonTone;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  online?: boolean;
  onDark?: boolean;
  decorative?: boolean;
}) {
  const resolvedTone = tone ?? memberTone({ accountId, name, email }, members);
  const letters = personInitials(name, email);
  const label = (name ?? '').trim() || (email ?? '').trim() || 'Team member';
  return (
    <span
      className={`biz-team-avatar is-${size}${onDark ? ' is-on-dark' : ''}${online ? ' is-online' : ''}`}
      data-tone={resolvedTone}
      aria-hidden={decorative || undefined}
      title={decorative ? undefined : online ? `${label} (here now)` : label}
    >
      <span className="biz-team-avatar-letters">{letters}</span>
      {online && <span className="biz-team-avatar-dot" aria-hidden="true" />}
    </span>
  );
}
