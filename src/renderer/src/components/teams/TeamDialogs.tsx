// SPDX-License-Identifier: AGPL-3.0-or-later
// Native <dialog> modals for the Team place: check by hand, pair another PC,
// assign a task in a shared space, create or customise a space, and pin a notice.

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import type { SpaceStyle, TeamsMemberView, TeamsVaultView, TeamsView } from '../../../../main/teams/view';
import {
  SPACE_COLOURS,
  SPACE_ICONS,
  defaultSpaceColour,
  defaultSpaceIcon,
  pathInSpace,
} from '../../../../shared/biz-team-helpers';
import { addDays, isoOf } from '../../../../shared/hub';
import { personLabel, teamMark } from '../../../../shared/team-people';
import type { NoteMeta } from '../../../../shared/types';
import { errorMessage } from '../../lib/errors';
import { toast } from '../../state/store';
import { Icon, type IconName } from '../Icon';
import { PersonAvatar } from './TeamAvatar';
import { updateTeamsView } from './TeamEntry';

export function TeamModalDialog({
  open,
  title,
  subtitle,
  wide,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  wide?: boolean;
  onClose(): void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const headingId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`biz-team-dialog${wide ? ' is-wide' : ''}`}
      closedby="any"
      aria-labelledby={headingId}
      onClose={onClose}
    >
      <div className="biz-team-dialog-head">
        <div className="biz-team-dialog-titles">
          <h2 id={headingId}>{title}</h2>
          {subtitle && <p className="biz-team-dialog-sub">{subtitle}</p>}
        </div>
        <button type="button" className="iconbtn biz-team-dialog-x" aria-label="Close" onClick={() => ref.current?.close()}>
          <Icon name="close" size={16} />
        </button>
      </div>
      {open ? children : null}
    </dialog>
  );
}

export function VerifySpaceDialog({
  space,
  deviceCode,
  keyProtected,
  onClose,
}: {
  space: TeamsVaultView | null;
  deviceCode?: string;
  keyProtected: boolean;
  onClose(): void;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (space) {
      setCode('');
      setError('');
      setCopied(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [space]);

  const ownCode = space?.hasKey ? space.code : deviceCode;

  return (
    <TeamModalDialog
      open={!!space}
      title={space ? `Check ${space.name ?? 'space'} by hand` : 'Check by hand'}
      subtitle="Compare codes directly over a call or in person to verify encryption keys."
      onClose={onClose}
    >
      {space && (
        <div className="biz-team-dialog-body">
          {ownCode && (
            <div className="biz-team-code-box">
              <div className="biz-team-code-meta">
                <span>{space.hasKey ? 'Space code' : 'This PC’s code'}</span>
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(ownCode).then(() => {
                      setCopied(true);
                      toast('Verification code copied.');
                    });
                  }}
                >
                  {copied ? 'Copied' : 'Copy code'}
                </button>
              </div>
              <code className="biz-team-code">{ownCode}</code>
            </div>
          )}
          <form
            className="biz-team-form"
            method="post"
            onSubmit={(event) => {
              event.preventDefault();
              if (busy || !code.trim()) return;
              setBusy(true);
              setError('');
              void window.nv.teams.verify(space.id, code.trim()).then((next) => {
                updateTeamsView(next);
                toast('Code verified.');
                onClose();
              }, (err) => setError(errorMessage(err))).finally(() => setBusy(false));
            }}
          >
            <label>
              <span>{space.hasKey ? 'Other PC’s code' : 'Space code from your colleague'}</span>
              <input
                ref={inputRef}
                className="setting-input"
                name="verify-code"
                autoComplete="off"
                spellCheck={false}
                required
                placeholder="Paste the complete verification code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </label>
            {error && <p className="warn" role="alert">{error}</p>}
            <div className="biz-team-dialog-actions">
              <button type="button" className="button" onClick={onClose}>Cancel</button>
              <button type="submit" className="button primary" disabled={busy || !keyProtected || !code.trim()}>
                {busy ? 'Verifying…' : space.hasKey ? 'Verify PC' : 'Verify space'}
              </button>
            </div>
          </form>
        </div>
      )}
    </TeamModalDialog>
  );
}

