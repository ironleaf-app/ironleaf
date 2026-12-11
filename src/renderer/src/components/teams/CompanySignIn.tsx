// SPDX-License-Identifier: AGPL-3.0-or-later
// Three-step guided panel for Company sign-in:
// 1 Prove your email domain -> 2 Connect Microsoft, Google or another provider -> 3 Test and require it.

import { useEffect, useState } from 'react';
import type { CompanySignIn as SignIn } from '../../../../main/teams/view';
import { errorMessage } from '../../lib/errors';
import { toast } from '../../state/store';
import { confirm } from '../Dialogs';
import { Icon } from '../Icon';

const PROVIDERS = {
  entra: 'Microsoft Entra',
  workspace: 'Google Workspace',
  oidc: 'Other OpenID Connect provider',
} as const;

type ProviderId = keyof typeof PROVIDERS;

const FIELD_PLACES: Record<ProviderId, { clientId: string; clientSecret: string; tenant?: string }> = {
  entra: {
    clientId: 'Find in Microsoft Entra admin centre → App registrations → your app → Overview → Application (client) ID.',
    clientSecret: 'Find in Microsoft Entra admin centre → App registrations → your app → Certificates & secrets → Client secrets → Value.',
    tenant: 'Find in Microsoft Entra admin centre → App registrations → your app → Overview → Directory (tenant) ID.',
  },
  workspace: {
    clientId: 'Find in Google Cloud console → APIs & Services → Credentials → your OAuth 2.0 Client ID → Client ID.',
    clientSecret: 'Find in Google Cloud console → APIs & Services → Credentials → your OAuth 2.0 Client ID → Client secret.',
  },
  oidc: {
    clientId: 'Find in your identity provider’s OpenID Connect application settings under Client ID.',
    clientSecret: 'Find in your identity provider’s OpenID Connect application settings under Client secret.',
    tenant: 'Your provider’s OpenID Connect issuer URL (the https:// address before /.well-known/openid-configuration).',
  },
};

