// Typed renderer wrapper around window.nv.omni (unified FTS5/memory omni-index bridge).
// Safely degrades to empty results when the preload bridge is absent (e.g. unit tests or older hosts).

import type { OmniHit, OmniSearchOptions, OmniStatus } from '../../../shared/entity-ref';

export interface OmniBridge {
  search(query: string, opts?: OmniSearchOptions): Promise<OmniHit[]>;
  quick(query: string, limit?: number): Promise<OmniHit[]>;
  canvasesHolding(notePath: string): Promise<{ path: string; title: string }[]>;
  status(): Promise<OmniStatus>;
  rebuild(): Promise<OmniStatus>;
}

function bridge(): OmniBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  const nv = window.nv as (typeof window.nv & { omni?: OmniBridge }) | undefined;
  return nv?.omni;
}

export async function omniSearch(query: string, opts?: OmniSearchOptions): Promise<OmniHit[]> {
  const api = bridge();
  if (!api?.search) return [];
  try {
    const hits = await api.search(query, opts);
    return Array.isArray(hits) ? hits : [];
  } catch {
    return [];
  }
}

