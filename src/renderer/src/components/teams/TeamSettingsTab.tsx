// SPDX-License-Identifier: AGPL-3.0-or-later
// Team › Settings tab (owner/admin only): Settings-grade two-column layout with section nav,
// Plan and seats, Company sign-in, Rules for the team, and Records and PCs.

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ManagedProviderKind } from '../../../../main/policy';
import type { TeamsView } from '../../../../main/teams/view';
import { TEAMS_MIN_SEATS } from '../../../../shared/account';
import {
  POLICY_PROVIDERS,
  fullDay,
  mergeTeamPolicy,
  policyDocToForm,
  type TeamPolicyFormState,
} from '../../../../shared/biz-team-helpers';
import { plural } from '../../../../shared/words';
import { errorMessage } from '../../lib/errors';
import * as A from '../../state/actions';
import { toast } from '../../state/store';
import { confirm } from '../Dialogs';
import { Icon, type IconName } from '../Icon';
import { openMenu } from '../Menu';
import { Row } from '../Settings';
import { CompanySignIn } from './CompanySignIn';
import { PersonAvatar } from './TeamAvatar';
import { TeamModalDialog } from './TeamDialogs';
import { updateTeamsView } from './TeamEntry';
import type { TeamDeviceInfo } from './TeamPeopleTab';

type SettingsSection = 'plan' | 'signin' | 'rules' | 'records';

const NAV_ITEMS: readonly { id: SettingsSection; label: string; icon: IconName }[] = [
  { id: 'plan', label: 'Plan and seats', icon: 'people' },
  { id: 'signin', label: 'Company sign-in', icon: 'lock' },
  { id: 'rules', label: 'Rules for the team', icon: 'settings' },
  { id: 'records', label: 'Records and PCs', icon: 'computer' },
];

