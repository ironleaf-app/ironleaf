// SPDX-License-Identifier: AGPL-3.0-or-later
// The meeting's voices, named once each: crisp speaker chips with distinct colour and avatar face per speaker,
// play voice clip button, one-tap naming with suggestions from the invite and People notes, and merge/unname
// inside a quiet overflow menu (never loose "Set a name" or repeated "Same person as..." text).
import { useEffect, useMemo, useState } from 'react';
import { notePeople } from '../../../shared/meetings';
import { speakerDisplay, speakerNum, speakerSuggestions, type SpeakerMark, type SpeakerNames } from '../../../shared/meeting-speakers';
import { initials, personHue } from '../lib/projectLook';
import { useApp } from '../state/store';
import { Icon } from './Icon';
import { openMenu } from './Menu';
import { isEnterKey } from '../lib/enterKey';

/** Deterministic speaker colour slot (0..5) and hue for consistent colour+avatar per speaker across the transcript. */
export function speakerHue(label: string, id?: string): number {
  const n = id ? speakerNum(id) : speakerNum(label);
  const PALETTE_HUES = [150, 210, 28, 268, 340, 185];
  if (n !== null && n >= 1) return PALETTE_HUES[(n - 1) % PALETTE_HUES.length];
  return personHue(label);
}

export function speakerAvatarText(label: string): string {
  const m = /^Speaker\s+(\d+)$/i.exec(label.trim());
  if (m) return `S${m[1]}`;
  return initials(label);
}

