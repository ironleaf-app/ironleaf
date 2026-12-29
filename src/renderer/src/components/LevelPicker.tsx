// Who may read a note, a file or a folder: Open, Work-confidential, Personal, Family-private or Health, each with what
// it is for and who reads it now. A note keeps its level as its `sensitivity:` property, a file's and a folder's go in
// the vault's own list (src/main/sensitive.ts), and Settings › Privacy and secrets says who reads each.

import { useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { accessOf, AGENT_GROUPS, aiNever, LEVELS, levelInfo, levelLabel, levelOf, type Level } from '../../../shared/sensitivity';
import { isPrivatePath } from '../../../shared/private';
import { joinNames } from '../../../shared/words';
import { Btn } from '../desk/kit/parts';
import { Ask } from '../desk/sheets/places/Ask';
import { folderHere, levelHere, privacyStore, setFolderLevel, setLevel, usePrivacy } from '../state/privacy';
import { openSingle } from '../state/actions';
import { openModal } from '../state/modals';
import { getState, showError, toast, useApp } from '../state/store';
import type { IconName } from './Icon';
import type { MenuItem } from './Menu';

const LEVEL_ICON: Record<Level, IconName> = { open: 'eye', work: 'briefcase', personal: 'person', family: 'people', health: 'heart' };

/** Who may read a level now (the four groups), in words. */
export function readersOf(level: Level): string {
  const store = privacyStore();
  const who = AGENT_GROUPS.filter((g) => accessOf(store, g.id).includes(level)).map((g) => g.label.charAt(0).toLowerCase() + g.label.slice(1));
  return who.length ? `Read by ${joinNames(who)}` : 'No assistant or agent reads it';
}

/** A note open in the editor: its level read from the words as they are now, and set in them (the editor saves it). */
export interface LiveNote {
  props: Record<string, unknown>;
  set(level: Level | null): void;
}

const liveLevel = (path: string, live?: LiveNote) => (live ? levelOf(privacyStore(), path, live.props.sensitivity, live.props.type, live.props.area) : levelHere(path));

interface Question {
  title: string;
  /** What it is now, and what it would be with no level of its own. */
  now: Level;
  own: boolean;
  without: string;
  pick(level: Level | null): void;
}

function Levels({ of, onClose }: { of: Question; onClose(): void }) {
  usePrivacy();
  const [level, setLevel] = useState(of.now);
  const give = (l: Level | null) => {
    onClose();
    of.pick(l);
  };
  return (
    <Ask
      title={of.title}
      say={<><button type="button" className="d-link" onClick={() => (onClose(), openModal({ kind: 'settings', section: 'privacy' }))}>Change who reads each level</button></>}
      ok={`Make it ${levelLabel(level)}`}
      onGo={level !== of.now || !of.own ? () => give(level) : undefined}
      more={of.own && <Btn kind="quiet" onClick={() => give(null)}>{of.without}</Btn>}
      onClose={onClose}
    >
      <div className="sl-ways" role="radiogroup" aria-label="Levels">
        {LEVELS.map((l) => (
          <label key={l.id}>
            <input type="radio" name="level" checked={level === l.id} onChange={() => setLevel(l.id)} />
            <b>{l.label}</b>
            <span>{l.words}</span>
            <small>{readersOf(l.id)}</small>
          </label>
        ))}
      </div>
    </Ask>
  );
}

let host: Root | null = null;
function ask(of: Question): void {
  host ??= createRoot(document.createElement('div'));
  host.render(<Levels key={Date.now()} of={of} onClose={() => host?.render(null)} />);
}

/** Who may read a note, a file or a picture. One open in the editor has it set in its words. */
export function pickLevel(_from: HTMLElement, path: string, live?: LiveNote): void {
  if (isPrivatePath(path)) return;
  const now = liveLevel(path, live);
  const own = now.from === 'note' || now.from === 'file';
  const props = live ? live.props : getState().byPath.get(path)?.props;
  const below = own ? levelOf(privacyStore(), path, undefined, props?.type, props?.area) : now;
  ask({
    title: `Who may read this ${/\.md$/i.test(path) ? 'note' : 'file'}?`,
    now: now.level,
    own,
    without: below.from === 'type' ? 'As its type says' : below.folder ? `As ${below.folder} says` : 'No level of its own',
    pick: (level) => {
      if (!live) return void setLevel(path, level);
      live.set(level);
      void window.nv.privacy.noted(path, level);
    },
  });
}

/** Kept from every AI, whatever its level says, or read again. */
function neverEntry(path: string): MenuItem {
  const on = aiNever(getState().byPath.get(path)?.props?.ai);
  return { label: 'Keep it from every AI', icon: 'eye', checked: on, run: () => void window.nv.seen.never(path, !on).then(() => toast(on ? 'The AI can read it again.' : 'No AI will read this note.'), showError) };
}

/** The menu entry for the ⋯ and right-click menus of a note, file or folder: short choices, the full picker a click away. */
export function levelMenuEntry(path: string, isFolder = false): MenuItem {
  const settings: MenuItem = { label: 'Who reads each level', icon: 'settings', run: () => openModal({ kind: 'settings', section: 'privacy' }) };
  if (isFolder) {
    const { own } = folderHere(path);
    return {
      label: 'Sensitivity',
      icon: 'lock',
      hint: own ? levelInfo(own).short : undefined,
      submenu: [
        ...LEVELS.map((l): MenuItem => ({ label: l.label, icon: LEVEL_ICON[l.id], checked: own === l.id, run: () => void setFolderLevel(path, l.id) })),
        ...(own ? [{ separator: true } as MenuItem, { label: 'No level of its own', icon: 'close', run: () => void setFolderLevel(path, null) } as MenuItem] : []),
        { separator: true },
        settings,
      ],
    };
  }
  const now = levelHere(path);
  const own = now.from === 'note' || now.from === 'file' ? now.level : null;
  return {
    label: 'Sensitivity',
    icon: 'lock',
    hint: levelInfo(now.level).short,
    submenu: [
      ...LEVELS.map((l): MenuItem => ({ label: l.label, icon: LEVEL_ICON[l.id], checked: now.level === l.id, run: () => void setLevel(path, l.id) })),
      ...(own ? [{ separator: true } as MenuItem, { label: 'No level of its own', icon: 'folder', run: () => void setLevel(path, null) } as MenuItem] : []),
      { separator: true },
      ...(/\.md$/i.test(path) ? [neverEntry(path)] : []),
      settings,
    ],
  };
}

/** The level on a note's page, shown when it isn't Open (or always). Pressed, it asks for another. */
export function LevelChip({ path, live, always = false }: { path: string; live?: LiveNote; always?: boolean }) {
  usePrivacy();
  useApp((s) => s.revision);
  const canEdit = useApp((s) => s.canEdit);
  if (isPrivatePath(path)) return null;
  const now = liveLevel(path, live);
  const never = aiNever((live?.props ?? getState().byPath.get(path)?.props)?.ai);
  const kept = never && <button type="button" className="d-pick" title="No AI reads this note. See what each one has read." onClick={() => openSingle('seen', 'current')}>Kept from every AI</button>;
  if (now.level === 'open' && !always) return kept || null;
  const from = now.from === 'folder' && now.folder ? `, from ${now.folder}` : now.from === 'type' ? ', from its type' : '';
  return <>{kept}<button type="button" className="d-pick" disabled={!canEdit} title={`${levelInfo(now.level).words} ${readersOf(now.level)}.`} onClick={(e) => pickLevel(e.currentTarget, path, live)}>{levelLabel(now.level)}{from}</button></>;
}

/** Whether a note open in the editor is Open with no level of its own (its page then offers one). */
export const plainlyOpen = (path: string, live: LiveNote) => liveLevel(path, live).level === 'open';
