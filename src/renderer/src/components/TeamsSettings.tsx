// SPDX-License-Identifier: AGPL-3.0-or-later
// Settings › Teams (Ironleaf Teams; Ironleaf Cloud's docs/TEAMS.md). With a Teams licence: the team, its seats, its
// members and roles (owners and admins invite by email, change roles, remove), its shared vaults (make one from the
// open notes, or sync the open notes with one), and the policy the team sets, shown as "Managed by your team". The
// admin console proper (billing, SSO set-up, audit export) is on the website; this is the everyday part. The work is
// src/main/teams/core.ts; this page only shows its view and calls it.

import { useEffect, useId, useState } from 'react';
import type { TeamsView } from '../../../main/teams/view';
import { errorMessage } from '../lib/errors';
import { confirm, prompt } from './Dialogs';
import { Icon } from './Icon';
import { Row } from './Settings';

const day = (t: number) => (t ? new Date(t).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const ROLE_WORDS = { owner: 'Owner', admin: 'Admin', member: 'Member' } as const;

export function TeamsSettings({ onAccount }: { onAccount: () => void }) {
  const [v, setV] = useState<TeamsView | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ words: string; error?: boolean } | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'member' | 'admin'>('member');
  const inviteId = useId();

  useEffect(() => {
    let live = true;
    const api = window.nv.teams;
    void api.view().then((x) => live && setV(x)).catch((err) => live && setFeedback({ words: errorMessage(err), error: true }));
    const off = api.onChange((x) => live && setV(x));
    return () => {
      live = false;
      off();
    };
  }, []);

  const act = async (fn: () => Promise<TeamsView>, done?: string) => {
    setBusy(true);
    try {
      setV(await fn());
      setFeedback(done ? { words: done } : null);
      return true;
    } catch (err) {
      setFeedback({ words: errorMessage(err), error: true });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const readError = v?.status !== 'ready' && feedback?.error ? feedback.words : v?.error;
  const retry = readError && (
    <Row title="Couldn’t load Teams" hint={<span role="status">{readError}</span>}>
      <button type="button" className="button" disabled={busy} onClick={() => void act(() => window.nv.teams.view())}>Try again</button>
    </Row>
  );
  if (!v) return retry || <p className="setting-said">Loading Teams…</p>;

  if (v.status !== 'ready' || !v.team) {
    if (retry) return retry;
    if (v.status === 'signed-out' || v.status === 'no-teams') {
      const signedOut = v.status === 'signed-out';
      return (
        <Row title={signedOut ? 'Sign in to see your team' : 'Teams plan'} hint={signedOut ? 'Use your Ironleaf account to see your shared vaults and team settings.' : 'For groups of three or more, with shared vaults, single sign-on and team policy.'}>
          <button type="button" className="button" onClick={onAccount}>Open Account and plan</button>
        </Row>
      );
    }
    return (
      <Row title="Join your team" hint="Accept your invitation link, or ask your team’s admin for one.">
        <button type="button" className="button" disabled={busy} onClick={() => void act(() => window.nv.teams.view())}>Check membership</button>
      </Row>
    );
  }

  const t = v.team;
  const invite = async () => {
    const address = email.trim();
    if (await act(() => window.nv.teams.invite(address, role), `Invited ${address}. They get an email with a link.`)) setEmail('');
  };
  const makeVault = async () => {
    const name = await prompt('Share these notes with the team', { message: 'The open notes become a shared vault every member can sync. Its name is only seen by the team.', placeholder: 'Shared vault name', ok: 'Share' });
    if (name) await act(() => window.nv.teams.createVault(name), 'Shared. Verify a member’s PC to give it access.');
  };

  return (
    <>
      <p className="setting-said">
        <Icon name="people" size={14} /> <b>{t.name}</b>: you are {ROLE_WORDS[t.role].toLowerCase()}. {t.seatsUsed} of {t.seats} seats used{t.sso ? '; sign-in goes through your organisation' : ''}.
      </p>
      {retry}
      {v.notes.map((n) => (
        <p key={n} className="setting-said">
          {n}
        </p>
      ))}
      {feedback && <p className={`setting-said${feedback.error ? ' warn' : ''}`} role="status">{feedback.words}</p>}

      {v.teams.length > 1 && (
        <Row title="Team" hint="You are in more than one team.">
          <select className="setting-input" aria-label="Team" disabled={busy} value={t.id} onChange={(e) => void act(() => window.nv.teams.view(e.target.value))}>
            {v.teams.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </Row>
      )}

      <h3>Members</h3>
      {v.members.map((m) => (
        <Row key={m.accountId} title={`${m.name || m.email}${m.me ? ' (you)' : ''}`} hint={m.name ? m.email : undefined}>
          {t.isOwner && !m.me && m.role !== 'owner' ? (
            <select className="setting-input" aria-label={`Role for ${m.name || m.email}`} disabled={busy} value={m.role} onChange={(e) => void act(() => window.nv.teams.setRole(m.accountId, e.target.value as 'admin' | 'member'))}>
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </select>
          ) : (
            <span className="capture-status">{ROLE_WORDS[m.role]}</span>
          )}
          {m.role !== 'owner' && (m.me || t.isOwner || (t.canAdmin && m.role === 'member')) && (
            <button
              className="button"
              aria-label={m.me ? `Leave ${t.name}` : `Remove ${m.name || m.email}`}
              disabled={busy}
              onClick={() =>
                void confirm(m.me ? `Leave ${t.name}?` : `Remove ${m.name || m.email} from ${t.name}?`, { message: 'Shared vaults get a new key, so they can’t open anything added from now on. What is on their PCs already stays there.', ok: m.me ? 'Leave' : 'Remove', danger: true }).then((ok) => ok && act(() => window.nv.teams.remove(m.accountId)))
              }
            >
              {m.me ? 'Leave' : 'Remove'}
            </button>
          )}
        </Row>
      ))}

      {t.canAdmin && (
        <>
          <Row title="Invite someone" hint={t.seatsUsed >= t.seats ? 'All seats are taken. Add seats in Account and plan.' : 'They get an email with a link and sign in with that address.'} stacked>
            <form className="team-invite" aria-label="Invite someone" method="post" onSubmit={(e) => {
              e.preventDefault();
              if (!busy && t.seatsUsed < t.seats) void invite();
            }}>
              <label className="team-invite-field" htmlFor={`${inviteId}-email`}>
                <span>Email address</span>
                <input className="setting-input" id={`${inviteId}-email`} name="email" type="email" required value={email} disabled={busy || t.seatsUsed >= t.seats} onChange={(e) => setEmail(e.target.value)} />
              </label>
              {t.isOwner && (
                <label className="team-invite-field" htmlFor={`${inviteId}-role`}>
                  <span>Role</span>
                  <select className="setting-input" id={`${inviteId}-role`} name="role" disabled={busy || t.seatsUsed >= t.seats} value={role} onChange={(e) => setRole(e.target.value as 'member' | 'admin')}>
                    <option value="member">Member</option>
                    <option value="admin">Admin</option>
                  </select>
                </label>
              )}
              {t.seatsUsed >= t.seats
                ? <button type="button" className="button" onClick={onAccount}>Open Account and plan</button>
                : <button type="submit" className="button primary" disabled={busy}>Invite</button>}
            </form>
          </Row>
          {v.invites.map((i) => (
            <Row key={i.id} title={i.email} hint={`Invited as ${ROLE_WORDS[i.role].toLowerCase()}; the link works until ${day(i.expires)}.`}>
              <button className="button" aria-label={`Withdraw invitation for ${i.email}`} disabled={busy} onClick={() => void act(() => window.nv.teams.revokeInvite(i.id), 'Invite withdrawn.')}>
                Withdraw
              </button>
            </Row>
          ))}
        </>
      )}

      <h3>Shared vaults</h3>
      <p className="setting-said">End-to-end encrypted like Sync: each member’s PC holds the key, the cloud never sees names or words.</p>
      {!v.keyProtected && <p className="setting-said warn">This PC can’t protect a team key (no system keyring), so shared vaults can’t be used here.</p>}
      {v.deviceCode && <Row title="This PC’s verification code" hint="Give this code directly to the person sharing the vault."><code>{v.deviceCode}</code></Row>}
      {v.vaults.map((x) => (
        <Row key={x.id} title={x.name ?? 'A shared vault'} hint={x.here ? 'These notes sync with it.' : !x.hasKey ? 'Ask someone with access to verify your PC code, then enter their vault code here.' : x.rotationNeeded ? 'Someone left: an admin’s Ironleaf makes a new key.' : 'Ready to sync on this PC.'}>
          {x.code && <code title="Vault verification code">{x.code}</code>}
          <button className="button" disabled={busy || !v.keyProtected} onClick={async () => {
            const code = await prompt(x.hasKey ? 'Verify a member’s PC' : 'Verify this vault', { message: x.hasKey ? 'Ask the member directly for the code shown on their PC in Settings › Teams.' : 'Ask the person sharing this vault directly for its vault code.', ok: 'Verify' });
            if (code) await act(() => window.nv.teams.verify(x.id, code));
          }}>{x.hasKey ? 'Verify a PC' : 'Verify vault'}</button>
          {x.hasKey && !x.here && (
            <button className="button" disabled={busy || !v.here.notesOpen || v.here.syncOn} title={v.here.syncOn ? 'These notes already sync. Open an empty notes folder first.' : undefined} onClick={() => void act(() => window.nv.teams.joinVault(x.id), 'These notes now sync with the shared vault.')}>
              Sync these notes with it
            </button>
          )}
          {t.canAdmin && x.hasKey && (
            <button className="button" disabled={busy} onClick={() => void confirm('Make a new key for this shared vault?', { message: 'Everything added from now on uses the new key. Every member’s PC gets it.' }).then((ok) => ok && act(() => window.nv.teams.rotate(x.id), 'New key made.'))}>
              New key
            </button>
          )}
        </Row>
      ))}
      {!v.vaults.length && <p className="setting-said">No shared vaults yet.</p>}
      {t.canAdmin && (
        <Row title="Share these notes with the team" hint={!v.here.notesOpen ? 'Open the notes to share first.' : v.here.syncOn ? 'These notes already sync. Turn sync off in Backups and sync first.' : 'The open notes become a shared vault.'}>
          <button className="button primary" disabled={busy || !v.here.notesOpen || v.here.syncOn || !v.keyProtected} onClick={() => void makeVault()}>
            Share…
          </button>
        </Row>
      )}

      <h3>Team policy</h3>
      {v.policy.applied && v.policy.words.length ? (
        <div className="team-policy-note" role="note">
          <b>Managed by your team.</b> {v.policy.words.join(' ')}
          {v.policy.updatedAt ? ` (Set ${day(v.policy.updatedAt)}.)` : ''}
        </div>
      ) : (
        <p className="setting-said">Your team sets no policy: every choice in Ironleaf is yours.</p>
      )}
      {v.audit.on && (
        <Row title="Audit trail" hint={`Your team asks for what AI apps and agents do here (which agent, which tool, the outcome; never a note). ${v.audit.sent} sent this session${v.audit.waiting ? `, ${v.audit.waiting} waiting` : ''}.`}>
          <button className="button" disabled={busy} onClick={() => void act(() => window.nv.teams.uploadNow())}>
            Send now
          </button>
        </Row>
      )}
    </>
  );
}
