import type { LiveActivityView, LiveUpdate } from '../shared/biz-live-wire';

type Invoke = <T>(channel: string, ...args: unknown[]) => Promise<T>;
type Subscribe = <T>(channel: string, callback: (event: T) => void) => () => void;

export function liveWindow(invoke: Invoke, subscribe: Subscribe) {
  return {
    open: (path: string, lease: string, text: string) => invoke<LiveUpdate | null>('live:open', path, lease, text),
    touch: (path: string, lease: string) => invoke<boolean>('live:touch', path, lease),
    close: (path: string, lease: string) => invoke<void>('live:close', path, lease),
    edit: (path: string, lease: string, before: string, after: string) => invoke<LiveUpdate | null>('live:edit', path, lease, before, after),
    recognises: (path: string, lease: string, current: string, disk: string) => invoke<boolean>('live:recognises', path, lease, current, disk),
    select: (path: string, lease: string, position: { anchor: number; head: number } | null) => invoke<void>('live:select', path, lease, position),
    changed: (callback: (update: LiveUpdate) => void) => subscribe('live:changed', callback),
    activity: () => invoke<LiveActivityView>('live:activity'),
    activityChanged: (callback: (view: LiveActivityView) => void) => subscribe('live:activity', callback),
    read: (path: string) => invoke<void>('live:read', path),
  };
}