export function CompanySignIn({ teamId }: { teamId: string }) {
  const [view, setView] = useState<SignIn>();
  const [provider, setProvider] = useState<ProviderId>('entra');
  const [editingStep, setEditingStep] = useState<1 | 2 | 3 | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copiedField, setCopiedField] = useState<'name' | 'value' | null>(null);

  const run = (action?: string, data?: unknown) => {
    if (busy) return Promise.resolve(false);
    setBusy(true);
    setError('');
    return window.nv.teams.companySignIn(action, data).then((result) => {
      setView(result);
      if (result.settings?.provider) setProvider(result.settings.provider);
      setEditingStep(null);
      return true;
    }, (err) => {
      setError(errorMessage(err));
      return false;
    }).finally(() => setBusy(false));
  };

  useEffect(() => {
    setEditingStep(null);
    void run();
  }, [teamId]);

  const settings = view?.settings ?? null;
  const step1Done = !!settings?.verified;
  const step2Done = step1Done && !!settings?.provider;
  const step3Done = step2Done && !!settings?.required;

  const defaultStep: 1 | 2 | 3 = !step1Done ? 1 : !step2Done ? 2 : 3;
  const openStep: 1 | 2 | 3 | null = editingStep ?? (step3Done ? null : defaultStep);

  const copyValue = (text: string, which: 'name' | 'value') => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedField(which);
      toast(which === 'name' ? 'TXT record name copied.' : 'TXT record value copied.');
    });
  };

  if (!view && !error) {
    return (
      <div className="biz-team-sso-note" role="status">
        <Icon name="clock" size={16} />
        <p className="biz-team-muted">Checking company sign-in…</p>
      </div>
    );
  }

  if (view && !view.available) {
    return (
      <div className="biz-team-sso-unavailable">
        <div className="biz-team-sso-unavailable-head">
          <span className="biz-team-sso-icon" aria-hidden="true">
            <Icon name="lock" size={16} />
          </span>
          <div>
            <h3>Not turned on for this service</h3>
            <p className="biz-team-muted">
              Company sign-in is unavailable on this service. When enabled on a supported cloud plan, your team can sign in with Microsoft Entra, Google Workspace or another OpenID Connect provider.
            </p>
          </div>
        </div>
        <ul className="biz-team-sso-facts">
          <li>Verify your business email domain with a DNS TXT record</li>
          <li>Connect your identity provider and test sign-in before requiring it</li>
          <li>Keep the team owner’s existing sign-in as a fallback</li>
        </ul>
      </div>
    );
  }

  const places = FIELD_PLACES[provider];

  return (
    <div className="biz-team-sso">
      {error && <p className="warn" role="alert">{error}</p>}

      <ol className="biz-team-steps">
        {/* Step 1: Prove your email domain */}
        <li className={`biz-team-step-card${openStep === 1 ? ' is-open' : ''}${step1Done ? ' is-done' : ''}`}>
          <div className="biz-team-step-header">
            <span className="biz-team-step-badge" aria-hidden="true">
              {step1Done ? <Icon name="check" size={14} /> : '1'}
            </span>
            <div className="biz-team-step-title-wrap">
              <h4>Prove your email domain</h4>
              {step1Done && openStep !== 1 && settings && (
                <p className="biz-team-muted">{settings.domain} is verified.</p>
              )}
            </div>
            {step1Done && openStep !== 1 && (
              <button type="button" className="button" disabled={busy} onClick={() => setEditingStep(1)}>
                Change
              </button>
            )}
          </div>

          {openStep === 1 && (
            <div className="biz-team-step-body">
              <form
                className="biz-team-form"
                method="post"
                onSubmit={(event) => {
                  event.preventDefault();
                  void run('domain', { domain: new FormData(event.currentTarget).get('domain') });
                }}
              >
                <label>
                  <span>Email domain</span>
                  <input
                    className="setting-input"
                    name="domain"
                    defaultValue={settings?.domain ?? ''}
                    placeholder="example.com.au"
                    required
                    spellCheck={false}
                  />
                </label>
                <div className="biz-team-actions">
                  <button className="button" type="submit" disabled={busy}>
                    Get TXT record
                  </button>
                </div>
              </form>

              {settings && !settings.verified && (
                <div className="biz-team-record">
                  <p>A TXT record is a line your website company adds; send them these two values.</p>
                  <dl className="biz-team-record-list">
                    <div className="biz-team-record-row">
                      <dt>Name</dt>
                      <dd>
                        <code className="biz-team-code">{settings.txtName}</code>
                        <button type="button" className="button" onClick={() => copyValue(settings.txtName, 'name')}>
                          {copiedField === 'name' ? 'Copied' : 'Copy'}
                        </button>
                      </dd>
                    </div>
                    <div className="biz-team-record-row">
                      <dt>Value</dt>
                      <dd>
                        <code className="biz-team-code">{settings.txtValue}</code>
                        <button type="button" className="button" onClick={() => copyValue(settings.txtValue, 'value')}>
                          {copiedField === 'value' ? 'Copied' : 'Copy'}
                        </button>
                      </dd>
                    </div>
                  </dl>
                  <div className="biz-team-actions">
                    <button type="button" className="button primary" disabled={busy} onClick={() => void run('check')}>
                      Check TXT record
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </li>

        {/* Step 2: Connect Microsoft, Google or another provider */}
        <li className={`biz-team-step-card${openStep === 2 ? ' is-open' : ''}${step2Done ? ' is-done' : ''}${!step1Done ? ' is-locked' : ''}`}>
          <div className="biz-team-step-header">
            <span className="biz-team-step-badge" aria-hidden="true">
              {step2Done ? <Icon name="check" size={14} /> : '2'}
            </span>
            <div className="biz-team-step-title-wrap">
              <h4>Connect Microsoft, Google or another provider</h4>
              {!step1Done && <p className="biz-team-muted">Complete step 1 first.</p>}
              {step2Done && openStep !== 2 && settings?.provider && (
                <p className="biz-team-muted">Connected to {PROVIDERS[settings.provider]}.</p>
              )}
            </div>
            {step2Done && openStep !== 2 && !settings?.required && (
              <button type="button" className="button" disabled={busy} onClick={() => setEditingStep(2)}>
                Change
              </button>
            )}
          </div>

          {openStep === 2 && step1Done && (
            <div className="biz-team-step-body">
              <form
                className="biz-team-form"
                method="post"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const data = new FormData(form);
                  void run('provider', {
                    provider,
                    clientId: data.get('clientId'),
                    clientSecret: data.get('clientSecret'),
                    tenant: data.get('tenant') ?? '',
                  }).then((ok) => {
                    if (ok) form.reset();
                  });
                }}
              >
                <label>
                  <span>Sign-in provider</span>
                  <select
                    className="setting-input"
                    value={provider}
                    onChange={(event) => setProvider(event.target.value as ProviderId)}
                  >
                    {(Object.entries(PROVIDERS) as [ProviderId, string][]).map(([id, name]) => (
                      <option key={id} value={id}>{name}</option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>Client ID</span>
                  <input className="setting-input" name="clientId" required autoComplete="off" spellCheck={false} />
                  <span className="biz-team-field-guide">{places.clientId}</span>
                </label>

                <label>
                  <span>Client secret</span>
                  <input className="setting-input" name="clientSecret" required type="password" autoComplete="new-password" />
                  <span className="biz-team-field-guide">{places.clientSecret}</span>
                </label>

                {provider !== 'workspace' && (
                  <label>
                    <span>{provider === 'entra' ? 'Tenant ID' : 'Issuer address'}</span>
                    <input
                      className="setting-input"
                      name="tenant"
                      required
                      type={provider === 'oidc' ? 'url' : 'text'}
                      spellCheck={false}
                    />
                    {places.tenant && <span className="biz-team-field-guide">{places.tenant}</span>}
                  </label>
                )}

                <div className="biz-team-actions">
                  <button className="button primary" type="submit" disabled={busy}>
                    Save provider
                  </button>
                  {step2Done && (
                    <button type="button" className="button" onClick={() => setEditingStep(null)}>
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            </div>
          )}
        </li>

        {/* Step 3: Test and require it */}
        <li className={`biz-team-step-card${openStep === 3 ? ' is-open' : ''}${step3Done ? ' is-done' : ''}${!step2Done ? ' is-locked' : ''}`}>
          <div className="biz-team-step-header">
            <span className="biz-team-step-badge" aria-hidden="true">
              {step3Done ? <Icon name="check" size={14} /> : '3'}
            </span>
            <div className="biz-team-step-title-wrap">
              <h4>Test and require it</h4>
              {!step2Done && <p className="biz-team-muted">Complete steps 1 and 2 first.</p>}
              {step3Done && openStep !== 3 && settings && (
                <p className="biz-team-muted">Required for everyone with a {settings.domain} email address.</p>
              )}
            </div>
            {step3Done && openStep !== 3 && (
              <button type="button" className="button" disabled={busy} onClick={() => setEditingStep(3)}>
                Change
              </button>
            )}
          </div>

          {openStep === 3 && step2Done && settings?.provider && (
            <div className="biz-team-step-body">
              <p className="biz-team-muted">
                {settings.tested
                  ? `Test passed for ${PROVIDERS[settings.provider]}. You can now require company sign-in for ${settings.domain}.`
                  : `Test signing in with ${PROVIDERS[settings.provider]} before turning it on for everyone.`}
              </p>

              <div className="biz-team-actions">
                <button type="button" className={`button${settings.tested ? '' : ' primary'}`} disabled={busy} onClick={() => void run('test')}>
                  Test sign-in
                </button>
                {settings.tested && (
                  <button
                    type="button"
                    className={`button${settings.required ? '' : ' primary'}`}
                    disabled={busy}
                    onClick={() => {
                      if (settings.required) {
                        void confirm('Stop requiring company sign-in?', {
                          message: `People with a ${settings.domain} address will be able to sign in with their usual Ironleaf account again.`,
                          ok: 'Stop requiring',
                        }).then((accepted) => {
                          if (accepted) void run('require', { required: false });
                        });
                      } else {
                        void confirm('Require company sign-in?', {
                          message: `People with a ${settings.domain} email address will have to sign in through ${PROVIDERS[settings.provider!]}. The team owner can still use their existing sign-in.`,
                          ok: 'Require sign-in',
                        }).then((accepted) => {
                          if (accepted) void run('require', { required: true });
                        });
                      }
                    }}
                  >
                    {settings.required ? 'Stop requiring company sign-in' : 'Require company sign-in'}
                  </button>
                )}
              </div>
            </div>
          )}
        </li>
      </ol>
    </div>
  );
}
