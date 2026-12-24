// The person's Ironleaf account: who, the plan, what Ironleaf AI has left this month, their devices, and their team. An
// account is only for the cloud, and it says so.

import { useEffect, useRef, useState } from 'react';
import { ACCOUNT_PURPOSE, accountScreen, deviceWords, TEAMS_MIN_SEATS, type AccountView, type CheckoutProduct } from '../../../../../shared/account';
import { isExpiredSignInError } from '../../../../../shared/biz-team-helpers';
import { PROTECTED_CLASS } from '../../../../../shared/css-snippets';
import { equivalentRows, featureWords, meterNote, meterWords, PLAN_OFFERS, PLANS_LINE, planPrice, planWords, remainingPlainWords, type IronleafAiView } from '../../../../../shared/ironleaf-ai';
import { plural } from '../../../../../shared/words';
import { account, useAccount } from '../../../components/account/accountState';
import { confirm, prompt } from '../../../components/Dialogs';
import { useTeams } from '../../../components/teams/TeamEntry';
import { openSite, refreshIronleafAi, topUp, useIronleafAi } from '../../../lib/ironleafAi';
import * as A from '../../../state/actions';
import { toast } from '../../../state/store';
import { Btn, Meter, Part, PickOne, Row, Rows } from '../../kit/parts';
import { Setting, when } from './parts';

const checkout = async (p: CheckoutProduct) => toast((await account.checkout(p))?.error || 'Checkout opens in your browser. Your plan here updates once it’s paid.');

/** The plans to choose from, by the month or the year. Checkout is in the browser. */
function Plans() {
  const [pay, setPay] = useState<'month' | 'year'>('month');
  return (
    <>
      <PickOne<'month' | 'year'> name="Pay" value={pay} of={[{ id: 'month', label: 'By the month' }, { id: 'year', label: 'By the year' }]} onChange={setPay} />
      <Rows name="Plans">
        {PLAN_OFFERS.map((p) => <Row key={p.id} name={p.name} say={p.words} aside={planPrice(p, pay)} onOpen={() => void checkout({ product: p.id, interval: pay })} />)}
      </Rows>
      <button type="button" className="d-link" onClick={() => void openSite('pricing')}>Compare the plans on the website</button>
    </>
  );
}

function Allowance({ view }: { view: IronleafAiView }) {
  const u = view.usage;
  if (!u)
    return (
      <Setting name="AI usage" say={view.words ?? (view.status === 'checking' ? 'Reading your allowance.' : 'Your allowance shows here once Ironleaf’s cloud answers.')}>
        <Btn onClick={() => void refreshIronleafAi()}>Check now</Btn>
      </Setting>
    );
  return (
    <>
      <Setting name="AI usage" say={`${remainingPlainWords(u)}. ${meterNote(u)}`} below={<Meter done={u.used} of={u.allowance} say={meterWords(u)} />}>
        <Btn kind="quiet" onClick={() => void openSite('billing')}>Change plan…</Btn>
        <Btn onClick={() => void topUp()}>Top up, A$5…</Btn>
      </Setting>
      <details className="set-more">
        <summary>What it went on</summary>
        <div>
          <table className="d-table">
            <thead><tr><th>What</th><th>Costs</th><th>Left this month</th></tr></thead>
            <tbody>{equivalentRows(u).map((r) => <tr key={r.label}><td>{r.label}</td><td>{r.each}</td><td>{r.left}</td></tr>)}</tbody>
          </table>
          <Rows name="Lately">
            {u.recent.map((r, i) => <Row key={i} name={featureWords(r.feature)} facts={when(r.at)} aside={plural(r.credits < 10 ? Math.round(r.credits * 10) / 10 : Math.round(r.credits), 'credit')} />)}
          </Rows>
        </div>
      </details>
    </>
  );
}

