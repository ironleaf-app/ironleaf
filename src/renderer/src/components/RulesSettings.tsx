// SPDX-License-Identifier: AGPL-3.0-or-later
// Settings › Today and journal › Automations summary card (replaces legacy duplicate 2-trigger editor).
// Shows current status and counts at a glance with a 1-click button straight to the full RulesPage.

import { useEffect, useState } from 'react';
import type { RulesFile } from '../../../shared/rules';
import { plural } from '../../../shared/words';
import { Icon } from './Icon';
import * as A from '../state/actions';
import { showError } from '../state/store';
import { Row, Toggle } from './Settings';

export function RulesRows() {
  const [r, setR] = useState<RulesFile | null>(null);
  useEffect(() => {
    window.nv.waveB.rules().then(setR, () => undefined);
  }, []);
  if (!r) return null;

  const save = (patch: Partial<RulesFile>) => void window.nv.waveB.rulesSave(patch).then(setR, showError);
  const activeRules = r.rules.filter((rule) => rule.enabled !== false).length;
  const summary = r.rules.length
    ? `${r.on ? `${plural(activeRules, 'active rule')} of ${r.rules.length}` : `Paused (${plural(r.rules.length, 'rule')})`} · ${plural(r.log.length, 'recent run')}`
    : 'No automations yet. Build rules for tasks, notes, properties, meetings, filed emails, and scans.';

  return (
    <>
      <h3>Automations</h3>
      <Row
        title="Run automations"
        hint="Local rules that run automatically on this PC when tasks, notes, properties, meetings, emails, or scans arrive."
      >
        <Toggle label="Automations" value={r.on} onChange={(on) => save({ on })} />
      </Row>
      <Row title="Your automations" hint={summary}>
        <button type="button" className="btn pri small" onClick={() => A.openRules()}>
          <Icon name="bolt" size={13} />
          <span>Open Automations</span>
        </button>
      </Row>
    </>
  );
}