export function TeamSettingsTab({
  view,
  busy,
  onAct,
}: {
  view: TeamsView;
  busy: boolean;
  onAct<T>(work: () => Promise<T>, done?: string): Promise<T | undefined>;
}) {
  const team = view.team!;
  const minSeats = Math.max(TEAMS_MIN_SEATS, team.seatsUsed);
  const [activeNav, setActiveNav] = useState<SettingsSection>('plan');
  const [draftSeats, setDraftSeats] = useState(team.seats);
  const [devices, setDevices] = useState<TeamDeviceInfo[] | null>(null);
  const [devicesError, setDevicesError] = useState('');
  const [loadingDevices, setLoadingDevices] = useState(false);

  const [rawOpen, setRawOpen] = useState(false);
  const [rawText, setRawText] = useState('');
  const [rawError, setRawError] = useState('');

  useEffect(() => {
    setDraftSeats(team.seats);
  }, [team.id, team.seats]);

  const loadDevices = useCallback(() => {
    setLoadingDevices(true);
    setDevicesError('');
    void window.nv.teams.devices().then(
      (list) => setDevices(list),
      (err) => setDevicesError(errorMessage(err)),
    ).finally(() => setLoadingDevices(false));
  }, []);

  useEffect(() => {
    loadDevices();
  }, [team.id, loadDevices]);

  const policyForm = useMemo(() => policyDocToForm(view.policy.document), [view.policy.document]);

  const savePolicyForm = (nextForm: TeamPolicyFormState) => {
    const previousDoc = view.policy.document ?? {};
    const nextDoc = mergeTeamPolicy(previousDoc, nextForm);
    void onAct(() => window.nv.teams.policy(nextDoc)).then((updated) => {
      if (!updated) return;
      updateTeamsView(updated);
      toast('Team rules saved.', {
        label: 'Undo',
        run: () => {
          void window.nv.teams.policy(previousDoc).then((reverted) => {
            updateTeamsView(reverted);
            toast('Team rules restored.');
          }, (err) => toast(errorMessage(err)));
        },
      });
    });
  };

  const toggleProvider = (id: ManagedProviderKind, checked: boolean) => {
    const set = new Set(policyForm.allowedProviders);
    if (checked) set.add(id);
    else set.delete(id);
    savePolicyForm({
      ...policyForm,
      restrictProviders: true,
      allowedProviders: POLICY_PROVIDERS.map((p) => p.id).filter((k) => set.has(k)),
    });
  };

  const seatDiff = draftSeats - team.seats;
  const seatPct = team.seats > 0 ? Math.min(100, Math.round((team.seatsUsed / team.seats) * 100)) : 0;
  const seatsFull = team.seatsUsed >= team.seats;
  const seatChangeWords = seatDiff > 0
    ? `Adding ${plural(seatDiff, 'seat')} (from ${team.seats} to ${draftSeats}). Your next invoice includes the difference for the rest of the billing period.`
    : seatDiff < 0
      ? `Removing ${plural(Math.abs(seatDiff), 'seat')} (from ${team.seats} to ${draftSeats}). Your next invoice reflects the lower seat count.`
      : 'One seat covers one person across all of their PCs.';

  const applySeats = () => {
    if (draftSeats === team.seats) return;
    void confirm(`Change to ${plural(draftSeats, 'seat')}?`, {
      message: `This changes ${team.name}’s subscription from ${team.seats} to ${draftSeats} seats. The next invoice includes the difference for the rest of the billing period.`,
      ok: 'Change seats',
    }).then((ok) => {
      if (!ok) return;
      void onAct(() => window.nv.teams.seats(draftSeats), `Updated to ${plural(draftSeats, 'seat')}.`).then((next) => {
        if (next) updateTeamsView(next);
      });
    });
  };

  const downloadAudit = () => {
    void onAct(async () => {
      const json = await window.nv.teams.audit();
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'team-audit.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'Audit list downloaded.');
  };

  const openRawPolicy = () => {
    setRawText(JSON.stringify(view.policy.document ?? {}, null, 2));
    setRawError('');
    setRawOpen(true);
  };

  const saveRawPolicy = () => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      setRawError('Enter valid JSON for the team rules.');
      return;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      setRawError('Team rules must be a JSON object.');
      return;
    }
    const previousDoc = view.policy.document ?? {};
    void onAct(() => window.nv.teams.policy(parsed)).then((updated) => {
      if (!updated) return;
      updateTeamsView(updated);
      setRawOpen(false);
      toast('Team rules saved.', {
        label: 'Undo',
        run: () => {
          void window.nv.teams.policy(previousDoc).then((reverted) => {
            updateTeamsView(reverted);
            toast('Team rules restored.');
          }, (err) => toast(errorMessage(err)));
        },
      });
    });
  };

  useEffect(() => {
    const sections = NAV_ITEMS.map((item) => document.getElementById(`team-settings-${item.id}`)).filter((el): el is HTMLElement => !!el);
    if (!sections.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        const top = visible[0];
        if (!top) return;
        const id = top.target.id.replace(/^team-settings-/, '') as SettingsSection;
        if (NAV_ITEMS.some((n) => n.id === id)) setActiveNav(id);
      },
      { rootMargin: '-15% 0px -65% 0px', threshold: 0 },
    );
    for (const el of sections) observer.observe(el);
    return () => observer.disconnect();
  }, [team.id]);

  const jumpTo = (id: SettingsSection) => {
    setActiveNav(id);
    document.getElementById(`team-settings-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="biz-team-settings-shell">
      <nav className="biz-team-settings-nav" aria-label="Team settings sections">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`biz-team-settings-nav-btn${activeNav === item.id ? ' is-on' : ''}`}
            aria-current={activeNav === item.id ? 'true' : undefined}
            onClick={() => jumpTo(item.id)}
          >
            <Icon name={item.icon} size={15} />
            <span>{item.label}</span>
          </button>
        ))}

        <div className="biz-team-settings-nav-summary">
          <span className="biz-team-muted">{team.seatsUsed} of {team.seats} seats used</span>
          <div className="biz-team-meter-track" aria-hidden="true">
            <div className={`biz-team-meter-fill${seatsFull ? ' is-full' : ''}`} style={{ width: `${seatPct}%` }} />
          </div>
          {devices && <span className="biz-team-muted">{plural(devices.length, 'registered PC')}</span>}
        </div>
      </nav>

      <div className="biz-team-settings-body">
        {/* 1. Plan and seats */}
        <section className="biz-team-group" id="team-settings-plan" aria-labelledby="team-settings-plan-h">
          <div className="biz-team-group-head">
            <div className="biz-team-section-title">
              <span className="biz-team-section-dot is-ok" aria-hidden="true" />
              <h2 id="team-settings-plan-h">Plan and seats</h2>
            </div>
            <p className="biz-team-muted">Manage how many people can join {team.name} and your billing details.</p>
          </div>

          <div className="biz-team-card-rows">
            <div className="biz-team-seat-summary-band">
              <div className="biz-team-seat-summary-numbers">
                <strong>{team.seatsUsed}</strong>
                <span>of {plural(team.seats, 'seat')} in use</span>
              </div>
              <div className="biz-team-meter-track is-wide" role="progressbar" aria-valuenow={team.seatsUsed} aria-valuemin={0} aria-valuemax={team.seats}>
                <div className={`biz-team-meter-fill${seatsFull ? ' is-full' : ''}`} style={{ width: `${seatPct}%` }} />
              </div>
            </div>

            <Row title="Team seats" hint={seatChangeWords} stacked={seatDiff !== 0}>
              <div className="biz-team-stepper-row">
                <div className="biz-team-stepper" role="group" aria-label="Total seats">
                  <button
                    type="button"
                    className="button"
                    aria-label="Remove one seat"
                    disabled={busy || draftSeats <= minSeats}
                    onClick={() => setDraftSeats((n) => Math.max(minSeats, n - 1))}
                  >
                    <Icon name="minus" size={14} />
                  </button>
                  <input
                    type="number"
                    className="setting-input biz-team-stepper-input"
                    aria-label="Seat count"
                    min={minSeats}
                    max={1000}
                    value={draftSeats}
                    onChange={(event) => {
                      const n = Number(event.target.value);
                      if (Number.isFinite(n)) setDraftSeats(Math.min(1000, Math.max(minSeats, Math.trunc(n))));
                    }}
                  />
                  <button
                    type="button"
                    className="button"
                    aria-label="Add one seat"
                    disabled={busy || draftSeats >= 1000}
                    onClick={() => setDraftSeats((n) => Math.min(1000, n + 1))}
                  >
                    <Icon name="plus" size={14} />
                  </button>
                </div>
                {seatDiff !== 0 && (
                  <button type="button" className="button primary" disabled={busy} onClick={applySeats}>
                    Update seats
                  </button>
                )}
              </div>
            </Row>

            {team.isOwner && (
              <Row title="Billing" hint="Update payment details, view invoices or cancel the team plan.">
                <button type="button" className="button" onClick={() => A.openSettingsTab('account')}>
                  Open billing settings
                </button>
              </Row>
            )}
          </div>
        </section>

        {/* 2. Company sign-in */}
        <section className="biz-team-group" id="team-settings-signin" aria-labelledby="team-settings-sso-h">
          <div className="biz-team-group-head">
            <div className="biz-team-section-title">
              <span className="biz-team-section-dot is-meet" aria-hidden="true" />
              <h2 id="team-settings-sso-h">Company sign-in</h2>
            </div>
            <p className="biz-team-muted">Let people sign in with your work Microsoft, Google or OpenID Connect account.</p>
          </div>
          <div className="biz-team-card-panel">
            <CompanySignIn key={`company-${team.id}`} teamId={team.id} />
          </div>
        </section>

        {/* 3. Rules for the team */}
        <section className="biz-team-group" id="team-settings-rules" aria-labelledby="team-settings-rules-h">
          <div className="biz-team-group-head biz-team-group-head-row">
            <div>
              <div className="biz-team-section-title">
                <span className="biz-team-section-dot is-due" aria-hidden="true" />
                <h2 id="team-settings-rules-h">Rules for the team</h2>
              </div>
              <p className="biz-team-muted">
                Applied to every PC signed in to {team.name}.
                {view.policy.updatedAt ? ` Updated ${fullDay(view.policy.updatedAt)}.` : ''}
              </p>
            </div>
            <button
              type="button"
              className="iconbtn"
              aria-haspopup="menu"
              aria-label="More rules actions"
              onClick={(event) => openMenu(event.currentTarget, [{ label: 'Edit as text', icon: 'code', run: openRawPolicy }])}
            >
              <Icon name="more" size={16} />
            </button>
          </div>

          <div className="biz-team-card-rows">
            <Row
              title="AI connections people may use"
              hint="Choose whether people may use any AI service or only the ones you allow."
              stacked
            >
              <div className="biz-team-policy-providers">
                <div className="segmented" role="group" aria-label="Allowed AI connections">
                  <button
                    type="button"
                    className={!policyForm.restrictProviders ? 'active' : ''}
                    aria-pressed={!policyForm.restrictProviders}
                    disabled={busy}
                    onClick={() => savePolicyForm({ ...policyForm, restrictProviders: false })}
                  >
                    Any AI connection
                  </button>
                  <button
                    type="button"
                    className={policyForm.restrictProviders ? 'active' : ''}
                    aria-pressed={policyForm.restrictProviders}
                    disabled={busy}
                    onClick={() => savePolicyForm({ ...policyForm, restrictProviders: true })}
                  >
                    Only chosen providers
                  </button>
                </div>
                {policyForm.restrictProviders && (
                  <div className="biz-team-provider-checks">
                    {POLICY_PROVIDERS.map((prov) => (
                      <label key={prov.id} className="biz-team-check-chip">
                        <input
                          type="checkbox"
                          checked={policyForm.allowedProviders.includes(prov.id)}
                          disabled={busy}
                          onChange={(event) => toggleProvider(prov.id, event.target.checked)}
                        />
                        <span>{prov.label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </Row>

            <Row
              title="Let people add their own AI"
              hint="Turn off so people can only use AI connections provided by your organisation."
            >
              <input
                type="checkbox"
                className="switch"
                aria-label="Let people add their own AI"
                disabled={busy}
                checked={policyForm.allowPersonalKeys}
                onChange={(event) => savePolicyForm({ ...policyForm, allowPersonalKeys: event.target.checked })}
              />
            </Row>

            <Row
              title="Let other AI apps connect"
              hint="Allow external AI apps to connect to Ironleaf on team PCs."
            >
              <input
                type="checkbox"
                className="switch"
                aria-label="Let other AI apps connect"
                disabled={busy}
                checked={policyForm.mcpAllowed}
                onChange={(event) => savePolicyForm({ ...policyForm, mcpAllowed: event.target.checked })}
              />
            </Row>

            {policyForm.mcpAllowed && (
              <Row
                title="What connected AI apps may do"
                hint="Limit connected AI apps to reading notes only, or allow them to propose edits."
              >
                <div className="segmented" role="group" aria-label="What connected AI apps may do">
                  <button
                    type="button"
                    className={policyForm.mcpMaxLevel === 'read' ? 'active' : ''}
                    aria-pressed={policyForm.mcpMaxLevel === 'read'}
                    disabled={busy}
                    onClick={() => savePolicyForm({ ...policyForm, mcpMaxLevel: 'read' })}
                  >
                    Read only
                  </button>
                  <button
                    type="button"
                    className={policyForm.mcpMaxLevel === 'edit' ? 'active' : ''}
                    aria-pressed={policyForm.mcpMaxLevel === 'edit'}
                    disabled={busy}
                    onClick={() => savePolicyForm({ ...policyForm, mcpMaxLevel: 'edit' })}
                  >
                    Read and edit
                  </button>
                </div>
              </Row>
            )}

            <Row
              title="Always ask before the assistant changes a note"
              hint="Every note edit from the assistant waits for the person to review and accept it."
            >
              <input
                type="checkbox"
                className="switch"
                aria-label="Always ask before the assistant changes a note"
                disabled={busy}
                checked={policyForm.askBeforeChanges}
                onChange={(event) => savePolicyForm({ ...policyForm, askBeforeChanges: event.target.checked })}
              />
            </Row>

            <Row
              title="Record what AI did"
              hint="Send which tool and agent ran to the team’s audit record (never note names or words)."
            >
              <input
                type="checkbox"
                className="switch"
                aria-label="Record what AI did"
                disabled={busy}
                checked={policyForm.recordAiAccess}
                onChange={(event) => savePolicyForm({ ...policyForm, recordAiAccess: event.target.checked })}
              />
            </Row>
          </div>
        </section>

        {/* 4. Records and PCs */}
        <section className="biz-team-group" id="team-settings-records" aria-labelledby="team-settings-records-h">
          <div className="biz-team-group-head">
            <div className="biz-team-section-title">
              <span className="biz-team-section-dot is-note" aria-hidden="true" />
              <h2 id="team-settings-records-h">Records and PCs</h2>
            </div>
            <p className="biz-team-muted">Export your team’s audit log and see every PC registered to {team.name}.</p>
          </div>
          <div className="biz-team-card-rows">
            <Row title="Audit list" hint="Download the team’s membership, space and AI activity as JSON.">
              <button type="button" className="button" disabled={busy} onClick={downloadAudit}>
                <Icon name="download" size={14} />
                <span>Download audit list</span>
              </button>
            </Row>

            {view.audit.on && (
              <Row
                title="Audit upload on this PC"
                hint={`${view.audit.waiting} waiting to send, ${view.audit.sent} sent.`}
              >
                <button
                  type="button"
                  className="button"
                  disabled={busy}
                  onClick={() => void onAct(() => window.nv.teams.uploadNow(), 'Audit upload checked.').then((next) => { if (next) updateTeamsView(next); })}
                >
                  Send pending audit events
                </button>
              </Row>
            )}

            <div className="biz-team-devices-block">
              <div className="biz-team-devices-head">
                <div>
                  <h3>The team’s PCs</h3>
                  <p className="biz-team-muted">PCs registered to people in {team.name}.</p>
                </div>
                <button type="button" className="button" disabled={loadingDevices} onClick={loadDevices}>
                  {loadingDevices ? 'Refreshing…' : 'Refresh'}
                </button>
              </div>
              {devicesError && <p className="warn" role="alert">{devicesError}</p>}
              {devices && devices.length > 0 ? (
                <div className="biz-team-table-wrap">
                  <table className="biz-team-table">
                    <thead>
                      <tr>
                        <th scope="col">Person</th>
                        <th scope="col">PC</th>
                        <th scope="col">Last seen</th>
                      </tr>
                    </thead>
                    <tbody>
                      {devices.map((device) => {
                        const member = view.members.find((m) => m.accountId === device.accountId);
                        return (
                          <tr key={device.id}>
                            <td className="biz-team-person-cell">
                              <PersonAvatar
                                name={member?.name}
                                email={member?.email}
                                accountId={member?.accountId}
                                members={view.members}
                                size="xs"
                              />
                              <span>{member?.name || member?.email || 'Team member'}</span>
                            </td>
                            <td>{device.name}</td>
                            <td className="biz-team-muted">
                              {(() => {
                                const raw = device.lastSeen as string | number | null | undefined;
                                const ts = typeof raw === 'number' ? raw : raw ? Date.parse(raw) : NaN;
                                return Number.isFinite(ts) ? fullDay(ts) : 'Not seen yet';
                              })()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : devices ? (
                <p className="biz-team-muted">No PCs registered yet.</p>
              ) : !devicesError ? (
                <p className="biz-team-muted" role="status">Reading registered PCs…</p>
              ) : null}
            </div>
          </div>
        </section>
      </div>

      <TeamModalDialog
        open={rawOpen}
        title="Edit team rules as text"
        subtitle="Advanced settings (such as organisation-provided AI connections) can be edited here as JSON. Unknown fields are kept."
        onClose={() => setRawOpen(false)}
      >
        <div className="biz-team-dialog-body">
          <textarea
            className="setting-input biz-team-raw-policy"
            aria-label="Team rules JSON"
            rows={12}
            spellCheck={false}
            value={rawText}
            onChange={(event) => {
              setRawText(event.target.value);
              if (rawError) setRawError('');
            }}
          />
          {rawError && <p className="warn" role="alert">{rawError}</p>}
          <div className="biz-team-dialog-actions">
            <button type="button" className="button" onClick={() => setRawOpen(false)}>Cancel</button>
            <button type="button" className="button primary" disabled={busy} onClick={saveRawPolicy}>
              Save rules
            </button>
          </div>
        </div>
      </TeamModalDialog>
    </div>
  );
}