export function PairDeviceDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose(): void;
}) {
  const [pair, setPair] = useState<{ link: string; code: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) {
      setPair(null);
      setError('');
      setCopied(false);
    }
  }, [open]);

  const makeLink = () => {
    setBusy(true);
    setError('');
    setCopied(false);
    void window.nv.teams.offerPair().then(setPair, (err) => setError(errorMessage(err))).finally(() => setBusy(false));
  };

  return (
    <TeamModalDialog
      open={open}
      title="Add another of your PCs"
      subtitle="Open this pairing link on your other PC and sign in with the same account. The link works for 15 minutes."
      onClose={onClose}
    >
      <div className="biz-team-dialog-body">
        <p className="biz-team-muted">
          Keep this PC open until your team’s spaces appear on the other PC.
        </p>
        {!pair ? (
          <div className="biz-team-actions">
            <button type="button" className="button primary" disabled={busy} onClick={makeLink}>
              {busy ? 'Making link…' : 'Make pairing link'}
            </button>
          </div>
        ) : (
          <div className="biz-team-code-box">
            <div className="biz-team-code-meta">
              <span>Pairing code</span>
              <button
                type="button"
                className="button primary"
                onClick={() => {
                  void navigator.clipboard.writeText(pair.link).then(() => {
                    setCopied(true);
                    toast('Pairing link copied.');
                  });
                }}
              >
                {copied ? 'Copied' : 'Copy pairing link'}
              </button>
            </div>
            <code className="biz-team-code">{pair.code}</code>
          </div>
        )}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="biz-team-dialog-actions">
          <button type="button" className="button" onClick={onClose}>Close</button>
        </div>
      </div>
    </TeamModalDialog>
  );
}

