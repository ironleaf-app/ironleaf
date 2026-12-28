// Which full-window panel is open (the quick switcher, commands, Settings, file recovery, slides).

import type { ButtonSpec } from '../../../shared/buttons';
import type { DesignKind } from '../../../shared/design-doc';
import { useSyncExternalStore } from 'react';
import type { SiteSource } from '../../../shared/site-publish';
import { focusLine } from '../desk/lineFocus';
import type { SendSlip } from '../parts/send/open';

export type DashboardActionRequest =
  | { kind: 'edit'; canvas: string; card: string }
  | { kind: 'run'; pack: string; name: string; args?: Record<string, unknown> };

export type Modal =
  | { kind: 'dashboard-action'; request: DashboardActionRequest }
  | { kind: 'switcher' }
  | { kind: 'palette' }
  | { kind: 'settings'; section?: string; row?: string }
  | { kind: 'recovery'; path?: string }
  | { kind: 'slides'; path: string }
  | { kind: 'new-project'; template?: string }
  | { kind: 'move-vault'; from?: 'settings' }
  /** How a pack works (desk/sheets/packs/Tour.tsx). */
  | { kind: 'pack-tour'; id: string }
  /** Reviewing a flashcards note's cards (components/ReviewCards.tsx; notebook mode). */
  | { kind: 'review-cards'; path: string }
  /** Starting from a template (8.8, components/StarterPicker.tsx): the ten starters, in a folder the person names. */
  | { kind: 'starter-picker'; template?: string }
  /** Setting up for a business (setups, components/BizSetupPicker.tsx): the ready-made starts. */
  | { kind: 'biz-setup'; setup?: string }
  /** Publish as a website (9.0 w122publish, components/PublishDialog.tsx): a kept site, or a new one from a source. */
  | { kind: 'publish'; siteId?: string; source?: SiteSource }
  /** Names Windows cannot keep (components/NamesDialog.tsx): the plan, asked once, with one Undo. */
  | { kind: 'names' }
  /** Links a note could have (desk/sheets/note/Links.tsx). */
  | { kind: 'links'; path: string }
  /** A picture from a note, cropped or drawn on (components/PictureDialog.tsx): `done` gets the link to the new one. */
  | { kind: 'picture'; file: string; note: string; how: 'crop' | 'draw'; done(link: string | null): void }
  /** What a note is on: its paper, margins and the words along its pages (components/PaperDialog.tsx). */
  | { kind: 'paper'; path: string }
  /** Sending a note to be filled in, and what comes back (parts/send/Slips.tsx). */
  | { kind: 'send'; slip: SendSlip }
  /** A button in a note, made or changed (components/ButtonDialog.tsx): `done` gets it, or null to take it away. */
  | { kind: 'button'; path: string; button?: ButtonSpec; done(button: ButtonSpec | null): void }
  /** Find and replace across the notes (3.1, components/FindReplacePanel.tsx): each change shown, one Undo. */
  | { kind: 'replace' }
  /** A note made into a finished page (components/DesignDialog.tsx), as the kind and in the style chosen on the Design page. */
  | { kind: 'design'; path: string; as: DesignKind; look: string }
  /** Find assistant work (components/AssistantWork.tsx): read what an assistant saved and bring in what the person ticks. */
  | { kind: 'assistant-work' }
  /** Put an email in a client's file (4.0, components/MailToFileDialog.tsx): recent Outlook mail into a folder. */
  | { kind: 'mail-to-file'; folder?: string }
  | null;

let modal: Modal = null;
let opener: Element | null = null;
const listeners = new Set<() => void>();

export function openModal(next: Modal): void {
  const page = globalThis.document;
  if (next && !modal) opener = page?.activeElement ?? null;
  const closed = !!modal && !next;
  modal = next;
  for (const fn of listeners) fn();
  if (closed && page) requestAnimationFrame(() => giveBack(page.activeElement));
}

/** A window that has closed gives the keyboard back to what opened it, on the sheet in front. Not when another window
 *  has opened since, or when something else (a page the window opened) already has the keyboard. */
function giveBack(active: Element | null): void {
  if (modal || (active && active !== active.ownerDocument.body && !active.closest('[inert]'))) return;
  if (opener?.isConnected && opener.closest('[data-front]')) (opener as HTMLElement).focus({ preventScroll: true });
}

export function closeModal(): void {
  openModal(null);
}

/** Whether a change of window cancels a pending pick: opening one over the page does; closing one never does (8.9
 *  w114pdf round 2: the palette closes before its command's picker opens, so cancelling on the close killed "Open a
 *  PDF in the reader…"'s list before it showed — and every other palette command that picks). */
export function modalChangeCancelsPick(was: string | null, now: string | null): boolean {
  return now !== null && now !== was;
}

export function useModal(): Modal {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => modal,
  );
}

/** Searching from anywhere: with words, the sheet of everything that says them; with none, the line to type them. */
export function requestSearch(query: string): void {
  const words = query.trim();
  if (!words) return focusLine('', true);
  void import('./layout').then((l) => import('./workspace').then((w) => l.setWorkspace((ws) => w.open(ws, { type: 'find', path: `find:${words}` }))));
}

/** A door into Settings naming its row (4 Nov 2026, the 14 doors): asked here, taken once by the Settings page,
 *  which lands on it the same way as a search hit. Never in a tab, so saved layouts stay bare sections. */
let settingsDoor: { row: string; at: number } | null = null;
const doorListeners = new Set<() => void>();

export function requestSettingsDoor(row: string): void {
  settingsDoor = { row, at: Date.now() };
  for (const fn of doorListeners) fn();
}

export function takeSettingsDoor(): { row: string; at: number } | null {
  const r = settingsDoor;
  if (r) {
    settingsDoor = null;
    for (const fn of doorListeners) fn();
  }
  return r;
}

export function useSettingsDoor(): { row: string; at: number } | null {
  return useSyncExternalStore(
    (fn) => {
      doorListeners.add(fn);
      return () => doorListeners.delete(fn);
    },
    () => settingsDoor,
  );
}
