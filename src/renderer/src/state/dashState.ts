// Vault-persisted dashboard preferences (pinned dashboards, start page) and the deferred,
// cached data hook that recalculates widgets off the typing path even at 5,000 notes.

import { useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { VaultTask } from '../../../shared/tasks';
import { buildDashSnapshot, DashQueryCache, type DashSnapshot } from '../../../shared/dash-query';
import { isViewPath } from '../../../shared/views';
import { docs } from './docs';
import { viewExclusions } from './savedViews';
import { getState, showError, useApp, usePrefs } from './store';

export interface DashVaultPrefs {
  pinned: string[];
  startPage: string | null;
  editHintSeen?: boolean;
}

const EMPTY_PREFS: DashVaultPrefs = { pinned: [], startPage: null, editHintSeen: false };
const EDIT_HINT_STORAGE_KEY = 'ironleaf:dash:edit-hint-seen';

let dashPrefs: DashVaultPrefs = EMPTY_PREFS;
let loadedVault: string | null = null;
const prefListeners = new Set<() => void>();

function emitPrefs() {
  for (const fn of prefListeners) fn();
}

function cleanPrefs(raw: unknown): DashVaultPrefs {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return EMPTY_PREFS;
  const r = raw as Record<string, unknown>;
  const pinned = Array.isArray(r.pinned) ? [...new Set(r.pinned.filter((x): x is string => typeof x === 'string' && !!x.trim()))] : [];
  const startPage = typeof r.startPage === 'string' && r.startPage.trim() ? r.startPage.trim() : null;
  const editHintSeen = r.editHintSeen === true;
  return { pinned, startPage, editHintSeen };
}

export async function loadDashPrefs(): Promise<DashVaultPrefs> {
  const root = getState().vault?.path ?? null;
  if (!root) {
    dashPrefs = EMPTY_PREFS;
    loadedVault = null;
    emitPrefs();
    return dashPrefs;
  }
  loadedVault = root;
  const saved = await window.nv.state.load<DashVaultPrefs>('dashboards').catch(() => null);
  if (getState().vault?.path !== root) return dashPrefs;
  dashPrefs = cleanPrefs(saved);
  emitPrefs();
  return dashPrefs;
}

function saveDashPrefs(next: DashVaultPrefs, quiet = false): void {
  dashPrefs = next;
  emitPrefs();
  void window.nv.state.save('dashboards', next).catch((err) => {
    if (!quiet) showError(err);
  });
}

export function useDashPrefs(): DashVaultPrefs {
  const root = useApp((s) => s.vault?.path ?? null);
  useEffect(() => {
    if (root && root !== loadedVault) void loadDashPrefs();
  }, [root]);
  return useSyncExternalStore(
    (fn) => {
      prefListeners.add(fn);
      return () => prefListeners.delete(fn);
    },
    () => dashPrefs,
  );
}

export function isDashboardPinned(path: string): boolean {
  return dashPrefs.pinned.includes(path);
}

export function togglePinDashboard(path: string): boolean {
  const pinned = dashPrefs.pinned.includes(path)
    ? dashPrefs.pinned.filter((p) => p !== path)
    : [path, ...dashPrefs.pinned];
  saveDashPrefs({ ...dashPrefs, pinned });
  return pinned.includes(path);
}

export function setStartDashboard(path: string | null): void {
  saveDashPrefs({ ...dashPrefs, startPage: path });
}

export function hasSeenDashEditHint(): boolean {
  if (dashPrefs.editHintSeen) return true;
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(EDIT_HINT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markDashEditHintSeen(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(EDIT_HINT_STORAGE_KEY, '1');
  } catch {}
  if (!dashPrefs.editHintSeen) {
    saveDashPrefs({ ...dashPrefs, editHintSeen: true }, true);
  }
}

export function dashPrefsRenamed(from: string, to: string): void {
  const changedPin = dashPrefs.pinned.includes(from);
  const changedStart = dashPrefs.startPage === from;
  if (!changedPin && !changedStart) return;
  saveDashPrefs({
    pinned: changedPin ? dashPrefs.pinned.map((p) => (p === from ? to : p)) : dashPrefs.pinned,
    startPage: changedStart ? to : dashPrefs.startPage,
  });
}

export function dashPrefsRemoved(path: string): void {
  const changedPin = dashPrefs.pinned.includes(path);
  const changedStart = dashPrefs.startPage === path;
  if (!changedPin && !changedStart) return;
  saveDashPrefs({
    pinned: dashPrefs.pinned.filter((p) => p !== path),
    startPage: changedStart ? null : dashPrefs.startPage,
  });
}

// ── Deferred, cached vault data hook (recalculates off the typing path!) ────────────────────────────────────────────

/** Schedule work off the typing path using requestIdleCallback (or setTimeout fallback). */
function scheduleIdle(fn: () => void): () => void {
  if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    const id = (window as unknown as { requestIdleCallback(cb: () => void, opts?: { timeout: number }): number }).requestIdleCallback(fn, { timeout: 350 });
    return () => (window as unknown as { cancelIdleCallback(id: number): void }).cancelIdleCallback(id);
  }
  const t = setTimeout(fn, 16);
  return () => clearTimeout(t);
}

/** Shared tasks loader with debounce + off-typing-path refresh when notes change. */
export function useDashTasks(refreshTick = 0): { tasks: VaultTask[]; tasksRevision: number; loading: boolean; refresh: () => void } {
  const revision = useApp((s) => s.revision);
  const root = useApp((s) => s.vault?.path);
  const [state, setState] = useState<{ tasks: VaultTask[]; rev: number; loading: boolean }>({ tasks: [], rev: 0, loading: true });
  const [manualTick, setManualTick] = useState(0);

  useEffect(() => {
    if (!root) return;
    let alive = true;
    let cancelIdle = () => {};
    // Debounce slightly so rapid typing in a side-by-side note never triggers redundant task scans.
    const debounceMs = state.rev === 0 ? 0 : 180;
    const timer = setTimeout(() => {
      cancelIdle = scheduleIdle(() => {
        void window.nv.tasks
          .view()
          .then((res) => {
            if (!alive) return;
            setState((prev) => ({ tasks: res.tasks ?? [], rev: prev.rev + 1, loading: false }));
          })
          .catch(() => {
            if (alive) setState((prev) => ({ ...prev, loading: false }));
          });
      });
    }, debounceMs);
    return () => {
      alive = false;
      clearTimeout(timer);
      cancelIdle();
    };
  }, [root, revision, refreshTick, manualTick]);

  return {
    tasks: state.tasks,
    tasksRevision: state.rev,
    loading: state.loading,
    refresh: () => setManualTick((n) => n + 1),
  };
}

/** Load any saved-view files referenced by widgets on the dashboard, keeping them live via docs.subscribe. */
export function useDashViewTexts(viewPaths: readonly string[]): ReadonlyMap<string, string> {
  const key = JSON.stringify([...new Set(viewPaths.filter((p) => p && isViewPath(p)))].sort());
  const paths = useMemo(() => JSON.parse(key) as string[], [key]);
  const [texts, setTexts] = useState<Map<string, string>>(() => new Map());

  useEffect(() => {
    if (!paths.length) {
      setTexts(new Map());
      return;
    }
    let alive = true;
    const cleanups: (() => void)[] = [];
    for (const p of paths) {
      void docs
        .acquire(p)
        .then((text) => {
          if (!alive) {
            docs.release(p);
            return;
          }
          setTexts((prev) => new Map(prev).set(p, text));
          const unsub = docs.subscribe(p, (next) => {
            if (alive) setTexts((prev) => new Map(prev).set(p, next));
          });
          cleanups.push(() => {
            unsub();
            docs.release(p);
          });
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
      for (const fn of cleanups) fn();
    };
  }, [paths]);

  return texts;
}

/**
 * Build a deferred, cached DashSnapshot that keeps 5,000-note vaults smooth:
 * note list updates are deferred via useDeferredValue and snapshotted once per revision,
 * shared across every widget on the page via a single DashQueryCache.
 */
export function useDashSnapshot(viewPaths: readonly string[], refreshTick = 0): {
  snapshot: DashSnapshot;
  cache: DashQueryCache;
  loading: boolean;
  refresh: () => void;
} {
  const rawNotes = useApp((s) => s.notes);
  const rawRevision = useApp((s) => s.revision);
  const templatesFolder = usePrefs().templatesFolder;
  const deferredNotes = useDeferredValue(rawNotes);
  const deferredRevision = useDeferredValue(rawRevision);
  const { tasks, tasksRevision, loading, refresh } = useDashTasks(refreshTick);
  const viewTexts = useDashViewTexts(viewPaths);
  const cacheRef = useRef<DashQueryCache | null>(null);
  if (!cacheRef.current) cacheRef.current = new DashQueryCache();

  const snapshot = useMemo(
    () =>
      buildDashSnapshot({
        revision: deferredRevision,
        tasksRevision,
        notes: deferredNotes,
        tasks,
        viewTexts,
        excludeFolders: viewExclusions(),
      }),
    [deferredRevision, tasksRevision, deferredNotes, tasks, viewTexts, templatesFolder],
  );

  return { snapshot, cache: cacheRef.current, loading, refresh };
}
