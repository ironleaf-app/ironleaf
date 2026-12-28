// IPC registration for the unified Omni-Index (search, Quick Switcher, canvasesHolding, status, rebuild).

import { isEntityKind, type EntityKind, type OmniHit, type OmniSearchOptions, type OmniStatus } from '../../shared/entity-ref';
import type { CanvasHoldingHit, OmniIndex } from '../omni-index';

export type IpcHandle = (channel: string, fn: (...args: any[]) => unknown) => void;

export interface OmniIpcDeps {
  getIndex: () => OmniIndex | null;
  rebuild: () => Promise<OmniStatus>;
  /** Optional disk-scan fallback if omni index is not yet ready. */
  canvasesHoldingFallback?: (notePath: string) => Promise<CanvasHoldingHit[]>;
}

const EMPTY_STATUS: OmniStatus = {
  engine: 'memory',
  total: 0,
  byKind: {},
  ready: false,
  updatedAt: 0,
};

function cleanNoteRel(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const s = raw.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!s || s.length > 600 || /^[a-z]:/i.test(s)) return '';
  if (s.split('/').some((seg) => seg === '..' || seg === '.')) return '';
  return s;
}

function cleanOptions(raw: unknown): OmniSearchOptions {
  if (!raw || typeof raw !== 'object') return {};
  const o = raw as { kinds?: unknown; limit?: unknown };
  const kinds = Array.isArray(o.kinds) ? o.kinds.filter((k): k is EntityKind => typeof k === 'string' && isEntityKind(k)) : undefined;
  const limit = typeof o.limit === 'number' && Number.isFinite(o.limit) ? Math.max(1, Math.min(200, Math.round(o.limit))) : undefined;
  return {
    ...(kinds && kinds.length ? { kinds } : {}),
    ...(limit !== undefined ? { limit } : {}),
  };
}

export function registerOmniIpc(handle: IpcHandle, deps: OmniIpcDeps): void {
  handle('omni:search', async (query: unknown, opts?: unknown): Promise<OmniHit[]> => {
    const idx = deps.getIndex();
    if (!idx || typeof query !== 'string') return [];
    return idx.search(query.slice(0, 1000), cleanOptions(opts));
  });

  handle('omni:quick', async (query: unknown, limit?: unknown): Promise<OmniHit[]> => {
    const idx = deps.getIndex();
    if (!idx) return [];
    const q = typeof query === 'string' ? query.slice(0, 500) : '';
    const cap = typeof limit === 'number' && Number.isFinite(limit) ? Math.max(1, Math.min(100, Math.round(limit))) : 20;
    return idx.quick(q, cap);
  });

  handle('omni:canvasesHolding', async (notePath: unknown): Promise<CanvasHoldingHit[]> => {
    const rel = cleanNoteRel(notePath);
    if (!rel) return [];
    const idx = deps.getIndex();
    if (idx && idx.status().ready) return idx.canvasesHolding(rel);
    return (await deps.canvasesHoldingFallback?.(rel)) ?? [];
  });

  handle('omni:status', async (): Promise<OmniStatus> => {
    const idx = deps.getIndex();
    return idx ? idx.status() : { ...EMPTY_STATUS };
  });

  handle('omni:rebuild', async (): Promise<OmniStatus> => {
    return deps.rebuild();
  });
}
