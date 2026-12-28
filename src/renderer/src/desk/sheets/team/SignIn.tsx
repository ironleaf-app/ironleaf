// Company sign-in, in three steps that open one after the other: whose the email domain is, who checks the passwords,
// and trying it before everyone has to use it.

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { CompanySignIn } from '../../../../../main/teams/view';
import { confirm } from '../../../components/Dialogs';
import { errorMessage } from '../../../lib/errors';
import { Btn, Field, Wait } from '../../kit/parts';
import { copy } from './room';

const KINDS = {
  entra: { name: 'Microsoft Entra', app: 'In the Microsoft Entra admin centre, under App registrations, open your app.', id: 'Overview, Application (client) ID', secret: 'Certificates & secrets, Client secrets, Value', tenant: ['Tenant ID', 'Overview, Directory (tenant) ID'] },
  workspace: { name: 'Google Workspace', app: 'In the Google Cloud console, under APIs & Services, Credentials, open your OAuth 2.0 client.', id: 'Client ID', secret: 'Client secret', tenant: null },
  oidc: { name: 'Another provider', app: 'Any service that speaks OpenID Connect. Its application settings have all three.', id: 'Client ID', secret: 'Client secret', tenant: ['Issuer address', 'The https:// address before /.well-known/openid-configuration'] },
} as const;
type Kind = keyof typeof KINDS;

export function SignIn({ teamId }: { teamId: string }) {
  const [view, setView] = useState<CompanySignIn>();
  const [kind, setKind] = useState<Kind>('entra');
  const [again, setAgain] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');
  const run = async (action?: string, data?: unknown) => {
    setBusy(true);
    setWrong('');
    try {
      const now = await window.nv.teams.companySignIn(action, data);
      setView(now);
      if (now.settings?.provider) setKind(now.settings.provider);
      setAgain(null);
    } catch (err) {
      setWrong(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => void run(), [teamId]);

  const failed = wrong && <p className="tm-wrong" role="alert">{wrong}</p>;
  if (!view) return failed || <Wait lines={3} name="Reading company sign-in" />;
  if (!view.available) return <p className="d-said">People sign in with their own Ironleaf account. Signing in through Microsoft, Google or your own provider isn’t part of this plan.</p>;

  const s = view.settings;
  const done = [!!s?.verified, !!s?.verified && !!s.provider, !!s?.required];
  const open = again ?? done.indexOf(false);
  const k = KINDS[kind];
  const step = (n: number, name: string, said: ReactNode, body: ReactNode, canChange = true) => (
    <li data-open={open === n || undefined}>
      <header>
        <h3>{name}</h3>
        {done[n] && open !== n && <p className="d-said">{said}</p>}
        {done[n] && open !== n && canChange && <Btn kind="quiet" disabled={busy} onClick={() => setAgain(n)}>Change</Btn>}
      </header>
      {open === n && body}
    </li>
  );
  const send = (action: string, extra?: object) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void run(action, { ...Object.fromEntries(new FormData(e.currentTarget)), ...extra });
  };
  const provider = s?.provider && KINDS[s.provider].name;
  const require = async (on: boolean) => {
    const sure = await confirm(on ? 'Make everyone sign in this way?' : 'Stop asking for it?', on
      ? { message: `People with a ${s!.domain} address sign in through ${provider} from now on. The team’s owner can still use their own sign-in.`, ok: 'Make it so' }
      : { message: `People with a ${s!.domain} address can sign in with their own Ironleaf account again.`, ok: 'Stop asking' });
    if (sure) await run('require', { required: on });
  };
  return (
    <>
      {failed}
      <ol className="tm-steps">
        {step(0, 'Show that the domain is yours', `${s?.domain} is yours.`, (
          <>
            <form className="tm-form" onSubmit={send('domain')}>
              <Field name="Email domain"><input className="d-box" name="domain" required spellCheck={false} placeholder="example.com.au" defaultValue={s?.domain ?? ''} /></Field>
              <Btn type="submit" disabled={busy}>Get the record to add</Btn>
            </form>
            {s && !s.verified && (
              <div className="tm-form">
                <p className="d-said">Whoever looks after your domain adds a TXT record with these two values. It can take an hour to be seen.</p>
                <div className="tm-code"><span>{s.txtName}</span><Btn kind="quiet" onClick={() => copy(s.txtName, 'Name copied.')}>Copy the name</Btn></div>
                <div className="tm-code"><span>{s.txtValue}</span><Btn kind="quiet" onClick={() => copy(s.txtValue, 'Value copied.')}>Copy the value</Btn></div>
                <Btn kind="main" disabled={busy} onClick={() => void run('check')}>Look for the record</Btn>
              </div>
            )}
          </>
        ))}
        {step(1, 'Connect who checks the passwords', `Connected to ${provider}.`, (
          <form className="tm-form" onSubmit={send('provider', { provider: kind })}>
            <Field name="Provider" help={k.app}>
              <select className="d-box" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>{Object.entries(KINDS).map(([id, x]) => <option key={id} value={id}>{x.name}</option>)}</select>
            </Field>
            <Field name="Client ID" help={k.id}><input className="d-box tm-mono" name="clientId" required autoComplete="off" spellCheck={false} /></Field>
            <Field name="Client secret" help={k.secret}><input className="d-box tm-mono" name="clientSecret" required type="password" autoComplete="new-password" /></Field>
            {k.tenant && <Field name={k.tenant[0]} help={k.tenant[1]}><input className="d-box tm-mono" name="tenant" required type={kind === 'oidc' ? 'url' : 'text'} spellCheck={false} /></Field>}
            <div className="tm-acts"><Btn kind="main" type="submit" disabled={busy}>Save</Btn>{done[1] && <Btn kind="quiet" onClick={() => setAgain(null)}>Cancel</Btn>}</div>
          </form>
        ), !s?.required)}
        {step(2, 'Try it, then ask everyone for it', `Everyone with a ${s?.domain} address signs in through ${provider}.`, (
          <div className="tm-form">
            <p className="d-said">{s?.tested ? `Signing in through ${provider} works.` : `Sign in through ${provider} once yourself, before everyone has to.`}</p>
            <div className="tm-acts">
              <Btn kind={s?.tested ? undefined : 'main'} disabled={busy} onClick={() => void run('test')}>Try it</Btn>
              {s?.tested && <Btn kind={s.required ? undefined : 'main'} disabled={busy} onClick={() => void require(!s.required)}>{s.required ? 'Stop asking everyone' : 'Ask everyone for it'}</Btn>}
            </div>
          </div>
        ))}
      </ol>
    </>
  );
}
