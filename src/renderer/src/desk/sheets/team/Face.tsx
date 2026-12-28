// A person's initials on their own small square of colour: the one place where a colour only says whose it is.

import type { TeamsMemberView } from '../../../../../main/teams/view';
import { memberTone, personInitials } from '../../../../../shared/biz-team-helpers';

export function Face({ who, among, here, big }: { who: { accountId?: string; name?: string | null; email?: string | null }; among?: readonly TeamsMemberView[]; here?: boolean; big?: boolean }) {
  return (
    <span className="tm-face" data-tone={memberTone(who, among)} data-here={here || undefined} data-big={big || undefined} aria-hidden="true">
      {personInitials(who.name, who.email)}
    </span>
  );
}
