// SPDX-License-Identifier: AGPL-3.0-or-later
// Style snippets in the window (3.1, 10 Dec 2026, plan row #30): the snippets switched on in Settings › Look
// (prefs.snippets) go in as <style> elements at the end of <head>, after the app's own sheets so they win. Their text
// was cleaned on the main side (src/main/css-snippets.ts) and is cleaned again here (src/shared/css-snippets.ts), and
// it only ever goes in as text: never markup, never script. Reload reads them again (after editing a file).
//
// A yes on this PC first (3.1 round 5, 10 Dec 2026): which snippets are on is the vault's setting, so a vault looks the
// same on every PC, but a vault shared or synced from elsewhere could turn on CSS its opener never saw. So a snippet
// runs here only when this PC's person has said yes to its exact words (prefs.snippetsOkHere, name and fingerprint);
// the rest wait, and Settings › Look offers them once (pendingSnippets). Every rule is also kept off the guarded places
// (the Keep/Discard bar, sign-in, approvals, yes-or-no questions, the snippet switches): cleanSnippet's guard.

import { useEffect, useSyncExternalStore } from 'react';
import { cleanSnippet, snippetOk } from '../../../shared/css-snippets';

const MARK = 'data-nv-snippet';
let generation = 0;

/** A snippet the vault turns on that this PC hasn't said yes to (or that changed since): its name and its yes-to-be. */
export interface PendingSnippet {
  name: string;
  ok: string;
  /** Said yes to here before, to other words. */
  changed: boolean;
}

let pending: PendingSnippet[] = [];
const watchers = new Set<() => void>();
const setPending = (next: PendingSnippet[]): void => {
  pending = next;
  for (const fn of watchers) fn();
};

/** The vault's snippets still waiting for a yes on this PC (Settings › Look shows them). */
export function usePendingSnippets(): PendingSnippet[] {
  return useSyncExternalStore(
    (fn) => {
      watchers.add(fn);
      return () => watchers.delete(fn);
    },
    () => pending,
  );
}

/** Loads exactly these snippets (by name, in this order) that this PC has said yes to; every other snippet's <style>
 *  goes. Answers the ones still waiting for a yes. */
export async function loadSnippets(names: string[], okHere: readonly string[]): Promise<PendingSnippet[]> {
  const mine = ++generation;
  const got = names.length ? await window.nv.snippets.read(names).catch(() => []) : [];
  const yes = new Set(okHere);
  const run: { name: string; css: string }[] = [];
  const waiting: PendingSnippet[] = [];
  for (const s of got) {
    const ok = await snippetOk(s.name, s.css);
    if (yes.has(ok)) run.push(s);
    else waiting.push({ name: s.name, ok, changed: okHere.some((o) => o.startsWith(`${s.name}#`)) });
  }
  if (mine !== generation) return waiting;
  for (const el of [...document.head.querySelectorAll(`style[${MARK}]`)]) el.remove();
  for (const s of run) {
    const el = document.createElement('style');
    el.setAttribute(MARK, s.name);
    el.textContent = cleanSnippet(s.css, { guard: true }).css;
    document.head.appendChild(el);
  }
  setPending(waiting);
  return waiting;
}

/** Keeps the window's snippets in step with the switches, this PC's yeses and the vault open (App.tsx). */
export function useSnippets(names: string[], okHere: string[], vaultPath: string | null): void {
  const key = `${names.join('\n')}\n\n${okHere.join('\n')}`;
  useEffect(() => {
    void loadSnippets(vaultPath ? names : [], okHere);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, vaultPath]);
}