function SpaceStylePicker({
  icon,
  colour,
  onIcon,
  onColour,
}: {
  icon: string;
  colour: string;
  onIcon(next: string): void;
  onColour(next: string): void;
}) {
  return (
    <div className="biz-team-style-picker">
      <div className="biz-team-style-group">
        <span className="biz-team-field-label">Icon</span>
        <div className="biz-team-icon-grid" role="radiogroup" aria-label="Space icon">
          {SPACE_ICONS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={icon === item.id}
              className={`biz-team-icon-pick${icon === item.id ? ' is-picked' : ''}`}
              data-space-colour={colour}
              title={item.label}
              aria-label={item.label}
              onClick={() => onIcon(item.id)}
            >
              <Icon name={item.id as IconName} size={16} />
            </button>
          ))}
        </div>
      </div>

      <div className="biz-team-style-group">
        <span className="biz-team-field-label">Colour</span>
        <div className="biz-team-colour-grid" role="radiogroup" aria-label="Space colour">
          {SPACE_COLOURS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={colour === item.id}
              className={`biz-team-colour-pick${colour === item.id ? ' is-picked' : ''}`}
              data-space-colour={item.id}
              title={item.label}
              aria-label={item.label}
              onClick={() => onColour(item.id)}
            >
              <span className="biz-team-colour-swatch" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function CreateSpaceDialog({
  open,
  canCreate,
  onClose,
}: {
  open: boolean;
  canCreate: boolean;
  onClose(): void;
}) {
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('folder');
  const [colour, setColour] = useState('sage');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setName('');
      setIcon('folder');
      setColour('sage');
      setError('');
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  return (
    <TeamModalDialog
      open={open}
      title="Create a shared space"
      subtitle="Everyone in this team can open notes in this space. Each space has its own folder and encryption key."
      onClose={onClose}
    >
      <form
        className="biz-team-form"
        method="post"
        onSubmit={(event) => {
          event.preventDefault();
          const cleanName = name.trim();
          if (busy || !cleanName) return;
          setBusy(true);
          setError('');
          void window.nv.teams.createVault(cleanName).then(async (next) => {
            const created = next.vaults.find((v) => v.name === cleanName && v.here);
            if (created) {
              try {
                const styled = await window.nv.teams.setSpaceStyle(created.id, { icon, colour });
                updateTeamsView(styled);
              } catch {
                updateTeamsView(next);
              }
            } else {
              updateTeamsView(next);
            }
            toast(`Created space “${cleanName}”.`);
            onClose();
          }, (err) => setError(errorMessage(err))).finally(() => setBusy(false));
        }}
      >
        <label>
          <span>Space name</span>
          <input
            ref={inputRef}
            className="setting-input"
            name="space-name"
            maxLength={100}
            required
            placeholder="For example, Client work or Operations"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>

        <SpaceStylePicker icon={icon} colour={colour} onIcon={setIcon} onColour={setColour} />

        {error && <p className="warn" role="alert">{error}</p>}
        <div className="biz-team-dialog-actions">
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary" disabled={busy || !canCreate || !name.trim()}>
            {busy ? 'Creating…' : 'Create space'}
          </button>
        </div>
      </form>
    </TeamModalDialog>
  );
}

export function EditSpaceStyleDialog({
  space,
  onClose,
}: {
  space: TeamsVaultView | null;
  onClose(): void;
}) {
  const [icon, setIcon] = useState('folder');
  const [colour, setColour] = useState('sage');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (space) {
      setIcon(space.icon ?? defaultSpaceIcon(space.name));
      setColour(space.colour ?? defaultSpaceColour(space.name ?? space.id));
      setError('');
    }
  }, [space]);

  const save = () => {
    if (!space || busy) return;
    setBusy(true);
    setError('');
    const style: SpaceStyle = { icon, colour };
    void window.nv.teams.setSpaceStyle(space.id, style).then((next) => {
      updateTeamsView(next);
      toast(`Updated look for ${space.name ?? 'space'}.`);
      onClose();
    }, (err) => setError(errorMessage(err))).finally(() => setBusy(false));
  };

  return (
    <TeamModalDialog
      open={!!space}
      title={space ? `Customise ${space.name ?? 'space'}` : 'Customise space'}
      subtitle="Choose an icon and colour saved with this space."
      onClose={onClose}
    >
      {space && (
        <div className="biz-team-dialog-body">
          <div className="biz-team-style-preview">
            <span className="biz-team-space-badge" data-space-colour={colour} aria-hidden="true">
              <Icon name={icon as IconName} size={20} />
            </span>
            <div className="biz-team-style-preview-words">
              <strong>{space.name ?? 'Shared space'}</strong>
              <span className="biz-team-muted">{space.folder ?? 'Shared folder'}</span>
            </div>
          </div>

          <SpaceStylePicker icon={icon} colour={colour} onIcon={setIcon} onColour={setColour} />

          {error && <p className="warn" role="alert">{error}</p>}
          <div className="biz-team-dialog-actions">
            <button type="button" className="button" onClick={onClose}>Cancel</button>
            <button type="button" className="button primary" disabled={busy} onClick={save}>
              {busy ? 'Saving…' : 'Save look'}
            </button>
          </div>
        </div>
      )}
    </TeamModalDialog>
  );
}

