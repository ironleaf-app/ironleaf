// The account's lines in the menu on the notes' name (desk/Band.tsx): who is signed in and on which plan, the way in or
// out, and the update when there is one. Signing in is never needed, and the line says so.

import type { UpdateState } from '../../../../main/update-check';
import { accountScreen, entitlementsOf, planName, type AccountView } from '../../../../shared/account';
import { openAboutPage } from '../about/aboutState';
import { confirm } from '../Dialogs';
import type { MenuItem } from '../Menu';
import { account, openAccountPage, signInFromAnywhere } from './accountState';

/** The plan in a word or two; a team's plan names the team. */
export function planWords(view: AccountView, aiPlan?: string | null): string {
  const has = entitlementsOf(view);
  if (has.includes('teams')) return view.me?.teams?.find((t) => t.name)?.name ?? 'Teams';
  const plan = accountScreen(view).plan ?? 'Community';
  if (!['Community', 'Supporter', 'Sync'].includes(plan)) return plan;
  if (has.includes('ai') && aiPlan) return planName(aiPlan);
  return has.includes('sync') ? 'Sync' : has.includes('supporter') ? 'Supporter' : 'Community';
}

function updateWords(update: UpdateState | null): string | undefined {
  if (!update?.available) return undefined;
  if (update.stage === 'ready') return 'Restart to update';
  if (update.stage === 'downloading' || update.stage === 'verifying') return 'Downloading';
  return update.enabled && !update.available.dismissed ? 'Update available' : undefined;
}

const signOut = async () => {
  if (await confirm('Sign out of Ironleaf?', { message: 'Your notes stay exactly as they are. Paid cloud products stop on this computer until you sign in again.', ok: 'Sign out' })) await account.signOut();
};

export function accountItems(view: AccountView | null, update: UpdateState | null, version: string, aiPlan?: string | null): MenuItem[] {
  const about: MenuItem = { label: 'About Ironleaf', icon: 'info', hint: updateWords(update) ?? (version || update?.current), run: openAboutPage };
  const status = view?.status ?? 'signed-out';
  if (status === 'signed-out') return [{ label: 'Sign in (you never have to)', icon: 'person', run: signInFromAnywhere }, about];
  if (status === 'signing-in') return [{ heading: 'Finish signing in in your browser' }, { label: 'Cancel signing in', icon: 'close', run: () => void account.cancel() }, about];
  // Turned off here, or not in this build: the account's page says which.
  if (status !== 'signed-in') return [{ label: 'Account', icon: 'person', run: openAccountPage }, about];
  const who = accountScreen(view);
  return [
    { heading: who.name && who.email ? `${who.name}, ${who.email}` : (who.name ?? who.email ?? 'Signed in') },
    { label: 'Account and plan', icon: 'person', hint: planWords(view!, aiPlan), run: openAccountPage },
    ...(who.billing ? [{ label: 'Manage billing', icon: 'wallet' as const, run: () => void account.portal() }] : []),
    { label: 'Sign out', icon: 'close', run: () => void signOut() },
    { separator: true },
    about,
  ];
}
