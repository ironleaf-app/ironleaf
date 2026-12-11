// SPDX-License-Identifier: AGPL-3.0-or-later
// Native <dialog> for inviting people to a team: live address validation before sending,
// plain role descriptions, seats remaining, and ready-to-paste friendly messages after sending.

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { InviteResult, InviteRole, TeamsView } from '../../../../main/teams/view';
import { formatInviteMessage, inviteFailureWithFix, parseInviteAddresses } from '../../../../shared/biz-team-helpers';
import { plural } from '../../../../shared/words';
import { errorMessage } from '../../lib/errors';
import { toast } from '../../state/store';
import { Icon } from '../Icon';
import { PersonAvatar } from './TeamAvatar';
import { updateTeamsView } from './TeamEntry';

interface SentEntry {
  address: string;
  email: string;
  success: boolean;
  problem?: string;
  inviteText?: string;
}

const ROLES: readonly { id: InviteRole; title: string; words: string }[] = [
  { id: 'member', title: 'Member', words: 'Read and change notes in spaces.' },
  { id: 'viewer', title: 'Viewer', words: 'Read only.' },
  { id: 'admin', title: 'Admin', words: 'Also invites people and makes spaces.' },
];

export function TeamInviteDialog({
  open,
  view,
  onClose,
}: {
  open: boolean;
  view: TeamsView;
  onClose(): void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const headingId = useId();
  const team = view.team;

  const [raw, setRaw] = useState('');
  const [role, setRole] = useState<InviteRole>('member');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<SentEntry[] | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
      setError('');
      setCopiedKey(null);
      if (!sent) requestAnimationFrame(() => inputRef.current?.focus());
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, sent]);

  const handleClose = () => {
    setRaw('');
    setRole('member');
    setSent(null);
    setError('');
    setCopiedKey(null);
    onClose();
  };

  const seatsLeft = team ? Math.max(0, team.seats - team.seatsUsed) : 0;
  const parsed = useMemo(
    () => parseInviteAddresses(raw, view.members, view.invites),
    [raw, view.members, view.invites],
  );
  const valid = parsed.filter((item) => item.ok);
  const invalid = parsed.filter((item) => !item.ok);
  const overLimit = valid.length > seatsLeft;

  const copyText = (text: string, key: string, notice: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      toast(notice);
    });
  };

  const sendInvites = async () => {
    if (!team || busy || !valid.length || seatsLeft === 0) return;
    setBusy(true);
    setError('');
    try {
      const addresses = valid.map((item) => item.email).join('\n');
      const out = await window.nv.teams.inviteAll(addresses, role);
      updateTeamsView(out.view);
      const byEmail = new Map(out.view.invites.map((inv) => [inv.email.trim().toLowerCase(), inv]));
      const entries: SentEntry[] = out.results.map((result: InviteResult) => {
        const email = result.address.trim().toLowerCase();
        const invite = byEmail.get(email);
        const inviteText = result.success
          ? formatInviteMessage({
              teamName: team.name,
              email: invite?.email ?? result.address,
              link: invite?.link,
              website: invite?.website,
              code: invite?.code,
            })
          : undefined;
        return {
          address: result.address,
          email,
          success: result.success,
          problem: result.problem,
          inviteText,
        };
      });
      setSent(entries);
      setRaw('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const succeeded = sent?.filter((item) => item.success && item.inviteText) ?? [];

  return (
    <dialog
      ref={ref}
      className="biz-team-dialog biz-team-invite-dialog"
      closedby="any"
      aria-labelledby={headingId}
      onClose={handleClose}
    >
      <div className="biz-team-dialog-head">
        <div className="biz-team-dialog-titles">
          <h2 id={headingId}>{sent ? 'Invites sent' : 'Who do you want to invite?'}</h2>
          {team && (
            <p className="biz-team-dialog-sub">
              {plural(seatsLeft, 'seat')} left of {team.seats}
            </p>
          )}
        </div>
        <button type="button" className="iconbtn biz-team-dialog-x" aria-label="Close" onClick={() => ref.current?.close()}>
          <Icon name="close" size={16} />
        </button>
      </div>

      {!team ? null : sent ? (
        <div className="biz-team-dialog-body">
          <p className="biz-team-muted">
            Copy a ready-to-send message with the invite link, join code and steps to join.
          </p>
          <ul className="biz-team-sent-list" aria-label="Invite results">
            {sent.map((entry, idx) => (
              <li key={`${entry.email}-${idx}`} className={`biz-team-sent-item${entry.success ? '' : ' is-bad'}`}>
                <PersonAvatar email={entry.email} size="sm" />
                <div className="biz-team-sent-words">
                  <span className="biz-team-sent-addr">{entry.address}</span>
                  {entry.success ? (
                    <span className="biz-team-muted">Ready to share</span>
                  ) : (
                    <span className="biz-team-bad-reason">{inviteFailureWithFix(entry.problem)}</span>
                  )}
                </div>
                {entry.success && entry.inviteText && (
                  <button
                    type="button"
                    className="button"
                    onClick={() => copyText(entry.inviteText!, entry.email, `Invite message copied for ${entry.address}.`)}
                  >
                    {copiedKey === entry.email ? 'Copied' : 'Copy message'}
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="biz-team-dialog-actions">
            {succeeded.length > 0 && (
              <button
                type="button"
                className="button"
                onClick={() =>
                  copyText(
                    succeeded.map((item) => item.inviteText!).join('\n\n---\n\n'),
                    'all',
                    'All invite messages copied.',
                  )
                }
              >
                {copiedKey === 'all' ? 'Copied all' : 'Copy all'}
              </button>
            )}
            <button
              type="button"
              className="button"
              onClick={() => {
                setSent(null);
                requestAnimationFrame(() => inputRef.current?.focus());
              }}
            >
              Invite more people
            </button>
            <button type="button" className="button primary" onClick={() => ref.current?.close()}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <form
          className="biz-team-form"
          method="post"
          onSubmit={(event) => {
            event.preventDefault();
            void sendInvites();
          }}
        >
          {!view.keyProtected && (
            <p className="warn" role="alert">
              This PC needs a system keyring before it can create team invites.
            </p>
          )}
          {seatsLeft === 0 && (
            <p className="warn" role="alert">
              No seats left. Add seats in Team → Settings before sending more invites.
            </p>
          )}

          <label>
            <span>Email addresses</span>
            <textarea
              ref={inputRef}
              className="setting-input"
              name="emails"
              rows={3}
              spellCheck={false}
              placeholder="Paste one or more email addresses, separated by commas or new lines"
              value={raw}
              onChange={(event) => setRaw(event.target.value)}
            />
          </label>

          {parsed.length > 0 && (
            <ul className="biz-team-addr-list" aria-label="Addresses to invite">
              {parsed.map((item, idx) => (
                <li key={`${item.raw}-${idx}`} className={`biz-team-addr-item${item.ok ? ' is-ok' : ' is-bad'}`}>
                  <span className="biz-team-addr-icon" aria-hidden="true">
                    <Icon name={item.ok ? 'check' : 'warning'} size={14} />
                  </span>
                  <div className="biz-team-addr-words">
                    <span className="biz-team-addr-label">{item.label}</span>
                    {!item.ok && item.reason && <span className="biz-team-bad-reason">{item.reason}</span>}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {overLimit && (
            <p className="warn" role="alert">
              You have {valid.length} valid addresses, but only {seatsLeft === 1 ? '1 seat' : `${seatsLeft} seats`} left. Remove {valid.length - seatsLeft} or add seats in Settings first.
            </p>
          )}

          <fieldset className="biz-team-role-fieldset">
            <legend>Role</legend>
            <div className="biz-team-role-choices">
              {ROLES.map((item) => {
                const disabled = item.id === 'admin' && !team.isOwner;
                return (
                  <label key={item.id} className={`biz-team-role-choice${role === item.id ? ' is-picked' : ''}${disabled ? ' is-disabled' : ''}`}>
                    <input
                      type="radio"
                      name="invite-role"
                      value={item.id}
                      checked={role === item.id}
                      disabled={disabled}
                      onChange={() => setRole(item.id)}
                    />
                    <span className="biz-team-role-copy">
                      <strong>{item.title}</strong>
                      <span>{disabled ? 'Only the team owner can invite admins.' : item.words}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {error && <p className="warn" role="alert">{error}</p>}

          <div className="biz-team-dialog-actions">
            <button type="button" className="button" onClick={() => ref.current?.close()}>Cancel</button>
            <button
              type="submit"
              className="button primary"
              disabled={busy || !view.keyProtected || seatsLeft === 0 || valid.length === 0 || overLimit}
            >
              {busy
                ? 'Sending…'
                : valid.length > 1
                  ? `Send ${plural(valid.length, 'invite')}`
                  : 'Send invite'}
            </button>
          </div>
          {invalid.length > 0 && valid.length > 0 && (
            <p className="biz-team-muted">
              Only valid addresses will be invited ({valid.length} ready, {invalid.length} skipped).
            </p>
          )}
        </form>
      )}
    </dialog>
  );
}