export function PinNoticeDialog({
  open,
  view,
  notes,
  onClose,
}: {
  open: boolean;
  view: TeamsView;
  notes: readonly NoteMeta[];
  onClose(): void;
}) {
  const [selected, setSelected] = useState(view.pinnedNotice?.path ?? '');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setSelected(view.pinnedNotice?.path ?? '');
      setQuery('');
      setError('');
    }
  }, [open, view.pinnedNotice?.path]);

  const sharedNotes = useMemo(() => {
    const mounted = view.vaults.filter((v) => v.here);
    const q = query.trim().toLowerCase();
    return notes
      .filter((note) => mounted.some((space) => pathInSpace(note.path, space.folder ?? '')))
      .filter((note) => !q || (note.label || note.title).toLowerCase().includes(q) || note.path.toLowerCase().includes(q))
      .sort((a, b) => b.mtime - a.mtime)
      .map((note) => ({
        note,
        spaceName: mounted.find((space) => pathInSpace(note.path, space.folder ?? ''))?.name ?? 'Shared space',
      }));
  }, [notes, view.vaults, query]);

  const applyNotice = (notePath: string | null) => {
    if (busy) return;
    setBusy(true);
    setError('');
    void window.nv.teams.setNotice(notePath).then((next) => {
      updateTeamsView(next);
      toast(notePath ? 'Notice pinned to Team home.' : 'Notice unpinned.');
      onClose();
    }, (err) => setError(errorMessage(err))).finally(() => setBusy(false));
  };

  return (
    <TeamModalDialog
      open={open}
      title="Pin a team notice"
      subtitle="Choose one note from your shared spaces to highlight at the top of Team home."
      onClose={onClose}
    >
      <div className="biz-team-dialog-body">
        <label className="biz-team-search is-full">
          <Icon name="search" size={15} />
          <input
            type="search"
            className="setting-input"
            aria-label="Filter shared notes"
            placeholder="Find a shared note"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>

        {sharedNotes.length > 0 ? (
          <ul className="biz-team-notice-picker" aria-label="Shared notes">
            {sharedNotes.map(({ note, spaceName }) => {
              const picked = selected === note.path;
              return (
                <li key={note.path}>
                  <button
                    type="button"
                    aria-pressed={picked}
                    className={`biz-team-notice-option${picked ? ' is-picked' : ''}`}
                    onClick={() => setSelected(note.path)}
                  >
                    <Icon name="doc" size={15} />
                    <span className="biz-team-notice-option-title">{note.label || note.title}</span>
                    <span className="biz-team-notice-option-space">{spaceName}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="biz-team-muted">No matching notes in your team’s spaces yet.</p>
        )}

        {error && <p className="warn" role="alert">{error}</p>}

        <div className="biz-team-dialog-actions">
          {view.pinnedNotice && (
            <button
              type="button"
              className="button biz-team-dialog-left"
              disabled={busy}
              onClick={() => applyNotice(null)}
            >
              Unpin notice
            </button>
          )}
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="button primary"
            disabled={busy || !selected}
            onClick={() => applyNotice(selected)}
          >
            {busy ? 'Pinning…' : 'Pin notice'}
          </button>
        </div>
      </div>
    </TeamModalDialog>
  );
}

export function AssignTaskDialog({
  open,
  view,
  initialAssigneeId,
  initialSpaceFolder,
  onDone,
  onClose,
}: {
  open: boolean;
  view: TeamsView;
  initialAssigneeId?: string;
  initialSpaceFolder?: string;
  onDone(): void;
  onClose(): void;
}) {
  const spaces = view.vaults.filter((v) => v.here && v.folder);
  const members: TeamsMemberView[] = view.members;
  const defaultMember = members.find((m) => !m.me) ?? members[0];
  const [spaceFolder, setSpaceFolder] = useState(spaces[0]?.folder ?? '');
  const [assigneeId, setAssigneeId] = useState(defaultMember?.accountId ?? '');
  const [text, setText] = useState('');
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const todayIso = isoOf(new Date());
  const tomorrowIso = addDays(todayIso, 1);
  const nextWeekIso = addDays(todayIso, 7);

  useEffect(() => {
    if (open) {
      setSpaceFolder(initialSpaceFolder || spaces[0]?.folder || '');
      setAssigneeId(initialAssigneeId || (members.find((m) => !m.me) ?? members[0])?.accountId || '');
      setText('');
      setDue('');
      setError('');
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open, initialAssigneeId, initialSpaceFolder]);

  const submit = async () => {
    const clean = text.trim();
    const person = members.find((m) => m.accountId === assigneeId);
    if (!clean || !person || !spaceFolder) return;
    setBusy(true);
    setError('');
    const notePath = `${spaceFolder}/Team tasks.md`;
    const duePart = due ? ` 📅 ${due}` : '';
    const taskLine = `- [ ] ${clean} @${personLabel(person)}${duePart} <!-- team-owner:${person.accountId} -->`;
    // Keep teamMark imported/used for consistency if needed; both @Name and team-owner are written cleanly.
    void teamMark;
    try {
      let existing: string | null = null;
      try {
        existing = await window.nv.notes.read(notePath);
      } catch {
        existing = null;
      }
      if (existing === null) {
        await window.nv.notes.create(notePath, `# Team tasks\n\n${taskLine}\n`);
      } else {
        const sep = existing.endsWith('\n') || !existing ? '' : '\n';
        await window.nv.notes.write(notePath, `${existing}${sep}${taskLine}\n`);
      }
      toast(`Gave task to ${personLabel(person)}.`, {
        label: 'Undo',
        run: () => {
          void (existing === null
            ? window.nv.files.trash(notePath)
            : window.nv.notes.write(notePath, existing)
          ).then(() => {
            void window.nv.teams.view().then(updateTeamsView, () => {});
            onDone();
            toast('Task undone.');
          }, (err) => setError(errorMessage(err)));
        },
      });
      void window.nv.teams.view().then(updateTeamsView, () => {});
      onDone();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <TeamModalDialog
      open={open}
      title="Give someone a task"
      subtitle="Saved into the shared space and shown on Who has what right away."
      onClose={onClose}
    >
      <form
        className="biz-team-form"
        method="post"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label>
          <span>Task</span>
          <input
            ref={inputRef}
            className="setting-input"
            name="task-text"
            required
            placeholder="What needs doing?"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </label>

        <div className="biz-team-form-pair">
          <div className="biz-team-field-stack">
            <span className="biz-team-field-label">Person</span>
            <div className="biz-team-person-chips" role="radiogroup" aria-label="Person">
              {members.map((member) => {
                const picked = assigneeId === member.accountId;
                return (
                  <button
                    key={member.accountId}
                    type="button"
                    role="radio"
                    aria-checked={picked}
                    className={`biz-team-person-chip${picked ? ' is-picked' : ''}`}
                    onClick={() => setAssigneeId(member.accountId)}
                  >
                    <PersonAvatar name={member.name} email={member.email} accountId={member.accountId} members={members} size="xs" />
                    <span>{personLabel(member)}{member.me ? ' (you)' : ''}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <label>
            <span>Space</span>
            <select className="setting-input" value={spaceFolder} onChange={(event) => setSpaceFolder(event.target.value)}>
              {spaces.map((space) => (
                <option key={space.id} value={space.folder}>
                  {space.name ?? space.folder}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="biz-team-field-stack">
          <span className="biz-team-field-label">Due date</span>
          <div className="biz-team-due-row">
            <div className="biz-team-due-chips" role="group" aria-label="Quick due dates">
              <button type="button" className={`biz-team-chip${due === '' ? ' is-picked' : ''}`} onClick={() => setDue('')}>
                No date
              </button>
              <button type="button" className={`biz-team-chip${due === todayIso ? ' is-picked' : ''}`} onClick={() => setDue(todayIso)}>
                Today
              </button>
              <button type="button" className={`biz-team-chip${due === tomorrowIso ? ' is-picked' : ''}`} onClick={() => setDue(tomorrowIso)}>
                Tomorrow
              </button>
              <button type="button" className={`biz-team-chip${due === nextWeekIso ? ' is-picked' : ''}`} onClick={() => setDue(nextWeekIso)}>
                In a week
              </button>
            </div>
            <input
              type="date"
              className="setting-input biz-team-due-input"
              aria-label="Pick due date"
              value={due}
              onChange={(event) => setDue(event.target.value)}
            />
          </div>
        </div>

        {error && <p className="warn" role="alert">{error}</p>}
        <div className="biz-team-dialog-actions">
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary" disabled={busy || !text.trim() || !spaceFolder || !assigneeId}>
            {busy ? 'Saving…' : 'Give task'}
          </button>
        </div>
      </form>
    </TeamModalDialog>
  );
}