function SignedIn({ view }: { view: AccountView }) {
  const screen = accountScreen(view);
  const ai = useIronleafAi();
  const devices = view.me?.devices ?? [];
  // The plans are there for whoever has none, and for a Sync plan from before the AI came with them.
  const plans = screen.offers.find((o) => o.id === 'sync')?.words ?? (ai?.status === 'no-plan' && PLANS_LINE.account);
  const others = screen.offers.filter((o) => o.id !== 'sync');
  const plan = (screen.plan === 'Sync' || screen.plan === 'Community') && ai?.usage?.plan ? planWords(ai.usage.plan) : screen.plan;
  const rename = async (id: string, name: string) => {
    const next = (await prompt('Rename this device', { value: name, ok: 'Rename' }))?.trim();
    if (next && next !== name) void account.renameDevice(id, next);
  };
  const remove = async (id: string, name: string) => {
    if (await confirm(`Remove ${name}?`, { message: 'It stops syncing and is signed out of your account. Its notes stay on it.', ok: 'Remove', danger: true })) void account.removeDevice(id);
  };
  const signOut = async () => {
    if (await confirm('Sign out of Ironleaf?', { message: 'Your notes stay exactly as they are. Sync and anything else paid for stops on this PC until you sign in again.', ok: 'Sign out' })) void account.signOut();
  };
  const startTeam = async () => {
    const teamName = (await prompt('Name your team', { message: `A team starts at ${TEAMS_MIN_SEATS} seats. You choose how many at checkout, and can change it later.`, placeholder: 'Your team or organisation', ok: 'Go to checkout' }))?.trim();
    if (teamName) void checkout({ product: 'teams', seats: TEAMS_MIN_SEATS, teamName });
  };
  return (
    <>
      <Part name={screen.name || screen.email || 'Your account'}>
        <Setting name="Your account" say={`${screen.name && screen.email ? `${screen.email}. ` : ''}${view.refreshedAt ? `Up to date ${when(view.refreshedAt)}.` : ''}`}>
          <Btn kind="quiet" onClick={() => void account.refresh()}>Check now</Btn>
          <Btn onClick={() => void signOut()}>Sign out</Btn>
        </Setting>
        <Setting name="Your plan" say={<>{plan}. {screen.planWhen ? `${screen.planWhen}.` : !screen.features.length && 'Every feature of Ironleaf on this PC, free and open source.'}</>} below={screen.features.length > 0 && <ul className="set-lines">{screen.features.map((f) => <li key={f}>{f}</li>)}</ul>}>
          {screen.billing && <Btn onClick={() => void account.portal()}>Manage billing…</Btn>}
        </Setting>
        {ai && ai.status !== 'no-plan' && ai.status !== 'off' && <Allowance view={ai} />}
        <Setting
          name="Devices"
          say={devices.length ? (view.me?.deviceLimit ? `${devices.length} of ${view.me.deviceLimit}.` : undefined) : view.online === false ? 'They show here once Ironleaf is back online.' : 'None yet.'}
          below={devices.length > 0 && <Rows name="Devices">{devices.map((d) => <Row key={d.id} name={d.name} facts={deviceWords(d, view.deviceId).replace(' · ', ', ')} acts={<><Btn kind="quiet" onClick={() => void rename(d.id, d.name)}>Rename</Btn>{d.id !== view.deviceId && <Btn kind="quiet" onClick={() => void remove(d.id, d.name)}>Remove</Btn>}</>} />)}</Rows>}
        />
      </Part>
      {(plans || others.length > 0) && (
        <Part name="More from Ironleaf">
          {plans && <Setting name="Upgrade" say={plans} below={<Plans />} />}
          {others.map((o) => (
            <Setting key={o.id} name={o.id === 'teams' ? 'Teams' : 'Supporter'} say={o.words}>
              <Btn onClick={() => void (o.id === 'teams' ? startTeam() : checkout({ product: 'supporter' }))}>{o.label}…</Btn>
            </Setting>
          ))}
        </Part>
      )}
    </>
  );
}

function SignedOut({ view }: { view: AccountView | null }) {
  const { kind, lead } = accountScreen(view);
  const can = kind === 'signed-out' || kind === 'signing-in';
  // Turned off by an organisation, or not in this build: it says so, and offers nothing.
  if (!can) return <Setting name="Your account" say={lead} />;
  // No style snippet can reach the way in (shared/css-snippets.ts).
  return (
    <div className={PROTECTED_CLASS}>
      <Setting name="Your account" say="Everything Ironleaf does on this PC works without one. An account is only for the cloud. You sign in with Kaitiaki ID, in your browser." below={<dl className="set-pairs">{ACCOUNT_PURPOSE.map((p) => <div key={p.title}><dt>{p.title}</dt><dd>{p.words}</dd></div>)}</dl>}>
        {kind === 'signing-in' && <Btn kind="quiet" onClick={() => void account.cancel()}>Stop waiting for the browser</Btn>}
        {kind === 'signed-out' && <Btn kind="main" onClick={() => void account.signIn()}>Sign in or make one…</Btn>}
      </Setting>
      <Setting name="Plans" find="Upgrade" say={PLANS_LINE.account}>
        <Btn onClick={() => void openSite('pricing')}>See them on the website</Btn>
      </Setting>
    </div>
  );
}

/** With accounts turned off there is no team to join, so only one already joined shows. */
function Team({ canJoin }: { canJoin: boolean }) {
  const view = useTeams();
  const team = view?.team;
  if (!team && !canJoin) return null;
  const say = !view ? '' : view.authExpired || isExpiredSignInError(view.error) ? 'Your sign-in has run out. Sign in again.' : team ? `${team.name}: ${team.seatsUsed} of ${team.seats} seats used, ${plural(view.vaults.length, 'shared space')}.` : 'Shared spaces for a few people, sealed so only they can read them.';
  return (
    <Setting name="Team" say={say}>
      <Btn onClick={() => A.openTeam()}>{team ? 'Open your team' : 'Join or start one'}</Btn>
    </Setting>
  );
}

export function Account() {
  const view = useAccount();
  // Signed in from an earlier run: the plan and the devices are read once.
  const asked = useRef(false);
  useEffect(() => {
    if (view?.status !== 'signed-in' || view.me || asked.current) return;
    asked.current = true;
    void account.refresh();
  }, [view]);
  const { kind, notes } = accountScreen(view);
  return (
    <>
      {notes.map((n) => <p key={n} className="d-said set-managed" role="status">{n}</p>)}
      {view?.status === 'signed-in' ? <SignedIn view={view} /> : <SignedOut view={view} />}
      <Team canJoin={kind !== 'off' && kind !== 'unconfigured'} />
    </>
  );
}
