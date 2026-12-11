// SPDX-License-Identifier: AGPL-3.0-or-later
// Native <dialog> listing every whiteboard keyboard shortcut and mouse gesture.
// Opened from More > Keyboard help, the board menu, or by pressing ?.

import { useEffect, useRef } from 'react';
import { Icon } from '../../../components/Icon';

export interface ShortcutEntry {
  keys: string;
  action: string;
}

export interface ShortcutGroup {
  heading: string;
  items: ShortcutEntry[];
}

export const WHITEBOARD_SHORTCUTS: ShortcutGroup[] = [
  {
    heading: 'Moving around',
    items: [
      { keys: 'Drag or Space + drag', action: 'Pan around the board' },
      { keys: 'Ctrl + scroll or pinch', action: 'Zoom in and out' },
      { keys: '+  /  −', action: 'Zoom in or out one step' },
      { keys: 'Shift + 1  or  Ctrl + 0', action: 'Fit the whole board on screen' },
      { keys: 'Shift + 2', action: 'Zoom to selected items' },
      { keys: 'Shift + 0', action: 'Reset zoom to 100%' },
      { keys: 'Arrow keys', action: 'Pan the view (hold Shift for a big step)' },
    ],
  },
  {
    heading: 'Tools',
    items: [
      { keys: 'V', action: 'Select and move' },
      { keys: 'H', action: 'Hand tool (pan)' },
      { keys: 'S', action: 'Sticky note' },
      { keys: 'R', action: 'Shape' },
      { keys: 'T', action: 'Free text' },
      { keys: 'L', action: 'Line and arrow' },
      { keys: 'P  /  Shift + H  /  E', action: 'Pen, highlighter, or eraser' },
      { keys: 'F', action: 'Frame' },
      { keys: 'C', action: 'Pinned comment' },
      { keys: 'G', action: 'Group selected items' },
      { keys: 'Esc', action: 'Return to Select and clear selection' },
    ],
  },
  {
    heading: 'Editing and organising',
    items: [
      { keys: 'Double-click', action: 'Add a card, or edit text inside a shape or card' },
      { keys: 'Enter', action: 'Edit the selected item (or rename a frame)' },
      { keys: 'Tab  /  Shift + Tab', action: 'Make the next sticky, or a child branch in a mind map' },
      { keys: 'Shift + Enter', action: 'Make a sibling branch in a mind map (or sticky below)' },
      { keys: 'Alt + Arrow keys', action: 'Create the next connected box in a flowchart' },
      { keys: 'Shift + drag', action: 'Drag a box to select several items' },
      { keys: 'Ctrl + D', action: 'Duplicate selection' },
      { keys: 'Alt + drag', action: 'Duplicate in place while dragging' },
      { keys: 'Ctrl + Alt + C  /  V', action: 'Copy style and paste style onto other items' },
      { keys: 'Shift + L', action: 'Show or hide the Layers drawer' },
      { keys: 'Shift while drawing or resizing', action: 'Keep proportions' },
      { keys: 'Shift while rotating', action: 'Snap to 15° steps' },
      { keys: 'Ctrl + C  /  X  /  V', action: 'Copy, cut, or paste (paste a list to make stickies)' },
      { keys: 'Ctrl + Z  /  Ctrl + Shift + Z', action: 'Unlimited undo or redo' },
      { keys: 'Ctrl + A', action: 'Select everything' },
      { keys: 'Ctrl + F', action: 'Find on this board' },
      { keys: 'Delete  /  Backspace', action: 'Delete selected items' },
      { keys: 'Arrow keys (with selection)', action: 'Nudge selected items' },
    ],
  },
  {
    heading: 'Tables and presenting',
    items: [
      { keys: 'Tab  /  Shift + Tab', action: 'Move to next or previous table cell (adds a row at the end)' },
      { keys: 'Enter (in a table)', action: 'Move down a row (Shift + Enter for a new line)' },
      { keys: '←  /  →  /  Space', action: 'Previous or next frame while presenting' },
      { keys: 'Home  /  End', action: 'First or last frame while presenting' },
      { keys: '?', action: 'Open this keyboard help' },
    ],
  },
];

export function KeyboardHelpDialog({ onClose }: { onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const pressedOutside = useRef(false);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg || dlg.open) return;
    dlg.showModal();
    doneRef.current?.focus();
  }, []);

  const isOutside = (clientX: number, clientY: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return false;
    return clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom;
  };

  return (
    <dialog
      ref={ref}
      className="wb-dialog wb-keys-dialog"
      aria-labelledby="wb-keys-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        pressedOutside.current = isOutside(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pressedOutside.current && isOutside(e.clientX, e.clientY)) onClose();
        pressedOutside.current = false;
      }}
    >
      <div className="wb-dialog-head">
        <div>
          <h2 id="wb-keys-title">Keyboard help</h2>
          <p className="wb-dialog-sub">Every shortcut and pointer gesture for working on a whiteboard.</p>
        </div>
        <button type="button" className="wb-icon-btn" title="Close (Esc)" aria-label="Close" onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </div>

      <div className="wb-keys-scroll">
        <div className="wb-keys-grid">
          {WHITEBOARD_SHORTCUTS.map((group) => (
            <section key={group.heading} className="wb-keys-section">
              <h2>{group.heading}</h2>
              <dl className="wb-keys-list">
                {group.items.map((item) => (
                  <div key={item.keys} className="wb-keys-row">
                    <dt>
                      <kbd>{item.keys}</kbd>
                    </dt>
                    <dd>{item.action}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>

      <div className="wb-dialog-foot">
        <button ref={doneRef} type="button" className="btn pri" onClick={onClose}>
          Done
        </button>
      </div>
    </dialog>
  );
}
