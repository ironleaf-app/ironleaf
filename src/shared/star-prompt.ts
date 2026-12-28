// SPDX-License-Identifier: AGPL-3.0-or-later
// Non-intrusive Community edition GitHub star prompt state and eligibility rules.
// Shown strictly to unmanaged free Community users after genuine multi-day usage (never on first run,
// never to paid/Supporter/Team/Enterprise/MDM users, never while recording or in a pop-out, and permanently
// quiet once starred, dismissed, or snoozed twice).

import { isSupporter, type AccountView } from './account';

export const STAR_REPO_URL = 'https://github.com/ironleaf-app/ironleaf';
export const STAR_STORAGE_KEY = 'ironleaf.community.star.v1';

/** Require 3 distinct local calendar days of usage before gently asking. */
export const STAR_MIN_ACTIVE_DAYS = 3;
/** Require at least 3 notes in the vault so empty/fresh vaults are never interrupted. */
export const STAR_MIN_NOTES = 3;
/** Wait 45 seconds after vault load so startup remains calm and focused. */
export const STAR_SETTLE_DELAY_MS = 45_000;
/** Snooze duration when clicking "Later" (30 days). */
export const STAR_SNOOZE_MS = 30 * 24 * 60 * 60 * 1000;
/** Allow at most one snooze; a second "Later" permanently dismisses so it never nags. */
export const STAR_MAX_SNOOZES = 1;

export interface StarPromptState {
  activeDays: string[];
  starredAt?: number;
  dismissedAt?: number;
  snoozedUntil?: number;
  snoozeCount: number;
}

export interface StarEligibilityContext {
  now: number;
  noteCount: number;
  account: AccountView | null | undefined;
  recording?: boolean;
  hasModal?: boolean;
  popout?: boolean;
  frameless?: boolean;
  automated?: boolean;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** True only when the user is running the unmanaged free Community edition. */
export function isCommunityStarEligible(view: AccountView | null | undefined): boolean {
  if (!view) return true;
  if (view.managed) return false;
  if (isSupporter(view)) return false;
  if (view.licence) {
    const ed = (view.licence.edition || '').toLowerCase();
    if ((ed && ed !== 'community') || view.licence.features.length > 0) return false;
  }
  if (view.status === 'signed-in' && view.me) {
    const planId = (view.me.plan?.id || 'community').toLowerCase();
    if (planId !== 'community') return false;
    if (view.me.entitlements.length > 0) return false;
    if ((view.me.teams?.length ?? 0) > 0) return false;
  }
  return true;
}

/** Parses persisted localStorage JSON leniently with safe defaults. */
export function parseStarState(raw: string | null | undefined): StarPromptState {
  if (!raw) return { activeDays: [], snoozeCount: 0 };
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    const days = Array.isArray(o.activeDays)
      ? o.activeDays.filter((d): d is string => typeof d === 'string' && DAY_RE.test(d)).slice(-10)
      : [];
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);
    const snoozeCount = typeof o.snoozeCount === 'number' && Number.isFinite(o.snoozeCount) && o.snoozeCount >= 0 ? Math.floor(o.snoozeCount) : 0;
    return {
      activeDays: [...new Set(days)],
      ...(num(o.starredAt) ? { starredAt: num(o.starredAt) } : {}),
      ...(num(o.dismissedAt) ? { dismissedAt: num(o.dismissedAt) } : {}),
      ...(num(o.snoozedUntil) ? { snoozedUntil: num(o.snoozedUntil) } : {}),
      snoozeCount,
    };
  } catch {
    return { activeDays: [], snoozeCount: 0 };
  }
}

/** Records a local YYYY-MM-DD usage day (idempotent, bounded to 10 most recent days). */
export function recordActiveDay(state: StarPromptState, dayKey: string): StarPromptState {
  if (!DAY_RE.test(dayKey)) return state;
  if (state.activeDays.includes(dayKey)) return state;
  return { ...state, activeDays: [...state.activeDays, dayKey].slice(-10) };
}

/** True when all non-intrusive Community eligibility and cooldown checks pass. */
export function shouldShowStarPrompt(state: StarPromptState, ctx: StarEligibilityContext): boolean {
  if (ctx.popout || ctx.frameless || ctx.automated || ctx.recording || ctx.hasModal) return false;
  if (!isCommunityStarEligible(ctx.account)) return false;
  if (state.starredAt || state.dismissedAt) return false;
  if (state.snoozedUntil && ctx.now < state.snoozedUntil) return false;
  if (state.activeDays.length < STAR_MIN_ACTIVE_DAYS) return false;
  if (ctx.noteCount < STAR_MIN_NOTES) return false;
  return true;
}

/** Permanently marks the prompt complete after clicking Star on GitHub. */
export function markStarred(state: StarPromptState, now: number): StarPromptState {
  return { ...state, starredAt: now };
}

/** Permanently dismisses the prompt so it never appears again. */
export function markDismissed(state: StarPromptState, now: number): StarPromptState {
  return { ...state, dismissedAt: now };
}

/** Snoozes for 30 days once; a second snooze permanently dismisses so it never nags. */
export function markSnoozed(state: StarPromptState, now: number): StarPromptState {
  const nextCount = state.snoozeCount + 1;
  if (nextCount > STAR_MAX_SNOOZES) {
    return { ...state, snoozeCount: nextCount, dismissedAt: now, snoozedUntil: undefined };
  }
  return { ...state, snoozeCount: nextCount, snoozedUntil: now + STAR_SNOOZE_MS };
}