/** Who each voice might be: the meeting's own people first, then the vault's People, each once. */
export function useSpeakerSuggestions(note: string | null, text: string): string[] {
  const props = useApp((s) => (note ? s.byPath.get(note)?.props : undefined));
  const [people, setPeople] = useState<string[]>([]);
  useEffect(() => {
    if (!note) return;
    let alive = true;
    window.nv.meetings.context(note).then(
      (c) => alive && setPeople(c?.people ?? []),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [note]);
  const mine = useMemo(() => (note ? notePeople(text, props ?? {}) : []), [note, text, props]);
  return useMemo(() => speakerSuggestions(mine, people), [mine, people]);
}

export function SpeakerNames({
  marks,
  names,
  suggestions,
  canEdit,
  playingId,
  onPlay,
  onName,
  onClear,
  onMerge,
  undoable,
  onUndo,
  notice,
  said,
  editingId,
  onEditingChange,
}: {
  marks: SpeakerMark[];
  names: SpeakerNames;
  suggestions: string[];
  canEdit: boolean;
  playingId: string | null;
  onPlay(id: string): void;
  onName(id: string, name: string): string;
  onClear(id: string): void;
  onMerge: ((from: string, to: string) => string) | null;
  undoable: boolean;
  onUndo(): void;
  notice?: string;
  said?: string;
  /** Controlled externally when the person taps a speaker name directly in the transcript. */
  editingId?: string | null;
  onEditingChange?: (id: string | null) => void;
}) {
  const [internalOpen, setInternalOpen] = useState<string | null>(null);
  const open = editingId !== undefined ? editingId : internalOpen;
  const setOpen = (id: string | null) => {
    setInternalOpen(id);
    onEditingChange?.(id);
  };
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (open) setDraft(names[open] ?? '');
  }, [open, names]);

  if (!marks.length && !notice) return null;

  const start = (id: string) => {
    setDraft(names[id] ?? '');
    setOpen(id);
  };
  const save = (id: string) => {
    if (!draft.trim()) {
      onClear(id);
      setOpen(null);
      return;
    }
    if (!onName(id, draft)) setOpen(null);
  };

  return (
    <div className="spk" aria-label="Speakers">
      <div className="spk-head">
        <span className="spk-title">
          <Icon name="people" size={13} />
          {marks.length === 1 ? '1 speaker' : `${marks.length} speakers`}
        </span>
        {canEdit && marks.some((m) => !names[m.id]) && (
          <span className="spk-hint">Click a speaker to name them everywhere</span>
        )}
        {undoable && canEdit && (
          <button type="button" className="text-button spk-undo" onClick={onUndo} title="Undo the last naming step">
            <Icon name="undo" size={12} />
            Undo
          </button>
        )}
      </div>
      <ol className="spk-chips">
        {marks.map((m) => {
          const name = names[m.id];
          const display = name || speakerDisplay(m.id);
          const isOpen = open === m.id;
          const hue = speakerHue(display, m.id);
          const sameSideOthers = marks.filter((o) => o.id !== m.id && o.side === m.side);
          return (
            <li key={m.id} className={`spk-chip${isOpen ? ' is-editing' : ''}${name ? ' is-named' : ''}`} style={{ '--spk-hue': String(hue) } as React.CSSProperties}>
              <div className="spk-chip-main">
                <button
                  type="button"
                  className="spk-chip-play"
                  title={`Hear ${display}’s voice`}
                  aria-label={`Hear ${display}’s voice`}
                  onClick={() => onPlay(m.id)}
                >
                  <span className="spk-avatar" aria-hidden="true">
                    {playingId === m.id ? <Icon name="pause" size={11} /> : speakerAvatarText(display)}
                  </span>
                </button>
                <button
                  type="button"
                  className="spk-chip-name"
                  disabled={!canEdit}
                  title={canEdit ? (name ? `Rename ${display}` : `Name ${display}`) : undefined}
                  onClick={() => start(m.id)}
                >
                  <span className="spk-chip-label">{display}</span>
                  {canEdit && !name && <Icon name="pencil" size={11} className="spk-chip-pen" />}
                </button>
                {canEdit && (name || (onMerge && sameSideOthers.length > 0)) && (
                  <button
                    type="button"
                    className="icon-button spk-chip-more"
                    aria-label={`More options for ${display}`}
                    aria-haspopup="menu"
                    title="Speaker options"
                    onClick={(e) =>
                      openMenu(e.currentTarget, [
                        { label: name ? 'Change name' : 'Set name', icon: 'pencil', run: () => start(m.id) },
                        ...(name ? [{ label: 'Clear name', icon: 'close' as const, run: () => onClear(m.id) }] : []),
                        ...(onMerge && sameSideOthers.length > 0
                          ? [
                              { separator: true as const },
                              { heading: `Merge ${display} into` },
                              ...sameSideOthers.map((o) => ({
                                label: names[o.id] || speakerDisplay(o.id),
                                run: () => onMerge(m.id, o.id),
                              })),
                            ]
                          : []),
                      ])
                    }
                  >
                    <Icon name="more" size={12} />
                  </button>
                )}
              </div>
              {isOpen && canEdit && (
                <div className="spk-popover" role="group" aria-label={`Name ${speakerDisplay(m.id)}`}>
                  <div className="spk-edit-row">
                    <input
                      type="text"
                      className="spk-input"
                      autoFocus
                      value={draft}
                      placeholder={`Who is ${speakerDisplay(m.id)}?`}
                      aria-label={`Name for ${speakerDisplay(m.id)}`}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (isEnterKey(e)) save(m.id);
                        else if (e.key === 'Escape') setOpen(null);
                      }}
                    />
                    <button type="button" className="button small primary" onClick={() => save(m.id)}>
                      Save
                    </button>
                    <button type="button" className="button small" onClick={() => setOpen(null)}>
                      Cancel
                    </button>
                  </div>
                  {suggestions.length > 0 && (
                    <div className="spk-suggest" role="group" aria-label="Suggested people">
                      {suggestions.slice(0, 6).map((s) => (
                        <button
                          key={s}
                          type="button"
                          className="spk-pick-chip"
                          title={`Set ${speakerDisplay(m.id)}’s name to ${s}`}
                          onClick={() => !onName(m.id, s) && setOpen(null)}
                        >
                          <span className="spk-pick-ava" style={{ '--spk-hue': String(personHue(s)) } as React.CSSProperties} aria-hidden="true">
                            {initials(s)}
                          </span>
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {(notice || said) && (
        <p className="spk-line" role="status">
          {said || notice}
        </p>
      )}
    </div>
  );
}
