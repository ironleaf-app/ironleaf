// SPDX-License-Identifier: AGPL-3.0-or-later
// Settings › Teams: one calm summary row pointing to the Team place.

import { isExpiredSignInError } from '../../../shared/biz-team-helpers';
import { plural } from '../../../shared/words';
import * as A from '../state/actions';
import { Row } from './Settings';
import { useTeams } from './teams/TeamEntry';

export function TeamsSettings({ onAccount: _onAccount }: { onAccount?: () => void }) {
  const view = useTeams();
  const team = view?.team;
  const expired = !!view && (view.authExpired || isExpiredSignInError(view.error));

  const title = team ? team.name : 'Team';
  const hint = expired
    ? 'Your sign-in has run out.'
    : team
      ? `${team.seatsUsed} of ${team.seats} seats used, ${plural(view.vaults.length, 'space')}`
      : !view
        ? 'Opening Team…'
        : view.status === 'signed-out'
          ? 'Sign in to join a team or start one.'
          : 'Join a team or start one for encrypted shared spaces.';

  return (
    <Row title={title} hint={hint}>
      <button type="button" className="button primary" onClick={() => A.openTeam()}>
        Open Team
      </button>
    </Row>
  );
}
